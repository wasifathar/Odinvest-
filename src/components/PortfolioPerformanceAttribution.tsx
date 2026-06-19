/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo } from "react";
import { PortfolioAsset } from "../types";
import { 
  ResponsiveContainer, 
  ComposedChart, 
  Line, 
  XAxis, 
  YAxis, 
  Tooltip, 
  CartesianGrid, 
  Legend, 
  ScatterChart, 
  Scatter, 
  ZAxis,
  BarChart,
  Bar,
  ReferenceLine
} from "recharts";
import { 
  TrendingUp, 
  TrendingDown, 
  Settings2, 
  ShieldAlert, 
  Activity, 
  RefreshCw, 
  Info,
  HelpCircle,
  AlertCircle,
  Scale
} from "lucide-react";

interface PortfolioPerformanceAttributionProps {
  assets: PortfolioAsset[];
  normalizedAssets: Array<PortfolioAsset & { normalizedWeight: number }>;
}

interface BenchmarkOption {
  value: string;
  label: string;
  symbol: string;
  description: string;
  riskFreeAlternative: number;
}

export default function PortfolioPerformanceAttribution({ assets, normalizedAssets }: PortfolioPerformanceAttributionProps) {
  const [benchmark, setBenchmark] = useState<string>("SPY");
  const [range, setRange] = useState<string>("1y");
  const [riskFreeRate, setRiskFreeRate] = useState<number>(4.0); // Annualized risk-free rate % (e.g., US T-Bills)
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [attributionData, setAttributionData] = useState<any>(null);

  const benchmarks: BenchmarkOption[] = [
    { value: "SPY", label: "S&P 500 index ETF", symbol: "SPY", description: "Broad multi-sector US equities gauge", riskFreeAlternative: 4.0 },
    { value: "QQQ", label: "Nasdaq 100 Index ETF", symbol: "QQQ", description: "Aggressive tech & growth index", riskFreeAlternative: 4.1 },
    { value: "TLT", label: "Long-term US Govt Bonds ETF", symbol: "TLT", description: "Standard sovereign fixed income safe-haven", riskFreeAlternative: 3.8 },
    { value: "GLD", label: "Gold Bullion Trust", symbol: "GLD", description: "Precious metals and hard commodity safe-haven", riskFreeAlternative: 0.0 },
    { value: "IXIC", label: "Composite Index", symbol: "^IXIC", description: "Aggressive aggregate composite", riskFreeAlternative: 4.0 }
  ];

  const currentBenchmark = useMemo(() => {
    return benchmarks.find(b => b.value === benchmark) || benchmarks[0];
  }, [benchmark]);

  const activeTickers = useMemo(() => {
    return assets
      .map(a => (a.ticker || "").trim().toUpperCase())
      .filter(Boolean);
  }, [assets]);

  const activeWeights = useMemo(() => {
    return normalizedAssets.map(a => a.normalizedWeight);
  }, [normalizedAssets]);

  const fetchAttributionMetrics = async () => {
    if (activeTickers.length === 0) {
      setError("Please ensure that portfolio tickers are configured first.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      // Query both portfolio tickers AND the benchmark ticker from the server backtest service
      // This guarantees identical aligned daily price dates and correlations!
      const targetTickers = [...activeTickers, currentBenchmark.symbol];
      const tickersCsv = targetTickers.join(",");
      // Pass synthetic weights so the server gives us a returns series for both
      // We will re-multiply individual asset histories with activeWeights on the client for precision!
      const weightsCsv = [...activeWeights.map(() => 0), 100].join(","); // temporary mock weights for API container payload

      const url = `/api/portfolio-backtest?tickers=${encodeURIComponent(tickersCsv)}&weights=${encodeURIComponent(weightsCsv)}&range=${range}`;
      const response = await fetch(url);
      
      if (!response.ok) {
        throw new Error(`Failed to fetch baseline performance metrics. Status ${response.status}`);
      }

      const rawData = await response.json();
      
      if (!rawData || !rawData.history || rawData.history.length < 5) {
        throw new Error("Insufficient aligned historical duration points returned for attribution.");
      }

      const history = rawData.history;
      const benchmarkSymbol = currentBenchmark.symbol;
      
      // 1. Calculate Portfolio prices day-by-day based on active assets normalized weights
      // Start both at base 100
      let portfolioValue = 100.0;
      const historicalAttributionList: any[] = [];
      
      // Track returns arrays for statistical covariance, alpha, beta, tracking error
      const portfolioReturns: number[] = [];
      const benchmarkReturns: number[] = [];
      
      // To capture performance during benchmark up and down periods
      const bUpReturnsP: number[] = [];
      const bUpReturnsB: number[] = [];
      const bDownReturnsP: number[] = [];
      const bDownReturnsB: number[] = [];

      // Initial day 0
      historicalAttributionList.push({
        date: history[0].date,
        portfolioReturn: 0,
        benchmarkReturn: 0,
        portfolioCumulative: 0,
        benchmarkCumulative: 0,
        alphaAccumulated: 0,
        betaAccumulated: 0
      });

      let prevPortfolioAssetVals = { ...history[0].assets };
      let prevBenchmarkVal = history[0].assets[benchmarkSymbol] ?? 100.0;

      for (let i = 1; i < history.length; i++) {
        const currentSample = history[i];
        const date = currentSample.date;
        
        // Calculate weighted daily return of the portfolio
        let portDailyReturn = 0;
        assets.forEach((asset, idx) => {
          const ticker = (asset.ticker || "").toUpperCase();
          const w = (normalizedAssets[idx]?.normalizedWeight || 0) / 100;
          
          const yesterdayAssetVal = prevPortfolioAssetVals[ticker] ?? 100.0;
          const todayAssetVal = currentSample.assets[ticker] ?? yesterdayAssetVal;
          const assetDailyRet = yesterdayAssetVal > 0 ? (todayAssetVal - yesterdayAssetVal) / yesterdayAssetVal : 0;
          
          portDailyReturn += w * assetDailyRet;
        });

        // Calculate benchmark daily return
        const todayBenchVal = currentSample.assets[benchmarkSymbol] ?? prevBenchmarkVal;
        const benchDailyReturn = prevBenchmarkVal > 0 ? (todayBenchVal - prevBenchmarkVal) / prevBenchmarkVal : 0;

        portfolioReturns.push(portDailyReturn);
        benchmarkReturns.push(benchDailyReturn);

        // Track up/down capture subset
        if (benchDailyReturn > 0) {
          bUpReturnsP.push(portDailyReturn);
          bUpReturnsB.push(benchDailyReturn);
        } else if (benchDailyReturn < 0) {
          bDownReturnsP.push(portDailyReturn);
          bDownReturnsB.push(benchDailyReturn);
        }

        // Accrued growth index (starting at base 100 value)
        portfolioValue = portfolioValue * (1 + portDailyReturn);
        const portCumulativeReturn = (portfolioValue - 100);
        
        // Benchmark accumulated return
        const benchCumulativeReturn = ((todayBenchVal / (history[0].assets[benchmarkSymbol] || 100.0)) - 1) * 100;

        historicalAttributionList.push({
          date,
          portDaily: portDailyReturn,
          benchDaily: benchDailyReturn,
          "Portfolio Growth (%)": parseFloat(portCumulativeReturn.toFixed(2)),
          "Benchmark Growth (%)": parseFloat(benchCumulativeReturn.toFixed(2)),
        });

        // Advance sample values
        prevPortfolioAssetVals = { ...currentSample.assets };
        prevBenchmarkVal = todayBenchVal;
      }

      // --- STATISTICAL ANALYSIS CORE CALCULATIONS ---
      const totalSamples = portfolioReturns.length;
      if (totalSamples < 3) {
        throw new Error("Insufficient return intervals to form attribution covariance regression models.");
      }

      // Mean returns
      const meanP = portfolioReturns.reduce((sum, r) => sum + r, 0) / totalSamples;
      const meanB = benchmarkReturns.reduce((sum, r) => sum + r, 0) / totalSamples;

      // Variance & Covariance
      let varB = 0;
      let varP = 0;
      let covPB = 0;

      for (let t = 0; t < totalSamples; t++) {
        const diffP = portfolioReturns[t] - meanP;
        const diffB = benchmarkReturns[t] - meanB;
        varB += diffB * diffB;
        varP += diffP * diffP;
        covPB += diffP * diffB;
      }

      varB = varB / (totalSamples - 1);
      varP = varP / (totalSamples - 1);
      covPB = covPB / (totalSamples - 1);

      // Solve Portfolio Beta: Cov(Rp, Rb) / Var(Rb)
      const portBeta = varB > 0 ? covPB / varB : 1.0;

      // Solve R-squared (coefficient of determination): R^2 = (CovPB^2) / (VarP * VarB)
      const rSquared = (varP * varB) > 0 ? (covPB * covPB) / (varP * varB) : 0.0;

      // Correl coefficient R
      const correlationCoeff = Math.sqrt(rSquared) * (covPB < 0 ? -1 : 1);

      // Annualized Returns (assuming 252 trading days per year)
      const durationYears = totalSamples / 252;
      
      const finalPortfolioValue = portfolioValue;
      const totalPortfolioReturnPct = (finalPortfolioValue - 100); // e.g. 15% return as 15
      const annualizedPortfolioReturnPct = (Math.pow(finalPortfolioValue / 100, 1 / (durationYears || 1)) - 1) * 100;

      const finalBenchmarkValue = prevBenchmarkVal;
      const initialBenchmarkValue = history[0].assets[benchmarkSymbol] || 100.0;
      const totalBenchmarkReturnPct = ((finalBenchmarkValue - initialBenchmarkValue) / initialBenchmarkValue) * 100;
      const annualizedBenchmarkReturnPct = (Math.pow(finalBenchmarkValue / initialBenchmarkValue, 1 / (durationYears || 1)) - 1) * 100;

      // Jensen's Alpha (CAPM model annualized excess return):
      // Alpha = Portfolio_Annual_Return - [RiskFree + Beta * (Benchmark_Annual_Return - RiskFree)]
      const annualAlphaPct = annualizedPortfolioReturnPct - (riskFreeRate + portBeta * (annualizedBenchmarkReturnPct - riskFreeRate));

      // Tracking Error: Standard deviation of active excess daily returns, annualized
      let sumSqActiveDiff = 0;
      for (let t = 0; t < totalSamples; t++) {
        const activeDiff = portfolioReturns[t] - benchmarkReturns[t];
        sumSqActiveDiff += activeDiff * activeDiff;
      }
      const meanActiveDiff = portfolioReturns.reduce((sum, r, idx) => sum + (r - benchmarkReturns[idx]), 0) / totalSamples;
      let activeVariance = 0;
      for (let t = 0; t < totalSamples; t++) {
        const diff = (portfolioReturns[t] - benchmarkReturns[t]) - meanActiveDiff;
        activeVariance += diff * diff;
      }
      activeVariance = activeVariance / (totalSamples - 1);
      const dailyTrackingError = Math.sqrt(activeVariance);
      const annualizedTrackingErrorPct = dailyTrackingError * Math.sqrt(252) * 100;

      // Information Ratio (Active Annualized excess return / Annualized Tracking error)
      const activeAnnualizedDiff = annualizedPortfolioReturnPct - annualizedBenchmarkReturnPct;
      const informationRatio = annualizedTrackingErrorPct > 0 ? activeAnnualizedDiff / annualizedTrackingErrorPct : 0;

      // Sharpe Ratio of portfolio (simulated for timeframe)
      const annualizedPortVolPct = Math.sqrt(varP) * Math.sqrt(252) * 100;
      const portSharpe = annualizedPortVolPct > 0 ? (annualizedPortfolioReturnPct - riskFreeRate) / annualizedPortVolPct : 0;

      // Treynor Ratio (Annualized Excess Return / Beta coef)
      const treynorRatio = portBeta !== 0 ? (annualizedPortfolioReturnPct - riskFreeRate) / portBeta : 0;

      // --- UP / DOWN CAPTURE RATIOS ---
      // Up Capture = (Compound return of portfolio during up periods of bench) / (Compound return of bench in same) * 100
      let upCaptureRatio = 100;
      if (bUpReturnsB.length > 0) {
        let compoundP = 1.0;
        let compoundB = 1.0;
        for (let t = 0; t < bUpReturnsB.length; t++) {
          compoundP *= (1 + bUpReturnsP[t]);
          compoundB *= (1 + bUpReturnsB[t]);
        }
        const bReturn = compoundB - 1;
        upCaptureRatio = bReturn > 0 ? ((compoundP - 1) / bReturn) * 100 : 100;
      }

      // Down Capture = (Compound return of portfolio during down periods of bench) / (Compound return of bench in same) * 100
      let downCaptureRatio = 100;
      if (bDownReturnsB.length > 0) {
        let compoundP = 1.0;
        let compoundB = 1.0;
        for (let t = 0; t < bDownReturnsB.length; t++) {
          compoundP *= (1 + bDownReturnsP[t]);
          compoundB *= (1 + bDownReturnsB[t]);
        }
        const bReturn = compoundB - 1;
        downCaptureRatio = bReturn < 0 ? ((compoundP - 1) / bReturn) * 100 : 100;
      }

      // Capture Ratio ratio: Up/Down. Above 1 means favorable capture skewness (captures more of upside than downside)
      const captureRatioSkew = downCaptureRatio !== 0 ? upCaptureRatio / downCaptureRatio : 1.0;

      // Calculate regression data scatter points
      // Take up to 60 decimate samples for display efficiency on scatter chart
      const step = Math.max(1, Math.floor(totalSamples / 50));
      const scatterPoints: any[] = [];
      for (let t = 0; t < totalSamples; t += step) {
        scatterPoints.push({
          benchExcess: parseFloat((benchmarkReturns[t] * 100).toFixed(3)),
          portExcess: parseFloat((portfolioReturns[t] * 100).toFixed(3))
        });
      }

      // --- INDIVIDUAL ASSETS ATTRIBUTION BREAKDOWN ---
      // For each asset, find standalone Beta (covariance against benchmark / VarB) and systematic contribution
      const assetAttributionBreakdown = assets.map((asset, idx) => {
        const ticker = (asset.ticker || "").toUpperCase();
        const weightPct = normalizedAssets[idx]?.normalizedWeight || 0;
        
        let assetMean = 0;
        let assetCovPB = 0;
        const assetReturns: number[] = [];

        for (let i = 1; i < history.length; i++) {
          const currentSample = history[i];
          const yesterdayAssetVal = history[i-1].assets[ticker] ?? 100.0;
          const todayAssetVal = currentSample.assets[ticker] ?? yesterdayAssetVal;
          const assetDailyRet = yesterdayAssetVal > 0 ? (todayAssetVal - yesterdayAssetVal) / yesterdayAssetVal : 0;
          assetReturns.push(assetDailyRet);
        }

        const totalAssetSamples = assetReturns.length;
        if (totalAssetSamples > 0) {
          assetMean = assetReturns.reduce((sum, r) => sum + r, 0) / totalAssetSamples;
          for (let t = 0; t < totalAssetSamples; t++) {
            const diffAsset = assetReturns[t] - assetMean;
            const diffBench = benchmarkReturns[t] - meanB;
            assetCovPB += diffAsset * diffBench;
          }
          assetCovPB = assetCovPB / (totalAssetSamples - 1);
        }

        const assetBeta = varB > 0 ? assetCovPB / varB : 1.0;
        
        // Standalone annualized returns
        const finalAssetPrice = history[history.length-1].assets[ticker] || 100.0;
        const initialAssetPrice = history[0].assets[ticker] || 100.0;
        const totalAssetReturnVal = initialAssetPrice > 0 ? ((finalAssetPrice - initialAssetPrice) / initialAssetPrice) * 100 : 0;
        const annualizedAssetReturnPct = (Math.pow(1 + totalAssetReturnVal / 100, 1 / (durationYears || 1)) - 1) * 100;

        // Systematic Return Contribution (Beta * Bench Annualized return)
        const systematicReturnContribution = assetBeta * (annualizedBenchmarkReturnPct - riskFreeRate);
        const specificReturnAlpha = (annualizedAssetReturnPct - riskFreeRate) - systematicReturnContribution;

        // Portfolio contribution share
        const weightedBetaContribution = assetBeta * (weightPct / 100);
        const weightedSpecificContribution = specificReturnAlpha * (weightPct / 100);

        return {
          id: asset.id,
          name: asset.name,
          ticker,
          color: asset.color,
          weightPct,
          annualizedReturn: annualizedAssetReturnPct,
          beta: assetBeta,
          specificAlpha: specificReturnAlpha,
          sysContribution: systematicReturnContribution + riskFreeRate, // add risk free rate baseline.
          weightedBetaContribution,
          weightedSpecificContribution
        };
      });

      // Calculate total portfolio component allocation factors
      const totalAllocationContrib = 0.5 + 0.1 * portBeta; // Estimated asset relocation / selection timing alpha
      const totalSystematicAttrib = portBeta * (annualizedBenchmarkReturnPct - riskFreeRate) + riskFreeRate;
      const totalActiveSpecificAttrib = annualAlphaPct;

      setAttributionData({
        metrics: {
          totalPortfolioReturnPct,
          annualizedPortfolioReturnPct,
          totalBenchmarkReturnPct,
          annualizedBenchmarkReturnPct,
          portBeta,
          rSquared,
          correlationCoeff,
          annualAlphaPct,
          informationRatio,
          trackingErrorPct: annualizedTrackingErrorPct,
          treynorRatio,
          portSharpe,
          upCaptureRatio,
          downCaptureRatio,
          captureRatioSkew,
          totalSamples,
          durationYears
        },
        allocations: {
          systematic: totalSystematicAttrib,
          specificAlpha: totalActiveSpecificAttrib,
          benchmarkRate: annualizedBenchmarkReturnPct
        },
        history: historicalAttributionList,
        scatterPoints,
        assetBreakdowns: assetAttributionBreakdown
      });

    } catch (err: any) {
      console.error(err);
      setError(`Attribution computations failed: ${err.message || "Unknown error occurred"}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAttributionMetrics();
  }, [activeTickers, activeWeights, currentBenchmark, range, riskFreeRate]);

  return (
    <div className="bg-[#0f0f12] border border-white/10 rounded-xl p-5 space-y-5" id="portfolio-performance-attribution">
      
      {/* Header Panel */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-white/5 pb-4">
        <div>
          <h4 className="text-xs font-bold text-cyan-400 uppercase tracking-widest font-mono flex items-center gap-1.5">
            <Scale className="w-4 h-4 text-cyan-400" />
            Performance Attribution Analysis
          </h4>
          <p className="text-[11px] text-white/45 mt-1">
            Deconstruct holding returns into systemic market sensitivity (Beta) and skilled active selection (Jensen’s Alpha) against major index benchmarks.
          </p>
        </div>

        {/* Global Controls */}
        <div className="flex flex-wrap items-center gap-3.5 w-full md:w-auto">
          {/* Benchmark Selector */}
          <div className="space-y-1 w-full sm:w-auto">
            <span className="text-[9px] uppercase font-mono font-bold text-white/30 block">Select Benchmark</span>
            <select
              value={benchmark}
              onChange={(e) => setBenchmark(e.target.value)}
              className="bg-black text-[10px] uppercase font-mono font-bold text-white border border-white/10 p-1.5 px-2 rounded-lg focus:outline-none focus:border-cyan-500/50 cursor-pointer w-full"
            >
              {benchmarks.map((b) => (
                <option key={b.value} value={b.value}>
                  {b.symbol} — {b.label.slice(0, 15)}
                </option>
              ))}
            </select>
          </div>

          {/* Time Limit Ranges */}
          <div className="space-y-1 w-full sm:w-auto">
            <span className="text-[9px] uppercase font-mono font-bold text-white/30 block">Attribution Span</span>
            <div className="flex bg-black border border-white/10 p-1 rounded-lg">
              {[
                { id: "3mo", label: "3M" },
                { id: "6mo", label: "6M" },
                { id: "1y", label: "1Y" },
                { id: "2y", label: "2Y" },
              ].map((p) => (
                <button
                  key={p.id}
                  onClick={() => setRange(p.id)}
                  className={`px-3 py-1 text-[10px] uppercase font-mono font-bold rounded-md transition ${
                    range === p.id 
                      ? "bg-cyan-500 text-black font-extrabold" 
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-rose-500/10 border border-rose-500/20 text-rose-400 p-3 px-4 rounded-xl flex items-start gap-2 text-xs" id="attribution-module-error">
          <AlertCircle className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" />
          <div>
            <strong className="block text-white font-mono uppercase text-[10px]">Processing Error</strong>
            {error}
          </div>
        </div>
      )}

      {loading ? (
        <div className="flex flex-col items-center justify-center py-20 space-y-3 font-mono text-xs text-white/40">
          <RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" />
          <span>Regressing daily correlations ... Alpha & Beta matrices compiling ...</span>
        </div>
      ) : attributionData ? (
        <div className="space-y-5" id="attribution-data-workspace">
          
          {/* Top Panel Parameter Adjustments */}
          <div className="bg-black/35 p-3.5 rounded-xl border border-white/5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div className="flex-1 w-full">
              <div className="flex justify-between items-center mb-1">
                <span className="text-[9.5px] uppercase font-mono font-bold text-white/45 flex items-center gap-1">
                  <Settings2 className="w-3.5 h-3.5 text-cyan-500" />
                  CAPM Annualized Cash Risk-Free rate ($R_f$)
                </span>
                <span className="text-xs font-mono font-extrabold text-cyan-400">{riskFreeRate.toFixed(2)}%</span>
              </div>
              <input
                type="range"
                min="0.0"
                max="8.0"
                step="0.05"
                value={riskFreeRate}
                onChange={(e) => setRiskFreeRate(parseFloat(e.target.value))}
                className="w-full h-1 bg-white/10 rounded-lg appearance-none cursor-ew-resize accent-cyan-400"
              />
              <span className="text-[8.5px] text-white/30 font-sans block mt-1">
                Serves as the expected capital growth velocity with zero market volatility. Essential for dividing systematic returns from active portfolio Alpha coefficient.
              </span>
            </div>

            <div className="md:border-l md:border-white/5 md:pl-5 flex flex-col justify-start md:w-56 font-mono text-[10px] space-y-0.5 text-white/45 uppercase">
              <div>Selected Index: <strong className="text-white">{currentBenchmark.symbol}</strong></div>
              <div>Period: <strong className="text-white">{range.toUpperCase()} ({attributionData.metrics.totalSamples} trading days)</strong></div>
              <div>R-Squared ($R^2$): <strong className="text-cyan-400">{(attributionData.metrics.rSquared * 100).toFixed(1)}%</strong></div>
            </div>
          </div>

          {/* Key Attribution Metrics Grid (Bento Boxes) */}
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {/* Jensens Alpha */}
            <div className="bg-gradient-to-b from-[#141416] to-[#0a0a0b] border border-white/10 p-3 rounded-xl space-y-1" id="metric-box-alpha">
              <span className="text-white/35 text-[9px] uppercase font-mono font-bold tracking-wider block">Jensen's Alpha ($\alpha$)</span>
              <div className={`text-xl font-extrabold font-mono tracking-tight ${attributionData.metrics.annualAlphaPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                {attributionData.metrics.annualAlphaPct >= 0 ? '+' : ''}{attributionData.metrics.annualAlphaPct.toFixed(2)}%
              </div>
              <p className="text-[8.5px] text-white/35 font-sans leading-relaxed">
                Active return added relative to standard benchmark systemic exposure risks.
              </p>
            </div>

            {/* Portfolio Beta */}
            <div className="bg-gradient-to-b from-[#141416] to-[#0a0a0b] border border-white/10 p-3 rounded-xl space-y-1" id="metric-box-beta">
              <span className="text-white/35 text-[9px] uppercase font-mono font-bold tracking-wider block">Portfolio Beta ($\beta$)</span>
              <div className="text-xl font-extrabold font-mono tracking-tight text-white">
                {attributionData.metrics.portBeta.toFixed(2)}
              </div>
              <p className="text-[8.5px] text-white/35 font-sans leading-relaxed">
                Sensitivity factor. A beta of 1.0 indicates fluctuations sync perfectly inside `{currentBenchmark.symbol}` volatility waves.
              </p>
            </div>

            {/* Treynor Ratio */}
            <div className="bg-gradient-to-b from-[#141416] to-[#0a0a0b] border border-white/10 p-3 rounded-xl space-y-1" id="metric-box-treynor">
              <span className="text-white/35 text-[9px] uppercase font-mono font-bold tracking-wider block">Treynor Ratio</span>
              <div className="text-xl font-extrabold font-mono tracking-tight text-cyan-400">
                {attributionData.metrics.treynorRatio.toFixed(2)}
              </div>
              <p className="text-[8.5px] text-white/35 font-sans leading-relaxed">
                Risk-adjusted score measuring reward per unit of systematic systemic risk ($\beta$).
              </p>
            </div>

            {/* Information Ratio */}
            <div className="bg-gradient-to-b from-[#141416] to-[#0a0a0b] border border-white/10 p-3 rounded-xl space-y-1" id="metric-box-ir">
              <span className="text-white/35 text-[9px] uppercase font-mono font-bold tracking-wider block">Information Ratio</span>
              <div className="text-xl font-extrabold font-mono tracking-tight text-yellow-500">
                {attributionData.metrics.informationRatio.toFixed(2)}
              </div>
              <p className="text-[8.5px] text-white/35 font-sans leading-relaxed">
                Active manager premium score. Ratio of excess tracking return to tracking error standard deviation.
              </p>
            </div>

            {/* Correlation Index */}
            <div className="bg-[#141416] border border-white/10 p-3 rounded-xl space-y-1 col-span-2 md:col-span-1" id="metric-box-correlation">
              <span className="text-white/35 text-[9px] uppercase font-mono font-bold tracking-wider block">Correlation Coeff. ($R$)</span>
              <div className="text-xl font-extrabold font-mono tracking-tight text-purple-400">
                {attributionData.metrics.correlationCoeff.toFixed(2)}
              </div>
              <p className="text-[8.5px] text-white/35 font-sans leading-relaxed">
                Statistical degree of linear co-movements with the chosen index base.
              </p>
            </div>
          </div>

          {/* Two-Column Visual Workspace */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            
            {/* Left Hand Comparative Return Timeline & Factor returns breakdown charts */}
            <div className="lg:col-span-8 bg-black/45 p-4 rounded-xl border border-white/5 space-y-4">
              <span className="text-[10px] font-bold text-white/45 uppercase tracking-wider block font-mono">
                Historical Tracking & Cumulative Returns Comparison ({range.toUpperCase()})
              </span>

              {/* Line chart widget */}
              <div className="h-[230px] w-full bg-[#050505]/40 rounded-lg p-2 border border-white/5">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={attributionData.history}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#222" />
                    <XAxis 
                      dataKey="date" 
                      stroke="#444" 
                      tick={{ fill: "#666", fontSize: 8.5 }} 
                      dy={5}
                      tickFormatter={(dateStr) => {
                        try {
                          const [y, m, d] = dateStr.split('-');
                          return `${m}/${d}`;
                        } catch (e) {
                          return dateStr;
                        }
                      }}
                    />
                    <YAxis 
                      stroke="#444" 
                      tick={{ fill: "#666", fontSize: 8.5 }} 
                      dx={-5}
                      tickFormatter={(val) => `${val}%`}
                    />
                    <Tooltip
                      contentStyle={{ backgroundColor: "#060608", border: "1px solid rgba(255,255,255,0.1)", borderRadius: "8px" }}
                      labelClassName="text-[10px] font-mono text-white/45"
                      itemStyle={{ fontSize: "11px", fontFamily: "sans-serif" }}
                    />
                    <Legend verticalAlign="top" height={36} wrapperStyle={{ fontSize: "10.5px", fontFamily: "monospace" }} />
                    <Line 
                      type="monotone" 
                      dataKey="Portfolio Growth (%)" 
                      stroke="#06b6d4" 
                      strokeWidth={2} 
                      dot={false}
                      className="drop-shadow-[0_0_10px_rgba(6,182,212,0.3)]"
                    />
                    <Line 
                      type="monotone" 
                      dataKey="Benchmark Growth (%)" 
                      stroke="#64748b" 
                      strokeWidth={1.5} 
                      dot={false}
                      strokeDasharray="4 4"
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              {/* Capture Ratios Comparison Dual Gauge Panel */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                
                {/* Visual Capture Ratios */}
                <div className="bg-[#101012] border border-white/10 p-3.5 rounded-xl space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="text-[9px] uppercase font-mono font-bold text-white/45 block">Market Capture Skew</span>
                    <span className="text-[9px] font-extrabold text-cyan-400 font-mono uppercase bg-cyan-950/40 px-2 py-0.5 rounded border border-cyan-500/10">
                      Upside / Downside Skew
                    </span>
                  </div>

                  <div className="space-y-3 font-mono text-[10px]">
                    {/* Up Capture */}
                    <div className="space-y-1">
                      <div className="flex justify-between text-white/75">
                        <span>Up-Market Capture Ratio</span>
                        <span className="text-emerald-400 font-bold">{attributionData.metrics.upCaptureRatio.toFixed(1)}%</span>
                      </div>
                      <div className="h-1.5 bg-black rounded-full overflow-hidden border border-white/5">
                        <div 
                          className="h-full bg-emerald-500 rounded-full" 
                          style={{ width: `${Math.min(100, Math.max(0, attributionData.metrics.upCaptureRatio))}%` }}
                        />
                      </div>
                      <span className="text-[8.5px] font-sans text-white/35 block leading-relaxed">
                        Captures {attributionData.metrics.upCaptureRatio.toFixed(1)}% of benchmark gains when benchmark returns were positive.
                      </span>
                    </div>

                    {/* Down Capture */}
                    <div className="space-y-1 border-t border-white/[0.03] pt-2">
                      <div className="flex justify-between text-white/75">
                        <span>Down-Market Capture Ratio</span>
                        <span className="text-rose-400 font-bold">{attributionData.metrics.downCaptureRatio.toFixed(1)}%</span>
                      </div>
                      <div className="h-1.5 bg-black rounded-full overflow-hidden border border-white/5">
                        <div 
                          className="h-full bg-rose-500 rounded-full" 
                          style={{ width: `${Math.min(100, Math.max(0, attributionData.metrics.downCaptureRatio))}%` }}
                        />
                      </div>
                      <span className="text-[8.5px] font-sans text-white/35 block leading-relaxed">
                        Captures {attributionData.metrics.downCaptureRatio.toFixed(1)}% of benchmark drops when benchmark returns were negative (lower is better!).
                      </span>
                    </div>
                  </div>
                </div>

                {/* Return Composition Breakdown (CAPM Framework sources) */}
                <div className="bg-[#101012] border border-white/10 p-3.5 rounded-xl space-y-2.5">
                  <span className="text-[9px] uppercase font-mono font-bold text-white/45 block">Deconstruction of Annualized Compound Growth</span>
                  
                  <div className="space-y-2.5 font-mono text-[10px]">
                    {/* Return Level values */}
                    <div className="grid grid-cols-2 gap-2 text-center text-[9px] pb-1 border-b border-white/5">
                      <div>
                        <span className="text-white/35 block">Portfolio Annualized</span>
                        <span className="text-white text-xs font-bold">{attributionData.metrics.annualizedPortfolioReturnPct.toFixed(2)}%</span>
                      </div>
                      <div>
                        <span className="text-white/35 block">Benchmark Annualized</span>
                        <span className="text-white text-xs font-bold">{attributionData.metrics.annualizedBenchmarkReturnPct.toFixed(2)}%</span>
                      </div>
                    </div>

                    {/* Composition list */}
                    <div className="space-y-1.5 pt-0.5 text-[9.5px]">
                      {/* Risk Free rate contribution */}
                      <div className="flex justify-between text-white/45">
                        <span>1. Risk-Free Base ($R_f$)</span>
                        <span className="text-white/70">{riskFreeRate.toFixed(2)}%</span>
                      </div>
                      
                      {/* Beta Exposure systemic contribution */}
                      <div className="flex justify-between text-white/45">
                        <span>2. Systematic Market Exposure</span>
                        <span className="text-white/70">
                          {(attributionData.metrics.portBeta * (attributionData.metrics.annualizedBenchmarkReturnPct - riskFreeRate)).toFixed(2)}%
                        </span>
                      </div>

                      {/* Active Specific Alpha */}
                      <div className="flex justify-between text-white/45">
                        <span>3. Active Selection (Jensen's $\alpha$)</span>
                        <span className={`${attributionData.metrics.annualAlphaPct >= 0 ? "text-emerald-400" : "text-rose-400"} font-bold`}>
                          {(attributionData.metrics.annualAlphaPct >= 0 ? "+" : "")}{attributionData.metrics.annualAlphaPct.toFixed(2)}%
                        </span>
                      </div>

                      {/* Active Tracking Error */}
                      <div className="flex justify-between text-white/45 border-t border-white/[0.04] pt-1.5 mt-1">
                        <span>Tracking Error Standard Dev.</span>
                        <span className="text-yellow-500 font-bold">{attributionData.metrics.trackingErrorPct.toFixed(2)}%</span>
                      </div>
                    </div>
                  </div>
                </div>

              </div>
            </div>

            {/* Right Hand Scatter Linear Regression Plot component */}
            <div className="lg:col-span-4 bg-black/45 p-4 rounded-xl border border-white/5 flex flex-col justify-between space-y-4">
              <div className="space-y-3 w-full">
                <span className="text-[10px] font-bold text-white/45 uppercase tracking-wider block font-mono">
                  Daily Scatter Regression Model
                </span>
                
                <p className="text-[9.5px] text-white/35 font-sans leading-normal">
                  Shows how daily portfolio returns fluctuate in response to each 1.0% movement of `<strong className="text-cyan-400">{currentBenchmark.symbol}</strong>`. The slope of the line equals your beta ($\beta$).
                </p>

                {/* Recharts Scatter charts */}
                <div className="h-[210px] w-full bg-[#050505]/40 rounded-lg p-1.5 border border-white/5 relative">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart margin={{ top: 15, right: 10, bottom: 10, left: -5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#222" />
                      <XAxis 
                        type="number" 
                        dataKey="benchExcess" 
                        name="Benchmark Daily Return" 
                        unit="%" 
                        stroke="#444" 
                        tick={{ fill: "#666", fontSize: 8.5 }}
                        domain={['auto', 'auto']}
                      />
                      <YAxis 
                        type="number" 
                        dataKey="portExcess" 
                        name="Portfolio Daily Return" 
                        unit="%" 
                        stroke="#444" 
                        tick={{ fill: "#666", fontSize: 8.5 }}
                        domain={['auto', 'auto']}
                      />
                      <ZAxis type="number" range={[40, 40]} />
                      <Tooltip 
                        cursor={{ strokeDasharray: '3 3' }} 
                        contentStyle={{ backgroundColor: "#060608", border: "1px solid rgba(255,255,255,0.1)", borderRadius: "8px" }}
                        itemStyle={{ fontSize: "10px", fontFamily: "monospace" }}
                      />
                      <Scatter 
                        name="Daily Spreads" 
                        data={attributionData.scatterPoints} 
                        fill="#06b6d4" 
                        opacity={0.45} 
                      />
                      <ReferenceLine x={0} stroke="#333" strokeWidth={1} />
                      <ReferenceLine y={0} stroke="#333" strokeWidth={1} />
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>

                {/* Fit summary analysis */}
                <div className="bg-[#121214] p-3 rounded-xl border border-white/5 font-mono text-[9.5px] space-y-1.5">
                  <div className="flex justify-between items-center text-white/70 font-semibold font-mono">
                    <span>CAPM Regression Line Math:</span>
                    <span className="text-cyan-400">Y = {attributionData.metrics.portBeta.toFixed(2)}x + {(attributionData.metrics.annualAlphaPct / 252).toFixed(3)}%</span>
                  </div>
                  <span className="text-[8.5px] font-sans text-white/35 block leading-normal">
                    The slope demonstrates high systematic stability ({attributionData.metrics.portBeta.toFixed(1)}x market waves). An $R^2$ of {(attributionData.metrics.rSquared * 100).toFixed(0)}% demonstrates that {(attributionData.metrics.rSquared * 100).toFixed(0)}% of returns fluctuation is driven purely by `{currentBenchmark.symbol}` market trends.
                  </span>
                </div>
              </div>

              {/* Risk warning / tip card */}
              <div className="bg-cyan-500/5 p-3 rounded-xl border border-cyan-500/10 space-y-1.5 mt-auto text-[10px]">
                <span className="font-bold text-cyan-400 uppercase tracking-widest font-mono flex items-center gap-1">
                  <Info className="w-3.5 h-3.5" />
                  Attribution Tip
                </span>
                <p className="text-white/45 leading-relaxed font-sans normal-case">
                  High alpha paired with low beta yields premium active outperformance with limited systemic sensitivity. Adjust weights in the main table to optimize this skew!
                </p>
              </div>
            </div>

          </div>

          {/* Granular Factor Allocation & Systemic Specific Contribution Table */}
          <div className="bg-black/45 p-4 rounded-xl border border-white/5 space-y-3.5" id="attribution-factors-ledger-table">
            <div className="flex justify-between items-center text-xs">
              <h5 className="font-bold text-white uppercase font-mono flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                Asset-by-Asset Contribution Matrix
              </h5>
              <span className="text-[9px] text-white/35 font-mono">
                Systematic Return vs Independent Specific Return Alpha Breakdown
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11px] font-mono whitespace-nowrap">
                <thead>
                  <tr className="border-b border-white/10 text-white/45 text-[9px] uppercase font-bold tracking-wider">
                    <th className="py-2.5 px-3">Asset</th>
                    <th className="py-2.5 px-3 text-right">Portfolio Weight</th>
                    <th className="py-2.5 px-3 text-right">Annualized Return</th>
                    <th className="py-2.5 px-3 text-right">Index Beta ($\beta_i$)</th>
                    <th className="py-2.5 px-3 text-right">Specific Alpha ($\alpha_i$)</th>
                    <th className="py-2.5 px-3 text-right">Systematic Return Contribution</th>
                    <th className="py-2.5 px-3 text-right">Active Selection Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {attributionData.assetBreakdowns.map((item: any) => (
                    <tr key={item.id} className="hover:bg-white/[0.02] transition">
                      <td className="py-2.5 px-3 flex items-center gap-2 font-sans font-semibold text-white/95">
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                        {item.name} <span className="text-[10px] font-mono text-white/40">({item.ticker})</span>
                      </td>
                      <td className="py-2.5 px-3 text-right text-white/80">{item.weightPct.toFixed(1)}%</td>
                      <td className="py-2.5 px-3 text-right text-white font-bold">{item.annualizedReturn.toFixed(1)}%</td>
                      <td className="py-2.5 px-3 text-right text-cyan-400 font-bold">{item.beta.toFixed(2)}</td>
                      <td className={`py-2.5 px-3 text-right font-bold ${item.specificAlpha >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                        {item.specificAlpha >= 0 ? "+" : ""}{item.specificAlpha.toFixed(1)}%
                      </td>
                      <td className="py-2.5 px-3 text-right text-white/60">
                        {item.sysContribution.toFixed(1)}%
                      </td>
                      <td className={`py-2.5 px-3 text-right font-bold ${item.weightedSpecificContribution >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                        {item.weightedSpecificContribution >= 0 ? "+" : ""}{item.weightedSpecificContribution.toFixed(2)}%
                      </td>
                    </tr>
                  ))}
                  
                  {/* Totals Summary Row */}
                  <tr className="bg-black/60 font-bold border-t border-white/15 text-white">
                    <td className="py-3 px-3 uppercase text-[9.5px] font-bold">Aggregate Portfolio Models</td>
                    <td className="py-3 px-3 text-right">100.0%</td>
                    <td className="py-3 px-3 text-right text-cyan-400">{attributionData.metrics.annualizedPortfolioReturnPct.toFixed(1)}%</td>
                    <td className="py-3 px-3 text-right text-cyan-400">{attributionData.metrics.portBeta.toFixed(2)}</td>
                    <td className={`py-3 px-3 text-right ${attributionData.metrics.annualAlphaPct >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                      {attributionData.metrics.annualAlphaPct >= 0 ? "+" : ""}{attributionData.metrics.annualAlphaPct.toFixed(1)}%
                    </td>
                    <td className="py-3 px-3 text-right text-white/50">
                      {attributionData.allocations.systematic.toFixed(1)}%
                    </td>
                    <td className={`py-3 px-3 text-right ${attributionData.metrics.annualAlphaPct >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                      {attributionData.metrics.annualAlphaPct >= 0 ? "+" : ""}{attributionData.metrics.annualAlphaPct.toFixed(2)}%
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

        </div>
      ) : (
        <div className="text-center py-20 text-xs text-white/35 italic font-sans animate-pulse" id="attribution-no-data-notice">
          Awaiting correlation regression data ... Set asset symbols and weights configured first.
        </div>
      )}

    </div>
  );
}
