/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo, useEffect, useRef } from "react";
import { 
  Play, 
  Pause, 
  RotateCcw, 
  TrendingUp, 
  TrendingDown, 
  Layers, 
  Gauge, 
  Coins, 
  Flame, 
  HelpCircle, 
  ArrowUpRight, 
  ArrowDownRight, 
  Sparkles, 
  GitCommit, 
  RefreshCw, 
  History 
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface TradeLog {
  id: string;
  time: string;
  action: "BUY" | "SELL" | "DECAY";
  price: number;
  qty: number;
  deltaBefore: number;
  deltaAfter: number;
  realizedProfit: number;
  description: string;
}

export default function GammaScalpingSimulator() {
  // Option Position Setup
  const [positionType, setPositionType] = useState<"straddle" | "call">("straddle");
  const [executionMode, setExecutionMode] = useState<"manual" | "auto">("manual");
  const [hedgeThreshold, setHedgeThreshold] = useState<number>(0.05); // rebalance if delta deviation exceeding this
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<"normal" | "fast" | "hyper">("normal");

  // Options Model parameters
  const strike = 100;
  const initialPrice = 100;
  const sigma = 0.25; // 25% volatility
  const initialTimeLeft = 20 / 252; // 20 trading days left

  // Live simulation states
  const [priceHistory, setPriceHistory] = useState<number[]>([initialPrice]);
  const [timeLeft, setTimeLeft] = useState<number>(initialTimeLeft);
  const [sharesHeld, setSharesHeld] = useState<number>(0); // Hedging stock position
  const [scalpedCash, setScalpedCash] = useState<number>(0);
  const [thetaDecay, setThetaDecay] = useState<number>(0);
  const [tradeLogs, setTradeLogs] = useState<TradeLog[]>([]);
  const [showHelper, setShowHelper] = useState<boolean>(false);

  // Reference of last hedge price and hedge shares
  const lastHedgePriceRef = useRef<number>(initialPrice);
  const logIdCounter = useRef<number>(1);

  // Black-Scholes Formula Helpers
  const normCDF = (x: number): number => {
    const a1 = 0.254829592;
    const a2 = -0.284496736;
    const a3 = 1.421413741;
    const a4 = -1.453152027;
    const a5 = 1.061405429;
    const p = 0.3275911;
    const sign = x < 0 ? -1 : 1;
    const absX = Math.abs(x) / Math.sqrt(2.0);
    const tVal = 1.0 / (1.0 + p * absX);
    const erf = 1.0 - (((((a5 * tVal + a4) * tVal) + a3) * tVal + a2) * tVal + a1) * tVal * Math.exp(-absX * absX);
    return 0.5 * (1.0 + sign * erf);
  };

  const normPDF = (x: number): number => {
    return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
  };

  const getBSPricing = (S: number, t: number) => {
    const K = strike;
    const r = 0.01; // 1% interest rate
    if (t <= 0.0001) t = 0.0001;

    const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * t) / (sigma * Math.sqrt(t));
    const d2 = d1 - sigma * Math.sqrt(t);

    const Nd1 = normCDF(d1);
    const Nd2 = normCDF(d2);

    const callPrice = S * Nd1 - K * Math.exp(-r * t) * Nd2;
    const putPrice = K * Math.exp(-r * t) * (1 - Nd2) - S * (1 - Nd1);

    const callDelta = Nd1;
    const putDelta = Nd1 - 1;

    const gamma = normPDF(d1) / (S * sigma * Math.sqrt(t));
    const thetaCall = - (S * normPDF(d1) * sigma) / (2 * Math.sqrt(t)) - r * K * Math.exp(-r * t) * Nd2;
    const thetaPut = - (S * normPDF(d1) * sigma) / (2 * Math.sqrt(t)) + r * K * Math.exp(-r * t) * (1 - Nd2);

    return {
      callPrice,
      putPrice,
      callDelta,
      putDelta,
      gamma,
      thetaCall,
      thetaPut
    };
  };

  const currentPrice = priceHistory[priceHistory.length - 1];

  // Derive current greeks and option prices for the contract sizing
  const contractScale = 100; // 1 standard option contract = 100 shares multiplier
  const bs = useMemo(() => getBSPricing(currentPrice, timeLeft), [currentPrice, timeLeft]);

  // Net Portfolio Greeks based on position type
  const optionGreeks = useMemo(() => {
    if (positionType === "straddle") {
      // 1 Straddle = 1 Call + 1 Put
      return {
        price: bs.callPrice + bs.putPrice,
        delta: bs.callDelta + bs.putDelta, // Call delta [0, 1] + Put delta [-1, 0]
        gamma: bs.gamma * 2,
        theta: bs.thetaCall + bs.thetaPut,
        totalOptionDelta: (bs.callDelta + bs.putDelta) * contractScale, // delta multiplier
      };
    } else {
      // Long Call Position
      return {
        price: bs.callPrice,
        delta: bs.callDelta,
        gamma: bs.gamma,
        theta: bs.thetaCall,
        totalOptionDelta: bs.callDelta * contractScale,
      };
    }
  }, [positionType, bs]);

  // Initial option values
  const initialBS = useMemo(() => getBSPricing(initialPrice, initialTimeLeft), []);
  const initialOptionPrice = positionType === "straddle" 
    ? (initialBS.callPrice + initialBS.putPrice) * contractScale
    : initialBS.callPrice * contractScale;

  const currentOptionValue = optionGreeks.price * contractScale;
  const rawOptionPnL = currentOptionValue - initialOptionPrice;

  // Realized Net Delta including portfolio share hedge
  // Net Delta = Option Delta (Options Delta * 100) + sharesHeld (positive if long stock, negative if short)
  const portfolioNetDelta = optionGreeks.totalOptionDelta + sharesHeld;

  // Real-time automatic hedging trade triggers
  const hedgePortfolioToNeutral = () => {
    const requiredShares = -Math.round(optionGreeks.totalOptionDelta);
    const sharesDiff = requiredShares - sharesHeld;

    if (Math.abs(sharesDiff) === 0) return;

    // Calculate scalped realized lock-in
    let profitChange = 0;
    if (sharesHeld !== 0) {
      // Scalping profit calculations
      // If we buy at a lower price or sell at a higher price relative to last hedge trade
      const priceDifference = currentPrice - lastHedgePriceRef.current;
      // Realized profit on the change in stock value between hedge rebalances
      profitChange = -sharesHeld * priceDifference;
    }

    const action = sharesDiff > 0 ? "BUY" : "SELL";
    const formattedTime = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

    const newLog: TradeLog = {
      id: `trade-${logIdCounter.current++}`,
      time: formattedTime,
      action,
      price: currentPrice,
      qty: Math.abs(sharesDiff),
      deltaBefore: portfolioNetDelta,
      deltaAfter: optionGreeks.totalOptionDelta + requiredShares, // near 0
      realizedProfit: action === "BUY" ? 0 : 0, // profit tracked as cumulative scalped cash
      description: `${action} ${Math.abs(sharesDiff)} shares of stock at $${currentPrice.toFixed(2)} to reset portfolio net delta.`
    };

    setSharesHeld(requiredShares);
    if (profitChange > 0) {
      setScalpedCash(prev => prev + profitChange);
    }
    lastHedgePriceRef.current = currentPrice;
    setTradeLogs(prev => [newLog, ...prev].slice(0, 50));
  };

  // Settle or reset simulator
  const handleReset = () => {
    setPriceHistory([initialPrice]);
    setTimeLeft(initialTimeLeft);
    setSharesHeld(0);
    setScalpedCash(0);
    setThetaDecay(0);
    setTradeLogs([]);
    lastHedgePriceRef.current = initialPrice;
    setIsPlaying(false);
  };

  // Walk Price Step
  const stepSimulation = (priceDelta: number) => {
    setPriceHistory(prev => {
      const lastPrice = prev[prev.length - 1];
      const nextPrice = Math.max(10, lastPrice + priceDelta);
      
      const newHistory = [...prev, nextPrice];
      if (newHistory.length > 30) {
        newHistory.shift();
      }
      return newHistory;
    });

    setTimeLeft(prev => {
      const decayStep = 1.25 / 252; // decay time left
      return Math.max(0.001, prev - decayStep);
    });

    setThetaDecay(prev => {
      // Add incremental option duration theta premium decay
      return prev + Math.abs(optionGreeks.theta * contractScale * (1 / 252));
    });
  };

  // Live Auto Walker Loop
  useEffect(() => {
    if (!isPlaying) return;

    let intervalMs = 1200;
    if (speed === "fast") intervalMs = 600;
    if (speed === "hyper") intervalMs = 200;

    const interval = setInterval(() => {
      // Generate random Brownian increment
      const volatilityStep = currentPrice * sigma * Math.sqrt(1 / 252);
      const randomNormal = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; // simple random normal approx
      const priceChange = volatilityStep * randomNormal * 2.1;
      
      stepSimulation(priceChange);
    }, intervalMs);

    return () => clearInterval(interval);
  }, [isPlaying, speed, currentPrice]);

  // Automated Scalping Execution watch
  useEffect(() => {
    if (executionMode === "auto") {
      // If portfolio delta deviation exceeds hedgeThreshold, auto hedge
      const normalizedNetDelta = portfolioNetDelta / contractScale;
      if (Math.abs(normalizedNetDelta) >= hedgeThreshold) {
        hedgePortfolioToNeutral();
      }
    }
  }, [portfolioNetDelta, executionMode, hedgeThreshold]);

  // Overall strategy net payoff calculation
  const totalNetPnL = useMemo(() => {
    // Formula: Option Value Gain/Loss + Scalping Cash Gains - Theta Decay
    return rawOptionPnL + scalpedCash - thetaDecay;
  }, [rawOptionPnL, scalpedCash, thetaDecay]);

  // Map coordinates of the price history for a beautiful SVG mini-chart
  const chartCoordinates = useMemo(() => {
    if (priceHistory.length === 0) return "";
    const minP = Math.min(...priceHistory, strike - 5) - 0.5;
    const maxP = Math.max(...priceHistory, strike + 5) + 0.5;
    const range = maxP - minP || 1;

    const width = 600;
    const height = 140;

    const points = priceHistory.map((p, idx) => {
      const x = (idx / (priceHistory.length - 1 || 1)) * (width - 40) + 20;
      const y = height - ((p - minP) / range) * (height - 30) - 15;
      return { x, y, price: p };
    });

    const pathString = points.map((pt, idx) => `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(" ");
    
    // Strike line height coordinates
    const strikeY = height - ((strike - minP) / range) * (height - 30) - 15;

    return { pathString, points, strikeY, width, height };
  }, [priceHistory]);

  return (
    <div className="bg-[#050505] border border-white/10 rounded-xl overflow-hidden font-sans space-y-6" id="gamma-scalping-container">
      {/* Simulation Header */}
      <div className="bg-gradient-to-r from-emerald-500/10 to-transparent p-5 border-b border-white/10 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="p-1 px-2.5 bg-emerald-500/10 text-emerald-400 text-[9px] font-extrabold font-mono tracking-wider rounded uppercase flex items-center gap-1.5">
              <Sparkles className="w-2.5 h-2.5 animate-bounce" /> Live Simulation
            </span>
            <span className="p-1 px-2 text-white/50 text-[9px] font-mono tracking-wider rounded uppercase border border-white/15">
              Option Greeks Explainer
            </span>
          </div>
          <h3 className="text-base font-bold text-white tracking-wide uppercase flex items-center gap-2">
            Gamma Scalping &amp; Dynamic Delta Rebalancer
          </h3>
          <p className="text-xs text-white/45">
            Visualize how long gamma portfolios profit from volatility shocks while neutralizing delta risk in real time.
          </p>
        </div>

        <button
          onClick={() => setShowHelper(!showHelper)}
          className="text-xs font-mono px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-white/60 hover:text-white flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
          type="button"
          id="toggle-gamma-explanation-math"
        >
          <HelpCircle className="w-3.5 h-3.5 text-emerald-400" />
          <span>Underlying Mechanics</span>
        </button>
      </div>

      {/* Explanatory notes if toggled */}
      <AnimatePresence>
        {showHelper && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden px-5"
          >
            <div className="bg-white/[0.02] border border-white/5 rounded-lg p-4 space-y-3.5 text-[11px] leading-relaxed text-white/50">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider">The Delta-Gamma-Theta Equilibrium</h4>
              <p>
                As a option option holder of a **Long Gamma** portfolio (such as a Straddle), your net exposure parameters change with the stock price. 
                When the asset price rises ($S \uparrow$), call options move closer to the money, causing option **Delta ($\Delta$) to rise**. To neutralize this positive delta, we must **sell underlying stock** at a high price point.
              </p>
              <p>
                Conversely, when the asset price drops ($S \downarrow$), option **Delta drops**. To stay delta-neutral, we must **buy underlying stock** back at a cheap price point.
              </p>
              <p>
                By trading shares to remain delta neutral ($Portfolio\ \Delta \approx 0$), you repeatedly **buy low and sell high**. The profit generated is called **Gamma Scalp Profit** ($\approx \frac{1}{2} \Gamma \cdot (\Delta S)^{2}$). This realized cash serves to fund and offset the options continuous premium bleed over time, also known as **Theta Decay**.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="p-5 space-y-6">
        {/* Core controls column */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* Simulation Settings Dashboard */}
          <div className="md:col-span-4 bg-white/[0.01] border border-white/5 rounded-xl p-4.5 space-y-5" style={{ contentVisibility: "auto" }}>
            <span className="text-[10px] uppercase font-mono font-extrabold text-emerald-500 tracking-wider">Hedge Portfolio Config</span>
            
            {/* Asset Selection */}
            <div className="space-y-1.5">
              <label className="text-[10px] text-white/40 uppercase block">Derivative Instrument Portfolio</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPositionType("straddle");
                    handleReset();
                  }}
                  className={`py-2 px-3 text-xs font-bold rounded-lg border transition text-center cursor-pointer ${
                    positionType === "straddle"
                      ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-400"
                      : "bg-black/45 border-white/5 text-white/50 hover:bg-black"
                  }`}
                >
                  Long Straddle (K=100)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPositionType("call");
                    handleReset();
                  }}
                  className={`py-2 px-3 text-xs font-bold rounded-lg border transition text-center cursor-pointer ${
                    positionType === "call"
                      ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-400"
                      : "bg-black/45 border-white/5 text-white/50 hover:bg-black"
                  }`}
                >
                  Long Call (K=100)
                </button>
              </div>
            </div>

            {/* Rebalance Mode */}
            <div className="space-y-1.5">
              <label className="text-[10px] text-white/40 uppercase block">Hedge Trade Execution Mode</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setExecutionMode("manual")}
                  className={`py-1.5 px-2 text-[10px] font-bold rounded-lg border transition text-center cursor-pointer ${
                    executionMode === "manual"
                      ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-400"
                      : "bg-black/45 border-white/5 text-white/50 hover:bg-black"
                  }`}
                >
                  Manual Rebalance (Press Button)
                </button>
                <button
                  type="button"
                  onClick={() => setExecutionMode("auto")}
                  className={`py-1.5 px-2 text-[10px] font-bold rounded-lg border transition text-center cursor-pointer ${
                    executionMode === "auto"
                      ? "bg-emerald-500/10 border-emerald-500/40 text-emerald-400"
                      : "bg-black/45 border-white/5 text-white/50 hover:bg-black"
                  }`}
                >
                  Automatic Delta Hedger
                </button>
              </div>
            </div>

            {/* Conditional Auto Trigger Sensitivity selection */}
            {executionMode === "auto" && (
              <div className="space-y-1 bg-black/45 p-3 rounded-lg border border-white/5">
                <div className="flex justify-between text-[10px] text-white/50 font-mono">
                  <span>Delta Trigger Threshold:</span>
                  <span className="text-emerald-400 font-bold">{(hedgeThreshold * contractScale).toFixed(0)} Delta</span>
                </div>
                <input
                  type="range"
                  min="0.02"
                  max="0.25"
                  step="0.01"
                  value={hedgeThreshold}
                  onChange={(e) => setHedgeThreshold(parseFloat(e.target.value))}
                  className="w-full accent-emerald-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                />
                <span className="text-[9px] text-white/30 leading-snug block">
                  Simulated system executed automatically once Net Delta deviates by { (hedgeThreshold * contractScale).toFixed(0) } shares.
                </span>
              </div>
            )}

            {/* Price manual nudge simulation */}
            <div className="space-y-2">
              <label className="text-[10px] text-white/40 uppercase block">Underlying Price Shocks</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => stepSimulation(1.5)}
                  className="px-3 py-1.5 bg-emerald-900/10 hover:bg-emerald-900/25 border border-emerald-500/20 text-emerald-300 rounded-lg text-xs font-mono font-bold flex items-center justify-center gap-1 cursor-pointer transition"
                  type="button"
                >
                  <TrendingUp className="w-3.5 h-3.5" /> +$1.50 Up
                </button>
                <button
                  onClick={() => stepSimulation(-1.5)}
                  className="px-3 py-1.5 bg-rose-900/10 hover:bg-rose-900/25 border border-rose-500/20 text-rose-300 rounded-lg text-xs font-mono font-bold flex items-center justify-center gap-1 cursor-pointer transition"
                  type="button"
                >
                  <TrendingDown className="w-3.5 h-3.5" /> -$1.50 Down
                </button>
              </div>
            </div>

            {/* Walk Speed */}
            <div className="space-y-1.5">
              <label className="text-[10px] text-white/40 uppercase block">Animation Walking Speed</label>
              <div className="grid grid-cols-3 gap-1.5 text-[9px] font-mono">
                {["normal", "fast", "hyper"].map((s) => (
                  <button
                    key={s}
                    onClick={() => setSpeed(s as any)}
                    className={`py-1 rounded border capitalize cursor-pointer transition ${
                      speed === s
                        ? "bg-cyan-500/10 border-cyan-500/30 text-cyan-400 font-bold"
                        : "bg-black/35 border-white/5 text-white/40 hover:text-white/60"
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            {/* Master system controls */}
            <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/5">
              <button
                onClick={() => setIsPlaying(!isPlaying)}
                className={`py-2 px-4 rounded-lg flex items-center justify-center gap-2 text-xs font-bold uppercase transition cursor-pointer select-none active:scale-95 ${
                  isPlaying
                    ? "bg-amber-500 text-black hover:bg-amber-400"
                    : "bg-emerald-500 text-black hover:bg-emerald-400"
                }`}
                type="button"
              >
                {isPlaying ? <Pause className="w-4 h-4 fill-black" /> : <Play className="w-4 h-4 fill-black" />}
                <span>{isPlaying ? "Pause SIM" : "Walk SIM"}</span>
              </button>
              
              <button
                onClick={handleReset}
                className="py-2 px-4 bg-white/5 border border-white/10 text-white hover:bg-white/10 rounded-lg flex items-center justify-center gap-2 text-xs font-bold uppercase transition cursor-pointer active:scale-95"
                type="button"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* Graphical Animated Canvas Area */}
          <div className="md:col-span-8 space-y-6">
            {/* Visual Screen Plot */}
            <div className="border border-white/10 bg-[#020202] rounded-xl p-4.5 relative overflow-hidden" style={{ contentVisibility: "auto" }}>
              <div className="flex justify-between items-center mb-4 border-b border-white/5 pb-2">
                <span className="text-[10px] font-mono uppercase text-white/40 tracking-wider">Dynamic Asset Price Path Tracker</span>
                {/* Real-time hedge helper button inside the chart frame */}
                {executionMode === "manual" && (
                  <button
                    onClick={hedgePortfolioToNeutral}
                    disabled={Math.abs(portfolioNetDelta) < 1}
                    className="px-3 py-1 bg-emerald-500 text-black disabled:bg-neutral-900 disabled:text-white/20 disabled:border border-white/5 rounded text-[10px] font-mono font-extrabold flex items-center gap-1 active:scale-95 transition cursor-pointer"
                    type="button"
                  >
                    <RefreshCw className="w-3 h-3" />
                    REBALANCE DELTA TO 0 (SCALP STOCK)
                  </button>
                )}
              </div>

              {/* The SVG Simulator charting space */}
              <div className="relative">
                <svg
                  width="100%"
                  height={chartCoordinates.height}
                  viewBox={`0 0 ${chartCoordinates.width} ${chartCoordinates.height}`}
                  preserveAspectRatio="none"
                  className="overflow-visible"
                >
                  {/* Grid Lines */}
                  <line x1="0" y1={chartCoordinates.height / 2} x2={chartCoordinates.width} y2={chartCoordinates.height / 2} stroke="rgba(255,255,255,0.02)" strokeDasharray="4 4" />
                  
                  {/* Strike/Option boundary horizontal marker */}
                  <line 
                    x1="0" 
                    y1={chartCoordinates.strikeY} 
                    x2={chartCoordinates.width} 
                    y2={chartCoordinates.strikeY} 
                    stroke="rgba(251,191,36,0.2)" 
                    strokeWidth="1.5"
                    strokeDasharray="3 3"
                  />
                  <text 
                    x={chartCoordinates.width - 70} 
                    y={chartCoordinates.strikeY - 5} 
                    className="text-[8px] font-mono fill-amber-400/40"
                  >
                    Strike (K=100)
                  </text>

                  {/* Main asset path line */}
                  {chartCoordinates.pathString && (
                    <path
                      d={chartCoordinates.pathString}
                      fill="none"
                      stroke="#10b981"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                    />
                  )}

                  {/* Nodes along the path */}
                  {chartCoordinates.points.map((pt, i) => {
                    const isLast = i === chartCoordinates.points.length - 1;
                    return (
                      <g key={i}>
                        {isLast && (
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r="6"
                            className="fill-emerald-500/25 animate-ping"
                          />
                        )}
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={isLast ? "4.5" : "2"}
                          className={isLast ? "fill-emerald-400" : "fill-white/10"}
                        />
                      </g>
                    );
                  })}
                </svg>

                {/* Overlapped floating coordinates stats */}
                <div className="absolute top-2.5 left-2.5 bg-black/60 border border-white/5 p-1.5 px-3 rounded text-[10px] font-mono leading-none flex gap-3 text-white/50">
                  <div>Spot Stock: <span className="text-white font-bold">${currentPrice.toFixed(2)}</span></div>
                  <div>Hedge Ref: <span className="text-emerald-400 font-bold">${lastHedgePriceRef.current.toFixed(2)}</span></div>
                </div>
              </div>
            </div>

            {/* Quick Metrics Bento Panels */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4" id="gamma-metrics-dashboard">
              {/* Option Value Block */}
              <div className="bg-white/[0.01] border border-white/5 rounded-xl p-3.5 space-y-1 text-center">
                <div className="flex items-center gap-1.5 justify-center text-white/30 text-[9px] uppercase font-mono">
                  <Layers className="w-3 h-3 text-cyan-400" />
                  <span>Option Valuation</span>
                </div>
                <div className="text-base font-bold text-white font-mono break-all leading-none pt-1">
                  ${currentOptionValue.toFixed(2)}
                </div>
                <span className={`text-[9px] font-mono block ${rawOptionPnL >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                  {rawOptionPnL >= 0 ? "+" : ""}${rawOptionPnL.toFixed(2)} Unr. PnL
                </span>
              </div>

              {/* Delta exposure risk state */}
              <div className="bg-white/[0.01] border border-white/5 rounded-xl p-3.5 space-y-1 text-center">
                <div className="flex items-center gap-1.5 justify-center text-white/30 text-[9px] uppercase font-mono">
                  <Gauge className="w-3 h-3 text-rose-400" />
                  <span>Net Portfolio Delta</span>
                </div>
                <div className={`text-base font-bold font-mono break-all leading-none pt-1 ${Math.abs(portfolioNetDelta) < 1.5 ? "text-emerald-400" : "text-rose-400 animate-pulse"}`}>
                  {portfolioNetDelta > 0 ? "+" : ""}{portfolioNetDelta.toFixed(1)}
                </div>
                <span className="text-[9px] text-white/30 font-mono block">
                  Shares: {sharesHeld} (Hedged)
                </span>
              </div>

              {/* Realized Scalped profits */}
              <div className="bg-white/[0.01] border border-white/5 rounded-xl p-3.5 space-y-1 text-center">
                <div className="flex items-center gap-1.5 justify-center text-white/30 text-[9px] uppercase font-mono">
                  <Coins className="w-3 h-3 text-amber-500" />
                  <span>Scalped Cash (Locked)</span>
                </div>
                <div className="text-base font-bold text-white font-mono break-all leading-none pt-1">
                  +${scalpedCash.toFixed(2)}
                </div>
                <span className="text-[9px] text-emerald-400/50 font-mono block">
                  Buy-Low/Sell-High Profit
                </span>
              </div>

              {/* Total strategy payout */}
              <div className="bg-[#0c0c0c]/90 border border-white/10 rounded-xl p-3.5 space-y-1 text-center relative overflow-hidden">
                <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-emerald-500 via-cyan-400 to-rose-500" />
                <div className="flex items-center gap-1.5 justify-center text-white/30 text-[9px] uppercase font-mono">
                  <Flame className="w-3 h-3 text-red-500" />
                  <span>Strategy Net PnL</span>
                </div>
                <div className={`text-lg font-extrabold font-mono break-all leading-none pt-1 ${totalNetPnL >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                  {totalNetPnL >= 0 ? "+" : ""}${totalNetPnL.toFixed(2)}
                </div>
                <span className="text-[9px] text-white/30 font-mono block">
                  Theta Decay: -${thetaDecay.toFixed(1)}
                </span>
              </div>
            </div>

            {/* Delta-Gamma-Theta Parameters Dashboard */}
            <div className="bg-white/[0.01] border border-white/5 rounded-xl p-4 space-y-2 text-xs font-mono text-white/60">
              <span className="text-[9px] uppercase font-semibold text-emerald-500">Live Mathematical Greeks Breakdown (Per Share basis)</span>
              <div className="grid grid-cols-3 gap-2 text-center pt-1.5">
                <div className="bg-black/30 p-2 rounded border border-white/5">
                  <div className="text-white/30 text-[9px]">DELTA (Δ)</div>
                  <div className="text-sm font-bold text-white">{optionGreeks.delta.toFixed(4)}</div>
                  <div className="text-[8px] text-white/40">d(Option) / d(Stock)</div>
                </div>
                <div className="bg-black/30 p-2 rounded border border-white/5">
                  <div className="text-white/30 text-[9px]">GAMMA (Γ)</div>
                  <div className="text-sm font-bold text-emerald-400">{optionGreeks.gamma.toFixed(4)}</div>
                  <div className="text-[8px] text-white/40">d²(Option) / d(Stock)²</div>
                </div>
                <div className="bg-black/30 p-2 rounded border border-white/5">
                  <div className="text-white/30 text-[9px]">THETA (Θ) DECAY</div>
                  <div className="text-sm font-bold text-rose-400">{(optionGreeks.theta * contractScale / 252).toFixed(4)}</div>
                  <div className="text-[8px] text-white/40">Premium Bleed / Time Step</div>
                </div>
              </div>
            </div>

            {/* Log of executed trades */}
            <div className="bg-white/[0.01] border border-white/5 rounded-xl p-4.5 space-y-3" style={{ contentVisibility: "auto" }}>
              <div className="flex items-center gap-2 text-white/75 text-xs font-mono">
                <History className="w-4 h-4 text-cyan-400" />
                <span>Trade Execution &amp; Scalp Logs</span>
              </div>

              <div className="max-h-[140px] overflow-y-auto pr-1 space-y-1.5 font-mono text-[10px] text-white/40 leading-none">
                {tradeLogs.length === 0 ? (
                  <div className="py-8 text-center text-white/20 italic">
                    Simulation waiting for price deviation to trigger rebalance hedges...
                  </div>
                ) : (
                  tradeLogs.map((log) => (
                    <div 
                      key={log.id} 
                      className={`p-2 rounded flex items-center justify-between border ${
                        log.action === "BUY" 
                          ? "bg-emerald-950/10 border-emerald-500/10" 
                          : "bg-rose-950/10 border-rose-500/10"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className={`font-extrabold px-1.5 py-0.5 rounded text-[8px] ${
                          log.action === "BUY"
                            ? "bg-emerald-500/10 text-emerald-400"
                            : "bg-rose-500/10 text-rose-400"
                        }`}>
                          {log.action}
                        </span>
                        <span className="text-white/70 font-sans">{log.description}</span>
                      </div>
                      <span className="text-[9px] text-white/30">{log.time}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
