/**
 * onchain.mjs — Motor somente-leitura de dados reais on-chain para a API x402 do BUG AI CAT ($QBUG)
 *
 * 100% compativel com Node.js e Cloudflare Workers / Vercel Edge (usa apenas fetch padrao).
 * ZERO chaves privadas, ZERO transacoes, ZERO custo de LLM por chamada.
 */

const DISCLAIMER = "Descriptive on-chain data analysis only — not financial advice (NFA). Point-in-time snapshot.";

async function fetchJson(url, opts = {}, timeoutMs = 15000) {
  try {
    const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(timeoutMs) });
    const text = await res.text();
    try {
      return { ok: res.ok, status: res.status, data: JSON.parse(text) };
    } catch {
      return { ok: res.ok, status: res.status, data: null, raw: text.slice(0, 400) };
    }
  } catch (err) {
    return { ok: false, status: 0, error: err?.message || String(err) };
  }
}

export function isEvmAddress(addr) {
  return /^0x[a-fA-F0-9]{40}$/.test(String(addr || "").trim());
}

export function isSafePublicHttpsUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl || "").trim());
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("169.254.") ||
      host === "0.0.0.0" ||
      host === "[::1]" ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function getHyperliquidSignal(asset) {
  const symbol = String(asset || "BTC").trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (!symbol) return { ok: false, error: "Missing or invalid asset symbol" };

  const r = await fetchJson("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "metaAndAssetCtxs" }),
  });

  if (!r.ok || !Array.isArray(r.data) || r.data.length < 2) {
    return { ok: false, source: "Hyperliquid Public API", error: r.error || `HTTP ${r.status}` };
  }

  const [meta, ctxs] = r.data;
  const universe = meta?.universe || [];
  const idx = universe.findIndex((u) => String(u.name).toUpperCase() === symbol);
  if (idx < 0) {
    return { ok: false, source: "Hyperliquid Public API", error: `Asset ${symbol} not found on Hyperliquid` };
  }

  const c = ctxs[idx] || {};
  const markPx = Number(c.markPx || 0);
  const oraclePx = Number(c.oraclePx || 0);
  const prevDayPx = Number(c.prevDayPx || markPx || 1);
  const change24hPct = prevDayPx ? Number((((markPx - prevDayPx) / prevDayPx) * 100).toFixed(4)) : 0;
  const fundingHourly = Number(c.funding || 0);
  const fundingHourlyPct = Number((fundingHourly * 100).toFixed(5));
  const fundingAnnualizedPct = Number((fundingHourly * 24 * 365 * 100).toFixed(2));
  const openInterest = Number(c.openInterest || 0);
  const openInterestUsd = Number((openInterest * markPx).toFixed(2));
  const dayVolumeUsd = Number(c.dayNtlVlm || 0);
  const premium = Number(c.premium || 0);

  let crowdingRegime = "NEUTRAL";
  if (fundingAnnualizedPct >= 35) crowdingRegime = "CROWDED_LONGS";
  else if (fundingAnnualizedPct <= -20) crowdingRegime = "CROWDED_SHORTS";
  else if (fundingAnnualizedPct >= 15) crowdingRegime = "MILD_LONG_BIAS";
  else if (fundingAnnualizedPct <= -8) crowdingRegime = "MILD_SHORT_BIAS";

  let momentumRegime = "CONSOLIDATION";
  if (change24hPct >= 5) momentumRegime = "RISK_ON_EXPANSION";
  else if (change24hPct <= -5) momentumRegime = "RISK_OFF_SELLOFF";
  else if (change24hPct >= 1.5) momentumRegime = "UPWARD_DRIFT";
  else if (change24hPct <= -1.5) momentumRegime = "DOWNWARD_DRIFT";

  return {
    ok: true,
    provider: "BUG AI CAT ($QBUG)",
    asset: symbol,
    source: "Hyperliquid Public API",
    fetchedAt: new Date().toISOString(),
    signal: {
      crowdingRegime,
      momentumRegime,
      oiToVolumeRatio: dayVolumeUsd > 0 ? Number((openInterestUsd / dayVolumeUsd).toFixed(3)) : null,
    },
    metrics: {
      markPx,
      oraclePx,
      prevDayPx,
      change24hPct,
      fundingHourly,
      fundingHourlyPct,
      fundingAnnualizedPct,
      openInterest,
      openInterestUsd,
      dayVolumeUsd,
      premium,
    },
    disclaimer: DISCLAIMER,
  };
}

