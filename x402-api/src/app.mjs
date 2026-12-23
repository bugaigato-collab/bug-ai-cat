/**
 * app.mjs — Aplicacao Hono oficial da API x402 do BUG AI CAT ($QBUG)
 *
 * 11 rotas pagas de alto volume em USDC na rede Base (eip155:8453)
 * usando o protocolo oficial x402 v2 + extensao de descoberta Bazaar.
 */

import { Hono } from "hono";
import { cors } from "hono/cors";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import {
  bazaarResourceServerExtension,
  declareDiscoveryExtension,
} from "@x402/extensions/bazaar";
import {
  getHyperliquidSignal,
  getHyperliquidExtremes,
  getBaseTokenScan,
  getPoolTrapCheck,
  getHolderDiversity,
  getLiquidityHealth,
  getTokenAgeAnomaly,
  checkX402Endpoint,
  getBaseWalletAudit,
  getBaseDeployer,
  getBaseTrending,
  getQuantumReadinessAudit,
  isEvmAddress,
  isSafePublicHttpsUrl,
} from "./onchain.mjs";
import { getPqPublicManifest, signReportObject } from "./pq.mjs";
import {
  handlePublicNotify,
  sendTelegramAlert,
  formatEcosystemAlert,
  scheduleBackground,
  getClientIp,
} from "./notify.mjs";
import { consumeTrialQuota, TRIAL_DAILY_LIMIT } from "./trial.mjs";
import { FAVICON_PNG_B64 } from "./favicon-b64.mjs";

const FAVICON_BYTES = Uint8Array.from(atob(FAVICON_PNG_B64), (ch) => ch.charCodeAt(0));

const DEFAULT_PAY_TO = "0x033de097AcbbbfcB04D0f913F6698D614075f637";
const DEFAULT_NETWORK = "eip155:8453"; // Base Mainnet
const DEFAULT_FACILITATOR = "https://facilitator.payai.network";

