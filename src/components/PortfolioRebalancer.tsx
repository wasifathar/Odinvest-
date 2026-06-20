/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo } from "react";
import { PortfolioAsset } from "../types";
import { 
  ArrowRightLeft, 
  TrendingUp, 
  AlertCircle, 
  HelpCircle, 
  RefreshCw, 
  Sparkles, 
  Plus, 
  DollarSign, 
  Scale, 
  ArrowDownCircle, 
  ArrowUpCircle,
  Percent,
  Check,
  History,
  Play,
  Activity
} from "lucide-react";

interface PortfolioRebalancerProps {
  assets: PortfolioAsset[];
  normalizedAssets: Array<PortfolioAsset & { normalizedWeight: number }>;
  optimizedWeights: number[] | null; // Max Sharpe allocation weights
}

interface PriceState {
  [ticker: string]: {
    price: number;
    loading: boolean;
    error: boolean;
  };
}

export default function PortfolioRebalancer({ 
  assets, 
  normalizedAssets, 
  optimizedWeights 
}: PortfolioRebalancerProps) {
  // Inputs
  const [inputMode, setInputMode] = useState<"value" | "shares">("value");
  const [targetPolicy, setTargetPolicy] = useState<"custom" | "optimized">("custom");
  const [cashInjection, setCashInjection] = useState<number>(0);
  const [driftThreshold, setDriftThreshold] = useState<number>(2.5); // 2.5% tolerance threshold

  // Tactical Rebalancing Parameter States
  const [commissionPerTrade, setCommissionPerTrade] = useState<number>(4.95);
  const [executionStyle, setExecutionStyle] = useState<"market" | "limit" | "twap">("market");
  const [rebalanceSuccessMessage, setRebalanceSuccessMessage] = useState<string | null>(null);

  // Simulated Tactical Execution logs stored persistently
  const [executionLogs, setExecutionLogs] = useState<any[]>(() => {
    try {
      const saved = localStorage.getItem("odinvest_rebalance_logs");
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.error(e);
    }
    return [
      {
        id: "tx-init-1",
        timestamp: "2026-06-18 14:32:05",
        portfolioValue: 10000,
        targetStrategy: "Max Sharpe MPT",
        tradeCount: 4,
        totalTurnover: 1850.00,
        totalFee: 31.24
      },
      {
        id: "tx-init-2",
        timestamp: "2026-06-11 09:15:33",
        portfolioValue: 9800,
        targetStrategy: "Custom Targets",
        tradeCount: 3,
        totalTurnover: 1210.00,
        totalFee: 22.84
      }
    ];
  });

  // State to track current holdings (either value or shares)
  const [holdings, setHoldings] = useState<{ [id: string]: number }>({
    tech: 4000,
    bonds: 4000,
    gold: 1500,
    crypto: 500,
  });

  const [shares, setShares] = useState<{ [id: string]: number }>({
    tech: 20,
    bonds: 40,
    gold: 8,
    crypto: 0.1,
  });

  // Cached asset prices
  const [prices, setPrices] = useState<PriceState>({});

  // Initialize values for new assets dynamically
  useEffect(() => {
    assets.forEach((asset) => {
      if (holdings[asset.id] === undefined) {
        setHoldings(prev => ({ ...prev, [asset.id]: 2500 }));
      }
      if (shares[asset.id] === undefined) {
        setShares(prev => ({ ...prev, [asset.id]: 10 }));
      }
    });
  }, [assets]);

  // Fetch prices for active tickers
  const fetchTickerPrices = async () => {
    assets.forEach((asset) => {
      const ticker = (asset.ticker || "").trim().toUpperCase();
      if (!ticker) return;

      // Update price loading state
      setPrices(prev => ({
        ...prev,
        [ticker]: { price: prev[ticker]?.price || 100.0, loading: true, error: false }
      }));

      fetch(`/api/ticker-data?ticker=${encodeURIComponent(ticker)}`)
        .then((res) => {
          if (!res.ok) throw new Error();
          return res.json();
        })
        .then((data) => {
          const fetchedPrice = data.currentPrice || 100.0;
          setPrices(prev => ({
            ...prev,
            [ticker]: { price: fetchedPrice, loading: false, error: false }
          }));
        })
        .catch(() => {
          // Graceful fallback based on asset category
          let fakePr = 100.0;
          if (ticker.includes("BTC")) fakePr = 65000.0;
          else if (ticker.includes("GLD")) fakePr = 230.0;
          else if (ticker.includes("TLT")) fakePr = 92.5;
          else if (ticker.includes("QQQ")) fakePr = 460.0;

          setPrices(prev => ({
            ...prev,
            [ticker]: { price: fakePr, loading: false, error: true }
          }));
        });
    });
  };

  useEffect(() => {
    fetchTickerPrices();
  }, [assets]);

  // Update current values from shares when pricing changes or mode toggles
  const derivedValues = useMemo(() => {
    const values: { [id: string]: number } = {};
    assets.forEach((asset) => {
      if (inputMode === "value") {
        values[asset.id] = holdings[asset.id] || 0;
      } else {
        const ticker = (asset.ticker || "").toUpperCase();
        const price = prices[ticker]?.price ?? 100.0;
        values[asset.id] = (shares[asset.id] || 0) * price;
      }
    });
    return values;
  }, [inputMode, assets, holdings, shares, prices]);

  const totalCurrentValue = useMemo(() => {
    return Object.values(derivedValues).reduce((a: number, b: number) => a + b, 0);
  }, [derivedValues]);

  const totalReplenishedValue = useMemo(() => {
    return totalCurrentValue + (Number(cashInjection) || 0);
  }, [totalCurrentValue, cashInjection]);

  // Handle manual input updates safely
  const handleValChange = (id: string, num: number) => {
    const val = isNaN(num) || num < 0 ? 0 : num;
    setHoldings(prev => ({ ...prev, [id]: val }));
  };

  const handleShareChange = (id: string, num: number) => {
    const val = isNaN(num) || num < 0 ? 0 : num;
    setShares(prev => ({ ...prev, [id]: val }));
  };

  // Rebalancing calculations
  const rebalanceData = useMemo(() => {
    return assets.map((asset, idx) => {
      const ticker = (asset.ticker || "").toUpperCase();
      const currentVal = derivedValues[asset.id] || 0;
      const currentPct = totalCurrentValue > 0 ? (currentVal / totalCurrentValue) * 100 : 0;

      // Determine target weight threshold based on strategy selection
      let targetWeightPct = 0;
      if (targetPolicy === "optimized" && optimizedWeights && optimizedWeights.length === assets.length) {
        targetWeightPct = (optimizedWeights[idx] || 0) * 100;
      } else {
        // Fallback or standard custom normalized
        const nAsset = normalizedAssets.find(na => na.id === asset.id);
        targetWeightPct = nAsset ? nAsset.normalizedWeight : (100 / assets.length);
      }

      // Ideal dollar allocation incorporating added capital
      const targetVal = (targetWeightPct / 100) * totalReplenishedValue;
      const deltaVal = targetVal - currentVal;
      const drift = currentPct - targetWeightPct;

      const price = prices[ticker]?.price ?? 100.0;
      const deltaShares = price > 0 ? deltaVal / price : 0;

      return {
        ...asset,
        ticker,
        currentVal,
        currentPct,
        targetWeightPct,
        deltaVal,
        deltaShares,
        drift,
        price,
      };
    });
  }, [assets, derivedValues, totalCurrentValue, totalReplenishedValue, targetPolicy, optimizedWeights, normalizedAssets, prices]);

  // Aggregate stats
  const totalDriftSum = useMemo(() => {
    return rebalanceData.reduce((sum, item) => sum + Math.abs(item.drift), 0) / 2;
  }, [rebalanceData]);

  const requiresAction = useMemo(() => {
    return rebalanceData.some(item => Math.abs(item.drift) >= driftThreshold);
  }, [rebalanceData, driftThreshold]);

  // Tactical Sizing & Conversion Friction Metrics Formulas
  const activeTrades = useMemo(() => {
    return rebalanceData.filter((trade) => Math.abs(trade.deltaVal) > 5.0);
  }, [rebalanceData]);

  const totalTurnover = useMemo(() => {
    return activeTrades.reduce((sum, t) => sum + Math.abs(t.deltaVal), 0);
  }, [activeTrades]);

  const estSlippageCost = useMemo(() => {
    return activeTrades.reduce((sum, trade) => {
      // Slippage factor as a function of asset volatility and routing style selection
      const baseSlippage = trade.volatility * (executionStyle === "market" ? 0.015 : executionStyle === "twap" ? 0.005 : 0.002);
      return sum + Math.abs(trade.deltaVal) * baseSlippage;
    }, 0);
  }, [activeTrades, executionStyle]);

  const totalFrictionCost = useMemo(() => {
    const flatCommissions = activeTrades.length * commissionPerTrade;
    return flatCommissions + estSlippageCost;
  }, [activeTrades, commissionPerTrade, estSlippageCost]);

  const handleExecuteRebalance = () => {
    if (activeTrades.length === 0) return;

    // Compile audit history record using high-contract details
    const newLog = {
      id: "tx-" + Date.now().toString(36),
      timestamp: new Date().toISOString().replace("T", " ").slice(0, 19),
      portfolioValue: totalReplenishedValue,
      targetStrategy: targetPolicy === "optimized" ? "Max Sharpe" : "Custom",
      tradeCount: activeTrades.length,
      totalTurnover: totalTurnover,
      totalFee: totalFrictionCost,
    };

    setExecutionLogs((prev) => {
      const next = [newLog, ...prev].slice(0, 5);
      localStorage.setItem("odinvest_rebalance_logs", JSON.stringify(next));
      return next;
    });

    // Commit calculated target positions directly back to reactive model states
    const nextHoldings: { [id: string]: number } = {};
    const nextShares: { [id: string]: number } = {};

    assets.forEach((asset, idx) => {
      const item = rebalanceData[idx];
      const targetVal = (item.targetWeightPct / 100) * totalReplenishedValue;
      const price = prices[(asset.ticker || "").toUpperCase()]?.price ?? 100.0;

      nextHoldings[asset.id] = parseFloat(targetVal.toFixed(2));
      nextShares[asset.id] = parseFloat((price > 0 ? targetVal / price : 0).toFixed(4));
    });

    setHoldings(nextHoldings);
    setShares(nextShares);
    setCashInjection(0); // absorb current cash contributions

    setRebalanceSuccessMessage(
      `Tactical rebalance executed successfully! Aligned ${activeTrades.length} coordinates using simulated ${executionStyle.toUpperCase()} orders. Reduced drift to ±0.00% across coordinates.`
    );

    setTimeout(() => {
      setRebalanceSuccessMessage(null);
    }, 6000);
  };

  return (
    <div className="bg-[#0f0f0f] border border-white/10 rounded-xl p-5 space-y-5" id="portfolio-rebalancing-tool">
      
      {/* Widget Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-white/5 pb-4">
        <div>
          <h4 className="text-xs font-bold text-cyan-400 uppercase tracking-widest font-mono flex items-center gap-1.5">
            <Scale className="w-4 h-4 text-cyan-400" />
            Portfolio Rebalancing Tool
          </h4>
          <p className="text-[11px] text-white/45 mt-1">
            Compare target vs actual weights based on current price fluctuations. Suggest buy/sell corrections.
          </p>
        </div>

        {/* Input Toggle (Value vs Share amount input) */}
        <div className="flex gap-2 w-full sm:w-auto">
          <div className="flex bg-black border border-white/10 p-0.5 rounded-lg text-[9.5px]">
            <button
              onClick={() => setInputMode("value")}
              className={`px-3 py-1 font-mono font-bold rounded-md transition ${
                inputMode === "value" ? "bg-cyan-500 text-black" : "text-white/60 hover:text-white"
              }`}
            >
              USD Values
            </button>
            <button
              onClick={() => setInputMode("shares")}
              className={`px-3 py-1 font-mono font-bold rounded-md transition ${
                inputMode === "shares" ? "bg-cyan-500 text-black" : "text-white/60 hover:text-white"
              }`}
            >
              Share Counts
            </button>
          </div>

          <button
            onClick={fetchTickerPrices}
            title="Refresh active ticker prices"
            className="p-1 px-2.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-white/60 hover:text-white transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {rebalanceSuccessMessage && (
        <div className="bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs p-3 px-4 rounded-xl flex items-start gap-2.5" id="rebalance-action-success-toast">
          <Check className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0 animate-bounce" />
          <div className="font-sans">
            <span className="font-bold">Tactical Command Complete:</span> {rebalanceSuccessMessage}
          </div>
        </div>
      )}

      {/* Control Setup Grid */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 bg-black/35 p-4 rounded-xl border border-white/5">
        
        {/* Target Allocation Strategy Selector */}
        <div className="md:col-span-4 space-y-1.5">
          <label className="text-[10px] font-bold text-white/45 uppercase tracking-wider block font-mono">
            Target Allocation Rule
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setTargetPolicy("custom")}
              className={`py-1.5 px-2 text-[10px] font-bold font-mono rounded-lg transition border text-center ${
                targetPolicy === "custom"
                  ? "bg-cyan-500/10 border-cyan-500 text-cyan-400"
                  : "bg-transparent border-white/15 text-white/60 hover:bg-white/5"
              }`}
            >
              Custom Slices
            </button>
            <button
              type="button"
              onClick={() => {
                if (optimizedWeights) {
                  setTargetPolicy("optimized");
                }
              }}
              disabled={!optimizedWeights}
              className={`py-1.5 px-2 text-[10px] font-bold font-mono rounded-lg transition border text-center relative ${
                !optimizedWeights 
                  ? "opacity-45 cursor-not-allowed border-white/5 text-white/30"
                  : targetPolicy === "optimized"
                  ? "bg-yellow-500/10 border-yellow-500 text-yellow-400"
                  : "bg-transparent border-white/15 text-white/60 hover:bg-white/5"
              }`}
            >
              Max Sharpe MPT
              {optimizedWeights && (
                <span className="absolute -top-1.5 -right-1 bg-yellow-500 text-[8px] font-extrabold text-black px-1 rounded">
                  Opt
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Drift Threshold Slider */}
        <div className="md:col-span-4 space-y-1.5">
          <div className="flex justify-between items-center text-[10px] font-mono">
            <span className="font-bold text-white/45 uppercase tracking-wider">Drift Tolerance Limit</span>
            <span className="text-cyan-400 font-extrabold">±{driftThreshold}%</span>
          </div>
          <div className="flex items-center gap-2">
            <Percent className="w-4 h-4 text-white/30" />
            <input
              type="range"
              min="0.5"
              max="10.0"
              step="0.5"
              value={driftThreshold}
              onChange={(e) => setDriftThreshold(parseFloat(e.target.value))}
              className="w-full h-1.5 bg-white/10 rounded-lg appearance-none cursor-pointer accent-cyan-400"
            />
          </div>
        </div>

        {/* Wealth Infusion Input */}
        <div className="md:col-span-4 space-y-1.5">
          <label className="text-[10px] font-bold text-white/45 uppercase tracking-wider block font-mono">
            Cash Contribution ($)
          </label>
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-white/30">
              <DollarSign className="w-3.5 h-3.5" />
            </div>
            <input
              type="number"
              min="0"
              placeholder="0"
              value={cashInjection || ""}
              onChange={(e) => setCashInjection(Math.max(0, parseFloat(e.target.value) || 0))}
              className="w-full bg-black border border-white/15 rounded-lg pl-8 pr-3 py-2 text-xs font-mono text-white placeholder-white/20 focus:outline-none focus:border-cyan-500 text-right"
            />
          </div>
        </div>

      </div>

      {/* Asset Reconciliation Table */}
      <div className="overflow-x-auto rounded-xl border border-white/5">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-black/40 border-b border-white/10 font-mono text-[9px] text-white/35 uppercase tracking-wider">
              <th className="p-3">Asset & Ticker</th>
              <th className="p-3 text-right">Current Price</th>
              <th className="p-3 text-right">Holdings</th>
              <th className="p-3 text-right">Actual Weight</th>
              <th className="p-3 text-right">Target Weight</th>
              <th className="p-3 text-right">Drift</th>
              <th className="p-3 text-right">Drift Alert</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5 bg-black/10">
            {rebalanceData.map((asset) => {
              const isDrifted = Math.abs(asset.drift) >= driftThreshold;
              const formattedPrice = prices[asset.ticker]?.loading 
                ? "Loading..." 
                : `$${asset.price.toFixed(2)}`;

              return (
                <tr key={asset.id} className="hover:bg-white/[0.02] transition">
                  <td className="p-3">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: asset.color }} />
                      <div>
                        <div className="font-semibold text-white">{asset.name}</div>
                        <div className="text-[9.5px] font-mono text-white/35 font-bold">{asset.ticker}</div>
                      </div>
                    </div>
                  </td>
                  <td className="p-3 text-right font-mono text-white">
                    {formattedPrice}
                    {prices[asset.ticker]?.error && (
                      <span className="block text-[8px] text-orange-400 font-sans italic">Estimated</span>
                    )}
                  </td>
                  
                  {/* Dynamic holdings inputs */}
                  <td className="p-3 text-right">
                    {inputMode === "value" ? (
                      <div className="inline-flex items-center gap-1.5 bg-black/40 border border-white/10 rounded px-2 py-1 max-w-[150px] w-full">
                        <span className="text-[10px] text-white/30">$</span>
                        <input
                          type="number"
                          value={holdings[asset.id] === undefined ? "" : holdings[asset.id]}
                          onChange={(e) => handleValChange(asset.id, parseFloat(e.target.value))}
                          className="w-full bg-transparent border-none text-right font-mono text-white focus:outline-none text-[11px]"
                        />
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 bg-black/40 border border-white/10 rounded px-2 py-1 max-w-[150px] w-full">
                        <input
                          type="number"
                          step="any"
                          value={shares[asset.id] === undefined ? "" : shares[asset.id]}
                          onChange={(e) => handleShareChange(asset.id, parseFloat(e.target.value))}
                          className="w-full bg-transparent border-none text-right font-mono text-white focus:outline-none text-[11px]"
                        />
                        <span className="text-[9px] text-white/30 font-mono">sh</span>
                      </div>
                    )}
                    <span className="block text-[9px] text-white/35 mt-0.5">
                      ${asset.currentVal.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                    </span>
                  </td>

                  {/* Actual vs Target weights */}
                  <td className="p-3 text-right font-mono text-white/70">
                    {asset.currentPct.toFixed(1)}%
                  </td>
                  <td className="p-3 text-right font-mono text-white font-semibold">
                    {asset.targetWeightPct.toFixed(1)}%
                  </td>

                  {/* Drift Percentage progress */}
                  <td className={`p-3 text-right font-mono font-bold ${
                    asset.drift > 0 ? "text-emerald-400" : asset.drift < 0 ? "text-rose-400" : "text-white/55"
                  }`}>
                    {asset.drift > 0 ? "+" : ""}{asset.drift.toFixed(1)}%
                  </td>

                  {/* Red/Green Drift triggers */}
                  <td className="p-3 text-right">
                    {isDrifted ? (
                      <span className="inline-flex items-center justify-center text-[10px] font-mono px-2 py-0.5 rounded-full font-bold bg-rose-500/10 text-rose-400 border border-rose-500/25 animate-pulse">
                        Drift Alert
                      </span>
                    ) : (
                      <span className="inline-flex items-center justify-center text-[10px] font-mono px-2 py-0.5 rounded-full font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/15">
                        Aligned
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Suggested Trade Orders Execution Sheet */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        
        {/* Left Side Trade Recommendations List */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-black/45 p-4 rounded-xl border border-white/5 space-y-4">
            <div className="flex justify-between items-center text-xs">
              <h5 className="font-bold text-white uppercase font-mono flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-cyan-400" />
                Optimal Corrective Trade Orders
              </h5>
              <div className="text-[10px] text-white/35 font-mono">
                Total Portfolio Value:{" "}
                <strong className="text-white">${totalReplenishedValue.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong>
              </div>
            </div>

            <div className="space-y-2.5">
              {rebalanceData.map((trade) => {
                const isActionable = Math.abs(trade.deltaVal) > 5; // skip tiny fractions under $5
                const isBuy = trade.deltaVal > 0;

                return (
                  <div 
                    key={trade.id}
                    className={`flex flex-col sm:flex-row justify-between items-start sm:items-center p-3.5 rounded-xl border transition ${
                      !isActionable 
                        ? "bg-[#141416]/40 border-white/5 opacity-55"
                        : isBuy
                        ? "bg-emerald-500/5 border-emerald-500/15"
                        : "bg-rose-500/5 border-rose-500/15"
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`p-2 rounded-lg ${
                        !isActionable 
                          ? "bg-white/5 text-white/40" 
                          : isBuy 
                          ? "bg-emerald-500/10 text-emerald-400" 
                          : "bg-rose-500/10 text-rose-400"
                      }`}>
                        {isBuy ? <ArrowUpCircle className="w-5 h-5" /> : <ArrowDownCircle className="w-5 h-5" />}
                      </div>
                      <div>
                        <span className="text-[10px] font-bold text-white/40 uppercase font-mono block">
                          {isBuy ? "BUY ORDER" : "SELL ORDER"}
                        </span>
                        <span className="font-semibold text-white">
                          {isBuy ? "Buy " : "Sell "}{trade.name} ({trade.ticker})
                        </span>
                      </div>
                    </div>

                    <div className="sm:text-right mt-2 sm:mt-0 font-mono">
                      {isActionable ? (
                        <>
                          <div className={`text-sm font-extrabold ${isBuy ? "text-emerald-400" : "text-rose-400"}`}>
                            {isBuy ? "+" : ""}${Math.abs(trade.deltaVal).toLocaleString(undefined, { maximumFractionDigits: 2 })}
                          </div>
                          <div className="text-[10px] text-white/40">
                            {isBuy ? "Acquire " : "Dispose "}{Math.abs(trade.deltaShares).toFixed(4)} shares @ ${trade.price.toFixed(2)}
                          </div>
                        </>
                      ) : (
                        <div className="text-[10px] text-white/35 italic">No trade suggested (Holding is safe)</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tactical Sizing & Trade Execution Console */}
          <div className="p-4 bg-gradient-to-br from-emerald-500/[0.03] to-transparent border border-emerald-500/15 rounded-xl space-y-4 pt-4 shadow-inner" id="tactical-rebalancing-module">
            <div className="flex justify-between items-center border-b border-white/5 pb-2.5">
              <div className="flex items-center gap-2">
                <div className="p-1.5 rounded bg-emerald-500/10 border border-emerald-500/15">
                  <Activity className="w-4 h-4 text-emerald-400" />
                </div>
                <div>
                  <h6 className="text-xs font-bold text-white uppercase font-mono tracking-wider">Tactical Execution Console</h6>
                  <p className="text-[9.5px] text-white/45 font-sans">Simulate and execute asset clearing transfers back to target weight based on real-time factors</p>
                </div>
              </div>
              
              <span className="text-[9px] font-extrabold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded font-mono uppercase tracking-widest border border-emerald-500/20">
                Live Routing
              </span>
            </div>

            {/* Execution Parameters */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Routing Algorithm */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-white/45 uppercase tracking-wider block font-mono">
                  Routing Rule / Algorithmic Style
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(["market", "limit", "twap"] as const).map((style) => (
                    <button
                      key={style}
                      type="button"
                      onClick={() => setExecutionStyle(style)}
                      className={`py-1.5 px-1 text-[9.5px] font-bold font-mono rounded border text-center uppercase tracking-wide cursor-pointer transition-all ${
                        executionStyle === style
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-400 shadow-sm shadow-emerald-500/10"
                          : "bg-black/40 border-white/10 text-white/50 hover:text-white hover:bg-black/60"
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-white/35 font-sans leading-relaxed">
                  {executionStyle === "market" && "Aggressive instant filling. Suffers standard retail bid-ask spread cost (1.2% vol-adjusted slippage)."}
                  {executionStyle === "limit" && "Optimized quiet passive routing. Saves up to 80% on standard spread friction (0.2% vol-adjusted)."}
                  {executionStyle === "twap" && "Time-Weighted volume slice. Dampens liquidity impact on large block rebalancing (0.5% vol-adjusted)."}
                </p>
              </div>

              {/* Financial Agency Fees */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-white/45 uppercase tracking-wider block font-mono">
                  Brokerage Ticket Commission
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {([0.00, 4.95, 9.95] as const).map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setCommissionPerTrade(val)}
                      className={`py-1.5 px-1 text-[9.5px] font-bold font-mono rounded border text-center cursor-pointer transition-all ${
                        commissionPerTrade === val
                          ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-400 shadow-sm shadow-emerald-500/10"
                          : "bg-black/40 border-white/10 text-white/50 hover:text-white hover:bg-black/60"
                      }`}
                    >
                      {val === 0 ? "Free ($0)" : `$${val}`}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-white/35 font-sans leading-relaxed">
                  Broker/custodian processing cost multiplied by {activeTrades.length} coordinates requiring buy/sell trades.
                </p>
              </div>
            </div>

            {/* Sizing & Friction Estimations Matrix */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5 bg-black/55 p-3 px-3.5 rounded-xl border border-white/5 font-mono text-[10.5px]">
              <div className="space-y-0.5">
                <span className="text-white/35 text-[9px] block uppercase font-bold tracking-wider">Turnover Volume</span>
                <span className="text-white font-extrabold text-xs">${totalTurnover.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-white/35 text-[9px] block uppercase font-bold tracking-wider">Flat Ticket Fees</span>
                <span className="text-white font-extrabold text-xs">${(activeTrades.length * commissionPerTrade).toFixed(2)}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-white/35 text-[9px] block uppercase font-bold tracking-wider">Est. Vol Slippage</span>
                <span className="text-white font-extrabold text-xs">${estSlippageCost.toFixed(2)}</span>
              </div>
              <div className="space-y-0.5">
                <span className="text-emerald-400/80 text-[9px] block uppercase font-bold tracking-wider">Conversion Friction</span>
                <span className="text-emerald-400 font-extrabold text-xs">
                  ${totalFrictionCost.toFixed(2)}{" "}
                  <span className="text-[9px] font-normal text-emerald-400/55">
                    ({totalTurnover > 0 ? ((totalFrictionCost / totalTurnover) * 100).toFixed(2) : 0}%)
                  </span>
                </span>
              </div>
            </div>

            {/* Simulator Trigger */}
            <div className="flex justify-between pt-1.5 gap-4 items-center">
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-ping"></span>
                <span className="text-[9.5px] italic text-white/40 font-mono">
                  {activeTrades.length > 0 
                    ? `Quant quantities ready: ${activeTrades.length} trades` 
                    : "Coordinates perfectly in-spec"
                  }
                </span>
              </div>
              
              <button
                type="button"
                onClick={handleExecuteRebalance}
                disabled={activeTrades.length === 0}
                className="bg-emerald-500 hover:bg-emerald-400 disabled:bg-[#121212] border border-transparent disabled:border-white/5 text-black disabled:text-white/30 font-mono font-bold uppercase tracking-wider text-[10px] px-4 py-2.5 rounded-lg flex items-center gap-2 select-none active:scale-95 transition-all cursor-pointer shadow-md"
              >
                <Play className="w-3.5 h-3.5 fill-current text-black" />
                Commit Tactical Rebalance
              </button>
            </div>
          </div>
        </div>

        {/* Right Side Diagnostic & History ledger columns */}
        <div className="lg:col-span-4 flex flex-col justify-between space-y-4">
          <div className="bg-[#0f0f11] border border-white/10 p-4 rounded-xl flex flex-col justify-between h-full space-y-4">
            <div className="space-y-4">
              <span className="text-[10px] font-bold text-white/45 uppercase tracking-wider block font-mono">
                Rebalance Diagnostics
              </span>

              <div className="space-y-3.5 text-xs font-mono">
                <div>
                  <span className="text-white/35 text-[10px] block font-bold uppercase tracking-wider">Average Drift Level</span>
                  <span className="text-sm text-cyan-400 font-extrabold">±{totalDriftSum.toFixed(2)}%</span>
                  <p className="text-[9px] text-white/35 font-sans mt-0.5 leading-normal">
                    Normalized aggregate portfolio divergence threshold.
                  </p>
                </div>

                <div>
                  <span className="text-white/35 text-[10px] block font-bold uppercase tracking-wider">Contribution Impact</span>
                  <span className="text-sm text-white font-extrabold">+${cashInjection.toLocaleString()}</span>
                  <p className="text-[9px] text-white/35 font-sans mt-0.5 leading-normal">
                    Injecting cash allows purchasing underweight slots directly, limiting liquidating taxable sales events.
                  </p>
                </div>

                <div className="pt-2">
                  {requiresAction ? (
                    <div className="p-3 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-lg flex items-start gap-2 text-[10.5px]">
                      <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                      <div className="font-sans">
                        <strong className="block text-white font-mono text-[10px] uppercase font-bold text-rose-400">Rebalance Advised</strong>
                        One or more assets exceed the target limit drift tolerance (±{driftThreshold}%).
                      </div>
                    </div>
                  ) : (
                    <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-lg flex items-start gap-2 text-[10.5px]">
                      <Check className="w-4 h-4 mt-0.5 flex-shrink-0" />
                      <div className="font-sans">
                        <strong className="block text-white font-mono text-[10px] uppercase font-bold text-emerald-400">Optimal Alignment</strong>
                        All allocations are within the expected bounds.
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="bg-cyan-500/5 p-3 rounded-xl border border-cyan-500/10 space-y-1.5 mt-auto">
              <span className="text-[10px] font-bold text-cyan-400 uppercase tracking-widest font-mono flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" />
                Rebalance Tip
              </span>
              <p className="text-[10px] text-white/45 leading-relaxed font-sans normal-case">
                Select the <strong>Max Sharpe MPT rule</strong> to sync your portfolio targets directly with the mathematical frontier results!
              </p>
            </div>
          </div>

          {/* Audit History Ledger Card */}
          <div className="bg-[#0f0f11] p-4 rounded-xl border border-white/10 space-y-3" id="rebalance-audit-ledger-card">
            <div className="flex justify-between items-center pb-2 border-b border-white/5">
              <h5 className="font-bold text-white text-[10.5px] uppercase font-mono flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-cyan-400" />
                Audit Execution History
              </h5>
              
              {executionLogs.length > 0 && (
                <button
                  onClick={() => {
                    setExecutionLogs([]);
                    localStorage.removeItem("odinvest_rebalance_logs");
                  }}
                  className="text-[9px] font-bold text-rose-400 hover:text-rose-300 uppercase font-mono tracking-wider bg-transparent shadow-none border-none p-0 cursor-pointer"
                >
                  Clear Logs
                </button>
              )}
            </div>

            {executionLogs.length === 0 ? (
              <div className="text-[10px] text-neutral-500 py-6 text-center italic font-sans">
                No recent executions compiled.
              </div>
            ) : (
              <div className="space-y-2 max-h-[145px] overflow-y-auto pr-1">
                {executionLogs.map((log) => (
                  <div key={log.id} className="p-2.5 rounded bg-black/60 border border-white/5 text-[9.5px] font-mono leading-tight space-y-1">
                    <div className="flex justify-between items-center">
                      <span className="text-white/45 text-[8.5px]">{log.timestamp}</span>
                      <span className="text-cyan-400 font-extrabold uppercase text-[8px] bg-cyan-950/40 border border-cyan-500/10 px-1.5 rounded">{log.targetStrategy}</span>
                    </div>
                    
                    <div className="flex justify-between text-white/80">
                      <span>Value: <strong className="text-white">${log.portfolioValue.toLocaleString()}</strong></span>
                      <span>Trades: <strong className="text-white">{log.tradeCount}</strong></span>
                    </div>

                    <div className="flex justify-between text-[9px] font-semibold border-t border-white/[0.03] pt-1 mt-1 text-white/45">
                      <span>Volume: <strong className="text-white/70">${log.totalTurnover.toLocaleString(undefined, { maximumFractionDigits: 1 })}</strong></span>
                      <span>Friction: <strong className="text-rose-400/85">${log.totalFee.toFixed(2)}</strong></span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

      </div>

    </div>
  );
}
