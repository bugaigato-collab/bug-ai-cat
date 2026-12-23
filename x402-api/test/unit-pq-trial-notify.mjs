/**
 * unit-pq-trial-notify.mjs — Teste local offline (sem depender de internet)
 * Valida:
 *   1. Todas as 12 rotas pagas x402 retornam HTTP 402 + PAYMENT-REQUIRED + Bazaar + payTo correto
 *   2. Assinatura Pos-Quantica ML-DSA-65 (NIST FIPS 204) gera chave, assina e verifica 100%
 *   3. Endpoint /.well-known/pq-pubkey.json retorna manifesto completo
 *   4. Endpoint POST /notify valida Origin permitida vs bloqueada (403) e payload
 *   5. Cota do Modo Cortesia (3 chamadas/IP/dia UTC) permite 3 e bloqueia a 4a
 */

import { createApp } from "../src/app.mjs";
import { signReportObject, verifyReportSignature, getPqPublicManifest } from "../src/pq.mjs";
import { consumeTrialQuota, resetLocalTrialBuckets, TRIAL_DAILY_LIMIT } from "../src/trial.mjs";

const TEST_SEED = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const app = createApp({ PQ_SIGNING_SEED: TEST_SEED });
const QBUG = "0x8B889e697192A11cffc07749debF02a49226bfCD";
const AGENT = "0x2f28e82c7cef692647d0a80a4c79878ceca43168";
const PAY_TO = "0x033de097acbbbfcb04d0f913f6698d614075f637";

function assert(cond, msg) {
  if (!cond) throw new Error(`FALHA: ${msg}`);
}

async function decode402(res, expectedAmount, label) {
  assert(res.status === 402, `${label}: esperado 402, recebido ${res.status}`);
  const header = res.headers.get("payment-required") || res.headers.get("PAYMENT-REQUIRED");
  assert(header, `${label}: PAYMENT-REQUIRED ausente`);
  const parsed = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  assert(parsed.x402Version === 2, `${label}: x402Version !== 2`);
  const accept = parsed.accepts?.[0];
  assert(accept?.payTo?.toLowerCase() === PAY_TO, `${label}: payTo incorreto`);
  assert(String(accept?.amount) === String(expectedAmount), `${label}: esperado ${expectedAmount}, recebido ${accept?.amount}`);
  assert(parsed.extensions?.bazaar, `${label}: Bazaar ausente`);
}

