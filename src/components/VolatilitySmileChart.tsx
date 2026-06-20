/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo } from "react";
import { 
  TrendingUp, 
  RefreshCw, 
  HelpCircle, 
  Calendar, 
  BarChart, 
  Percent, 
  Eye, 
  ArrowRight,
  ShieldCheck,
  Award
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend, ReferenceLine } from "recharts";

interface OptionItem {
  strike: number;
  lastPrice: number;
  bid: number;
  ask: number;
  impliedVolatility: number;
  volume: number;
  openInterest: number;
}

interface VolatilitySmileChartProps {
  ticker: string;
}

export default function VolatilitySmileChart({ ticker }: VolatilitySmileChartProps) {
  const [selectedExpiration, setSelectedExpiration] = useState<number | null>(null);
  const [expirationDates, setExpirationDates] = useState<number[]>([]);
  const [underlyingPrice, setUnderlyingPrice] = useState<number>(100);
  const [calls, setCalls] = useState<OptionItem[]>([]);
  const [puts, setPuts] = useState<OptionItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [plotType, setPlotType] = useState<"calls" | "cuts" | "both">("both");
  const [activeTab, setActiveTab] = useState<"chart" | "table">("chart");
  const [isFallback, setIsFallback] = useState<boolean>(false);

  // Fetch Option Chain data
  const fetchOptionChain = async (exp: number | null = null) => {
    if (!ticker) return;
    setIsLoading(true);
    setError(null);
    try {
      let url = `/api/options-chain?ticker=${encodeURIComponent(ticker)}`;
      if (exp) {
        url += `&expiration=${exp}`;
      }
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`Failed to load option chain for: ${ticker}`);
      }
      const data = await response.json();
      setUnderlyingPrice(data.underlyingPrice || 100);
      setExpirationDates(data.expirationDates || []);
      setCalls(data.calls || []);
      setPuts(data.puts || []);
      setIsFallback(!!data.isFallback);
      
      if (!exp && data.selectedExpiration) {
        setSelectedExpiration(data.selectedExpiration);
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Unable to acquire options records.");
    } finally {
      setIsLoading(false);
    }
  };

  // Re-fetch when ticker or selected expiration shifts
  useEffect(() => {
    fetchOptionChain(null);
  }, [ticker]);

  const handleExpirationChange = (expSec: number) => {
    setSelectedExpiration(expSec);
    fetchOptionChain(expSec);
  };

  // Format Unix timestamp into clean readable dates
  const formatDate = (unixSeconds: number) => {
    const d = new Date(unixSeconds * 1000);
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC"
    });
  };

  // Prepare combined data for Recharts Volatility Smile plotting
  const smileChartData = useMemo(() => {
    // We want to map each strike to its respective Call IV and Put IV
    const strikeMap = new Map<number, { strike: number; callIV?: number; putIV?: number }>();
    
    calls.forEach((c) => {
      // Exclude extreme zeroes or absurd spikes for clean visualization limits
      if (c.impliedVolatility > 0.01 && c.impliedVolatility < 3.0) {
        const val = strikeMap.get(c.strike) || { strike: c.strike };
        strikeMap.set(c.strike, {
          ...val,
          callIV: c.impliedVolatility
        });
      }
    });

    puts.forEach((p) => {
      // Exclude extremes
      if (p.impliedVolatility > 0.01 && p.impliedVolatility < 3.0) {
        const val = strikeMap.get(p.strike) || { strike: p.strike };
        strikeMap.set(p.strike, {
          ...val,
          putIV: p.impliedVolatility
        });
      }
    });

    return Array.from(strikeMap.values()).sort((a, b) => a.strike - b.strike);
  }, [calls, puts]);

  // Identify At-the-Money options
  const atmMetrics = useMemo(() => {
    if (smileChartData.length === 0) return null;
    let closestStrike = smileChartData[0].strike;
    let minDiff = Math.abs(closestStrike - underlyingPrice);

    smileChartData.forEach((pt) => {
      const diff = Math.abs(pt.strike - underlyingPrice);
      if (diff < minDiff) {
        minDiff = diff;
        closestStrike = pt.strike;
      }
    });

    const matchPt = smileChartData.find((pt) => pt.strike === closestStrike);
    return {
      strike: closestStrike,
      callIV: matchPt?.callIV || 0.22,
      putIV: matchPt?.putIV || 0.22
    };
  }, [smileChartData, underlyingPrice]);

  return (
    <div className="bg-[#0f0f0f] border border-white/10 rounded-xl p-5 space-y-5" id="bsm-volatility-smile-analyser">
      
      {/* Widget Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/5 pb-4">
        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-white uppercase tracking-widest flex items-center gap-1.5 font-sans">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            Live Volatility Smile & Option Chain Analyser
          </h3>
          <p className="text-[11px] text-white/40">
            Mapping the implied volatility smirk: higher protection premiums on downside protective puts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Expiration date selective controller */}
          {expirationDates.length > 0 && selectedExpiration && (
            <div className="flex items-center gap-1.5 bg-black/40 border border-white/10 rounded px-2.5 py-1 text-xs">
              <Calendar className="w-3.5 h-3.5 text-cyan-400" />
              <select
                value={selectedExpiration || ""}
                onChange={(e) => handleExpirationChange(parseInt(e.target.value))}
                className="bg-transparent text-white font-mono font-bold text-[11px] focus:outline-none border-none cursor-pointer"
              >
                {expirationDates.map((expSec) => (
                  <option key={expSec} value={expSec} className="bg-[#0d0d0d] text-white text-[11px]">
                    {formatDate(expSec)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={() => fetchOptionChain(selectedExpiration)}
            disabled={isLoading}
            className="p-1 px-2.5 rounded text-[10px] uppercase font-mono tracking-wider font-bold text-white bg-white/5 hover:bg-white/10 active:scale-95 transition flex items-center gap-1 disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw className={`w-3 h-3 ${isLoading ? "animate-spin" : ""}`} />
            {isLoading ? "Syncing..." : "Sync Chain"}
          </button>
        </div>
      </div>

      {error ? (
        <div className="p-4 bg-red-500/5 border border-red-500/15 rounded-lg text-xs font-mono text-red-400 flex items-center gap-2">
          <HelpCircle className="w-4 h-4" />
          <span>Error loading: {error}</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          
          {/* Main Chart/Table Box */}
          <div className="xl:col-span-8 space-y-4">
            
            {/* Display selectors */}
            <div className="flex items-center justify-between bg-[#050505] p-1.5 rounded-lg border border-white/5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setActiveTab("chart")}
                  className={`px-3 py-1 text-[10px] font-mono uppercase tracking-wider rounded transition-all cursor-pointer ${activeTab === "chart" ? "bg-white/10 text-white font-bold" : "text-white/40 hover:text-white"}`}
                >
                  Smile Curve Plot
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("table")}
                  className={`px-3 py-1 text-[10px] font-mono uppercase tracking-wider rounded transition-all cursor-pointer ${activeTab === "table" ? "bg-white/10 text-white font-bold" : "text-white/40 hover:text-white"}`}
                >
                  Strike Chain Table
                </button>
              </div>

              {activeTab === "chart" && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPlotType("both")}
                    className={`px-2 py-0.5 text-[8.5px] font-mono uppercase tracking-tight rounded border transition ${plotType === "both" ? "bg-cyan-500/10 border-cyan-450/40 text-cyan-400" : "bg-transparent border-white/5 text-white/30 hover:text-white"}`}
                  >
                    Both
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlotType("calls")}
                    className={`px-2 py-0.5 text-[8.5px] font-mono uppercase tracking-tight rounded border transition ${plotType === "calls" ? "bg-[#10b981]/15 border-[#10b981]/30 text-emerald-400" : "bg-transparent border-white/5 text-white/30 hover:text-white"}`}
                  >
                    Calls Only
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlotType("cuts")}
                    className={`px-2 py-0.5 text-[8.5px] font-mono uppercase tracking-tight rounded border transition ${plotType === "cuts" ? "bg-[#a855f7]/15 border-[#a855f7]/30 text-purple-400" : "bg-transparent border-white/5 text-white/30 hover:text-white"}`}
                  >
                    Puts Only
                  </button>
                </div>
              )}
            </div>

            <AnimatePresence mode="wait">
              {activeTab === "chart" ? (
                <motion.div
                  key="smile-chart-tab"
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="bg-[#050505]/60 border border-white/5 rounded-xl p-4 space-y-2"
                >
                  <div className="flex justify-between items-center px-1 text-[9px] font-mono text-white/30">
                    <span>Y-Axis: Implied Volatility (σ)</span>
                    <span className="flex items-center gap-1.5 font-bold text-[10px] text-white">
                      Underlying Spot: <span className="text-emerald-400">${underlyingPrice.toFixed(2)}</span>
                    </span>
                  </div>

                  <div className="h-[230px] w-full" id="vol-smile-recharts-container">
                    {smileChartData.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart
                          data={smileChartData}
                          margin={{ top: 10, right: 10, left: -25, bottom: 5 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" vertical={false} />
                          <XAxis 
                            dataKey="strike" 
                            tick={{ fill: "rgba(255,255,255,0.3)", fontSize: 9 }}
                            tickFormatter={(v) => `$${v}`}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis 
                            tick={{ fill: "rgba(255,255,255,0.3)", fontSize: 9 }}
                            tickFormatter={(v) => `${(v * 100).toFixed(0)}%`}
                            domain={["auto", "auto"]}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: "#080808",
                              border: "1px solid rgba(255,255,255,0.1)",
                              borderRadius: "6px",
                              fontFamily: "monospace",
                              fontSize: "10px",
                            }}
                            labelFormatter={(label) => `Strike K: $${label}`}
                          />
                          <Legend wrapperStyle={{ fontSize: "9px", fontFamily: "monospace", marginTop: "5px" }} />
                          
                          {/* Underlying spot price vertical benchmark line */}
                          <ReferenceLine 
                            x={underlyingPrice} 
                            stroke="#10b981" 
                            strokeDasharray="4 4" 
                            strokeWidth={1}
                            label={{ value: `ATM Spot Price: $${underlyingPrice.toFixed(1)}`, fill: "#10b981", fontSize: 8, position: "top" }}
                          />

                          {(plotType === "both" || plotType === "calls") && (
                            <Line
                              type="monotone"
                              dataKey="callIV"
                              name="Call Implied Vol"
                              stroke="#06b6d4"
                              strokeWidth={2}
                              dot={{ stroke: "#06b6d4", strokeWidth: 1, r: 2 }}
                              activeDot={{ r: 4 }}
                            />
                          )}

                          {(plotType === "both" || plotType === "cuts") && (
                            <Line
                              type="monotone"
                              dataKey="putIV"
                              name="Put Implied Vol"
                              stroke="#a855f7"
                              strokeWidth={2}
                              dot={{ stroke: "#a855f7", strokeWidth: 1, r: 2 }}
                              activeDot={{ r: 4 }}
                            />
                          )}
                        </LineChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-[11px] font-mono text-white/20">
                        Insufficient active options on this expiration date to compute smile topology.
                      </div>
                    )}
                  </div>

                  <div className="flex justify-between items-center text-[9px] font-mono text-white/35 pt-1 border-t border-white/5">
                    <span>Source: {isFallback ? "Realistic Brownian Smile Model" : `Yahoo Option Chain for ${ticker}`}</span>
                    <span>Plotted points: {smileChartData.length}</span>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="smile-table-tab"
                  initial={{ opacity: 0, y: 3 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="bg-[#050505]/70 border border-white/5 rounded-xl overflow-hidden"
                >
                  <div className="overflow-x-auto max-h-[258px]">
                    <table className="w-full font-mono text-[9px] text-white/60 text-left">
                      <thead className="bg-[#0f0f0f] text-white/40 border-b border-white/5 text-[9px] select-none sticky top-0">
                        <tr>
                          <th className="p-2 border-r border-white/5">Call Vol (σ)</th>
                          <th className="p-2 border-r border-white/5 text-right">Call Bid/Ask</th>
                          <th className="p-2 text-center text-white bg-white/5 border-r border-white/5">Strike price</th>
                          <th className="p-2 border-r border-white/5">Put Bid/Ask</th>
                          <th className="p-2 text-right">Put Vol (σ)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {smileChartData.map((row, idx) => {
                          const callMatch = calls.find((c) => c.strike === row.strike);
                          const putMatch = puts.find((p) => p.strike === row.strike);
                          const isATM = Math.abs(row.strike - underlyingPrice) < (underlyingPrice * 0.035);

                          return (
                            <tr key={`strike-tr-${idx}`} className={`hover:bg-white/5 transition-colors ${isATM ? "bg-emerald-500/5 text-white font-bold" : ""}`}>
                              {/* Call IV */}
                              <td className="p-2 border-r border-white/5 text-[#06b6d4] font-bold">
                                {callMatch && callMatch.impliedVolatility > 0.01 
                                  ? `${(callMatch.impliedVolatility * 100).toFixed(1)}%` 
                                  : "—"}
                              </td>
                              {/* Call Bid/Ask */}
                              <td className="p-2 border-r border-white/5 text-right text-emerald-400">
                                {callMatch ? `${callMatch.bid.toFixed(2)} / ${callMatch.ask.toFixed(2)}` : "—"}
                              </td>
                              {/* Strike */}
                              <td className={`p-2 text-center border-r border-white/5 font-bold ${isATM ? "text-emerald-400" : "text-white"}`}>
                                ${row.strike.toFixed(2)}
                              </td>
                              {/* Put Bid/Ask */}
                              <td className="p-2 border-r border-white/5 text-rose-400">
                                {putMatch ? `${putMatch.bid.toFixed(2)} / ${putMatch.ask.toFixed(2)}` : "—"}
                              </td>
                              {/* Put IV */}
                              <td className="p-2 text-right text-[#a855f7] font-bold">
                                {putMatch && putMatch.impliedVolatility > 0.01 
                                  ? `${(putMatch.impliedVolatility * 100).toFixed(1)}%` 
                                  : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

          </div>

          {/* Right Side Info HUD & Metrics panel */}
          <div className="xl:col-span-4 space-y-4">
            
            {/* Implied Vol indicators metrics */}
            {atmMetrics && (
              <div className="bg-[#050505] border border-white/10 p-4 rounded-xl space-y-3.5">
                <span className="text-[10px] font-bold text-cyan-400 uppercase tracking-widest font-mono flex items-center gap-1">
                  <Percent className="w-3.5 h-3.5" />
                  Smile Metrics Desk
                </span>

                <div className="space-y-2 text-xs font-mono">
                  <div className="flex justify-between border-b border-white/5 pb-1.5">
                    <span className="text-white/40">ATM Strike:</span>
                    <span className="text-white font-bold">${atmMetrics.strike.toFixed(1)}</span>
                  </div>
                  <div className="flex justify-between border-b border-white/5 pb-1.5">
                    <span className="text-white/40">ATM Call Vol:</span>
                    <span className="text-cyan-400 font-extrabold">{(atmMetrics.callIV * 100).toFixed(1)}%</span>
                  </div>
                  <div className="flex justify-between border-b border-white/5 pb-1.5">
                    <span className="text-white/40">ATM Put Vol:</span>
                    <span className="text-purple-400 font-extrabold">{(atmMetrics.putIV * 100).toFixed(1)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-white/40">Volatility Skew:</span>
                    {smileChartData.length > 5 ? (
                      (() => {
                        const lowStrike = smileChartData[0];
                        const sVol = lowStrike.putIV || lowStrike.callIV || 0.25;
                        const diff = sVol - atmMetrics.putIV;
                        const skewName = diff > 0.05 ? "Heavy Smirk" : diff > 0.01 ? "Standard Skew" : "Flat";
                        return (
                          <div className="text-right">
                            <span className="text-emerald-400 font-bold block">{skewName}</span>
                            <span className="text-[8.5px] text-white/30 block">OTM Vol premium: +{(diff * 100).toFixed(1)}% pt</span>
                          </div>
                        );
                      })()
                    ) : (
                      <span className="text-white/35">Insufficient range</span>
                    )}
                  </div>
                </div>

                <div className="text-[9px] font-mono leading-relaxed bg-white/5 p-2 rounded text-white/30 border border-white/5">
                  <div className="text-emerald-400 font-semibold mb-0.5">Implied Risk Skew:</div>
                  OFTM Puts (lower strikes) generally command higher implied volatility. In index derivatives, this reflects a severe market demand for stock crash protection.
                </div>
              </div>
            )}

            {/* Educational content detailing smile physics */}
            <div className="bg-[#050505] p-3 border border-white/5 rounded-xl space-y-2.5">
              <span className="text-[10px] font-bold text-[#a855f7] uppercase tracking-wider font-mono flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                Smile Physics Advisor
              </span>
              <div className="text-[10px] font-sans leading-relaxed text-white/50 space-y-2">
                <p>
                  The Black-Scholes model assumes volatility (σ) is completely constant across all strike price barriers! Under this assumption, mapping strike against implied volatility would yield a flat line.
                </p>
                <div className="p-2 border-l-2 border-emerald-500 bg-white/5 text-[9px] font-mono text-white/60">
                  Flat Line assumption is false. Since the 1987 crash, options pricing has incorporated severe jump risk.
                </div>
                <p>
                  Because equity assets fall faster than they rise (leverage effect & investor fear), market participants bid up out-of-the-money puts. This leads to a skewed distribution where OTM options display much higher risk pricing than central ATM options, generating the **Volatility Smile / Smirk curve**.
                </p>
              </div>
            </div>

          </div>

        </div>
      )}

    </div>
  );
}