export async function getHyperliquidExtremes() {
  const r = await fetchJson("https://api.hyperliquid.xyz/info", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ type: "metaAndAssetCtxs" }),
  });

  if (!r.ok || !Array.isArray(r.data) || r.data.length < 2) {
    return { ok: false, source: "Hyperliquid Public API", error: r.error || `HTTP ${r.status}` };
  }

  const [meta, ctxs] = r.data;
  const universe = meta?.universe || [];
  const rows = [];

  for (let i = 0; i < universe.length; i++) {
    const name = universe[i]?.name;
    const c = ctxs[i] || {};
    const markPx = Number(c.markPx || 0);
    const prevDayPx = Number(c.prevDayPx || markPx || 1);
    const dayVolumeUsd = Number(c.dayNtlVlm || 0);
    const openInterestUsd = Number((Number(c.openInterest || 0) * markPx).toFixed(2));
    if (!name || markPx <= 0 || dayVolumeUsd < 500000) continue;

    const fundingHourly = Number(c.funding || 0);
    const fundingAnnualizedPct = Number((fundingHourly * 24 * 365 * 100).toFixed(2));
    const change24hPct = prevDayPx ? Number((((markPx - prevDayPx) / prevDayPx) * 100).toFixed(2)) : 0;

    rows.push({
      asset: name,
      markPx,
      change24hPct,
      fundingHourlyPct: Number((fundingHourly * 100).toFixed(5)),
      fundingAnnualizedPct,
      openInterestUsd,
      dayVolumeUsd: Number(dayVolumeUsd.toFixed(2)),
    });
  }

  const byFundingDesc = [...rows].sort((a, b) => b.fundingAnnualizedPct - a.fundingAnnualizedPct);
  const byFundingAsc = [...rows].sort((a, b) => a.fundingAnnualizedPct - b.fundingAnnualizedPct);
  const byVolumeDesc = [...rows].sort((a, b) => b.dayVolumeUsd - a.dayVolumeUsd);

  return {
    ok: true,
    provider: "BUG AI CAT ($QBUG)",
    source: "Hyperliquid Public API",
    fetchedAt: new Date().toISOString(),
    marketsScanned: rows.length,
    topPositiveFunding: byFundingDesc.slice(0, 5),
    topNegativeFunding: byFundingAsc.slice(0, 5),
    topVolume24h: byVolumeDesc.slice(0, 5),
    disclaimer: DISCLAIMER,
  };
}

export async function getBaseDeployer(addr) {
  const clean = String(addr || "").trim();
  if (!isEvmAddress(clean)) {
    return { ok: false, error: "Invalid EVM address (expected 0x + 40 hex chars)" };
  }

  const [infoRes, txRes] = await Promise.all([
    fetchJson(`https://base.blockscout.com/api/v2/addresses/${clean}`),
    fetchJson(`https://base.blockscout.com/api/v2/addresses/${clean}/transactions?filter=from`),
  ]);

  const items = Array.isArray(txRes.data?.items) ? txRes.data.items : [];
  const creations = items
    .filter((tx) => !tx.to || (Array.isArray(tx.transaction_types) && tx.transaction_types.includes("contract_creation")))
    .map((tx) => ({
      hash: tx.hash,
      timestamp: tx.timestamp,
      createdContract: tx.created_contract?.hash || null,
      createdName: tx.created_contract?.name || null,
      status: tx.status,
    }));

  const flags = [];
  if (creations.length >= 5) flags.push("SERIAL_CONTRACT_DEPLOYER");
  else if (creations.length >= 2) flags.push("MULTIPLE_CONTRACTS_DEPLOYED");
  if (items.length === 0) flags.push("NO_OUTGOING_HISTORY_ON_BASE");

  const riskLevel = creations.length >= 5 ? "HIGH" : creations.length >= 2 ? "MEDIUM" : "LOW";

  return {
    ok: true,
    provider: "BUG AI CAT ($QBUG)",
    address: clean,
    chain: "base (eip155:8453)",
    sources: ["Base Blockscout API v2"],
    fetchedAt: new Date().toISOString(),
    assessment: {
      riskLevel,
      flags,
    },
    addressInfo: {
      isContract: Boolean(infoRes.data?.is_contract),
      ethBalanceWei: infoRes.data?.coin_balance || "0",
      txCountSampled: items.length,
    },
    contractCreationsSampled: creations.length,
    creations: creations.slice(0, 25),
    disclaimer: DISCLAIMER,
  };
}

