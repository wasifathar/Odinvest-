/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo } from "react";
import { PortfolioAsset, PortfolioStats } from "../types";
import { getPortfolioStats } from "../utils/quant";
import { 
  DollarSign, 
  ArrowRight, 
  Plus, 
  Minus, 
  TrendingUp, 
  ShieldAlert, 
  Percent, 
  RotateCcw, 
  HelpCircle,
  Sparkles,
  Play,
  Check,
  TrendingDown,
  Info
} from "lucide-react";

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

// Compute parametric VaR and CVaR for a given return, volatility, confidence, and horizon-days
function computeRiskMetrics(
  expectedReturn: number, // annualized rate e.g. 0.12
  volatility: number,     // annualized volatility e.g. 0.18
  confidence: number,     // e.g. 95 (for 95%)
  horizonDays: number,    // e.g. 252 (annual) or 21 (monthly)
  capital: number         // e.g. 100000
) {
  const timeRatio = horizonDays / 252;
  const scaledReturn = expectedReturn * timeRatio;
  const scaledVolatility = volatility * Math.sqrt(timeRatio);
  
  const alpha = confidence / 100;
  const zScore = normalInverse(alpha);
  
  // VaR rate = z * vol - return
  const varRate = (zScore * scaledVolatility) - scaledReturn;
  const varPct = varRate * 100;
  const varDollar = Math.max(0, varRate * capital);
  
  // CVaR rate = vol * [ pdf(z) / (1 - alpha) ] - return
  const pdfVal = normalPDF(zScore);
  const cvarRate = (scaledVolatility * (pdfVal / (1 - alpha))) - scaledReturn;
  const cvarPct = cvarRate * 100;
  const cvarDollar = Math.max(0, cvarRate * capital);
  
  return {
    varPct,
    varDollar,
    cvarPct,
    cvarDollar
  };
}

interface WhatIfSimulatorProps {
  assets: PortfolioAsset[];
  currentStats: PortfolioStats;
  onApplySimulatedWeights: (newWeights: { [id: string]: number }) => void;
}

