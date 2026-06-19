/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo } from "react";
import { PortfolioAsset } from "../types";
import { 
  ResponsiveContainer, 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  Tooltip, 
  ReferenceLine,
  CartesianGrid
} from "recharts";
import { 
  ShieldAlert, 
  Percent, 
  DollarSign, 
  Calendar, 
  Info, 
  HelpCircle, 
  Settings, 
  Sparkles,
  TrendingDown,
  ChevronRight,
  TrendingUp,
  AlertTriangle
} from "lucide-react";

interface PortfolioRiskMetricsProps {
  assets: PortfolioAsset[];
  currentStats: {
    expectedReturn: number;
    volatility: number;
    sharpeRatio: number;
  };
  optimizedStats: {
    expectedReturn: number;
    volatility: number;
    sharpeRatio: number;
    weights?: number[];
  } | null;
}

// Highly accurate Hastings / Odeh & Evans rational approximation for Inverse Normal CDF
// Converts probability p (e.g., 0.95) to equivalent standard normal z-score
function normalInverse(p: number): number {
  if (p <= 0.0001) return -4.0;
  if (p >= 0.9999) return 4.0;

  const c0 = 2.515517;
  const c1 = 0.802853;
  const c2 = 0.010328;
  const d1 = 1.432788;
  const d2 = 0.189269;
  const d3 = 0.001308;

  // Mirror for probability exceeding 0.5
  const q = p < 0.5 ? p : 1.0 - p;
  const t = Math.sqrt(-2.0 * Math.log(q));
  const num = c0 + c1 * t + c2 * t * t;
  const den = 1.0 + d1 * t + d2 * t * t + d3 * t * t * t;
  const xp = t - num / den;

  return p < 0.5 ? -xp : xp;
}

// Standard normal Probability Density Function (PDF)
function normalPDF(x: number): number {
  return (1 / Math.sqrt(2 * Math.PI)) * Math.exp(-0.5 * x * x);
}

