# Submission copy and checklist — METIQ Agent Treasury

Deadline: Mon 7 Dec 2026, 09:00 GMT / 10:00 WAT.
Track: Stablecoin Corridors (Textile FX).

## Name
METIQ Agent Treasury

## Tagline
Convert only at your rate, only within your cap, only to your named recipient.

## Short description
METIQ Agent Treasury is a guardrailed treasury agent for a Nigerian school platform. The owner sets an amount, a floor cNGN-per-USD₮ rate, a total spend cap, and one named external recipient. The agent previews and then firm-quotes USD₮ → cNGN on Textile FX, stops if the firm quote breaks the floor or cap, converts on Celo mainnet only with the owner's wallet signature, pays the recipient in cNGN, and returns a receipt with rate, fee, hashes, and remaining cap. Every transaction carries the hackathon attribution tag, and the agent registers an ERC-8004 identity.

## Named user / real job
METIQ (Nigerian school-management platform) needs naira settlement for schools/agents while some balances may arrive in USD₮. The job is a capped, floor-protected conversion and payout to a named external recipient, without giving an agent open-ended spending power.
[CONFIRM BEFORE SUBMITTING: name the actual recipient and their relationship/job in one sentence. Do not invent traction.]

## Corridor
USD₮ → cNGN on Celo mainnet (42220) via Textile FX RFQ.
- USD₮: 0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e
- cNGN: 0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f
- Textile reactor: 0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3

## Fields that must be filled with real values before submitting
- Public GitHub repo URL: [PENDING — Synny approves account/repo]
- Demo URL: [PENDING — deploy after config is set]
- Attribution code: [PENDING — assigned at registration]
- Owner / payout wallet (Celo, prizes paid in CELO): [PENDING — Synny public address only]
- External recipient name + address: [PENDING — real recipient outside the team, not funded by the team]
- ERC-8004 agent ID + registration tx hash: [PENDING — owner-signed registration]
- Tagged Textile conversion tx hash: [PENDING — owner-signed mainnet conversion, at least 1 USD₮]
- Tagged cNGN payout tx hash: [PENDING — payment reaching external recipient]
- Approval tx hash (if allowance was needed): [PENDING / N/A]
- Demo video URL: [PENDING — record from docs/demo-video-script.md]
- Screenshots: docs/screenshot-home.png plus receipt screenshot after the real run [PENDING receipt shot]

## Hard-requirement checklist
- [ ] Registered on Loops before deadline; follow @Celo and @CeloDevs on X.
- [ ] Public GitHub repo at registration and still resolving at judging; code written during hackathon window from 20 Nov.
- [ ] Attribution code set in VITE_ATTRIBUTION_CODE before the first counted transaction.
- [ ] ERC-8004 identity registered on Celo mainnet; agent ID recorded from Registered event.
- [ ] At least one tagged Textile FX USD₮ → cNGN conversion on Celo mainnet in the product flow.
- [ ] Local-stablecoin payment reached a recipient outside the team (not self-trading, not a maker/pool/router/exchange wallet, not funded by the team).
- [ ] Entry lists wallets, corridor, and sample conversion/payout hashes.
- [ ] Demo URL, screenshots, logo, tagline, description, and short walkthrough video attached.
- [ ] Payout wallet on Celo registered.
- [ ] No private key/seed anywhere in repo, video, or submission.

## Honest status at local-build time
Code, tests, UI, receipt flow, ERC-8004 registration action, submission copy, screenshot, logo, and demo script are prepared locally. No mainnet transaction has been signed or broadcast, no repo has been published, and no entry has been submitted. The entry only becomes scoreable after the pending real-world steps above are completed by Synny.
