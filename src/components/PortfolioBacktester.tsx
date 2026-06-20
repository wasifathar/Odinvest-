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
  Area,
  XAxis, 
  YAxis, 
  Tooltip, 
  CartesianGrid, 
  Legend, 
  ReferenceLine 
} from "recharts";
import { 
  Play, 
  Calendar, 
  TrendingUp, 
  TrendingDown, 
  AlertTriangle, 
  Zap, 
  Activity, 
  RefreshCw, 
  CheckCircle2,
  Info
} from "lucide-react";

interface PortfolioBacktesterProps {
  assets: PortfolioAsset[];
}

interface BacktestResults {
  range: string;
  tickers: string[];
  weights: number[];
  datesRange: [string, string];
  isSimulatedRun: boolean;
  metrics: {
    totalReturnPct: number;
    annualizedReturnPct: number;
    annualizedVolPct: number;
    maxDrawdownPct: number;
    sharpeRatio: number;
  };
  history: Array<{
    date: string;
    portfolioValue: number;
    portfolioDrawdown: number;
    assets: { [ticker: string]: number };
  }>;
}

export default function PortfolioBacktester({ assets }: PortfolioBacktesterProps) {
  const [range, setRange] = useState<string>("1y");
  const [loading, setLoading] = useState<boolean>(false);
  const [results, setResults] = useState<BacktestResults | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rollingWindow, setRollingWindow] = useState<string>("30");
  const [riskFreeForSharpe, setRiskFreeForSharpe] = useState<number>(4.0);

  // Derive asset mapping to quickly find colors & details in the UI
  const assetMap = useMemo(() => {
    const map: { [ticker: string]: PortfolioAsset } = {};
    assets.forEach((asset) => {
      if (asset.ticker) {
        map[asset.ticker.toUpperCase()] = asset;
      }
    });
    return map;
  }, [assets]);

  // Construct standard parameters for fetching / simulating backtest on the backend
  const backtestTickers = useMemo(() => {
    return assets
      .map(a => (a.ticker || a.name.slice(0, 4)).trim().toUpperCase())
      .filter(Boolean);
  }, [assets]);

  const backtestWeights = useMemo(() => {
    return assets.map(a => a.weight);
  }, [assets]);

  const runHistoricalBacktest = async () => {
    if (backtestTickers.length === 0) {
      setError("Please ensure assets have valid ticker symbols configured first.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const tickersCsv = backtestTickers.join(",");
      const weightsCsv = backtestWeights.join(",");
      
      const response = await fetch(
        `/api/portfolio-backtest?tickers=${encodeURIComponent(tickersCsv)}&weights=${encodeURIComponent(weightsCsv)}&range=${range}`
      );

      if (!response.ok) {
        const errJson = await response.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP error ${response.status}`);
      }

      const data: BacktestResults = await response.json();
      setResults(data);
    } catch (err: any) {
      console.error(err);
      setError(`Backtest execution failed: ${err.message || "Unknown error occurred"}`);
    } finally {
      setLoading(false);
    }
  };

  // Run automatically on first launch or when assets config / weights undergo modifications
  useEffect(() => {
    runHistoricalBacktest();
  }, [backtestTickers, backtestWeights, range]);

  // Format Recharts data for easier visualization mapping
  const chartData = useMemo(() => {
    if (!results) return [];
    return results.history.map((row) => {
      const formatted: any = {
        date: row.date,
        "Portfolio Return (%)": parseFloat((row.portfolioValue - 100).toFixed(2)),
        "Portfolio Drawdown (%)": parseFloat((-row.portfolioDrawdown).toFixed(2)),
      };
      
      // Map other assets individual cumulative returns
      Object.entries(row.assets).forEach(([ticker, val]) => {
        formatted[`${ticker} Return (%)`] = parseFloat(((val as number) - 100).toFixed(2));
      });

      return formatted;
    });
  }, [results]);

  // Rolling Sharpe Ratio and stats computations over a sliding window
  const rollingSharpeData = useMemo(() => {
    if (!results || results.history.length < 10) return [];
    const W = parseInt(rollingWindow);
    const history = results.history;
    const data: any[] = [];

    // Compute daily returns for the portfolio first:
    const portfolioReturns: number[] = [0];
    for (let i = 1; i < history.length; i++) {
      const prev = history[i - 1].portfolioValue;
      const curr = history[i].portfolioValue;
      const ret = prev > 0 ? (curr - prev) / prev : 0;
      portfolioReturns.push(ret);
    }

    const rfDecimal = riskFreeForSharpe / 100;

    // Slide window W across daily return samples
    for (let i = W; i < history.length; i++) {
      const windowSlice = portfolioReturns.slice(i - W + 1, i + 1);
      
      const meanDaily = windowSlice.reduce((sum, r) => sum + r, 0) / W;
      
      let sumSqDiff = 0;
      for (let j = 0; j < W; j++) {
        const diff = windowSlice[j] - meanDaily;
        sumSqDiff += diff * diff;
      }
      const dailyVar = W > 1 ? sumSqDiff / (W - 1) : 0;
      const dailyVol = Math.sqrt(dailyVar);

      const annReturn = meanDaily * 252;
      const annVol = dailyVol * Math.sqrt(252);

      let sharpe = 0;
      if (annVol > 0.0001) {
        sharpe = (annReturn - rfDecimal) / annVol;
      }

      // Cap to keep visualizations tidy
      if (sharpe > 10) sharpe = 10;
      if (sharpe < -10) sharpe = -10;

      data.push({
        date: history[i].date,
        "Rolling Sharpe Ratio": parseFloat(sharpe.toFixed(3)),
        "Ann. Return (%)": parseFloat((annReturn * 100).toFixed(2)),
        "Ann. Vol (%)": parseFloat((annVol * 100).toFixed(2)),
      });
    }

    return data;
  }, [results, rollingWindow, riskFreeForSharpe]);

  const rollingStats = useMemo(() => {
    if (rollingSharpeData.length === 0) return null;
    const values = rollingSharpeData.map(d => d["Rolling Sharpe Ratio"]);
    const max = Math.max(...values);
    const min = Math.min(...values);
    const sum = values.reduce((acc, v) => acc + v, 0);
    const avg = sum / values.length;
    const current = values[values.length - 1];

    return {
      max,
      min,
      avg,
      current
    };
  }, [rollingSharpeData]);

  // Visual labels for checkboxes or custom tickers
  const performanceStatus = useMemo(() => {
    if (!results) return null;
    const m = results.metrics;
    if (m.sharpeRatio >= 1.4) {
      return { label: "Excellent Risk-Adjusted", color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/25" };
    } else if (m.sharpeRatio >= 0.8) {
      return { label: "Standard Balanced", color: "text-cyan-400 bg-cyan-500/10 border-cyan-500/25" };
    } else if (m.sharpeRatio > 0.3) {
      return { label: "Risk Moderate", color: "text-yellow-500 bg-yellow-500/10 border-yellow-500/25" };
    } else {
      return { label: "Sub-optimal Sharpe Indicator", color: "text-rose-400 bg-rose-500/10 border-rose-500/25" };
    }
  }, [results]);

  return (
    <div className="bg-[#0f0f0f] border border-white/10 rounded-xl p-5 space-y-5" id="portfolio-backtest-analyzer">
      
      {/* Header Panel */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-white/5 pb-4">
        <div>
          <h4 className="text-xs font-bold text-yellow-500 uppercase tracking-widest font-mono flex items-center gap-1.5">
            <Activity className="w-4 h-4 animate-pulse" />
            Historical Portfolio Backtester
          </h4>
          <p className="text-[11px] text-white/45 mt-1">
            Simulate realistic cumulative returns, leverage levels, and peak drawdown stress boundaries over real market histories.
          </p>
        </div>

        {/* Timeframe Controls & Action */}
        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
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
                    ? "bg-yellow-500 text-black" 
                    : "text-white/60 hover:text-white"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={runHistoricalBacktest}
            disabled={loading}
            className="flex-1 md:flex-none px-4 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 text-white font-bold text-[10px] uppercase font-mono tracking-wider rounded-lg transition active:scale-95 flex items-center justify-center gap-1.5"
          >
            {loading ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-yellow-400" />
            ) : (
              <Play className="w-3.5 h-3.5 text-yellow-500 fill-yellow-500" />
            )}
            Re-run Sandbox
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-rose-500/10 border border-rose-500/20 p-3.5 rounded-lg flex items-start gap-2.5 text-xs text-rose-400">
          <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Primary KPI Metrics Row */}
      {results && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {/* Total Cumulative Return */}
          <div className="bg-black/40 border border-white/5 p-3 rounded-xl space-y-1">
            <span className="text-[9px] font-bold text-white/30 uppercase font-mono block">Total Cumulative Return</span>
            <div className="flex items-baseline gap-1">
              <span className={`text-lg font-mono font-extrabold ${results.metrics.totalReturnPct >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                {results.metrics.totalReturnPct >= 0 ? "+" : ""}{results.metrics.totalReturnPct}%
              </span>
              {results.metrics.totalReturnPct >= 0 ? (
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
              )}
            </div>
            <p className="text-[9px] text-white/35">Base wealth: $100 &rarr; ${(100 + results.metrics.totalReturnPct).toFixed(2)}</p>
          </div>

          {/* Annualized CAGR */}
          <div className="bg-black/40 border border-white/5 p-3 rounded-xl space-y-1">
            <span className="text-[9px] font-bold text-white/30 uppercase font-mono block">Annualized CAGR</span>
            <div className="text-lg font-mono font-extrabold text-white">
              {results.metrics.annualizedReturnPct >= 0 ? "+" : ""}{results.metrics.annualizedReturnPct}%
            </div>
            <p className="text-[9px] text-white/35">Compounded average progress</p>
          </div>

          {/* Annualized Volatility */}
          <div className="bg-black/40 border border-white/5 p-3 rounded-xl space-y-1">
            <span className="text-[9px] font-bold text-white/30 uppercase font-mono block">Secular Volatility</span>
            <div className="text-lg font-mono font-extrabold text-cyan-400">
              {results.metrics.annualizedVolPct}%
            </div>
            <p className="text-[9px] text-white/35">Standard deviation (annualized)</p>
          </div>

          {/* Max Pain Drawdown */}
          <div className="bg-black/40 border border-white/5 p-3 rounded-xl space-y-1">
            <span className="text-[9px] font-bold text-white/30 uppercase font-mono block">Max Peak Drawdown</span>
            <div className="text-lg font-mono font-extrabold text-rose-400">
              -{results.metrics.maxDrawdownPct}%
            </div>
            <p className="text-[9px] text-white/35">Worst peak-to-trough decline</p>
          </div>

          {/* Sharpe Ratio */}
          <div className="bg-black/40 border border-white/5 p-3 rounded-xl col-span-2 md:col-span-1 flex flex-col justify-between space-y-1">
            <div>
              <span className="text-[9px] font-bold text-white/30 uppercase font-mono block">Sharpe Efficiency Ratio</span>
              <div className="text-lg font-mono font-extrabold text-yellow-500">
                {results.metrics.sharpeRatio.toFixed(2)}
              </div>
            </div>
            {performanceStatus && (
              <span className={`text-[8.5px] px-1.5 py-0.5 rounded border text-center font-bold font-mono tracking-tight ${performanceStatus.color}`}>
                {performanceStatus.label}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Main Charts Block */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Cumulative performance chart */}
        <div className="xl:col-span-12 bg-black/25 border border-white/5 p-4 rounded-xl space-y-3">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
            <div>
              <h5 className="text-[11px] font-bold text-white uppercase tracking-wider font-mono">
                Comparative Growth Path (%)
              </h5>
              <p className="text-[10px] text-white/40">Wealth growth trajectories starting from normalized baseline (0.0%).</p>
            </div>
            
            {results?.isSimulatedRun && (
              <span className="text-[8.5px] font-mono text-cyan-400 bg-cyan-500/10 border border-cyan-500/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                <Zap className="w-3 h-3 text-cyan-400 animate-pulse" /> Stochastic Simulated Safe-path
              </span>
            )}
          </div>

          {loading ? (
            <div className="h-[420px] flex flex-col items-center justify-center gap-2">
              <RefreshCw className="w-8 h-8 text-yellow-500 animate-spin" />
              <span className="text-xs text-white/40 font-mono">Fetching historical curves & compiling aligned weights...</span>
            </div>
          ) : results ? (
            <div className="h-[420px] w-full text-[10px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                  <XAxis 
                    dataKey="date" 
                    stroke="rgba(255,255,255,0.3)" 
                    tickFormatter={(str) => {
                      // format date nicely e.g. "Jun 25"
                      try {
                        const parts = str.split("-");
                        if (parts.length >= 3) {
                          const dateObj = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
                          return dateObj.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
                        }
                      } catch {}
                      return str;
                    }}
                  />
                  <YAxis stroke="rgba(255,255,255,0.3)" unit="%" />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#09090b", borderColor: "rgba(255,255,255,0.15)", borderRadius: "8px" }}
                    labelStyle={{ fontStyle: "monospace", color: "rgba(255,255,255,0.4)" }}
                  />
                  <Legend verticalAlign="top" iconType="circle" wrapperStyle={{ paddingBottom: "10px" }} />
                  
                  {/* Portfolio Main Line */}
                  <Line 
                    type="monotone" 
                    dataKey="Portfolio Return (%)" 
                    stroke="#eab308" 
                    strokeWidth={3} 
                    dot={false}
                    name="Optimized Portfolio (Composed)" 
                    activeDot={{ r: 6 }}
                  />

                  {/* Other standalone assets */}
                  {results.tickers.map((ticker) => {
                    const matchedAsset = assetMap[ticker];
                    const color = matchedAsset ? matchedAsset.color : "#6b7280";
                    return (
                      <Line
                        key={ticker}
                        type="monotone"
                        dataKey={`${ticker} Return (%)`}
                        stroke={color}
                        strokeWidth={1}
                        strokeOpacity={0.65}
                        dot={false}
                        name={`${ticker} Individual`}
                      />
                    );
                  })}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[420px] flex items-center justify-center text-xs text-white/30 italic">
              Run simulator sandbox to render comparative graphs
            </div>
          )}
        </div>

        {/* Drawdowns / Pain Area Chart */}
        <div className="xl:col-span-12 bg-black/25 border border-white/5 p-4 rounded-xl space-y-3">
          <div>
            <h5 className="text-[11px] font-bold text-rose-500 uppercase tracking-wider font-mono">
              Underwater Drawdown Profile
            </h5>
            <p className="text-[10px] text-white/40">Portfolio peak displacement levels experienced over time.</p>
          </div>

          {loading ? (
            <div className="h-[220px] flex items-center justify-center">
              <RefreshCw className="w-6 h-6 text-rose-500 animate-spin" />
            </div>
          ) : results ? (
            <div className="h-[220px] w-full text-[10px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData} margin={{ top: 10, right: 10, left: -25, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                  <XAxis 
                    dataKey="date" 
                    stroke="rgba(255,255,255,0.3)" 
                    tickFormatter={(str) => {
                      try {
                        const parts = str.split("-");
                        if (parts.length >= 3) {
                          const dateObj = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
                          return dateObj.toLocaleDateString("en-US", { month: "short" });
                        }
                      } catch {}
                      return str;
                    }}
                  />
                  <YAxis stroke="rgba(255,255,255,0.3)" unit="%" domain={[-100, 0]} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#09090b", borderColor: "rgba(255,255,255,0.15)", borderRadius: "8px" }}
                    labelStyle={{ fontStyle: "monospace", color: "rgba(255,255,255,0.4)" }}
                  />
                  
                  {/* Underwater drawdown profile */}
                  <Area
                    type="monotone"
                    dataKey="Portfolio Drawdown (%)"
                    stroke="#f43f5e"
                    fill="rgba(244, 63, 94, 0.15)"
                    name="Drawdown Profile"
                  />
                  <ReferenceLine y={0} stroke="rgba(255, 255, 255, 0.4)" strokeDasharray="3 3" />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[220px] flex items-center justify-center text-xs text-white/30 italic">
              Run simulator sandbox to view drawdown profiles
            </div>
          )}
        </div>
      </div>

      {/* Rolling Sharpe Ratio Chart Block */}
      {results && (
        <div className="bg-[#0f0f11] border border-white/10 rounded-xl p-5 space-y-4" id="rolling-sharpe-ratio-section">
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
            <div>
              <h5 className="text-[11px] font-bold text-yellow-500 uppercase tracking-widest font-mono flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-yellow-500 shrink-0 animate-pulse" />
                Rolling Sharpe Ratio & Performance Regimes
              </h5>
              <p className="text-[10px] text-white/45">
                Track how risk-adjusted model efficiency shifts over a moving window through volatile market cycles and regime changes.
              </p>
            </div>

            {/* Interactive parameters block */}
            <div className="flex flex-wrap items-center gap-4 w-full lg:w-auto">
              {/* Sliding Window Size Selector */}
              <div className="space-y-1">
                <span className="text-[8.5px] uppercase font-mono font-bold text-white/30 block">Rolling Window</span>
                <div className="flex bg-black border border-white/10 p-1 rounded-lg">
                  {[
                    { id: "15", label: "15D" },
                    { id: "30", label: "30D" },
                    { id: "60", label: "60D" },
                    { id: "90", label: "90D" },
                  ].map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setRollingWindow(w.id)}
                      className={`px-3 py-1 text-[9px] uppercase font-mono font-bold rounded-md transition cursor-pointer ${
                        rollingWindow === w.id 
                          ? "bg-yellow-500 text-black font-extrabold" 
                          : "text-white/60 hover:text-white"
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sharpe Risk-Free Rate Slider */}
              <div className="space-y-1 w-full sm:w-auto min-w-[140px]">
                <div className="flex justify-between items-center text-[8.5px] uppercase font-mono font-bold text-white/30">
                  <span>RF Rate ($R_f$)</span>
                  <span className="text-yellow-500 font-extrabold">{riskFreeForSharpe.toFixed(1)}%</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min="0.0"
                    max="8.0"
                    step="0.1"
                    value={riskFreeForSharpe}
                    onChange={(e) => setRiskFreeForSharpe(parseFloat(e.target.value))}
                    className="w-full h-1 bg-white/10 rounded appearance-none cursor-ew-resize accent-yellow-500"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Statistics Grid */}
          {rollingStats && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-black/45 p-3.5 rounded-xl border border-white/5 font-mono text-[10px]">
              <div>
                <span className="text-white/35 text-[8.5px] block uppercase font-bold tracking-wider">Current Period Sharpe</span>
                <span className={`text-base font-extrabold block ${rollingStats.current >= 1.0 ? 'text-emerald-400' : rollingStats.current >= 0.4 ? 'text-cyan-400' : 'text-rose-400'}`}>
                  {rollingStats.current.toFixed(2)}
                </span>
                <span className="text-[8.5px] font-sans text-white/30 block mt-0.5 leading-tight">Latest rolling window efficiency score.</span>
              </div>
              <div>
                <span className="text-white/35 text-[8.5px] block uppercase font-bold tracking-wider">Historical Average</span>
                <span className="text-white text-base font-extrabold block">{rollingStats.avg.toFixed(2)}</span>
                <span className="text-[8.5px] font-sans text-white/30 block mt-0.5 leading-tight">Secular mid-point risk-return ratio.</span>
              </div>
              <div>
                <span className="text-white/35 text-[8.5px] block uppercase font-bold tracking-wider">Historical Peak Sharpe</span>
                <span className="text-emerald-400 text-base font-extrabold block">+{rollingStats.max.toFixed(2)}</span>
                <span className="text-[8.5px] font-sans text-white/30 block mt-0.5 leading-tight">Maximum return per unit volatility.</span>
              </div>
              <div>
                <span className="text-white/35 text-[8.5px] block uppercase font-bold tracking-wider">Historical Trough Sharpe</span>
                <span className={`text-base font-extrabold block ${rollingStats.min < 0 ? "text-rose-400" : "text-white"}`}>
                  {rollingStats.min.toFixed(2)}
                </span>
                <span className="text-[8.5px] font-sans text-white/30 block mt-0.5 leading-tight">Minimum risk reward during cycles.</span>
              </div>
            </div>
          )}

          {/* Dynamic Rolling Sharpe Line Chart */}
          {loading ? (
            <div className="h-[200px] flex items-center justify-center">
              <RefreshCw className="w-6 h-6 text-yellow-500 animate-spin" />
            </div>
          ) : rollingSharpeData.length > 0 ? (
            <div className="h-[220px] w-full text-[10px]">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={rollingSharpeData} margin={{ top: 10, right: 10, left: -25, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" />
                  <XAxis 
                    dataKey="date" 
                    stroke="rgba(255,255,255,0.3)" 
                    tickFormatter={(str) => {
                      try {
                        const parts = str.split("-");
                        if (parts.length >= 3) {
                          const dateObj = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]));
                          return dateObj.toLocaleDateString("en-US", { month: "short" });
                        }
                      } catch {}
                      return str;
                    }}
                  />
                  <YAxis stroke="rgba(255,255,255,0.3)" />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#09090b", borderColor: "rgba(255,255,255,0.15)", borderRadius: "8px" }}
                    labelStyle={{ fontStyle: "monospace", color: "rgba(255,255,255,0.4)" }}
                  />
                  <Legend verticalAlign="top" iconType="circle" wrapperStyle={{ paddingBottom: "10px" }} />
                  
                  <Line 
                    type="monotone" 
                    dataKey="Rolling Sharpe Ratio" 
                    stroke="#eab308" 
                    strokeWidth={2.5} 
                    dot={false}
                    name={`Rolling ${rollingWindow}-Day Sharpe Ratio (Portfolio)`}
                    activeDot={{ r: 5 }}
                    className="drop-shadow-[0_0_8px_rgba(234,179,8,0.25)]"
                  />
                  
                  {/* Baseline indicator markers */}
                  <ReferenceLine y={1.0} stroke="rgba(16, 185, 129, 0.4)" strokeDasharray="3 3" label={{ value: "Excellent (1.0)", fill: "rgba(16, 185, 129, 0.45)", position: "right", fontSize: 8 }} />
                  <ReferenceLine y={0} stroke="rgba(255, 255, 255, 0.3)" strokeWidth={1} label={{ value: "Break-even (0)", fill: "rgba(255,255,255,0.3)", position: "right", fontSize: 8 }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-[200px] flex items-center justify-center text-xs text-white/30 italic">
              Insufficient historical coordinates to calculate rolling Sharpe window.
            </div>
          )}
        </div>
      )}

      {/* Backtest Intel Commentary panel */}
      {results && (
        <div className="bg-yellow-500/5 hover:bg-yellow-500/10 transition p-4 border border-yellow-500/10 rounded-xl flex flex-col md:flex-row items-start gap-3.5">
          <div className="bg-yellow-500/10 p-2 rounded-lg text-yellow-500 flex-shrink-0">
            <Info className="w-5 h-5" />
          </div>
          <div className="space-y-1.5 text-xs">
            <span className="font-bold text-white uppercase tracking-wider font-mono text-[10px] block">
              Backtest Performance Commentary
            </span>
            <div className="text-white/70 leading-relaxed font-sans space-y-2">
              <p>
                An initial capital allotment of <strong className="text-white font-mono">$10,000</strong> invested into the current allocation ratio on{" "}
                <strong className="text-yellow-400 font-mono">{results.datesRange[0]}</strong> grew to{" "}
                <strong className="text-white font-mono">${(10000 * (1 + results.metrics.totalReturnPct / 100)).toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong>{" "}
                by <strong className="text-yellow-400 font-mono">{results.datesRange[1]}</strong>.
              </p>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                {/* Diversification evaluation */}
                <div className="space-y-1 bg-black/35 p-2.5 rounded border border-white/5">
                  <span className="text-[9.5px] font-bold text-yellow-500/80 uppercase font-mono block">Diversification Quality</span>
                  <p className="text-[10px] text-white/50">
                    {results.metrics.annualizedVolPct < 15 ? (
                      "Your secular volatility stands in the low risk tier (< 15%). Asset correlations are balancing successfully, reducing portfolio shock dispersion."
                    ) : results.metrics.annualizedVolPct < 28 ? (
                      "Your secular volatility presents standard equity risk (15% - 28%). Diversification buffers co-movement drawdowns, but cyclical shocks remain noticeable."
                    ) : (
                      "Your secular volatility reflects hyper-intensive price swings (> 28%). High density in altcoins is overbearing defensive bonds allocations."
                    )}
                  </p>
                </div>

                {/* Drawdown risk limit evaluation */}
                <div className="space-y-1 bg-black/35 p-2.5 rounded border border-white/5">
                  <span className="text-[9.5px] font-bold text-rose-400/80 uppercase font-mono block">Drawdown Resilience</span>
                  <p className="text-[10px] text-white/50">
                    {results.metrics.maxDrawdownPct < 8 ? (
                      "Max drawdown limits are exceptionally secure (< 8%). Highly insulated protective behavior against secular market downturns."
                    ) : results.metrics.maxDrawdownPct < 18 ? (
                      "Max drawdown limits are moderate (8% - 18%). Standard market fluctuations could lead to brief psychological discomfort during cycle extremes."
                    ) : (
                      "Max drawdown indicators suggest aggressive exposure (> 18%). High drawdown thresholds require strong long-term conviction to withstand potential capital freezes."
                    )}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