export default function PortfolioRiskMetrics({ 
  assets, 
  currentStats, 
  optimizedStats 
}: PortfolioRiskMetricsProps) {
  // Configurable options
  const [selectedPortfolioType, setSelectedPortfolioType] = useState<"current" | "optimized">("optimized");
  const [confidenceLevel, setConfidenceLevel] = useState<number>(95); // Slider: 80% to 99%
  const [horizonDays, setHorizonDays] = useState<number>(252); // Timespan options (252, 21, 5, 1)
  const [capitalValue, setCapitalValue] = useState<number>(10000); // Nominal portfolio base value in USD
  const [cvarThreshold, setCvarThreshold] = useState<number>(15.0); // CVaR downside threshold (%)
  const [isAlertEnabled, setIsAlertEnabled] = useState<boolean>(true); // Active alert safety guard flag

  // Calculate systematic asset risk contributions based on current or MPT-optimized weights
  const assetRiskContributions = useMemo(() => {
    // Current total raw weight sum for proper normalization inside this module
    const totalCurrentWeight = assets.reduce((sum, a) => sum + a.weight, 0) || 1;
    
    const contribs = assets.map((asset, idx) => {
      let activeWeight = 0;
      if (selectedPortfolioType === "current") {
        activeWeight = (asset.weight / totalCurrentWeight) * 100;
      } else if (selectedPortfolioType === "optimized" && optimizedStats && optimizedStats.weights) {
        activeWeight = (optimizedStats.weights[idx] || 0) * 100;
      }
      
      // Standalone asset-level risk contribution indicator (normalized active weight * volatility)
      const riskIndex = (activeWeight / 100) * asset.volatility;
      return {
        ...asset,
        activeWeight,
        riskIndex,
      };
    });

    const totalRiskIndex = contribs.reduce((sum, c) => sum + c.riskIndex, 0) || 0.0001;

    // Map each asset to its structured contribution ratio percentage and sort by severity
    return contribs.map((c) => ({
      ...c,
      riskPct: (c.riskIndex / totalRiskIndex) * 100
    })).sort((a, b) => b.riskPct - a.riskPct);
  }, [assets, selectedPortfolioType, optimizedStats]);

  const topContributors = useMemo(() => {
    return assetRiskContributions.slice(0, 3);
  }, [assetRiskContributions]);

  // Resolve target stats based on user selection
  const targetStats = useMemo(() => {
    if (selectedPortfolioType === "optimized" && optimizedStats) {
      return optimizedStats;
    }
    return currentStats;
  }, [selectedPortfolioType, currentStats, optimizedStats]);

  // Adjust parameters according to time horizon
  const scaledStats = useMemo(() => {
    // 252 business days in a standard year
    const timeRatio = horizonDays / 252;
    // Expected return scales linearly (drift)
    const expectedReturn = targetStats.expectedReturn * timeRatio;
    // Volatility standard deviation scales with the square root of time
    const volatility = targetStats.volatility * Math.sqrt(timeRatio);

    return {
      expectedReturn,
      volatility,
    };
  }, [targetStats, horizonDays]);

  // Calculate Value at Risk (VaR) and Conditional Value At Risk (CVaR)
  const riskMetrics = useMemo(() => {
    const alpha = confidenceLevel / 100;
    const zScore = normalInverse(alpha);
    
    // Parametric VaR (expressed as rate fraction of baseline wealth)
    // VaR = z_alpha * Volatility - ExpectedReturn
    const varRate = (zScore * scaledStats.volatility) - scaledStats.expectedReturn;
    const varDollar = varRate * capitalValue;

    // Normal distribution Expected Shortfall (CVaR rate fraction)
    // CVaR = Volatility * [ pdf(z_alpha) / (1 - alpha) ] - ExpectedReturn
    const pdfVal = normalPDF(zScore);
    const denominator = 1 - alpha;
    const cvarRate = scaledStats.volatility * (pdfVal / denominator) - scaledStats.expectedReturn;
    const cvarDollar = cvarRate * capitalValue;

    return {
      alpha,
      zScore,
      varRate: varRate * 100, // percentage
      varDollar: Math.max(0, varDollar),
      cvarRate: cvarRate * 100, // percentage
      cvarDollar: Math.max(0, cvarDollar),
    };
  }, [scaledStats, confidenceLevel, capitalValue]);

  // Generate dynamic 100-point Bell Curve data reflecting scaled returns distribution
  const bellCurveData = useMemo(() => {
    const mu = scaledStats.expectedReturn * 100; // convert to % axis
    const sigma = scaledStats.volatility * 100;  // convert to % axis
    
    // Set boundaries at ±3.8 standard deviations for layout aesthetic
    const startX = mu - 3.8 * sigma;
    const endX = mu + 3.8 * sigma;
    const step = (endX - startX) / 100;

    const data: Array<{
      returnPct: number;
      density: number;
      isTail: boolean;
    }> = [];

    const varLimitPct = -riskMetrics.varRate; // return threshold where VaR loss resides

    for (let i = 0; i <= 100; i++) {
      const returnPct = startX + i * step;
      // Standardize to compute density mapping
      const z = (returnPct - mu) / sigma;
      const density = (1 / (sigma * Math.sqrt(2 * Math.PI))) * Math.exp(-0.5 * z * z);
      
      data.push({
        returnPct: parseFloat(returnPct.toFixed(3)),
        density: density,
        isTail: returnPct <= varLimitPct,
      });
    }

    return {
      points: data,
      varLimitPct,
      mu,
      sigma,
    };
  }, [scaledStats, riskMetrics]);

  // Dynamically compute linear gradient color offset coordinate
  const gradientOffset = useMemo(() => {
    const points = bellCurveData.points;
    if (points.length === 0) return 0;
    
    // Find how far along the x-axis the VaR threshold falls, relative to min and max boundaries
    const minX = points[0].returnPct;
    const maxX = points[points.length - 1].returnPct;
    const varLimit = bellCurveData.varLimitPct;

    if (varLimit <= minX) return 0;
    if (varLimit >= maxX) return 100;

    const fraction = (varLimit - minX) / (maxX - minX);
    return fraction * 100;
  }, [bellCurveData]);

  // Meaningful visual interpretations on extreme tail scenarios
  const threatTier = useMemo(() => {
    const val = riskMetrics.varRate;
    if (val > 25) {
      return { label: "Sovereign Drawdown Danger", color: "text-red-400 border-red-500/25 bg-red-950/20" };
    } else if (val > 12) {
      return { label: "High Volatility Speculation", color: "text-orange-400 border-orange-500/25 bg-orange-950/20" };
    } else if (val > 5) {
      return { label: "Moderate Market Drift Risk", color: "text-yellow-400 border-yellow-500/25 bg-yellow-950/20" };
    } else {
      return { label: "Low Defensive Risk Horizon", color: "text-emerald-400 border-emerald-500/25 bg-emerald-950/20" };
    }
  }, [riskMetrics]);

  return (
    <div className="bg-[#0f0f0f] border border-white/10 rounded-xl p-5 space-y-5" id="risk-var-cvar-panel">
      {/* Panel Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-white/5 pb-4">
        <div>
          <h4 className="text-xs font-bold text-rose-500 uppercase tracking-widest font-mono flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4 text-rose-500 animate-pulse" />
            Parametric Portfolio VaR & CVaR Engine
          </h4>
          <p className="text-[11px] text-white/45 mt-1">
            Calculate downside boundaries using covariance volatilities over customizable horizons. Visualize extreme distribution tail losses.
          </p>
        </div>

        {/* Portfolio Type Selection */}
        <div className="flex bg-black border border-white/10 p-1 rounded-lg">
          <button
            onClick={() => setSelectedPortfolioType("current")}
            className={`px-3 py-1 text-[10px] uppercase font-mono font-bold rounded-md transition ${
              selectedPortfolioType === "current" 
                ? "bg-rose-500 text-black" 
                : "text-white/60 hover:text-white"
            }`}
          >
            Current Port
          </button>
          <button
            onClick={() => {
              if (optimizedStats) {
                setSelectedPortfolioType("optimized");
              }
            }}
            disabled={!optimizedStats}
            className={`px-3 py-1 text-[10px] uppercase font-mono font-bold rounded-md transition relative ${
              !optimizedStats 
                ? "opacity-35 cursor-not-allowed text-white/30"
                : selectedPortfolioType === "optimized" 
                ? "bg-yellow-500 text-black" 
                : "text-white/60 hover:text-white"
            }`}
          >
            Optimized (MPT)
            {optimizedStats && (
              <span className="absolute -top-1.5 -right-1 bg-yellow-500 text-[8px] font-extrabold text-black px-1 rounded">
                Opt
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Control sliders & settings */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 bg-black/30 p-4 rounded-xl border border-white/5">
        
        {/* Nominal Investment amount */}
        <div className="lg:col-span-4 space-y-2">
          <label className="text-[10px] font-bold text-white/45 uppercase tracking-wider block font-mono">
            Initial Capital Sum (USD)
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-white/30">
              <DollarSign className="w-3.5 h-3.5" />
            </div>
            <input
              type="number"
              min="100"
              max="10000000"
              step="100"
              value={capitalValue || ""}
              onChange={(e) => setCapitalValue(Math.max(100, parseFloat(e.target.value) || 0))}
              className="w-full bg-black border border-white/10 rounded-lg pl-8 pr-3 py-1.5 text-xs font-mono text-white placeholder-white/20 focus:outline-none focus:border-rose-500"
            />
          </div>
          <span className="text-[9px] text-white/30 block font-mono">
            Assumes standard cash allotment value for absolute dollar exposure.
          </span>
        </div>

        {/* Time horizon options */}
        <div className="lg:col-span-4 space-y-2">
          <label className="text-[10px] font-bold text-white/45 uppercase tracking-wider block font-mono">
            Hold Period Horizon
          </label>
          <div className="grid grid-cols-4 gap-1.5">
            {[
              { days: 1, label: "1D", title: "Daily VaR" },
              { days: 5, label: "5D", title: "Weekly VaR" },
              { days: 21, label: "21D", title: "Monthly VaR" },
              { days: 252, label: "1Y", title: "Annual VaR" },
            ].map((hz) => (
              <button
                key={hz.days}
                type="button"
                onClick={() => setHorizonDays(hz.days)}
                title={hz.title}
                className={`py-1.5 text-[10px] font-bold font-mono rounded-lg border transition text-center ${
                  horizonDays === hz.days
                    ? "bg-rose-500/10 border-rose-500 text-rose-400"
                    : "bg-transparent border-white/10 text-white/50 hover:bg-white/5"
                }`}
              >
                {hz.label}
              </button>
            ))}
          </div>
          <span className="text-[9px] text-white/30 block font-mono">
            Volatility scaled using the square root of time (σ * √t).
          </span>
        </div>

        {/* Confidence level slider */}
        <div className="lg:col-span-4 space-y-2">
          <div className="flex justify-between items-center text-[10px] font-mono">
            <span className="font-bold text-white/45 uppercase tracking-wider">Confidence Threshold</span>
            <span className="text-rose-400 font-extrabold">{confidenceLevel}%</span>
          </div>
          <div className="flex items-center gap-2">
            <Percent className="w-4 h-4 text-white/30" />
            <input
              type="range"
              min="80"
              max="99.5"
              step="0.5"
              value={confidenceLevel}
              onChange={(e) => setConfidenceLevel(parseFloat(e.target.value))}
              className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-rose-500"
            />
          </div>
          <div className="flex justify-between text-[9px] text-white/35 font-mono">
            <span>Basel II: 95%</span>
            <span>Basel III standard: 99%</span>
          </div>
        </div>

      </div>

      {/* Main KPI metrics breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        
        {/* Value at Risk percentage (VaR %) */}
        <div className="bg-black/45 border border-white/5 p-4 rounded-xl space-y-1">
          <span className="text-[9px] font-bold text-white/30 uppercase font-mono block">Value at Risk (VaR %)</span>
          <div className="flex items-baseline gap-1 pt-1">
            <span className="text-xl font-mono font-extrabold text-amber-500">
              {riskMetrics.varRate.toFixed(2)}%
            </span>
            <TrendingDown className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-[10px] text-white/40 leading-snug">
            With <strong className="text-white">{confidenceLevel}%</strong> confidence, you will lose less than this threshold over {horizonDays === 252 ? "1 year" : `${horizonDays} business day(s)`}.
          </p>
        </div>

        {/* Value at Risk dollars (VaR $) */}
        <div className="bg-black/45 border border-white/5 p-4 rounded-xl space-y-1">
          <span className="text-[9px] font-bold text-white/30 uppercase font-mono block">Maximum Loss Target (USD)</span>
          <div className="text-xl font-mono font-extrabold text-white pt-1">
            ${riskMetrics.varDollar.toLocaleString(undefined, { maximumFractionDigits: 2 })}
          </div>
          <p className="text-[10px] text-white/40 leading-snug">
            Absolute downside target boundaries based on standard parametric covariance projections on a ${capitalValue.toLocaleString()} portfolio.
          </p>
        </div>

        {/* Conditional Value at Risk (CVaR %) */}
        <div className="bg-black/45 border border-white/5 p-4 rounded-xl space-y-1">
          <span className="text-[9px] font-bold text-white/30 uppercase font-mono block">Expected Shortfall (CVaR %)</span>
          <div className="flex items-baseline gap-1 pt-1">
            <span className="text-xl font-mono font-extrabold text-red-500">
              {riskMetrics.cvarRate.toFixed(2)}%
            </span>
            <AlertTriangle className="w-4 h-4 text-red-500" />
          </div>
          <p className="text-[10px] text-white/40 leading-snug">
            Expected loss size in the worst-case <strong className="text-rose-400">{((100 - confidenceLevel)).toFixed(1)}%</strong> of market tail events.
          </p>
        </div>

        {/* Conditional Value at Risk dollars (CVaR $) */}
        <div className="bg-black/45 border border-white/5 p-4 rounded-xl space-y-1 flex flex-col justify-between">
          <div>
            <span className="text-[9px] font-bold text-white/30 uppercase font-mono block">Expected Shortfall (USD)</span>
            <div className="text-xl font-mono font-extrabold text-white pt-1">
              ${riskMetrics.cvarDollar.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </div>
          </div>
          <span className={`text-[8.5px] px-2 py-0.5 mt-2 rounded border text-center font-bold font-mono tracking-tight ${threatTier.color}`}>
            {threatTier.label}
          </span>
        </div>

      </div>

      {/* Downside Risk Alert Compliance Center */}
      {(() => {
        const isTriggered = riskMetrics.cvarRate > cvarThreshold;
        return (
          <div className="bg-[#0b0b0d] border border-white/10 rounded-xl p-5 space-y-4" id="cvar-compliance-panel">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h5 className="text-[11px] font-bold text-rose-500 uppercase tracking-widest font-mono flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-rose-500 shrink-0" />
                  Risk Threshold Compliance Guard
                </h5>
                <p className="text-[10px] text-white/45">
                  Establish warning limits on Conditional Value at Risk (CVaR). Receive real-time breach notifications and identify portfolio risk choke points.
                </p>
              </div>

              {/* Controls to adjust threshold */}
              <div className="flex flex-wrap items-center gap-4 w-full sm:w-auto">
                <div className="space-y-1 w-full sm:w-[180px]">
                  <div className="flex justify-between items-center text-[9px] font-mono leading-none">
                    <span className="text-white/40 uppercase font-bold">Alert Limit (% CVaR)</span>
                    <span className="text-rose-450 font-extrabold">{cvarThreshold.toFixed(1)}%</span>
                  </div>
                  <input
                    type="range"
                    min="2.0"
                    max="50.0"
                    step="0.5"
                    value={cvarThreshold}
                    onChange={(e) => setCvarThreshold(parseFloat(e.target.value))}
                    className="w-full h-1 bg-white/10 rounded appearance-none cursor-ew-resize accent-rose-500"
                  />
                </div>
                <div className="flex items-center gap-1.5 bg-black border border-white/10 px-2.5 py-1.5 rounded-lg select-none">
                  <input
                    type="checkbox"
                    id="enable-alert-checkbox"
                    checked={isAlertEnabled}
                    onChange={(e) => setIsAlertEnabled(e.target.checked)}
                    className="rounded border-white/10 text-rose-500 focus:ring-rose-505 w-3 h-3 bg-transparent accent-rose-500 cursor-pointer"
                  />
                  <label htmlFor="enable-alert-checkbox" className="text-[9.5px] uppercase font-mono font-bold text-white/60 cursor-pointer select-none">
                    Active Guard
                  </label>
                </div>
              </div>
            </div>

            {/* Live Notification Banner */}
            {isAlertEnabled && (
              isTriggered ? (
                <div className="bg-red-500/10 border border-red-500/25 p-4 rounded-xl space-y-3 animate-pulse-subtle">
                  <div className="flex items-center gap-2 text-rose-400">
                    <AlertTriangle className="w-4 h-4 text-rose-450 shrink-0 animate-bounce" />
                    <div className="font-mono text-xs font-bold uppercase tracking-wider">
                      ⚠️ CVaR Risk Budget Violation Detected!
                    </div>
                  </div>
                  <p className="text-[11px] text-white/70 leading-relaxed max-w-4xl">
                    The calculated Expected Shortfall (CVaR) of <strong className="text-red-400 font-extrabold">{riskMetrics.cvarRate.toFixed(2)}%</strong> 
                    (${riskMetrics.cvarDollar.toLocaleString(undefined, { maximumFractionDigits: 0 })} USD) exceeds your strict risk tolerance threshold of 
                    <strong className="text-rose-400 font-extrabold"> {cvarThreshold.toFixed(1)}%</strong>. 
                    In a severe market downturn, tail losses are projected to significantly impact portfolio value.
                  </p>

                  {/* Contributing Assets Listing */}
                  <div className="space-y-2 border-t border-red-500/10 pt-3">
                    <div className="text-[9px] font-bold text-white/50 uppercase tracking-widest font-mono">
                      Primary Portfolio Risk Culprits (Sorted by Risk Share)
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {topContributors.map((c) => (
                        <div key={c.id} className="bg-black/40 border border-white/5 rounded-lg p-2.5 flex flex-col justify-between space-y-2">
                          <div className="flex justify-between items-center">
                            <span className="flex items-center gap-1.5 font-mono text-[10.5px] font-extrabold text-white">
                              <span className="w-2 rounded-full h-2 shrink-0" style={{ backgroundColor: c.color }}></span>
                              {c.ticker || c.name}
                            </span>
                            <span className="text-[10px] font-mono font-extrabold text-red-400">
                              {c.riskPct.toFixed(1)}% Risk
                            </span>
                          </div>
                          
                          <div className="space-y-1">
                            <div className="w-full bg-white/5 h-1 rounded-full overflow-hidden">
                              <div 
                                className="h-full rounded-full bg-red-500"
                                style={{ width: `${c.riskPct}%` }}
                              ></div>
                            </div>
                            <div className="flex justify-between text-[8px] text-white/40 font-mono">
                              <span>Weight: {c.activeWeight.toFixed(1)}%</span>
                              <span>Vol: {(c.volatility * 100).toFixed(1)}%</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-emerald-500/5 border border-emerald-500/15 p-3.5 rounded-xl flex items-center gap-3">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/10 border border-emerald-500/20 shrink-0">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  </span>
                  <div className="text-[10.5px] leading-relaxed">
                    <span className="font-mono font-extrabold text-[#10b981] uppercase mr-1.5">🛡️ Status Compliant</span>
                    <span className="text-white/60">
                      Portfolio Conditional VaR of <strong className="text-emerald-400 font-bold">{riskMetrics.cvarRate.toFixed(2)}%</strong> is comfortably within your set threshold limit of <strong className="text-white">{cvarThreshold.toFixed(1)}%</strong>. Asset-level exposure is secure.
                    </span>
                  </div>
                </div>
              )
            )}
          </div>
        );
      })()}

      {/* Probability Curve Area Chart displaying Tail and Confidence Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        
        {/* Left curve visualization */}
        <div className="lg:col-span-8 bg-black/25 border border-white/5 p-4 rounded-xl space-y-3">
          <div className="flex justify-between items-center text-xs">
            <div>
              <h5 className="text-[11px] font-bold text-white uppercase tracking-wider font-mono">
                Gaussian Downside Risk Profile
              </h5>
              <p className="text-[10px] text-white/45">Return probability density function. The red tail highlights the VaR exceeding losses.</p>
            </div>
            <div className="flex items-center gap-1.5 text-[9.5px] font-mono">
              <span className="inline-block w-2.5 h-2.5 bg-rose-500/20 border border-rose-500 rounded-sm"></span>
              <span className="text-white/60">Risk Tail ({((100 - confidenceLevel)).toFixed(1)}%)</span>
            </div>
          </div>

          <div className="h-[230px] w-full text-[10px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={bellCurveData.points} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                <defs>
                  {/* Dynamic coloring depending on where raw return bounds exceed the VaR cut-off */}
                  <linearGradient id="cvarGradient" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#ef4444" stopOpacity={0.65} />
                    <stop offset={`${gradientOffset}%`} stopColor="#ef4444" stopOpacity={0.25} />
                    <stop offset={`${gradientOffset + 0.01}%`} stopColor="#3b82f6" stopOpacity={0.15} />
                    <stop offset="100%" stopColor="#3b82f6" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" />
                <XAxis 
                  dataKey="returnPct" 
                  type="number"
                  domain={["auto", "auto"]}
                  stroke="rgba(255,255,255,0.3)" 
                  tickFormatter={(val) => `${val >= 0 ? "+" : ""}${val.toFixed(1)}%`}
                />
                <YAxis stroke="rgba(255,255,255,0.3)" hide />
                <Tooltip
                  contentStyle={{ backgroundColor: "#09090b", borderColor: "rgba(255,255,255,0.15)", borderRadius: "8px" }}
                  labelFormatter={(val) => `Simulated return: ${val >= 0 ? "+" : ""}${val}%`}
                  formatter={(value: any, name: any, props: any) => {
                    const row = props.payload;
                    return [
                      row.isTail ? "Exceeds Value-At-Risk Threshold (Tail Risk)" : "Within Acceptable Volatility Bounds",
                      "Outcome Safety Segment"
                    ];
                  }}
                />
                
                {/* Bell density region */}
                <Area
                  type="monotone"
                  dataKey="density"
                  stroke="#ef4444"
                  strokeWidth={0}
                  fill="url(#cvarGradient)"
                />

                {/* Vertical VaR Barrier Reference Line */}
                <ReferenceLine 
                  x={bellCurveData.varLimitPct} 
                  stroke="#f97316" 
                  strokeWidth={2}
                  strokeDasharray="4 3" 
                  label={{ 
                    value: `VaR Threshold (${bellCurveData.varLimitPct.toFixed(1)}%)`, 
                    fill: "#f97316", 
                    fontSize: 8.5, 
                    fontFamily: "monospace",
                    position: "top" 
                  }} 
                />

                {/* Custom Dotted Alert CVaR Reference Line */}
                {isAlertEnabled && (
                  <ReferenceLine 
                    x={-cvarThreshold} 
                    stroke="#f87171" 
                    strokeWidth={1.5}
                    strokeDasharray="3 3" 
                    label={{ 
                      value: `Alert Limit (-${cvarThreshold.toFixed(1)}%)`, 
                      fill: "#f87171", 
                      fontSize: 8.2, 
                      fontFamily: "monospace",
                      position: "bottom" 
                    }} 
                  />
                )}

                {/* Mean expected return baseline */}
                <ReferenceLine 
                  x={bellCurveData.mu} 
                  stroke="#ffffff" 
                  strokeOpacity={0.25} 
                  strokeWidth={1}
                  label={{ 
                    value: `Expected Return (${bellCurveData.mu.toFixed(2)}%)`, 
                    fill: "rgba(255,255,255,0.4)", 
                    fontSize: 8, 
                    fontFamily: "monospace",
                    position: "insideTop" 
                  }} 
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Right educational briefing */}
        <div className="lg:col-span-4 bg-black/25 border border-white/5 p-4 rounded-xl flex flex-col justify-between space-y-4 text-xs font-sans">
          <div className="space-y-3.5">
            <span className="text-[10px] font-bold text-white/45 uppercase tracking-wider block font-mono">
              Quantitative Explanation
            </span>

            <div className="space-y-3 text-white/70 leading-relaxed text-[11px]">
              <div>
                <strong className="text-amber-400 block font-mono text-[9.5px] uppercase font-bold tracking-wider">Value at Risk (VaR)</strong>
                An established risk benchmark defining the maximum expected drawdown your capital will experience over {horizonDays === 252 ? "yearly" : `${horizonDays}-day`} spans under conventional markets, bounded by {confidenceLevel}% probability.
              </div>

              <div>
                <strong className="text-red-400 block font-mono text-[9.5px] uppercase font-bold tracking-wider">Conditional VaR (CVaR)</strong>
                Also known as Expected Shortfall (ES). When losses transcend the VaR limit (occupying the worst {(100 - confidenceLevel).toFixed(1)}% scenarios), CVaR states the average value of those extreme tail losses combined.
              </div>

              <div>
                <strong className="text-cyan-400 block font-mono text-[9.5px] uppercase font-bold tracking-wider">Historical Volatility Feed</strong>
                Calculations are powered dynamically by each asset's historical covariances and MPT-optimized matching weights. Altcoins and high leverage widen the curve; government bonds flatten it.
              </div>
            </div>
          </div>

          <div className="bg-rose-500/5 p-3 rounded-xl border border-rose-500/10 space-y-1.5 mt-auto">
            <span className="text-[10px] font-bold text-rose-400 uppercase tracking-widest font-mono flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              Risk Mitigation Tip
            </span>
            <p className="text-[10px] text-white/45 leading-relaxed">
              If the CVaR exceeds your risk budget, re-allocate weights into lower beta elements like <strong>Govt Bonds (TLT)</strong> to contract standard deviation variables actively.
            </p>
          </div>
        </div>

      </div>

    </div>
  );
}