export async function getBaseTokenScan(addr, { includeDeployer = true } = {}) {
  const clean = String(addr || "").trim();
  if (!isEvmAddress(clean)) {
    return { ok: false, error: "Invalid EVM token or pool address (expected 0x + 40 hex chars)" };
  }

  const lower = clean.toLowerCase();
  const [dexToken, dexPair, gpRes, bsRes] = await Promise.all([
    fetchJson(`https://api.dexscreener.com/latest/dex/tokens/${clean}`),
    fetchJson(`https://api.dexscreener.com/latest/dex/pairs/base/${clean}`),
    fetchJson(`https://api.gopluslabs.io/api/v1/token_security/8453?contract_addresses=${lower}`),
    fetchJson(`https://base.blockscout.com/api/v2/tokens/${clean}`),
  ]);

  const rawPairs = [
    ...(Array.isArray(dexToken.data?.pairs) ? dexToken.data.pairs : []),
    ...(Array.isArray(dexPair.data?.pairs) ? dexPair.data.pairs : []),
  ].filter((p) => p && p.chainId === "base");

  rawPairs.sort((a, b) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0));
  const top = rawPairs[0] || {};
  const gp = (gpRes.data?.result && gpRes.data.result[lower]) || {};
  const holders = Array.isArray(gp.holders) ? gp.holders : [];
  const top10Pct = Number(
    holders.slice(0, 10).reduce((sum, h) => sum + Number(h.percent || 0) * 100, 0).toFixed(2)
  );
  const creator = gp.creator_address || bsRes.data?.creator_address_hash || "";
  const deployerInfo =
    includeDeployer && creator && isEvmAddress(creator) ? await getBaseDeployer(creator) : null;

  const flags = [];
  if (gp.is_honeypot === "1") flags.push("HONEYPOT_DETECTED");
  if (gp.is_open_source === "0") flags.push("UNVERIFIED_SOURCE");
  if (gp.is_mintable === "1") flags.push("MINTABLE");
  if (gp.can_take_back_ownership === "1") flags.push("OWNERSHIP_RECLAIMABLE");
  if (gp.hidden_owner === "1") flags.push("HIDDEN_OWNER");
  if (gp.is_blacklisted === "1") flags.push("BLACKLIST_FUNCTION");
  if (gp.transfer_pausable === "1") flags.push("TRANSFER_PAUSABLE");
  if (Number(gp.buy_tax || 0) > 0.05) flags.push("HIGH_BUY_TAX");
  if (Number(gp.sell_tax || 0) > 0.05) flags.push("HIGH_SELL_TAX");
  if (Number(top.liquidity?.usd || 0) < 5000) flags.push("LOW_LIQUIDITY");
  if (top10Pct > 50) flags.push("HIGH_TOP10_CONCENTRATION");
  if (deployerInfo?.ok && deployerInfo.contractCreationsSampled >= 5) flags.push("SERIAL_DEPLOYER");

  const critical = flags.some((f) =>
    ["HONEYPOT_DETECTED", "HIDDEN_OWNER", "OWNERSHIP_RECLAIMABLE", "TRANSFER_PAUSABLE", "BLACKLIST_FUNCTION"].includes(f)
  );
  const verdict = critical ? "RUN" : flags.length >= 1 ? "CAUTION" : "CHECK";

  const liquidityUsd = Number(top.liquidity?.usd || 0);
  const volume24hUsd = Number(top.volume?.h24 || 0);
  const pairCreatedAt = Number(top.pairCreatedAt || 0);
  const ageHours = pairCreatedAt ? Math.max(0, Number(((Date.now() - pairCreatedAt) / 3600000).toFixed(2))) : null;
  const ageDays = ageHours !== null ? Number((ageHours / 24).toFixed(2)) : null;

  return {
    ok: true,
    provider: "BUG AI CAT ($QBUG)",
    address: clean,
    chain: "base (eip155:8453)",
    sources: ["DexScreener API", "GoPlus Security API (Base 8453)", "Base Blockscout API v2"],
    fetchedAt: new Date().toISOString(),
    verdict,
    flags,
    token: {
      name: top.baseToken?.name || gp.token_name || bsRes.data?.name || null,
      symbol: top.baseToken?.symbol || gp.token_symbol || bsRes.data?.symbol || null,
      priceUsd: Number(top.priceUsd || 0),
      fdvUsd: Number(top.fdv || 0),
      marketCapUsd: Number(top.marketCap || 0),
      liquidityUsd,
      volume24hUsd,
      volumeToLiquidityRatio: liquidityUsd > 0 ? Number((volume24hUsd / liquidityUsd).toFixed(3)) : null,
      txns24h: top.txns?.h24 || null,
      priceChange24hPct: Number(top.priceChange?.h24 || 0),
      dexId: top.dexId || null,
      pairAddress: top.pairAddress || null,
      pairCreatedAt: pairCreatedAt ? new Date(pairCreatedAt).toISOString() : null,
      ageHours,
      ageDays,
      totalPairsOnBase: rawPairs.length,
    },
    security: {
      isHoneypot: gp.is_honeypot === "1",
      isOpenSource: gp.is_open_source === "1",
      isProxy: gp.is_proxy === "1",
      isMintable: gp.is_mintable === "1",
      canTakeBackOwnership: gp.can_take_back_ownership === "1",
      hiddenOwner: gp.hidden_owner === "1",
      isBlacklisted: gp.is_blacklisted === "1",
      transferPausable: gp.transfer_pausable === "1",
      buyTax: Number(gp.buy_tax || 0),
      sellTax: Number(gp.sell_tax || 0),
      holderCount: Number(gp.holder_count || bsRes.data?.holders_count || 0),
      top10Pct,
      topHoldersSample: holders.slice(0, 10).map((h) => ({
        address: h.address,
        pct: Number((Number(h.percent || 0) * 100).toFixed(2)),
        isContract: Boolean(h.is_contract),
        isLocked: Boolean(h.is_locked),
      })),
      creatorAddress: creator || null,
      ownerAddress: gp.owner_address || null,
      lpHolderCount: Number(gp.lp_holder_count || 0),
    },
    deployer: deployerInfo?.ok
      ? {
          address: deployerInfo.address,
          contractCreationsSampled: deployerInfo.contractCreationsSampled,
          recentCreations: deployerInfo.creations.slice(0, 10),
        }
      : null,
    disclaimer: DISCLAIMER,
  };
}

