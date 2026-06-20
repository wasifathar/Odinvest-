/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo } from "react";
import { PortfolioAsset } from "../types";
import { CORRELATION_MATRIX } from "../utils/quant";
import { AlertTriangle, TrendingDown, RefreshCw, BarChart2, Shield, Info, Layers, Sliders, DollarSign, ArrowRight, Activity } from "lucide-react";

interface PortfolioStressTestProps {
  assets: PortfolioAsset[];
}

interface StressPreset {
  id: string;
  name: string;
  description: string;
  indexShock: number; // e.g. -20% S&P 500
  assetShocks: { [key: string]: number }; // return under shock for tech, bonds, gold, crypto
  volAmplifiers: { [key: string]: number }; // multiplier on volatility
  correlationConvergence: number; // 0 to 1 factor of convergence to systemic target
  targetCorrelationMatrix: number[][]; // the target correlation matrix under this panic state
}

export default function PortfolioStressTest({ assets }: PortfolioStressTestProps) {
  // Define standard index mapping matching quant.ts:
  // 0: Tech Stock (QQQ)
  // 1: US Govt Bonds (TLT)
  // 2: Gold (GLD)
  // 3: Crypto (BTC-USD)
  const standardOrder = ["tech", "bonds", "gold", "crypto"];

  const [selectedScenarioId, setSelectedScenarioId] = useState<string>("gfc");
  const [systemicShockSlider, setSystemicShockSlider] = useState<number>(-20); // -20% S&P 500 Drop (custom scenario)
  const [convergenceSlider, setConvergenceSlider] = useState<number>(50); // 50% systemic correlation convergence
  const [volAmplifierSlider, setVolAmplifierSlider] = useState<number>(1.4); // 40% volatility spike under custom shock
  const [portfolioBaseValue, setPortfolioBaseValue] = useState<string>("100000"); // Standard starting balance

  // Scenario Presets representing major historical crises & extreme market stress conditions
  const PRESETS: StressPreset[] = useMemo(() => [
    {
      id: "gfc",
      name: "2008 Lehman Liquidity Crunch",
      description: "Severe credit panic. High systemic correlation convergence as traditional hedges temporarily unravel during a dash-for-cash liquidation phase.",
      indexShock: -30,
      assetShocks: { tech: -0.38, bonds: 0.12, gold: 0.05, crypto: -0.55 },
      volAmplifiers: { tech: 1.6, bonds: 1.2, gold: 1.15, crypto: 1.9 },
      correlationConvergence: 0.65,
      targetCorrelationMatrix: [
        [1.00, -0.30, 0.15, 0.78], // Tech
        [-0.30, 1.00, 0.30, -0.15], // Bonds
        [0.15, 0.30, 1.00, 0.10], // Gold
        [0.78, -0.15, 0.10, 1.00]  // Crypto
      ]
    },
    {
      id: "covid",
      name: "2020 COVID Market Meltdown",
      description: "Ultra velocity pandemic selloff. Fast deleveraging trigger. Even safe-harbors like gold are temporarily sold to fund equity margin calls.",
      indexShock: -25,
      assetShocks: { tech: -0.28, bonds: -0.02, gold: -0.08, crypto: -0.48 },
      volAmplifiers: { tech: 1.5, bonds: 1.35, gold: 1.25, crypto: 2.1 },
      correlationConvergence: 0.75,
      targetCorrelationMatrix: [
        [1.00, 0.15, 0.35, 0.82], // Tech has positive correlations to gold/bonds during liquidations!
        0.15, 1.00, 0.20, 0.10,
        [0.35, 0.20, 1.00, 0.25],
        [0.82, 0.10, 0.25, 1.00]
      ] as any // will normalize to nested nested format below
    },
    {
      id: "stagflation",
      name: "1970s Stagflation & Rate Spike",
      description: "Severe inflation shock. Interest rates surge. Both tech stocks and bonds sell off simultaneously, while gold serves as a massive hyper-hedge.",
      indexShock: -15,
      assetShocks: { tech: -0.22, bonds: -0.14, gold: 0.35, crypto: -0.32 },
      volAmplifiers: { tech: 1.25, bonds: 1.55, gold: 1.45, crypto: 1.3 },
      correlationConvergence: 0.50,
      targetCorrelationMatrix: [
        [1.00, 0.45, -0.10, 0.55], // Positive Equities-Bonds correlation because of rate hikes!
        [0.45, 1.00, 0.05, 0.15],
        [-0.10, 0.05, 1.00, -0.05],
        [0.55, 0.15, -0.05, 1.00]
      ]
    },
    {
      id: "tech_bubble",
      name: "Tech Bubble Burst",
      description: "Localized extreme multiple de-rating. High beta equities wipe out while cash rotates heavily towards defensive treasury bonds.",
      indexShock: -12,
      assetShocks: { tech: -0.48, bonds: 0.10, gold: 0.04, crypto: -0.15 },
      volAmplifiers: { tech: 2.2, bonds: 0.9, gold: 1.05, crypto: 1.4 },
      correlationConvergence: 0.30,
      targetCorrelationMatrix: [
        [1.00, -0.40, 0.02, 0.35],
        [-0.40, 1.00, 0.20, -0.25],
        [0.02, 0.20, 1.00, 0.00],
        [0.35, -0.25, 0.00, 1.00]
      ]
    },
    {
      id: "crypto_crash",
      name: "Crypto Deleveraging Scourge",
      description: "Severe alternative investment liquidation. Systemic blockchain blowups. Traditional stock and bond indexes remain completely unaffected.",
      indexShock: 0,
      assetShocks: { tech: 0.01, bonds: 0.01, gold: 0.03, crypto: -0.65 },
      volAmplifiers: { tech: 1.0, bonds: 1.0, gold: 1.0, crypto: 2.8 },
      correlationConvergence: 0.15,
      targetCorrelationMatrix: [
        [1.00, -0.15, 0.10, 0.20],
        [-0.15, 1.00, 0.25, -0.10],
        [0.10, 0.25, 1.00, 0.05],
        [0.20, -0.10, 0.05, 1.00]
      ]
    },
    {
      id: "custom",
      name: "Custom S&P 500 Index Shock",
      description: "Configure your own macro systemic index drop. Modify extreme covariance correlations and watch the multi-asset impact in real-time.",
      indexShock: systemicShockSlider,
      assetShocks: {
        tech: systemicShockSlider * 1.3 / 100, // Tech holds a typical beta ~1.3
        bonds: systemicShockSlider * -0.25 / 100, // Bonds hold general hedging beta ~ -0.25
        gold: systemicShockSlider * -0.1 / 100, // Gold holds hedge beta ~ -0.1
        crypto: systemicShockSlider * 2.1 / 100 // Crypto alternates hold beta ~ 2.1
      },
      volAmplifiers: {
        tech: 1 + Math.abs(systemicShockSlider) * 0.018,
        bonds: 1 + Math.abs(systemicShockSlider) * 0.008,
        gold: 1 + Math.abs(systemicShockSlider) * 0.005,
        crypto: 1 + Math.abs(systemicShockSlider) * 0.035
      },
      correlationConvergence: convergenceSlider / 100,
      targetCorrelationMatrix: [
        [1.00, -0.25, 0.15, 0.80], // typical stress target setup
        [-0.25, 1.00, 0.28, -0.10],
        [0.15, 0.28, 1.00, 0.12],
        [0.80, -0.10, 0.12, 1.00]
      ]
    }
  ], [systemicShockSlider, convergenceSlider, volAmplifierSlider]);

  // Ensure Matrix overrides for nested arrays inside COVID preset are handled robustly
  const cleanPresets = useMemo(() => {
    return PRESETS.map(p => {
      if (p.id === "covid") {
        return {
          ...p,
          targetCorrelationMatrix: [
            [1.00, 0.15, 0.35, 0.82],
            [0.15, 1.00, 0.20, 0.10],
            [0.35, 0.20, 1.00, 0.25],
            [0.82, 0.10, 0.25, 1.00]
          ]
        };
      }
      return p;
    });
  }, [PRESETS]);

  const activeScenario = useMemo(() => {
    return cleanPresets.find(p => p.id === selectedScenarioId) || cleanPresets[0];
  }, [selectedScenarioId, cleanPresets]);

  // Compute normal weights
  const totalWeight = useMemo(() => {
    return assets.reduce((a, b) => a + b.weight, 0) || 1;
  }, [assets]);

  const assetDetails = useMemo(() => {
    return assets.map((asset, idx) => {
      const orderIdx = standardOrder.indexOf(asset.id);
      return {
        ...asset,
        orderIdx,
        normalizedWeight: asset.weight / totalWeight
      };
    });
  }, [assets, totalWeight]);

  // --- STRESS SCENARIO CALCULATIONS ---

  // 1. Expected return under shock
  const portfolioBaselineExpectedReturn = useMemo(() => {
    return assetDetails.reduce((sum, item) => sum + item.normalizedWeight * item.expectedReturn, 0);
  }, [assetDetails]);

  const portfolioStressedExpectedReturn = useMemo(() => {
    return assetDetails.reduce((sum, item) => {
      const shockCoeff = activeScenario.assetShocks[item.id] ?? 0;
      // Stressed expected return is modeled as the immediate shock payout/return
      return sum + item.normalizedWeight * shockCoeff;
    }, 0);
  }, [assetDetails, activeScenario]);

  // 2. Correlation breakdown & stressed variance
  const stressedCorrelationMatrix = useMemo(() => {
    const originalMatrix = CORRELATION_MATRIX;
    const targetMatrix = activeScenario.targetCorrelationMatrix;
    const factor = activeScenario.correlationConvergence;

    const modified = originalMatrix.map((row, rIdx) => {
      return row.map((val, cIdx) => {
        if (rIdx === cIdx) return 1.0;
        // Linear interpolation towards the extreme stress convergence target
        const stressedVal = val * (1 - factor) + targetMatrix[rIdx][cIdx] * factor;
        // Safe boundaries clamps
        return Math.max(-0.99, Math.min(0.99, stressedVal));
      });
    });

    return modified;
  }, [activeScenario]);

  // 3. Stressed portfolio parameters (Expected return & volatility)
  const portfolioBaseStats = useMemo(() => {
    let variance = 0;
    assetDetails.forEach((assetI) => {
      if (assetI.orderIdx === -1) return;
      const w_i = assetI.normalizedWeight;
      const s_i = assetI.volatility;
      variance += w_i * w_i * s_i * s_i;

      assetDetails.forEach((assetJ) => {
        if (assetJ.orderIdx === -1) return;
        if (assetI.id === assetJ.id) return;
        const w_j = assetJ.normalizedWeight;
        const s_j = assetJ.volatility;
        const corr = CORRELATION_MATRIX[assetI.orderIdx][assetJ.orderIdx];
        variance += w_i * w_j * s_i * s_j * corr;
      });
    });

    const volatility = Math.sqrt(Math.max(0.00001, variance));
    const rf = 0.04;
    return {
      expectedReturn: portfolioBaselineExpectedReturn,
      volatility,
      sharpeRatio: (portfolioBaselineExpectedReturn - rf) / volatility
    };
  }, [assetDetails, portfolioBaselineExpectedReturn]);

  const portfolioStressedStats = useMemo(() => {
    let variance = 0;
    
    assetDetails.forEach((assetI) => {
      if (assetI.orderIdx === -1) return;
      const w_i = assetI.normalizedWeight;
      const originalVol = assetI.volatility;
      const volMultiplier = activeScenario.volAmplifiers[assetI.id] ?? 1.0;
      const stressedVol = originalVol * volMultiplier;

      variance += w_i * w_i * stressedVol * stressedVol;

      assetDetails.forEach((assetJ) => {
        if (assetJ.orderIdx === -1) return;
        if (assetI.id === assetJ.id) return;
        const w_j = assetJ.normalizedWeight;
        const originalVolJ = assetJ.volatility;
        const volMultiplierJ = activeScenario.volAmplifiers[assetJ.id] ?? 1.0;
        const stressedVolJ = originalVolJ * volMultiplierJ;

        const corr = stressedCorrelationMatrix[assetI.orderIdx][assetJ.orderIdx];
        variance += w_i * w_j * stressedVol * stressedVolJ * corr;
      });
    });

    const volatility = Math.sqrt(Math.max(0.00001, variance));
    // Stressed Sharpe incorporates the stress payout yield against risk free rate
    const rf = 0.04;
    const sharpe = (portfolioStressedExpectedReturn - rf) / volatility;

    return {
      expectedReturn: portfolioStressedExpectedReturn,
      volatility,
      sharpeRatio: isNaN(sharpe) ? 0 : sharpe
    };
  }, [assetDetails, activeScenario, portfolioStressedExpectedReturn, stressedCorrelationMatrix]);

  // Asset price drop metrics array
  const assetLossGrid = useMemo(() => {
    return assetDetails.map((asset) => {
      const shockCoeff = activeScenario.assetShocks[asset.id] ?? 0;
      const volMultiplier = activeScenario.volAmplifiers[asset.id] ?? 1.0;
      const originalVol = asset.volatility;
      const stressedVol = originalVol * volMultiplier;

      return {
        ...asset,
        shockYield: shockCoeff * 100,
        originalVol: originalVol * 100,
        stressedVol: stressedVol * 100,
        volSpikePct: (volMultiplier - 1) * 100,
        volMultiplier
      };
    });
  }, [assetDetails, activeScenario]);

  // Numeric asset baseline and stressed correlation value pairings
  const correlationShifts = useMemo(() => {
    const shifts: Array<{
      pair: string;
      before: number;
      after: number;
      diff: number;
      isMorePositive: boolean;
    }> = [];

    for (let i = 0; i < standardOrder.length; i++) {
      for (let j = i + 1; j < standardOrder.length; j++) {
        const idA = standardOrder[i];
        const idB = standardOrder[j];

        const assetA = assetDetails.find(a => a.id === idA);
        const assetB = assetDetails.find(b => b.id === idB);

        if (assetA && assetB) {
          const beforeVal = CORRELATION_MATRIX[i][j];
          const afterVal = stressedCorrelationMatrix[i][j];

          shifts.push({
            pair: `${assetA.ticker || assetA.name.slice(0, 4)} / ${assetB.ticker || assetB.name.slice(0, 4)}`,
            before: beforeVal,
            after: afterVal,
            diff: afterVal - beforeVal,
            isMorePositive: afterVal > beforeVal
          });
        }
      }
    }

    return shifts;
  }, [assetDetails, stressedCorrelationMatrix]);

  const numValBase = parseFloat(portfolioBaseValue);
  const initialValue = isNaN(numValBase) || numValBase <= 0 ? 100000 : numValBase;
  const portfolioEstimatedImpactAmount = initialValue * portfolioStressedExpectedReturn;
  const portfolioStressedEndingValue = initialValue + portfolioEstimatedImpactAmount;

  return (
    <div className="bg-[#0f0f0f] border border-white/10 rounded-xl p-5 space-y-5" id="portfolio-stress-test-utility">
      {/* Header Panel */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-white/5 pb-3">
        <div className="space-y-0.5">
          <h4 className="text-xs font-semibold text-white uppercase tracking-widest flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-rose-500 animate-pulse" />
            Extreme Market Stress Test Simulator
          </h4>
          <p className="text-[11px] text-white/40">
            Simulate extreme financial disasters. Watch standard low-correlation hedges disintegrate as risk correlations spikes.
          </p>
        </div>
        <div className="flex items-center gap-1.5 bg-rose-500/10 border border-rose-500/20 rounded-full px-2.5 py-0.5 text-[9px] font-mono text-rose-400 select-none">
          <Activity className="w-3 h-3 text-rose-400" />
          Covariance Shocked
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5" id="stress-test-body-grid">
        {/* Left Side: Selectors & Sliders */}
        <div className="xl:col-span-4 space-y-4" id="stress-test-controls">
          <div className="space-y-2">
            <span className="text-[9px] uppercase font-mono font-bold text-white/35 tracking-wider block">
              1. Select Panic Scenario Preset
            </span>
            <div className="grid grid-cols-1 gap-1.5" id="presets-button-grid">
              {cleanPresets.map((prz) => (
                <button
                  key={prz.id}
                  type="button"
                  onClick={() => setSelectedScenarioId(prz.id)}
                  className={`w-full text-left p-3 rounded-xl border text-xs transition relative group cursor-pointer ${
                    selectedScenarioId === prz.id
                      ? "bg-rose-500/10 border-rose-500/40 text-white"
                      : "bg-[#121212]/30 border-white/5 hover:border-white/10 text-white/50"
                  }`}
                  id={`preset-btn-${prz.id}`}
                >
                  <div className="flex justify-between items-center mb-1">
                    <span className="font-bold flex items-center gap-1 font-mono">
                      {selectedScenarioId === prz.id && (
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse"></span>
                      )}
                      {prz.name}
                    </span>
                    <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono ${
                      prz.indexShock < -20 ? "bg-red-500/20 text-red-400" :
                      prz.indexShock < 0 ? "bg-orange-500/20 text-orange-400" :
                      "bg-zinc-800 text-zinc-400"
                    }`}>
                      {prz.indexShock === 0 ? "Sector Focus" : `${prz.indexShock}% S&P`}
                    </span>
                  </div>
                  <p className="text-[10px] text-white/40 leading-relaxed font-sans mt-1">
                    {prz.description}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Custom Sliders (Only active if 'custom' is selected) */}
          <div className={`p-3 rounded-xl bg-black/45 border space-y-3.5 transition-all duration-300 ${
            selectedScenarioId === "custom" ? "border-rose-500/20 opacity-100" : "border-white/5 opacity-40 pointer-events-none"
          }`} id="custom-stress-sliders">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-white/70 flex items-center gap-1.5 font-mono">
                <Sliders className="w-3.5 h-3.5 text-rose-400" />
                Custom Slider Tuning
              </span>
              {selectedScenarioId !== "custom" && (
                <span className="text-[8px] uppercase font-mono px-1.5 bg-white/5 text-white/30 rounded">Locked</span>
              )}
            </div>

            {/* Systemic S&P 500 Index Shock Slider */}
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-mono text-white/50">
                <span>Index Core Shock</span>
                <span className="text-rose-450 font-bold">{systemicShockSlider}% Drop</span>
              </div>
              <input
                type="range"
                min="-45"
                max="0"
                step="1"
                value={systemicShockSlider}
                onChange={(e) => setSystemicShockSlider(parseInt(e.target.value))}
                className="w-full accent-rose-500 h-1 bg-white/5 rounded-lg appearance-none cursor-pointer"
                id="slider-systemic-shock"
              />
            </div>

            {/* Systemic Correlation convergence slider */}
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-mono text-white/50">
                <span>Correlation Heat Converge</span>
                <span className="text-cyan-400 font-bold">{convergenceSlider}% Shift</span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={convergenceSlider}
                onChange={(e) => setConvergenceSlider(parseInt(e.target.value))}
                className="w-full accent-cyan-400 h-1 bg-white/5 rounded-lg appearance-none cursor-pointer"
                id="slider-correlation-converge"
              />
            </div>
          </div>

          {/* Initial Balance Input */}
          <div className="bg-black/35 border border-white/5 p-3 rounded-xl space-y-1.5">
            <label className="text-[9.5px] uppercase font-mono font-bold text-white/35 block">
              Config Portfolio Value
            </label>
            <div className="flex items-center bg-[#121212] border border-white/10 rounded px-2.5 py-1">
              <DollarSign className="w-3.5 h-3.5 text-white/30 mr-1 shrink-0" />
              <input
                type="number"
                min="100"
                max="10000000"
                value={portfolioBaseValue}
                onChange={(e) => setPortfolioBaseValue(e.target.value)}
                className="w-full bg-transparent border-none text-xs text-white font-mono outline-none p-0"
                placeholder="100000"
                id="stress-balance-input"
              />
            </div>
          </div>
        </div>

        {/* Center/Right Side: Visual Portfolio Impacts & Heatmap Shifts */}
        <div className="xl:col-span-8 space-y-4" id="stress-test-analytics">
          {/* Top Panel: Before & After comparative stats dashboard */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3" id="stress-portfolio-comparison-matrix">
            {/* Net Payout Yield Impact */}
            <div className="bg-[#121212]/50 border border-white/5 p-4 rounded-xl flex flex-col justify-between">
              <span className="text-[9px] uppercase font-mono font-bold text-white/35 tracking-wider block">
                Portfolio Net Returns Under Shock
              </span>
              <div className="my-2 space-y-0.5">
                <div className={`text-2xl font-black font-mono tracking-tight leading-none ${
                  portfolioStressedExpectedReturn < 0 ? "text-rose-500" : "text-emerald-400"
                }`}>
                  {(portfolioStressedExpectedReturn * 100).toFixed(2)}%
                </div>
                <div className="text-[9px] text-white/30 font-mono">
                  Weighted payout shock return
                </div>
              </div>
              <div className="text-[10px] text-white/50 font-sans border-t border-white/5 pt-2 flex items-center justify-between">
                <span>Expected Value Shift:</span>
                <span className={`font-mono font-bold ${
                  portfolioEstimatedImpactAmount < 0 ? "text-rose-450" : "text-emerald-400"
                }`}>
                  {portfolioEstimatedImpactAmount < 0 ? "-" : "+"}
                  ${Math.abs(portfolioEstimatedImpactAmount).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {/* Volatility Spike comparison */}
            <div className="bg-[#121212]/50 border border-white/5 p-4 rounded-xl flex flex-col justify-between">
              <span className="text-[9px] uppercase font-mono font-bold text-white/35 tracking-wider block">
                Portfolio Stressed Volatility
              </span>
              <div className="my-2 space-y-1.5">
                <div className="flex items-baseline gap-2 leading-none">
                  <span className="text-md text-white/40 font-semibold font-mono strike">
                    {(portfolioBaseStats.volatility * 100).toFixed(1)}%
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-white/20 shrink-0" />
                  <span className="text-xl font-extrabold font-mono text-cyan-400">
                    {(portfolioStressedStats.volatility * 100).toFixed(1)}%
                  </span>
                </div>
                {/* Visual Comparative bar */}
                <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden border border-white/10" id="stressed-bar">
                  <div 
                    className="h-full bg-rose-500 rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, (portfolioStressedStats.volatility / (portfolioBaseStats.volatility || 1)) * 50)}%` }}
                  />
                </div>
              </div>
              <div className="text-[10.5px] text-white/45 font-sans border-t border-white/5 pt-2 flex justify-between">
                <span>Vol Spike Impact:</span>
                <span className="font-mono text-cyan-400 font-bold">
                  {((portfolioStressedStats.volatility / portfolioBaseStats.volatility - 1) * 100).toFixed(0)}% Spiked Risk
                </span>
              </div>
            </div>

            {/* Sharpe degradation */}
            <div className="bg-[#121212]/50 border border-white/5 p-4 rounded-xl flex flex-col justify-between">
              <span className="text-[9px] uppercase font-mono font-bold text-white/35 tracking-wider block">
                Stressed Sharpe Efficiency
              </span>
              <div className="my-2 space-y-0.5">
                <div className="flex items-baseline gap-2 leading-none">
                  <span className="text-md text-white/40 font-semibold font-mono">
                    {portfolioBaseStats.sharpeRatio.toFixed(2)}
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 text-white/20 shrink-0" />
                  <span className={`text-xl font-extrabold font-mono ${
                    portfolioStressedStats.sharpeRatio < 0 ? "text-rose-500" : "text-emerald-400"
                  }`}>
                    {portfolioStressedStats.sharpeRatio.toFixed(2)}
                  </span>
                </div>
                <div className="text-[9px] text-white/30 font-mono">
                  Return-to-vol efficiency under shock
                </div>
              </div>
              <div className="text-[10px] text-white/50 border-t border-white/5 pt-2 flex justify-between">
                <span>Efficiency Drop:</span>
                <span className="text-rose-450 font-bold font-mono">
                  {(portfolioBaseStats.sharpeRatio - portfolioStressedStats.sharpeRatio).toFixed(2)} pts
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4" id="matrix-and-assets-subgrid">
            {/* Real-time Correlation matrix deviation table */}
            <div className="bg-[#121212]/30 border border-white/5 rounded-xl p-4 space-y-3" id="correlation-shift-matrix">
              <span className="text-[10px] uppercase font-mono font-bold text-white/45 tracking-wider block flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-cyan-400" />
                Asset Correlation Breakdown
              </span>

              <div className="space-y-1.5" id="shifts-list-container">
                {correlationShifts.map((row, idx) => {
                  const shiftMagnitude = Math.abs(row.diff);
                  return (
                    <div 
                      key={`shift-${idx}`}
                      className={`flex justify-between items-center p-2 rounded text-xs font-mono border ${
                        shiftMagnitude > 0.20 && row.isMorePositive
                          ? "bg-rose-500/5 border-rose-500/15 text-rose-300"
                          : "bg-white/[0.02] border-white/5 text-white/60"
                      }`}
                    >
                      <div className="space-y-0.5 text-left">
                        <span className="font-bold text-white/80 block">{row.pair}</span>
                        <div className="text-[10px] text-white/30 flex items-center gap-1.5">
                          <span>Base: {row.before > 0 ? `+${row.before.toFixed(2)}` : row.before.toFixed(2)}</span>
                          <ArrowRight className="w-2.5 h-2.5 text-white/10 shrink-0" />
                          <span className="text-white/70 font-semibold">Stressed: {row.after > 0 ? `+${row.after.toFixed(2)}` : row.after.toFixed(2)}</span>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className={`text-[10px] px-1.5 py-0.5 rounded font-bold uppercase block ${
                          row.diff > 0.05 ? "bg-rose-550/15 text-rose-450 border border-rose-500/10" :
                          row.diff < -0.05 ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/10" :
                          "bg-white/5 text-white/40"
                        }`}>
                          {row.diff > 0 ? `+${row.diff.toFixed(2)}` : row.diff.toFixed(2)}
                        </span>
                        <span className="text-[8px] text-white/20 block mt-0.5">
                          {row.diff > 0.15 ? "Breakdown" : row.diff < -0.15 ? "Hedging Surge" : "Neutral"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Asset Shock Breakdown List */}
            <div className="bg-[#121212]/30 border border-white/5 rounded-xl p-4 space-y-3" id="asset-shock-list">
              <span className="text-[10px] uppercase font-mono font-bold text-white/45 tracking-wider block flex items-center gap-1">
                <Shield className="w-3.5 h-3.5 text-emerald-400" />
                Asset-by-Asset Shock Yields
              </span>

              <div className="space-y-2" id="assets-grid-payout">
                {assetLossGrid.map((as) => (
                  <div key={as.id} className="bg-black/35 border border-white/5 rounded-xl p-3 space-y-2 text-xs">
                    <div className="flex justify-between items-center font-mono">
                      <span className="font-bold flex items-center gap-1.5 text-white/90">
                        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: as.color }} />
                        {as.ticker || as.name.split(" ")[0]}
                      </span>
                      <span className={`font-bold ${
                        as.shockYield < 0 ? "text-rose-450" : as.shockYield === 0 ? "text-white/40" : "text-emerald-400"
                      }`}>
                        {as.shockYield > 0 ? `+${as.shockYield.toFixed(1)}%` : `${as.shockYield.toFixed(1)}%`}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 pt-1 border-t border-white/[0.03] text-[10px] font-mono text-white/40">
                      <div>
                        <span>Asset Load Weight:</span>
                        <span className="text-white font-bold ml-1">{(as.normalizedWeight * 100).toFixed(0)}%</span>
                      </div>
                      <div>
                        <span>Risk Amplification:</span>
                        <span className="text-cyan-400 font-bold ml-1">{(as.volMultiplier).toFixed(1)}x Vol</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Core Stress Takeaways and Portfolio Damage Assessment Box */}
          <div className="bg-rose-500/5 border border-rose-550/15 p-4 rounded-xl space-y-2 text-[11px] leading-relaxed">
            <span className="font-bold font-mono text-rose-400 uppercase tracking-widest flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5" />
              Stress Test Damage Assessment Checklist
            </span>
            <ul className="list-disc list-inside space-y-1.5 text-white/50">
              <li>
                Stressed ending asset size of your <strong className="text-white/70">${initialValue.toLocaleString()}</strong> baseline portfolio is expected to rest around <strong className="text-white font-mono">${Math.round(portfolioStressedEndingValue).toLocaleString()}</strong>.
              </li>
              <li>
                <strong className="text-white/70">Co-movement Convergence Risk:</strong> If correlations approach <strong className="text-white/70 font-mono">0.70+</strong>, systemic liquidations will overwhelm your standard optimization blends. Adding safe harbors like <strong className="text-white/70 font-mono">Govt Bonds/Gold</strong> is critical to shield asset caps.
              </li>
              <li>
                This stress utility is fully user-configurable. Return to the inputs control on the left columns to adjust weights or import fresh volatile live feeds.
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
