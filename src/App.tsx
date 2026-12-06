import { useMemo, useState } from 'react'
import type { Address } from 'viem'
import { CNGN_DECIMALS, executionBlockers, loadConfig, USDT_DECIMALS } from './lib/config'
import { evaluateInstruction, quoteMeetsFloor } from './lib/guardrails'
import { formatAtomic, formatRateScaled, rateScaled } from './lib/money'
import { receiptLines, type TreasuryReceipt } from './lib/receipt'
import { previewQuote, type TextilePreview } from './lib/textile'
import { connectWallet, executeTreasury, registerErc8004 } from './lib/wallet'

const config = loadConfig()
const SPENT_KEY = 'metiq-agent-treasury-spent-usdt-atomic'

export default function App() {
  const [account, setAccount] = useState<Address | null>(null)
  const [amount, setAmount] = useState('5')
  const [floorRate, setFloorRate] = useState('1400')
  const [cap, setCap] = useState('20')
  const [spentAtomic, setSpentAtomic] = useState(() => localStorage.getItem(SPENT_KEY) ?? '0')
  const [preview, setPreview] = useState<TextilePreview | null>(null)
  const [receipt, setReceipt] = useState<TreasuryReceipt | null>(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [erc8004, setErc8004] = useState('')

  const spentUsdt = formatAtomic(BigInt(spentAtomic || '0'), USDT_DECIMALS)
  const guardrails = useMemo(() => evaluateInstruction({
    amountUsdt: amount,
    floorRateCngnPerUsdt: floorRate,
    capUsdt: cap,
    alreadySpentUsdt: spentUsdt,
    recipientName: config.recipientName,
    recipientAddress: config.recipientAddress ?? '',
    allowlist: config.recipientAddress ? [{ name: config.recipientName, address: config.recipientAddress }] : [],
  }), [amount, floorRate, cap, spentUsdt])

  const blockers = executionBlockers(config)
  const previewRate = preview?.buyAmount && preview?.takerPays
    ? rateScaled(BigInt(preview.buyAmount), BigInt(preview.takerPays), CNGN_DECIMALS, USDT_DECIMALS)
    : null
  const previewPasses = preview?.buyAmount && preview?.takerPays
    ? quoteMeetsFloor(BigInt(preview.buyAmount), BigInt(preview.takerPays), guardrails.floorRateScaled)
    : false

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError('')
    try { await fn() } catch (e) { setError(e instanceof Error ? e.message : String(e)) }
    finally { setBusy(false) }
  }

  return (
    <main>
      <header>
        <p className="eyebrow">Celo mainnet · Textile FX · USD₮ → cNGN</p>
        <h1>METIQ Agent Treasury</h1>
        <p className="lede">A capped treasury instruction for METIQ: quote on Textile FX, enforce the floor rate and recipient allowlist, convert only with the owner’s wallet signature, pay a named external recipient in cNGN, and return a receipt.</p>
        <div className="badges">
          <span>Floor-rate guardrail</span><span>Spend cap</span><span>Recipient allowlist</span><span>Tagged transactions</span>
        </div>
      </header>

      {blockers.length > 0 && (
        <section className="card warn">
          <h2>Execution locked until setup is complete</h2>
          <ul>{blockers.map((b) => <li key={b}>{b}</li>)}</ul>
          <p>Preview quotes still work. No wallet signature is requested while execution is locked.</p>
        </section>
      )}

      <section className="grid">
        <div className="card">
          <h2>1. Treasury instruction</h2>
          <label>Amount to convert (USD₮)<input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" /></label>
          <label>Floor rate (cNGN per USD₮)<input value={floorRate} onChange={(e) => setFloorRate(e.target.value)} inputMode="decimal" /></label>
          <label>Total cap (USD₮)<input value={cap} onChange={(e) => setCap(e.target.value)} inputMode="decimal" /></label>
          <p className="muted">Already spent under this cap: {spentUsdt} USD₮ · Remaining before: {formatAtomic(guardrails.remainingBeforeAtomic, USDT_DECIMALS)} USD₮</p>
          <div className="recipient">
            <span>Named external recipient</span>
            <strong>{config.recipientName || 'Not configured'}</strong>
            <code>{config.recipientAddress || 'Set VITE_RECIPIENT_NAME and VITE_RECIPIENT_ADDRESS'}</code>
          </div>
          {guardrails.reasons.length > 0 && <ul className="errors">{guardrails.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
          <button disabled={busy || guardrails.amountAtomic <= 0n} onClick={() => run(async () => {
            setStatus('Requesting Textile FX preview…')
            setPreview(await previewQuote(config.textileApiBase, guardrails.amountAtomic))
            setStatus('Preview received. Firm quote is requested only at execution.')
          })}>Preview Textile quote</button>
        </div>

        <div className="card">
          <h2>2. Quote check</h2>
          {!preview && <p className="muted">No preview yet. Preview is indicative; the firm quote is re-checked against the floor before any approval.</p>}
          {preview?.status === 'no_quote' && <p className="errors">No quote{preview.reason ? `: ${preview.reason}` : ''}. Available sell amount: {preview.availableSellAmount ?? 'not reported'} atomic units.</p>}
          {preview?.status === 'preview' && preview.buyAmount && preview.takerPays && (
            <dl>
              <div><dt>You pay</dt><dd>{formatAtomic(BigInt(preview.takerPays), USDT_DECIMALS)} USD₮</dd></div>
              <div><dt>Recipient receives</dt><dd>{formatAtomic(BigInt(preview.buyAmount), CNGN_DECIMALS)} cNGN</dd></div>
              <div><dt>Effective rate</dt><dd>{previewRate ? formatRateScaled(previewRate) : '—'} cNGN / USD₮</dd></div>
              <div><dt>Protocol fee inside pay amount</dt><dd>{preview.feeAmount ? formatAtomic(BigInt(preview.feeAmount), USDT_DECIMALS) : '—'} USD₮</dd></div>
              <div><dt>Floor check</dt><dd className={previewPasses ? 'ok' : 'bad'}>{previewPasses ? 'Passes floor' : 'Below floor — execution will stop'}</dd></div>
            </dl>
          )}

          <h2>3. Owner-signed execution</h2>
          <p className="muted">The agent never sees a private key. Proof-of-control, approval, conversion and payout are each signed in your wallet.</p>
          {!account
            ? <button disabled={busy} onClick={() => run(async () => { const a = await connectWallet(config); setAccount(a); setStatus(`Connected ${a}`) })}>Connect wallet</button>
            : <p className="ok">Connected: <code>{account}</code></p>}
          <label className="check"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> I confirm this named recipient, amount, floor rate and cap.</label>
          <button className="primary" disabled={busy || !account || !confirmed || !guardrails.ok || blockers.length > 0} onClick={() => run(async () => {
            const result = await executeTreasury({ config, account: account!, guardrails, recipientName: config.recipientName, onProgress: setStatus })
            const nextSpent = (BigInt(spentAtomic || '0') + result.sellAtomic).toString()
            localStorage.setItem(SPENT_KEY, nextSpent); setSpentAtomic(nextSpent)
            setReceipt(result); setStatus('Done. Receipt below.')
          })}>Convert and pay recipient</button>
        </div>
      </section>

      <section className="card">
        <h2>ERC-8004 agent identity</h2>
        <p className="muted">Required for every hackathon entry. Registration is a tagged Celo mainnet transaction signed by the owner wallet; the agent ID is read from the Registered event.</p>
        {config.erc8004AgentId && <p className="ok">Configured agent ID: {config.erc8004AgentId}</p>}
        {erc8004 && <p className="ok">{erc8004}</p>}
        <button disabled={busy || !account || blockers.length > 0} onClick={() => run(async () => {
          const result = await registerErc8004({ config, account: account!, onProgress: setStatus })
          setErc8004(`Registered agent ID ${result.agentId}. Tx ${result.hash}. Set VITE_ERC8004_AGENT_ID=${result.agentId} and redeploy.`)
        })}>Register ERC-8004 identity</button>
      </section>

      {status && <p className="status">{status}</p>}
      {error && <p className="errorBox">{error}</p>}
      {receipt && (
        <section className="card receipt">
          <h2>Receipt</h2>
          <pre>{receiptLines(receipt).join('\n')}</pre>
          <p><a href={`https://celoscan.io/tx/${receipt.swapHash}`} target="_blank" rel="noreferrer">Conversion on Celoscan</a> · <a href={`https://celoscan.io/tx/${receipt.payoutHash}`} target="_blank" rel="noreferrer">Payout on Celoscan</a></p>
        </section>
      )}

      <footer>
        <p>Built for Agents Open for Business, Stablecoin Corridors. Deadline: Mon 7 Dec 2026, 09:00 GMT / 10:00 WAT. Arbitrage, self-trading and maker activity do not count; this flow pays a named external recipient.</p>
      </footer>
    </main>
  )
}