export async function getPoolTrapCheck(addr) {
  const scan = await getBaseTokenScan(addr, { includeDeployer: false });
  if (!scan.ok) return scan;

  const trapFlags = scan.flags.filter((f) =>
    [
      "HONEYPOT_DETECTED",
      "UNVERIFIED_SOURCE",
      "HIDDEN_OWNER",
      "OWNERSHIP_RECLAIMABLE",
      "BLACKLIST_FUNCTION",
      "TRANSFER_PAUSABLE",
      "HIGH_BUY_TAX",
      "HIGH_SELL_TAX",
      "LOW_LIQUIDITY",
    ].includes(f)
  );

  const isTrap = trapFlags.some((f) =>
    ["HONEYPOT_DETECTED", "TRANSFER_PAUSABLE", "BLACKLIST_FUNCTION", "HIGH_SELL_TAX"].includes(f)
  );
  const verdict = isTrap ? "TRAP" : trapFlags.length > 0 ? "CAUTION" : "SAFE";

  return {
    ok: true,
    provider: "BUG AI CAT ($QBUG)",
    address: scan.address,
    chain: scan.chain,
    fetchedAt: scan.fetchedAt,
    safeToTrade: verdict === "SAFE",
    verdict,
    flags: trapFlags,
    pool: {
      symbol: scan.token.symbol,
      dexId: scan.token.dexId,
      pairAddress: scan.token.pairAddress,
      liquidityUsd: scan.token.liquidityUsd,
      volume24hUsd: scan.token.volume24hUsd,
      buyTaxPct: Number((scan.security.buyTax * 100).toFixed(2)),
      sellTaxPct: Number((scan.security.sellTax * 100).toFixed(2)),
      isHoneypot: scan.security.isHoneypot,
      isOpenSource: scan.security.isOpenSource,
    },
    disclaimer: DISCLAIMER,
  };
}

export async function getHolderDiversity(addr) {
  const scan = await getBaseTokenScan(addr, { includeDeployer: false });
  if (!scan.ok) return scan;

  const sample = scan.security.topHoldersSample || [];
  const pcts = sample.map((h) => h.pct).filter((p) => p > 0);
  let giniEstimate = null;
  if (pcts.length >= 2) {
    const n = pcts.length;
    const mean = pcts.reduce((a, b) => a + b, 0) / n;
    let diffSum = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) diffSum += Math.abs(pcts[i] - pcts[j]);
    }
    giniEstimate = mean > 0 ? Number((diffSum / (2 * n * n * mean)).toFixed(3)) : 0;
  }

  const top10Pct = scan.security.top10Pct;
  const holderCount = scan.security.holderCount;
  let diversityScore = Math.max(0, Math.min(100, Math.round(100 - top10Pct * 0.9)));
  if (holderCount < 50) diversityScore = Math.min(diversityScore, 35);
  else if (holderCount < 200) diversityScore = Math.min(diversityScore, 60);

  const concentrationRisk = top10Pct >= 65 ? "HIGH" : top10Pct >= 40 ? "MEDIUM" : "LOW";

  return {
    ok: true,
    provider: "BUG AI CAT ($QBUG)",
    address: scan.address,
    symbol: scan.token.symbol,
    chain: scan.chain,
    fetchedAt: scan.fetchedAt,
    diversityScore,
    concentrationRisk,
    metrics: {
      holderCount,
      top10Pct,
      giniTop10Estimate: giniEstimate,
      lpHolderCount: scan.security.lpHolderCount,
    },
    topHolders: sample,
    disclaimer: DISCLAIMER,
  };
}

