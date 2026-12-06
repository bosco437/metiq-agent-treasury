import { getAddress, isAddress, type Address } from 'viem'

export const CELO_CHAIN_ID = 42220
export const USDT = getAddress('0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e')
export const CNGN = getAddress('0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f')
export const TEXTILE_REACTOR = getAddress('0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3')
export const ERC8004_IDENTITY_REGISTRY = getAddress('0x8004A169FB4a3325136EB29fA0ceB6D2e539a432')
export const USDT_DECIMALS = 6
export const CNGN_DECIMALS = 6

export interface AppConfig {
  rpcUrl: string
  textileApiBase: string
  attributionCode: string
  recipientName: string
  recipientAddress: Address | null
  erc8004AgentId: string
  agentWebUrl: string
}

const clean = (v: unknown) => typeof v === 'string' ? v.trim() : ''

export function loadConfig(env: Record<string, unknown> = import.meta.env): AppConfig {
  const recipient = clean(env.VITE_RECIPIENT_ADDRESS)
  return {
    rpcUrl: clean(env.VITE_CELO_RPC_URL) || 'https://forno.celo.org',
    textileApiBase: (clean(env.VITE_TEXTILE_API_BASE) || 'https://api.textilecredit.com/v2').replace(/\/$/, ''),
    attributionCode: clean(env.VITE_ATTRIBUTION_CODE),
    recipientName: clean(env.VITE_RECIPIENT_NAME),
    recipientAddress: isAddress(recipient) ? getAddress(recipient) : null,
    erc8004AgentId: clean(env.VITE_ERC8004_AGENT_ID),
    agentWebUrl: clean(env.VITE_AGENT_WEB_URL),
  }
}

export function executionBlockers(config: AppConfig): string[] {
  const blockers: string[] = []
  if (!/^[a-z0-9_]{1,32}$/.test(config.attributionCode) || config.attributionCode === 'celo_test1234') {
    blockers.push('Set VITE_ATTRIBUTION_CODE to the code assigned at hackathon registration.')
  }
  if (!config.recipientName) blockers.push('Name the external recipient in VITE_RECIPIENT_NAME.')
  if (!config.recipientAddress) blockers.push('Set a valid external recipient in VITE_RECIPIENT_ADDRESS.')
  return blockers
}
