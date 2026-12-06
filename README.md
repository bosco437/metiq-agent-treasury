# METIQ Agent Treasury

Guardrailed USD₮ → cNGN treasury agent for **METIQ**, built for Celo's **Agents Open for Business** hackathon, Stablecoin Corridors track.

**Tagline:** Convert only at your rate, only within your cap, only to your named recipient.

![METIQ Agent Treasury UI](docs/screenshot-home.png)

## What it does

A school, agent, or treasury owner gives a capped instruction:

> Convert this USD₮ to cNGN and pay this named recipient, only if the rate is at or better than my floor.

The agent then:

1. Previews a USD₮ → cNGN quote on **Textile FX** (Celo mainnet, chain 42220).
2. Enforces the owner's **floor rate**, **total spend cap** (including already-spent amount), and **recipient allowlist** (name + address must both match).
3. Requests a **firm Textile RFQ** bound to the owner's wallet. Keyless flow: the wallet signs Textile `TakerControl` proof-of-control only if Textile asks for it.
4. Re-validates the firm quote: taker, reactor, chain, native value, `takerPays` cap, expiry, and floor rate. Any failure stops before approval.
5. Approves exactly `takerPays` USD₮ to the Textile reactor if allowance is short, waits for confirmation, re-checks quote expiry, then sends `transactions.swap` with the hackathon **ERC-8021 attribution tag** appended.
6. Reports the swap hash to Textile, waits for the receipt, verifies the cNGN balance actually increased by at least the quoted buy amount, then sends a tagged cNGN `transfer` to the named external recipient.
7. Returns a receipt with effective rate, protocol fee, RFQ id, approval/conversion/payout hashes, attribution code, ERC-8004 agent ID if configured, and remaining cap.

The agent never sees a private key or seed phrase. Every signature happens in the owner's wallet.

## Why this is a real job

METIQ serves Nigerian schools and commission agents who think and settle in naira, while some customers or partners may hold USD₮. This agent turns a dollar-stablecoin balance into a cNGN payout to a named person without giving an autonomous system open-ended spending power: the owner sets the floor, the cap, and the only recipient it may pay.

## Contracts and corridors (Celo mainnet)

| Item | Address |
|---|---|
| USD₮ (6 decimals) | `0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e` |
| cNGN (6 decimals) | `0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f` |
| Textile LimitOrderReactor | `0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3` |
| ERC-8004 Identity Registry | `0x8004A169FB4a3325136EB29fA0ceB6D2e539a432` |

## Run locally

```bash
npm install
cp .env.example .env
npm run dev
```

Preview quotes work with no wallet and no recipient configured. Execution stays locked until public config is complete:

```bash
VITE_ATTRIBUTION_CODE=<code assigned at hackathon registration>
VITE_RECIPIENT_NAME=<named external recipient>
VITE_RECIPIENT_ADDRESS=<recipient Celo address>
```

Optional after registration/deployment:

```bash
VITE_ERC8004_AGENT_ID=<id from Registered event>
VITE_AGENT_WEB_URL=<public demo URL>
```

Never put a private key or seed phrase in `.env` or anywhere in this repo.

## ERC-8004 identity

The UI includes a **Register ERC-8004 identity** action. It sends a tagged `register(agentURI)` transaction to the Celo Identity Registry from the owner wallet and reads the agent ID from the `Registered` event. The registration JSON is generated in `src/lib/erc8004.ts`; a static copy lives at `public/agent-card.json`. After registration, set `VITE_ERC8004_AGENT_ID` and redeploy so receipts carry the ID. If using a hosted agent card, update its `registrations` entry with the returned ID and call `setAgentURI` if the URI changes.

## Safety properties

- Execution disabled without attribution code + named allowlisted recipient.
- Recipient must differ from the signing wallet.
- Firm-quote validation before approval; floor re-checked on firm amounts, not just preview.
- Exact-amount approval (`takerPays`), with USDT-style allowance reset when needed.
- Quote expiry re-checked after approval.
- Payout stopped if cNGN balance increase is below quoted buy amount.
- Cap spend persisted locally after a successful payout; remaining cap shown on receipt.
- Attribution tag appended to approval, conversion, payout, and ERC-8004 registration calldata via `@celo/attribution-tags`.

## Tests and build

```bash
npm test
npm run build
```

Tests cover money parsing/rate math, guardrails, config blockers, Textile firm-quote validation, receipt rendering, and ERC-8004 card generation.

## Submission materials

- `docs/submission.md` — copy, checklist, and exact fields still needing real values.
- `docs/demo-video-script.md` — 90-second walkthrough script.
- `docs/screenshot-home.png` — UI screenshot.
- `public/logo.svg` — logo.
- `public/agent-card.json` — ERC-8004 registration JSON template.

## Official references checked 3 Dec 2026

- Agents Open for Business: https://www.loops.house/agents-open-for-business
- Textile FX docs: https://fx-docs.textilecredit.com/
- Textile RFQ API v2: https://fx-docs.textilecredit.com/api/v2/rfq.html
- Textile authentication / proof of control: https://fx-docs.textilecredit.com/api/v2/authentication.html
- ERC-8004 on Celo: https://docs.celo.org/build-on-celo/build-with-ai/8004
- Attribution tags: https://github.com/celo-org/attribution-tags

Deadline: **Mon 7 Dec 2026, 09:00 GMT / 10:00 WAT**.