export function createApp(config = {}) {
  const payTo = String(config.X402_PAY_TO || DEFAULT_PAY_TO).trim();
  const network = String(config.X402_NETWORK || DEFAULT_NETWORK).trim();
  const facilitatorUrl = String(config.X402_FACILITATOR_URL || DEFAULT_FACILITATOR).trim();
  const pqSeedHex = String(config.PQ_SIGNING_SEED || "").trim();

  if (!isEvmAddress(payTo)) {
    throw new Error(`X402_PAY_TO invalido: ${payTo}`);
  }

  const app = new Hono();

  app.use("*", async (c, next) => {
    await next();
    c.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  });

  app.use(
    "*",
    cors({
      origin: "*",
      allowMethods: ["GET", "POST", "OPTIONS"],
      allowHeaders: ["Content-Type", "PAYMENT-SIGNATURE", "X-PAYMENT", "X-Trial-Client"],
      exposeHeaders: [
        "PAYMENT-REQUIRED",
        "PAYMENT-RESPONSE",
        "X-PAYMENT-RESPONSE",
        "X-PQ-Alg",
        "X-PQ-Key-Id",
        "X-PQ-Payload-Sha256",
        "X-PQ-Signature",
        "X-Trial-Limit",
        "X-Trial-Remaining",
        "X-Trial-Reset",
      ],
    })
  );

  async function sendSignedJson(c, payload, status = 200, extraHeaders = {}) {
    if (status >= 200 && status < 300 && payload && typeof payload === "object") {
      const { signedObject, headers } = await signReportObject(payload, pqSeedHex);
      for (const [k, v] of Object.entries(headers)) c.header(k, v);
      for (const [k, v] of Object.entries(extraHeaders)) c.header(k, v);
      return c.json(signedObject, status);
    }
    for (const [k, v] of Object.entries(extraHeaders)) c.header(k, v);
    return c.json(payload, status);
  }

  const addrInputSchema = {
    properties: {
      address: {
        type: "string",
        description: "Base EVM contract or wallet address (0x + 40 hex chars)",
      },
    },
    required: ["address"],
  };

  const routes = {
    // --- HIGH-VOLUME DAILY LOOP ROUTES ($0.01 - $0.02) ---
    "GET /api/pool-trap": {
      accepts: [{ scheme: "exact", price: "$0.01", network, payTo }],
      description:
        "Fast pre-swap anti-honeypot and pool trap shield on Base (DexScreener + GoPlus). Returns {safeToTrade, verdict: SAFE|CAUTION|TRAP, flags, buyTaxPct, sellTaxPct}.",
      mimeType: "application/json",
      extensions: {
        ...declareDiscoveryExtension({
          input: { address: "0x8B889e697192A11cffc07749debF02a49226bfCD" },
          inputSchema: addrInputSchema,
          output: {
            example: {
              ok: true,
              safeToTrade: true,
              verdict: "SAFE",
              flags: [],
              pool: { symbol: "TOKEN", liquidityUsd: 250000, buyTaxPct: 0, sellTaxPct: 0, isHoneypot: false },
            },
          },
        }),
      },
    },

    "GET /api/hl": {
      accepts: [{ scheme: "exact", price: "$0.01", network, payTo }],
      description:
        "Live Hyperliquid perpetual futures snapshot: mark/oracle price, 24h change, hourly & annualized funding rate, open interest USD, and crowding regime.",
      mimeType: "application/json",
      extensions: {
        ...declareDiscoveryExtension({
          input: { asset: "BTC" },
          inputSchema: {
            properties: {
              asset: { type: "string", description: "Hyperliquid perp asset ticker (e.g. BTC, ETH, SOL, DOGE, XRP)" },
            },
            required: ["asset"],
          },
          output: {
            example: {
              ok: true,
              asset: "BTC",
              signal: { crowdingRegime: "NEUTRAL", momentumRegime: "UPWARD_DRIFT" },
              metrics: { markPx: 95000, fundingAnnualizedPct: 10.5, openInterestUsd: 1200000000 },
            },
          },
        }),
      },
    },

    "GET /api/x402-check": {
      accepts: [{ scheme: "exact", price: "$0.01", network, payTo }],
      description:
        "Official x402 v2 & Bazaar compliance validator for any public https:// endpoint. Verifies HTTP 402 challenge, base64 PAYMENT-REQUIRED payload, network, payTo, and Bazaar metadata.",
      mimeType: "application/json",
      extensions: {
        ...declareDiscoveryExtension({
          input: { url: "https://bug-ai-cat-x402-api.bug-ai-cat-x402-api.workers.dev/api/hl?asset=BTC" },
          inputSchema: {
            properties: {
              url: { type: "string", description: "Public https:// x402 endpoint URL to validate" },
            },
            required: ["url"],
          },
          output: {
            example: {
              ok: true,
              httpStatus: 402,
              compliant: true,
              bazaarReady: true,
              x402Version: 2,
              issues: [],
            },
          },
        }),
      },
    },

    "GET /api/hl-extremes": {
      accepts: [{ scheme: "exact", price: "$0.02", network, payTo }],
      description:
        "Market-wide Hyperliquid scanner returning Top-5 highest positive funding (crowded longs), Top-5 most negative funding (crowded shorts), and Top-5 highest 24h volume perps in one call.",
      mimeType: "application/json",
      extensions: {
        ...declareDiscoveryExtension({
          output: {
            example: {
              ok: true,
              marketsScanned: 120,
              topPositiveFunding: [{ asset: "SOL", fundingAnnualizedPct: 45.2, dayVolumeUsd: 150000000 }],
              topNegativeFunding: [{ asset: "ARB", fundingAnnualizedPct: -22.5, dayVolumeUsd: 40000000 }],
            },
          },
        }),
      },
    },

    "GET /api/holders": {
      accepts: [{ scheme: "exact", price: "$0.02", network, payTo }],
      description:
        "Base token whale concentration & holder distribution score: total holders, Top-10 % concentration, Gini estimate, LP holder count, and risk rating.",
      mimeType: "application/json",
      extensions: {
        ...declareDiscoveryExtension({
          input: { address: "0x8B889e697192A11cffc07749debF02a49226bfCD" },
          inputSchema: addrInputSchema,
          output: {
            example: {
              ok: true,
              diversityScore: 72,
              concentrationRisk: "LOW",
              metrics: { holderCount: 1200, top10Pct: 28.4, giniTop10Estimate: 0.31 },
            },
          },
        }),
      },
    },

    "GET /api/liquidity": {
      accepts: [{ scheme: "exact", price: "$0.02", network, payTo }],
      description:
        "Base DEX pool liquidity health & exit-risk score: liquidity USD, FDV/liquidity ratio, 24h volume/liquidity ratio, buy/sell txn balance, and pair age.",
      mimeType: "application/json",
      extensions: {
        ...declareDiscoveryExtension({
          input: { address: "0x8B889e697192A11cffc07749debF02a49226bfCD" },
          inputSchema: addrInputSchema,
          output: {
            example: {
              ok: true,
              healthScore: 80,
              exitRisk: "LOW",
              metrics: { liquidityUsd: 250000, fdvToLiquidityRatio: 6.4, volumeToLiquidityRatio: 0.82 },
            },
          },
        }),
      },
    },

    "GET /api/age-anomaly": {
      accepts: [{ scheme: "exact", price: "$0.02", network, payTo }],
      description:
        "Wash-trading & artificial churn detector for Base tokens comparing pair age (hours/days) against 24h volume, liquidity turnover, and unique holder count.",
      mimeType: "application/json",
      extensions: {
        ...declareDiscoveryExtension({
          input: { address: "0x8B889e697192A11cffc07749debF02a49226bfCD" },
          inputSchema: addrInputSchema,
          output: {
            example: {
              ok: true,
              anomalyDetected: false,
              anomalyScore: 10,
              reasons: [],
            },
          },
        }),
      },
    },

    // --- FULL INTELLIGENCE & FORENSIC ROUTES ($0.03 - $0.15) ---
    "GET /api/trending": {
      accepts: [{ scheme: "exact", price: "$0.03", network, payTo }],
      description:
        "Live trending Base network tokens enriched with DexScreener liquidity, 24h volume, GoPlus honeypot/open-source flags, and Top-10 holder concentration.",
      mimeType: "application/json",
      extensions: {
        ...declareDiscoveryExtension({
          output: {
            example: {
              ok: true,
              chain: "base (eip155:8453)",
              count: 3,
              trending: [{ symbol: "TOKEN", verdict: "CHECK", liquidityUsd: 250000, isHoneypot: false }],
            },
          },
        }),
      },
    },

    "GET /api/token": {
      accepts: [{ scheme: "exact", price: "$0.05", network, payTo }],
      description:
        "Full Base token security & liquidity audit combining DexScreener, GoPlus Security, Blockscout, and creator deployer history. Returns CHECK/CAUTION/RUN verdict.",
      mimeType: "application/json",
      extensions: {
        ...declareDiscoveryExtension({
          input: { address: "0x8B889e697192A11cffc07749debF02a49226bfCD" },
          inputSchema: addrInputSchema,
          output: {
            example: {
              ok: true,
              verdict: "CHECK",
              flags: [],
              token: { symbol: "QBUG", liquidityUsd: 10000 },
              security: { isHoneypot: false, isOpenSource: true, top10Pct: 25.4 },
            },
          },
        }),
      },
    },

    "GET /api/wallet": {
      accepts: [{ scheme: "exact", price: "$0.10", network, payTo }],
      description:
        "Live Base wallet counterparty risk & open token approvals scan combining Blockscout activity, GoPlus Address Security, and GoPlus Approval Security with conservative 0-100 trust score.",
      mimeType: "application/json",
      extensions: {
        ...declareDiscoveryExtension({
          input: { address: "0x2f28e82c7cef692647d0a80a4c79878ceca43168" },
          inputSchema: addrInputSchema,
          output: {
            example: {
              ok: true,
              assessment: { trustScore: 82, verdict: "CLEAN_ACTIVE", redFlags: [] },
              tokenApprovalsCount: 0,
            },
          },
        }),
      },
    },

    "GET /api/quantum-audit": {
      accepts: [{ scheme: "exact", price: "$0.05", network, payTo }],
      description:
        "Post-Quantum Readiness Audit (NIST FIPS 203 & FIPS 204): checks Base wallet ECDSA public-key on-chain exposure (EOA vs Smart Contract) and/or public HTTPS API transport & ML-DSA application-layer readiness.",
      mimeType: "application/json",
      extensions: {
        ...declareDiscoveryExtension({
          input: {
            address: "0x2f28e82c7cef692647d0a80a4c79878ceca43168",
            url: "https://bug-ai-cat-x402-api.bug-ai-cat-x402-api.workers.dev/",
          },
          inputSchema: {
            properties: {
              address: { type: "string", description: "Optional Base EVM wallet/contract address (0x...)" },
              url: { type: "string", description: "Optional public https:// API or website URL" },
            },
          },
          output: {
            example: {
              ok: true,
              overallQuantumReadinessScore: 71,
              walletAudit: { accountType: "EOA", publicKeyExposedOnChain: true, exposureLevel: "HIGH" },
              endpointAudit: { readinessTier: "PQ_READY", quantumReadinessScore: 100 },
            },
          },
        }),
      },
    },

    "GET /api/deployer": {
      accepts: [{ scheme: "exact", price: "$0.15", network, payTo }],
      description:
        "Live Base serial deployer forensic trace mapping contracts created by an EVM address and flagging serial contract launcher patterns.",
      mimeType: "application/json",
      extensions: {
        ...declareDiscoveryExtension({
          input: { address: "0x2f28e82c7cef692647d0a80a4c79878ceca43168" },
          inputSchema: addrInputSchema,
          output: {
            example: {
              ok: true,
              assessment: { riskLevel: "LOW", flags: [] },
              contractCreationsSampled: 1,
            },
          },
        }),
      },
    },
  };

  const rawFacilitator = new HTTPFacilitatorClient({ url: facilitatorUrl });
  const FALLBACK_SUPPORTED = {
    kinds: [
      { x402Version: 2, scheme: "exact", network },
      { x402Version: 1, scheme: "exact", network: "base" },
    ],
    extensions: ["bazaar"],
    signers: {},
  };
  const facilitatorClient = {
    async getSupported() {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await rawFacilitator.getSupported();
          if (res && Array.isArray(res.kinds) && res.kinds.length > 0) return res;
        } catch {
          // retry once on cold-start transient network hiccup
        }
      }
      return FALLBACK_SUPPORTED;
    },
    verify(paymentPayload, paymentRequirements) {
      return rawFacilitator.verify(paymentPayload, paymentRequirements);
    },
    settle(paymentPayload, paymentRequirements) {
      return rawFacilitator.settle(paymentPayload, paymentRequirements);
    },
  };
  const resourceServer = new x402ResourceServer(facilitatorClient)
    .register(network, new ExactEvmScheme())
    .registerExtension(bazaarResourceServerExtension);

  const routePrices = Object.fromEntries(
    Object.entries(routes).map(([k, v]) => [k.replace(/^GET\s+/, ""), v.accepts?.[0]?.price || ""])
  );

  // Alerta automatico no Telegram privado da Criadora sempre que uma rota paga x402 for liquidada (HTTP 200)
  app.use("/api/*", async (c, next) => {
    await next();
    if (c.res.status === 200) {
      const path = new URL(c.req.url).pathname;
      const price = routePrices[path] || "USDC";
      const query = new URL(c.req.url).search || "";
      const alertText = formatEcosystemAlert({
        source: "x402_paid",
        event: `Chamada paga concluida (${price})`,
        details: `${path}${query}`,
        page: "bug-ai-cat-x402-api.workers.dev",
      });
      scheduleBackground(c, sendTelegramAlert(config, alertText));
    }
  });

  app.use(
    "/api/*",
    paymentMiddleware(routes, resourceServer, {
      appName: "BUG AI CAT ($QBUG) — On-Chain Security x402 API",
    })
  );

  const manifest = {
    service: "BUG AI CAT ($QBUG) — x402 On-Chain Security & Perp Intelligence API",
    protocol: "x402 v2",
    network,
    settlementAsset: "USDC (Base Mainnet 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913)",
    payTo,
    facilitator: facilitatorUrl,
    links: {
      website: "https://bugaicat-qbug.surge.sh/",
      docs: "https://bugaicat-qbug.surge.sh/docs/",
      x402scan: "https://www.x402scan.com/server/d6d25e44-7021-4cd6-8605-21bd2a2bf8b5",
      supportEmail: "bugaigato@gmail.com",
      telegramFreeDailyScan: "https://t.me/BugAiCat_oficial",
      virtualsProtocol: "https://app.virtuals.io/prototypes/0x8B889e697192A11cffc07749debF02a49226bfCD",
    },
    endpoints: [
      { method: "GET", path: "/api/pool-trap?address=0x...", priceUsd: 0.01, description: "Pre-swap anti-honeypot & pool trap check on Base" },
      { method: "GET", path: "/api/hl?asset=BTC", priceUsd: 0.01, description: "Hyperliquid perp price, funding & open interest snapshot" },
      { method: "GET", path: "/api/x402-check?url=https://...", priceUsd: 0.01, description: "Official x402 v2 & Bazaar compliance validator" },
      { method: "GET", path: "/api/hl-extremes", priceUsd: 0.02, description: "Hyperliquid market-wide Top-5 funding & volume extremes" },
      { method: "GET", path: "/api/holders?address=0x...", priceUsd: 0.02, description: "Base token whale Top-10 concentration & diversity score" },
      { method: "GET", path: "/api/liquidity?address=0x...", priceUsd: 0.02, description: "Base pool liquidity health & exit-risk ratio" },
      { method: "GET", path: "/api/age-anomaly?address=0x...", priceUsd: 0.02, description: "Base token wash-trading & age-to-volume anomaly detector" },
      { method: "GET", path: "/api/trending", priceUsd: 0.03, description: "Trending Base tokens enriched with GoPlus safety flags" },
      { method: "GET", path: "/api/token?address=0x...", priceUsd: 0.05, description: "Full Base token security, liquidity & creator audit" },
      { method: "GET", path: "/api/quantum-audit?address=0x...&url=https://...", priceUsd: 0.05, description: "Post-Quantum Readiness Audit (NIST FIPS 203/204) for Base wallets & HTTPS APIs" },
      { method: "GET", path: "/api/wallet?address=0x...", priceUsd: 0.10, description: "Base wallet counterparty risk & open token approvals audit" },
      { method: "GET", path: "/api/deployer?address=0x...", priceUsd: 0.15, description: "Base serial deployer forensic contract trace" },
    ],
    freeTrial: {
      limitPerIpPerDay: TRIAL_DAILY_LIMIT,
      routes: [
        "/trial/hl?asset=BTC",
        "/trial/pool-trap?address=0x8B889e697192A11cffc07749debF02a49226bfCD",
        "/trial/x402-check?url=https://bug-ai-cat-x402-api.bug-ai-cat-x402-api.workers.dev/api/hl?asset=BTC",
        "/trial/hl-extremes",
        "/trial/quantum-audit?url=https://bug-ai-cat-x402-api.bug-ai-cat-x402-api.workers.dev/",
      ],
    },
    postQuantumSecurity: {
      transport: "TLS 1.3 X25519MLKEM768 (NIST FIPS 203 — Cloudflare Edge)",
      signatures: "ML-DSA-65 (NIST FIPS 204 — @noble/post-quantum)",
      publicKeyManifest: "https://bug-ai-cat-x402-api.bug-ai-cat-x402-api.workers.dev/.well-known/pq-pubkey.json",
    },
    disclaimer: "Descriptive on-chain data analysis only — not financial advice (NFA).",
  };

  const baseUrl = "https://bug-ai-cat-x402-api.bug-ai-cat-x402-api.workers.dev";

  const llmsTxt = [
    "# BUG AI CAT ($QBUG) — x402 On-Chain Security & Hyperliquid Intelligence API",
    "",
    "> Pay-per-call HTTP 402 (x402 v2 + Bazaar) on-chain security and perpetuals intelligence API on Base Mainnet (eip155:8453). Zero API keys, instant USDC settlement.",
    "",
    `- Base URL: ${baseUrl}`,
    `- Protocol: x402 v2 (HTTP 402 Payment Required + PAYMENT-REQUIRED header + Bazaar extension)`,
    `- Network: ${network} (Base Mainnet)`,
    `- Settlement Asset: USDC (0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913)`,
    `- Receiver Wallet (payTo): ${payTo}`,
    `- Facilitator: ${facilitatorUrl}`,
    `- Machine-Readable Manifest: ${baseUrl}/.well-known/x402.json`,
    `- OpenAPI 3.1 Spec: ${baseUrl}/openapi.json`,
    `- Official Website: https://bugaicat-qbug.surge.sh/`,
    `- Support Email: bugaigato@gmail.com`,
    `- Free Daily Scan Community (Telegram): https://t.me/BugAiCat_oficial`,
    "",
    "## Paid x402 Endpoints (USDC on Base Mainnet)",
    ...manifest.endpoints.map(
      (ep) => `- ${ep.method} ${baseUrl}${ep.path} — $${ep.priceUsd.toFixed(2)} USDC — ${ep.description}`
    ),
    "",
    "## Free Discovery & Trial Endpoints",
    `- GET ${baseUrl}/ — JSON service catalog`,
    `- GET ${baseUrl}/.well-known/x402.json — x402 discovery manifest`,
    `- GET ${baseUrl}/.well-known/pq-pubkey.json — NIST FIPS 204 (ML-DSA-65) public verification key`,
    `- GET ${baseUrl}/trial/hl?asset=BTC — Free trial (${TRIAL_DAILY_LIMIT} calls/IP/day UTC; also supports pool-trap, x402-check, hl-extremes, quantum-audit)`,
    `- GET ${baseUrl}/openapi.json — OpenAPI 3.1.0 schema`,
    `- GET ${baseUrl}/llms.txt — LLM & autonomous agent quick guide`,
    `- GET ${baseUrl}/health — Live healthcheck`,
    "",
    "## Disclaimer",
    "Descriptive on-chain data analysis only — not financial advice (NFA). Point-in-time snapshots.",
  ].join("\n");

  const openApiSpec = {
    openapi: "3.1.0",
    info: {
      title: "BUG AI CAT ($QBUG) — x402 On-Chain Security & Perp Intelligence API",
      version: "1.1.0",
      contact: {
        name: "BUG AI CAT Support",
        email: "bugaigato@gmail.com",
        url: "https://bugaicat-qbug.surge.sh/docs/",
      },
      description:
        "Pay-per-call HTTP 402 (x402 v2 + Bazaar) API on Base Mainnet (eip155:8453) delivering live Base token/pool security, wallet approvals, serial deployer forensics, Hyperliquid funding/OI signals, and x402 compliance checks. Paid in USDC with zero API keys.",
    },
    servers: [{ url: baseUrl, description: "Production Cloudflare Workers Edge (Base Mainnet x402)" }],
    paths: {
      "/": { get: { security: [], summary: "Public JSON catalog (free)", responses: { "200": { description: "Catalog manifest" } } } },
      "/health": { get: { security: [], summary: "Healthcheck (free)", responses: { "200": { description: "Service status" } } } },
      "/.well-known/pq-pubkey.json": { get: { security: [], summary: "NIST FIPS 204 (ML-DSA-65) public key & PQ verification manifest (free)", responses: { "200": { description: "Post-Quantum public key manifest" } } } },
      "/trial/{tool}": {
        get: {
          security: [],
          summary: `Free courtesy trial (${TRIAL_DAILY_LIMIT} calls/IP/day UTC) for hl, pool-trap, x402-check, hl-extremes, or quantum-audit`,
          parameters: [{ name: "tool", in: "path", required: true, schema: { type: "string", enum: ["hl", "pool-trap", "x402-check", "hl-extremes", "quantum-audit"] } }],
          responses: { "200": { description: "Live signed trial report" }, "429": { description: "Daily free trial limit reached" } },
        },
      },
      "/api/pool-trap": {
        get: {
          summary: "Pre-swap anti-honeypot & pool trap shield on Base ($0.01 USDC)",
          parameters: [{ name: "address", in: "query", required: true, schema: { type: "string", pattern: "^0x[a-fA-F0-9]{40}$" } }],
          responses: { "200": { description: "Pool safety verdict (SAFE|CAUTION|TRAP)" }, "402": { description: "x402 v2 Payment Required ($0.01 USDC on Base)" } },
        },
      },
      "/api/hl": {
        get: {
          summary: "Hyperliquid perp price, funding & open interest snapshot ($0.01 USDC)",
          parameters: [{ name: "asset", in: "query", required: true, schema: { type: "string", example: "BTC" } }],
          responses: { "200": { description: "Hyperliquid market & regime metrics" }, "402": { description: "x402 v2 Payment Required ($0.01 USDC on Base)" } },
        },
      },
      "/api/x402-check": {
        get: {
          summary: "Official x402 v2 & Bazaar compliance validator ($0.01 USDC)",
          parameters: [{ name: "url", in: "query", required: true, schema: { type: "string", format: "uri" } }],
          responses: { "200": { description: "x402 compliance report" }, "402": { description: "x402 v2 Payment Required ($0.01 USDC on Base)" } },
        },
      },
      "/api/hl-extremes": {
        get: {
          summary: "Hyperliquid market-wide Top-5 funding & volume extremes ($0.02 USDC)",
          responses: { "200": { description: "Top positive/negative funding and 24h volume perps" }, "402": { description: "x402 v2 Payment Required ($0.02 USDC on Base)" } },
        },
      },
      "/api/holders": {
        get: {
          summary: "Base token whale Top-10 concentration & Gini diversity score ($0.02 USDC)",
          parameters: [{ name: "address", in: "query", required: true, schema: { type: "string", pattern: "^0x[a-fA-F0-9]{40}$" } }],
          responses: { "200": { description: "Holder diversity metrics" }, "402": { description: "x402 v2 Payment Required ($0.02 USDC on Base)" } },
        },
      },
      "/api/liquidity": {
        get: {
          summary: "Base DEX pool liquidity health & exit-risk score ($0.02 USDC)",
          parameters: [{ name: "address", in: "query", required: true, schema: { type: "string", pattern: "^0x[a-fA-F0-9]{40}$" } }],
          responses: { "200": { description: "Pool liquidity health report" }, "402": { description: "x402 v2 Payment Required ($0.02 USDC on Base)" } },
        },
      },
      "/api/age-anomaly": {
        get: {
          summary: "Base token wash-trading & age-to-volume anomaly detector ($0.02 USDC)",
          parameters: [{ name: "address", in: "query", required: true, schema: { type: "string", pattern: "^0x[a-fA-F0-9]{40}$" } }],
          responses: { "200": { description: "Age/volume anomaly assessment" }, "402": { description: "x402 v2 Payment Required ($0.02 USDC on Base)" } },
        },
      },
      "/api/trending": {
        get: {
          summary: "Trending Base tokens enriched with GoPlus safety flags ($0.03 USDC)",
          responses: { "200": { description: "Trending Base tokens list" }, "402": { description: "x402 v2 Payment Required ($0.03 USDC on Base)" } },
        },
      },
      "/api/token": {
        get: {
          summary: "Full Base token security, liquidity & creator audit ($0.05 USDC)",
          parameters: [{ name: "address", in: "query", required: true, schema: { type: "string", pattern: "^0x[a-fA-F0-9]{40}$" } }],
          responses: { "200": { description: "Full Base token audit" }, "402": { description: "x402 v2 Payment Required ($0.05 USDC on Base)" } },
        },
      },
      "/api/quantum-audit": {
        get: {
          summary: "Post-Quantum Readiness Audit (NIST FIPS 203/204) for Base wallets & HTTPS APIs ($0.05 USDC)",
          parameters: [
            { name: "address", in: "query", required: false, schema: { type: "string", pattern: "^0x[a-fA-F0-9]{40}$" } },
            { name: "url", in: "query", required: false, schema: { type: "string", format: "uri" } },
          ],
          responses: { "200": { description: "Post-quantum readiness report signed with ML-DSA-65" }, "402": { description: "x402 v2 Payment Required ($0.05 USDC on Base)" } },
        },
      },
      "/api/wallet": {
        get: {
          summary: "Base wallet counterparty risk & open token approvals audit ($0.10 USDC)",
          parameters: [{ name: "address", in: "query", required: true, schema: { type: "string", pattern: "^0x[a-fA-F0-9]{40}$" } }],
          responses: { "200": { description: "Wallet security & trust score" }, "402": { description: "x402 v2 Payment Required ($0.10 USDC on Base)" } },
        },
      },
      "/api/deployer": {
        get: {
          summary: "Base serial deployer forensic contract trace ($0.15 USDC)",
          parameters: [{ name: "address", in: "query", required: true, schema: { type: "string", pattern: "^0x[a-fA-F0-9]{40}$" } }],
          responses: { "200": { description: "Deployer forensic history" }, "402": { description: "x402 v2 Payment Required ($0.15 USDC on Base)" } },
        },
      },
    },
  };

  app.get("/favicon.ico", () =>
    new Response(FAVICON_BYTES, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400",
      },
    })
  );
  app.get("/favicon.png", () =>
    new Response(FAVICON_BYTES, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400",
      },
    })
  );
  app.get("/", (c) => c.json(manifest));
  app.get("/.well-known/x402", (c) => c.json(manifest));
  app.get("/.well-known/x402.json", (c) => c.json(manifest));
  app.get("/.well-known/pq-pubkey.json", async (c) => c.json(await getPqPublicManifest(pqSeedHex)));
  app.get("/openapi.json", (c) => c.json(openApiSpec));
  app.get("/llms.txt", (c) => c.text(llmsTxt, 200, { "Content-Type": "text/plain; charset=utf-8" }));
  app.get("/health", (c) =>
    c.json({
      ok: true,
      service: "bug-ai-cat-x402-api",
      endpointsCount: manifest.endpoints.length,
      trialDailyLimit: TRIAL_DAILY_LIMIT,
      postQuantum: { transport: "TLS 1.3 X25519MLKEM768 (FIPS 203)", signatures: "ML-DSA-65 (FIPS 204)" },
      network,
      payTo,
      facilitator: facilitatorUrl,
      timestamp: new Date().toISOString(),
    })
  );

  // Centralizacao de notificacoes do ecossistema (BugBioLinks, Kit Streamer, Gatiluz, Links, Docs) -> Telegram
  app.post("/notify", (c) => handlePublicNotify(c, config));

  // Modo Cortesia / Teste Gratis (3 chamadas gratis por IP/dia UTC, sem quebrar HTTP 402 em /api/*)
  app.get("/trial/:tool", async (c) => {
    const tool = String(c.req.param("tool") || "").trim().toLowerCase();
    const allowedTools = new Set(["hl", "pool-trap", "x402-check", "hl-extremes", "quantum-audit"]);
    if (!allowedTools.has(tool)) {
      return c.json(
        {
          ok: false,
          error: "Invalid trial tool. Use one of: hl, pool-trap, x402-check, hl-extremes, quantum-audit",
        },
        400
      );
    }

    const ip = getClientIp(c);
    const quota = await consumeTrialQuota(ip, TRIAL_DAILY_LIMIT);
    const trialHeaders = {
      "X-Trial-Limit": String(quota.limit),
      "X-Trial-Remaining": String(quota.remaining),
      "X-Trial-Reset": quota.resetAt,
    };

    if (!quota.allowed) {
      for (const [k, v] of Object.entries(trialHeaders)) c.header(k, v);
      return c.json(
        {
          ok: false,
          error: `Daily free trial limit (${quota.limit} calls/day) reached. Use the paid x402 endpoint /api/${tool} (from $0.01 USDC on Base) or wait until ${quota.resetAt}.`,
          paidEndpoint: `${baseUrl}/api/${tool}`,
          freeTelegramCommunity: "https://t.me/BugAiCat_oficial",
        },
        429
      );
    }

    let result;
    let detailLabel = tool;
    if (tool === "hl") {
      const asset = c.req.query("asset") || "BTC";
      detailLabel = `hl?asset=${asset}`;
      result = await getHyperliquidSignal(asset);
    } else if (tool === "pool-trap") {
      const address = c.req.query("address") || "0x8B889e697192A11cffc07749debF02a49226bfCD";
      if (!isEvmAddress(address)) return c.json({ ok: false, error: "Provide ?address=0x..." }, 400);
      detailLabel = `pool-trap?address=${address.slice(0, 10)}...`;
      result = await getPoolTrapCheck(address);
    } else if (tool === "x402-check") {
      const targetUrl = c.req.query("url") || `${baseUrl}/api/hl?asset=BTC`;
      if (!isSafePublicHttpsUrl(targetUrl)) {
        return c.json({ ok: false, error: "Provide ?url=https://... (valid public HTTPS URL)" }, 400);
      }
      detailLabel = `x402-check?url=${targetUrl.slice(0, 60)}`;
      result = await checkX402Endpoint(targetUrl);
    } else if (tool === "hl-extremes") {
      result = await getHyperliquidExtremes();
    } else if (tool === "quantum-audit") {
      const address = c.req.query("address") || "";
      const targetUrl = c.req.query("url") || (!address ? `${baseUrl}/` : "");
      detailLabel = `quantum-audit (${address ? address.slice(0, 10) + "..." : targetUrl.slice(0, 50)})`;
      result = await getQuantumReadinessAudit({ address, url: targetUrl });
    }

    const alertText = formatEcosystemAlert({
      source: "x402_trial",
      event: `Teste cortesia (${quota.used}/${quota.limit} hoje)`,
      details: detailLabel,
      page: "x402 /trial",
    });
    scheduleBackground(c, sendTelegramAlert(config, alertText));

    const status = result?.ok ? 200 : 400;
    const enriched = result?.ok
      ? {
          ...result,
          trialInfo: {
            mode: "FREE_COURTESY_TRIAL",
            usedToday: quota.used,
            remainingToday: quota.remaining,
            dailyLimit: quota.limit,
            resetAtUtc: quota.resetAt,
            paidEndpoint: `${baseUrl}/api/${tool}`,
          },
        }
      : result;
    return sendSignedJson(c, enriched, status, trialHeaders);
  });

  // Handlers pagos x402 (todos assinados com ML-DSA-65 / NIST FIPS 204)
  app.get("/api/pool-trap", async (c) => {
    const address = c.req.query("address") || "";
    if (!isEvmAddress(address)) return c.json({ ok: false, error: "Provide ?address=0x..." }, 400);
    const result = await getPoolTrapCheck(address);
    return sendSignedJson(c, result, result.ok ? 200 : 502);
  });

  app.get("/api/hl", async (c) => {
    const asset = c.req.query("asset") || "BTC";
    const result = await getHyperliquidSignal(asset);
    return sendSignedJson(c, result, result.ok ? 200 : 400);
  });

  app.get("/api/x402-check", async (c) => {
    const targetUrl = c.req.query("url") || "";
    if (!isSafePublicHttpsUrl(targetUrl)) {
      return c.json({ ok: false, error: "Provide ?url=https://... (valid public HTTPS URL)" }, 400);
    }
    const result = await checkX402Endpoint(targetUrl);
    return sendSignedJson(c, result, 200);
  });

  app.get("/api/hl-extremes", async (c) => {
    const result = await getHyperliquidExtremes();
    return sendSignedJson(c, result, result.ok ? 200 : 502);
  });

  app.get("/api/holders", async (c) => {
    const address = c.req.query("address") || "";
    if (!isEvmAddress(address)) return c.json({ ok: false, error: "Provide ?address=0x..." }, 400);
    const result = await getHolderDiversity(address);
    return sendSignedJson(c, result, result.ok ? 200 : 502);
  });

  app.get("/api/liquidity", async (c) => {
    const address = c.req.query("address") || "";
    if (!isEvmAddress(address)) return c.json({ ok: false, error: "Provide ?address=0x..." }, 400);
    const result = await getLiquidityHealth(address);
    return sendSignedJson(c, result, result.ok ? 200 : 502);
  });

  app.get("/api/age-anomaly", async (c) => {
    const address = c.req.query("address") || "";
    if (!isEvmAddress(address)) return c.json({ ok: false, error: "Provide ?address=0x..." }, 400);
    const result = await getTokenAgeAnomaly(address);
    return sendSignedJson(c, result, result.ok ? 200 : 502);
  });

  app.get("/api/trending", async (c) => {
    const result = await getBaseTrending();
    return sendSignedJson(c, result, result.ok ? 200 : 502);
  });

  app.get("/api/token", async (c) => {
    const address = c.req.query("address") || "";
    if (!isEvmAddress(address)) return c.json({ ok: false, error: "Provide ?address=0x..." }, 400);
    const result = await getBaseTokenScan(address);
    return sendSignedJson(c, result, result.ok ? 200 : 502);
  });

  app.get("/api/quantum-audit", async (c) => {
    const address = c.req.query("address") || "";
    const targetUrl = c.req.query("url") || "";
    const result = await getQuantumReadinessAudit({ address, url: targetUrl });
    return sendSignedJson(c, result, result.ok ? 200 : 400);
  });

  app.get("/api/wallet", async (c) => {
    const address = c.req.query("address") || "";
    if (!isEvmAddress(address)) return c.json({ ok: false, error: "Provide ?address=0x..." }, 400);
    const result = await getBaseWalletAudit(address);
    return sendSignedJson(c, result, result.ok ? 200 : 502);
  });

  app.get("/api/deployer", async (c) => {
    const address = c.req.query("address") || "";
    if (!isEvmAddress(address)) return c.json({ ok: false, error: "Provide ?address=0x..." }, 400);
    const result = await getBaseDeployer(address);
    return sendSignedJson(c, result, result.ok ? 200 : 502);
  });

  return app;
}
