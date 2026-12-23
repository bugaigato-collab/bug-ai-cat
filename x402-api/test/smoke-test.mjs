/**
 * smoke-test.mjs — Testa ao vivo todas as 11 rotas x402 v2 + facilitador PayAI + motores reais
 */

import { createApp } from "../src/app.mjs";
import {
  getHyperliquidSignal,
  getHyperliquidExtremes,
  getPoolTrapCheck,
  getHolderDiversity,
  getLiquidityHealth,
  getTokenAgeAnomaly,
  checkX402Endpoint,
} from "../src/onchain.mjs";

const app = createApp();
const QBUG = "0x8B889e697192A11cffc07749debF02a49226bfCD";
const AGENT = "0x2f28e82c7cef692647d0a80a4c79878ceca43168";
const PAY_TO = "0x033de097acbbbfcb04d0f913f6698d614075f637";

function assert(cond, msg) {
  if (!cond) throw new Error(`FALHA: ${msg}`);
}

async function decode402(res, expectedAmount, routeLabel) {
  assert(res.status === 402, `${routeLabel}: esperado HTTP 402, recebido ${res.status}`);
  const header = res.headers.get("payment-required") || res.headers.get("PAYMENT-REQUIRED");
  assert(header, `${routeLabel}: cabecalho PAYMENT-REQUIRED ausente`);
  const parsed = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  assert(parsed.x402Version === 2, `${routeLabel}: x402Version esperado 2`);
  const accept = parsed.accepts?.[0];
  assert(accept, `${routeLabel}: accepts[0] ausente`);
  assert(accept.network === "eip155:8453", `${routeLabel}: network incorreto`);
  assert(accept.payTo.toLowerCase() === PAY_TO, `${routeLabel}: payTo incorreto (${accept.payTo})`);
  assert(accept.asset.toLowerCase() === "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", `${routeLabel}: asset USDC incorreto`);
  assert(String(accept.amount) === String(expectedAmount), `${routeLabel}: esperado ${expectedAmount}, recebido ${accept.amount}`);
  assert(parsed.extensions?.bazaar, `${routeLabel}: metadados Bazaar ausentes`);
  return { status: 402, amount: accept.amount, hasBazaar: true };
}

async function main() {
  const rRoot = await app.request("http://localhost/");
  assert(rRoot.status === 200, "GET / deveria retornar 200");
  const rootJson = await rRoot.json();
  assert(rootJson.endpoints.length === 12, `Esperados 12 endpoints, encontrados ${rootJson.endpoints.length}`);

  const tests = [
    ["pool-trap", `/api/pool-trap?address=${QBUG}`, "10000"],
    ["hl", "/api/hl?asset=BTC", "10000"],
    ["x402-check", "/api/x402-check?url=https://bug-ai-cat-x402-api.bug-ai-cat-x402-api.workers.dev/api/hl?asset=BTC", "10000"],
    ["hl-extremes", "/api/hl-extremes", "20000"],
    ["holders", `/api/holders?address=${QBUG}`, "20000"],
    ["liquidity", `/api/liquidity?address=${QBUG}`, "20000"],
    ["age-anomaly", `/api/age-anomaly?address=${QBUG}`, "20000"],
    ["trending", "/api/trending", "30000"],
    ["token", `/api/token?address=${QBUG}`, "50000"],
    ["quantum-audit", `/api/quantum-audit?address=${AGENT}`, "50000"],
    ["wallet", `/api/wallet?address=${AGENT}`, "100000"],
    ["deployer", `/api/deployer?address=${AGENT}`, "150000"],
  ];

  const x402Verified = {};
  for (const [key, path, amount] of tests) {
    x402Verified[key] = await decode402(await app.request(`http://localhost${path}`), amount, path);
  }

  // Valida motores ao vivo
  const [hl, extremes, trap, holders, liq, anomaly, selfCheck] = await Promise.all([
    getHyperliquidSignal("BTC"),
    getHyperliquidExtremes(),
    getPoolTrapCheck(QBUG),
    getHolderDiversity(QBUG),
    getLiquidityHealth(QBUG),
    getTokenAgeAnomaly(QBUG),
    checkX402Endpoint("https://bug-ai-cat-x402-api.bug-ai-cat-x402-api.workers.dev/api/hl?asset=BTC"),
  ]);

  assert(hl.ok && hl.metrics.markPx > 0, "Hyperliquid BTC falhou");
  assert(extremes.ok && extremes.topPositiveFunding.length === 5, "Hyperliquid extremes falhou");
  assert(trap.ok && trap.verdict, "Pool trap check falhou");
  assert(holders.ok && typeof holders.diversityScore === "number", "Holders check falhou");
  assert(liq.ok && typeof liq.healthScore === "number", "Liquidity health falhou");
  assert(anomaly.ok && typeof anomaly.anomalyScore === "number", "Age anomaly falhou");
  assert(selfCheck.ok && selfCheck.compliant && selfCheck.bazaarReady, `Self x402 check falhou: ${JSON.stringify(selfCheck)}`);

  console.log(
    JSON.stringify(
      {
        allPassed: true,
        totalPaidEndpoints: tests.length,
        x402Verified,
        liveSample: {
          btcMarkPx: hl.metrics.markPx,
          hlMarketsScanned: extremes.marketsScanned,
          topPositiveFundingAsset: extremes.topPositiveFunding[0]?.asset,
          qbugTrapVerdict: trap.verdict,
          qbugDiversityScore: holders.diversityScore,
          selfX402Compliant: selfCheck.compliant,
          selfBazaarReady: selfCheck.bazaarReady,
        },
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