async function main() {
  // 1. Manifest + 12 rotas pagas
  const rRoot = await app.request("http://localhost/");
  assert(rRoot.status === 200, "GET / falhou");
  const root = await rRoot.json();
  assert(root.endpoints.length === 12, `Esperados 12 endpoints, encontrados ${root.endpoints.length}`);
  assert(root.freeTrial?.limitPerIpPerDay === 3, "freeTrial.limitPerIpPerDay deveria ser 3");
  assert(root.postQuantumSecurity?.signatures?.includes("ML-DSA-65"), "postQuantumSecurity ausente");

  const paidRoutes = [
    [`/api/pool-trap?address=${QBUG}`, "10000"],
    ["/api/hl?asset=BTC", "10000"],
    ["/api/x402-check?url=https://bug-ai-cat-x402-api.bug-ai-cat-x402-api.workers.dev/api/hl?asset=BTC", "10000"],
    ["/api/hl-extremes", "20000"],
    [`/api/holders?address=${QBUG}`, "20000"],
    [`/api/liquidity?address=${QBUG}`, "20000"],
    [`/api/age-anomaly?address=${QBUG}`, "20000"],
    ["/api/trending", "30000"],
    [`/api/token?address=${QBUG}`, "50000"],
    [`/api/quantum-audit?address=${AGENT}`, "50000"],
    [`/api/wallet?address=${AGENT}`, "100000"],
    [`/api/deployer?address=${AGENT}`, "150000"],
  ];
  for (const [path, amount] of paidRoutes) {
    await decode402(await app.request(`http://localhost${path}`), amount, path);
  }

  // 2. ML-DSA-65 (NIST FIPS 204) public key + real sign/verify
  const rPub = await app.request("http://localhost/.well-known/pq-pubkey.json");
  assert(rPub.status === 200, "GET /.well-known/pq-pubkey.json falhou");
  const pubJson = await rPub.json();
  assert(pubJson.applicationLayer?.algorithm === "ML-DSA-65", "Algoritmo deveria ser ML-DSA-65");
  assert(pubJson.applicationLayer?.keyMode === "configured-secret", "keyMode deveria ser configured-secret");

  const samplePayload = { ok: true, verdict: "SAFE", score: 92, ts: "2026-12-21T20:00:00Z" };
  const { signedObject, headers } = await signReportObject(samplePayload, TEST_SEED);
  assert(headers["X-PQ-Alg"] === "ML-DSA-65", "Header X-PQ-Alg incorreto");
  const { pqAttestation, ...unsignedAgain } = signedObject;
  const verified = verifyReportSignature(
    JSON.stringify(unsignedAgain),
    pqAttestation.signatureBase64,
    pubJson.applicationLayer.publicKeyBase64
  );
  assert(verified === true, "Verificacao criptografica ML-DSA-65 falhou!");

  const tampered = verifyReportSignature(
    JSON.stringify({ ...unsignedAgain, score: 1 }),
    pqAttestation.signatureBase64,
    pubJson.applicationLayer.publicKeyBase64
  );
  assert(tampered === false, "Assinatura ML-DSA-65 deveria rejeitar payload adulterado!");

  // 3. POST /notify origin validation + sanitization
  const rBadOrigin = await app.request("http://localhost/notify", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://evil.example.com" },
    body: JSON.stringify({ source: "bugbiolinks", event: "pix_click" }),
  });
  assert(rBadOrigin.status === 403, `Origem invalida deveria retornar 403, retornou ${rBadOrigin.status}`);

  const rGoodNotify = await app.request("http://localhost/notify", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://bugbiolinks.pages.dev" },
    body: JSON.stringify({ source: "bugbiolinks", event: "holder_qbug_verified", details: "100k+ QBUG" }),
  });
  assert(rGoodNotify.status === 200, `POST /notify valido falhou: ${rGoodNotify.status}`);
  const goodNotifyJson = await rGoodNotify.json();
  assert(goodNotifyJson.ok === true, "POST /notify deveria retornar ok: true");

  // 4. Trial quota (3/dia/IP)
  resetLocalTrialBuckets();
  const q1 = await consumeTrialQuota("203.0.113.10", TRIAL_DAILY_LIMIT);
  const q2 = await consumeTrialQuota("203.0.113.10", TRIAL_DAILY_LIMIT);
  const q3 = await consumeTrialQuota("203.0.113.10", TRIAL_DAILY_LIMIT);
  const q4 = await consumeTrialQuota("203.0.113.10", TRIAL_DAILY_LIMIT);
  assert(q1.allowed && q1.remaining === 2, "Trial #1 incorreto");
  assert(q2.allowed && q2.remaining === 1, "Trial #2 incorreto");
  assert(q3.allowed && q3.remaining === 0, "Trial #3 incorreto");
  assert(!q4.allowed && q4.remaining === 0, "Trial #4 deveria ser bloqueado");

  // 5. Invalid trial tool returns 400
  const rBadTrial = await app.request("http://localhost/trial/unknown-tool");
  assert(rBadTrial.status === 400, "Rota /trial invalida deveria retornar 400");

  console.log(
    JSON.stringify(
      {
        allUnitTestsPassed: true,
        paidEndpointsVerified: paidRoutes.length,
        pqAlgorithm: pubJson.applicationLayer.algorithm,
        pqKeyId: pubJson.applicationLayer.keyId,
        pqSignatureVerified: verified,
        pqTamperRejected: !tampered,
        notifyOriginGuard: "OK (403 blocked / 200 allowed)",
        trialDailyLimit: TRIAL_DAILY_LIMIT,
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