export default function WhatIfSimulator({
  assets,
  currentStats,
  onApplySimulatedWeights,
}: WhatIfSimulatorProps) {
  // Initialize virtual sizing
  const [targetPortfolioValue, setTargetPortfolioValue] = useState<number>(100000);
  
  // Track trades: positive is Buy, negative is Sell
  const [trades, setTrades] = useState<{ [id: string]: number }>(() => {
    const initialTrades: { [id: string]: number } = {};
    assets.forEach(asset => {
      initialTrades[asset.id] = 0;
    });
    return initialTrades;
  });

  // Direct trade amount inputs for manual override input fields
  const [manualTradeAmounts, setManualTradeAmounts] = useState<{ [id: string]: string }>(() => {
    const initialManual: { [id: string]: string } = {};
    assets.forEach(asset => {
      initialManual[asset.id] = "";
    });
    return initialManual;
  });

  const totalCurrentWeight = useMemo(() => {
    return assets.reduce((sum, item) => sum + item.weight, 0) || 1;
  }, [assets]);

  // Compute baseline holdings from current weights
  const baselineHoldings = useMemo(() => {
    return assets.map(asset => {
      const actualWeightPercent = (asset.weight / totalCurrentWeight);
      const value = targetPortfolioValue * actualWeightPercent;
      return {
        ...asset,
        actualWeightPercent: actualWeightPercent * 100,
        value
      };
    });
  }, [assets, totalCurrentWeight, targetPortfolioValue]);

  // Compute simulated holdings, weights and total portfolio size
  const simulatedData = useMemo(() => {
    let totalsValue = 0;
    
    // 1. Calculate each simulated asset value (original baseline + trade)
    const simulatedAssetsValues = baselineHoldings.map(base => {
      const tradeAmount = trades[base.id] || 0;
      // Cannot sell more than currently held
      const adjustedTrade = Math.max(-base.value, tradeAmount);
      const simulatedValue = base.value + adjustedTrade;
      totalsValue += simulatedValue;
      return {
        ...base,
        adjustedTrade,
        simulatedValue
      };
    });

    const finalPortfolioValue = totalsValue || 1;

    // 2. Create standard asset formats with virtual weight configurations to recalculate stats
    const recreatedAssets: PortfolioAsset[] = simulatedAssetsValues.map(sim => {
      const calculatedWeight = finalPortfolioValue > 1 ? (sim.simulatedValue / finalPortfolioValue) * 100 : 0;
      return {
        id: sim.id,
        name: sim.name,
        expectedReturn: sim.expectedReturn,
        volatility: sim.volatility,
        color: sim.color,
        weight: calculatedWeight, // standard raw weight feed
        ticker: sim.ticker
      };
    });

    // 3. Compute stats under virtual conditions
    const simulatedStats = getPortfolioStats(recreatedAssets);

    return {
      assets: simulatedAssetsValues.map((sim, idx) => ({
        ...sim,
        simulatedWeightPercent: finalPortfolioValue > 1 ? (sim.simulatedValue / finalPortfolioValue) * 100 : 0,
        tempAssetObj: recreatedAssets[idx]
      })),
      finalPortfolioValue,
      simulatedStats
    };
  }, [baselineHoldings, trades]);

  // Handle buy or sell action
  const handleTradeAction = (assetId: string, amount: number) => {
    setTrades(prev => {
      const currentTrade = prev[assetId] || 0;
      const baseVal = baselineHoldings.find(b => b.id === assetId)?.value || 0;
      // Prevent selling below zero holding value
      const candidateTrade = currentTrade + amount;
      const finalTrade = Math.max(-baseVal, candidateTrade);
      return {
        ...prev,
        [assetId]: finalTrade
      };
    });
  };

  const handleManualTradeSubmit = (assetId: string, isBuy: boolean) => {
    const rawVal = manualTradeAmounts[assetId];
    const amountNum = parseFloat(rawVal);
    if (isNaN(amountNum) || amountNum <= 0) return;
    
    const signedAmount = isBuy ? amountNum : -amountNum;
    handleTradeAction(assetId, signedAmount);
    setManualTradeAmounts(prev => ({ ...prev, [assetId]: "" }));
  };

  const resetTrades = () => {
    const initialTrades: { [id: string]: number } = {};
    assets.forEach(asset => {
      initialTrades[asset.id] = 0;
    });
    setTrades(initialTrades);
    
    const initialManual: { [id: string]: string } = {};
    assets.forEach(asset => {
      initialManual[asset.id] = "";
    });
    setManualTradeAmounts(initialManual);
  };

  // Pre-configured "What-If" Templates to inspect instant trade consequences
  const loadScenarioTemplate = (type: string) => {
    const emptyTrades: { [id: string]: number } = {};
    assets.forEach(asset => {
      emptyTrades[asset.id] = 0;
    });

    if (type === "tech_hedge") {
      // Scale up gold and bonds relative to cash values by shifting crypto and tech
      const techId = "tech";
      const cryptoId = "crypto";
      const bondsId = "bonds";
      const goldId = "gold";
      
      const techVal = baselineHoldings.find(b => b.id === techId)?.value || 0;
      const cryptoVal = baselineHoldings.find(b => b.id === cryptoId)?.value || 0;

      emptyTrades[techId] = -(techVal * 0.4); // Trim tech by 40%
      emptyTrades[cryptoId] = -(cryptoVal * 0.6); // Trim crypto by 60%
      emptyTrades[bondsId] = (techVal * 0.4) + (cryptoVal * 0.3); // Flight to bonds
      emptyTrades[goldId] = cryptoVal * 0.3; // Saftey in gold
    } else if (type === "bull_rush") {
      // Risk on shift
      const bondsId = "bonds";
      const goldId = "gold";
      const techId = "tech";
      const cryptoId = "crypto";

      const bondsVal = baselineHoldings.find(b => b.id === bondsId)?.value || 0;
      const goldVal = baselineHoldings.find(b => b.id === goldId)?.value || 0;

      emptyTrades[bondsId] = -(bondsVal * 0.5); // Trim state papers
      emptyTrades[goldId] = -(goldVal * 0.5); // Trim precious metals
      emptyTrades[techId] = bondsVal * 0.3 + goldVal * 0.2; // Move weights into tech
      emptyTrades[cryptoId] = bondsVal * 0.2 + goldVal * 0.3; // Rechannel into crypto alt
    } else if (type === "equal_weighted") {
      // Bring all holdings to perfect parity
      const targetPerAsset = targetPortfolioValue / assets.length;
      assets.forEach(asset => {
        const currentHeld = baselineHoldings.find(b => b.id === asset.id)?.value || 0;
        emptyTrades[asset.id] = targetPerAsset - currentHeld;
      });
    }

    setTrades(emptyTrades);
  };

  // Push virtual ratios back into main React Application weights state
  const handleApplySimulated = () => {
    const weightsOutput: { [id: string]: number } = {};
    simulatedData.assets.forEach(sim => {
      weightsOutput[sim.id] = Number(sim.simulatedWeightPercent.toFixed(2));
    });
    onApplySimulatedWeights(weightsOutput);
    resetTrades();
  };

  // Calculate comparative deltas for the interactive display
  const deltaReturn = simulatedData.simulatedStats.expectedReturn - currentStats.expectedReturn;
  const deltaVolatility = simulatedData.simulatedStats.volatility - currentStats.volatility;
  const deltaSharpe = simulatedData.simulatedStats.sharpeRatio - currentStats.sharpeRatio;

  // Compute VaR and CVaR for confidence level 95% and annualized horizon 252 days on nominal portfolio sum
  const currentRisk = useMemo(() => {
    return computeRiskMetrics(
      currentStats.expectedReturn,
      currentStats.volatility,
      95,
      252,
      targetPortfolioValue
    );
  }, [currentStats, targetPortfolioValue]);

  const simulatedRisk = useMemo(() => {
    return computeRiskMetrics(
      simulatedData.simulatedStats.expectedReturn,
      simulatedData.simulatedStats.volatility,
      95,
      252,
      targetPortfolioValue
    );
  }, [simulatedData.simulatedStats, targetPortfolioValue]);

  const deltaVaRPct = simulatedRisk.varPct - currentRisk.varPct;
  const deltaVaRDollar = simulatedRisk.varDollar - currentRisk.varDollar;
  const deltaCVaRPct = simulatedRisk.cvarPct - currentRisk.cvarPct;
  const deltaCVaRDollar = simulatedRisk.cvarDollar - currentRisk.cvarDollar;

  // Format helper
  const fUSD = (n: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0
    }).format(n);
  };

  return (
    <div className="bg-[#0f0f0f] border border-white/10 p-5 rounded-xl space-y-6" id="what-if-trade-simulator">
      {/* Title block */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/5 pb-4">
        <div className="space-y-1">
          <span className="text-[9px] font-extrabold text-cyan-400 bg-cyan-500/10 px-2.5 py-0.5 rounded uppercase tracking-wider font-mono">
            Sandbox Simulator
          </span>
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            What-If Portfolio Trade Simulator
          </h3>
          <p className="text-[11px] text-white/40 leading-relaxed font-sans">
            Simulate dollar buys and sells to see instant adjustments in expected portfolio returns, total volatility, and implied weights.
          </p>
        </div>

        {/* Global Sizing configuration */}
        <div className="bg-[#050505] border border-white/5 p-2.5 rounded-lg flex items-center gap-3">
          <div className="space-y-0.5 font-mono">
            <span className="text-[9px] text-white/45 uppercase tracking-widest block font-bold">Simulator Sizing</span>
            <div className="flex items-center text-white font-extrabold text-xs">
              <span className="text-emerald-400 mr-0.5">$</span>
              <input
                type="number"
                min="5000"
                max="10000000"
                step="5000"
                value={targetPortfolioValue}
                onChange={(e) => setTargetPortfolioValue(Math.max(5000, Number(e.target.value) || 0))}
                className="bg-transparent border-0 outline-none w-24 p-0 text-white focus:ring-0 font-mono text-xs font-bold leading-none placeholder-white/20"
              />
            </div>
          </div>
          <HelpCircle className="w-4 h-4 text-white/30 hover:text-white transition" title="Adjust the simulated investment pot's physical sum." />
        </div>
      </div>

      {/* Predefined Trading Templates Row */}
      <div className="space-y-2">
        <span className="text-[9px] uppercase font-mono font-bold text-white/35 block tracking-widest">
          Load Scenario Templates:
        </span>
        <div className="flex flex-wrap gap-2 text-[10px] font-mono">
          <button
            onClick={() => loadScenarioTemplate("tech_hedge")}
            type="button"
            className="px-3 py-1.5 rounded-lg bg-emerald-500/5 hover:bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 hover:text-emerald-300 font-bold transition flex items-center gap-1 cursor-pointer select-none"
          >
            <Sparkles className="w-3 h-3 text-emerald-400" />
            <span>Decarbonizer & Hedger</span>
          </button>
          <button
            onClick={() => loadScenarioTemplate("bull_rush")}
            type="button"
            className="px-3 py-1.5 rounded-lg bg-purple-500/5 hover:bg-purple-500/10 border border-purple-500/20 text-purple-400 hover:text-purple-300 font-bold transition flex items-center gap-1 cursor-pointer select-none"
          >
            <TrendingUp className="w-3 h-3 text-purple-400 animate-pulse" />
            <span>Regime Shift (Risk-On)</span>
          </button>
          <button
            onClick={() => loadScenarioTemplate("equal_weighted")}
            type="button"
            className="px-3 py-1.5 rounded-lg bg-cyan-500/5 hover:bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 hover:text-cyan-300 font-bold transition flex items-center gap-1 cursor-pointer select-none"
          >
            <Percent className="w-3 h-3 text-cyan-400" />
            <span>Equal Weight Parity</span>
          </button>
          {Object.values(trades).some(v => v !== 0) && (
            <button
              onClick={resetTrades}
              type="button"
              className="px-3 py-1.5 rounded-lg bg-rose-500/5 hover:bg-rose-500/10 border border-rose-500/20 text-rose-450 hover:text-white font-bold transition flex items-center gap-1 cursor-pointer select-none ml-auto"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Sandbox</span>
            </button>
          )}
        </div>
      </div>

      {/* Asset Trading Interface Table */}
      <div className="overflow-x-auto border border-white/5 bg-[#050505] rounded-xl">
        <table className="w-full text-left text-xs border-collapse font-sans min-w-[640px]">
          <thead>
            <tr className="bg-white/[0.01] border-b border-white/5 font-mono text-[9px] uppercase tracking-wider font-extrabold text-white/35">
              <th className="p-3">Asset Classification</th>
              <th className="p-3">Baseline Holdings</th>
              <th className="p-3">What-If Trades (USD)</th>
              <th className="p-3 text-right">Simulated Sizing</th>
              <th className="p-3 text-right">Implied Weight</th>
            </tr>
          </thead>
          <tbody>
            {simulatedData.assets.map(asset => {
              const tradeVal = trades[asset.id] || 0;
              const directInput = manualTradeAmounts[asset.id] || "";
              return (
                <tr key={asset.id} className="border-b border-white/[0.03] hover:bg-white/[0.01] transition last:border-b-0">
                  {/* Title and stats */}
                  <td className="p-3 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: asset.color }} />
                      <span className="font-bold text-white/90 text-xs">{asset.name}</span>
                      {asset.ticker && (
                        <span className="bg-white/5 border border-white/10 text-[9px] font-mono px-1 rounded text-white/40">
                          {asset.ticker}
                        </span>
                      )}
                    </div>
                    <div className="flex gap-2.5 text-[10px] font-mono text-white/30">
                      <span>Ret: {(asset.expectedReturn * 100).toFixed(0)}%</span>
                      <span>Vol: {(asset.volatility * 100).toFixed(0)}%</span>
                    </div>
                  </td>

                  {/* Baseline holding sizes */}
                  <td className="p-3 font-mono">
                    <div className="text-white font-semibold leading-relaxed">
                      {fUSD(asset.value)}
                    </div>
                    <div className="text-[10px] text-white/35">
                      {asset.actualWeightPercent.toFixed(1)}% weight
                    </div>
                  </td>

                  {/* Trades inputs column */}
                  <td className="p-3 space-y-2">
                    <div className="flex items-center gap-1">
                      {/* Incremental trade buttons */}
                      <button
                        onClick={() => handleTradeAction(asset.id, -2500)}
                        type="button"
                        disabled={asset.value + tradeVal <= 0}
                        className="p-1 px-1.5 rounded bg-white/5 text-white hover:bg-rose-500/10 border border-white/5 hover:border-rose-500/15 transition text-[10px] font-mono cursor-pointer disabled:opacity-20 flex items-center justify-center"
                        title="Sell $2,500"
                      >
                        -$2.5k
                      </button>
                      
                      <button
                        onClick={() => handleTradeAction(asset.id, -10000)}
                        type="button"
                        disabled={asset.value + tradeVal < 10000}
                        className="p-1 px-1.5 rounded bg-white/5 text-white hover:bg-rose-500/10 border border-white/5 hover:border-rose-500/15 transition text-[10px] font-mono cursor-pointer disabled:opacity-20 flex items-center justify-center"
                        title="Sell $10,000"
                      >
                        -$10k
                      </button>

                      <div className="h-4 w-px bg-white/5 mx-1" />

                      <button
                        onClick={() => handleTradeAction(asset.id, 2500)}
                        type="button"
                        className="p-1 px-1.5 rounded bg-white/5 text-white hover:bg-emerald-500/10 border border-white/5 hover:border-emerald-500/15 transition text-[10px] font-mono cursor-pointer flex items-center justify-center"
                        title="Buy $2,500"
                      >
                        +$2.5k
                      </button>

                      <button
                        onClick={() => handleTradeAction(asset.id, 10000)}
                        type="button"
                        className="p-1 px-1.5 rounded bg-white/5 text-white hover:bg-emerald-500/10 border border-white/5 hover:border-emerald-500/15 transition text-[10px] font-mono cursor-pointer flex items-center justify-center"
                        title="Buy $10,000"
                      >
                        +$10k
                      </button>
                    </div>

                    {/* Custom numeric cash trade */}
                    <div className="flex items-center border border-white/5 bg-black/40 rounded-lg p-1 max-w-[270px] w-full">
                      <span className="text-white/20 text-[10px] font-mono px-1 font-bold">$</span>
                      <input
                        type="number"
                        placeholder="Amt..."
                        value={directInput}
                        onChange={(e) => setManualTradeAmounts(prev => ({ ...prev, [asset.id]: e.target.value }))}
                        className="bg-transparent border-0 outline-none w-24 p-0 text-white/80 font-mono text-[10px] focus:ring-0 leading-tight placeholder-white/25"
                      />
                      <button
                        type="button"
                        onClick={() => handleManualTradeSubmit(asset.id, true)}
                        className="text-[9px] font-mono uppercase bg-emerald-500 text-black px-2 py-0.5 rounded font-bold cursor-pointer hover:bg-emerald-400 select-none mr-1"
                      >
                        Buy
                      </button>
                      <button
                        type="button"
                        onClick={() => handleManualTradeSubmit(asset.id, false)}
                        className="text-[9px] font-mono uppercase bg-rose-500 text-white px-2 py-0.5 rounded font-bold cursor-pointer hover:bg-rose-600 select-none"
                      >
                        Sell
                      </button>
                    </div>

                    {/* Size Slider Tool */}
                    <div className="flex flex-col gap-1 mt-1.5 max-w-[270px] w-full">
                      <div className="flex justify-between items-center text-[9px] font-mono text-white/35">
                        <span>SLIDE HOLDING SIZE</span>
                        <span className="text-cyan-400/80 font-semibold">{((asset.simulatedValue / targetPortfolioValue) * 100).toFixed(0)}% weight</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max={targetPortfolioValue * 1.5}
                        step="1000"
                        value={asset.simulatedValue}
                        onChange={(e) => {
                          const valStr = e.target.value;
                          const newVal = parseFloat(valStr) || 0;
                          const baseVal = asset.value;
                          setTrades(prev => ({
                            ...prev,
                            [asset.id]: newVal - baseVal
                          }));
                        }}
                        className="w-full h-1 bg-white/10 rounded appearance-none cursor-pointer accent-cyan-400 focus:outline-none"
                      />
                    </div>
                  </td>

                  {/* Simulated resulting value */}
                  <td className="p-3 font-mono text-right">
                    <div className="text-white font-extrabold flex items-center justify-end gap-1 text-sm">
                      {fUSD(asset.simulatedValue)}
                    </div>
                    {/* Visual trade delta tags */}
                    {tradeVal !== 0 && (
                      <div className={`text-[9px] font-semibold flex items-center justify-end gap-0.5 mt-0.5 ${tradeVal > 0 ? "text-emerald-400" : "text-rose-400"}`}>
                        {tradeVal > 0 ? <Plus className="w-2.5 h-2.5" /> : <Minus className="w-2.5 h-2.5" />}
                        <span>{fUSD(Math.abs(tradeVal))}</span>
                      </div>
                    )}
                  </td>

                  {/* Implied portfolio weights */}
                  <td className="p-3 text-right">
                    <div className="font-mono text-white text-xs font-bold leading-normal">
                      {asset.simulatedWeightPercent.toFixed(1)}%
                    </div>
                    <div className="text-[10px] text-white/30 font-mono leading-none flex items-center justify-end gap-1">
                      <span>Diff:</span>
                      <span className={asset.simulatedWeightPercent - asset.actualWeightPercent > 0.05 ? "text-emerald-400" : asset.simulatedWeightPercent - asset.actualWeightPercent < -0.05 ? "text-rose-450" : "text-white/30"}>
                        {(asset.simulatedWeightPercent - asset.actualWeightPercent) > 0 ? "+" : ""}
                        {(asset.simulatedWeightPercent - asset.actualWeightPercent).toFixed(1)}%
                      </span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Recalculated comparative metrics panel */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {/* Expected Return comparing box */}
        <div className="bg-[#050505] border border-white/5 p-4 rounded-xl space-y-1.5 font-mono">
          <span className="text-[9px] uppercase text-white/35 font-bold tracking-widest block">Sim Expected Return</span>
          <div className="flex justify-between items-baseline">
            <span className="text-lg font-extrabold text-white">
              {(simulatedData.simulatedStats.expectedReturn * 100).toFixed(2)}%
            </span>
            <span className={`text-[10px] font-bold ${deltaReturn > 0.0001 ? "text-emerald-400" : deltaReturn < -0.0001 ? "text-rose-400" : "text-white/40"}`}>
              {deltaReturn > 0.0001 ? "+" : ""}
              {(deltaReturn * 100).toFixed(2)}%
            </span>
          </div>
          <div className="text-[10px] text-white/35 font-sans leading-none">
            Current Baseline: <span className="text-white/70 font-mono">{(currentStats.expectedReturn * 100).toFixed(2)}%</span>
          </div>
        </div>

        {/* Expected portfolio volatility */}
        <div className="bg-[#050505] border border-white/5 p-4 rounded-xl space-y-1.5 font-mono">
          <span className="text-[9px] uppercase text-white/35 font-bold tracking-widest block">Sim Total Volatility</span>
          <div className="flex justify-between items-baseline">
            <span className="text-lg font-extrabold text-white">
              {(simulatedData.simulatedStats.volatility * 100).toFixed(2)}%
            </span>
            <span className={`text-[10px] font-bold ${deltaVolatility < -0.0001 ? "text-emerald-400" : deltaVolatility > 0.0001 ? "text-rose-450" : "text-white/40"}`}>
              {deltaVolatility > 0.0001 ? "+" : ""}
              {(deltaVolatility * 100).toFixed(2)}%
            </span>
          </div>
          <div className="text-[10px] text-white/35 font-sans leading-none">
            Current Volatility: <span className="text-white/70 font-mono">{(currentStats.volatility * 100).toFixed(2)}%</span>
          </div>
        </div>

        {/* Sharpe Ratio */}
        <div className="bg-[#050505] border border-white/5 p-4 rounded-xl space-y-1.5 font-mono">
          <span className="text-[9px] uppercase text-white/35 font-bold tracking-widest block">Sim Sharpe Ratio</span>
          <div className="flex justify-between items-baseline">
            <span className="text-lg font-extrabold text-white">
              {simulatedData.simulatedStats.sharpeRatio.toFixed(3)}
            </span>
            <span className={`text-[10px] font-bold ${deltaSharpe > 0.001 ? "text-emerald-400" : deltaSharpe < -0.001 ? "text-rose-450" : "text-white/40"}`}>
              {deltaSharpe > 0.001 ? "+" : ""}
              {deltaSharpe.toFixed(3)}
            </span>
          </div>
          <div className="text-[10px] text-white/35 font-sans leading-none">
            Current Sharpe: <span className="text-white/70 font-mono">{currentStats.sharpeRatio.toFixed(3)}</span>
          </div>
        </div>

        {/* Aggregate Net investment size Change */}
        <div className="bg-[#050505] border border-white/5 p-4 rounded-xl space-y-1.5 font-mono">
          <span className="text-[9px] uppercase text-white/35 font-bold tracking-widest block">Net Simulated Sizing</span>
          <div className="flex justify-between items-baseline">
            <span className="text-lg font-extrabold text-white">
              {fUSD(simulatedData.finalPortfolioValue)}
            </span>
            <span className="text-[9px] font-semibold text-white/40">
              {((simulatedData.finalPortfolioValue / targetPortfolioValue) * 100).toFixed(0)}% Sized
            </span>
          </div>
          <div className="text-[10px] text-white/30 font-sans leading-none">
            Diff From Capital: <span className={`font-mono font-bold ${(simulatedData.finalPortfolioValue - targetPortfolioValue) > 1 ? "text-emerald-400" : (simulatedData.finalPortfolioValue - targetPortfolioValue) < -1 ? "text-rose-400" : "text-white/50"}`}>
              {(simulatedData.finalPortfolioValue - targetPortfolioValue) > 0 ? "+" : ""}
              {fUSD(simulatedData.finalPortfolioValue - targetPortfolioValue)}
            </span>
          </div>
        </div>
      </div>

      {/* Real-time Tail-Risk Analysis Panel */}
      <div className="p-5 bg-gradient-to-br from-[#0c0d12] to-[#040507] border border-white/10 rounded-xl space-y-4 animate-fadeIn">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="space-y-1">
            <span className="text-[9px] font-extrabold text-purple-400 bg-purple-500/10 px-2.5 py-0.5 rounded uppercase tracking-wider font-mono">
              Tail-Risk Diagnostics
            </span>
            <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              Real-time Portfolio Downside Risk (95% Confidence)
            </h4>
            <p className="text-[11px] text-white/45">
              Recalculating Value-at-Risk (VaR) and Conditional Value-at-Risk (CVaR) on a <span className="font-mono text-emerald-400">{fUSD(targetPortfolioValue)}</span> nominal base.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* VaR Recalculation Card */}
          <div className="bg-[#050505] border border-white/5 p-4 rounded-xl space-y-3">
            <div className="flex items-center gap-2 text-white/80">
              <ShieldAlert className="w-4 h-4 text-amber-500" />
              <span className="text-[11px] font-mono uppercase font-bold tracking-wider">Value-at-Risk (95% VaR - Annualized)</span>
            </div>
            
            <div className="grid grid-cols-2 gap-3 font-mono">
              <div className="bg-white/[0.01] border border-white/5 p-2 rounded-lg">
                <span className="text-[9px] text-white/35 block uppercase font-bold text-center">Baseline Portfolio</span>
                <div className="text-sm font-bold text-white text-center mt-1">
                  {fUSD(currentRisk.varDollar)}
                </div>
                <span className="text-[9px] text-white/45 block text-center">
                  {currentRisk.varPct.toFixed(2)}% of pot
                </span>
              </div>
              
              <div className="bg-cyan-500/[0.02] border border-cyan-500/10 p-2 rounded-lg">
                <span className="text-[9px] text-cyan-400/50 block uppercase font-bold text-center">Simulated Portfolio</span>
                <div className="text-sm font-bold text-cyan-400 text-center mt-1">
                  {fUSD(simulatedRisk.varDollar)}
                </div>
                <span className="text-[9px] text-cyan-300/60 block text-center">
                  {simulatedRisk.varPct.toFixed(2)}% of pot
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between bg-black/35 p-2.5 rounded-lg border border-white/5 font-mono text-[10px]">
              <span className="text-white/40 font-sans">VaR Risk Variance:</span>
              <span className={`font-bold flex items-center gap-1 ${deltaVaRDollar <= 0.01 ? "text-emerald-400" : "text-rose-400"}`}>
                {deltaVaRDollar > 0.01 ? "+" : ""}
                {fUSD(deltaVaRDollar)} ({deltaVaRPct > 0 ? "+" : ""}{deltaVaRPct.toFixed(2)}%)
              </span>
            </div>
          </div>

          {/* CVaR Recalculation Card */}
          <div className="bg-[#050505] border border-white/5 p-4 rounded-xl space-y-3">
            <div className="flex items-center gap-2 text-white/80">
              <TrendingDown className="w-4 h-4 text-rose-500" />
              <span className="text-[11px] font-mono uppercase font-bold tracking-wider">Expected Shortfall (95% CVaR / Tail-Avg Loss)</span>
            </div>

            <div className="grid grid-cols-2 gap-3 font-mono">
              <div className="bg-white/[0.01] border border-white/5 p-2 rounded-lg">
                <span className="text-[9px] text-white/35 block uppercase font-bold text-center">Baseline Portfolio</span>
                <div className="text-sm font-bold text-white text-center mt-1">
                  {fUSD(currentRisk.cvarDollar)}
                </div>
                <span className="text-[9px] text-white/45 block text-center">
                  {currentRisk.cvarPct.toFixed(2)}% of pot
                </span>
              </div>

              <div className="bg-purple-500/[0.02] border border-purple-500/10 p-2 rounded-lg">
                <span className="text-[9px] text-purple-400/50 block uppercase font-bold text-center">Simulated Portfolio</span>
                <div className="text-sm font-bold text-purple-400 text-center mt-1">
                  {fUSD(simulatedRisk.cvarDollar)}
                </div>
                <span className="text-[9px] text-purple-300/60 block text-center">
                  {simulatedRisk.cvarPct.toFixed(2)}% of pot
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between bg-black/35 p-2.5 rounded-lg border border-white/5 font-mono text-[10px]">
              <span className="text-white/40 font-sans">ES Downside Deviation:</span>
              <span className={`font-bold flex items-center gap-1 ${deltaCVaRDollar <= 0.01 ? "text-emerald-400" : "text-rose-400"}`}>
                {deltaCVaRDollar > 0.01 ? "+" : ""}
                {fUSD(deltaCVaRDollar)} ({deltaCVaRPct > 0 ? "+" : ""}{deltaCVaRPct.toFixed(2)}%)
              </span>
            </div>
          </div>
        </div>

        {/* Informative advice footnote */}
        <div className="bg-white/[0.02] border border-white/5 p-3 rounded-lg text-[10px] text-white/40 flex items-center gap-2.5">
          <Info className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" />
          <p className="leading-relaxed">
            {deltaVaRDollar < -1 ? (
              <span>Your sandbox adjustments successfully **decline maximum downside exposure** by <strong className="text-emerald-400">{fUSD(Math.abs(deltaVaRDollar))} (Annualized)</strong>. This mitigates tail-risk during market corrections.</span>
            ) : deltaVaRDollar > 1 ? (
              <span>Your sandbox adjustments **increase maximum downside exposure** by <strong className="text-rose-400">{fUSD(deltaVaRDollar)} (Annualized)</strong>. Consider pairing with a defensive hedging asset like Gold or Bonds.</span>
            ) : (
              <span>The projected downside tail-risk remains stable compared to your active allocation. Tweak individual weights to probe diversification limits.</span>
            )}
          </p>
        </div>
      </div>

      {/* Action triggers and conversion callback banner */}
      {Object.values(trades).some(v => v !== 0) && (
        <div className="p-4 bg-cyan-950/20 border border-cyan-800/30 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-4 font-sans text-xs animate-fadeIn">
          <div className="space-y-1">
            <div className="text-white font-bold flex items-center gap-1.5 uppercase tracking-wide tracking-wider text-[11px]">
              <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
              Simulated sandbox differs from actual active configuration
            </div>
            <p className="text-white/50 text-[10px] leading-relaxed">
              If the risk-to-return ratio is to your liking, you can instantly load these sandbox trade-adjusted asset weights back into the core optimizer model.
            </p>
          </div>
          
          <div className="flex gap-2">
            <button
              onClick={resetTrades}
              type="button"
              className="px-3.5 py-2 text-[11px] font-mono font-semibold bg-white/5 hover:bg-white/10 text-white border border-white/10 rounded-lg cursor-pointer transition select-none flex items-center gap-1 leading-none font-bold uppercase"
            >
              Cancel Trades
            </button>
            <button
              onClick={handleApplySimulated}
              type="button"
              className="px-3.5 py-2 text-[11px] font-mono font-semibold bg-cyan-400 hover:bg-cyan-300 text-black rounded-lg cursor-pointer transition select-none flex items-center gap-1.5 leading-none font-extrabold uppercase shadow-[0_0_15px_rgba(6,182,212,0.15)] active:scale-95"
            >
              <Check className="w-3.5 h-3.5 text-black" />
              Apply Sandbox weights to Core Mix
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
