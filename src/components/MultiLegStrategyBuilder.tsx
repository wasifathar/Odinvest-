/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo, FormEvent } from "react";
import { 
  BarChart, 
  Plus, 
  Trash2, 
  ArrowUpRight, 
  Sparkles, 
  HelpCircle, 
  RotateCcw,
  Percent,
  CheckCircle2,
  TrendingUp,
  Copy,
  ArrowRightLeft,
  Info
} from "lucide-react";
import { 
  ResponsiveContainer, 
  ComposedChart, 
  Line, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ReferenceLine,
  Legend
} from "recharts";

export interface StrategyLeg {
  id: string;
  type: "call" | "put";
  action: "buy" | "sell";
  strike: number;
  premium: number;
  quantity: number;
}

interface MultiLegStrategyBuilderProps {
  currentSpotPrice?: number;
}

// Predefined option strategy templates to quickly populate the workspace
const STRATEGY_TEMPLATES = [
  {
    name: "Classic Bull Call Spread",
    desc: "Long lower strike call, short higher strike call. Capital-efficient bullish play.",
    legs: (spot: number): StrategyLeg[] => [
      { id: "leg-1", type: "call", action: "buy", strike: Math.round(spot * 0.98), premium: parseFloat((spot * 0.04).toFixed(2)), quantity: 1 },
      { id: "leg-2", type: "call", action: "sell", strike: Math.round(spot * 1.04), premium: parseFloat((spot * 0.015).toFixed(2)), quantity: 1 }
    ]
  },
  {
    name: "Bear Put Spread",
    desc: "Long higher strike put, short lower strike put. Protected bearish strategy with capped loss.",
    legs: (spot: number): StrategyLeg[] => [
      { id: "leg-1", type: "put", action: "buy", strike: Math.round(spot * 1.02), premium: parseFloat((spot * 0.038).toFixed(2)), quantity: 1 },
      { id: "leg-2", type: "put", action: "sell", strike: Math.round(spot * 0.96), premium: parseFloat((spot * 0.012).toFixed(2)), quantity: 1 }
    ]
  },
  {
    name: "Iron Condor (Neutral)",
    desc: "A range-bound play selling an OTM bear call spread and OTM bull put spread.",
    legs: (spot: number): StrategyLeg[] => [
      { id: "leg-1", type: "put", action: "buy", strike: Math.round(spot * 0.90), premium: parseFloat((spot * 0.007).toFixed(2)), quantity: 1 },
      { id: "leg-2", type: "put", action: "sell", strike: Math.round(spot * 0.94), premium: parseFloat((spot * 0.018).toFixed(2)), quantity: 1 },
      { id: "leg-3", type: "call", action: "sell", strike: Math.round(spot * 1.06), premium: parseFloat((spot * 0.021).toFixed(2)), quantity: 1 },
      { id: "leg-4", type: "call", action: "buy", strike: Math.round(spot * 1.10), premium: parseFloat((spot * 0.009).toFixed(2)), quantity: 1 }
    ]
  },
  {
    name: "Long Straddle (Vol Play)",
    desc: "Buy ATM call and ATM put. Capitalizes on severe macro breakouts in either direction.",
    legs: (spot: number): StrategyLeg[] => [
      { id: "leg-1", type: "call", action: "buy", strike: Math.round(spot), premium: parseFloat((spot * 0.032).toFixed(2)), quantity: 1 },
      { id: "leg-2", type: "put", action: "buy", strike: Math.round(spot), premium: parseFloat((spot * 0.03).toFixed(2)), quantity: 1 }
    ]
  },
  {
    name: "Long Butterfly Spread",
    desc: "Premium play combining a bull spread and bear spread with joint center short strikes.",
    legs: (spot: number): StrategyLeg[] => [
      { id: "leg-1", type: "call", action: "buy", strike: Math.round(spot * 0.95), premium: parseFloat((spot * 0.052).toFixed(2)), quantity: 1 },
      { id: "leg-2", type: "call", action: "sell", strike: Math.round(spot), premium: parseFloat((spot * 0.025).toFixed(2)), quantity: 2 },
      { id: "leg-3", type: "call", action: "buy", strike: Math.round(spot * 1.05), premium: parseFloat((spot * 0.008).toFixed(2)), quantity: 1 }
    ]
  }
];