export async function getLiquidityHealth(addr) {
  const scan = await getBaseTokenScan(addr, { includeDeployer: false });
  if (!scan.ok) return scan;

  const liq = scan.token.liquidityUsd;
  const vol = scan.token.volume24hUsd;
  const fdv = scan.token.fdvUsd;
  const buys = Number(scan.token.txns24h?.buys || 0);
  const sells = Number(scan.token.txns24h?.sells || 0);
  const fdvToLiq = liq > 0 && fdv > 0 ? Number((fdv / liq).toFixed(2)) : null;
  const volToLiq = liq > 0 ? Number((vol / liq).toFixed(3)) : null;
  const buySellRatio = sells > 0 ? Number((buys / sells).toFixed(2)) : buys > 0 ? buys : null;

  let healthScore = 50;
  if (liq >= 250000) healthScore += 30;
  else if (liq >= 50000) healthScore += 20;
  else if (liq >= 10000) healthScore += 5;
  else healthScore -= 30;

  if (fdvToLiq !== null && fdvToLiq > 40) healthScore -= 20;
  else if (fdvToLiq !== null && fdvToLiq <= 12) healthScore += 10;

  if (scan.token.ageDays !== null && scan.token.ageDays >= 30) healthScore += 10;
  healthScore = Math.max(0, Math.min(100, healthScore));

  const exitRisk = healthScore >= 70 ? "LOW" : healthScore >= 45 ? "MEDIUM" : "HIGH";

  return {
    ok: true,
    provider: "BUG AI CAT ($QBUG)",
    address: scan.address,
    symbol: scan.token.symbol,
    chain: scan.chain,
    fetchedAt: scan.fetchedAt,
    healthScore,
    exitRisk,
    metrics: {
      dexId: scan.token.dexId,
      pairAddress: scan.token.pairAddress,
      liquidityUsd: liq,
      fdvUsd: fdv,
      volume24hUsd: vol,
      fdvToLiquidityRatio: fdvToLiq,
      volumeToLiquidityRatio: volToLiq,
      buys24h: buys,
      sells24h: sells,
      buySellRatio,
      ageDays: scan.token.ageDays,
      totalPairsOnBase: scan.token.totalPairsOnBase,
    },
    disclaimer: DISCLAIMER,
  };
}

export async function getTokenAgeAnomaly(addr) {
  const scan = await getBaseTokenScan(addr, { includeDeployer: false });
  if (!scan.ok) return scan;

  const ageHours = scan.token.ageHours;
  const liq = scan.token.liquidityUsd;
  const vol = scan.token.volume24hUsd;
  const holders = scan.security.holderCount;
  const totalTxns = Number(scan.token.txns24h?.buys || 0) + Number(scan.token.txns24h?.sells || 0);
  const reasons = [];
  let anomalyScore = 0;

  if (ageHours !== null && ageHours < 48 && vol > 500000) {
    reasons.push("EXTREME_VOLUME_ON_NEW_PAIR");
    anomalyScore += 40;
  }
  if (liq > 0 && vol / liq > 12) {
    reasons.push("HIGH_VOLUME_TO_LIQUIDITY_CHURN");
    anomalyScore += 30;
  }
  if (holders > 0 && vol / holders > 2500) {
    reasons.push("UNUSUALLY_HIGH_VOLUME_PER_HOLDER");
    anomalyScore += 25;
  }
  if (totalTxns > 500 && holders > 0 && holders < 100) {
    reasons.push("MANY_SWAPS_FEW_UNIQUE_HOLDERS");
    anomalyScore += 25;
  }
  anomalyScore = Math.min(100, anomalyScore);

  return {
    ok: true,
    provider: "BUG AI CAT ($QBUG)",
    address: scan.address,
    symbol: scan.token.symbol,
    chain: scan.chain,
    fetchedAt: scan.fetchedAt,
    anomalyDetected: anomalyScore >= 35,
    anomalyScore,
    reasons,
    metrics: {
      ageHours,
      ageDays: scan.token.ageDays,
      liquidityUsd: liq,
      volume24hUsd: vol,
      holderCount: holders,
      txns24hTotal: totalTxns,
    },
    disclaimer: DISCLAIMER,
  };
}

