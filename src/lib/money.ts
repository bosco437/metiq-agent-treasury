export function parseDecimalToAtomic(value: string, decimals: number): bigint {
  const text = value.trim()
  if (!/^\d+(\.\d+)?$/.test(text)) throw new Error(`Enter a positive decimal amount, not “${value}”.`)
  const [whole, fraction = ''] = text.split('.')
  if (fraction.length > decimals) throw new Error(`Use at most ${decimals} decimal places.`)
  const atomic = BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, '0') || '0')
  if (atomic <= 0n) throw new Error('Amount must be greater than zero.')
  return atomic
}

export function formatAtomic(value: bigint, decimals: number, maxFraction = 6): string {
  const negative = value < 0n
  const abs = negative ? -value : value
  const scale = 10n ** BigInt(decimals)
  const whole = abs / scale
  const fraction = (abs % scale).toString().padStart(decimals, '0').slice(0, maxFraction).replace(/0+$/, '')
  return `${negative ? '-' : ''}${whole.toLocaleString('en-US')}${fraction ? `.${fraction}` : ''}`
}

/** cNGN received per 1 USD₮, scaled by 1e6 for exact bigint comparison. */
export function rateScaled(buyAtomic: bigint, sellAtomic: bigint, buyDecimals: number, sellDecimals: number): bigint {
  if (sellAtomic <= 0n) throw new Error('Sell amount must be positive.')
  // (buy / 10^buyDec) / (sell / 10^sellDec) * 1e6
  return (buyAtomic * 10n ** BigInt(sellDecimals) * 1_000_000n) / (sellAtomic * 10n ** BigInt(buyDecimals))
}

export function formatRateScaled(scaled: bigint): string {
  return formatAtomic(scaled, 6, 4)
}
