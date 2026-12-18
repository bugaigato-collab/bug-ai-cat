# BUG AI CAT ($QBUG) — API Paga `x402` na Rede Base (USDC)

API HTTP oficial de segurança on-chain e sinais da Hyperliquid do **BUG AI CAT**, usando o padrão aberto **`x402`** (HTTP `402 Payment Required`) com pagamento automático por chamada em **USDC na rede Base (`eip155:8453`)**.

- **Custo de hospedagem:** **R$ 0,00** (roda no plano gratuito do Cloudflare Workers, Render ou Vercel)
- **Custo de IA por chamada:** **R$ 0,00** (usa o motor determinístico ao vivo em `src/onchain.mjs`)
- **Segurança máxima:** **NENHUMA chave privada no servidor** — apenas o endereço público da carteira que **recebe** os USDC (`0x033de097AcbbbfcB04D0f913F6698D614075f637`)

---

## Rotas disponíveis

### Gratuitas (descoberta)
- `GET /` — Catálogo público em JSON com todas as rotas, preços e endereços oficiais
- `GET /health` — Status ao vivo do serviço

### Pagas via `x402` (USDC na Base Mainnet — `eip155:8453`)
| Rota | Parâmetro | Preço | O que retorna |
|---|---|---|---|
| `GET /api/hl` | `?asset=BTC` | **$0.05 USDC** | Preço mark/oracle, variação 24h, funding anualizado, open interest e regime na Hyperliquid |
| `GET /api/trending` | *(nenhum)* | **$0.10 USDC** | Top tokens ativos na Base enriquecidos com liquidez (DexScreener) e segurança (GoPlus) |
| `GET /api/token` | `?address=0x...` | **$0.15 USDC** | Auditoria ao vivo de token na Base (DexScreener + GoPlus + Blockscout + deployer + veredito `CHECK`/`CAUTION`/`RUN`) |
| `GET /api/wallet` | `?address=0x...` | **$0.25 USDC** | Auditoria de carteira na Base, aprovações abertas de tokens, alertas GoPlus e nota conservadora de confiança |
| `GET /api/deployer` | `?address=0x...` | **$0.35 USDC** | Rastreamento de criador de contratos na Base (histórico de lançamentos e alerta de *serial deployer*) |

---

## Como rodar e testar localmente (grátis)

```bash
cd C:\meu-agente-virtuals\x402-api
npm start
```

O servidor sobe em `http://127.0.0.1:4020`:
- `GET http://127.0.0.1:4020/` retorna `200 OK` com o catálogo.
- `GET http://127.0.0.1:4020/api/hl?asset=BTC` (sem pagamento) retorna **`402 Payment Required`** com o cabeçalho oficial `PAYMENT-REQUIRED` (`x402` V2 + metadados **Bazaar**).

---

## Como publicar de graça na internet (R$ 0,00)

### Opção 1 — Cloudflare Workers (Recomendada: 100.000 chamadas grátis/dia)
1. Crie uma conta gratuita em `dash.cloudflare.com` (sem cartão de crédito).
2. Rode uma única vez:
   ```bash
   npx wrangler login
   npx wrangler deploy
   ```
3. Seu endereço ficará no ar em `https://bug-ai-cat-x402-api.<seu-subdominio>.workers.dev`.

### Opção 2 — Render / Railway / Vercel (Plano Gratuito)
- Comando de início: `npm start`
- Variáveis de ambiente:
  - `X402_PAY_TO=0x033de097AcbbbfcB04D0f913F6698D614075f637`
  - `X402_NETWORK=eip155:8453`
  - `X402_FACILITATOR_URL=https://facilitator.payai.network` *(1.000 liquidações grátis sem cadastro!)*

---

## Facilitadores gratuitos na Base Mainnet
- **Padrão (pronto para usar sem chave):** **PayAI** (`https://facilitator.payai.network`) — 1.000 liquidações grátis na Base Mainnet sem precisar criar chave de API.
- **Upgrade opcional gratuito (Coinbase CDP + x402 Bazaar):** crie uma conta gratuita no Coinbase Developer Platform (`portal.cdp.coinbase.com`) para ter **1.000 liquidações grátis todo mês** + listagem automática no catálogo **x402 Bazaar**.