export async function checkX402Endpoint(targetUrl) {
  const cleanUrl = String(targetUrl || "").trim();
  if (!isSafePublicHttpsUrl(cleanUrl)) {
    return { ok: false, error: "Provide a valid public https:// URL (private/local hosts are blocked)" };
  }

  const startedAt = Date.now();
  try {
    const res = await fetch(cleanUrl, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    const latencyMs = Date.now() - startedAt;
    const rawHeader = res.headers.get("payment-required") || res.headers.get("PAYMENT-REQUIRED");

    let decoded = null;
    let parseError = null;
    if (rawHeader) {
      try {
        const jsonStr = atob(rawHeader);
        decoded = JSON.parse(jsonStr);
      } catch (err) {
        parseError = err?.message || "Invalid base64/JSON in PAYMENT-REQUIRED header";
      }
    }

    const accepts = Array.isArray(decoded?.accepts) ? decoded.accepts : [];
    const first = accepts[0] || null;
    const hasBazaar = Boolean(decoded?.extensions?.bazaar);
    const issues = [];

    if (res.status !== 402) issues.push(`Expected HTTP 402, received HTTP ${res.status}`);
    if (!rawHeader) issues.push("Missing PAYMENT-REQUIRED header");
    if (parseError) issues.push(parseError);
    if (decoded && decoded.x402Version !== 2) issues.push(`x402Version is ${decoded.x402Version} (expected 2)`);
    if (!first) issues.push("Missing accepts[] payment requirement entry");
    if (first && !first.network) issues.push("Missing accepts[0].network");
    if (first && !first.payTo) issues.push("Missing accepts[0].payTo");
    if (first && !first.amount) issues.push("Missing accepts[0].amount");
    if (!hasBazaar) issues.push("Missing extensions.bazaar discovery metadata");

    const compliant = res.status === 402 && Boolean(decoded) && Boolean(first) && issues.filter((i) => !i.includes("bazaar")).length === 0;

    return {
      ok: true,
      provider: "BUG AI CAT ($QBUG)",
      targetUrl: cleanUrl,
      checkedAt: new Date().toISOString(),
      latencyMs,
      httpStatus: res.status,
      compliant,
      bazaarReady: compliant && hasBazaar,
      x402Version: decoded?.x402Version ?? null,
      paymentSummary: first
        ? {
            scheme: first.scheme || null,
            network: first.network || null,
            amount: first.amount || null,
            asset: first.asset || null,
            payTo: first.payTo || null,
          }
        : null,
      issues,
      disclaimer: DISCLAIMER,
    };
  } catch (err) {
    return {
      ok: true,
      provider: "BUG AI CAT ($QBUG)",
      targetUrl: cleanUrl,
      checkedAt: new Date().toISOString(),
      latencyMs: Date.now() - startedAt,
      httpStatus: 0,
      compliant: false,
      bazaarReady: false,
      issues: [`Request failed: ${err?.message || String(err)}`],
      disclaimer: DISCLAIMER,
    };
  }
}

export async function getBaseWalletAudit(addr) {
  const clean = String(addr || "").trim();
  if (!isEvmAddress(clean)) {
    return { ok: false, error: "Invalid EVM wallet address (expected 0x + 40 hex chars)" };
  }

  const lower = clean.toLowerCase();
  const [infoRes, txRes, approvalsRes, addressSecRes] = await Promise.all([
    fetchJson(`https://base.blockscout.com/api/v2/addresses/${clean}`),
    fetchJson(`https://base.blockscout.com/api/v2/addresses/${clean}/transactions`),
    fetchJson(`https://api.gopluslabs.io/api/v2/token_approval_security/8453?addresses=${lower}`),
    fetchJson(`https://api.gopluslabs.io/api/v1/address_security/${lower}?chain_id=8453`),
  ]);

  const txItems = Array.isArray(txRes.data?.items) ? txRes.data.items : [];
  const approvals = Array.isArray(approvalsRes.data?.result) ? approvalsRes.data.result : [];
  const addrSec = addressSecRes.data?.result || {};

  const redFlags = [];
  for (const [key, val] of Object.entries(addrSec)) {
    if (val === "1" || val === 1 || val === true) {
      redFlags.push(`GOPLUS_${key.toUpperCase()}`);
    }
  }
  if (approvals.length >= 10) redFlags.push("MANY_OPEN_TOKEN_APPROVALS");
  if (txItems.length === 0) redFlags.push("NO_PRIOR_ONCHAIN_HISTORY_ON_BASE");

  let trustScore = 75;
  if (txItems.length === 0) trustScore = 58;
  else if (txItems.length >= 20) trustScore = 82;
  if (approvals.length >= 10) trustScore -= 10;
  const securityHits = redFlags.filter((f) => f.startsWith("GOPLUS_")).length;
  trustScore = Math.max(0, Math.min(100, trustScore - securityHits * 35));

  let verdict = "CAUTION";
  if (securityHits > 0) verdict = "HIGH_RISK";
  else if (txItems.length > 0 && trustScore >= 75) verdict = "CLEAN_ACTIVE";
  else if (txItems.length === 0) verdict = "CLEAN_NO_HISTORY";

  return {
    ok: true,
    provider: "BUG AI CAT ($QBUG)",
    wallet: clean,
    chain: "base (eip155:8453)",
    sources: ["Base Blockscout API v2", "GoPlus Approval Security API (Base 8453)", "GoPlus Address Security API"],
    fetchedAt: new Date().toISOString(),
    assessment: {
      trustScore,
      verdict,
      redFlags,
    },
    account: {
      isContract: Boolean(infoRes.data?.is_contract),
      ethBalanceWei: infoRes.data?.coin_balance || "0",
      ethBalanceApprox: Number((Number(infoRes.data?.coin_balance || 0) / 1e18).toFixed(6)),
      recentTxCount: txItems.length,
      recentMethods: txItems.slice(0, 15).map((t) => ({
        hash: t.hash,
        timestamp: t.timestamp,
        to: t.to?.hash || null,
        method: t.method || null,
        status: t.status,
      })),
    },
    addressSecurity: addrSec,
    tokenApprovalsCount: approvals.length,
    tokenApprovals: approvals.slice(0, 20),
    disclaimer: DISCLAIMER,
  };
}

export async function getBaseTrending() {
  const [boostsLatest, boostsTop, profiles, searchFallback] = await Promise.all([
    fetchJson("https://api.dexscreener.com/token-boosts/latest/v1"),
    fetchJson("https://api.dexscreener.com/token-boosts/top/v1"),
    fetchJson("https://api.dexscreener.com/token-profiles/latest/v1"),
    fetchJson("https://api.dexscreener.com/latest/dex/search?q=WETH%20base"),
  ]);

  const combined = [
    ...(Array.isArray(boostsLatest.data) ? boostsLatest.data : []),
    ...(Array.isArray(boostsTop.data) ? boostsTop.data : []),
    ...(Array.isArray(profiles.data) ? profiles.data : []),
  ];

  const seen = new Set();
  const baseTokens = [];
  for (const item of combined) {
    if (!item || item.chainId !== "base" || !item.tokenAddress) continue;
    const key = String(item.tokenAddress).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    baseTokens.push({ tokenAddress: item.tokenAddress, url: item.url || null });
    if (baseTokens.length >= 6) break;
  }

  if (baseTokens.length < 3 && Array.isArray(searchFallback.data?.pairs)) {
    const ignore = new Set([
      "0x4200000000000000000000000000000000000006",
      "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    ]);
    for (const p of searchFallback.data.pairs) {
      if (p.chainId !== "base" || !p.baseToken?.address) continue;
      const key = p.baseToken.address.toLowerCase();
      if (seen.has(key) || ignore.has(key)) continue;
      seen.add(key);
      baseTokens.push({ tokenAddress: p.baseToken.address, url: p.url || null });
      if (baseTokens.length >= 6) break;
    }
  }

  const enriched = [];
  for (const t of baseTokens.slice(0, 3)) {
    const details = await getBaseTokenScan(t.tokenAddress, { includeDeployer: false });
    if (details.ok) {
      enriched.push({
        tokenAddress: t.tokenAddress,
        symbol: details.token.symbol,
        name: details.token.name,
        verdict: details.verdict,
        liquidityUsd: details.token.liquidityUsd,
        volume24hUsd: details.token.volume24hUsd,
        priceChange24hPct: details.token.priceChange24hPct,
        holderCount: details.security.holderCount,
        top10Pct: details.security.top10Pct,
        isHoneypot: details.security.isHoneypot,
        isOpenSource: details.security.isOpenSource,
        flags: details.flags,
      });
    }
  }

  return {
    ok: true,
    provider: "BUG AI CAT ($QBUG)",
    chain: "base (eip155:8453)",
    fetchedAt: new Date().toISOString(),
    count: enriched.length,
    trending: enriched,
    disclaimer: DISCLAIMER,
  };
}

/**
 * Auditoria de Prontidao Pos-Quantica (Quantum-Readiness Audit)
 *
 * Aceita:
 *   - address (carteira ou contrato na Base): analisa exposicao de chave publica ECDSA (secp256k1)
 *     via historico de transacoes de saida + tipo de conta (EOA vs Smart Contract / ERC-4337).
 *   - url (endpoint HTTPS publico): analisa camada de transporte (HTTPS, HSTS, HTTP/3, borda Cloudflare
 *     X25519MLKEM768 / NIST FIPS 203) e camada de aplicacao (ML-DSA / /.well-known/pq-pubkey.json).
 */
export async function getQuantumReadinessAudit({ address = "", url = "" } = {}) {
  const cleanAddr = String(address || "").trim();
  const cleanUrl = String(url || "").trim();

  if (!cleanAddr && !cleanUrl) {
    return {
      ok: false,
      error: "Provide ?address=0x... (Base wallet/contract) and/or ?url=https://... (public API/site)",
    };
  }
  if (cleanAddr && !isEvmAddress(cleanAddr)) {
    return { ok: false, error: "Invalid Base EVM address (expected 0x + 40 hex chars)" };
  }
  if (cleanUrl && !isSafePublicHttpsUrl(cleanUrl)) {
    return { ok: false, error: "Invalid public https:// URL" };
  }

  let walletAudit = null;
  let endpointAudit = null;
  const recommendations = [];

  if (cleanAddr) {
    const [addrInfo, outTxs] = await Promise.all([
      fetchJson(`https://base.blockscout.com/api/v2/addresses/${cleanAddr}`),
      fetchJson(`https://base.blockscout.com/api/v2/addresses/${cleanAddr}/transactions?filter=from`),
    ]);

    const isContract = Boolean(addrInfo.data?.is_contract);
    const isVerified = Boolean(addrInfo.data?.is_verified);
    const txItems = Array.isArray(outTxs.data?.items) ? outTxs.data.items : [];
    const outboundTxSampleCount = txItems.length;
    const publicKeyExposedOnChain = !isContract && outboundTxSampleCount > 0;

    let walletScore = 70;
    const findings = [];

    if (isContract) {
      walletScore = 82;
      findings.push("SMART_CONTRACT_OR_AA_ACCOUNT_UPGRADEABLE_PATH");
      recommendations.push(
        "Smart contract / Account Abstraction wallets can adopt post-quantum signature validators (e.g., ML-DSA / Falcon / ERC-4337 modules) without migrating funds to a new address."
      );
    } else if (publicKeyExposedOnChain) {
      walletScore = 42;
      findings.push("ECDSA_SECP256K1_PUBLIC_KEY_EXPOSED_ON_CHAIN");
      findings.push(`OUTBOUND_TX_OBSERVED_SAMPLE_${outboundTxSampleCount}`);
      recommendations.push(
        "This EOA has already signed outbound transactions, exposing its raw secp256k1 public key on Base. For long-term cold storage, prefer fresh receive-only addresses or ERC-4337 smart wallets."
      );
    } else {
      walletScore = 74;
      findings.push("ECDSA_PUBLIC_KEY_STILL_HASH_PROTECTED_KECCAK256");
      recommendations.push(
        "No outbound transactions detected yet: the raw secp256k1 public key remains hidden behind its Keccak-256 address hash until the first outgoing signature."
      );
    }

    const exposureLevel = walletScore >= 75 ? "LOW" : walletScore >= 55 ? "MODERATE" : "HIGH";

    walletAudit = {
      chain: "base (eip155:8453)",
      address: cleanAddr,
      accountType: isContract ? "SMART_CONTRACT" : "EOA",
      isVerifiedContract: isVerified,
      outboundTxSampleCount,
      publicKeyExposedOnChain,
      quantumReadinessScore: walletScore,
      exposureLevel,
      findings,
    };
  }

  if (cleanUrl) {
    const u = new URL(cleanUrl);
    const pqPubkeyUrl = `${u.origin}/.well-known/pq-pubkey.json`;

    let status = 0;
    let headersObj = {};
    let fetchError = null;
    try {
      const res = await fetch(cleanUrl, { method: "GET", signal: AbortSignal.timeout(12000) });
      status = res.status;
      res.headers.forEach((v, k) => {
        headersObj[k.toLowerCase()] = v;
      });
    } catch (err) {
      fetchError = err?.message || String(err);
    }

    const pqManifestRes = await fetchJson(pqPubkeyUrl, {}, 8000);
    const hasPqPubkeyManifest = Boolean(pqManifestRes.ok && pqManifestRes.data?.applicationLayer?.publicKeyBase64);

    const serverHdr = String(headersObj["server"] || "").toLowerCase();
    const hasCloudflareEdge = Boolean(headersObj["cf-ray"] || serverHdr.includes("cloudflare"));
    const hasHsts = Boolean(headersObj["strict-transport-security"]);
    const hasHttp3 = String(headersObj["alt-svc"] || "").toLowerCase().includes("h3");
    const hasPqResponseSig = Boolean(headersObj["x-pq-signature"] && headersObj["x-pq-alg"]);

    let apiScore = 30; // base score for HTTPS
    const findings = [];

    if (fetchError) {
      apiScore = 10;
      findings.push("ENDPOINT_UNREACHABLE");
    } else {
      findings.push("HTTPS_ENABLED");
      if (hasCloudflareEdge) {
        apiScore += 30;
        findings.push("CLOUDFLARE_EDGE_TLS13_X25519MLKEM768_FIPS203");
      } else {
        recommendations.push("Enable hybrid post-quantum TLS 1.3 key exchange (X25519MLKEM768 / NIST FIPS 203) at your CDN or reverse proxy.");
      }
      if (hasHsts) {
        apiScore += 10;
        findings.push("HSTS_PRESENT");
      } else {
        recommendations.push("Add Strict-Transport-Security (HSTS) header to prevent protocol downgrade attacks.");
      }
      if (hasHttp3) {
        apiScore += 5;
        findings.push("HTTP3_QUIC_ADVERTISED");
      }
      if (hasPqPubkeyManifest || hasPqResponseSig) {
        apiScore += 25;
        findings.push("APP_LAYER_PQ_SIGNATURE_ML_DSA_FIPS204_DETECTED");
      } else {
        recommendations.push("Sign critical API payloads with NIST FIPS 204 (ML-DSA-65) and publish the public key at /.well-known/pq-pubkey.json.");
      }
    }

    apiScore = Math.min(100, apiScore);
    const readinessTier = apiScore >= 85 ? "PQ_READY" : apiScore >= 60 ? "TRANSPORT_PROTECTED" : "LEGACY_CLASSICAL";

    endpointAudit = {
      url: cleanUrl,
      httpStatus: status,
      fetchError,
      quantumReadinessScore: apiScore,
      readinessTier,
      transportLayer: {
        https: !fetchError,
        hsts: hasHsts,
        http3: hasHttp3,
        cloudflareFips203Edge: hasCloudflareEdge,
      },
      applicationLayer: {
        pqSignatureHeader: headersObj["x-pq-alg"] || null,
        pqPubkeyManifestFound: hasPqPubkeyManifest,
        pqPubkeyUrl,
      },
      findings,
    };
  }

  const scores = [walletAudit?.quantumReadinessScore, endpointAudit?.quantumReadinessScore].filter(
    (s) => typeof s === "number"
  );
  const overallScore = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;

  return {
    ok: true,
    provider: "BUG AI CAT ($QBUG)",
    standardReference: ["NIST FIPS 203 (ML-KEM)", "NIST FIPS 204 (ML-DSA)"],
    fetchedAt: new Date().toISOString(),
    overallQuantumReadinessScore: overallScore,
    walletAudit,
    endpointAudit,
    recommendations,
    disclaimer: DISCLAIMER,
  };
}
