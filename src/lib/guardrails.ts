import { getAddress, isAddress, type Address } from 'viem'
import { CNGN_DECIMALS, USDT_DECIMALS } from './config'
import { parseDecimalToAtomic, rateScaled } from './money'

export interface TreasuryInstruction {
  amountUsdt: string
  floorRateCngnPerUsdt: string
  capUsdt: string
  alreadySpentUsdt: string
  recipientName: string
  recipientAddress: string
  allowlist: Array<{ name: string; address: string }>
}

export interface GuardrailResult {
  ok: boolean
  reasons: string[]
  amountAtomic: bigint
  capAtomic: bigint
  spentAtomic: bigint
  remainingBeforeAtomic: bigint
  remainingAfterAtomic: bigint
  floorRateScaled: bigint
  recipient: Address | null
}

export function evaluateInstruction(input: TreasuryInstruction): GuardrailResult {
  const reasons: string[] = []
  let amountAtomic = 0n, capAtomic = 0n, spentAtomic = 0n, floorRateScaled = 0n
  try { amountAtomic = parseDecimalToAtomic(input.amountUsdt, USDT_DECIMALS) } catch (e) { reasons.push((e as Error).message) }
  try { capAtomic = parseDecimalToAtomic(input.capUsdt, USDT_DECIMALS) } catch (e) { reasons.push(`Cap: ${(e as Error).message}`) }
  try { spentAtomic = input.alreadySpentUsdt.trim() === '0' ? 0n : parseDecimalToAtomic(input.alreadySpentUsdt, USDT_DECIMALS) } catch (e) { reasons.push(`Already spent: ${(e as Error).message}`) }
  try { floorRateScaled = parseDecimalToAtomic(input.floorRateCngnPerUsdt, 6) } catch (e) { reasons.push(`Floor rate: ${(e as Error).message}`) }

  if (amountAtomic > 0n && amountAtomic < 1_000_000n) reasons.push('Textile FX firm quotes have a default $1 minimum; use at least 1 USD₮.')
  const remainingBeforeAtomic = capAtomic > spentAtomic ? capAtomic - spentAtomic : 0n
  if (amountAtomic > remainingBeforeAtomic) reasons.push('Amount exceeds the remaining treasury cap.')

  let recipient: Address | null = null
  if (!input.recipientName.trim()) reasons.push('Recipient must be named.')
  if (!isAddress(input.recipientAddress)) reasons.push('Recipient address is invalid.')
  else {
    recipient = getAddress(input.recipientAddress)
    const allowed = input.allowlist.some((entry) =>
      entry.name.trim().toLowerCase() === input.recipientName.trim().toLowerCase() &&
      isAddress(entry.address) && getAddress(entry.address) === recipient,
    )
    if (!allowed) reasons.push('Recipient is not on the allowlist (name and address must both match).')
  }

  return {
    ok: reasons.length === 0,
    reasons,
    amountAtomic,
    capAtomic,
    spentAtomic,
    remainingBeforeAtomic,
    remainingAfterAtomic: remainingBeforeAtomic > amountAtomic ? remainingBeforeAtomic - amountAtomic : 0n,
    floorRateScaled,
    recipient,
  }
}

export function quoteMeetsFloor(buyAtomic: bigint, sellAtomic: bigint, floorRateScaled: bigint): boolean {
  return rateScaled(buyAtomic, sellAtomic, CNGN_DECIMALS, USDT_DECIMALS) >= floorRateScaled
}