export default function MultiLegStrategyBuilder({ currentSpotPrice = 150 }: MultiLegStrategyBuilderProps) {
  const [spotPrice, setSpotPrice] = useState<number>(currentSpotPrice);
  const [editingStrategy, setEditingStrategy] = useState<"A" | "B">("A");
  const [showOverlay, setShowOverlay] = useState<boolean>(true);

  // Separate states for Strategy A and Strategy B option portfolios
  const [legsA, setLegsA] = useState<StrategyLeg[]>([
    { id: "a1", type: "call", action: "buy", strike: Math.round(currentSpotPrice * 1.0), premium: 6.50, quantity: 1 },
    { id: "a2", type: "call", action: "sell", strike: Math.round(currentSpotPrice * 1.05), premium: 2.20, quantity: 1 }
  ]);

  const [legsB, setLegsB] = useState<StrategyLeg[]>([
    { id: "b1", type: "put", action: "buy", strike: Math.round(currentSpotPrice * 1.0), premium: 5.80, quantity: 1 },
    { id: "b2", type: "put", action: "sell", strike: Math.round(currentSpotPrice * 0.95), premium: 1.90, quantity: 1 }
  ]);

  // Handle template selection for current active workspace (A or B)
  const handleSelectTemplate = (templateIndex: number) => {
    const t = STRATEGY_TEMPLATES[templateIndex];
    if (t) {
      const generatedLegs = t.legs(spotPrice).map((l, index) => ({
        ...l,
        id: `${editingStrategy.toLowerCase()}-${Date.now()}-${index}`
      }));
      if (editingStrategy === "A") {
        setLegsA(generatedLegs);
      } else {
        setLegsB(generatedLegs);
      }
    }
  };

  // Clone/copy utilities to compare derivatives side-by-side easily
  const handleCloneToOther = (from: "A" | "B") => {
    if (from === "A") {
      setLegsB(legsA.map((l, index) => ({
        ...l,
        id: `b-copied-${Date.now()}-${index}`
      })));
    } else {
      setLegsA(legsB.map((l, index) => ({
        ...l,
        id: `a-copied-${Date.now()}-${index}`
      })));
    }
  };

  // Add a blank contract leg
  const handleAddLeg = () => {
    const id = `leg-${Date.now()}`;
    const newLeg: StrategyLeg = {
      id,
      type: "call",
      action: "buy",
      strike: Math.round(spotPrice),
      premium: parseFloat((spotPrice * 0.03).toFixed(2)),
      quantity: 1
    };
    if (editingStrategy === "A") {
      setLegsA([...legsA, newLeg]);
    } else {
      setLegsB([...legsB, newLeg]);
    }
  };

  // Delete leg from current active workspace
  const handleDeleteLeg = (id: string) => {
    if (editingStrategy === "A") {
      setLegsA(legsA.filter(l => l.id !== id));
    } else {
      setLegsB(legsB.filter(l => l.id !== id));
    }
  };

  // Update specific fields of a contract leg
  const handleUpdateLeg = (id: string, updates: Partial<StrategyLeg>) => {
    if (editingStrategy === "A") {
      setLegsA(legsA.map(l => l.id === id ? { ...l, ...updates } : l));
    } else {
      setLegsB(legsB.map(l => l.id === id ? { ...l, ...updates } : l));
    }
  };

  // Reset entire playground
  const handleReset = () => {
    setSpotPrice(currentSpotPrice);
    setLegsA([
      { id: "a1", type: "call", action: "buy", strike: Math.round(currentSpotPrice * 1.0), premium: 6.50, quantity: 1 },
      { id: "a2", type: "call", action: "sell", strike: Math.round(currentSpotPrice * 1.05), premium: 2.20, quantity: 1 }
    ]);
    setLegsB([
      { id: "b1", type: "put", action: "buy", strike: Math.round(currentSpotPrice * 1.0), premium: 5.80, quantity: 1 },
      { id: "b2", type: "put", action: "sell", strike: Math.round(currentSpotPrice * 0.95), premium: 1.90, quantity: 1 }
    ]);
    setEditingStrategy("A");
    setShowOverlay(true);
  };

  // Generate coordinates for the aggregate payoff diagram with full overlay compatibility
  const payoffData = useMemo(() => {
    const activeLegs = [...legsA, ...(showOverlay ? legsB : [])];
    if (activeLegs.length === 0) return [];

    // Calculate dynamic boundary strikes to plot around
    const strikes = activeLegs.map(l => l.strike);
    const minStrike = Math.min(...strikes, spotPrice);
    const maxStrike = Math.max(...strikes, spotPrice);

    // Zoom out bounds
    const rangeMin = Math.max(0, Math.floor(minStrike * 0.70));
    const rangeMax = Math.ceil(maxStrike * 1.30);
    const step = Math.max(1, Math.round((rangeMax - rangeMin) / 100));

    const plotData: any[] = [];

    // Auxiliary math function to compute exact payoff value at target stock price
    const calculateTotalPnL = (legList: StrategyLeg[], priceIdx: number) => {
      let totalPnLValue = 0;
      legList.forEach(leg => {
        const optionPayoff = leg.type === "call" 
          ? Math.max(0, priceIdx - leg.strike) 
          : Math.max(0, leg.strike - priceIdx);

        let legProfit = 0;
        if (leg.action === "buy") {
          legProfit = (optionPayoff - leg.premium) * 100 * leg.quantity;
        } else {
          legProfit = (leg.premium - optionPayoff) * 100 * leg.quantity;
        }
        totalPnLValue += legProfit;
      });
      return totalPnLValue;
    };

    for (let price = rangeMin; price <= rangeMax; price += step) {
      const pnlA = calculateTotalPnL(legsA, price);
      const pnlB = calculateTotalPnL(legsB, price);

      plotData.push({
        price: parseFloat(price.toFixed(1)),
        "Strategy A Net P&L ($)": parseFloat(pnlA.toFixed(2)),
        "Strategy B Net P&L ($)": showOverlay ? parseFloat(pnlB.toFixed(2)) : null,
        // Helper indicators for coloring A Profit/Loss
        "Profit A": pnlA >= 0 ? parseFloat(pnlA.toFixed(2)) : null,
        "Loss A": pnlA < 0 ? parseFloat(pnlA.toFixed(2)) : null,
        // Helper indicators for coloring B Profit/Loss
        "Profit B": showOverlay && pnlB >= 0 ? parseFloat(pnlB.toFixed(2)) : null,
        "Loss B": showOverlay && pnlB < 0 ? parseFloat(pnlB.toFixed(2)) : null,
      });
    }

    return plotData;
  }, [legsA, legsB, showOverlay, spotPrice]);

  // Compute stats for current portfolios
  const computeStrategyStats = (legList: StrategyLeg[], payoffKey: string) => {
    if (legList.length === 0 || payoffData.length === 0) return null;

    const pnlValues = payoffData.map(d => d[payoffKey]).filter(v => v !== null && v !== undefined) as number[];
    if (pnlValues.length === 0) return null;

    const maxProfit = Math.max(...pnlValues);
    const maxLoss = Math.min(...pnlValues);

    let netPremiumCost = 0;
    legList.forEach(l => {
      const scale = l.quantity * 100;
      if (l.action === "buy") {
        netPremiumCost += l.premium * scale;
      } else {
        netPremiumCost -= l.premium * scale;
      }
    });

    const isDebit = netPremiumCost >= 0;

    // Linear interpolation loop to extract precise breakevens points where curve crosses zero line
    const breakevens: number[] = [];
    for (let i = 1; i < payoffData.length; i++) {
      const prev = payoffData[i - 1];
      const curr = payoffData[i];
      const prevY = prev[payoffKey];
      const currY = curr[payoffKey];

      if (prevY === null || currY === null) continue;

      if ((prevY < 0 && currY >= 0) || (prevY >= 0 && currY < 0)) {
        const ratio = Math.abs(prevY) / (Math.abs(prevY) + Math.abs(currY));
        const priceCross = prev.price + ratio * (curr.price - prev.price);
        breakevens.push(parseFloat(priceCross.toFixed(1)));
      }
    }

    // Heuristics regarding infinite risk or reward bounds
    const strikesList = legList.map(l => l.strike);
    const maxStrikeInLegs = Math.max(...strikesList, spotPrice);
    const minStrikeInLegs = Math.min(...strikesList, spotPrice);
    
    // Evaluate right endpoint derivative trends
    const pathTrendRight = (pnlValues[pnlValues.length - 1] - pnlValues[pnlValues.length - 2]);
    const pathTrendLeft = (pnlValues[1] - pnlValues[0]);

    const isMaxProfitUnlimited = pathTrendRight > 0.05 || pathTrendLeft < -0.05;
    const isMaxLossUnlimited = pathTrendRight < -0.05 || pathTrendLeft > 0.05;

    return {
      maxProfit: isMaxProfitUnlimited ? Infinity : maxProfit,
      maxLoss: isMaxLossUnlimited ? -Infinity : maxLoss,
      netPremiumCost,
      isDebit,
      breakevens,
    };
  };

  const statsA = useMemo(() => {
    return computeStrategyStats(legsA, "Strategy A Net P&L ($)");
  }, [payoffData, legsA]);

  const statsB = useMemo(() => {
    return computeStrategyStats(legsB, "Strategy B Net P&L ($)");
  }, [payoffData, legsB]);

  return (
    <div className="bg-[#0f0f12] border border-white/10 rounded-xl p-5 space-y-5 animate-fade-in" id="multi-leg-strategy-builder">
      {/* Block Header component */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h4 className="text-xs font-bold text-yellow-500 uppercase tracking-widest font-mono flex items-center gap-1.5">
              <BarChart className="w-4 h-4 text-yellow-500 animate-pulse shrink-0" />
              Options Strategy Comparison Playground
            </h4>
            <span className="text-[8px] bg-yellow-500/10 text-yellow-405 font-bold px-1.5 py-0.5 rounded uppercase font-mono tracking-wider">
              NEW: Strategy Overlay Active
            </span>
          </div>
          <p className="text-[10px] text-white/45">
            Construct and visual-overlay two independent options strategies (A vs B) in a single unified diagram. Contrast payout thresholds, profitability indices, and break-even intervals.
          </p>
        </div>

        {/* Global Stock Index spot controls */}
        <div className="flex flex-wrap items-center gap-3.5 bg-black/45 border border-white/5 p-2 rounded-xl w-full lg:w-auto">
          <div className="space-y-0.5">
            <span className="text-[8.5px] text-white/35 font-mono uppercase block">Index Spot Price</span>
            <div className="flex items-center gap-1 font-mono text-xs">
              <span className="text-white/30">$</span>
              <input
                type="number"
                value={spotPrice}
                onChange={(e) => setSpotPrice(Math.max(1, parseFloat(e.target.value) || 0))}
                className="w-16 bg-transparent outline-none text-white font-extrabold focus:text-yellow-500"
                step="1"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="p-1.5 px-3 bg-white/5 hover:bg-white/10 rounded-lg text-[9px] uppercase font-mono font-bold text-white/60 hover:text-white flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-yellow-550 shrink-0" />
            Reset All
          </button>
        </div>
      </div>

      {/* Strategy Selector Tabs & Synchronization toolbar */}
      <div className="bg-[#09090b] border border-white/5 p-3 rounded-xl flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex bg-black p-1 border border-white/10 rounded-lg">
            <button
              onClick={() => setEditingStrategy("A")}
              className={`px-3 py-1.5 text-[10px] font-mono font-extrabold uppercase rounded transition flex items-center gap-1.5 cursor-pointer ${
                editingStrategy === "A" 
                  ? "bg-amber-500 text-black font-black" 
                  : "text-white/60 hover:text-white"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${editingStrategy === "A" ? "bg-black" : "bg-amber-400"}`}></span>
              Edit Strategy A ({legsA.length})
            </button>
            <button
              onClick={() => setEditingStrategy("B")}
              className={`px-3 py-1.5 text-[10px] font-mono font-extrabold uppercase rounded transition flex items-center gap-1.5 cursor-pointer ${
                editingStrategy === "B" 
                  ? "bg-cyan-500 text-black font-black" 
                  : "text-white/60 hover:text-white"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${editingStrategy === "B" ? "bg-black" : "bg-cyan-405"}`}></span>
              Edit Strategy B ({legsB.length})
            </button>
          </div>

          <div className="flex items-center gap-1.5 bg-black/60 border border-white/10 p-1 rounded-lg">
            <button
              onClick={() => handleCloneToOther("A")}
              className="px-2 py-1.5 text-[9px] font-mono font-bold uppercase text-white/50 hover:text-white hover:bg-white/5 rounded transition flex items-center gap-1 cursor-pointer"
              title="Copy all Strategy A contract legs into Strategy B"
            >
              <Copy className="w-3 h-3 text-amber-500" /> Convert A → B
            </button>
            <span className="text-white/10">|</span>
            <button
              onClick={() => handleCloneToOther("B")}
              className="px-2 py-1.5 text-[9px] font-mono font-bold uppercase text-white/50 hover:text-white hover:bg-white/5 rounded transition flex items-center gap-1 cursor-pointer"
              title="Copy all Strategy B contract legs into Strategy A"
            >
              <Copy className="w-3 h-3 text-cyan-500" /> Convert B → A
            </button>
          </div>
        </div>

        {/* Dynamic comparison switch tool */}
        <div className="flex items-center gap-2">
          <label className="relative inline-flex items-center cursor-pointer select-none">
            <input 
              type="checkbox" 
              checked={showOverlay} 
              onChange={(e) => setShowOverlay(e.target.checked)}
              className="sr-only peer"
            />
            <div className="w-8 h-4 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3.5 after:transition-all peer-checked:bg-yellow-500"></div>
            <span className="ml-2 text-[9.5px] uppercase font-mono font-extrabold text-white/60">
              Active Strategy B Overlay
            </span>
          </label>
        </div>
      </div>

      {/* Prebuilt template selectors */}
      <div className="space-y-1.5">
        <label className="text-[8.5px] uppercase font-mono font-bold text-white/30 tracking-wider flex items-center gap-1">
          <Sparkles className="w-3 text-yellow-500" /> Apply Preset Structural Template to Strategy {editingStrategy}
        </label>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {STRATEGY_TEMPLATES.map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => handleSelectTemplate(idx)}
              className="bg-black/30 border border-white/5 hover:border-yellow-500/20 p-2 text-left rounded-lg transition text-[10px] space-y-1 hover:bg-[#141416]/50 cursor-pointer group"
            >
              <span className="font-mono font-bold text-white group-hover:text-yellow-405 block truncate leading-tight">
                {item.name}
              </span>
              <span className="text-[8 px] text-white/30 block line-clamp-1 leading-tight font-sans">
                {item.desc}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Side-by-Side Professional Comparison Matrix */}
      <div className="bg-black/35 border border-white/5 p-4 rounded-xl space-y-3">
        <div className="flex items-center justify-between border-b border-white/5 pb-2">
          <span className="text-[10px] font-mono font-extrabold text-white uppercase tracking-widest flex items-center gap-1.5">
            <ArrowRightLeft className="w-4 h-4 text-emerald-400 shrink-0" />
            Payoff & Profitability Matrix Comparison
          </span>
          <span className="text-[9px] font-mono text-white/45">At Expiration Value Breakdown</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 font-mono text-[10.5px]">
          {/* Strategy A Summary panel */}
          <div className="p-3 bg-[#111113] border border-amber-500/20 rounded-lg space-y-2">
            <div className="flex justify-between items-center border-b border-white/5 pb-1">
              <span className="font-bold text-amber-500 uppercase text-[10px] flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-amber-500"></span> Strategy A
              </span>
              <span className="text-[8.5px] text-white/40">{legsA.length} leg(s)</span>
            </div>
            {statsA ? (
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-white/40">Net Cost:</span>
                  <span className={statsA.isDebit ? "text-amber-450 font-bold" : "text-emerald-400 font-bold"}>
                    {statsA.isDebit ? `Debit Spent: $${statsA.netPremiumCost.toFixed(0)}` : `Credit Earned: $${Math.abs(statsA.netPremiumCost).toFixed(0)}`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/40">Max Gain:</span>
                  <span className="text-emerald-450 font-bold">
                    {statsA.maxProfit === Infinity ? "Unlimited" : `$${statsA.maxProfit.toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/40">Max Loss:</span>
                  <span className="text-rose-450 font-bold">
                    {statsA.maxLoss === -Infinity ? "Unlimited" : `$${Math.abs(statsA.maxLoss).toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/40">Breakevens:</span>
                  <span className="text-white font-extrabold truncate">
                    {statsA.breakevens.length > 0 ? statsA.breakevens.map(b => `$${b}`).join(", ") : "None detected"}
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-center text-white/30 italic py-4">Add Contract Legs</div>
            )}
          </div>

          {/* Strategy B Summary panel */}
          <div className="p-3 bg-[#111113] border border-cyan-500/20 rounded-lg space-y-2">
            <div className="flex justify-between items-center border-b border-white/5 pb-1">
              <span className="font-bold text-cyan-405 uppercase text-[10px] flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-cyan-405"></span> Strategy B
              </span>
              <span className="text-[8.5px] text-white/40">
                {showOverlay ? `${legsB.length} leg(s)` : "Disabled"}
              </span>
            </div>
            {!showOverlay ? (
              <div className="text-center text-white/20 italic py-4">
                Enable "Overlay" toggle above to load Strategy B metrics
              </div>
            ) : statsB ? (
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-white/40">Net Cost:</span>
                  <span className={statsB.isDebit ? "text-amber-450 font-bold" : "text-emerald-400 font-bold"}>
                    {statsB.isDebit ? `Debit Spent: $${statsB.netPremiumCost.toFixed(0)}` : `Credit Earned: $${Math.abs(statsB.netPremiumCost).toFixed(0)}`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/40">Max Gain:</span>
                  <span className="text-emerald-450 font-bold">
                    {statsB.maxProfit === Infinity ? "Unlimited" : `$${statsB.maxProfit.toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/40">Max Loss:</span>
                  <span className="text-rose-450 font-bold">
                    {statsB.maxLoss === -Infinity ? "Unlimited" : `$${Math.abs(statsB.maxLoss).toLocaleString(undefined, { maximumFractionDigits: 0 })}`}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-white/40">Breakevens:</span>
                  <span className="text-white font-extrabold truncate">
                    {statsB.breakevens.length > 0 ? statsB.breakevens.map(b => `$${b}`).join(", ") : "None detected"}
                  </span>
                </div>
              </div>
            ) : (
              <div className="text-center text-white/30 italic py-4">Add Contract Legs</div>
            )}
          </div>

          {/* Quick analysis profitability overview */}
          <div className="p-3 bg-[#0d0d10] border border-white/5 rounded-lg flex flex-col justify-between space-y-2">
            <span className="text-[9px] uppercase font-bold text-white/30 tracking-widest font-mono flex items-center gap-1 leading-none">
              <Info className="w-3.5 h-3.5 text-yellow-550 shrink-0" /> Playground Intelligence
            </span>
            <div className="text-[10px] text-white/60 leading-relaxed font-sans mt-1">
              {showOverlay && statsA && statsB ? (
                <span>
                  By contrasting both curves, you can identify distinct hedge gaps: Strategy A's cash position is optimal in extreme market regimes, whereas Strategy B yields {statsB.isDebit ? "high-leverage premium" : "net credit cash inflow"} with customized buffer limits.
                </span>
              ) : (
                <span>
                  Configure options contracts to map exact cash-outflows inside the dynamic graph on the right. Modify contract strike margins, premium rates, or load ready spreads.
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        
        {/* Left column option legs listing workspace */}
        <div className="lg:col-span-5 bg-black/35 border border-white/5 p-4 rounded-xl flex flex-col justify-between space-y-4">
          <div className="space-y-3.5">
            <div className="flex justify-between items-center border-b border-white/5 pb-2">
              <span className="text-[10px] font-mono font-extrabold text-white uppercase tracking-wider flex items-center gap-1.5">
                <span className={`w-2 h-2 rounded-full ${editingStrategy === "A" ? "bg-amber-500" : "bg-cyan-500"}`}></span>
                Construct Strategy {editingStrategy} ({editingStrategy === "A" ? legsA.length : legsB.length} Legs)
              </span>
              <button
                type="button"
                onClick={handleAddLeg}
                className="px-2 py-1 bg-yellow-500 hover:bg-yellow-450 text-black font-extrabold text-[9px] uppercase font-mono rounded flex items-center gap-1 transition active:scale-95 cursor-pointer"
              >
                <Plus className="w-3 h-3 text-black" />
                Add Contract Leg
              </button>
            </div>

            <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
              {(editingStrategy === "A" ? legsA : legsB).map((leg) => (
                <div 
                  key={leg.id} 
                  className={`bg-[#0f0f12] p-2.5 rounded-lg flex items-center justify-between gap-1.5 transition border ${
                    editingStrategy === "A" ? "border-amber-500/10 hover:border-amber-500/25" : "border-cyan-500/10 hover:border-cyan-500/25"
                  }`}
                >
                  <div className="grid grid-cols-12 gap-2 w-full text-[10px] font-mono">
                    {/* Action Selector */}
                    <div className="col-span-3 flex flex-col space-y-1">
                      <span className="text-[7.5px] uppercase font-bold text-white/20">Action</span>
                      <select
                        value={leg.action}
                        onChange={(e) => handleUpdateLeg(leg.id, { action: e.target.value as "buy" | "sell" })}
                        className="bg-black border border-white/10 text-white p-1 rounded font-bold text-[9px] outline-none"
                      >
                        <option value="buy">BUY (Long)</option>
                        <option value="sell">SELL (Short)</option>
                      </select>
                    </div>

                    {/* Quantity Selector */}
                    <div className="col-span-2 flex flex-col space-y-1">
                      <span className="text-[7.5px] uppercase font-bold text-white/20">Qty</span>
                      <input
                        type="number"
                        min="1"
                        max="20"
                        value={leg.quantity}
                        onChange={(e) => handleUpdateLeg(leg.id, { quantity: Math.max(1, parseInt(e.target.value) || 1) })}
                        className="bg-black border border-white/10 text-white p-1 rounded font-bold text-center text-[9px] outline-none"
                      />
                    </div>

                    {/* Class Type Selector */}
                    <div className="col-span-3 flex flex-col space-y-1">
                      <span className="text-[7.5px] uppercase font-bold text-white/20">Call/Put</span>
                      <select
                        value={leg.type}
                        onChange={(e) => handleUpdateLeg(leg.id, { type: e.target.value as "call" | "put" })}
                        className={`bg-black border border-white/10 p-1 rounded font-bold text-[9px] outline-none ${
                          leg.type === "call" ? "text-emerald-400" : "text-rose-455"
                        }`}
                      >
                        <option value="call">CALL</option>
                        <option value="put">PUT</option>
                      </select>
                    </div>

                    {/* Strike Input */}
                    <div className="col-span-2 flex flex-col space-y-1">
                      <span className="text-[7.5px] uppercase font-bold text-white/20">Strike ($)</span>
                      <input
                        type="number"
                        value={leg.strike}
                        onChange={(e) => handleUpdateLeg(leg.id, { strike: Math.max(1, parseFloat(e.target.value) || 0) })}
                        className="bg-black border border-white/10 text-white p-1 rounded font-bold text-center text-[9px] outline-none"
                        step="1"
                      />
                    </div>

                    {/* Premium Price Input */}
                    <div className="col-span-2 flex flex-col space-y-1">
                      <span className="text-[7.5px] uppercase font-bold text-white/20">Premium</span>
                      <input
                        type="number"
                        value={leg.premium}
                        onChange={(e) => handleUpdateLeg(leg.id, { premium: Math.max(0, parseFloat(e.target.value) || 0) })}
                        className="bg-black border border-white/10 text-white p-1 rounded font-bold text-center text-[9px] outline-none"
                        step="0.05"
                      />
                    </div>
                  </div>

                  {/* Remove row button */}
                  <button
                    type="button"
                    onClick={() => handleDeleteLeg(leg.id)}
                    className="p-1 text-white/35 hover:text-rose-500 rounded hover:bg-white/5 transition"
                    title="Remove portfolio leg"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              
              {(editingStrategy === "A" ? legsA.length : legsB.length) === 0 && (
                <div className="p-8 text-center text-xs text-white/30 italic">
                  Leg array is empty. Press 'Add Contract Leg' or pick a template above to begin.
                </div>
              )}
            </div>
          </div>

          {/* Prompt information */}
          <div className="bg-[#0b0b0c] border border-white/5 p-3 rounded-xl font-sans text-white/40 text-[9px] leading-relaxed">
            ✏️ Switch between <strong>Strategy A</strong> and <strong>Strategy B</strong> tabs above to modify legs for each independently. Toggle <strong>Active Strategy B Overlay</strong> to control visual overlay.
          </div>
        </div>

        {/* Right column plot diagram & detailed math stats */}
        <div className="lg:col-span-7 bg-[#0b0b0d] border border-white/5 p-4 rounded-xl flex flex-col justify-between space-y-4">
          
          {/* Payoff visualization chart container */}
          <div className="h-[270px] w-full text-[9px] relative">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={payoffData} margin={{ top: 10, right: 10, left: -25, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" />
                <XAxis 
                  dataKey="price" 
                  stroke="rgba(255,255,255,0.3)" 
                  label={{ value: "Underlying Asset Price ($) at Expiration", position: "insideBottom", offset: -3, fill: "rgba(255,255,255,0.3)", fontSize: 8 }} 
                  type="number"
                  domain={["dataMin", "dataMax"]}
                />
                <YAxis 
                  stroke="rgba(255,255,255,0.3)" 
                  label={{ value: "Net Profit / Loss ($)", angle: -90, position: "insideLeft", offset: 12, fill: "rgba(255,255,255,0.3)", fontSize: 8 }}
                />
                <Tooltip
                  contentStyle={{ backgroundColor: "#09090b", borderColor: "rgba(255,255,255,0.15)", borderRadius: "8px" }}
                  labelStyle={{ fontStyle: "monospace", color: "rgba(255,255,255,0.4)" }}
                />
                <Legend verticalAlign="top" iconType="circle" wrapperStyle={{ paddingBottom: "10px" }} />
                
                {/* Horizontal Zero reference line for break-even */}
                <ReferenceLine y={0} stroke="rgba(255,255,255,0.25)" strokeWidth={1} strokeDasharray="1 1" />
                
                {/* Current Index price vertical reference line */}
                <ReferenceLine 
                  x={spotPrice} 
                  stroke="#fbbf24" 
                  strokeWidth={1} 
                  strokeDasharray="4 4"
                  label={{ value: `Index Spot: $${spotPrice}`, fill: "#fbbf24", fontSize: 8, position: "top" }} 
                />

                {/* Shaded Area showing profits for primary Strategy A */}
                <Area 
                  type="monotone" 
                  dataKey="Profit A" 
                  stroke="none" 
                  fill="rgba(251, 191, 36, 0.04)" 
                  name="Strategy A Profits"
                  activeDot={false}
                />

                {/* Shaded Area showing losses for primary Strategy A */}
                <Area 
                  type="monotone" 
                  dataKey="Loss A" 
                  stroke="none" 
                  fill="rgba(239, 68, 68, 0.03)" 
                  name="Strategy A Losses"
                  activeDot={false}
                />

                {/* Strategy A Bold Amber Trendline */}
                <Line 
                  type="monotone" 
                  dataKey="Strategy A Net P&L ($)" 
                  stroke="#fbbf24" 
                  strokeWidth={2.5} 
                  dot={false}
                  name="Strategy A Net P&L"
                  activeDot={{ r: 5 }}
                />

                {/* Strategy B Bold Cyan Trendline (Overlayed) */}
                {showOverlay && (
                  <Line 
                    type="monotone" 
                    dataKey="Strategy B Net P&L ($)" 
                    stroke="#06b6d4" 
                    strokeWidth={2.5} 
                    dot={false}
                    name="Strategy B Net P&L"
                    activeDot={{ r: 5 }}
                  />
                )}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          
          <div className="flex items-center gap-1.5 p-2 bg-[#121215] rounded border border-white/5 font-sans text-[8.5px] text-white/40">
            <TrendingUp className="w-3.5 h-3.5 text-yellow-500 shrink-0" />
            <span>
              <strong>Legend Info:</strong> Net Profit/Loss is measured at expiration for the exact stock coordinates shown. Overlapping curves make it easy to spot which hedge yields superior protection or capital return.
            </span>
          </div>

        </div>
      </div>
    </div>
  );
}
