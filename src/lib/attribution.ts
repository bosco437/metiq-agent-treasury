import { toDataSuffix } from '@celo/attribution-tags'
import { concat, type Hex } from 'viem'

export function attributionSuffix(code: string): Hex {
  if (!/^[a-z0-9_]{1,32}$/.test(code)) throw new Error('Attribution code must be 1–32 chars of a-z, 0-9 or _.')
  return toDataSuffix(code) as Hex
}

export function tagCalldata(data: Hex, code: string): Hex {
  return concat([data, attributionSuffix(code)])
}
