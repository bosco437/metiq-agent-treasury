import {
  createPublicClient, createWalletClient, custom, encodeFunctionData, erc20Abi,
  http, parseEventLogs, toHex, type Address, type Hex,
} from 'viem'
import { celo } from 'viem/chains'
import { tagCalldata } from './attribution'
import { CELO_CHAIN_ID, CNGN, ERC8004_IDENTITY_REGISTRY, TEXTILE_REACTOR, USDT, type AppConfig } from './config'
import { agentRegistrationDataUri, identityRegistryAbi } from './erc8004'
import { quoteMeetsFloor, type GuardrailResult } from './guardrails'
import type { TreasuryReceipt } from './receipt'
import { requestFirmQuote, submitSwapHash, validateFirmQuote, type TakerProof } from './textile'

type EthereumProvider = {
  request: (args: { method: string; params?: unknown }) => Promise<unknown>
}

export function injectedProvider(): EthereumProvider {
  const provider = (globalThis as { ethereum?: EthereumProvider }).ethereum
  if (!provider) throw new Error('No browser wallet found. Open this page in a wallet browser or install a Celo-compatible wallet.')
  return provider
}

export async function connectWallet(config: AppConfig): Promise<Address> {
  const provider = injectedProvider()
  const accounts = await provider.request({ method: 'eth_requestAccounts' }) as string[]
  if (!accounts?.[0]) throw new Error('Wallet returned no account.')
  await ensureCelo(provider)
  void config
  return accounts[0] as Address
}

async function ensureCelo(provider: EthereumProvider) {
  const chainId = await provider.request({ method: 'eth_chainId' }) as string
  if (parseInt(chainId, 16) === CELO_CHAIN_ID) return
  await provider.request({
    method: 'wallet_switchEthereumChain',
    params: [{ chainId: `0x${CELO_CHAIN_ID.toString(16)}` }],
  })
}

function clients(config: AppConfig, account: Address) {
  const provider = injectedProvider()
  const publicClient = createPublicClient({ chain: celo, transport: http(config.rpcUrl) })
  const walletClient = createWalletClient({ account, chain: celo, transport: custom(provider as never) })
  return { publicClient, walletClient }
}

async function signTakerProof(config: AppConfig, account: Address): Promise<TakerProof> {
  const { walletClient } = clients(config, account)
  const nonce = toHex(crypto.getRandomValues(new Uint8Array(32)))
  const issuedAt = Date.now()
  const signature = await walletClient.signTypedData({
    account,
    domain: { name: 'Textile Taker Control', version: '1', chainId: CELO_CHAIN_ID },
    types: {
      TakerControl: [
        { name: 'taker', type: 'address' },
        { name: 'chainId', type: 'uint256' },
        { name: 'nonce', type: 'bytes32' },
        { name: 'issuedAt', type: 'uint256' },
      ],
    },
    primaryType: 'TakerControl',
    message: { taker: account, chainId: BigInt(CELO_CHAIN_ID), nonce, issuedAt: BigInt(issuedAt) },
  })
  return { nonce, issuedAt, signature }
}

export type Progress = (message: string) => void

