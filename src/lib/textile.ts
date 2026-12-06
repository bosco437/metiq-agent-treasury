import { getAddress, isAddress, type Address, type Hex } from 'viem'
import { CELO_CHAIN_ID, CNGN, TEXTILE_REACTOR, USDT } from './config'

export interface TextilePreview {
  status: 'preview' | 'no_quote'
  sellAmount: string
  buyAmount?: string
  feeAmount?: string
  takerPays?: string
  rateRay?: string
  availableSellAmount?: string
  reason?: string
}

export interface TextileFirmQuote {
  rfqId: string
  claimToken?: string
  status: string
  reason?: string
  quote?: {
    sellAmount: string
    buyAmount: string
    feeAmount: string
    takerPays: string
    rateRay?: string
    expiresAt: string
    orderDeadline?: string
    reactor: string
    taker: string
  }
  transactions?: {
    approval?: { to: string; data: Hex; value: string; chainId: number }
    swap: { to: string; data: Hex; value: string; chainId: number }
  }
}

async function postJson<T>(url: string, body: unknown, headers: Record<string, string> = {}, timeoutMs = 75_000): Promise<{ status: number; json: T }> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  })
  const json = await response.json().catch(() => ({})) as T
  return { status: response.status, json }
}

function errorMessage(json: unknown, fallback: string): string {
  const j = json as { error?: { message?: string; details?: { reason?: string } }; message?: string }
  return j.error?.details?.reason || j.error?.message || j.message || fallback
}

export async function previewQuote(apiBase: string, sellAmountAtomic: bigint): Promise<TextilePreview> {
  const { status, json } = await postJson<{ data?: TextilePreview }>(`${apiBase}/rfq/preview`, {
    chainId: CELO_CHAIN_ID,
    sellToken: USDT,
    buyToken: CNGN,
    sellAmount: sellAmountAtomic.toString(),
  }, {}, 20_000)
  if (status < 200 || status >= 300 || !json.data) throw new Error(errorMessage(json, `Textile preview failed (${status}).`))
  return json.data
}

export interface TakerProof { nonce: Hex; issuedAt: number; signature: Hex }

export async function requestFirmQuote(
  apiBase: string,
  sellAmountAtomic: bigint,
  taker: Address,
  signProof: () => Promise<TakerProof>,
): Promise<TextileFirmQuote> {
  const body = {
    chainId: CELO_CHAIN_ID,
    sellToken: USDT,
    buyToken: CNGN,
    sellAmount: sellAmountAtomic.toString(),
    taker,
    // Keyless flow: do not ask Textile to add its attribution; we append the
    // hackathon ERC-8021 tag ourselves, per Loops guidance.
    includeAttribution: false,
  }
  let result = await postJson<{ data?: TextileFirmQuote }>(`${apiBase}/rfq/request`, body)
  if (result.status === 401 && errorMessage(result.json, '') === 'proof_of_control_required') {
    result = await postJson<{ data?: TextileFirmQuote }>(`${apiBase}/rfq/request`, { ...body, takerProof: await signProof() })
  }
  if (result.status < 200 || result.status >= 300 || !result.json.data) {
    throw new Error(errorMessage(result.json, `Textile firm quote failed (${result.status}).`))
  }
  return result.json.data
}

export function validateFirmQuote(firm: TextileFirmQuote, expected: { taker: Address; sellAmountAtomic: bigint; now?: number }): string[] {
  const reasons: string[] = []
  if (firm.status !== 'quoted' || !firm.quote || !firm.transactions?.swap) {
    return [`Textile did not return a firm quote${firm.reason ? `: ${firm.reason}` : ''}.`]
  }
  const q = firm.quote
  const swap = firm.transactions.swap
  if (!isAddress(q.taker) || getAddress(q.taker) !== expected.taker) reasons.push('Quote taker does not match the connected wallet.')
  if (!isAddress(q.reactor) || getAddress(q.reactor) !== TEXTILE_REACTOR) reasons.push('Quote reactor is not the expected Textile LimitOrderReactor on Celo.')
  if (!isAddress(swap.to) || getAddress(swap.to) !== TEXTILE_REACTOR) reasons.push('Swap transaction target is not the Textile reactor.')
  if (swap.chainId !== CELO_CHAIN_ID) reasons.push('Swap transaction is not for Celo mainnet (42220).')
  if (swap.value !== '0') reasons.push('Swap transaction unexpectedly carries native value.')
  if (BigInt(q.takerPays) > expected.sellAmountAtomic) reasons.push('Quote takerPays exceeds the authorised sell amount.')
  if (BigInt(q.buyAmount) <= 0n) reasons.push('Quote buy amount is zero.')
  const expires = Date.parse(q.expiresAt)
  if (!Number.isFinite(expires) || expires <= (expected.now ?? Date.now())) reasons.push('Firm quote has expired; request a fresh quote.')
  return reasons
}

export async function submitSwapHash(apiBase: string, firm: TextileFirmQuote, txHash: Hex): Promise<void> {
  const headers: Record<string, string> = firm.claimToken ? { 'X-Rfq-Claim': firm.claimToken } : {}
  const { status, json } = await postJson(`${apiBase}/rfq/${encodeURIComponent(firm.rfqId)}/submit`, { txHash }, headers, 20_000)
  if (status < 200 || status >= 300) throw new Error(errorMessage(json, `Textile submit failed (${status}).`))
}
