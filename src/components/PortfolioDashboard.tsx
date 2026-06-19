/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo } from "react";
import { PortfolioAsset } from "../types";
import { PieChart, HelpCircle, Info, TrendingUp, Compass, ChevronRight } from "lucide-react";

interface PortfolioDashboardProps {
  assets: PortfolioAsset[];
  normalizedAssets: (PortfolioAsset & { normalizedWeight: number })[];
  currentStats: { expectedReturn: number; volatility: number; sharpeRatio: number };
  mptData: {
    cloud: any[];
    frontier: any[];
    maxSharpePoint?: {
      volatility: number;
      expectedReturn: number;
      sharpeRatio: number;
      weights?: number[];
    };
  };
}

function polarToCartesian(centerX: number, centerY: number, radius: number, angleInDegrees: number) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;
  return {
    x: centerX + radius * Math.cos(angleInRadians),
    y: centerY + radius * Math.sin(angleInRadians),
  };
}

function getDonutSegmentPath(
  cx: number,
  cy: number,
  rIn: number,
  rOut: number,
  startAngle: number,
  endAngle: number
): string {
  let sAngle = startAngle;
  let eAngle = endAngle;
  if (eAngle - sAngle >= 360) {
    eAngle = sAngle + 359.999;
  }

  const startOut = polarToCartesian(cx, cy, rOut, sAngle);
  const endOut = polarToCartesian(cx, cy, rOut, eAngle);
  const startIn = polarToCartesian(cx, cy, rIn, eAngle);
  const endIn = polarToCartesian(cx, cy, rIn, sAngle);
  const largeArcFlag = eAngle - sAngle <= 180 ? "0" : "1";

  return [
    `M ${startOut.x.toFixed(2)} ${startOut.y.toFixed(2)}`,
    `A ${rOut} ${rOut} 0 ${largeArcFlag} 1 ${endOut.x.toFixed(2)} ${endOut.y.toFixed(2)}`,
    `L ${startIn.x.toFixed(2)} ${startIn.y.toFixed(2)}`,
    `A ${rIn} ${rIn} 0 ${largeArcFlag} 0 ${endIn.x.toFixed(2)} ${endIn.y.toFixed(2)}`,
    "Z"
  ].join(" ");
}

