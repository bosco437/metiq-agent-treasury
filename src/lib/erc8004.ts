export const identityRegistryAbi = [
  {
    type: 'function', name: 'register', stateMutability: 'nonpayable',
    inputs: [{ name: 'agentURI', type: 'string' }],
    outputs: [{ name: 'agentId', type: 'uint256' }],
  },
  {
    type: 'function', name: 'setAgentURI', stateMutability: 'nonpayable',
    inputs: [{ name: 'agentId', type: 'uint256' }, { name: 'newURI', type: 'string' }],
    outputs: [],
  },
  {
    type: 'event', name: 'Registered',
    inputs: [
      { name: 'agentId', type: 'uint256', indexed: true },
      { name: 'agentURI', type: 'string', indexed: false },
      { name: 'owner', type: 'address', indexed: true },
    ],
  },
] as const

export function buildAgentRegistration(input: { webUrl?: string; agentId?: string }) {
  const services = input.webUrl
    ? [{ name: 'web', endpoint: input.webUrl }]
    : []
  return {
    type: 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1',
    name: 'METIQ Agent Treasury',
    description: 'Guardrailed treasury agent for METIQ: quotes USD₮ to cNGN on Textile FX, enforces a floor rate, spend cap and recipient allowlist, converts on Celo mainnet only with the owner wallet signature, pays a named external recipient in cNGN, and returns a receipt.',
    services,
    x402Support: false,
    active: true,
    ...(input.agentId ? {
      registrations: [{
        agentId: Number(input.agentId),
        agentRegistry: 'eip155:42220:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432',
      }],
    } : {}),
  }
}

export function agentRegistrationDataUri(input: { webUrl?: string; agentId?: string }): string {
  const json = JSON.stringify(buildAgentRegistration(input))
  const base64 = btoa(unescape(encodeURIComponent(json)))
  return `data:application/json;base64,${base64}`
}
