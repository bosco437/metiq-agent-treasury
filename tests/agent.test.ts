import { describe, expect, it } from 'vitest'
import { executionBlockers, loadConfig } from '../src/lib/config'
import { buildAgentRegistration } from '../src/lib/erc8004'
import { evaluateInstruction, quoteMeetsFloor } from '../src/lib/guardrails'
import { formatAtomic, parseDecimalToAtomic, rateScaled } from '../src/lib/money'
import { receiptLines } from '../src/lib/receipt'
import { validateFirmQuote } from '../src/lib/textile'

const recipient = '0x1111111111111111111111111111111111111111'
const taker = '0x2222222222222222222222222222222222222222'

describe('money', () => {
  it('parses and formats 6-decimal amounts exactly', () => {
    expect(parseDecimalToAtomic('5.25', 6)).toBe(5_250_000n)
    expect(formatAtomic(5_250_000n, 6)).toBe('5.25')
    expect(() => parseDecimalToAtomic('1.0000001', 6)).toThrow(/decimal places/)
  })
  it('computes cNGN per USD₮ rate', () => {
    expect(rateScaled(7_500_000_000n, 5_000_000n, 6, 6)).toBe(1_500_000_000n)
  })
})

describe('guardrails', () => {
  const base = {
    amountUsdt: '5', floorRateCngnPerUsdt: '1400', capUsdt: '20', alreadySpentUsdt: '10',
    recipientName: 'Named Recipient', recipientAddress: recipient,
    allowlist: [{ name: 'Named Recipient', address: recipient }],
  }
  it('accepts an allowlisted instruction inside cap', () => {
    const result = evaluateInstruction(base)
    expect(result.ok).toBe(true)
    expect(result.remainingAfterAtomic).toBe(5_000_000n)
  })
  it('rejects cap breach, sub-$1 amount and non-allowlisted recipient', () => {
    expect(evaluateInstruction({ ...base, amountUsdt: '11' }).ok).toBe(false)
    expect(evaluateInstruction({ ...base, amountUsdt: '0.5' }).reasons.join(' ')).toMatch(/\$1 minimum/)
    expect(evaluateInstruction({ ...base, recipientName: 'Someone Else' }).reasons.join(' ')).toMatch(/allowlist/)
  })
  it('enforces floor rate on firm quote amounts', () => {
    expect(quoteMeetsFloor(7_000_000_000n, 5_000_000n, 1_400_000_000n)).toBe(true)
    expect(quoteMeetsFloor(6_999_999_999n, 5_000_000n, 1_400_000_000n)).toBe(false)
  })
})

describe('config blockers', () => {
  it('locks execution without attribution code and named recipient', () => {
    const blockers = executionBlockers(loadConfig({}))
    expect(blockers).toHaveLength(3)
  })
  it('unlocks with complete public config', () => {
    const config = loadConfig({
      VITE_ATTRIBUTION_CODE: 'metiq_treasury',
      VITE_RECIPIENT_NAME: 'Named Recipient',
      VITE_RECIPIENT_ADDRESS: recipient,
    })
    expect(executionBlockers(config)).toEqual([])
  })
})

describe('Textile firm quote validation', () => {
  const firm = {
    rfqId: 'rfq_test', status: 'quoted',
    quote: {
      sellAmount: '5000000', buyAmount: '7500000000', feeAmount: '5000', takerPays: '5000000',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      reactor: '0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3', taker,
    },
    transactions: { swap: { to: '0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3', data: '0x1234' as const, value: '0', chainId: 42220 } },
  }
  it('accepts a well-formed Celo quote bound to taker', () => {
    expect(validateFirmQuote(firm, { taker, sellAmountAtomic: 5_000_000n })).toEqual([])
  })
  it('rejects wrong taker, overspend and expiry', () => {
    const bad = structuredClone(firm)
    bad.quote.taker = recipient
    bad.quote.takerPays = '6000000'
    bad.quote.expiresAt = new Date(Date.now() - 1000).toISOString()
    const reasons = validateFirmQuote(bad, { taker, sellAmountAtomic: 5_000_000n }).join(' ')
    expect(reasons).toMatch(/taker/)
    expect(reasons).toMatch(/exceeds/)
    expect(reasons).toMatch(/expired/)
  })
})

describe('receipt and ERC-8004 card', () => {
  it('renders rate, fee, hashes and remaining cap', () => {
    const lines = receiptLines({
      recipientName: 'Named Recipient', recipientAddress: recipient,
      sellAtomic: 5_000_000n, buyAtomic: 7_500_000_000n, feeAtomic: 5_000n,
      remainingCapAtomic: 5_000_000n,
      swapHash: '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      payoutHash: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
      rfqId: 'rfq_test', attributionCode: 'metiq_treasury',
    }).join('\n')
    expect(lines).toMatch(/1,500 cNGN per USD₮/)
    expect(lines).toMatch(/Remaining cap: 5 USD₮/)
  })
  it('builds registration JSON without inventing an agent id', () => {
    const card = buildAgentRegistration({})
    expect(card.name).toBe('METIQ Agent Treasury')
    expect(card).not.toHaveProperty('registrations')
  })
})
