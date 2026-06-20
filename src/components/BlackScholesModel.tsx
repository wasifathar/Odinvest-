/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo, useEffect } from "react";
import { calculateBlackScholes, calculateImpliedVolatility } from "../utils/quant";
import { BlackScholesInput } from "../types";
import { Info, HelpCircle, Search, RefreshCw, TrendingUp, Check, Zap, Eye, Calendar, FileDown, Bell, Trash2, Plus } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import VolatilitySurface3D from "./VolatilitySurface3D";
import ShockScenarioTool from "./ShockScenarioTool";
import VolatilitySmileChart from "./VolatilitySmileChart";
import OptionChainBrowser from "./OptionChainBrowser";
import MultiLegStrategyBuilder from "./MultiLegStrategyBuilder";
import { generatePDFReport } from "../utils/pdfGenerator";
import { Tooltip, FinancialDefinitions } from "./Tooltip";
import { ResponsiveContainer, ComposedChart, Line, XAxis, YAxis, Tooltip as ChartTooltip, CartesianGrid, Legend, ReferenceLine } from "recharts";

export default function BlackScholesModel() {
  // Option Parameters State
  const [params, setParams] = useState<BlackScholesInput>({
    spotPrice: 100,
    strikePrice: 100,
    timeToMaturity: 0.5, // 6 months
    riskFreeRate: 0.05,  // 5%
    volatility: 0.25,    // 25%
  });

  const [activeGreekView, setActiveGreekView] = useState<"price" | "delta" | "gamma" | "vega" | "theta">("price");

  // State for Implied Volatility (IV) Numerical Solver
  const [ivMarketPrice, setIvMarketPrice] = useState<string>("10.45");
  const [ivOptionType, setIvOptionType] = useState<"call" | "put">("call");

  // State for Live Ticker Feed integration
  const [tickerQuery, setTickerQuery] = useState<string>("AAPL");
  const [tickerLoading, setTickerLoading] = useState<boolean>(false);
  const [tickerError, setTickerError] = useState<string | null>(null);
  const [activeTickerData, setActiveTickerData] = useState<{
    ticker: string;
    currentPrice: number;
    volatility: number;
    expectedReturn: number;
    historyWithVol?: Array<{ date: string; price: number; rollingVol: number | null }>;
  } | null>(null);

  // States for 3D Volatility Surface Maturity Range Filter Slider
  const [minMaturitySurf, setMinMaturitySurf] = useState<number>(0.1);
  const [maxMaturitySurf, setMaxMaturitySurf] = useState<number>(2.5);

  // Volatility Alerts System State Definitions
  interface VolAlert {
    id: string;
    ticker: string;
    condition: "greater" | "less";
    threshold: number;
  }
  
  interface AlertLog {
    id: string;
    ticker: string;
    condition: "greater" | "less";
    threshold: number;
    actualVol: number;
    type: string;
    timestamp: string;
  }

  const [alerts, setAlerts] = useState<VolAlert[]>([
    { id: "1", ticker: "AAPL", condition: "greater", threshold: 20 },
    { id: "2", ticker: "TSLA", condition: "greater", threshold: 45 }
  ]);
  const [triggeredLogs, setTriggeredLogs] = useState<AlertLog[]>([]);
  const [showToast, setShowToast] = useState<AlertLog | null>(null);

  // Form states for adding threshold rule
  const [alertFormTicker, setAlertFormTicker] = useState<string>("AAPL");
  const [alertFormCond, setAlertFormCond] = useState<"greater" | "less">("greater");
  const [alertFormThreshold, setAlertFormThreshold] = useState<string>("30");

  const handleAddAlert = () => {
    if (!alertFormTicker.trim()) return;
    const thresh = parseFloat(alertFormThreshold);
    if (isNaN(thresh) || thresh <= 0) return;

    const newRule: VolAlert = {
      id: Date.now().toString(),
      ticker: alertFormTicker.trim().toUpperCase(),
      condition: alertFormCond,
      threshold: thresh
    };
    setAlerts((prev) => [...prev, newRule]);
    setAlertFormTicker("");
  };

  const handleRemoveAlert = (id: string) => {
    setAlerts((prev) => prev.filter((al) => al.id !== id));
  };

  const handleFetchTickerData = async () => {
    if (!tickerQuery.trim()) return;
    setTickerLoading(true);
    setTickerError(null);
    try {
      const resp = await fetch(`/api/ticker-data?ticker=${encodeURIComponent(tickerQuery.trim().toUpperCase())}`);
      if (!resp.ok) {
        const errorData = await resp.json().catch(() => ({}));
        throw new Error(errorData.error || `Failed to fetch ticker data (${resp.status})`);
      }
      const data = await resp.json();
      setActiveTickerData(data);
      
      // Update BSM parameters automatically
      setParams((prev) => ({
        ...prev,
        spotPrice: data.currentPrice,
        volatility: data.volatility,
        // Set strike price to be ATM (At-The-Money) to simplify option chain visualization
        strikePrice: Math.round(data.currentPrice),
      }));
    } catch (err: any) {
      console.error(err);
      setTickerError(err.message || "An error occurred while fetching ticker price.");
    } finally {
      setTickerLoading(false);
    }
  };

  const handleSelectOptionFromChain = (
    strike: number,
    expirationSec: number,
    volatility: number,
    spotPrice: number,
    optionType: "call" | "put",
    price: number
  ) => {
    const nowSec = Math.floor(Date.now() / 1000);
    const daysToMaturity = Math.max(1, (expirationSec - nowSec) / 86400);
    const computedT = parseFloat((daysToMaturity / 365).toFixed(4));

    setParams((prev) => ({
      ...prev,
      spotPrice,
      strikePrice: strike,
      timeToMaturity: computedT,
      volatility,
    }));

    setIvOptionType(optionType);
    setIvMarketPrice(price.toFixed(3));
  };

  // Real-time calculations
  const results = useMemo(() => {
    return calculateBlackScholes(params);
  }, [params]);

  // Derived Implied Volatility computed using a numerical Bisection approach
  const derivedIv = useMemo(() => {
    const priceNum = parseFloat(ivMarketPrice);
    if (isNaN(priceNum) || priceNum <= 0) return null;
    return calculateImpliedVolatility(
      params.spotPrice,
      params.strikePrice,
      params.timeToMaturity,
      params.riskFreeRate,
      priceNum,
      ivOptionType
    );
  }, [params.spotPrice, params.strikePrice, params.timeToMaturity, params.riskFreeRate, ivMarketPrice, ivOptionType]);

  // Automated Real-time Threshold Crossing Detection Evaluator
  useEffect(() => {
    const activeTicker = (activeTickerData?.ticker || tickerQuery || "AAPL").trim().toUpperCase();
    const newTriggers: AlertLog[] = [];
    
    alerts.forEach((rule) => {
      if (rule.ticker.toUpperCase() === activeTicker) {
        // 1. Evaluate Model Volatility (σ parameter in input)
        const modelVolPct = params.volatility * 100;
        const modelMatches = rule.condition === "greater" 
          ? modelVolPct > rule.threshold 
          : modelVolPct < rule.threshold;
          
        if (modelMatches) {
          newTriggers.push({
            id: `${rule.id}-model-${modelVolPct.toFixed(1)}`,
            ticker: rule.ticker,
            condition: rule.condition,
            threshold: rule.threshold,
            actualVol: modelVolPct,
            type: "Model Implied Vol",
            timestamp: new Date().toLocaleTimeString()
          });
        }

        // 2. Evaluate Live Asset Volatility (from yahoo feed)
        if (activeTickerData) {
          const assetVolPct = activeTickerData.volatility * 100;
          const assetMatches = rule.condition === "greater"
            ? assetVolPct > rule.threshold
            : assetVolPct < rule.threshold;
          if (assetMatches) {
            newTriggers.push({
              id: `${rule.id}-asset-${assetVolPct.toFixed(1)}`,
              ticker: rule.ticker,
              condition: rule.condition,
              threshold: rule.threshold,
              actualVol: assetVolPct,
              type: "Live Asset Vol",
              timestamp: new Date().toLocaleTimeString()
            });
          }
        }

        // 3. Evaluate Solver Derived Volatility (if calculated)
        if (derivedIv) {
          const derivedPct = derivedIv * 100;
          const derivedMatches = rule.condition === "greater"
            ? derivedPct > rule.threshold
            : derivedPct < rule.threshold;
          if (derivedMatches) {
            newTriggers.push({
              id: `${rule.id}-derived-${derivedPct.toFixed(1)}`,
              ticker: rule.ticker,
              condition: rule.condition,
              threshold: rule.threshold,
              actualVol: derivedPct,
              type: "Derived Solver IV",
              timestamp: new Date().toLocaleTimeString()
            });
          }
        }
      }
    });

    if (newTriggers.length > 0) {
      setTriggeredLogs((prev) => {
        const updated = [...prev];
        let hasNew = false;
        let latestNew: AlertLog | null = null;
        
        newTriggers.forEach((nt) => {
          const alreadyExists = prev.some(
            (log) => log.ticker === nt.ticker && 
                     log.type === nt.type && 
                     Math.abs(log.actualVol - nt.actualVol) < 0.05
          );
          if (!alreadyExists) {
            updated.unshift(nt);
            hasNew = true;
            latestNew = nt;
          }
        });

        if (latestNew && hasNew) {
          setShowToast(latestNew);
        }
        return updated.slice(0, 30);
      });
    }
  }, [params.volatility, activeTickerData, derivedIv, alerts]);

  // Generate Data for Charting (Spot Price vs. Premium/Greeks)
  // Re-calculates for underlying prices +/- 50% from the Strike
  const graphPoints = useMemo(() => {
    const points: Array<{
      spotPrice: number;
      callVal: number;
      putVal: number;
      callDelta: number;
      putDelta: number;
      gamma: number;
      vega: number;
      callTheta: number;
      putTheta: number;
    }> = [];

    const K = params.strikePrice;
    const startS = Math.max(10, K * 0.4);
    const endS = K * 1.6;
    const steps = 40;
    const stepSize = (endS - startS) / steps;

    for (let i = 0; i <= steps; i++) {
      const currentS = startS + i * stepSize;
      const calcResult = calculateBlackScholes({
        ...params,
        spotPrice: currentS,
      });

      points.push({
        spotPrice: currentS,
        callVal: calcResult.call.price,
        putVal: calcResult.put.price,
        callDelta: calcResult.call.delta,
        putDelta: calcResult.put.delta,
        gamma: calcResult.call.gamma,
        vega: calcResult.call.vega * 100, // Normalized normal vega
        callTheta: calcResult.call.theta * 365, // Annualized Theta for charting scale
        putTheta: calcResult.put.theta * 365,
      });
    }
    return points;
  }, [params]);

  // Handle Slider Changes
  const handleSliderChange = (key: keyof BlackScholesInput, value: number) => {
    setParams((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  // Handle PDF report generation
  const handleDownloadReport = () => {
    const S = params.spotPrice;
    const baseVol = params.volatility;
    const T = params.timeToMaturity;

    // Compute sample OTM Put premium volatility matching actual models
    const strikeOTM = S * 0.9;
    const logMoneyness = Math.log(strikeOTM / S);
    const skewFactor = -0.16 * (logMoneyness / (baseVol * Math.sqrt(T) + 0.05));
    const smileFactor = 0.35 * Math.pow(logMoneyness / (baseVol * Math.sqrt(T) + 0.05), 2);
    const termDecay = -0.015 * T;
    const otmPutIV = Math.max(0.08, Math.min(1.50, baseVol + (skewFactor + smileFactor) * Math.exp(-0.25 * T) + termDecay));

    const smileMetrics = {
      strike: strikeOTM,
      callIV: baseVol,
      putIV: baseVol,
      skewName: otmPutIV - baseVol > 0.04 ? "Severe Crash Skew" : otmPutIV - baseVol > 0.01 ? "Standard Risk Skew" : "Flat Skew Pattern",
      skewVal: otmPutIV - baseVol,
    };

    generatePDFReport({
      ticker: activeTickerData?.ticker || tickerQuery || "AAPL",
      params,
      results,
      smileMetrics
    });
  };

  // Setup Visual variables for SVG Line Chart
  const svgWidth = 500;
  const svgHeight = 260;
  const padding = 45;

  const chartLines = useMemo(() => {
    if (graphPoints.length === 0) return { callPath: "", putPath: "", xAxes: [], yTicks: [], labels: [] };

    // Get bounds based on active view
    let maxVal = 0;
    let minVal = 0;

    switch (activeGreekView) {
      case "price":
        maxVal = Math.max(...graphPoints.map((p) => Math.max(p.callVal, p.putVal)));
        minVal = 0;
        break;
      case "delta":
        maxVal = 1;
        minVal = -1;
        break;
      case "gamma":
        maxVal = Math.max(...graphPoints.map((p) => p.gamma)) * 1.1;
        minVal = 0;
        break;
      case "vega":
        maxVal = Math.max(...graphPoints.map((p) => p.vega)) * 1.1;
        minVal = 0;
        break;
      case "theta":
        maxVal = 0;
        minVal = Math.min(...graphPoints.map((p) => Math.min(p.callTheta, p.putTheta))) * 1.1;
        break;
    }

    const maxS = graphPoints[graphPoints.length - 1].spotPrice;
    const minS = graphPoints[0].spotPrice;

    // Projection helpers
    const getX = (spot: number) => padding + ((spot - minS) / (maxS - minS)) * (svgWidth - 2 * padding);
    const getY = (val: number) => {
      const range = maxVal - minVal || 0.0001;
      return svgHeight - padding - ((val - minVal) / range) * (svgHeight - 2 * padding);
    };

    let callPathPoints: string[] = [];
    let putPathPoints: string[] = [];

    graphPoints.forEach((pt) => {
      let callVal = 0;
      let putVal = 0;

      switch (activeGreekView) {
        case "price":
          callVal = pt.callVal;
          putVal = pt.putVal;
          break;
        case "delta":
          callVal = pt.callDelta;
          putVal = pt.putDelta;
          break;
        case "gamma":
          callVal = pt.gamma;
          putVal = pt.gamma; // Identical
          break;
        case "vega":
          callVal = pt.vega;
          putVal = pt.vega; // Identical
          break;
        case "theta":
          callVal = pt.callTheta;
          putVal = pt.putTheta;
          break;
      }

      callPathPoints.push(`${getX(pt.spotPrice).toFixed(1)},${getY(callVal).toFixed(1)}`);
      putPathPoints.push(`${getX(pt.spotPrice).toFixed(1)},${getY(putVal).toFixed(1)}`);
    });

    const triggerDoubleLine = activeGreekView === "price" || activeGreekView === "delta" || activeGreekView === "theta";

    const callPath = "M " + callPathPoints.join(" L ");
    const putPath = triggerDoubleLine ? "M " + putPathPoints.join(" L ") : "";

    // Axes Ticks
    const xTicks = [minS, params.strikePrice, maxS];
    const yTicks = [minVal, (minVal + maxVal) / 2, maxVal];

    return {
      callPath,
      putPath,
      getX,
      getY,
      xTicks,
      yTicks,
      triggerDoubleLine,
    };
  }, [graphPoints, activeGreekView, params.strikePrice]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" id="bsm-calculator-root">
      {/* Parameters Sidebar Panel */}
      <div className="lg:col-span-5 bg-[#0f0f0f] border border-white/10 rounded-xl p-5 flex flex-col justify-between">
        <div>
          <div className="space-y-1 mb-5">
            <h3 className="text-lg font-semibold text-white flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              Option Inputs
            </h3>
            <p className="text-xs text-white/40">Change underlying factors to recalculate option pricing and Greeks instantly.</p>
          </div>

          {/* Real-time Market Ticker Fetcher widget */}
          <div className="mb-5 p-3.5 bg-[#050505] rounded-xl border border-white/10 space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-[10px] font-bold text-white/50 uppercase tracking-widest block font-mono">
                Live Market Data Feed
              </span>
              <span className="text-[9px] bg-cyan-500/10 text-cyan-400 font-bold px-2 py-0.5 rounded border border-cyan-500/10 flex items-center gap-1 uppercase tracking-wide">
                <Zap className="w-2.5 h-2.5 animate-pulse text-cyan-400" />
                Live API
              </span>
            </div>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  maxLength={10}
                  value={tickerQuery}
                  onChange={(e) => setTickerQuery(e.target.value)}
                  className="w-full bg-[#121212]/50 border border-white/10 outline-none text-xs text-white px-3 py-2 rounded-lg font-mono placeholder-white/20 uppercase focus:border-cyan-500/40"
                  placeholder="e.g. TSLA, NVDA..."
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      handleFetchTickerData();
                    }
                  }}
                />
              </div>
              <button
                type="button"
                onClick={handleFetchTickerData}
                disabled={tickerLoading}
                className="px-3.5 py-2 bg-cyan-500 hover:bg-cyan-400 text-black font-extrabold text-xs uppercase font-mono tracking-wider rounded-lg transition active:scale-95 disabled:opacity-40 cursor-pointer flex items-center gap-1 h-[32px]"
              >
                {tickerLoading ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-black" />
                ) : (
                  <Search className="w-3.5 h-3.5 text-black" />
                )}
                Get
              </button>
            </div>

            {tickerError && (
              <p className="text-[9.5px] text-rose-400 leading-snug bg-rose-500/5 p-2 rounded border border-rose-500/10 font-medium">Error: {tickerError}</p>
            )}

            {activeTickerData ? (
              <div className="space-y-1.5 bg-[#121212]/50 p-2.5 rounded-lg border border-white/5 animate-fadeIn">
                <div className="flex justify-between items-center text-[10px]">
                  <span className="font-extrabold text-emerald-400 font-mono flex items-center gap-1">
                    <Check className="w-3 h-3 text-emerald-400" />
                    {activeTickerData.ticker} Price Feed
                  </span>
                  <span className="text-white/30 text-[9px]">Applied to Model</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[10px] font-mono text-white/50 pt-1 border-t border-white/5">
                  <div>Price: <span className="text-white font-extrabold">${activeTickerData.currentPrice.toFixed(2)}</span></div>
                  <div>Vol (3m): <span className="text-cyan-400 font-extrabold">{(activeTickerData.volatility * 100).toFixed(1)}%</span></div>
                </div>
              </div>
            ) : (
              <p className="text-[10px] text-white/30 leading-normal">
                Query standard stock symbols (e.g. <span className="font-mono text-cyan-400 font-bold">AAPL</span>, <span className="font-mono text-cyan-400 font-bold">SPY</span>, or <span className="font-mono text-cyan-400 font-bold">BTC-USD</span>) to update parameters with real equity metrics.
              </p>
            )}
          </div>

          {/* Interactive Historical vs Implied Volatility Comparison Widget */}
          {activeTickerData && activeTickerData.historyWithVol && activeTickerData.historyWithVol.length > 0 && (
            <div className="mb-5 p-3.5 bg-[#050505] rounded-xl border border-white/10 space-y-3">
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                  <span className="text-[10px] font-bold text-white uppercase tracking-widest font-mono">
                    Realized vs Implied Vol
                  </span>
                </div>
                <span className="text-[8.5px] font-mono text-emerald-400 font-bold uppercase tracking-wider flex items-center gap-0.5">
                  <span className="w-1 h-1 rounded-full bg-emerald-400 animate-pulse"></span>
                  Price Series
                </span>
              </div>

              <div className="h-[120px] w-full" id="realized-volatility-chart-container">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={activeTickerData.historyWithVol}
                    margin={{ top: 5, right: -5, left: -28, bottom: -5 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                    <XAxis dataKey="date" tick={{ fill: "rgba(255,255,255,0.25)", fontSize: 8 }} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="price" domain={["auto", "auto"]} tick={{ fill: "rgba(16,185,129,0.5)", fontSize: 8 }} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="vol" orientation="right" domain={[0, "auto"]} tickFormatter={(v) => `${(v * 100).toFixed(0)}%`} tick={{ fill: "rgba(6,182,212,0.5)", fontSize: 8 }} axisLine={false} tickLine={false} />
                    <ChartTooltip
                      contentStyle={{
                        backgroundColor: "#0d0d0d",
                        border: "1px solid rgba(255,255,255,0.1)",
                        borderRadius: "6px",
                        fontSize: "9px",
                        fontFamily: "monospace",
                      }}
                      labelClassName="text-white/40"
                    />
                    <Line
                      yAxisId="price"
                      type="monotone"
                      dataKey="price"
                      name="Sub Price"
                      stroke="#10b981"
                      strokeWidth={1.5}
                      dot={false}
                    />
                    <Line
                      yAxisId="vol"
                      type="monotone"
                      dataKey="rollingVol"
                      name="Rolling Vol"
                      stroke="#06b6d4"
                      strokeWidth={1.5}
                      dot={false}
                    />
                    <ReferenceLine
                      yAxisId="vol"
                      y={params.volatility}
                      stroke="#a855f7"
                      strokeDasharray="3 3"
                      strokeWidth={1}
                      label={{
                        value: `Model IV: ${(params.volatility * 100).toFixed(0)}%`,
                        fill: "#a855f7",
                        fontSize: 8,
                        position: "top",
                        fontWeight: "bold",
                      }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              <div className="flex justify-between items-center text-[9px] font-mono text-white/40 pt-1.5 border-t border-white/5">
                <div>
                  3M Realized Avg: <span className="text-cyan-400 font-bold">{(activeTickerData.volatility * 100).toFixed(1)}%</span>
                </div>
                <div>
                  Model Spread:{" "}
                  <span className={`font-bold ${params.volatility >= activeTickerData.volatility ? "text-emerald-400" : "text-rose-400"}`}>
                    {(params.volatility >= activeTickerData.volatility ? "+" : "")}{((params.volatility - activeTickerData.volatility) * 100).toFixed(1)}%
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="space-y-4">
            {/* Spot Price */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-white/70">
                <span className="flex items-center gap-1.5">
                  Spot Price (S)
                  <span className="group relative">
                    <HelpCircle className="w-3.5 h-3.5 text-white/30 cursor-help" />
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block w-48 p-2 text-[10px] bg-[#0a0a0a] text-white/90 rounded border border-white/10 shadow-md z-20">
                      The current trading price of the underlying asset.
                    </span>
                  </span>
                </span>
                <span className="font-mono text-emerald-400">${params.spotPrice.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="10"
                max="250"
                step="1"
                value={params.spotPrice}
                onChange={(e) => handleSliderChange("spotPrice", parseFloat(e.target.value))}
                className="w-full accent-emerald-500 h-1 bg-[#050505] rounded-lg appearance-none cursor-pointer"
              />
            </div>

            {/* Strike Price */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-white/70">
                <span className="flex items-center gap-1.5">
                  Strike Price (K)
                  <span className="group relative">
                    <HelpCircle className="w-3.5 h-3.5 text-white/30 cursor-help" />
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block w-48 p-2 text-[10px] bg-[#0a0a0a] text-white/90 rounded border border-white/10 shadow-md z-20">
                      The contractual price at which the option can be exercised.
                    </span>
                  </span>
                </span>
                <span className="font-mono text-emerald-400">${params.strikePrice.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="10"
                max="250"
                step="1"
                value={params.strikePrice}
                onChange={(e) => handleSliderChange("strikePrice", parseFloat(e.target.value))}
                className="w-full accent-emerald-500 h-1 bg-[#050505] rounded-lg appearance-none cursor-pointer"
              />
            </div>

            {/* Hold-to-Maturity */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-white/70">
                <span className="flex items-center gap-1.5">
                  Maturity (T)
                  <span className="group relative">
                    <HelpCircle className="w-3.5 h-3.5 text-white/30 cursor-help" />
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block w-48 p-2 text-[10px] bg-[#0a0a0a] text-white/90 rounded border border-white/10 shadow-md z-20">
                      Time to expiration of the option contract, in years.
                    </span>
                  </span>
                </span>
                <span className="font-mono text-emerald-400">
                  {params.timeToMaturity.toFixed(2)} Years ({Math.round(params.timeToMaturity * 365)} Days)
                </span>
              </div>
              <input
                type="range"
                min="0.01"
                max="3.00"
                step="0.01"
                value={params.timeToMaturity}
                onChange={(e) => handleSliderChange("timeToMaturity", parseFloat(e.target.value))}
                className="w-full accent-emerald-500 h-1 bg-[#050505] rounded-lg appearance-none cursor-pointer"
              />
            </div>

            {/* Risk-free Rate */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-white/70">
                <span className="flex items-center gap-1.5">
                  Risk-Free Rate (r)
                  <span className="group relative">
                    <HelpCircle className="w-3.5 h-3.5 text-white/30 cursor-help" />
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block w-48 p-2 text-[10px] bg-[#0a0a0a] text-white/90 rounded border border-white/10 shadow-md z-20">
                      The theoretical annualized yield of a riskless security (such as US Treasury Bills).
                    </span>
                  </span>
                </span>
                <span className="font-mono text-emerald-400">{(params.riskFreeRate * 100).toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min="0.00"
                max="0.15"
                step="0.001"
                value={params.riskFreeRate}
                onChange={(e) => handleSliderChange("riskFreeRate", parseFloat(e.target.value))}
                className="w-full accent-emerald-500 h-1 bg-[#050505] rounded-lg appearance-none cursor-pointer"
              />
            </div>

            {/* Volatility */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-white/70">
                <span className="flex items-center gap-1.5">
                  Implied Volatility (σ)
                  <span className="group relative">
                    <HelpCircle className="w-3.5 h-3.5 text-white/30 cursor-help" />
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block w-48 p-2 text-[10px] bg-[#0a0a0a] text-white/90 rounded border border-white/10 shadow-md z-20">
                      The expected standard deviation of asset price returns over the option period.
                    </span>
                  </span>
                </span>
                <span className="font-mono text-emerald-400">{(params.volatility * 100).toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min="0.05"
                max="1.50"
                step="0.01"
                value={params.volatility}
                onChange={(e) => handleSliderChange("volatility", parseFloat(e.target.value))}
                className="w-full accent-emerald-500 h-1 bg-[#050505] rounded-lg appearance-none cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Implied Volatility (IV) Numerical Solver Section */}
        <div className="mt-6 border-t border-white/10 pt-5 space-y-4">
          <div className="space-y-1">
            <h4 className="text-xs font-semibold text-white uppercase tracking-widest flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-cyan-400"></span>
              Implied Volatility Solver
            </h4>
            <p className="text-[11px] text-white/40">Derive the implied volatility (σ) from any current option market premium via robust numerical bisection.</p>
          </div>

          <div className="bg-[#050505] border border-white/10 p-4 rounded-xl space-y-3.5">
            {/* Call/Put option type selector */}
            <div className="grid grid-cols-2 gap-1 bg-[#121212]/30 p-0.5 border border-white/5 rounded-lg">
              <button
                type="button"
                onClick={() => setIvOptionType("call")}
                className={`text-[10px] py-1 px-1.5 rounded font-bold uppercase transition cursor-pointer ${
                  ivOptionType === "call"
                    ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                    : "text-white/40 hover:text-white"
                }`}
              >
                Call Option
              </button>
              <button
                type="button"
                onClick={() => setIvOptionType("put")}
                className={`text-[10px] py-1 px-1.5 rounded font-bold uppercase transition cursor-pointer ${
                  ivOptionType === "put"
                    ? "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                    : "text-white/40 hover:text-white"
                }`}
              >
                Put Option
              </button>
            </div>

            {/* Target Premium & Populate button */}
            <div className="space-y-1.5">
              <div className="flex justify-between items-center text-xs font-semibold">
                <label className="text-white/60">Market Price (Premium)</label>
                <button
                  type="button"
                  onClick={() => {
                    const currentBSMPrice = ivOptionType === "call" ? results.call.price : results.put.price;
                    setIvMarketPrice(currentBSMPrice.toFixed(3));
                  }}
                  className="text-[9px] text-[#06b6d4] hover:text-[#06b6d4]/80 font-bold uppercase tracking-wider font-mono cursor-pointer bg-cyan-500/5 px-2 py-0.5 rounded border border-cyan-500/10 transition active:scale-95"
                >
                  Sync BSM Price
                </button>
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-white/30">$</span>
                <input
                  type="number"
                  min="0.01"
                  max="1000"
                  step="0.01"
                  value={ivMarketPrice}
                  onChange={(e) => setIvMarketPrice(e.target.value)}
                  className="w-full bg-[#121212]/40 border border-white/10 outline-none text-xs text-white pl-7 pr-3 py-2 rounded-lg font-mono focus:border-white/20 transition-all [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  placeholder="Option premium..."
                />
              </div>
            </div>

            {/* Real-time numerical solver outputs */}
            <div className="pt-2 border-t border-white/5 flex items-center justify-between gap-3">
              <div>
                <span className="text-[10px] block font-mono text-white/30 uppercase tracking-wider">Derived Volatility</span>
                {derivedIv !== null ? (
                  <span className="text-xl font-extrabold text-[#06b6d4] font-mono" style={{ textShadow: "0 0 12px rgba(6,182,212,0.3)" }}>
                    {(derivedIv * 100).toFixed(2)}%
                  </span>
                ) : (
                  <span className="text-xs text-rose-400 font-semibold leading-tight block">Out of Bounds</span>
                )}
              </div>

              <button
                type="button"
                disabled={derivedIv === null}
                onClick={() => {
                  if (derivedIv !== null) {
                    handleSliderChange("volatility", derivedIv);
                  }
                }}
                className={`px-3 py-2 rounded bg-cyan-500 hover:bg-cyan-400 text-black text-[10px] font-bold uppercase transition flex items-center gap-1 active:scale-95 shadow-md ${
                  derivedIv === null ? "opacity-35 cursor-not-allowed" : "cursor-pointer"
                }`}
              >
                Apply to Model
              </button>
            </div>

            {/* Boundary safety information box */}
            {(() => {
              const S = params.spotPrice;
              const K = params.strikePrice;
              const T = params.timeToMaturity;
              const r = params.riskFreeRate;
              const discount = Math.exp(-r * T);
              const intrinsic = ivOptionType === "call" ? Math.max(0, S - K * discount) : Math.max(0, K * discount - S);
              const maxVal = ivOptionType === "call" ? S : K * discount;
              const priceNum = parseFloat(ivMarketPrice);

              if (isNaN(priceNum)) return null;

              if (priceNum <= intrinsic) {
                return (
                  <p className="text-[9px] text-rose-400 leading-relaxed bg-rose-500/5 p-2 rounded-md border border-rose-500/10">
                    Warning: Price must be strictly greater than Option Intrinsic Value (${intrinsic.toFixed(3)}) to calculate implied volatility.
                  </p>
                );
              }
              if (priceNum >= maxVal) {
                return (
                  <p className="text-[9px] text-amber-400 leading-relaxed bg-amber-500/5 p-2 rounded-md border border-amber-500/10">
                    Warning: Price exceeds upper maximum theoretical limit (${maxVal.toFixed(3)}) under arbitrage bounds.
                  </p>
                );
              }
              return (
                <p className="text-[9.5px] text-white/30 leading-snug">
                  Matches options pricing for: S = ${S.toFixed(1)}, K = ${K.toFixed(1)}, T = {T.toFixed(2)}y, r = {(r * 100).toFixed(1)}%. Solved to 1e-6 tolerance.
                </p>
              );
            })()}
          </div>
        </div>

        {/* IV Threshold Alert System Section */}
        <div className="mt-6 border-t border-white/10 pt-5 space-y-4" id="iv-alerts-system-container">
          <div className="space-y-1">
            <h4 className="text-xs font-semibold text-white uppercase tracking-widest flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse"></span>
              IV Threshold Alerts
            </h4>
            <p className="text-[11px] text-white/40">Set up rule triggers for implied/asset volatility crossings. Real-time crossing warnings will dispatch immediately.</p>
          </div>

          <div className="bg-[#050505] border border-white/10 p-4 rounded-xl space-y-3.5" id="iv-alert-control-panel">
            {/* New Alert Form */}
            <div className="grid grid-cols-12 gap-2" id="new-iv-alert-form">
              <div className="col-span-4 space-y-1">
                <span className="text-[8.5px] uppercase font-mono font-bold text-white/45 tracking-wider">Ticker</span>
                <input
                  type="text"
                  maxLength={10}
                  value={alertFormTicker}
                  onChange={(e) => setAlertFormTicker(e.target.value.toUpperCase())}
                  className="w-full bg-[#121212]/50 border border-white/10 outline-none text-xs text-white px-2 py-1.5 rounded font-mono placeholder-white/20 uppercase focus:border-rose-500/40"
                  placeholder="AAPL"
                  id="iv-alert-ticker-input"
                />
              </div>

              <div className="col-span-4 space-y-1 flex flex-col justify-end">
                <span className="text-[8.5px] uppercase font-mono font-bold text-white/45 tracking-wider mb-1">Crossing</span>
                <select
                  value={alertFormCond}
                  onChange={(e) => setAlertFormCond(e.target.value as "greater" | "less")}
                  className="w-full bg-[#121212]/50 border border-white/10 outline-none text-xs text-white px-2 py-1.5 rounded font-mono focus:border-rose-500/40 h-[28px]"
                  id="iv-alert-condition-select"
                >
                  <option value="greater">Above (&gt;)</option>
                  <option value="less">Below (&lt;)</option>
                </select>
              </div>

              <div className="col-span-4 space-y-1">
                <span className="text-[8.5px] uppercase font-mono font-bold text-white/45 tracking-wider">Limit %</span>
                <input
                  type="number"
                  min="1"
                  max="500"
                  value={alertFormThreshold}
                  onChange={(e) => setAlertFormThreshold(e.target.value)}
                  className="w-full bg-[#121212]/50 border border-white/10 outline-none text-xs text-white px-2 py-1.5 rounded font-mono [appearance:textfield] focus:border-rose-500/40"
                  placeholder="30"
                  id="iv-alert-threshold-input"
                />
              </div>

              <div className="col-span-12 pt-1 font-mono">
                <button
                  type="button"
                  onClick={handleAddAlert}
                  className="w-full py-1.5 bg-rose-500 hover:bg-rose-450 text-black text-[10px] font-extrabold uppercase rounded shadow-lg transition active:scale-95 cursor-pointer flex items-center justify-center gap-1"
                  id="iv-alert-add-button"
                >
                  <Plus className="w-3.5 h-3.5" /> Configure Alert
                </button>
              </div>
            </div>

            {/* List of active alerts configured */}
            <div className="space-y-2 pt-2 border-t border-white/5" id="iv-alert-rules-list">
              <span className="text-[8.5px] uppercase font-mono font-bold text-white/35 tracking-wider block">
                Active Threshold Rules
              </span>

              {alerts.length === 0 ? (
                <p className="text-[10px] text-white/20 font-mono italic p-2 bg-[#121212]/10 rounded border border-dashed border-white/5 text-center" id="iv-no-alerts-placeholder">
                  No alerts configured.
                </p>
              ) : (
                <div className="max-h-[140px] overflow-y-auto space-y-1.5 pr-1" id="iv-configured-alerts-list">
                  {alerts.map((al) => {
                    const isMatchedActive = (activeTickerData?.ticker || tickerQuery || "AAPL").toUpperCase() === al.ticker.toUpperCase();
                    return (
                      <div 
                        key={al.id} 
                        className={`flex items-center justify-between p-2 rounded border text-xs font-mono transition ${
                          isMatchedActive 
                            ? "bg-rose-500/10 border-rose-500/30 text-rose-300"
                            : "bg-white/[0.02] border-white/5 text-white/60"
                        }`}
                        id={`iv-rule-row-${al.id}`}
                      >
                        <div className="flex items-center gap-2">
                          <span className={`${isMatchedActive ? "text-rose-450 animate-pulse" : "text-white/20"}`}>
                            <Bell className="w-3.5 h-3.5" />
                          </span>
                          <span>
                            <strong>{al.ticker}</strong> {al.condition === "greater" ? "Above" : "Below"}{" "}
                            <span className="text-white font-bold">{al.threshold}%</span>
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveAlert(al.id)}
                          className="text-white/40 hover:text-rose-400 p-0.5 hover:bg-white/5 rounded cursor-pointer transition active:scale-90"
                          title="Remove Rule"
                          id={`iv-rule-remove-${al.id}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Trigger history feed */}
            {triggeredLogs.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-white/5" id="iv-alert-warnings-feed">
                <div className="flex justify-between items-center">
                  <span className="text-[8.5px] uppercase font-mono font-bold text-rose-400 tracking-wider block">
                    Triggered Warning Logs ({triggeredLogs.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setTriggeredLogs([]);
                      setShowToast(null);
                    }}
                    className="text-[8px] uppercase font-mono text-white/30 hover:text-white transition cursor-pointer"
                    id="iv-alert-clear-logs-btn"
                  >
                    Clear All
                  </button>
                </div>
                <div className="max-h-[140px] overflow-y-auto space-y-1.5 pr-1" id="iv-alert-logs-list">
                  {triggeredLogs.map((log) => (
                    <div 
                      key={log.id} 
                      className="p-2 bg-rose-500/5 rounded border border-rose-500/10 text-[10px] font-mono leading-relaxed animate-fadeIn"
                    >
                      <div className="flex justify-between text-white/40 text-[9px] mb-0.5" id={`iv-log-meta-${log.id}`}>
                        <span className="text-rose-400 font-bold">{log.type}</span>
                        <span>{log.timestamp}</span>
                      </div>
                      <p className="text-white/80" id={`iv-log-desc-${log.id}`}>
                        {log.ticker} at <span className="text-rose-400 font-bold">{log.actualVol.toFixed(1)}%</span> crossed limit of {log.condition === "greater" ? ">" : "<"}{log.threshold}%!
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Intrinsic value notes & Delta-Neutral hedging ratio */}
        <div className="mt-6 space-y-3">
          <div className="p-3.5 bg-[#050505] rounded-lg border border-white/10 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-emerald-500 mt-0.5 flex-shrink-0" />
            <p className="text-[10px] text-white/40 leading-relaxed font-sans">
              Spot Price relative to Strike: The call option is currently <span className="text-emerald-400 font-semibold">{params.spotPrice > params.strikePrice ? "In-the-Money" : params.spotPrice === params.strikePrice ? "At-the-Money" : "Out-of-the-Money"}</span>, while the put is <span className="text-rose-450 font-semibold">{params.spotPrice < params.strikePrice ? "In-the-Money" : params.spotPrice === params.strikePrice ? "At-the-Money" : "Out-of-the-Money"}</span>.
            </p>
          </div>
          <div className="p-3.5 bg-[#050505]/60 rounded-lg border border-white/10 flex items-start gap-2.5">
            <HelpCircle className="w-4 h-4 text-cyan-400 mt-0.5 flex-shrink-0" />
            <div className="text-[10px] text-white/45 leading-relaxed font-sans">
              <span className="text-white/60 font-semibold">Hedging Portfolio:</span> To capture gamma while maintaining a{" "}
              <Tooltip title={FinancialDefinitions.deltaNeutral.title} content={FinancialDefinitions.deltaNeutral.content} position="bottom" className="text-cyan-400 hover:text-cyan-300 font-bold underline decoration-dotted cursor-help">
                Delta-Neutral
              </Tooltip>{" "}
              hedge ratio, a dealer would short exact{" "}
              <span className="font-mono text-emerald-400 font-semibold bg-[#111] px-1 py-0.5 rounded border border-white/5">
                {(results.call.delta * 100).toFixed(1)} shares
              </span>{" "}
              of underlying stock for every 1 Long Call Option contract held.
            </div>
          </div>
        </div>
      </div>

      {/* Numerical Results & Graphical Sensitivities Panel */}
      <div className="lg:col-span-7 space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-[#0f0f0f] border border-white/10 p-4 rounded-xl">
          <div>
            <h4 className="text-xs font-bold text-cyan-400 uppercase tracking-widest font-mono">Valuation Dashboard</h4>
            <p className="text-[10px] text-white/45">Real-time fair value metrics, Greeks analysis, and statistical risk report.</p>
          </div>
          <button
            type="button"
            onClick={handleDownloadReport}
            className="w-full sm:w-auto px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-xs uppercase font-mono tracking-wider rounded-lg transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-500/10 hover:shadow-emerald-500/20"
          >
            <FileDown className="w-4 h-4 text-black" />
            PDF Report
          </button>
        </div>

        {/* Real-time Pricing Summary cards */}
        <div className="grid grid-cols-2 gap-4">
          {/* Call Option */}
          <div className="bg-[#0f0f0f] border border-white/10 p-5 rounded-xl space-y-3 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-16 h-16 bg-emerald-500/5 rounded-bl-full pointer-events-none"></div>
            <div className="flex justify-between items-center">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-405 bg-emerald-500/10 px-2.5 py-0.5 rounded">Call Premium</span>
              <span className="text-[10px] text-white/30 font-mono">BSM Formula</span>
            </div>
            <div className="text-3xl font-extrabold font-mono text-white tracking-tight">
              ${results.call.price.toFixed(3)}
            </div>
            <div className="grid grid-cols-5 gap-1.5 pt-1 text-[11px] font-mono">
              <Tooltip title={FinancialDefinitions.delta.title} content={FinancialDefinitions.delta.content} className="w-full">
                <div className="text-center bg-[#050505] p-1.5 rounded border border-white/5 cursor-help w-full hover:border-cyan-500/30 transition">
                  <span className="block text-[9px] text-white/30">Δ</span>
                  <span className="text-emerald-400 font-semibold">{results.call.delta.toFixed(3)}</span>
                </div>
              </Tooltip>
              <Tooltip title={FinancialDefinitions.gamma.title} content={FinancialDefinitions.gamma.content} className="w-full">
                <div className="text-center bg-[#050505] p-1.5 rounded border border-white/5 cursor-help w-full hover:border-cyan-500/30 transition">
                  <span className="block text-[9px] text-white/30">Γ</span>
                  <span className="text-white/80 font-semibold">{results.call.gamma.toFixed(4)}</span>
                </div>
              </Tooltip>
              <Tooltip title={FinancialDefinitions.vega.title} content={FinancialDefinitions.vega.content} className="w-full">
                <div className="text-center bg-[#050505] p-1.5 rounded border border-white/5 cursor-help w-full hover:border-cyan-500/30 transition">
                  <span className="block text-[9px] text-white/30">ν</span>
                  <span className="text-white/60 font-semibold">{results.call.vega.toFixed(3)}</span>
                </div>
              </Tooltip>
              <Tooltip title={FinancialDefinitions.theta.title} content={FinancialDefinitions.theta.content} className="w-full">
                <div className="text-center bg-[#050505] p-1.5 rounded border border-white/5 cursor-help w-full hover:border-cyan-500/30 transition">
                  <span className="block text-[9px] text-white/30">θ</span>
                  <span className="text-rose-400 font-semibold">{results.call.theta.toFixed(4)}</span>
                </div>
              </Tooltip>
              <Tooltip title={FinancialDefinitions.rho.title} content={FinancialDefinitions.rho.content} className="w-full">
                <div className="text-center bg-[#050505] p-1.5 rounded border border-white/5 cursor-help w-full hover:border-cyan-500/30 transition">
                  <span className="block text-[9px] text-white/30">ρ</span>
                  <span className="text-white/50 font-semibold">{results.call.rho.toFixed(3)}</span>
                </div>
              </Tooltip>
            </div>
          </div>

          {/* Put Option */}
          <div className="bg-[#0f0f0f] border border-white/10 p-5 rounded-xl space-y-3 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-16 h-16 bg-rose-500/5 rounded-bl-full pointer-events-none"></div>
            <div className="flex justify-between items-center">
              <span className="text-xs font-bold uppercase tracking-wider text-rose-400 bg-rose-500/10 px-2.5 py-0.5 rounded">Put Premium</span>
              <span className="text-[10px] text-white/30 font-mono">BSM Formula</span>
            </div>
            <div className="text-3xl font-extrabold font-mono text-white tracking-tight">
              ${results.put.price.toFixed(3)}
            </div>
            <div className="grid grid-cols-5 gap-1.5 pt-1 text-[11px] font-mono">
              <Tooltip title={FinancialDefinitions.delta.title} content={FinancialDefinitions.delta.content} className="w-full">
                <div className="text-center bg-[#050505] p-1.5 rounded border border-white/5 cursor-help w-full hover:border-cyan-500/30 transition">
                  <span className="block text-[9px] text-white/30">Δ</span>
                  <span className="text-rose-450 font-semibold">{results.put.delta.toFixed(3)}</span>
                </div>
              </Tooltip>
              <Tooltip title={FinancialDefinitions.gamma.title} content={FinancialDefinitions.gamma.content} className="w-full">
                <div className="text-center bg-[#050505] p-1.5 rounded border border-white/5 cursor-help w-full hover:border-cyan-500/30 transition">
                  <span className="block text-[9px] text-white/30">Γ</span>
                  <span className="text-white/80 font-semibold">{results.put.gamma.toFixed(4)}</span>
                </div>
              </Tooltip>
              <Tooltip title={FinancialDefinitions.vega.title} content={FinancialDefinitions.vega.content} className="w-full">
                <div className="text-center bg-[#050505] p-1.5 rounded border border-white/5 cursor-help w-full hover:border-cyan-500/30 transition">
                  <span className="block text-[9px] text-white/30">ν</span>
                  <span className="text-white/60 font-semibold">{results.put.vega.toFixed(3)}</span>
                </div>
              </Tooltip>
              <Tooltip title={FinancialDefinitions.theta.title} content={FinancialDefinitions.theta.content} className="w-full">
                <div className="text-center bg-[#050505] p-1.5 rounded border border-white/5 cursor-help w-full hover:border-cyan-500/30 transition">
                  <span className="block text-[9px] text-white/30">θ</span>
                  <span className="text-rose-400 font-semibold">{results.put.theta.toFixed(4)}</span>
                </div>
              </Tooltip>
              <Tooltip title={FinancialDefinitions.rho.title} content={FinancialDefinitions.rho.content} className="w-full">
                <div className="text-center bg-[#050505] p-1.5 rounded border border-white/5 cursor-help w-full hover:border-cyan-500/30 transition">
                  <span className="block text-[9px] text-white/30">ρ</span>
                  <span className="text-white/50 font-semibold">{results.put.rho.toFixed(3)}</span>
                </div>
              </Tooltip>
            </div>
          </div>
        </div>

        {/* Dynamic Greek/Sensitivity Chart */}
        <div className="bg-[#0f0f0f] border border-white/10 p-5 rounded-xl space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div className="space-y-1">
              <h4 className="text-xs font-semibold text-white/70 uppercase tracking-widest">Pricing Sensitivities (Stock Price Range)</h4>
              <p className="text-[11px] text-white/40">Dynamic graph showing continuous premium or Greeks relative to underlying spot prices.</p>
            </div>

            {/* Navigation Tabs for active metric */}
            <div className="flex flex-wrap gap-1 bg-[#050505] p-1 rounded-lg border border-white/10">
              {(["price", "delta", "gamma", "vega", "theta"] as const).map((view) => (
                <button
                  key={view}
                  onClick={() => setActiveGreekView(view)}
                  className={`text-[10px] px-2.5 py-1 rounded font-semibold capitalize transition ${
                    activeGreekView === view
                      ? "bg-white/10 text-white border border-white/5"
                      : "text-white/40 hover:text-white"
                  }`}
                >
                  {view}
                </button>
              ))}
            </div>
          </div>

          {/* SVG Canvas Drawing */}
          <div className="relative w-full aspect-[500/260] bg-[#050505] rounded-lg p-2 border border-white/5 overflow-hidden">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              width="100%"
              height="100%"
              className="overflow-visible"
            >
              <defs>
                {/* Gradients */}
                <linearGradient id="callGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
                </linearGradient>
                <linearGradient id="putGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#f43f5e" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#f43f5e" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Grid Lines */}
              <line x1={padding} y1={padding} x2={padding} y2={svgHeight - padding} stroke="#222" strokeWidth="1" strokeDasharray="3 3"/>
              <line x1={padding} y1={svgHeight - padding} x2={svgWidth - padding} y2={svgHeight - padding} stroke="#222" strokeWidth="1"/>
              
              {/* Vertical Strike Guideline */}
              {params.strikePrice && (
                <line
                  x1={chartLines.getX(params.strikePrice)}
                  y1={padding}
                  x2={chartLines.getX(params.strikePrice)}
                  y2={svgHeight - padding}
                  stroke="#ef4444"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                  title="Strike Price"
                />
              )}

              {/* Spot Price Intersection Circle */}
              {params.spotPrice && (
                <line
                  x1={chartLines.getX(params.spotPrice)}
                  y1={padding}
                  x2={chartLines.getX(params.spotPrice)}
                  y2={svgHeight - padding}
                  stroke="#3b82f6"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                  title="Current Spot"
                />
              )}

              {/* Standard chart drawing paths */}
              {chartLines.triggerDoubleLine ? (
                <>
                  <path
                    d={chartLines.callPath}
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <path
                    d={chartLines.putPath}
                    fill="none"
                    stroke="#f43f5e"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </>
              ) : (
                <path
                  d={chartLines.callPath}
                  fill="none"
                  stroke="#06b6d4"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              )}

              {/* X Axes Numbers */}
              {chartLines.xTicks.map((val, idx) => {
                const x = chartLines.getX(val);
                return (
                  <g key={`x-${idx}`}>
                    <text
                      x={x}
                      y={svgHeight - padding + 18}
                      className="text-[9px] font-mono fill-white/30 font-semibold"
                      textAnchor="middle"
                    >
                      ${val.toFixed(0)}
                    </text>
                    {val === params.strikePrice && (
                      <text
                        x={x}
                        y={svgHeight - padding + 28}
                        className="text-[8px] font-semibold fill-red-500"
                        textAnchor="middle"
                      >
                        Strike
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Y Axes Numbers */}
              {chartLines.yTicks.map((val, idx) => {
                const y = chartLines.getY(val);
                return (
                  <text
                    key={`y-${idx}`}
                    x={padding - 10}
                    y={y + 3}
                    className="text-[9px] font-mono fill-white/30 font-semibold"
                    textAnchor="end"
                  >
                    {activeGreekView === "price" ? `$${val.toFixed(0)}` : val.toFixed(2)}
                  </text>
                );
              })}

              {/* Legend labels */}
              <g transform={`translate(${svgWidth - 110}, ${padding + 10})`} className="opacity-90">
                {chartLines.triggerDoubleLine ? (
                  <>
                    <rect x="0" y="0" width="12" height="6" fill="#10b981" rx="2" />
                    <text x="18" y="7" className="text-[9px] font-mono fill-white/40">Call</text>
                    <rect x="0" y="14" width="12" height="6" fill="#f43f5e" rx="2" />
                    <text x="18" y="21" className="text-[9px] font-mono fill-white/40">Put</text>
                  </>
                ) : (
                  <>
                    <rect x="0" y="0" width="12" height="6" fill="#06b6d4" rx="2" />
                    <text x="18" y="7" className="text-[9px] font-mono fill-white/40 capitalize">{activeGreekView}</text>
                  </>
                )}
              </g>
            </svg>
          </div>

          <div className="flex justify-between items-center bg-[#050505] px-4 py-2 border border-white/10 rounded-lg text-[10px] text-white/40">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-[#ef4444] rounded-sm"></span>
              <span>Strike Line (${params.strikePrice})</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-[#3b82f6] rounded-sm"></span>
              <span>Selected Spot Price (${params.spotPrice})</span>
            </div>
            <div className="font-semibold text-white/50">
              Model: European Pricing
            </div>
          </div>
        </div>
      </div>

      {/* Modern Interactive Option Chain Browser */}
      <div className="lg:col-span-12">
        <OptionChainBrowser 
          currentTicker={activeTickerData?.ticker || tickerQuery || "AAPL"} 
          onSelectOption={handleSelectOptionFromChain} 
        />
      </div>

      {/* Multi-Leg Option Strategy Payoff Builder */}
      <div className="lg:col-span-12">
        <MultiLegStrategyBuilder 
          currentSpotPrice={params.spotPrice} 
        />
      </div>

      {/* 3D Volatility Surface Analysis spanning full width */}
      <div className="lg:col-span-12 space-y-4">
        <div className="p-4 bg-[#0a0a0a] border border-white/10 rounded-xl space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/5 pb-4">
            <div className="space-y-1">
              <h4 className="text-xs font-bold text-white uppercase tracking-widest font-mono flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-500 animate-pulse"></span>
                Surface Filter Control Desk
              </h4>
              <p className="text-[11px] text-white/40">Adjust maturity slice levels dynamically using the range sliders to crop or zoom specific term structures.</p>
            </div>
            
            <div className="flex flex-wrap items-center gap-4 bg-black/40 p-3 rounded-lg border border-white/5">
              {/* Range Slider for Min Maturity */}
              <div className="space-y-1.5 w-[160px]">
                <div className="flex justify-between text-[10px] font-mono text-white/50">
                  <span>Min Maturity (T)</span>
                  <span className="text-cyan-400 font-bold">{minMaturitySurf.toFixed(1)}y</span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="2.4"
                  step="0.1"
                  value={minMaturitySurf}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    setMinMaturitySurf(val);
                    if (val >= maxMaturitySurf) {
                      setMaxMaturitySurf(Math.min(2.5, val + 0.1));
                    }
                  }}
                  className="w-full accent-cyan-400 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                  id="min-maturity-surf-slider"
                />
              </div>

              {/* Range Slider for Max Maturity */}
              <div className="space-y-1.5 w-[160px]">
                <div className="flex justify-between text-[10px] font-mono text-white/50">
                  <span>Max Maturity (T)</span>
                  <span className="text-[#a855f7] font-bold">{maxMaturitySurf.toFixed(1)}y</span>
                </div>
                <input
                  type="range"
                  min="0.2"
                  max="2.5"
                  step="0.1"
                  value={maxMaturitySurf}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    setMaxMaturitySurf(val);
                    if (val <= minMaturitySurf) {
                      setMinMaturitySurf(Math.max(0.1, val - 0.1));
                    }
                  }}
                  className="w-full accent-[#a855f7] h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                  id="max-maturity-surf-slider"
                />
              </div>
            </div>
          </div>

          <VolatilitySurface3D 
            params={params} 
            minMaturity={minMaturitySurf} 
            maxMaturity={maxMaturitySurf} 
          />
        </div>
      </div>

      {/* Real-time Shock Scenario & Stress Testing Deck */}
      <div className="lg:col-span-12">
        <ShockScenarioTool params={params} />
      </div>

      {/* Real-time Volatility Smile Curve Analyser */}
      <div className="lg:col-span-12">
        <VolatilitySmileChart ticker={activeTickerData?.ticker || tickerQuery || "AAPL"} />
      </div>

      {/* Floating Real-time Volatility Threshold Toast Alert */}
      <AnimatePresence>
        {showToast && (
          <motion.div
            initial={{ opacity: 0, scale: 0.85, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 15 }}
            transition={{ type: "spring", stiffness: 350, damping: 25 }}
            className="fixed bottom-6 right-6 z-50 bg-[#0c0c0c] border border-rose-500 rounded-xl p-4 shadow-2xl flex items-start gap-3 max-w-sm"
            id="iv-toast-alert"
          >
            <div className="w-8 h-8 rounded-full bg-rose-500/10 border border-rose-550/20 flex items-center justify-center shrink-0">
              <span className="text-rose-400 font-bold text-base font-mono">🚨</span>
            </div>
            <div className="space-y-1 text-left">
              <h5 className="text-[11px] font-extrabold uppercase font-mono tracking-widest text-rose-450 flex items-center justify-between">
                <span>Volatility Crossed Alert</span>
                <span className="text-[9px] text-white/30 font-normal px-2 py-0.5 bg-white/5 rounded">Live</span>
              </h5>
              <p className="text-xs text-white/90 leading-relaxed font-sans">
                Ticker <strong>{showToast.ticker}</strong>'s <strong>{showToast.type}</strong> is now <span className="text-rose-450 font-mono font-bold">{showToast.actualVol.toFixed(1)}%</span>, crossing your limit threshold of <span className="text-white font-mono font-medium">{showToast.condition === "greater" ? ">" : "<"}{showToast.threshold}%</span>!
              </p>
              <div className="flex justify-between items-center pt-2 text-[9px] font-mono text-white/30">
                <span>Time: {showToast.timestamp}</span>
                <button
                  type="button"
                  onClick={() => setShowToast(null)}
                  className="px-2 py-1 bg-white/5 hover:bg-white/10 text-white/90 font-bold uppercase rounded cursor-pointer transition active:scale-95"
                  id="iv-toast-close-btn"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
