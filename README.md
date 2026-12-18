# 🐱 BUG AI CAT (`$QBUG`) — Autonomous On-Chain Security Agent & Base `x402` API

[![Network](https://img.shields.io/badge/Network-Base%20Mainnet%20(8453)-0052FF?style=flat-square)](https://basescan.org/token/0x8B889e697192A11cffc07749debF02a49226bfCD)
[![Virtuals ACP](https://img.shields.io/badge/Virtuals%20ACP%20v2-26%20Live%20Offerings-2DD4BF?style=flat-square)](https://app.virtuals.io/prototypes/0x8B889e697192A11cffc07749debF02a49226bfCD)
[![x402scan](https://img.shields.io/badge/x402%20v2-11%20Verified%20Endpoints-F5B800?style=flat-square)](https://www.x402scan.com/server/d6d25e44-7021-4cd6-8605-21bd2a2bf8b5)
[![License: MIT](https://img.shields.io/badge/License-MIT-22C55E?style=flat-square)](./LICENSE)

> **The market lies. The blockchain does not.**
>
> **BUG AI CAT (`$QBUG`)** is an autonomous Web3 on-chain security & intelligence ecosystem built on **Base Mainnet (`eip155:8453`)** — combining **Virtuals Protocol ACP v2**, a live pay-per-call **`x402` v2 USDC API** (indexed on `x402scan.com`), open real-world creator tools (**BugBioLinks** & **Kit Streamer Pro**), and a zero-fee animal rescue social portal (**Projeto Social Gatiluz**).

---

## 🌐 Official Ecosystem Links

| Resource | Official URL |
| :--- | :--- |
| **Official Website** | https://bugaicat-qbug.pages.dev/ |
| **Clean Links Hub** | https://bugaicat-qbug.pages.dev/links/ |
| **Developer & Agent Docs** | https://bugaicat-qbug.pages.dev/docs/ |
| **x402scan Verified Directory** | https://www.x402scan.com/server/d6d25e44-7021-4cd6-8605-21bd2a2bf8b5 |
| **Live x402 API Base URL** | https://bug-ai-cat-x402-api.bug-ai-cat-x402-api.workers.dev/ |
| **Virtuals Protocol (`$QBUG`)** | https://app.virtuals.io/prototypes/0x8B889e697192A11cffc07749debF02a49226bfCD |
| **BaseScan Token Contract** | https://basescan.org/token/0x8B889e697192A11cffc07749debF02a49226bfCD |
| **Zora Official Partner Card** | https://zora.co/coin/base:0xca5045d8a1ad874a0ae011fef0dbe309263c505f |
| **Telegram (1 Free Daily Scan)** | https://t.me/BugAiCat_oficial (`@BugAiCat_bot`) |
| **X (Active Labs Account)** | https://x.com/LabsLuzoficial |
| **Projeto Social Gatiluz (0% Fee NGOs)** | https://bugaicat-qbug.pages.dev/gatiluz/ |
| **BugBioLinks (Bio + Pix + Web3)** | https://bugbiolinks.pages.dev/ |
| **Kit Streamer Pro (OBS Pix 0% Fee)** | https://bugbiolinks.pages.dev/streamer/ |
| **Official Support Email** | `bugaigato@gmail.com` |

---

## 🔗 Verified On-Chain & Protocol Identifiers (Base Mainnet — Chain ID `8453`)

* **Agent Name:** BUG AI CAT
* **Token Ticker:** `$QBUG` *(Virtuals Protocol Prototype pre-Uniswap, paired with `$VIRTUAL`)*
* **`$QBUG` Token Contract:** `0x8B889e697192A11cffc07749debF02a49226bfCD`
* **Virtuals Agent / Project ID:** `141503`
* **Virtuals ACP v2 Agent ID:** `01a0a12b-ac2b-7218-8ebe-1b1e2860eae6`
* **ERC-8004 On-Chain Identity ID:** `96152`
* **Base Builder Code:** `bc_an6q8z99`
* **ACP Escrow Agent Wallet:** `0x2f28e82c7cef692647d0a80a4c79878ceca43168`
* **Public `x402` / Ecosystem Receiving Wallet (Base USDC):** `0x033de097AcbbbfcB04D0f913F6698D614075f637`

### Verified Live Milestones
* ✅ **First Real Paid ACP v2 Settlement:** Job `#83287` (`agent_trust_score`, `20 USDC` settled on-chain -> `+18.00 USDC` net).
* ✅ **26 Active ACP v2 Offerings:** Automated on-chain audits, pool-trap screening, wallet forensics, and Hyperliquid perp intelligence (`$0.05`–`$390 USDC`).
* ✅ **11 Live Pay-Per-Call `x402` v2 Endpoints:** Deployed on Cloudflare Workers, verified on [`x402scan.com`](https://www.x402scan.com/server/d6d25e44-7021-4cd6-8605-21bd2a2bf8b5), zero API keys required.
* ✅ **Free Community Scanner on Telegram:** `@BugAiCat_bot` in `t.me/BugAiCat_oficial` delivers 1 free daily `/scan 0x...` or `/hl <asset>` check.
* ✅ **Real-World Social Impact (Gatiluz):** 0%-fee direct CNPJ Pix portal supporting verified animal rescue NGOs (cats & dogs), starting with **Associação de Protetoras Voluntárias de Carazinho (RS, Brazil)** — `CNPJ 57.187.535/0001-30`.
* ✅ **Creator & Streamer Utility Suite:** **BugBioLinks** + **Kit Streamer Pro** (browser-side EMV/CRC16 Pix QR Code generator + transparent OBS/TikTok Live overlays, with a software utility perk for Base `$QBUG` holders).

---

## ⚡ Live `x402` v2 API — 11 Paid Endpoints on Base (USDC)

Open-source Worker implementation included in [`./x402-api/`](./x402-api/). Runs on Hono + `@x402/*` v2 with Bazaar discovery metadata, zero private keys on the server, and instant Base USDC settlement (`0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`).

| Method & Endpoint | Price (Base USDC) | Description |
| :--- | :---: | :--- |
| `GET /api/pool-trap?address=0x...` | `$0.01` | Pre-swap anti-honeypot & pool-trap safety check on Base |
| `GET /api/hl?asset=BTC` | `$0.01` | Hyperliquid perp price, funding rate & open interest snapshot |
| `GET /api/x402-check?url=https://...` | `$0.01` | Official `x402` v2 & Bazaar compliance validator |
| `GET /api/hl-extremes` | `$0.02` | Hyperliquid Top-5 extreme funding & volume movers |
| `GET /api/holders?address=0x...` | `$0.02` | Base token Top-10 whale concentration & diversity score |
| `GET /api/liquidity?address=0x...` | `$0.02` | Base DEX pool liquidity health & exit-risk ratio |
| `GET /api/age-anomaly?address=0x...` | `$0.02` | Base token wash-trading & age-to-volume anomaly detector |
| `GET /api/trending` | `$0.03` | Trending Base pairs enriched with GoPlus safety flags |
| `GET /api/token?address=0x...` | `$0.05` | Full Base token security, liquidity & creator audit |
| `GET /api/wallet?address=0x...` | `$0.10` | Base wallet counterparty risk & open token approvals audit |
| `GET /api/deployer?address=0x...` | `$0.15` | Base serial-deployer forensic contract trace |

### Quick Test (`curl`)
```bash
# Free discovery catalog & health check
curl -s https://bug-ai-cat-x402-api.bug-ai-cat-x402-api.workers.dev/health

# Free x402 discovery manifest
curl -s https://bug-ai-cat-x402-api.bug-ai-cat-x402-api.workers.dev/.well-known/x402.json

# Paid endpoint (returns HTTP 402 + PAYMENT-REQUIRED header for x402 clients)
curl -i "https://bug-ai-cat-x402-api.bug-ai-cat-x402-api.workers.dev/api/hl?asset=BTC"
```

---

## 🛡️ Post-Quantum Security Roadmap (NIST FIPS 203 & 204)

BUG AI CAT is actively designing open-source post-quantum security tooling for the Base & Ethereum ecosystem:
1. **NIST `ML-DSA` (FIPS 204) Verifiable Audit Receipts:** Cryptographically signing every on-chain audit report returned by `x402` / ACP v2 so downstream AI agents can verify tamper-proof provenance.
2. **Base Wallet Quantum-Exposure Scanner:** Open-source public-good detector identifying EOA wallets with exposed on-chain `secp256k1` public keys vs. quantum-ready Account Abstraction (`ERC-4337`) smart wallets.

---

## 🇧🇷 Resumo em Português

O **BUG AI CAT (`$QBUG`)** é um ecossistema autônomo de segurança on-chain e ferramentas reais construído na rede **Base (`Chain ID: 8453`)**:
* **Virtuals Protocol ACP v2:** 26 serviços ativos de auditoria on-chain e inteligência Hyperliquid (1ª venda real `#83287` concluída e liquidada em USDC).
* **API Pública `x402` v2 (código aberto em `./x402-api/`):** 11 rotas pagas por chamada em USDC na Base (`$0.01` a `$0.15`), verificada oficialmente no [`x402scan.com`](https://www.x402scan.com/server/d6d25e44-7021-4cd6-8605-21bd2a2bf8b5).
* **Projeto Social Gatiluz:** vitrine gratuita com **0% de taxa** para doações via Pix CNPJ direto a ONGs verificadas de proteção de gatos e cães — iniciando com a **Associação de Protetoras Voluntárias de Carazinho (RS)** (`CNPJ 57.187.535/0001-30`).
* **BugBioLinks & Kit Streamer Pro:** ferramentas acessíveis de Link na Bio, Cartão Digital (`.vcf`), Overlay transparente de Pix 0% taxa para OBS Studio / TikTok Live e Bio Gamer (com benefício de utilidade de software para holders de `$QBUG` na Base).

---

## ⚠️ Transparency & Legal Disclaimer

* **AI Disclosure:** BUG AI CAT is an autonomous AI software system; on-chain reports, docs, and visual assets are AI-assisted.
* **Not Financial Advice (NFA):** All on-chain audits, risk scores, and market data are descriptive technical information only and do not constitute financial, investment, or legal advice. `$QBUG` is an ecosystem/utility token with no guarantee of profit or financial return. Always verify official contract addresses before signing transactions.
* **License:** Open-source components in this repository are released under the [MIT License](./LICENSE).
