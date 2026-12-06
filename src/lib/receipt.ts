import type { Address, Hex } from 'viem'
import { CNGN_DECIMALS, USDT_DECIMALS } from './config'
import { formatAtomic, formatRateScaled, rateScaled } from './money'

export interface TreasuryReceipt {
  recipientName: string
  recipientAddress: Address
  sellAtomic: bigint
  buyAtomic: bigint
  feeAtomic: bigint
  remainingCapAtomic: bigint
  approvalHash?: Hex
  swapHash: Hex
  payoutHash: Hex
  rfqId: string
  attributionCode: string
  erc8004AgentId?: string
}

export function receiptLines(r: TreasuryReceipt): string[] {
  const rate = formatRateScaled(rateScaled(r.buyAtomic, r.sellAtomic, CNGN_DECIMALS, USDT_DECIMALS))
  return [
    `Paid ${r.recipientName} (${r.recipientAddress})`,
    `Converted ${formatAtomic(r.sellAtomic, USDT_DECIMALS)} USD₮ → ${formatAtomic(r.buyAtomic, CNGN_DECIMALS)} cNGN`,
    `Effective rate: ${rate} cNGN per USD₮`,
    `Textile protocol fee inside takerPays: ${formatAtomic(r.feeAtomic, USDT_DECIMALS)} USD₮`,
    `Remaining cap: ${formatAtomic(r.remainingCapAtomic, USDT_DECIMALS)} USD₮`,
    `Textile RFQ: ${r.rfqId}`,
    ...(r.approvalHash ? [`Approval tx: ${r.approvalHash}`] : []),
    `Conversion tx: ${r.swapHash}`,
    `Payout tx: ${r.payoutHash}`,
    `Attribution code: ${r.attributionCode}`,
    ...(r.erc8004AgentId ? [`ERC-8004 agent ID: ${r.erc8004AgentId}`] : []),
  ]
}
