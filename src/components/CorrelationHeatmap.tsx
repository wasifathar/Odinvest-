/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState, useMemo } from "react";
import * as d3 from "d3";
import { PortfolioAsset } from "../types";
import { CORRELATION_MATRIX } from "../utils/quant";
import { Info, Sparkles, SlidersHorizontal, Layers, CheckSquare, RefreshCw, Compass, ShieldAlert, BarChart } from "lucide-react";

interface CorrelationHeatmapProps {
  assets: PortfolioAsset[];
  onCorrelationChange?: () => void;
}

export default function CorrelationHeatmap({ assets, onCorrelationChange }: CorrelationHeatmapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  // Keep track of local state for CORRELATION_MATRIX values
  // Since CORRELATION_MATRIX is imported from quant.ts, we can read/write to it
  // and trigger upstream calculations in real time.
  const [matrixState, setMatrixState] = useState<number[][]>(() => 
    CORRELATION_MATRIX.map(row => [...row])
  );

  // Currently selected cell pairing index
  // Default to [0, 1] which is Tech / Bonds (customarily highly uncorrelated/hedged)
  const [selectedPair, setSelectedPair] = useState<{
    rowIdx: number;
    colIdx: number;
    rowName: string;
    colName: string;
    rowTicker: string;
    colTicker: string;
  } | null>({
    rowIdx: 0,
    colIdx: 1,
    rowName: assets[0]?.name || "Tech Stocks",
    colName: assets[1]?.name || "US Gov Bonds",
    rowTicker: assets[0]?.ticker || "QQQ",
    colTicker: assets[1]?.ticker || "TLT"
  });

  const [hoveredCell, setHoveredCell] = useState<{
    rowName: string;
    colName: string;
    rowTicker: string;
    colTicker: string;
    value: number;
    color: string;
  } | null>(null);

  // Map asset IDs to their corresponding index in the pre-defined CORRELATION_MATRIX
  const standardOrder = ["tech", "bonds", "gold", "crypto"];

  const heatmapData = useMemo(() => {
    const data: Array<{
      rowId: string;
      rowIdx: number;
      rowName: string;
      rowTicker: string;
      rowColor: string;
      colId: string;
      colIdx: number;
      colName: string;
      colTicker: string;
      colColor: string;
      value: number;
    }> = [];

    // Construct combinations for 4x4 matrix based on active state of assets
    assets.forEach((rowAsset) => {
      const rowIdx = standardOrder.indexOf(rowAsset.id);
      if (rowIdx === -1) return;

      assets.forEach((colAsset) => {
        const colIdx = standardOrder.indexOf(colAsset.id);
        if (colIdx === -1) return;

        // Fetch covariance correlation value from our local matrix state
        const value = matrixState[rowIdx][colIdx];

        data.push({
          rowId: rowAsset.id,
          rowIdx,
          rowName: rowAsset.name,
          rowTicker: rowAsset.ticker || rowAsset.name.slice(0, 4),
          rowColor: rowAsset.color,
          colId: colAsset.id,
          colIdx,
          colName: colAsset.name,
          colTicker: colAsset.ticker || colAsset.name.slice(0, 4),
          colColor: colAsset.color,
          value,
        });
      });
    });

    return data;
  }, [assets, matrixState]);

  // Adjust correlation for a specific cell pairing (synchronous, symmetric update)
  const handleCorrelationUpdate = (rowIdx: number, colIdx: number, newValue: number) => {
    if (rowIdx === colIdx) return; // Diagonal must strictly remain 1.00
    
    // Clamp the value to standard correlation limits [-1, 1]
    const clamped = Math.max(-1, Math.min(1, parseFloat(newValue.toFixed(2))));

    // Update global array so MPT solvers in utilities receive the fresh coefficient
    CORRELATION_MATRIX[rowIdx][colIdx] = clamped;
    CORRELATION_MATRIX[colIdx][rowIdx] = clamped;

    // Trigger local state representation
    setMatrixState(prev => {
      const next = prev.map(r => [...r]);
      next[rowIdx][colIdx] = clamped;
      next[colIdx][rowIdx] = clamped;
      return next;
    });

    // Notify parent optimizer container to trigger real-time re-evaluations
    if (onCorrelationChange) {
      onCorrelationChange();
    }
  };

  // Quick Correlation Profiles Presets
  const applyPresetProfile = (type: "baseline" | "high_beta" | "flight_to_quality" | "stagflation_spike") => {
    let preset: number[][] = [];
    switch (type) {
      case "baseline":
        preset = [
          [1.00, -0.15,  0.10,  0.45], // QQQ
          [-0.15, 1.00,  0.25, -0.20], // TLT
          [0.10,  0.25,  1.00,  0.05], // GLD
          [0.45, -0.20,  0.05,  1.00]  // BTC
        ];
        break;
      case "high_beta":
        preset = [
          [1.00, 0.40,  0.35,  0.80], // High risk-on positive co-alignment
          [0.40, 1.00,  0.20,  0.15],
          [0.35,  0.20,  1.00,  0.25],
          [0.80,  0.15,  0.25,  1.00]
        ];
        break;
      case "flight_to_quality":
        preset = [
          [1.00, -0.65, -0.15,  0.30], // High flight to bonds and gold away from tech/crypto
          [-0.65, 1.00,  0.45, -0.55],
          [-0.15,  0.45,  1.00, -0.10],
          [0.30, -0.55, -0.10,  1.00]
        ];
        break;
      case "stagflation_spike":
        preset = [
          [1.00,  0.55, -0.20,  0.40], // Inflation kills both equities AND bonds!
          [0.55,  1.00, -0.10,  0.10], // Correlation yields highly positive
          [-0.20, -0.10,  1.00,  0.05], // Gold acts as sole unassociated anchor
          [0.40,  0.10,  0.05,  1.00]
        ];
        break;
    }

    // Load preset into global array
    preset.forEach((row, rIdx) => {
      row.forEach((val, cIdx) => {
        CORRELATION_MATRIX[rIdx][cIdx] = val;
      });
    });

    setMatrixState(preset);

    if (selectedPair) {
      // Keep selected values fresh in slider context
      const rowIdx = selectedPair.rowIdx;
      const colIdx = selectedPair.colIdx;
      const rowAsset = assets.find(a => standardOrder[rowIdx] === a.id);
      const colAsset = assets.find(a => standardOrder[colIdx] === a.id);
      if (rowAsset && colAsset) {
        setSelectedPair({
          rowIdx,
          colIdx,
          rowName: rowAsset.name,
          colName: colAsset.name,
          rowTicker: rowAsset.ticker || rowAsset.name.slice(0, 4),
          colTicker: colAsset.ticker || colAsset.name.slice(0, 4),
        });
      }
    }

    if (onCorrelationChange) {
      onCorrelationChange();
    }
  };

  useEffect(() => {
    if (!svgRef.current || heatmapData.length === 0) return;

    // Clear previous elements
    const svgElement = d3.select(svgRef.current);
    svgElement.selectAll("*").remove();

    // Standard margins & sizes
    const margin = { top: 40, right: 30, bottom: 40, left: 110 };
    const width = 380 - margin.left - margin.right;
    const height = 300 - margin.top - margin.bottom;

    // Setup active labels
    const rowNames = Array.from(new Set(heatmapData.map((d) => d.rowName))) as string[];
    const colNames = Array.from(new Set(heatmapData.map((d) => d.colName))) as string[];

    const g = svgElement
      .attr("width", width + margin.left + margin.right)
      .attr("height", height + margin.top + margin.bottom)
      .append("g")
      .attr("transform", `translate(${margin.left}, ${margin.top})`);

    // Scale bands
    const xScale = d3.scaleBand()
      .range([0, width])
      .domain(colNames)
      .padding(0.06);

    const yScale = d3.scaleBand()
      .range([0, height])
      .domain(rowNames)
      .padding(0.06);

    // Color Scale: Diverging scheme
    // -1.0 (highly negative: rose-500) to 0.0 (slate-900) to +1.0 (cyan-400 / emerald-400)
    const colorScale = d3.scaleLinear<string>()
      .domain([-1.0, -0.4, 0.0, 0.4, 1.0])
      .range(["#f43f5e", "#fda4af", "#17171e", "#67e8f9", "#06b6d4"]);

    // Build grid cells
    const cells = g.selectAll(".cell")
      .data(heatmapData as any[])
      .enter()
      .append("g")
      .attr("class", "cell-group");

    cells.append("rect")
      .attr("x", (d: any) => xScale(d.colName) || 0)
      .attr("y", (d: any) => yScale(d.rowName) || 0)
      .attr("rx", 5)
      .attr("ry", 5)
      .attr("width", xScale.bandwidth())
      .attr("height", yScale.bandwidth())
      .style("fill", (d: any) => colorScale(d.value))
      .style("stroke", (d: any) => {
        // Highlight cell border if it is the currently selected interactive pair
        if (selectedPair && ((selectedPair.rowIdx === d.rowIdx && selectedPair.colIdx === d.colIdx) || 
                             (selectedPair.rowIdx === d.colIdx && selectedPair.colIdx === d.rowIdx))) {
          return "#22d3ee"; // Neon cyan border for selection
        }
        return "rgba(255, 255, 255, 0.08)";
      })
      .style("stroke-width", (d: any) => {
        if (selectedPair && ((selectedPair.rowIdx === d.rowIdx && selectedPair.colIdx === d.colIdx) || 
                             (selectedPair.rowIdx === d.colIdx && selectedPair.colIdx === d.rowIdx))) {
          return "2px";
        }
        return "1px";
      })
      .style("cursor", (d: any) => d.rowIdx === d.colIdx ? "default" : "pointer")
      .on("click", function (event, d: any) {
        if (d.rowIdx === d.colIdx) return; // Diagonal is non-interactive self correlation
        setSelectedPair({
          rowIdx: d.rowIdx,
          colIdx: d.colIdx,
          rowName: d.rowName,
          colName: d.colName,
          rowTicker: d.rowTicker,
          colTicker: d.colTicker
        });
      })
      .on("mouseover", function (event, d: any) {
        // Highlight stroke if not selected
        const isSelected = selectedPair && ((selectedPair.rowIdx === d.rowIdx && selectedPair.colIdx === d.colIdx) || 
                                             (selectedPair.rowIdx === d.colIdx && selectedPair.colIdx === d.rowIdx));
        if (!isSelected) {
          d3.select(this)
            .style("stroke", "rgba(255, 255, 255, 0.8)")
            .style("stroke-width", "1.5px");
        }

        // Set React state to show tooltip
        setHoveredCell({
          rowName: d.rowName,
          colName: d.colName,
          rowTicker: d.rowTicker,
          colTicker: d.colTicker,
          value: d.value,
          color: colorScale(d.value),
        });
      })
      .on("mouseout", function (event, d: any) {
        // Restore stroke
        const isSelected = selectedPair && ((selectedPair.rowIdx === d.rowIdx && selectedPair.colIdx === d.colIdx) || 
                                             (selectedPair.rowIdx === d.colIdx && selectedPair.colIdx === d.rowIdx));
        if (!isSelected) {
          d3.select(this)
            .style("stroke", "rgba(255, 255, 255, 0.08)")
            .style("stroke-width", "1px");
        }

        setHoveredCell(null);
      });

    // Write numerical value labels in cells for perfect scannability
    cells.append("text")
      .attr("x", (d: any) => (xScale(d.colName) || 0) + xScale.bandwidth() / 2)
      .attr("y", (d: any) => (yScale(d.rowName) || 0) + yScale.bandwidth() / 2 + 4)
      .attr("text-anchor", "middle")
      .style("font-size", "11px")
      .style("font-family", "monospace")
      .style("font-weight", "bold")
      .style("pointer-events", "none")
      .style("fill", (d: any) => {
        // Dynamic text color for optimal contrast
        return Math.abs(d.value) > 0.40 ? "#09090b" : "#ffffff";
      })
      .text((d: any) => {
        if (d.rowIdx === d.colIdx) return "1.00";
        return d.value > 0 ? `+${d.value.toFixed(2)}` : d.value.toFixed(2);
      });

    // X Axis Column Tickers (Bottom alignment, formatted elegantly)
    const xAxisG = g.append("g")
      .attr("transform", `translate(0, ${height})`)
      .call(d3.axisBottom(xScale).tickFormat((name: any) => {
        const found = heatmapData.find(d => d.colName === name);
        return found ? found.colTicker : name;
      }));

    xAxisG.selectAll("text")
      .style("fill", "rgba(255, 255, 255, 0.5)")
      .style("font-size", "10px")
      .style("font-weight", "bold")
      .style("font-family", "monospace")
      .attr("dy", "12px");

    xAxisG.select(".domain").remove();
    xAxisG.selectAll("line").remove();

    // Y Axis Row Labels
    const yAxisG = g.append("g")
      .call(d3.axisLeft(yScale));

    yAxisG.selectAll("text")
      .style("fill", "rgba(255, 255, 255, 0.75)")
      .style("font-size", "10px")
      .style("font-weight", "600")
      .style("font-family", "sans-serif")
      .attr("dx", "-4px");

    yAxisG.select(".domain").remove();
    yAxisG.selectAll("line").remove();

    // Top X labels (Subtle visual tickers for column-mapping clarity)
    const topLabelsG = g.append("g");
    topLabelsG.selectAll(".top-lbl")
      .data(colNames)
      .enter()
      .append("text")
      .attr("x", (name: any) => (xScale(name) || 0) + xScale.bandwidth() / 2)
      .attr("y", -10)
      .attr("text-anchor", "middle")
      .style("fill", "rgba(255, 255, 255, 0.3)")
      .style("font-size", "9px")
      .style("font-family", "monospace")
      .text((name: any) => {
        const found = heatmapData.find(d => d.colName === name);
        return found ? found.colTicker : name;
      });

  }, [heatmapData, selectedPair]);

  // Insights & aggregate calculations based on active portfolio
  const aggregateInsights = useMemo(() => {
    // Find highest correlation and lowest correlation pairing
    let maxCell = heatmapData.find(d => d.rowId !== d.colId) || heatmapData[0];
    let minCell = heatmapData.find(d => d.rowId !== d.colId) || heatmapData[0];
    
    let sumOffDiagonal = 0;
    let countOffDiagonal = 0;

    heatmapData.forEach((cell) => {
      // Exclude diagonal self-correlation
      if (cell.rowId === cell.colId) return;

      if (cell.value > maxCell.value) maxCell = cell;
      if (cell.value < minCell.value) minCell = cell;
      
      sumOffDiagonal += cell.value;
      countOffDiagonal++;
    });

    const averageCorrelation = countOffDiagonal > 0 ? sumOffDiagonal / countOffDiagonal : 0.15;

    return {
      max: maxCell,
      min: minCell,
      average: averageCorrelation
    };
  }, [heatmapData]);

  // Selected pairing's actual coefficient in real-time
  const selectedCoefficientValue = useMemo(() => {
    if (!selectedPair) return 0;
    return matrixState[selectedPair.rowIdx][selectedPair.colIdx];
  }, [selectedPair, matrixState]);

  return (
    <div className="bg-[#0f0f0f] border border-white/10 rounded-xl p-5 space-y-5" id="d3-portfolio-correlation-matrix">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 border-b border-white/5 pb-3">
        <div className="space-y-0.5">
          <h4 className="text-xs font-semibold text-white uppercase tracking-widest flex items-center gap-1.5">
            <Layers className="w-4 h-4 text-cyan-400" />
            Interactive Asset Correlation Heatmap
          </h4>
          <p className="text-[11px] text-white/40">
            D3.js dynamic rendering. Click on cells to dynamically tune risk alignment parameters and watch the frontier recalculate.
          </p>
        </div>
        <div className="flex items-center gap-1.5 bg-cyan-500/10 border border-cyan-500/20 rounded-full px-2.5 py-0.5 text-[9px] font-mono text-cyan-400 select-none">
          <Sparkles className="w-3 h-3 text-cyan-400 animate-pulse" />
          Interactive D3 Engine
        </div>
      </div>

      {/* Preset Profiles Fast Switches */}
      <div className="bg-black/30 border border-white/5 p-2 rounded-xl flex flex-wrap gap-1.5 items-center justify-between">
        <span className="text-[8.5px] uppercase font-mono font-bold text-white/35 px-2">Presets Profile:</span>
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            onClick={() => applyPresetProfile("baseline")}
            className="px-2.5 py-1 text-[9.5px] font-mono rounded bg-white/5 hover:bg-white/10 text-white/80 transition uppercase block"
          >
            Baseline Standard
          </button>
          <button
            type="button"
            onClick={() => applyPresetProfile("high_beta")}
            className="px-2.5 py-1 text-[9.5px] font-mono rounded bg-orange-500/10 border border-orange-550/20 text-orange-400 hover:bg-orange-500/20 transition uppercase block"
          >
            Extreme Risk-On
          </button>
          <button
            type="button"
            onClick={() => applyPresetProfile("flight_to_quality")}
            className="px-2.5 py-1 text-[9.5px] font-mono rounded bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 hover:bg-cyan-500/20 transition uppercase block"
          >
            Flight-to-Safety
          </button>
          <button
            type="button"
            onClick={() => applyPresetProfile("stagflation_spike")}
            className="px-2.5 py-1 text-[9.5px] font-mono rounded bg-rose-500/10 border border-rose-500/20 text-rose-400 hover:bg-rose-500/20 transition uppercase block"
          >
            Inflation Trap
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Heatmap Visualization Block */}
        <div className="lg:col-span-8 flex flex-col items-center justify-center relative bg-black/25 rounded-xl border border-white/5 p-4 space-y-2">
          {/* Legend indicator element */}
          <div className="w-full max-w-[280px] flex flex-col items-center gap-1 mt-1 mb-2 px-2">
            <div className="h-2 w-full rounded-full bg-gradient-to-r from-rose-500 via-rose-300 via-zinc-800 via-cyan-300 to-cyan-500 border border-white/5" />
            <div className="w-full flex justify-between text-[8px] font-mono text-white/30 tracking-tight">
              <span>-1.0 (Defensive Hedge)</span>
              <span>0.0 (Neutral)</span>
              <span>+1.0 (Co-Movement)</span>
            </div>
          </div>

          <div ref={containerRef} className="w-full overflow-x-auto flex justify-center">
            <svg ref={svgRef} className="max-w-full drop-shadow-lg" />
          </div>

          {/* Dynamic Interactive Tooltip / Hint */}
          <div className="min-h-[46px] w-full border-t border-white/5 mt-2 pt-3 flex items-center justify-center">
            {hoveredCell ? (
              <div className="text-center font-mono text-[10.5px] space-x-1 animate-fadeIn">
                <span className="text-white/45">Pairing:</span>
                <span className="text-white font-extrabold">{hoveredCell.rowTicker} / {hoveredCell.colTicker}</span>
                <span className="text-white/45">| Correlation:</span>
                <span className="font-extrabold px-1.5 py-0.5 rounded" style={{ backgroundColor: `${hoveredCell.color}25`, color: hoveredCell.color }}>
                  {hoveredCell.value > 0 ? `+${hoveredCell.value.toFixed(2)}` : hoveredCell.value.toFixed(2)}
                </span>
                <span className="text-white/20">({hoveredCell.value > 0.4 ? "High Risk overlap" : hoveredCell.value < 0 ? "Perfect Diversifier" : "Neutral Anchor"})</span>
              </div>
            ) : (
              <span className="text-[10px] text-white/30 font-mono italic animate-pulse flex items-center gap-1.5 text-center">
                <Compass className="w-3.5 h-3.5 text-white/20" /> Hover cells for details. Click any off-diagonal cell to adjust its value below.
              </span>
            )}
          </div>
        </div>

        {/* Dynamic Parameter Tuning & Risk Assessment Panel */}
        <div className="lg:col-span-4 flex flex-col justify-between space-y-4">
          {/* Interactive Cell Coefficient Modifier */}
          <div className="bg-[#050505] border border-white/10 p-4 rounded-xl space-y-3">
            <span className="text-[10px] font-bold text-cyan-400 uppercase tracking-widest font-mono flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Dynamic Parameter Tuner
            </span>

            {selectedPair ? (
              <div className="space-y-3 animate-fadeIn" id="interactive-tuner-widget">
                <div className="flex justify-between items-center bg-[#121212] border border-white/5 px-2.5 py-1.5 rounded text-xs font-mono">
                  <span className="text-white/50">Selected Target:</span>
                  <span className="text-cyan-400 font-bold uppercase">{selectedPair.rowTicker} / {selectedPair.colTicker}</span>
                </div>
                
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-mono text-white/60">
                    <span>Correlation Coefficient:</span>
                    <span className={`font-extrabold text-xs px-2 py-0.2 rounded ${
                      selectedCoefficientValue < 0 ? "bg-rose-500/10 text-rose-450" : "bg-cyan-550/10 text-cyan-400"
                    }`}>
                      {selectedCoefficientValue > 0 ? `+${selectedCoefficientValue.toFixed(2)}` : selectedCoefficientValue.toFixed(2)}
                    </span>
                  </div>

                  <input
                    type="range"
                    min="-1.0"
                    max="1.0"
                    step="0.05"
                    value={selectedCoefficientValue}
                    onChange={(e) => handleCorrelationUpdate(selectedPair.rowIdx, selectedPair.colIdx, parseFloat(e.target.value))}
                    className="w-full accent-cyan-400 h-1.5 bg-white/5 rounded-lg appearance-none cursor-pointer"
                    id="slider-interactive-correlation"
                  />
                  
                  <div className="flex justify-between text-[9px] font-mono text-white/30">
                    <span>-1.00 (Perfect Hedge)</span>
                    <span>0.00 (Independent)</span>
                    <span>+1.00 (Co-linear)</span>
                  </div>
                </div>

                <div className="text-[9.5px] text-white/45 bg-white/5 p-2 rounded leading-relaxed border border-white/[0.03]">
                  Adjusting this slider updates the entire Modern Portfolio Theory covariance grid. Watch how the maximum Sharpe Ratio shifts in real-time.
                </div>
              </div>
            ) : (
              <div className="text-center p-6 bg-[#121212]/30 rounded border border-dashed border-white/5 font-mono text-[10.5px] text-white/30 italic">
                Click any off-diagonal cell in the heatmap grid to load the slider.
              </div>
            )}
          </div>

          {/* Systemic Portfolio Diversification Diagnostic Gauge */}
          <div className="bg-[#050505] border border-white/10 p-4 rounded-xl space-y-2.5">
            <span className="text-[10px] font-bold text-white/40 uppercase tracking-wider block font-sans">
              Systemic Risk index Diagnostic
            </span>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[11px] font-mono text-white/60">
                <span>Mean Off-Diagonal Synergy:</span>
                <span className={`font-bold ${
                  aggregateInsights.average < 0.15 ? "text-emerald-400" :
                  aggregateInsights.average <= 0.35 ? "text-cyan-400" : "text-yellow-400"
                }`}>
                  {aggregateInsights.average > 0 ? `+${aggregateInsights.average.toFixed(2)}` : aggregateInsights.average.toFixed(2)}
                </span>
              </div>
              
              {/* Visual meter bar */}
              <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden border border-white/5 relative" id="mean-correlation-gauge">
                <div 
                  className="h-full bg-gradient-to-r from-rose-400 via-cyan-400 to-yellow-500 rounded-full transition-all duration-300"
                  style={{ width: `${Math.max(5, Math.min(100, (aggregateInsights.average + 1) * 50))}%` }}
                />
              </div>

              {/* Status Warning Statement */}
              <div className="pt-2 text-[10px] leading-relaxed">
                {aggregateInsights.average < 0.15 ? (
                  <div className="flex items-start gap-1 p-1 bg-emerald-500/5 text-emerald-400/90 rounded border border-emerald-555/20">
                    <CheckSquare className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-400" />
                    <span><strong>Excellent Diversification!</strong> Low average assets linkage. Multi-asset protection is robust.</span>
                  </div>
                ) : aggregateInsights.average <= 0.35 ? (
                  <div className="flex items-start gap-1 p-1 bg-cyan-500/5 text-cyan-400/90 rounded border border-cyan-500/20">
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-cyan-400" />
                    <span><strong>Healthy Synergy.</strong> Assets possess individual risk behaviors. Risk-adjusted boundaries are balanced.</span>
                  </div>
                ) : (
                  <div className="flex items-start gap-1 p-1 bg-yellow-500/5 text-yellow-400/90 rounded border border-yellow-555/20">
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-yellow-400" />
                    <span><strong>Risk-Overlap warning.</strong> Parallel co-movements are high. Extreme market selloffs will trigger unified drawdowns.</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