export default function PortfolioDashboard({
  assets,
  normalizedAssets,
  currentStats,
  mptData,
}: PortfolioDashboardProps) {
  // Toggle between viewing current user configuration or optimized portfolio weights
  const [activeTab, setActiveTab] = useState<"current" | "optimal">("current");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  // Determine current active weights set based on activeTab
  const chartData = useMemo(() => {
    return assets.map((asset, idx) => {
      let weightPct = 0;
      if (activeTab === "current") {
        weightPct = normalizedAssets[idx]?.normalizedWeight || 0;
      } else {
        weightPct = mptData.maxSharpePoint?.weights
          ? mptData.maxSharpePoint.weights[idx] * 100
          : 0;
      }
      return {
        ...asset,
        activeWeight: weightPct,
      };
    });
  }, [assets, normalizedAssets, mptData.maxSharpePoint, activeTab]);

  // Aggregate sum for safety verification
  const totalWeightSum = useMemo(() => {
    return chartData.reduce((sum, item) => sum + item.activeWeight, 0) || 1;
  }, [chartData]);

  // Generate pie segments positions
  const segments = useMemo(() => {
    let accumulatedAngle = 0;
    return chartData.map((asset) => {
      const sliceSizeDegrees = (asset.activeWeight / totalWeightSum) * 360;
      const startAngle = accumulatedAngle;
      const endAngle = accumulatedAngle + sliceSizeDegrees;
      accumulatedAngle = endAngle;

      return {
        ...asset,
        startAngle,
        endAngle,
      };
    });
  }, [chartData, totalWeightSum]);

  // Focused state for card description text
  const currentFocusedAsset = useMemo(() => {
    const idx = hoveredIdx !== null ? hoveredIdx : selectedIdx;
    if (idx !== null && segments[idx]) {
      return segments[idx];
    }
    return null;
  }, [hoveredIdx, selectedIdx, segments]);

  // Key metrics depending on current view
  const activeStats = useMemo(() => {
    if (activeTab === "current") {
      return {
        expectedReturn: currentStats.expectedReturn * 100,
        volatility: currentStats.volatility * 100,
        sharpeRatio: currentStats.sharpeRatio,
        label: "Your Mix Details",
      };
    } else {
      return {
        expectedReturn: (mptData.maxSharpePoint?.expectedReturn || 0) * 100,
        volatility: (mptData.maxSharpePoint?.volatility || 0.1) * 100,
        sharpeRatio: mptData.maxSharpePoint?.sharpeRatio || 0,
        label: "Optimal Sharpe Mix",
      };
    }
  }, [activeTab, currentStats, mptData.maxSharpePoint]);

  return (
    <div className="bg-[#0f0f0f] border border-white/10 p-5 rounded-xl space-y-5" id="portfolio-dashboard-card">
      {/* Header and Switch Tabs */}
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-3">
        <div className="space-y-1">
          <h4 className="text-xs font-semibold text-white uppercase tracking-widest flex items-center gap-1.5">
            <PieChart className="w-4 h-4 text-emerald-400" />
            Portfolio Dashboard
          </h4>
          <p className="text-[11px] text-white/40">Interactive asset allocation distribution and risk contribution ratios.</p>
        </div>

        {/* Tab Switcher */}
        <div className="grid grid-cols-2 gap-1 bg-[#050505] p-0.5 border border-white/5 rounded-lg text-xs font-mono self-start sm:self-auto">
          <button
            onClick={() => {
              setActiveTab("current");
              setSelectedIdx(null);
            }}
            className={`py-1 px-3 rounded font-semibold uppercase text-[10px] tracking-wider transition cursor-pointer ${
              activeTab === "current"
                ? "bg-emerald-500 text-black shadow-md font-bold"
                : "text-white/40 hover:text-white"
            }`}
          >
            Your Current
          </button>
          <button
            onClick={() => {
              setActiveTab("optimal");
              setSelectedIdx(null);
            }}
            className={`py-1 px-3 rounded font-semibold uppercase text-[10px] tracking-wider transition cursor-pointer ${
              activeTab === "optimal"
                ? "bg-cyan-500 text-black shadow-md font-bold"
                : "text-white/40 hover:text-white"
            }`}
          >
            Max Sharpe
          </button>
        </div>
      </div>

      {/* Main Grid View */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
        {/* Interactive Pie Chart (Col 5) */}
        <div className="md:col-span-5 flex flex-col items-center justify-center relative">
          <div className="w-[180px] h-[180px] relative flex items-center justify-center">
            <svg
              viewBox="0 0 200 200"
              width="100%"
              height="100%"
              className="overflow-visible select-none"
            >
              <g transform="translate(0, 0)">
                {segments.map((seg, idx) => {
                  const isHovered = hoveredIdx === idx;
                  const isSelected = selectedIdx === idx;
                  const isActive = isHovered || isSelected;

                  // Outer radius expands on hover
                  const rOut = isActive ? 90 : 80;
                  // Inner radius shrinks slightly on hover to give a beautiful high contrast expansion
                  const rIn = isActive ? 48 : 53;

                  const path = getDonutSegmentPath(100, 100, rIn, rOut, seg.startAngle, seg.endAngle);

                  return (
                    <path
                      key={`donut-slice-${idx}`}
                      d={path}
                      fill={seg.color}
                      stroke="#0f0f0f"
                      strokeWidth={isActive ? "2" : "1"}
                      className="transition-all duration-300 ease-out cursor-pointer hover:opacity-100"
                      style={{
                        opacity: hoveredIdx !== null && !isHovered ? 0.35 : 0.85,
                      }}
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      onClick={() => setSelectedIdx(selectedIdx === idx ? null : idx)}
                    />
                  );
                })}
              </g>

              {/* Central Circle info display */}
              <circle cx="100" cy="100" r="46" fill="#0c0c0c" stroke="rgba(255,255,255,0.04)" strokeWidth="1" />
            </svg>

            {/* Float values inside the donut hole */}
            <div className="absolute inset-0 flex flex-col justify-center items-center text-center pointer-events-none p-2 mt-1">
              {currentFocusedAsset ? (
                <>
                  <span className="text-[9px] uppercase tracking-wider font-mono font-bold" style={{ color: currentFocusedAsset.color }}>
                    {currentFocusedAsset.name.split(" ")[0]}
                  </span>
                  <span className="text-sm font-extrabold font-mono text-white leading-tight">
                    {currentFocusedAsset.activeWeight.toFixed(0)}%
                  </span>
                  <span className="text-[8px] text-white/30 tracking-tight leading-3">Allocation</span>
                </>
              ) : (
                <>
                  <span className="text-[8px] uppercase font-mono font-semibold text-white/30 tracking-wider">PORTFOLIO</span>
                  <span className="text-sm font-extrabold font-mono text-white leading-snug">
                    {activeStats.expectedReturn.toFixed(1)}%
                  </span>
                  <span className="text-[7.5px] uppercase font-mono font-bold text-white/40 tracking-tight" style={{ color: activeTab === "optimal" ? "#22d3ee" : "#34d399" }}>
                    SHARPE {activeStats.sharpeRatio.toFixed(2)}
                  </span>
                </>
              )}
            </div>
          </div>

          <p className="text-[9px] text-white/30 mt-3 font-mono">
            * Hover or tap slices to inspect individual parameters.
          </p>
        </div>

        {/* Legend Panel & Analytical Metrics (Col 7) */}
        <div className="md:col-span-7 space-y-4">
          <div className="space-y-2.5">
            {segments.map((seg, idx) => {
              const isFocused = hoveredIdx === idx || selectedIdx === idx;
              
              return (
                <div
                  key={`legend-${seg.id}`}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  onClick={() => setSelectedIdx(selectedIdx === idx ? null : idx)}
                  className={`p-2.5 rounded-lg border transition duration-150 flex items-center justify-between cursor-pointer ${
                    isFocused 
                      ? "bg-[#050505] border-white/20 shadow-md" 
                      : "bg-[#0a0a0a]/50 border-white/5 hover:bg-[#050505] hover:border-white/10"
                  }`}
                >
                  <div className="flex items-center gap-2 max-w-[65%]">
                    <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: seg.color }} />
                    <div className="min-w-0">
                      <span className="text-[11.5px] font-bold text-white block truncate">{seg.name}</span>
                      <span className="text-[9px] text-white/30 block font-mono">
                        Exp. Ret: {(seg.expectedReturn * 100).toFixed(0)}% • Vol: {(seg.volatility * 100).toFixed(0)}%
                      </span>
                    </div>
                  </div>

                  <div className="text-right font-mono flex items-center gap-1">
                    <div>
                      <span className="text-xs font-bold text-white block">{seg.activeWeight.toFixed(1)}%</span>
                      <span className="text-[8px] text-white/25 block uppercase tracking-wider">Weight</span>
                    </div>
                    <ChevronRight className="w-3.5 h-3.5 text-white/20" />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Quick Informational stat comparing */}
          <div className="bg-[#050505]/40 border border-white/5 p-3 rounded-lg flex items-start gap-2">
            <Compass className="w-4 h-4 text-cyan-400 mt-0.5 flex-shrink-0" />
            <div className="space-y-1">
              <span className="text-[9.5px] font-semibold text-white/60 uppercase block font-mono">
                {activeTab === "current" ? "Your Mix Analytics" : "Max Sharpe Efficiency Gain"}
              </span>
              <p className="text-[9.5px] text-white/35 leading-relaxed">
                {activeTab === "current" ? (
                  "Your asset weights represent the current allocation. To achieve optimized covariance-based hedging, review the Max Sharpe Ratio mix."
                ) : (
                  `By moving into this optimized mix, expected portfolio volatility drops to ${activeStats.volatility.toFixed(2)}% while supporting a Sharpe ratio yield increase to ${activeStats.sharpeRatio.toFixed(2)}.`
                )}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
