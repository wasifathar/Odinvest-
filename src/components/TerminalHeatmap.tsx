/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo } from "react";
import { Flame, TrendingUp, HelpCircle, Layers, Award, Target, Percent, Sparkles, Filter } from "lucide-react";

interface TerminalHeatmapProps {
  terminalValues: number[];
  spotPrice: number;
  targetStrike?: number;
  onHoverBucket?: (pathIds: number[] | null) => void;
  compareTerminalValues?: number[];
  activeSource?: "A" | "B";
  onChangeActiveSource?: (source: "A" | "B") => void;
}

interface HeatmapBin {
  id: number;
  minPrice: number;
  maxPrice: number;
  count: number;
  percentage: number;
  relativeIntensity: number; // 0 to 1 for styling
  cumulativeProbMoreThan: number; // Probability S_T >= minPrice
  pathIndices: number[]; // Indices of paths that ended in this bin
}

export default function TerminalHeatmap({
  terminalValues,
  spotPrice,
  targetStrike,
  onHoverBucket,
  compareTerminalValues,
  activeSource = "A",
  onChangeActiveSource,
}: TerminalHeatmapProps) {
  const [hoveredBin, setHoveredBin] = useState<HeatmapBin | null>(null);

  // Dynamic selection of dataset based on comparison state
  const valuesToUse = useMemo(() => {
    if (activeSource === "B" && compareTerminalValues) {
      return compareTerminalValues;
    }
    return terminalValues;
  }, [terminalValues, compareTerminalValues, activeSource]);

  // Sort terminal values for statistical calculations
  const sortedValues = useMemo(() => {
    return [...valuesToUse].sort((a, b) => a - b);
  }, [valuesToUse]);

  // Compute key empirical percentiles
  const percentiles = useMemo(() => {
    if (sortedValues.length === 0) return { p10: 0, p25: 0, p50: 0, p75: 0, p90: 0, min: 0, max: 0 };
    const getP = (p: number) => {
      const idx = Math.floor((sortedValues.length - 1) * p);
      return sortedValues[idx];
    };
    return {
      p10: getP(0.10),
      p25: getP(0.25),
      p50: getP(0.50), // Median
      p75: getP(0.75),
      p90: getP(0.90),
      min: sortedValues[0],
      max: sortedValues[sortedValues.length - 1],
    };
  }, [sortedValues]);

  // Construct 18-bin high-fidelity layout
  const bins = useMemo(() => {
    if (valuesToUse.length === 0) return [];

    const numBins = 18;
    // Pad minimum and maximum slightly to create clean bucket limits
    const rawMin = Math.min(...valuesToUse);
    const rawMax = Math.max(...valuesToUse);
    const minPadding = rawMin * 0.99;
    const maxPadding = rawMax * 1.01;
    const bucketRange = maxPadding - minPadding;
    const binWidth = bucketRange / numBins;

    const heatmapBins: HeatmapBin[] = Array.from({ length: numBins }, (_, idx) => {
      const minPrice = minPadding + idx * binWidth;
      const maxPrice = minPrice + binWidth;
      return {
        id: idx,
        minPrice,
        maxPrice,
        count: 0,
        percentage: 0,
        relativeIntensity: 0,
        cumulativeProbMoreThan: 0,
        pathIndices: [],
      };
    });

    // Allocate terminal paths to specific bins
    valuesToUse.forEach((val, pathIdx) => {
      let bIdx = Math.floor((val - minPadding) / binWidth);
      if (bIdx < 0) bIdx = 0;
      if (bIdx >= numBins) bIdx = numBins - 1;
      
      heatmapBins[bIdx].count++;
      heatmapBins[bIdx].pathIndices.push(pathIdx);
    });

    const totalPaths = valuesToUse.length || 1;
    const maxBinCount = Math.max(...heatmapBins.map(b => b.count), 1);

    // Calculate probabilities and color weights
    let runningSumOfSucceedingPaths = totalPaths;
    heatmapBins.forEach((bin) => {
      bin.percentage = (bin.count / totalPaths) * 100;
      bin.relativeIntensity = bin.count / maxBinCount;
      bin.cumulativeProbMoreThan = (runningSumOfSucceedingPaths / totalPaths) * 100;
      
      // Decrease remaining paths for cumulative estimation
      runningSumOfSucceedingPaths -= bin.count;
    });

    return heatmapBins;
  }, [valuesToUse]);

  // Utility to determine background styling based on density
  const getIntensityStyle = (intensity: number) => {
    if (intensity === 0) {
      return {
        bg: "bg-white/[0.01] border-white/5",
        text: "text-white/20",
        border: "border-white/5"
      };
    }

    const isScenarioB = activeSource === "B";

    if (intensity < 0.15) {
      return {
        bg: isScenarioB
          ? "bg-purple-950/20 hover:bg-purple-950/30 border-purple-900/30"
          : "bg-cyan-950/20 hover:bg-cyan-950/30 border-cyan-900/30",
        text: isScenarioB ? "text-purple-400/50" : "text-cyan-400/50",
        border: isScenarioB ? "border-purple-900/40" : "border-cyan-900/40"
      };
    }
    if (intensity < 0.35) {
      return {
        bg: isScenarioB
          ? "bg-purple-900/30 hover:bg-purple-800/30 border-purple-700/40"
          : "bg-cyan-850/40 hover:bg-cyan-800/40 border-cyan-700/40",
        text: isScenarioB ? "text-purple-300" : "text-cyan-400/70",
        border: isScenarioB ? "border-purple-600/30" : "border-cyan-600/30"
      };
    }
    if (intensity < 0.65) {
      return {
        bg: isScenarioB
          ? "bg-purple-500/25 hover:bg-purple-500/35 border-purple-400/45"
          : "bg-cyan-500/30 hover:bg-cyan-500/40 border-cyan-400/50",
        text: isScenarioB ? "text-purple-200" : "text-cyan-200",
        border: isScenarioB ? "border-purple-400/50" : "border-cyan-400/60"
      };
    }
    if (intensity < 0.85) {
      return {
        bg: isScenarioB
          ? "bg-purple-500/45 hover:bg-purple-500/55 border-purple-400/60 shadow-[0_0_8px_rgba(168,85,247,0.15)]"
          : "bg-emerald-500/45 hover:bg-emerald-500/55 border-emerald-400/60 shadow-[0_0_8px_rgba(16,185,129,0.15)]",
        text: isScenarioB ? "text-purple-100 font-bold" : "text-emerald-100 font-bold",
        border: isScenarioB ? "border-purple-400/70" : "border-emerald-400/70"
      };
    }
    // High probability Mode Peak "Thermal Center"
    return {
      bg: isScenarioB
        ? "bg-fuchsia-500/65 hover:bg-fuchsia-500/75 border-fuchsia-400 shadow-[0_0_12px_rgba(217,70,239,0.25)] ring-1 ring-fuchsia-400/30 animate-pulse"
        : "bg-amber-500/65 hover:bg-amber-500/75 border-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.25)] ring-1 ring-amber-400/30 animate-pulse",
      text: isScenarioB ? "text-fuchsia-50 font-bold" : "text-amber-50 font-bold",
      border: isScenarioB ? "border-fuchsia-400" : "border-amber-400"
    };
  };

  const handleMouseEnterBin = (bin: HeatmapBin) => {
    setHoveredBin(bin);
    if (onHoverBucket) {
      onHoverBucket(bin.pathIndices);
    }
  };

  const handleMouseLeaveBin = () => {
    setHoveredBin(null);
    if (onHoverBucket) {
      onHoverBucket(null);
    }
  };

  return (
    <div className="bg-[#0f0f0f] border border-white/10 p-5 rounded-xl space-y-6" id="terminal-probability-heatmap-container">
      {/* Title & Concept block */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/5 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5">
            <Flame className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
            <span className="text-[9px] font-extrabold text-amber-400 bg-amber-500/10 px-2.5 py-0.5 rounded uppercase tracking-wider font-mono">
              Empirical Density Grounding
            </span>
          </div>
          <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <span>Terminal Value Probability Heatmap</span>
            {compareTerminalValues && (
              <span className="text-[8.5px] px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/20 font-mono font-extrabold normal-case">
                ACTIVE: {activeSource === "A" ? "Scenario A" : "Scenario B"}
              </span>
            )}
          </h4>
          <p className="text-[11px] text-white/40 leading-relaxed font-sans">
            A high-resolution spectral heatmap showing areas of terminal price concentration. Hover over any bucket to highlight ending paths and inspect conditional probabilities.
          </p>
        </div>

        {/* Tab/Toggle and Legend tools */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Active dataset selector */}
          {compareTerminalValues && onChangeActiveSource && (
            <div className="flex items-center gap-1 bg-black/40 p-1 border border-white/5 rounded-lg text-[9px] font-mono">
              <button
                type="button"
                onClick={() => onChangeActiveSource("A")}
                className={`px-2 py-1 font-bold rounded cursor-pointer transition-all ${
                  activeSource === "A"
                    ? "bg-cyan-500/15 text-cyan-400 border border-cyan-500/25"
                    : "text-white/45 hover:text-white/80 border border-transparent"
                }`}
              >
                SCENARIO A
              </button>
              <button
                type="button"
                onClick={() => onChangeActiveSource("B")}
                className={`px-2 py-1 font-bold rounded cursor-pointer transition-all ${
                  activeSource === "B"
                    ? "bg-purple-500/15 text-purple-400 border border-purple-500/25"
                    : "text-white/45 hover:text-white/80 border border-transparent"
                }`}
              >
                SCENARIO B
              </button>
            </div>
          )}

          {/* Legend */}
          <div className="flex items-center gap-2 text-[9px] font-mono shrink-0 py-1.5 px-2.5 bg-black/40 border border-white/5 rounded-lg">
            <span className="text-white/35">DENSITY:</span>
            <div className="flex gap-0.5 items-center">
              <span className="w-2.5 h-1.5 bg-white/5 border border-white/10 rounded-sm" title="Zero paths" />
              <span className="w-2.5 h-1.5 bg-cyan-950/40 rounded-sm" title="Low density" />
              <span className="w-2.5 h-1.5 bg-cyan-500/40 rounded-sm" title="Moderate density" />
              <span className="w-2.5 h-1.5 bg-emerald-500/45 rounded-sm" title="High density" />
              <span className="w-2.5 h-1.5 bg-amber-500/75 rounded-sm animate-pulse" title="Peak cluster (Mode)" />
            </div>
            <span className="text-white/45 bg-white/5 px-1 rounded font-bold uppercase tracking-wider">
              18 BINS
            </span>
          </div>
        </div>
      </div>

      {/* Heatmap ribbon */}
      <div className="space-y-3">
        <div 
          className="grid gap-1 sm:gap-1.5 items-stretch" 
          style={{ gridTemplateColumns: "repeat(18, minmax(0, 1fr))" }}
          id="heatmap-ribbon-grid"
        >
          {bins.map((bin) => {
            const style = getIntensityStyle(bin.relativeIntensity);
            const isHovered = hoveredBin?.id === bin.id;
            return (
              <div
                key={bin.id}
                onMouseEnter={() => handleMouseEnterBin(bin)}
                onMouseLeave={handleMouseLeaveBin}
                className={`aspect-[4/5] sm:aspect-square flex flex-col justify-center items-center rounded border text-[9px] font-mono cursor-crosshair select-none transition-all duration-150 relative ${style.bg} ${style.border} ${
                  isHovered ? "scale-105 ring-1 ring-white/30 z-10" : ""
                }`}
              >
                <span className={style.text}>{bin.count > 0 ? bin.count : "-"}</span>
                {bin.count > 0 && (
                  <span className="text-[7px] text-white/30 scale-75 mt-0.5 leading-none">
                    {bin.percentage.toFixed(0)}%
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* Boundary indicators */}
        <div className="flex justify-between items-center text-[9px] font-mono text-white/30 border-t border-white/5 pt-1.5 px-0.5">
          <div className="flex items-center gap-1">
            <span className="text-white/20">MIN REALIZATION:</span>
            <span className="text-white/60 font-bold">${percentiles.min.toFixed(0)}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />
            <span className="text-white/20">S₀ BASE:</span>
            <span className="text-cyan-405 font-bold">${spotPrice.toFixed(0)}</span>
          </div>
          {targetStrike && (
            <div className="flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
              <span className="text-white/20">BARRIER K:</span>
              <span className="text-amber-400 font-bold">${targetStrike.toFixed(0)}</span>
            </div>
          )}
          <div className="flex items-center gap-1">
            <span className="text-white/20">MAX REALIZATION:</span>
            <span className="text-white/60 font-bold">${percentiles.max.toFixed(0)}</span>
          </div>
        </div>
      </div>

      {/* Interactive HUD / Tooltip Output */}
      <div className="min-h-[64px] bg-[#050505] border border-white/5 p-3 rounded-lg relative overflow-hidden flex flex-col justify-center select-none/no-select">
        {hoveredBin ? (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center animate-fadeIn font-mono">
            <div className="space-y-0.5">
              <span className="text-[8px] text-white/35 uppercase tracking-widest block font-bold">Bucket Price Range</span>
              <span className="text-xs font-bold text-white leading-none">
                ${hoveredBin.minPrice.toFixed(2)} - ${hoveredBin.maxPrice.toFixed(2)}
              </span>
            </div>
            <div className="space-y-0.5">
              <span className="text-[8px] text-white/35 uppercase tracking-widest block font-bold">Absolute Density</span>
              <span className="text-xs font-bold text-cyan-400 leading-none">
                {hoveredBin.count} paths ({hoveredBin.percentage.toFixed(1)}%)
              </span>
            </div>
            <div className="space-y-0.5">
              <span className="text-[8px] text-white/35 uppercase tracking-widest block font-bold">Prob (S_T ≥ Lower Bound)</span>
              <span className="text-xs font-bold text-emerald-400 leading-none">
                {hoveredBin.cumulativeProbMoreThan.toFixed(1)}%
              </span>
            </div>
            <div className="space-y-0.5">
              <span className="text-[8px] text-white/35 uppercase tracking-widest block font-bold">Mode Clustering Index</span>
              <span className="text-xs font-bold text-amber-400 leading-none flex items-center gap-1">
                {(hoveredBin.relativeIntensity * 10).toFixed(1)}/10
                {hoveredBin.relativeIntensity >= 0.85 && <Sparkles className="w-3 h-3 text-amber-400 animate-pulse" />}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 justify-center text-white/30 text-xs py-1">
            <Filter className="w-3.5 h-3.5 text-white/20 leading-none" />
            <span className="font-mono text-[10px] tracking-wider uppercase">Hover over a heatmap cell to drill down into empirical probabilities</span>
          </div>
        )}
      </div>

      {/* Empirical Percentiles and IQR Outcomes (Central high probability estimation) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* Extreme Downside Outcome Box */}
        <div className="bg-[#050505] p-3.5 border border-white/5 rounded-xl space-y-1.5 font-mono">
          <div className="flex justify-between items-center text-[9px] uppercase font-bold text-white/35">
            <span>Downside Threshold (P10)</span>
            <span className="text-rose-450 text-[8px] bg-rose-500/10 px-1 rounded leading-none">10% Extreme</span>
          </div>
          <span className="text-base font-extrabold text-white block">
            ${percentiles.p10.toFixed(2)}
          </span>
          <p className="text-[9.5px] text-white/35 font-sans leading-relaxed">
            There is a <span className="text-rose-400 font-semibold">10% probability</span> of the asset price ending at or below this valuation index.
          </p>
        </div>

        {/* Central High-Probability IQR outcome */}
        <div className="bg-[#050505] p-3.5 border border-white/5 rounded-xl space-y-1.5 font-mono ring-1 ring-cyan-500/10 relative">
          <div className="flex justify-between items-center text-[9px] uppercase font-bold text-white/35">
            <span>Interquartile Core (IQR)</span>
            <span className="text-cyan-400 text-[8px] bg-cyan-500/10 px-1 rounded leading-none font-extrabold">50% Core Probability</span>
          </div>
          <span className="text-base font-extrabold text-cyan-400 block">
            ${percentiles.p25.toFixed(0)} - ${percentiles.p75.toFixed(0)}
          </span>
          <p className="text-[9.5px] text-white/35 font-sans leading-relaxed">
            The middle <span className="text-cyan-300 font-semibold">50% of simulated realizations</span> terminated within this central high-probability zone.
          </p>
        </div>

        {/* Extreme Upside Outcome Box */}
        <div className="bg-[#050505] p-3.5 border border-white/5 rounded-xl space-y-1.5 font-mono">
          <div className="flex justify-between items-center text-[9px] uppercase font-bold text-white/35">
            <span>Upside Target (P90)</span>
            <span className="text-emerald-400 text-[8px] bg-emerald-500/10 px-1 rounded leading-none">10% Extreme</span>
          </div>
          <span className="text-base font-extrabold text-white block">
            ${percentiles.p90.toFixed(2)}
          </span>
          <p className="text-[9.5px] text-white/35 font-sans leading-relaxed">
            There is a <span className="text-emerald-400 font-semibold">10% cumulative probability</span> of outperforming this terminal price level.
          </p>
        </div>
      </div>
    </div>
  );
}
