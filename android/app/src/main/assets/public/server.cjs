var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// server.ts
var import_express = __toESM(require("express"), 1);
var import_path = __toESM(require("path"), 1);
var import_fs = __toESM(require("fs"), 1);
var import_vite = require("vite");
var import_genai = require("@google/genai");
var import_dotenv = __toESM(require("dotenv"), 1);
import_dotenv.default.config();
var aiClient = null;
function getGeminiClient() {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("System API Key is not defined. Please add the required credential in the secrets configuration panel.");
    }
    aiClient = new import_genai.GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build"
        }
      }
    });
  }
  return aiClient;
}
async function startServer() {
  const app = (0, import_express.default)();
  const PORT = 3e3;
  app.use(import_express.default.json());
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: (/* @__PURE__ */ new Date()).toISOString() });
  });
  app.get("/api/ticker-data", async (req, res) => {
    const ticker = req.query.ticker;
    if (!ticker || typeof ticker !== "string") {
      res.status(400).json({ error: "Ticker symbol is required." });
      return;
    }
    try {
      const cleanTicker = ticker.trim().toUpperCase();
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cleanTicker)}?range=3mo&interval=1d`;
      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        }
      });
      if (!response.ok) {
        throw new Error(`Failed to fetch ticker data: status ${response.status}`);
      }
      const data = await response.json();
      const result = data?.chart?.result?.[0];
      if (!result) {
        throw new Error(`No market results returned for ticker: ${cleanTicker}`);
      }
      const meta = result.meta;
      const currentPrice = meta.regularMarketPrice ?? meta.chartPreviousClose ?? 100;
      const rawTimestamps = result.timestamp || [];
      const rawCloses = result.indicators?.quote?.[0]?.close || [];
      const historyList = [];
      for (let i = 0; i < rawTimestamps.length; i++) {
        const timestamp = rawTimestamps[i];
        const price = rawCloses[i];
        if (typeof price === "number" && price > 0 && timestamp) {
          const dateStr = new Date(timestamp * 1e3).toISOString().split("T")[0];
          historyList.push({
            date: dateStr,
            price: parseFloat(price.toFixed(2)),
            returnVal: 0
          });
        }
      }
      if (historyList.length < 5) {
        res.json({
          ticker: cleanTicker,
          currentPrice,
          volatility: 0.22,
          expectedReturn: 0.12,
          historyCount: historyList.length,
          historyWithVol: []
        });
        return;
      }
      for (let i = 1; i < historyList.length; i++) {
        const prevPrice = historyList[i - 1].price;
        const currentPriceVal = historyList[i].price;
        if (prevPrice > 0) {
          historyList[i].returnVal = (currentPriceVal - prevPrice) / prevPrice;
        }
      }
      const returns = historyList.slice(1).map((h) => h.returnVal);
      const totalDays = returns.length;
      const meanReturn = returns.reduce((sum, val) => sum + val, 0) / totalDays;
      const squaredDiffsSum = returns.reduce((sum, val) => sum + Math.pow(val - meanReturn, 2), 0);
      const variance = squaredDiffsSum / (totalDays - 1);
      const dailyVolatility = Math.sqrt(variance);
      const annualizedVol = dailyVolatility * Math.sqrt(252);
      const annualizedReturn = meanReturn * 252;
      const rollingWindow = 15;
      const historyWithVol = historyList.map((item, idx) => {
        if (idx < rollingWindow) {
          return {
            date: item.date,
            price: item.price,
            rollingVol: isNaN(annualizedVol) ? 0.22 : parseFloat(annualizedVol.toFixed(4))
          };
        }
        const subsetReturns = historyList.slice(idx - rollingWindow + 1, idx + 1).map((h) => h.returnVal);
        const subMean = subsetReturns.reduce((sum, v) => sum + v, 0) / subsetReturns.length;
        const subSqDiffSum = subsetReturns.reduce((sum, v) => sum + Math.pow(v - subMean, 2), 0);
        const subVariance = subSqDiffSum / (subsetReturns.length - 1);
        const subDailyVol = Math.sqrt(subVariance);
        const subAnnualized = subDailyVol * Math.sqrt(252);
        return {
          date: item.date,
          price: item.price,
          rollingVol: isNaN(subAnnualized) ? 0.22 : parseFloat(Math.max(0.01, Math.min(1.8, subAnnualized)).toFixed(4))
        };
      });
      res.json({
        ticker: cleanTicker,
        currentPrice: parseFloat(currentPrice.toFixed(2)),
        // Cap boundaries to guard model against hyper-volatile penny stocks crashing charts
        volatility: isNaN(annualizedVol) ? 0.22 : parseFloat(Math.max(0.01, Math.min(1.8, annualizedVol)).toFixed(4)),
        expectedReturn: isNaN(annualizedReturn) ? 0.11 : parseFloat(Math.max(-0.95, Math.min(1.8, annualizedReturn)).toFixed(4)),
        historyCount: historyList.length,
        historyWithVol
      });
    } catch (error) {
      console.error(`Error fetching ticker ${ticker}:`, error);
      res.status(500).json({ error: error.message || "Failed to process ticker calculation request." });
    }
  });
  app.get("/api/market-sentiment", async (req, res) => {
    try {
      const response = await fetch("https://api.alternative.me/fng/?limit=1", {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        },
        // Wait at most 4 seconds before aborting
        signal: AbortSignal.timeout ? AbortSignal.timeout(4e3) : void 0
      });
      if (!response.ok) {
        throw new Error(`Failed status: ${response.status}`);
      }
      const data = await response.json();
      const firstItem = data?.data?.[0];
      if (firstItem) {
        res.json({
          provider: "Alternative.me",
          value: parseInt(firstItem.value, 10) || 50,
          classification: firstItem.value_classification || "Neutral",
          timestamp: firstItem.timestamp ? new Date(parseInt(firstItem.timestamp) * 1e3).toISOString() : (/* @__PURE__ */ new Date()).toISOString()
        });
        return;
      }
    } catch (error) {
      console.warn("Using fallback market sentiment due to fetch error:", error.message);
    }
    res.json({
      provider: "ODINVEST Index Proxy (Fallback)",
      value: 62,
      classification: "Greed",
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app.get("/api/portfolio-backtest", async (req, res) => {
    const tickersStr = req.query.tickers;
    const weightsStr = req.query.weights;
    const rawRange = (req.query.range || "1y").toString().trim().toLowerCase();
    const allowedRanges = ["1mo", "3mo", "6mo", "1y", "2y", "5y", "max"];
    const rangeStr = allowedRanges.includes(rawRange) ? rawRange : "1y";
    if (!tickersStr || typeof tickersStr !== "string") {
      res.status(400).json({ error: "Tickers list is required." });
      return;
    }
    const tickers = tickersStr.split(",").map((t) => t.trim().toUpperCase()).filter(Boolean);
    if (tickers.length > 20) {
      res.status(400).json({ error: "Tickers list is limited to 20 assets for protection." });
      return;
    }
    const weightsStrClean = typeof weightsStr === "string" ? weightsStr : "";
    let weights = weightsStrClean ? weightsStrClean.split(",").map((w) => parseFloat(w)) : [];
    if (weights.length !== tickers.length || weights.some(isNaN)) {
      const eq = 100 / tickers.length;
      weights = tickers.map(() => eq);
    }
    const weightSum = weights.reduce((s, w) => s + w, 0);
    const normalizedWeights = weights.map((w) => w / (weightSum || 1));
    let useFallback = false;
    const tickerSeries = {};
    for (const ticker of tickers) {
      try {
        const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?range=${rangeStr}&interval=1d`;
        const response = await fetch(url, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
          }
        });
        if (!response.ok) {
          throw new Error(`Yahoo responded with status ${response.status}`);
        }
        const data = await response.json();
        const result = data?.chart?.result?.[0];
        if (!result) {
          throw new Error(`Null chart returned for ticker ${ticker}`);
        }
        const rawTimestamps = result.timestamp || [];
        const rawCloses = result.indicators?.quote?.[0]?.close || [];
        const list = [];
        for (let i = 0; i < rawTimestamps.length; i++) {
          const timestamp = rawTimestamps[i];
          const price = rawCloses[i];
          if (typeof price === "number" && price > 0 && timestamp) {
            const dateStr = new Date(timestamp * 1e3).toISOString().split("T")[0];
            list.push({ date: dateStr, price });
          }
        }
        if (list.length === 0) {
          throw new Error(`Empty pricing parsed for ${ticker}`);
        }
        tickerSeries[ticker] = list.sort((a, b) => a.date.localeCompare(b.date));
      } catch (err) {
        console.warn(`Yahoo historical API fail for ${ticker} in backtester, adopting random walked simulation: ${err.message}`);
        useFallback = true;
        break;
      }
    }
    if (useFallback || Object.keys(tickerSeries).length !== tickers.length) {
      tickerSeries[tickers[0]] = [];
      let daysToSimulate = 252;
      if (rangeStr === "3mo") daysToSimulate = 63;
      else if (rangeStr === "6mo") daysToSimulate = 126;
      else if (rangeStr === "2y") daysToSimulate = 504;
      const now = Date.now();
      const dayMs = 24 * 60 * 60 * 1e3;
      const dates = [];
      let currentMs = now - daysToSimulate * dayMs;
      for (let i = 0; i <= daysToSimulate; i++) {
        const d = new Date(currentMs + i * dayMs);
        const dayOfWeek = d.getDay();
        if (dayOfWeek !== 0 && dayOfWeek !== 6) {
          dates.push(d.toISOString().split("T")[0]);
        }
      }
      const getAssetAesthetics = (t) => {
        if (t.includes("BTC") || t.includes("CRYPTO")) return { mu: 0.22, sigma: 0.55 };
        if (t.includes("TLT") || t.includes("BOND") || t.includes("AGG")) return { mu: 0.05, sigma: 0.07 };
        if (t.includes("GLD") || t.includes("GOLD")) return { mu: 0.07, sigma: 0.12 };
        return { mu: 0.12, sigma: 0.22 };
      };
      for (const ticker of tickers) {
        const { mu, sigma } = getAssetAesthetics(ticker);
        const prices = [];
        let p = 100;
        const dt = 1 / 252;
        for (const date of dates) {
          let sum = 0;
          for (let s = 0; s < 12; s++) sum += Math.random();
          const z = sum - 6;
          p = p * Math.exp((mu - 0.5 * sigma * sigma) * dt + sigma * Math.sqrt(dt) * z);
          prices.push({ date, price: parseFloat(Math.max(1, p).toFixed(2)) });
        }
        tickerSeries[ticker] = prices;
      }
    }
    const allDatesSet = /* @__PURE__ */ new Set();
    tickers.forEach((ticker) => {
      const series = tickerSeries[ticker] || [];
      series.forEach((item) => allDatesSet.add(item.date));
    });
    const allDates = Array.from(allDatesSet).sort();
    if (allDates.length === 0) {
      res.status(500).json({ error: "No aligned historical dates could be resolved for chosen tickers." });
      return;
    }
    const tickerPrices = {};
    const firstPriceVal = {};
    const currentPrices = {};
    const currentCumValue = {};
    tickers.forEach((ticker) => {
      tickerPrices[ticker] = {};
      const series = tickerSeries[ticker] || [];
      series.forEach((item) => {
        tickerPrices[ticker][item.date] = item.price;
      });
      const firstPrice = series[0]?.price ?? 100;
      firstPriceVal[ticker] = firstPrice;
      currentPrices[ticker] = firstPrice;
      currentCumValue[ticker] = 100;
    });
    const backtestHistory = [];
    let portfolioValue = 100;
    let maxPortfolioValue = 100;
    let maxDrawdown = 0;
    backtestHistory.push({
      date: allDates[0],
      portfolioValue: 100,
      portfolioDrawdown: 0,
      assets: { ...currentCumValue }
    });
    for (let i = 1; i < allDates.length; i++) {
      const date = allDates[i];
      let portfolioReturnForToday = 0;
      const todayAssetCum = {};
      tickers.forEach((ticker, idx) => {
        const yesterdayPrice = currentPrices[ticker];
        const todayPriceRaw = tickerPrices[ticker][date];
        const todayPrice = todayPriceRaw !== void 0 ? todayPriceRaw : yesterdayPrice;
        const pctChange = yesterdayPrice > 0 ? (todayPrice - yesterdayPrice) / yesterdayPrice : 0;
        currentPrices[ticker] = todayPrice;
        currentCumValue[ticker] = currentCumValue[ticker] * (1 + pctChange);
        todayAssetCum[ticker] = parseFloat(currentCumValue[ticker].toFixed(2));
        portfolioReturnForToday += normalizedWeights[idx] * pctChange;
      });
      portfolioValue = portfolioValue * (1 + portfolioReturnForToday);
      if (portfolioValue > maxPortfolioValue) {
        maxPortfolioValue = portfolioValue;
      }
      const currentDrawdown = maxPortfolioValue > 0 ? (portfolioValue - maxPortfolioValue) / maxPortfolioValue : 0;
      if (currentDrawdown < maxDrawdown) {
        maxDrawdown = currentDrawdown;
      }
      backtestHistory.push({
        date,
        portfolioValue: parseFloat(portfolioValue.toFixed(2)),
        portfolioDrawdown: parseFloat((currentDrawdown * 100).toFixed(2)),
        assets: todayAssetCum
      });
    }
    const finalPortfolioPct = portfolioValue - 100;
    const firstD = new Date(allDates[0]);
    const lastD = new Date(allDates[allDates.length - 1]);
    const diffYears = Math.max(0.1, (lastD.getTime() - firstD.getTime()) / (365 * 24 * 60 * 60 * 1e3));
    let annualizedReturnPct = 0;
    if (portfolioValue > 0) {
      const annReturnDec = Math.pow(portfolioValue / 100, 1 / diffYears) - 1;
      annualizedReturnPct = annReturnDec * 100;
    }
    const portfolioReturnsList = [];
    for (let k = 1; k < backtestHistory.length; k++) {
      const prev = backtestHistory[k - 1].portfolioValue;
      const cur = backtestHistory[k].portfolioValue;
      portfolioReturnsList.push(prev > 0 ? (cur - prev) / prev : 0);
    }
    const avgReturn = portfolioReturnsList.reduce((sum, r) => sum + r, 0) / Math.max(1, portfolioReturnsList.length);
    const sqDiffs = portfolioReturnsList.reduce((sum, r) => sum + Math.pow(r - avgReturn, 2), 0);
    const dailySecVol = Math.sqrt(sqDiffs / Math.max(1, portfolioReturnsList.length - 1));
    const annualizedVolPct = dailySecVol * Math.sqrt(252) * 100;
    const rfRate = 5;
    const excessReturn = annualizedReturnPct - rfRate;
    const sharpeRatio = annualizedVolPct > 0 ? excessReturn / annualizedVolPct : 0;
    res.json({
      range: rangeStr,
      tickers,
      weights: normalizedWeights.map((w) => parseFloat((w * 100).toFixed(1))),
      datesRange: [allDates[0], allDates[allDates.length - 1]],
      isSimulatedRun: useFallback,
      metrics: {
        totalReturnPct: parseFloat(finalPortfolioPct.toFixed(2)),
        annualizedReturnPct: parseFloat(annualizedReturnPct.toFixed(2)),
        annualizedVolPct: parseFloat(annualizedVolPct.toFixed(2)),
        maxDrawdownPct: parseFloat(Math.abs(maxDrawdown * 100).toFixed(2)),
        sharpeRatio: parseFloat(sharpeRatio.toFixed(2))
      },
      history: backtestHistory
    });
  });
  app.get("/api/options-chain", async (req, res) => {
    const ticker = req.query.ticker;
    const requestedExpiration = req.query.expiration;
    if (!ticker || typeof ticker !== "string") {
      res.status(400).json({ error: "Ticker symbol is required." });
      return;
    }
    const cleanTicker = ticker.trim().toUpperCase();
    try {
      let url = `https://query1.finance.yahoo.com/v7/finance/options/${encodeURIComponent(cleanTicker)}`;
      if (requestedExpiration) {
        url += `?date=${encodeURIComponent(requestedExpiration.toString())}`;
      }
      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        }
      });
      if (!response.ok) {
        throw new Error(`Options API responded with status ${response.status}`);
      }
      const data = await response.json();
      const result = data?.optionChain?.result?.[0];
      if (!result) {
        throw new Error(`No option chains returned for ticker ${cleanTicker}`);
      }
      const expirationDates = result.expirationDates || [];
      const underlyingPrice = result.quote?.regularMarketPrice ?? 100;
      const currentOptionBundle = result.options?.[0] || {};
      const callsRaw = currentOptionBundle.calls || [];
      const putsRaw = currentOptionBundle.puts || [];
      if (callsRaw.length > 0 || putsRaw.length > 0) {
        const calls = callsRaw.map((opt) => ({
          strike: opt.strike,
          lastPrice: opt.lastPrice || 0,
          bid: opt.bid || 0,
          ask: opt.ask || 0,
          impliedVolatility: opt.impliedVolatility || 0,
          volume: opt.volume || 0,
          openInterest: opt.openInterest || 0
        }));
        const puts = putsRaw.map((opt) => ({
          strike: opt.strike,
          lastPrice: opt.lastPrice || 0,
          bid: opt.bid || 0,
          ask: opt.ask || 0,
          impliedVolatility: opt.impliedVolatility || 0,
          volume: opt.volume || 0,
          openInterest: opt.openInterest || 0
        }));
        res.json({
          ticker: cleanTicker,
          underlyingPrice,
          expirationDates,
          selectedExpiration: currentOptionBundle.expirationDate || (expirationDates[0] || null),
          calls,
          puts,
          isFallback: false
        });
        return;
      }
      throw new Error(`Empty options list for ${cleanTicker}`);
    } catch (e) {
      console.warn(`Yahoo Options API fail or offline for ${cleanTicker}, loading realistic fallback:`, e.message);
      let underlyingPrice = 100;
      let baseVol = 0.25;
      try {
        const tickerUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(cleanTicker)}?range=5d&interval=1d`;
        const tickerResponse = await fetch(tickerUrl, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"
          }
        });
        if (tickerResponse.ok) {
          const tickData = await tickerResponse.json();
          const tickMeta = tickData?.chart?.result?.[0]?.meta;
          if (tickMeta) {
            underlyingPrice = tickMeta.regularMarketPrice ?? tickMeta.chartPreviousClose ?? 100;
          }
        }
      } catch (tickerErr) {
      }
      const nowSec = Math.floor(Date.now() / 1e3);
      const artificialExpirations = [
        nowSec + 30 * 86400,
        nowSec + 60 * 86400,
        nowSec + 90 * 86400,
        nowSec + 180 * 86400,
        nowSec + 360 * 86400
      ];
      const activeExpiration = requestedExpiration ? parseInt(requestedExpiration.toString()) : artificialExpirations[0];
      const daysToMaturity = Math.max(1, (activeExpiration - nowSec) / 86400);
      const T = daysToMaturity / 365;
      const strikeInterval = underlyingPrice > 250 ? 10 : underlyingPrice > 80 ? 5 : 2.5;
      const centeredStrike = Math.round(underlyingPrice / strikeInterval) * strikeInterval;
      const strikesList = [];
      for (let offset = -8; offset <= 8; offset++) {
        const strikeVal = centeredStrike + offset * strikeInterval;
        if (strikeVal > 0) {
          strikesList.push(strikeVal);
        }
      }
      const normalCDF = (x) => {
        const t = 1 / (1 + 0.2316419 * Math.abs(x));
        const d = 0.39894228 * Math.exp(-x * x / 2);
        const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
        return x > 0 ? 1 - p : p;
      };
      const computeBS = (S, K, t, r2, vol, type) => {
        const d1 = (Math.log(S / K) + (r2 + 0.5 * vol * vol) * t) / (vol * Math.sqrt(t));
        const d2 = d1 - vol * Math.sqrt(t);
        if (type === "call") {
          const price = S * normalCDF(d1) - K * Math.exp(-r2 * t) * normalCDF(d2);
          return Math.max(0.01, price);
        } else {
          const price = K * Math.exp(-r2 * t) * normalCDF(-d2) - S * normalCDF(-d1);
          return Math.max(0.01, price);
        }
      };
      const r = 0.045;
      const calls = strikesList.map((strike) => {
        const logMoneyness = Math.log(strike / underlyingPrice);
        const skew = -0.16 * (logMoneyness / (baseVol * Math.sqrt(T) + 0.05));
        const smile = 0.35 * Math.pow(logMoneyness / (baseVol * Math.sqrt(T) + 0.05), 2);
        const termDecay = -0.015 * T;
        const smileIV = Math.max(0.08, Math.min(1.5, baseVol + (skew + smile) * Math.exp(-0.25 * T) + termDecay));
        const exactPrice = computeBS(underlyingPrice, strike, T, r, smileIV, "call");
        const spread = Math.max(0.05, exactPrice * 0.04);
        return {
          strike,
          lastPrice: parseFloat(exactPrice.toFixed(2)),
          bid: parseFloat(Math.max(0.01, exactPrice - spread / 2).toFixed(2)),
          ask: parseFloat((exactPrice + spread / 2).toFixed(2)),
          impliedVolatility: parseFloat(smileIV.toFixed(4)),
          volume: Math.floor(Math.random() * 80) + 5,
          openInterest: Math.floor(Math.random() * 500) + 12
        };
      });
      const puts = strikesList.map((strike) => {
        const logMoneyness = Math.log(strike / underlyingPrice);
        const skew = -0.16 * (logMoneyness / (baseVol * Math.sqrt(T) + 0.05));
        const smile = 0.35 * Math.pow(logMoneyness / (baseVol * Math.sqrt(T) + 0.05), 2);
        const termDecay = -0.015 * T;
        const smileIV = Math.max(0.08, Math.min(1.5, baseVol + (skew + smile) * Math.exp(-0.25 * T) + termDecay));
        const exactPrice = computeBS(underlyingPrice, strike, T, r, smileIV, "put");
        const spread = Math.max(0.05, exactPrice * 0.04);
        return {
          strike,
          lastPrice: parseFloat(exactPrice.toFixed(2)),
          bid: parseFloat(Math.max(0.01, exactPrice - spread / 2).toFixed(2)),
          ask: parseFloat((exactPrice + spread / 2).toFixed(2)),
          impliedVolatility: parseFloat(smileIV.toFixed(4)),
          volume: Math.floor(Math.random() * 80) + 5,
          openInterest: Math.floor(Math.random() * 500) + 12
        };
      });
      res.json({
        ticker: cleanTicker,
        underlyingPrice: parseFloat(underlyingPrice.toFixed(2)),
        expirationDates: artificialExpirations,
        selectedExpiration: activeExpiration,
        calls,
        puts,
        isFallback: true
      });
    }
  });
  app.post("/api/quant-tutor", async (req, res) => {
    try {
      const { prompt, history } = req.body;
      if (!prompt) {
        res.status(400).json({ error: "Missing prompt parameter." });
        return;
      }
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.json({
          text: `\u{1F680} **ODINVEST AI Desktop \u2014 Upcoming AI Advisory Feature**

The real-time AI Quantitative Advisory engine is currently running in **Offline Sandbox Preview Mode**. 

To activate live conversational quantitative modeling, option strategy synthesis, and Python finite-difference code generation:
1. Provide a valid **\`GEMINI_API_KEY\`** in your application environment variables or secrets dashboard.
2. Restart the deployment.

Meanwhile, the full analytical suites\u2014including our Mean-Variance MPT Optimizer, 3D Volatility Surfaces, Monte Carlo simulations, and Portfolio backtesters\u2014are fully calculated client-side and completely operational! Feel free to run model inputs across any of those systems.`
        });
        return;
      }
      const ai = getGeminiClient();
      const chat = ai.chats.create({
        model: "gemini-3.5-flash",
        config: {
          systemInstruction: "You are ODINVEST Advisor, an elite quantitative analyst representing a world-class quantitative investment firm. You possess expertise in stochastic calculus, quantitative research, derivative pricing, mechanical trading systems, portfolio optimization (Modern Portfolio Theory, Black-Litterman), and machine learning in finance. You write highly accurate Python and C++ implementations of pricing equations (e.g. Finite Difference, Crank-Nicolson, Monte Carlo, Black-Scholes), explain mathematical ideas cleanly with LaTeX or Markdown notation, and guide users step-by-step through their quantitative analysis and professional setups.",
          temperature: 0.7
        },
        // Populate chat history
        history: history ? history.map((h) => ({
          role: h.role,
          // "user" or "model"
          parts: [{ text: h.text }]
        })) : []
      });
      const response = await chat.sendMessage({ message: prompt });
      const responseText = response.text || "No response received. Please try again.";
      res.json({ text: responseText });
    } catch (error) {
      console.error("Engine API Error:", error);
      res.status(500).json({
        error: error.message || "An unexpected error occurred while communicating with the analytical core."
      });
    }
  });
  let cachedDigest = null;
  let lastDigestFetchTime = 0;
  const CACHE_TTL_MS = 30 * 60 * 1e3;
  app.get("/api/quant-digest", async (req, res) => {
    const forceRefresh = req.query.force === "true";
    const now = Date.now();
    const canUseCache = cachedDigest && now - lastDigestFetchTime < CACHE_TTL_MS;
    if (canUseCache && (!forceRefresh || now - lastDigestFetchTime < 30 * 1e3)) {
      res.json(cachedDigest);
      return;
    }
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error("No API key configured. Utilizing default academic dispatch.");
      }
      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: "Perform a search for the top 3 most recent quantitative finance, algorithmic trading, financial engineering, or mathematical finance news headlines, research releases, or industry developments from the last 7 days. Return the result in a raw JSON array of objects. Each object must strictly include the following fields: 'title' (string), 'source' (string, e.g. Bloomberg, Risk.net, arXiv, Financial Times), 'summary' (string, a highly informative 1-2 sentence overview detailing the quantitative or mathematical finance angle), 'url' (string, a valid public source or related reference URL), and 'date' (string, the current or relative publication date). Return ONLY a single raw JSON array list. Do not surround it with markdown code fences.",
        config: {
          tools: [{ googleSearch: {} }]
        }
      });
      const text = response.text || "";
      let cleanText = text.trim();
      if (cleanText.startsWith("```")) {
        cleanText = cleanText.replace(/^```json\s*/i, "").replace(/```$/, "").trim();
      }
      let news = JSON.parse(cleanText);
      if (!Array.isArray(news)) {
        news = [];
      }
      const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const referenceLinks = groundingChunks.map((chunk) => ({
        title: chunk.web?.title || chunk.title || "",
        uri: chunk.web?.uri || chunk.uri || ""
      })).filter((item) => item.uri);
      const result = {
        news: news.slice(0, 3),
        references: referenceLinks.slice(0, 4),
        isFallback: false
      };
      cachedDigest = result;
      lastDigestFetchTime = now;
      res.json(result);
    } catch (error) {
      console.warn("Utilizing fallback daily digest due to API restriction, missing key, or parse error:", error.message);
      const fallbackResult = {
        news: [
          {
            title: "Dynamic Mean-Reversion Calibration under Fractional Volatility Regimes",
            source: "arXiv Quantitative Finance",
            summary: "Analyzing empirical estimation rates of rough stochastics in short maturity implied volatility curvatures and volatility smile dynamics.",
            url: "https://arxiv.org/archive/q-fin",
            date: "Today"
          },
          {
            title: "Black-Litterman Adaptations in High-Volatility Crypto Assets",
            source: "Financial Engineering Review",
            summary: "How modern high-frequency portfolios incorporate subjective investor views alongside statistical estimators to anchor regime shifts.",
            url: "https://arxiv.org/archive/q-fin",
            date: "Yesterday"
          },
          {
            title: "Deep Reinforcement Learning in Market Making & Order Flow Asymmetry",
            source: "Microstructure Research",
            summary: "Mitigating inventory risk through state-action agent optimization models in fast-paced electronic limit order books.",
            url: "https://arxiv.org/archive/q-fin",
            date: "2 days ago"
          }
        ],
        references: [
          { title: "arXiv Quantitative Finance Preprints", uri: "https://arxiv.org/list/q-fin/recent" },
          { title: "Risk.net Derivatives & Quantitative Finance", uri: "https://www.risk.net" }
        ],
        isFallback: true
      };
      cachedDigest = fallbackResult;
      lastDigestFetchTime = now + 30 * 60 * 1e3;
      res.json(fallbackResult);
    }
  });
  let isProduction = process.env.NODE_ENV === "production" || process.env.RENDER === "true";
  if (process.env.NODE_ENV === void 0 || process.env.NODE_ENV !== "production") {
    if (import_fs.default.existsSync(import_path.default.join(process.cwd(), "dist", "index.html")) || import_fs.default.existsSync(import_path.default.join(__dirname, "index.html"))) {
      isProduction = true;
    }
  }
  if (!isProduction) {
    const vite = await (0, import_vite.createServer)({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = import_fs.default.existsSync(import_path.default.join(__dirname, "index.html")) ? __dirname : import_path.default.join(process.cwd(), "dist");
    app.use(import_express.default.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(import_path.default.join(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}
startServer();
//# sourceMappingURL=server.cjs.map