export async function executeTreasury(input: {
  config: AppConfig
  account: Address
  guardrails: GuardrailResult
  recipientName: string
  onProgress?: Progress
}): Promise<TreasuryReceipt> {
  const { config, account, guardrails } = input
  const progress = input.onProgress ?? (() => {})
  if (!guardrails.ok || !guardrails.recipient) throw new Error(guardrails.reasons.join(' '))
  const recipient = guardrails.recipient
  if (recipient.toLowerCase() === account.toLowerCase()) {
    throw new Error('Recipient must be outside the team / different from the signing wallet.')
  }
  const { publicClient, walletClient } = clients(config, account)
  await ensureCelo(injectedProvider())

  const [usdtBalance, cngnBefore] = await Promise.all([
    publicClient.readContract({ address: USDT, abi: erc20Abi, functionName: 'balanceOf', args: [account] }),
    publicClient.readContract({ address: CNGN, abi: erc20Abi, functionName: 'balanceOf', args: [account] }),
  ])
  if (usdtBalance < guardrails.amountAtomic) throw new Error('Connected wallet does not hold enough USD₮ for this instruction.')

  progress('Requesting firm Textile FX quote…')
  const firm = await requestFirmQuote(config.textileApiBase, guardrails.amountAtomic, account, () => signTakerProof(config, account))
  const validation = validateFirmQuote(firm, { taker: account, sellAmountAtomic: guardrails.amountAtomic })
  if (validation.length) throw new Error(validation.join(' '))
  const quote = firm.quote!
  const buyAtomic = BigInt(quote.buyAmount)
  const takerPays = BigInt(quote.takerPays)
  if (!quoteMeetsFloor(buyAtomic, takerPays, guardrails.floorRateScaled)) {
    throw new Error('Firm quote is below your floor rate. Nothing was approved or sent.')
  }

  let approvalHash: Hex | undefined
  const allowance = await publicClient.readContract({
    address: USDT, abi: erc20Abi, functionName: 'allowance', args: [account, TEXTILE_REACTOR],
  })
  if (allowance < takerPays) {
    if (allowance > 0n) {
      progress('Resetting USD₮ allowance for the Textile reactor…')
      const resetData = encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [TEXTILE_REACTOR, 0n] })
      const resetHash = await walletClient.sendTransaction({ account, to: USDT, data: tagCalldata(resetData, config.attributionCode), value: 0n })
      const resetReceipt = await publicClient.waitForTransactionReceipt({ hash: resetHash })
      if (resetReceipt.status !== 'success') throw new Error('Allowance reset transaction failed.')
    }
    progress('Approving exactly takerPays USD₮ to the Textile reactor…')
    const approveData = encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [TEXTILE_REACTOR, takerPays] })
    approvalHash = await walletClient.sendTransaction({ account, to: USDT, data: tagCalldata(approveData, config.attributionCode), value: 0n })
    const approvalReceipt = await publicClient.waitForTransactionReceipt({ hash: approvalHash })
    if (approvalReceipt.status !== 'success') throw new Error('Approval transaction failed.')
  }

  if (Date.now() >= Date.parse(quote.expiresAt)) throw new Error('Quote expired during approval. Request a fresh quote; nothing was swapped.')

  progress('Sending tagged Textile conversion…')
  const swap = firm.transactions!.swap
  const swapHash = await walletClient.sendTransaction({
    account,
    to: swap.to as Address,
    data: tagCalldata(swap.data, config.attributionCode),
    value: BigInt(swap.value),
  })
  // Reporting is a courtesy; settlement is reconciled on-chain by Textile.
  submitSwapHash(config.textileApiBase, firm, swapHash).catch(() => {})
  const swapReceipt = await publicClient.waitForTransactionReceipt({ hash: swapHash })
  if (swapReceipt.status !== 'success') throw new Error(`Conversion transaction failed: ${swapHash}`)

  const cngnAfter = await publicClient.readContract({ address: CNGN, abi: erc20Abi, functionName: 'balanceOf', args: [account] })
  const received = cngnAfter > cngnBefore ? cngnAfter - cngnBefore : 0n
  if (received < buyAtomic) {
    throw new Error(`Conversion mined (${swapHash}) but cNGN balance increased by less than the quoted buy amount. Payout stopped for manual review.`)
  }

  progress('Sending tagged cNGN payout to the named recipient…')
  const payoutData = encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [recipient, buyAtomic] })
  const payoutHash = await walletClient.sendTransaction({ account, to: CNGN, data: tagCalldata(payoutData, config.attributionCode), value: 0n })
  const payoutReceipt = await publicClient.waitForTransactionReceipt({ hash: payoutHash })
  if (payoutReceipt.status !== 'success') throw new Error(`Payout transaction failed: ${payoutHash}`)

  return {
    recipientName: input.recipientName,
    recipientAddress: recipient,
    sellAtomic: takerPays,
    buyAtomic,
    feeAtomic: BigInt(quote.feeAmount),
    remainingCapAtomic: guardrails.remainingBeforeAtomic > takerPays ? guardrails.remainingBeforeAtomic - takerPays : 0n,
    approvalHash,
    swapHash,
    payoutHash,
    rfqId: firm.rfqId,
    attributionCode: config.attributionCode,
    erc8004AgentId: config.erc8004AgentId || undefined,
  }
}

export async function registerErc8004(input: { config: AppConfig; account: Address; onProgress?: Progress }): Promise<{ agentId: string; hash: Hex; agentURI: string }> {
  const { config, account } = input
  if (!config.attributionCode) throw new Error('Set the attribution code before registering, so the registration transaction is tagged.')
  const { publicClient, walletClient } = clients(config, account)
  await ensureCelo(injectedProvider())
  const agentURI = agentRegistrationDataUri({ webUrl: config.agentWebUrl || undefined })
  const data = encodeFunctionData({ abi: identityRegistryAbi, functionName: 'register', args: [agentURI] })
  input.onProgress?.('Sending tagged ERC-8004 registration…')
  const hash = await walletClient.sendTransaction({
    account, to: ERC8004_IDENTITY_REGISTRY,
    data: tagCalldata(data, config.attributionCode), value: 0n,
  })
  const receipt = await publicClient.waitForTransactionReceipt({ hash })
  if (receipt.status !== 'success') throw new Error(`ERC-8004 registration failed: ${hash}`)
  const logs = parseEventLogs({ abi: identityRegistryAbi, logs: receipt.logs, eventName: 'Registered' })
  const agentId = logs[0]?.args.agentId?.toString()
  if (!agentId) throw new Error(`Registration mined (${hash}) but no Registered event was found. Check the explorer before retrying.`)
  return { agentId, hash, agentURI }
}
