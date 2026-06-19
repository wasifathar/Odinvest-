/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo } from "react";
import { BlackScholesInput } from "../types";
import { calculateBlackScholes } from "../utils/quant";
import { 
  Plus, 
  Minus, 
  Zap, 
  TrendingUp, 
  TrendingDown, 
  AlertTriangle, 
  ChevronRight, 
  Check, 
  RotateCcw,
  Sliders,
  DollarSign,
  Activity
} from "lucide-react";

interface ShockScenarioToolProps {
  params: BlackScholesInput;
}

interface ScenarioPreset {
  name: string;
  description: string;
  priceJumpPct: number; // in percentage e.g. -20 for -20%
  volJumpPct: number;   // in percentage points e.g. +15 for +15%
}

export default function ShockScenarioTool({ params }: ShockScenarioToolProps) {
  // Jump scenarios states
  const [priceJumpPct, setPriceJumpPct] = useState<number>(-15); // Default is -15% asset drop
  const [volJumpPct, setVolJumpPct] = useState<number>(20);     // Default is +20% absolute volatility bump

  const presets: ScenarioPreset[] = [
    {
      name: "Black Monday Crash",
      description: "Severe market drop accompanied by massive panic volatility explosion",
      priceJumpPct: -22,
      volJumpPct: 35,
    },
    {
      name: "Vol Squeeze/VIX Spike",
      description: "Sudden margin call, risk repricing & option hedging vol squeeze",
      priceJumpPct: -6,
      volJumpPct: 25,
    },
    {
      name: "Tech Melt-Up Rally",
      description: "Euphoric index-wide short squeeze with quiet historical volatility decay",
      priceJumpPct: 15,
      volJumpPct: -8,
    },
    {
      name: "Standard Consolidation",
      description: "Asset trades in tight ranges; option implied volatility drops due to theta grind",
      priceJumpPct: 1,
      volJumpPct: -5,
    }
  ];

  // Helper to apply preset parameters instantly
  const applyPreset = (preset: ScenarioPreset) => {
    setPriceJumpPct(preset.priceJumpPct);
    setVolJumpPct(preset.volJumpPct);
  };

  // 1. Calculate Baseline Outputs
  const baseOutputs = useMemo(() => {
    return calculateBlackScholes(params);
  }, [params]);

  // 2. Compute Shocked parameters & Outputs
  const shockedParams = useMemo(() => {
    const shockMultiplier = 1 + priceJumpPct / 100;
    const shockedSpot = Math.max(0.01, params.spotPrice * shockMultiplier);
    
    // Shock Volatility is typically an absolute adjustment in standard stress portfolios, e.g. +10% volatility
    const shockedVol = Math.max(0.01, Math.min(1.80, params.volatility + volJumpPct / 100));

    return {
      ...params,
      spotPrice: shockedSpot,
      volatility: shockedVol,
    };
  }, [params, priceJumpPct, volJumpPct]);

  const shockedOutputs = useMemo(() => {
    return calculateBlackScholes(shockedParams);
  }, [shockedParams]);

  // Compute precise changes
  const greekMetrics = useMemo(() => {
    const computeDelta = (bVal: number, sVal: number) => {
      const absDiff = sVal - bVal;
      const pctDiff = bVal !== 0 ? (absDiff / Math.abs(bVal)) * 100 : 0;
      return { absDiff, pctDiff };
    };

    return {
      call: {
        price: computeDelta(baseOutputs.call.price, shockedOutputs.call.price),
        delta: computeDelta(baseOutputs.call.delta, shockedOutputs.call.delta),
        gamma: computeDelta(baseOutputs.call.gamma, shockedOutputs.call.gamma),
        vega: computeDelta(baseOutputs.call.vega, shockedOutputs.call.vega),
        theta: computeDelta(baseOutputs.call.theta, shockedOutputs.call.theta),
        rho: computeDelta(baseOutputs.call.rho, shockedOutputs.call.rho),
      },
      put: {
        price: computeDelta(baseOutputs.put.price, shockedOutputs.put.price),
        delta: computeDelta(baseOutputs.put.delta, shockedOutputs.put.delta),
        gamma: computeDelta(baseOutputs.put.gamma, shockedOutputs.put.gamma),
        vega: computeDelta(baseOutputs.put.vega, shockedOutputs.put.vega),
        theta: computeDelta(baseOutputs.put.theta, shockedOutputs.put.theta),
        rho: computeDelta(baseOutputs.put.rho, shockedOutputs.put.rho),
      }
    };
  }, [baseOutputs, shockedOutputs]);

  // Reset helper
  const handleReset = () => {
    setPriceJumpPct(0);
    setVolJumpPct(0);
  };

  const isShocked = priceJumpPct !== 0 || volJumpPct !== 0;

  return (
    <div className="bg-[#0f0f0f] border border-white/10 rounded-xl p-5 space-y-5" id="bsm-shock-scenario-tool">
      
      {/* Header Info Desk */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/5 pb-4">
        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-white uppercase tracking-widest flex items-center gap-1.5 font-sans">
            <AlertTriangle className="w-4 h-4 text-amber-500 animate-pulse" />
            Spot & Volatility Stress Testing Deck (Shock Scenarios)
          </h3>
          <p className="text-[11px] text-white/40">
            Simulate instantaneous underlying asset drops & volatility swings to audit changes in Portfolio Greeks in extreme tail events.
          </p>
        </div>

        {isShocked && (
          <button
            type="button"
            onClick={handleReset}
            className="px-2.5 py-1 text-[10px] text-white/60 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 rounded font-mono uppercase tracking-wider flex items-center gap-1 transition cursor-pointer active:scale-95"
            title="Reset shock metrics to zero baseline"
          >
            <RotateCcw className="w-3 h-3" />
            Reset Shocks
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Side: Parameters sliders & Preset situations */}
        <div className="lg:col-span-4 space-y-4">
          <div className="p-4 bg-black/40 border border-white/5 rounded-xl space-y-4">
            <div className="flex items-center gap-1.5 text-[10px] font-bold text-white uppercase tracking-wider font-mono">
              <Sliders className="w-3.5 h-3.5 text-cyan-400" />
              Scenario Control Knobs
            </div>

            {/* Asset Price Shock Slider */}
            <div className="space-y-2">
              <div className="flex justify-between items-center text-xs font-mono">
                <span className="text-white/45">Asset Price Jump:</span>
                <span className={`font-bold font-mono text-xs ${priceJumpPct > 0 ? "text-emerald-400" : priceJumpPct < 0 ? "text-rose-400" : "text-white/30"}`}>
                  {priceJumpPct > 0 ? "+" : ""}{priceJumpPct}%
                </span>
              </div>
              <input
                type="range"
                min="-50"
                max="50"
                step="1"
                value={priceJumpPct}
                onChange={(e) => setPriceJumpPct(parseInt(e.target.value))}
                className="w-full accent-cyan-400 h-1 bg-[#121212] rounded-lg appearance-none cursor-pointer"
                id="shock-price-jump-slider"
              />
              <div className="flex justify-between text-[8px] text-white/20 font-mono">
                <span>Severe Crash (-50%)</span>
                <span>Baseline (0%)</span>
                <span>High Surge (+50%)</span>
              </div>
            </div>

            {/* Volatility absolute Bump slider */}
            <div className="space-y-2 pt-2 border-t border-white/5">
              <div className="flex justify-between items-center text-xs font-mono">
                <span className="text-white/45">Volatility Shock:</span>
                <span className={`font-bold font-mono text-xs ${volJumpPct > 0 ? "text-cyan-400" : volJumpPct < 0 ? "text-purple-400" : "text-white/30"}`}>
                  {volJumpPct > 0 ? "+" : ""}{volJumpPct}% pt
                </span>
              </div>
              <input
                type="range"
                min="-30"
                max="50"
                step="1"
                value={volJumpPct}
                onChange={(e) => setVolJumpPct(parseInt(e.target.value))}
                className="w-full accent-[#a855f7] h-1 bg-[#121212] rounded-lg appearance-none cursor-pointer"
                id="shock-vol-jump-slider"
              />
              <div className="flex justify-between text-[8px] text-white/20 font-mono">
                <span>Vol Crush (-30%)</span>
                <span>Baseline (0%)</span>
                <span>Vol Squeeze (+50%)</span>
              </div>
            </div>

            {/* Simulated target values HUD indicators */}
            <div className="p-3 bg-white/5 rounded-lg border border-white/5 text-[10px] font-mono leading-relaxed space-y-1 mt-2">
              <div className="flex justify-between text-white/50">
                <span>Base Spot Price:</span>
                <span className="text-white font-bold">${params.spotPrice.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-cyan-400 font-semibold">
                <span>Stress Spot Price:</span>
                <span className="font-extrabold">${shockedParams.spotPrice.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-white/50 pt-1 border-t border-white/5 mt-1">
                <span>Base Implied Vol:</span>
                <span className="text-white">{(params.volatility * 100).toFixed(0)}%</span>
              </div>
              <div className="flex justify-between text-purple-400 font-semibold">
                <span>Stress Implied Vol:</span>
                <span className="font-extrabold">{(shockedParams.volatility * 100).toFixed(0)}%</span>
              </div>
            </div>
          </div>

          {/* Macro Presets container */}
          <div className="space-y-2">
            <span className="text-[10px] font-bold text-white/45 uppercase tracking-widest font-mono block">
              Pre-Packaged Tail Risk Scenarios
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
              {presets.map((preset, idx) => {
                const isActive = priceJumpPct === preset.priceJumpPct && volJumpPct === preset.volJumpPct;
                return (
                  <button
                    key={`preset-${idx}`}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`text-left p-2.5 rounded-lg border flex flex-col justify-between transition cursor-pointer active:scale-[0.98] ${
                      isActive 
                        ? "bg-amber-500/10 border-amber-550/40 text-white" 
                        : "bg-[#050505] hover:bg-white/5 border-white/5 text-white/70"
                    }`}
                  >
                    <div className="flex justify-between items-center w-full">
                      <span className="text-[11px] font-sans font-bold flex items-center gap-1">
                        {isActive && <Check className="w-3 h-3 text-amber-500" />}
                        {preset.name}
                      </span>
                      <span className="text-[8.5px] font-mono text-white/30">
                        {preset.priceJumpPct > 0 ? "+" : ""}{preset.priceJumpPct}% S, {preset.volJumpPct > 0 ? "+" : ""}{preset.volJumpPct}% σ
                      </span>
                    </div>
                    <p className="text-[9px] text-white/40 mt-1 leading-snug">{preset.description}</p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Side: Tabular and side-by-side Greek Comparison Dashboard */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-[#050505] p-4 border border-white/10 rounded-xl space-y-4">
            
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold text-white uppercase tracking-wider font-mono flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-emerald-500" />
                Baseline vs Stressed Option Greek Comparison
              </span>
              <span className="text-[9.5px] font-mono text-white/30 uppercase">
                Instantaneous shock simulation
              </span>
            </div>

            {/* Tabular side-by-side presentation */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              
              {/* Call Greeks Comparison Column */}
              <div className="p-3 bg-white/5 border border-white/5 rounded-lg space-y-3">
                <div className="flex justify-between items-center border-b border-white/10 pb-2">
                  <span className="text-[11px] font-bold text-emerald-400 uppercase tracking-widest font-mono">
                    Call Option
                  </span>
                  <div className="text-[10px] text-white/40 font-mono">
                    Base: <span className="text-white">${baseOutputs.call.price.toFixed(2)}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  {/* Premium change */}
                  <div className="flex items-center justify-between text-xs py-0.5 font-mono">
                    <span className="text-white/50">Stressed Price:</span>
                    <div className="flex items-center gap-1.5 font-medium">
                      <span className="text-white/40 line-through text-[10px]">${baseOutputs.call.price.toFixed(3)}</span>
                      <ChevronRight className="w-3 h-3 text-white/30" />
                      <span className="text-white font-extrabold">${shockedOutputs.call.price.toFixed(3)}</span>
                      <span className={`text-[9px] font-bold px-1 py-0.2 rounded ${greekMetrics.call.price.absDiff > 0 ? "bg-emerald-500/10 text-emerald-400" : greekMetrics.call.price.absDiff < 0 ? "bg-rose-500/10 text-rose-400" : "bg-white/5"}`}>
                        {greekMetrics.call.price.pctDiff.toFixed(1)}%
                      </span>
                    </div>
                  </div>

                  {/* Call Delta change */}
                  <div className="flex items-center justify-between text-xs py-0.5 border-t border-white/5 pt-1.5 font-mono">
                    <span className="text-white/50" title="Delta (Sensitivity to underlying asset price)">Delta (Δ):</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-white/40 text-[10px]">{baseOutputs.call.delta.toFixed(3)}</span>
                      <ChevronRight className="w-3 h-3 text-white/30" />
                      <span className="text-white font-bold">{shockedOutputs.call.delta.toFixed(3)}</span>
                      <span className={`text-[9px] font-semibold ${greekMetrics.call.delta.absDiff >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                        ({greekMetrics.call.delta.absDiff >= 0 ? "+" : ""}{greekMetrics.call.delta.absDiff.toFixed(3)})
                      </span>
                    </div>
                  </div>

                  {/* Call Gamma change */}
                  <div className="flex items-center justify-between text-xs py-0.5 border-t border-white/5 pt-1.5 font-mono">
                    <span className="text-white/50" title="Gamma (Rate of change of delta)">Gamma (Γ):</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-white/40 text-[10px]">{baseOutputs.call.gamma.toFixed(4)}</span>
                      <ChevronRight className="w-3 h-3 text-white/30" />
                      <span className="text-white font-bold">{shockedOutputs.call.gamma.toFixed(4)}</span>
                      <span className={`text-[9px] font-semibold ${greekMetrics.call.gamma.absDiff >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                        ({greekMetrics.call.gamma.absDiff >= 0 ? "+" : ""}{greekMetrics.call.gamma.absDiff.toFixed(4)})
                      </span>
                    </div>
                  </div>

                  {/* Call Vega change */}
                  <div className="flex items-center justify-between text-xs py-0.5 border-t border-white/5 pt-1.5 font-mono">
                    <span className="text-white/50" title="Vega (Sensitivity to 1% shift in Volatility)">Vega (ν):</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-white/40 text-[10px]">{baseOutputs.call.vega.toFixed(3)}</span>
                      <ChevronRight className="w-3 h-3 text-white/30" />
                      <span className="text-white font-bold">{shockedOutputs.call.vega.toFixed(3)}</span>
                      <span className={`text-[9px] font-semibold ${greekMetrics.call.vega.absDiff >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                        ({greekMetrics.call.vega.absDiff >= 0 ? "+" : ""}{greekMetrics.call.vega.absDiff.toFixed(3)})
                      </span>
                    </div>
                  </div>

                  {/* Call Theta change */}
                  <div className="flex items-center justify-between text-xs py-0.5 border-t border-white/5 pt-1.5 font-mono">
                    <span className="text-white/50" title="Theta (Daily time decay)">Theta (θ):</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-white/40 text-[10px]">{baseOutputs.call.theta.toFixed(4)}</span>
                      <ChevronRight className="w-3 h-3 text-white/30" />
                      <span className="text-white font-bold">{shockedOutputs.call.theta.toFixed(4)}</span>
                      <span className={`text-[9px] font-semibold ${greekMetrics.call.theta.absDiff >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                        ({greekMetrics.call.theta.absDiff >= 0 ? "+" : ""}{greekMetrics.call.theta.absDiff.toFixed(4)})
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Put Greeks Comparison Column */}
              <div className="p-3 bg-white/5 border border-white/5 rounded-lg space-y-3">
                <div className="flex justify-between items-center border-b border-white/10 pb-2">
                  <span className="text-[11px] font-bold text-rose-400 uppercase tracking-widest font-mono">
                    Put Option
                  </span>
                  <div className="text-[10px] text-white/40 font-mono">
                    Base: <span className="text-white">${baseOutputs.put.price.toFixed(2)}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  {/* Premium change */}
                  <div className="flex items-center justify-between text-xs py-0.5 font-mono">
                    <span className="text-white/50">Stressed Price:</span>
                    <div className="flex items-center gap-1.5 font-medium">
                      <span className="text-white/40 line-through text-[10px]">${baseOutputs.put.price.toFixed(3)}</span>
                      <ChevronRight className="w-3 h-3 text-white/30" />
                      <span className="text-white font-extrabold">${shockedOutputs.put.price.toFixed(3)}</span>
                      <span className={`text-[9px] font-bold px-1 py-0.2 rounded ${greekMetrics.put.price.absDiff > 0 ? "bg-emerald-500/10 text-emerald-400" : greekMetrics.put.price.absDiff < 0 ? "bg-rose-500/10 text-rose-400" : "bg-white/5"}`}>
                        {greekMetrics.put.price.pctDiff.toFixed(1)}%
                      </span>
                    </div>
                  </div>

                  {/* Put Delta change */}
                  <div className="flex items-center justify-between text-xs py-0.5 border-t border-white/5 pt-1.5 font-mono">
                    <span className="text-white/50" title="Delta (Sensitivity to underlying asset price)">Delta (Δ):</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-white/40 text-[10px]">{baseOutputs.put.delta.toFixed(3)}</span>
                      <ChevronRight className="w-3 h-3 text-white/30" />
                      <span className="text-white font-bold">{shockedOutputs.put.delta.toFixed(3)}</span>
                      <span className={`text-[9px] font-semibold ${greekMetrics.put.delta.absDiff >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                        ({greekMetrics.put.delta.absDiff >= 0 ? "+" : ""}{greekMetrics.put.delta.absDiff.toFixed(3)})
                      </span>
                    </div>
                  </div>

                  {/* Put Gamma change */}
                  <div className="flex items-center justify-between text-xs py-0.5 border-t border-white/5 pt-1.5 font-mono">
                    <span className="text-white/50" title="Gamma (Rate of change of delta)">Gamma (Γ):</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-white/40 text-[10px]">{baseOutputs.put.gamma.toFixed(4)}</span>
                      <ChevronRight className="w-3 h-3 text-white/30" />
                      <span className="text-white font-bold">{shockedOutputs.put.gamma.toFixed(4)}</span>
                      <span className={`text-[9px] font-semibold ${greekMetrics.put.gamma.absDiff >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                        ({greekMetrics.put.gamma.absDiff >= 0 ? "+" : ""}{greekMetrics.put.gamma.absDiff.toFixed(4)})
                      </span>
                    </div>
                  </div>

                  {/* Put Vega change */}
                  <div className="flex items-center justify-between text-xs py-0.5 border-t border-white/5 pt-1.5 font-mono">
                    <span className="text-white/50" title="Vega (Sensitivity to 1% shift in Volatility)">Vega (ν):</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-white/40 text-[10px]">{baseOutputs.put.vega.toFixed(3)}</span>
                      <ChevronRight className="w-3 h-3 text-white/30" />
                      <span className="text-white font-bold">{shockedOutputs.put.vega.toFixed(3)}</span>
                      <span className={`text-[9px] font-semibold ${greekMetrics.put.vega.absDiff >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                        ({greekMetrics.put.vega.absDiff >= 0 ? "+" : ""}{greekMetrics.put.vega.absDiff.toFixed(3)})
                      </span>
                    </div>
                  </div>

                  {/* Put Theta change */}
                  <div className="flex items-center justify-between text-xs py-0.5 border-t border-white/5 pt-1.5 font-mono">
                    <span className="text-white/50" title="Theta (Daily time decay)">Theta (θ):</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-white/40 text-[10px]">{baseOutputs.put.theta.toFixed(4)}</span>
                      <ChevronRight className="w-3 h-3 text-white/30" />
                      <span className="text-white font-bold">{shockedOutputs.put.theta.toFixed(4)}</span>
                      <span className={`text-[9px] font-semibold ${greekMetrics.put.theta.absDiff >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                        ({greekMetrics.put.theta.absDiff >= 0 ? "+" : ""}{greekMetrics.put.theta.absDiff.toFixed(4)})
                      </span>
                    </div>
                  </div>
                </div>
              </div>

            </div>

            {/* Explanatory Stress-Test Narrative box */}
            <div className="p-3 bg-amber-500/5 border border-amber-500/10 rounded-lg flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
              <div className="space-y-1 font-sans text-[10.5px] leading-relaxed text-white/50">
                <span className="text-amber-400 font-bold block">Option Stress-Test Interpretation</span>
                {priceJumpPct < 0 && volJumpPct > 0 ? (
                  <p>
                    Classic **tail-risk selloff** pattern visible. The underlying asset falls, decimating high-delta calls but triggering massive premium spikes in put options. The Put premium surged {greekMetrics.put.price.pctDiff.toFixed(1)}% due to combined delta appreciation and positive Vega protection. Under high-volatility spikes, the option **Vega** offers protective hedges, but **daily Theta** accelerates negatively, raising the carry cost.
                  </p>
                ) : priceJumpPct > 0 && volJumpPct < 0 ? (
                  <p>
                    Typical **growth rally and vol dampening** pattern. The call premium rises by {greekMetrics.call.price.pctDiff.toFixed(1)}% as Delta moves deep in the money. However, the drop in implied volatility (-{Math.abs(volJumpPct)}%) compresses the option's speculative time-premium, marginally tempering the overall upside (vol crush effect).
                  </p>
                ) : (
                  <p>
                    Varying the control sliders recalculates the option Greeks instantaneously. In portfolio risk management, this represents a **Stress Test Matrix**. If you are long Calls, your main tail-risks are underlying asset declines (negative Delta) and volatility drops (positive Vega). Puts act as excellent downside insurance during panic situations when asset jumps are negative and vol shocks are heavily positive.
                  </p>
                )}
              </div>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
}
