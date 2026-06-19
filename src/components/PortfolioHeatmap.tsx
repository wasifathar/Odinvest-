/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo } from "react";
import { PortfolioAsset } from "../types";
import { CORRELATION_MATRIX } from "../utils/quant";
import { Flame, ShieldAlert, Sparkles, Activity, Percent, Layers, Gauge, HelpCircle, ArrowUpRight, TrendingUp } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface PortfolioHeatmapProps {
  assets: PortfolioAsset[];
}

export default function PortfolioHeatmap({ assets }: PortfolioHeatmapProps) {
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [showExplanation, setShowExplanation] = useState<boolean>(false);

  // 1. Calculate weights and total weight
  const totalWeight = useMemo(() => {
    return assets.reduce((sum, asset) => sum + asset.weight, 0) || 1;
  }, [assets]);

  const normalizedWeights = useMemo(() => {
    return assets.map(asset => asset.weight / totalWeight);
  }, [assets, totalWeight]);

  // 2. Correlation and Covariance calculation
  const standardOrder = ["tech", "bonds", "gold", "crypto"];

  const getCorrelation = (i: number, j: number): number => {
    const id_i = assets[i].id;
    const id_j = assets[j].id;
    const idx_i = standardOrder.indexOf(id_i);
    const idx_j = standardOrder.indexOf(id_j);
    
    if (idx_i !== -1 && idx_j !== -1) {
      return CORRELATION_MATRIX[idx_i][idx_j];
    }
    return idx_i === idx_j ? 1.0 : 0.0;
  };

  const getCovariance = (i: number, j: number): number => {
    const corr = getCorrelation(i, j);
    return corr * assets[i].volatility * assets[j].volatility;
  };

  // 3. Compute Portfolio Volatility
  const portfolioVolatility = useMemo(() => {
    let variance = 0;
    for (let i = 0; i < assets.length; i++) {
      for (let j = 0; j < assets.length; j++) {
        variance += normalizedWeights[i] * normalizedWeights[j] * getCovariance(i, j);
      }
    }
    return Math.sqrt(Math.max(0.00001, variance));
  }, [assets, normalizedWeights]);

  // 4. Compute Volatility Contribution per asset
  const riskContributions = useMemo(() => {
    return assets.map((asset, i) => {
      let sumWeightCov = 0;
      for (let j = 0; j < assets.length; j++) {
        sumWeightCov += normalizedWeights[j] * getCovariance(i, j);
      }

      // Marginal Risk Contribution (MCR)
      const marginalContribution = sumWeightCov / portfolioVolatility;
      
      // Absolute Risk Contribution (CV)
      const absoluteContribution = normalizedWeights[i] * marginalContribution;
      
      // Relative Risk Contribution (%CV)
      const percentContribution = portfolioVolatility > 0.0001
        ? (absoluteContribution / portfolioVolatility)
        : 0;

      // Risk leverage ratio: % Risk Contribution / % Weight
      const weightPct = normalizedWeights[i] * 100;
      const riskPct = percentContribution * 100;
      const leverageRatio = weightPct > 0.01 ? (riskPct / weightPct) : 0;

      return {
        id: asset.id,
        name: asset.name,
        ticker: asset.ticker || asset.name.slice(0, 4).toUpperCase(),
        color: asset.color,
        weight: weightPct,
        volatility: asset.volatility * 100,
        marginalContribution: marginalContribution * 100,
        absoluteContribution: absoluteContribution * 100,
        percentContribution: riskPct,
        leverageRatio,
      };
    });
  }, [assets, normalizedWeights, portfolioVolatility]);

  // Find high risk contributor based on ratio or massive contribution
  const highestRiskContributor = useMemo(() => {
    if (riskContributions.length === 0) return null;
    return [...riskContributions].sort((a, b) => b.percentContribution - a.percentContribution)[0];
  }, [riskContributions]);

  // Heatmap background color scale mapping
  // Low: Cyan/Green tones, Medium: Amber, High: Bright Red/Coral
  const getRiskColorClasses = (percentCont: number) => {
    if (percentCont < 10) {
      return {
        border: "border-emerald-500/30",
        bg: "bg-gradient-to-br from-emerald-950/10 to-black hover:from-emerald-950/20",
        accent: "text-emerald-400 bg-emerald-500/10",
        badge: "Low Risk Contribution",
        bar: "bg-emerald-500",
        textClr: "text-emerald-400"
      };
    } else if (percentCont < 35) {
      return {
        border: "border-sky-500/30",
        bg: "bg-gradient-to-br from-sky-950/10 to-black hover:from-sky-950/20",
        accent: "text-sky-400 bg-sky-500/10",
        badge: "Moderate Risk Contribution",
        bar: "bg-sky-500",
        textClr: "text-sky-400"
      };
    } else if (percentCont < 60) {
      return {
        border: "border-amber-500/40",
        bg: "bg-gradient-to-br from-amber-950/15 to-black hover:from-amber-950/25",
        accent: "text-amber-400 bg-amber-500/10",
        badge: "High Risk Contribution",
        bar: "bg-amber-500",
        textClr: "text-amber-400"
      };
    } else {
      return {
        border: "border-red-500/40 shadow-[0_0_15px_rgba(239,68,68,0.07)]",
        bg: "bg-gradient-to-br from-red-950/20 to-black hover:from-red-950/30",
        accent: "text-red-400 bg-red-500/10",
        badge: "Critical Risk Driver",
        bar: "bg-red-500",
        textClr: "text-red-400"
      };
    }
  };

  const selectedAssetReport = useMemo(() => {
    if (!selectedAssetId) return null;
    return riskContributions.find(item => item.id === selectedAssetId) || null;
  }, [selectedAssetId, riskContributions]);

  return (
    <div className="bg-[#0f0f0f] border border-white/10 p-5 rounded-xl space-y-6" id="portfolio-vol-contribution-heatmap">
      {/* Header section with toggle guidelines */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-white/5 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="p-1 px-2.5 bg-rose-500/10 text-rose-400 text-[9px] font-extrabold font-mono tracking-wider rounded uppercase">
              Euler Allocation
            </span>
            <span className="p-1 px-2.5 bg-cyan-500/10 text-cyan-400 text-[9px] font-extrabold font-mono tracking-wider rounded uppercase flex items-center gap-1">
              <Sparkles className="w-2.5 h-2.5" /> Heatmap
            </span>
          </div>
          <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            Volatility Contribution Heatmap
          </h3>
          <p className="text-xs text-white/45">
            Identify which specific assets are generating your portfolio's <span className="font-mono text-cyan-400 font-semibold">{(portfolioVolatility * 100).toFixed(2)}%</span> systematic risk.
          </p>
        </div>

        <button
          onClick={() => setShowExplanation(!showExplanation)}
          className="text-xs font-mono px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-white/60 hover:text-white flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
          type="button"
          id="toggle-risk-contribution-math"
        >
          <HelpCircle className="w-3.5 h-3.5 text-cyan-400" />
          <span>Euler Math Method</span>
        </button>
      </div>

      {/* Explanatory notes if toggled */}
      <AnimatePresence>
        {showExplanation && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="bg-white/[0.02] border border-white/5 rounded-lg p-4 space-y-3 text-[11px] leading-relaxed text-white/50">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider">Euler's Risk Decomposition &amp; Volatility Mapping</h4>
              <p>
                In quantitative risk management, looking solely at stand-alone asset volatility can be misleading. Portfolio-level volatility contribution depends on the asset's nominal size (weight), its individual volatility, and its covariance/correlation structure with the rest of the holdings.
              </p>
              <p>
                Using Euler's theorem for homogeneous functions of degree one, we slice the total portfolio risk exactly into component contributions:
              </p>
              <div className="bg-black/45 p-3 rounded-lg font-mono text-center text-white/80 border border-white/5 space-y-1">
                <div>{"Portfolio Volatility (σp) = Sum of all Asset Risk Contributions"}</div>
                <div className="text-[10px] text-white/40">{"Component Contribution (RC_i) = Weight_i * Marginal Contribution_i"}</div>
              </div>
              <p>
                This allows us to evaluate the **Risk Leverage Ratio** (Risk Contribution % / Weight %). A leverage ratio **greater than 1.0** indicates that an asset generates disproportionately high volatility relative to its allocated size, indicating high-risk holdings that may benefit from active hedging.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Extreme Risk Alert Banner if there are highly disproportionate assets */}
      {highestRiskContributor && highestRiskContributor.percentContribution > 50 && (
        <div className="bg-rose-950/20 border border-rose-500/25 p-3.5 rounded-lg flex items-start gap-3 text-xs text-rose-300">
          <ShieldAlert className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
          <div className="space-y-1">
            <span className="font-bold uppercase tracking-wider text-[10px] text-red-400 font-mono block">Concentrated Volatility Detected</span>
            <p>
              <strong className="text-white font-semibold font-mono">{highestRiskContributor.name} ({highestRiskContributor.ticker})</strong> drives <strong className="text-white text-base font-bold underline decoration-red-400">{highestRiskContributor.percentContribution.toFixed(1)}%</strong> of the total volatility from just a <strong className="text-white font-mono">{highestRiskContributor.weight.toFixed(0)}%</strong> nominal holding weight. It has a Risk Leverage Ratio of <strong className="text-white font-mono">{highestRiskContributor.leverageRatio.toFixed(2)}x</strong>.
            </p>
          </div>
        </div>
      )}

      {/* Main Heatmap Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" id="volatility-contribution-grid">
        {riskContributions.map((asset) => {
          const config = getRiskColorClasses(asset.percentContribution);
          const isSelected = selectedAssetId === asset.id;

          return (
            <div
              key={asset.id}
              onClick={() => setSelectedAssetId(isSelected ? null : asset.id)}
              className={`p-4 rounded-xl border ${config.border} ${config.bg} transition-all duration-300 cursor-pointer flex flex-col justify-between h-44 group relative`}
              id={`heatmap-tile-${asset.id}`}
              style={{ contentVisibility: "auto" }}
            >
              {/* Asset Name and Ticker */}
              <div className="space-y-1">
                <div className="flex justify-between items-start">
                  <div>
                    <span className="text-[10px] font-mono text-white/30 block font-bold">{asset.ticker}</span>
                    <span className="text-xs font-bold text-white group-hover:text-cyan-300 transition-colors uppercase tracking-wider block">
                      {asset.name}
                    </span>
                  </div>
                  <span className={`text-[8px] font-mono font-extrabold px-1.5 py-0.5 rounded tracking-wider uppercase ${config.accent}`}>
                    VContribution
                  </span>
                </div>
              </div>

              {/* Big Percentage Contribution Stat */}
              <div className="my-2.5">
                <div className="flex items-baseline gap-1">
                  <span className={`text-3xl font-extrabold font-mono tracking-tight ${config.textClr}`}>
                    {asset.percentContribution.toFixed(1)}
                  </span>
                  <span className="text-xs text-white/50 font-mono">%</span>
                </div>
                <span className="text-[9px] text-white/40 block">risk contribution to portfolio</span>
              </div>

              {/* Graphical Bar representing Volatility Contribution */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center text-[10px] font-mono">
                  <span className="text-white/40">Portfolio Weight</span>
                  <span className="text-white/70 font-bold">{asset.weight.toFixed(1)}%</span>
                </div>
                {/* Gauge Overlay Bar */}
                <div className="h-1.5 bg-white/5 rounded-full overflow-hidden w-full border border-white/5 relative">
                  {/* Current weight background track */}
                  <div
                    className="h-full bg-white/15 rounded-full absolute left-0"
                    style={{ width: `${asset.weight}%` }}
                  />
                  {/* Vol Contribution filled overlay */}
                  <div
                    className={`h-full rounded-full transition-all duration-500 absolute left-0 ${config.bar}`}
                    style={{ width: `${asset.percentContribution}%` }}
                  />
                </div>
                
                <div className="flex justify-between items-center text-[9px] font-mono pt-1 text-white/35">
                  <span>Risk Leverage:</span>
                  <span className={`font-semibold ${asset.leverageRatio > 1.0 ? "text-rose-400" : "text-emerald-400"}`}>
                    {asset.leverageRatio.toFixed(2)}x
                  </span>
                </div>
              </div>

              {/* Hover selection overlay marker */}
              <div className="absolute bottom-2.5 right-2.5 opacity-0 group-hover:opacity-100 transition-opacity">
                <ArrowUpRight className="w-3.5 h-3.5 text-white/30 hover:text-white" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Asset Detailed Diagnostics Panel */}
      <AnimatePresence>
        {selectedAssetReport && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="bg-[#050505] border border-white/10 rounded-xl p-5 space-y-4"
            id="heatmap-detailed-diagnostic-panel"
          >
            <div className="flex justify-between items-center border-b border-white/5 pb-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: selectedAssetReport.color }} />
                <h4 className="text-xs font-bold text-white uppercase tracking-wider">
                  {selectedAssetReport.name} ({selectedAssetReport.ticker}) Volatility Analytics
                </h4>
              </div>
              <button
                onClick={() => setSelectedAssetId(null)}
                className="text-[10px] font-mono text-white/40 hover:text-white cursor-pointer"
                type="button"
              >
                [Dismiss]
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 font-mono text-center">
              <div className="bg-white/[0.01] border border-white/5 p-3 rounded-lg">
                <div className="flex items-center gap-1.5 justify-center text-white/30 text-[9px] uppercase font-bold">
                  <Percent className="w-3 h-3 text-cyan-400" />
                  <span>Nominal Weight</span>
                </div>
                <div className="text-lg font-bold text-white mt-1">
                  {selectedAssetReport.weight.toFixed(2)}%
                </div>
                <span className="text-[9px] text-white/40 mt-0.5 block">Total asset size portion</span>
              </div>

              <div className="bg-white/[0.01] border border-white/5 p-3 rounded-lg">
                <div className="flex items-center gap-1.5 justify-center text-white/30 text-[9px] uppercase font-bold">
                  <Activity className="w-3 h-3 text-amber-400" />
                  <span>Standalone Vol</span>
                </div>
                <div className="text-lg font-bold text-white mt-1">
                  {selectedAssetReport.volatility.toFixed(2)}%
                </div>
                <span className="text-[9px] text-white/40 mt-0.5 block">Uncorrelated standard dev</span>
              </div>

              <div className="bg-white/[0.01] border border-white/5 p-3 rounded-lg">
                <div className="flex items-center gap-1.5 justify-center text-white/30 text-[9px] uppercase font-bold">
                  <Gauge className="w-3 h-3 text-rose-400" />
                  <span>Marginal Risk Contribution (MCR)</span>
                </div>
                <div className="text-lg font-bold text-white mt-1">
                  {selectedAssetReport.marginalContribution.toFixed(4)}%
                </div>
                <span className="text-[9px] text-white/40 mt-0.5 block">Risk gradient: d(Volatility) / d(Weight)</span>
              </div>

              <div className="bg-white/[0.01] border border-white/5 p-3 rounded-lg">
                <div className="flex items-center gap-1.5 justify-center text-white/30 text-[9px] uppercase font-bold">
                  <Flame className="w-3 h-3 text-red-500" />
                  <span>Euler Component Contribution</span>
                </div>
                <div className="text-lg font-bold text-white mt-1">
                  {selectedAssetReport.absoluteContribution.toFixed(4)}%
                </div>
                <span className="text-[9px] text-white/40 mt-0.5 block">Proportional portfolio vol contribution</span>
              </div>
            </div>

            {/* Qualitative dynamic analysis statement */}
            <div className="bg-white/[0.02] p-3 rounded-lg border border-white/5 text-[11px] text-white/45 flex items-start gap-2.5">
              <TrendingUp className="w-4 h-4 text-cyan-400 flex-shrink-0 mt-0.5" />
              <p>
                {selectedAssetReport.leverageRatio > 1.2 ? (
                  <span>
                    **High Systematic Leverage**: {selectedAssetReport.name} accounts for a disproportionate volume of your portfolio's downside tracking error. For every 1% weight increase in this asset, total portfolio volatility is expected to expand by **{selectedAssetReport.marginalContribution.toFixed(3)}%**. This holding represents a leverage risk and may require offsetting with defensive elements.
                  </span>
                ) : selectedAssetReport.leverageRatio < 0.8 ? (
                  <span>
                    **Risk Immunizer**: {selectedAssetReport.name} acts as a robust hedge, absorbing risk from standard capital allocations. It contributes substantially less risk than its physical allocation. Leverage on this asset is only **{selectedAssetReport.leverageRatio.toFixed(2)}x**, making it an outstanding shock absorber.
                  </span>
                ) : (
                  <span>
                    **Balanced Contributor**: {selectedAssetReport.name} co-aligns closely with your structural weights. Risk contribution is in equilibrium with weight allocation.
                  </span>
                )}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
