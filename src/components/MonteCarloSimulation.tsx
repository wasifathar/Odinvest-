/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo, FormEvent } from "react";
import { simulateGBM } from "../utils/quant";
import { MonteCarloInput } from "../types";
import { Play, RotateCw, HelpCircle, AlertCircle, GitCompare, Sliders, Check, Split, Download, ChevronDown, FileSpreadsheet, FileJson, Save, Trash2, FolderOpen } from "lucide-react";
import TerminalHeatmap from "./TerminalHeatmap";

interface SavedMCConfig {
  id: string;
  name: string;
  params: MonteCarloInput;
  isCompareMode: boolean;
  compareParams: {
    drift: number;
    volatility: number;
  };
  createdAt: string;
}

const defaultConfigs: SavedMCConfig[] = [
  {
    id: "def-1",
    name: "Standard Baseline",
    params: {
      spotPrice: 100,
      drift: 0.08,
      volatility: 0.30,
      timeHorizon: 1.0,
      numPaths: 30,
      numSteps: 100,
      targetStrike: 110,
    },
    isCompareMode: false,
    compareParams: { drift: 0.18, volatility: 0.18 },
    createdAt: "System Preset",
  },
  {
    id: "def-2",
    name: "High Volatility Stress",
    params: {
      spotPrice: 100,
      drift: 0.02,
      volatility: 0.60,
      timeHorizon: 1.5,
      numPaths: 40,
      numSteps: 120,
      targetStrike: 125,
    },
    isCompareMode: true,
    compareParams: { drift: -0.10, volatility: 0.80 },
    createdAt: "System Preset",
  },
];

export default function MonteCarloSimulation() {
  const [params, setParams] = useState<MonteCarloInput>({
    spotPrice: 100,
    drift: 0.08,        // 8% expected return (annualized)
    volatility: 0.30,   // 30% annualized volatility
    timeHorizon: 1.0,   // 1 Year
    numPaths: 30,       // 30 paths for rich client visualization
    numSteps: 100,      // 100 timeline steps
    targetStrike: 110,  // Target barrier for ITM verification
  });

  const [seedIndex, setSeedIndex] = useState(1); // Used to force-refresh simulation randomly
  const [hoveredPathIndices, setHoveredPathIndices] = useState<number[] | null>(null);

  // Scenario comparison states
  const [isCompareMode, setIsCompareMode] = useState<boolean>(false);
  const [activeHeatmapSource, setActiveHeatmapSource] = useState<"A" | "B">("A");
  const [compareParams, setCompareParams] = useState({
    drift: 0.18,        // 18% default return for Alternative Scenario B
    volatility: 0.18,   // 18% default volatility for Alternative Scenario B
  });

  const [showExportDropdown, setShowExportDropdown] = useState<boolean>(false);

  // Saved Configurations State Management
  const [savedConfigs, setSavedConfigs] = useState<SavedMCConfig[]>(() => {
    try {
      const data = localStorage.getItem("monte_carlo_saved_configs");
      if (data) {
        return JSON.parse(data);
      } else {
        return defaultConfigs;
      }
    } catch (e) {
      return defaultConfigs;
    }
  });
  const [newConfigName, setNewConfigName] = useState("");
  const [showSavedList, setShowSavedList] = useState(false);

  const handleSaveConfig = (e: FormEvent) => {
    e.preventDefault();
    if (!newConfigName.trim()) return;
    
    const newConfig: SavedMCConfig = {
      id: typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" 
        ? crypto.randomUUID() 
        : Math.random().toString(36).substring(2, 9),
      name: newConfigName.trim(),
      params: { ...params },
      isCompareMode,
      compareParams: { ...compareParams },
      createdAt: new Date().toLocaleDateString(),
    };
    
    const updated = [newConfig, ...savedConfigs];
    setSavedConfigs(updated);
    localStorage.setItem("monte_carlo_saved_configs", JSON.stringify(updated));
    setNewConfigName("");
    setShowSavedList(true); // Automatically ensure list is visible so user sees the newly added config
  };

  const handleLoadConfig = (config: SavedMCConfig) => {
    setParams(config.params);
    setIsCompareMode(config.isCompareMode);
    setCompareParams(config.compareParams);
  };

  const handleDeleteConfig = (id: string) => {
    const updated = savedConfigs.filter((c) => c.id !== id);
    setSavedConfigs(updated);
    localStorage.setItem("monte_carlo_saved_configs", JSON.stringify(updated));
  };

  // Download simulation paths as CSV format for external analysis
  const handleExportCSV = () => {
    // Create Excel-friendly headers
    const headers = ["Step", "Time (Years)"];
    
    // Add Scenario A columns
    for (let p = 0; p < params.numPaths; p++) {
      headers.push(`Scenario A - Path ${p + 1} ($)`);
    }
    
    // Add Scenario B columns if compare mode is active
    if (isCompareMode && compareSimulation) {
      for (let p = 0; p < params.numPaths; p++) {
        headers.push(`Scenario B - Path ${p + 1} ($)`);
      }
    }
    
    const csvRows = [headers.join(",")];
    
    // Populate rows step by step
    for (let s = 0; s <= params.numSteps; s++) {
      const timeVal = s * (params.timeHorizon / params.numSteps);
      const rowValues = [s.toString(), timeVal.toFixed(4)];
      
      // Add Simulation A values
      for (let p = 0; p < params.numPaths; p++) {
        const price = simulation.paths[p]?.[s];
        rowValues.push(typeof price === "number" ? price.toFixed(4) : "");
      }
      
      // Add Simulation B values
      if (isCompareMode && compareSimulation) {
        for (let p = 0; p < params.numPaths; p++) {
          const price = compareSimulation.paths[p]?.[s];
          rowValues.push(typeof price === "number" ? price.toFixed(4) : "");
        }
      }
      
      csvRows.push(rowValues.join(","));
    }
    
    const csvContent = csvRows.join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `stochastic-simulation-paths-${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Download complete simulation state, parameters, and paths as JSON format
  const handleExportJSON = () => {
    const exportData = {
      generator: "ODINVEST Stochastic Simulation Engine",
      generatedAt: new Date().toISOString(),
      configuration: {
        numPaths: params.numPaths,
        numSteps: params.numSteps,
        timeHorizon: params.timeHorizon,
        spotPrice: params.spotPrice,
        targetStrike: params.targetStrike,
      },
      scenarios: {
        scenarioA: {
          name: "Scenario A (Baseline)",
          parameters: {
            drift: params.drift,
            volatility: params.volatility,
          },
          summary: {
            expectedTerminalValue: simulation.expectedTerminal,
            actualStdDev: simulation.actualStdDev,
            itmProbabilityCall: simulation.itmProbabilityCall,
            itmProbabilityPut: simulation.itmProbabilityPut,
          },
          timeSlots: simulation.timeSlots,
          paths: simulation.paths,
        },
        scenarioB: isCompareMode && compareSimulation ? {
          name: "Scenario B (Comparison Assumptions)",
          parameters: {
            drift: compareParams.drift,
            volatility: compareParams.volatility,
          },
          summary: {
            expectedTerminalValue: compareSimulation.expectedTerminal,
            actualStdDev: compareSimulation.actualStdDev,
            itmProbabilityCall: compareSimulation.itmProbabilityCall,
            itmProbabilityPut: compareSimulation.itmProbabilityPut,
          },
          timeSlots: compareSimulation.timeSlots,
          paths: compareSimulation.paths,
        } : null
      }
    };
    
    const jsonContent = JSON.stringify(exportData, null, 2);
    const blob = new Blob([jsonContent], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `stochastic-simulation-paths-${Date.now()}.json`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Generate main Simulation A results
  const simulation = useMemo(() => {
    return simulateGBM({
      ...params,
    });
  }, [params, seedIndex]);

  // Generate Alternative Scenario B Simulation results
  const compareSimulation = useMemo(() => {
    if (!isCompareMode) return null;
    return simulateGBM({
      ...params,
      drift: compareParams.drift,
      volatility: compareParams.volatility,
    });
  }, [params, compareParams, isCompareMode, seedIndex]);

  const handleSliderChange = (key: keyof MonteCarloInput, value: number) => {
    setParams((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const handleCompareSliderChange = (key: "drift" | "volatility", value: number) => {
    setCompareParams((prev) => ({
      ...prev,
      [key]: value,
    }));
  };

  const forceResimulate = () => {
    setSeedIndex((prev) => prev + 1);
  };

  // Plotting Calculations
  const svgWidth = 500;
  const svgHeight = 250;
  const paddingLeft = 45;
  const paddingRight = 15;
  const paddingTop = 15;
  const paddingBottom = 40;

  const chartPaths = useMemo(() => {
    if (simulation.paths.length === 0) return { pathStrings: [], comparePathStrings: [], getX: () => 0, getY: () => 0, maxVal: 0, minVal: 0 };

    const paths = simulation.paths;
    const numSteps = params.numSteps;

    // Find overall maximum & minimum values in entire simulation to scale graph appropriately
    let maxVal = 0;
    let minVal = 100000;
    
    paths.forEach((path) => {
      path.forEach((val) => {
        if (val > maxVal) maxVal = val;
        if (val < minVal) minVal = val;
      });
    });

    if (isCompareMode && compareSimulation) {
      compareSimulation.paths.forEach((path) => {
        path.forEach((val) => {
          if (val > maxVal) maxVal = val;
          if (val < minVal) minVal = val;
        });
      });
    }

    // Pad limits slightly for visual headroom
    maxVal = maxVal * 1.05;
    minVal = Math.max(1, minVal * 0.95);

    const getX = (stepIdx: number) => {
      return paddingLeft + (stepIdx / numSteps) * (svgWidth - paddingLeft - paddingRight);
    };

    const getY = (price: number) => {
      const range = maxVal - minVal || 1;
      return svgHeight - paddingBottom - ((price - minVal) / range) * (svgHeight - paddingTop - paddingBottom);
    };

    // Convert numeric steps into SVG path strings for Scenario A
    const pathStrings = paths.map((path) => {
      const coordinates = path.map((price, idx) => {
        return `${getX(idx).toFixed(1)},${getY(price).toFixed(1)}`;
      });
      return "M " + coordinates.join(" L ");
    });

    // Convert numeric steps into SVG path strings for Scenario B
    let comparePathStrings: string[] = [];
    if (isCompareMode && compareSimulation) {
      comparePathStrings = compareSimulation.paths.map((path) => {
         const coordinates = path.map((price, idx) => {
           return `${getX(idx).toFixed(1)},${getY(price).toFixed(1)}`;
         });
         return "M " + coordinates.join(" L ");
      });
    }

    return {
      pathStrings,
      comparePathStrings,
      getX,
      getY,
      maxVal,
      minVal,
    };
  }, [simulation, compareSimulation, isCompareMode, params.numSteps]);

  // Select active simulation for sub-components based on interactive active toggle state
  const activeSimulation = useMemo(() => {
    if (activeHeatmapSource === "B" && compareSimulation) {
      return compareSimulation;
    }
    return simulation;
  }, [simulation, compareSimulation, activeHeatmapSource]);

  // Terminal distribution buckets (Simple histogram of final values)
  const histogramBuckets = useMemo(() => {
    const values = activeSimulation.terminalValues;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const numBuckets = 10;
    const bucketSize = (max - min) / numBuckets || 1;

    const counts = new Array(numBuckets).fill(0);
    values.forEach((v) => {
      let bIdx = Math.floor((v - min) / bucketSize);
      if (bIdx >= numBuckets) bIdx = numBuckets - 1;
      counts[bIdx]++;
    });

    const maxCount = Math.max(...counts, 1);
    const midPoints = counts.map((c, i) => ({
      midPrice: min + (i + 0.5) * bucketSize,
      percentage: (c / values.length) * 100,
      relativeHeight: c / maxCount, // 0 to 1
    }));

    return midPoints;
  }, [activeSimulation]);

  const handlePrintReport = () => {
    window.print();
  };

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 print:hidden" id="mc-simulation-root">
        {/* Monte Carlo Simulator Header Block spanning all 12 columns */}
        <div className="lg:col-span-12 bg-[#0f0f0f] border border-white/10 rounded-xl p-5 flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4" id="mc-simulator-main-header">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-pulse"></span>
              <h2 className="text-xs font-bold text-white tracking-widest uppercase font-mono">Geometric Brownian Motion Path Simulator</h2>
            </div>
            <p className="text-xs text-white/45 leading-relaxed max-w-4xl">
              Simulate and analyze asset price paths using Geometric Brownian Motion (GBM). Apply Euler-Maruyama discretization, compare alternative risk models, and generate high-fidelity empirical reports.
            </p>
          </div>

          <button
            onClick={handlePrintReport}
            className="px-4 py-2 bg-cyan-400 hover:bg-cyan-300 text-black text-xs font-bold rounded-lg flex items-center justify-center gap-2 cursor-pointer transition active:scale-95 shadow-md font-mono uppercase self-center shrink-0"
            title="Generates a print-friendly summary report of the stochastic paths and simulation results"
            id="btn-print-mc-report"
          >
            <Download className="w-4 h-4 text-black" />
            Download Report
          </button>
        </div>

        {/* Simulation Controllers (Left Column) */}
        <div className="lg:col-span-5 bg-[#0f0f0f] border border-white/10 rounded-xl p-5 flex flex-col justify-between">
        <div>
          <div className="flex justify-between items-start mb-5">
            <div className="space-y-1">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></span>
                GBM Parameterization
              </h3>
              <p className="text-xs text-white/40">Model asset pathways under Stochastic Geometric Brownian Motion (GBM).</p>
            </div>
            <button
              onClick={forceResimulate}
              className="text-xs font-semibold px-2.5 py-1.5 bg-white/5 text-cyan-405 border border-white/10 hover:bg-white/10 transition rounded-lg flex items-center gap-1.5 active:scale-95 cursor-pointer"
              title="Run simulation again using a new Random Normal Seed"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Re-Run
            </button>
          </div>

          <div className="space-y-4">
            {/* Spot Price */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-white/70">
                <span className="flex items-center gap-1.5">
                  Spot Price (S₀)
                  <span className="group relative">
                    <HelpCircle className="w-3.5 h-3.5 text-white/30 cursor-help" />
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block w-48 p-2 text-[10px] bg-[#0a0a0a] text-white/90 rounded border border-white/10 shadow-md z-25">
                      Starting value of the security path.
                    </span>
                  </span>
                </span>
                <span className="font-mono text-cyan-400">${params.spotPrice.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="20"
                max="200"
                step="5"
                value={params.spotPrice}
                onChange={(e) => handleSliderChange("spotPrice", parseFloat(e.target.value))}
                className="w-full accent-cyan-400 h-1 bg-[#050505] rounded-lg appearance-none cursor-pointer"
              />
            </div>

            {/* Expected Annualized Drift */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-white/70">
                <span className="flex items-center gap-1.5">
                  Expected Return (μ)
                  <span className="group relative">
                    <HelpCircle className="w-3.5 h-3.5 text-white/30 cursor-help" />
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block w-48 p-2 text-[10px] bg-[#0a0a0a] text-white/90 rounded border border-white/10 shadow-md z-25">
                      Drift coefficient: represents the expected long-term annualized growth rate of the stock.
                    </span>
                  </span>
                </span>
                <span className="font-mono text-cyan-400">{(params.drift * 100).toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min="-0.20"
                max="0.40"
                step="0.01"
                value={params.drift}
                onChange={(e) => handleSliderChange("drift", parseFloat(e.target.value))}
                className="w-full accent-cyan-400 h-1 bg-[#050505] rounded-lg appearance-none cursor-pointer"
              />
            </div>

            {/* Stock Volatility */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-white/70">
                <span className="flex items-center gap-1.5">
                  Path Volatility (σ)
                  <span className="group relative">
                    <HelpCircle className="w-3.5 h-3.5 text-white/30 cursor-help" />
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block w-48 p-2 text-[10px] bg-[#0a0a0a] text-white/90 rounded border border-white/10 shadow-md z-25">
                      Stochastic diffusion coefficient: represents the volatility parameter in the standard log-normal random step equations.
                    </span>
                  </span>
                </span>
                <span className="font-mono text-cyan-400">{(params.volatility * 100).toFixed(1)}%</span>
              </div>
              <input
                type="range"
                min="0.05"
                max="0.90"
                step="0.01"
                value={params.volatility}
                onChange={(e) => handleSliderChange("volatility", parseFloat(e.target.value))}
                className="w-full accent-cyan-400 h-1 bg-[#050505] rounded-lg appearance-none cursor-pointer"
              />
            </div>

            {/* Time Horizon T */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-white/70">
                <span className="flex items-center gap-1.5">
                  Time Horizon (T)
                </span>
                <span className="font-mono text-cyan-400">{params.timeHorizon.toFixed(2)} Years</span>
              </div>
              <input
                type="range"
                min="0.1"
                max="3.0"
                step="0.1"
                value={params.timeHorizon}
                onChange={(e) => handleSliderChange("timeHorizon", parseFloat(e.target.value))}
                className="w-full accent-cyan-400 h-1 bg-[#050505] rounded-lg appearance-none cursor-pointer"
              />
            </div>

            {/* Target Strike */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-white/70">
                <span className="flex items-center gap-1.5">
                  Target Pricing Strike (K)
                  <span className="group relative">
                    <HelpCircle className="w-3.5 h-3.5 text-white/30 cursor-help" />
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1 hidden group-hover:block w-48 p-2 text-[10px] bg-[#0a0a0a] text-white/90 rounded border border-white/10 shadow-md z-25">
                      Barrier target index used to evaluate the terminal in-the-money probabilities.
                    </span>
                  </span>
                </span>
                <span className="font-mono text-cyan-400">${params.targetStrike}</span>
              </div>
              <input
                type="range"
                min="30"
                max="250"
                step="1"
                value={params.targetStrike ?? params.spotPrice}
                onChange={(e) => handleSliderChange("targetStrike", parseFloat(e.target.value))}
                className="w-full accent-cyan-400 h-1 bg-[#050505] rounded-lg appearance-none cursor-pointer"
              />
            </div>

            {/* Paths Count Slider */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold text-white/70">
                <span>Simulation Paths</span>
                <span className="font-mono text-cyan-400">{params.numPaths} Paths</span>
              </div>
              <input
                type="range"
                min="10"
                max="80"
                step="5"
                value={params.numPaths}
                onChange={(e) => handleSliderChange("numPaths", parseInt(e.target.value))}
                className="w-full h-1 bg-[#050505] accent-cyan-400 rounded-lg appearance-none cursor-pointer"
              />
            </div>

            {/* Scenario Compare Toggle Card */}
            <div className="pt-4 border-t border-white/5 space-y-4">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs font-semibold text-white/80 cursor-pointer select-none">
                  <span className="p-1 px-1.5 rounded bg-purple-500/10 text-purple-400 border border-purple-500/25 flex items-center justify-center">
                    <GitCompare className="w-3.5 h-3.5" />
                  </span>
                  Compare Scenario B Assumptions
                </label>
                <button
                  type="button"
                  onClick={() => {
                    const newMode = !isCompareMode;
                    setIsCompareMode(newMode);
                    if (!newMode) {
                      setActiveHeatmapSource("A");
                    }
                  }}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                    isCompareMode ? "bg-purple-500" : "bg-white/10"
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      isCompareMode ? "translate-x-4" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>

              {isCompareMode && (
                <div className="p-3.5 bg-[#120b1e]/60 border border-purple-500/20 rounded-lg space-y-3.5 animate-fadeIn">
                  <div className="text-[10px] uppercase tracking-wider font-extrabold text-purple-400 flex items-center gap-1.5 font-mono">
                    <Split className="w-3 h-3 text-purple-400" />
                    Scenario B Configuration
                  </div>

                  {/* Scenario B Drift Slider */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] font-medium text-white/60">
                      <span>Expected Return (μ_B)</span>
                      <span className="font-mono text-purple-400">{(compareParams.drift * 100).toFixed(1)}%</span>
                    </div>
                    <input
                      type="range"
                      min="-0.20"
                      max="0.40"
                      step="0.01"
                      value={compareParams.drift}
                      onChange={(e) => handleCompareSliderChange("drift", parseFloat(e.target.value))}
                      className="w-full accent-purple-500 h-1 bg-[#151221] rounded-lg appearance-none cursor-pointer"
                    />
                  </div>

                  {/* Scenario B Volatility Slider */}
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-[11px] font-medium text-white/60">
                      <span>Volatility (σ_B)</span>
                      <span className="font-mono text-purple-400">{(compareParams.volatility * 100).toFixed(1)}%</span>
                    </div>
                    <input
                      type="range"
                      min="0.05"
                      max="0.90"
                      step="0.01"
                      value={compareParams.volatility}
                      onChange={(e) => handleCompareSliderChange("volatility", parseFloat(e.target.value))}
                      className="w-full accent-purple-500 h-1 bg-[#151221] rounded-lg appearance-none cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Saved Configurations Management Block */}
            <div className="mt-5 border-t border-white/5 pt-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] uppercase font-mono font-extrabold text-[#22d3ee] tracking-wider flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5 text-cyan-400" />
                  Saved Configurations
                </span>
                <button
                  type="button"
                  onClick={() => setShowSavedList(!showSavedList)}
                  className="text-[10px] font-mono text-cyan-400 hover:text-white bg-cyan-500/10 border border-cyan-500/20 px-2 py-0.5 rounded transition cursor-pointer flex items-center gap-1"
                >
                  {showSavedList ? "Hide List" : `View List (${savedConfigs.length})`}
                  <ChevronDown className={`w-3 h-3 transition-transform duration-200 ${showSavedList ? "rotate-180" : ""}`} />
                </button>
              </div>

              {/* Quick save current parameters */}
              <form onSubmit={handleSaveConfig} className="flex gap-2">
                <input
                  type="text"
                  placeholder="Name current config..."
                  value={newConfigName}
                  onChange={(e) => setNewConfigName(e.target.value)}
                  maxLength={25}
                  className="flex-1 bg-black/60 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-white/30 focus:outline-none focus:border-cyan-400/50"
                />
                <button
                  type="submit"
                  disabled={!newConfigName.trim()}
                  className="px-2.5 py-1.5 bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-40 disabled:hover:bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 rounded-lg font-mono text-xs font-semibold flex items-center gap-1 transition cursor-pointer active:scale-95 animate-none"
                >
                  <Save className="w-3.5 h-3.5" />
                  Save
                </button>
              </form>

              {/* Config list display */}
              {showSavedList && (
                <div className="space-y-1.5 max-h-[180px] overflow-y-auto pr-1 scrollbar-thin scrollbar-thumb-white/10">
                  {savedConfigs.length === 0 ? (
                    <div className="p-4 py-6 text-center text-xs text-white/30 font-sans border border-dashed border-white/5 rounded-lg">
                      No configurations saved yet.
                    </div>
                  ) : (
                    savedConfigs.map((config) => {
                      // Check if current parameters match this config to show an active indicator
                      const isMatches = 
                        params.spotPrice === config.params.spotPrice &&
                        params.drift === config.params.drift &&
                        params.volatility === config.params.volatility &&
                        params.timeHorizon === config.params.timeHorizon &&
                        params.numPaths === config.params.numPaths &&
                        params.numSteps === config.params.numSteps &&
                        (config.params.targetStrike === undefined || params.targetStrike === config.params.targetStrike) &&
                        isCompareMode === config.isCompareMode &&
                        (!config.isCompareMode || (
                          compareParams.drift === config.compareParams.drift &&
                          compareParams.volatility === config.compareParams.volatility
                        ));

                      return (
                        <div
                          key={config.id}
                          className={`flex items-center justify-between p-2 rounded-lg border text-xs font-sans transition ${
                            isMatches 
                              ? "bg-cyan-400/10 border-cyan-400/30 text-white" 
                              : "bg-white/[0.02] border-white/5 text-white/75 hover:bg-white/[0.04]"
                          }`}
                        >
                          <div className="flex-1 min-w-0 pr-1.5">
                            <div className="font-semibold truncate flex items-center gap-1.5 text-left">
                              {isMatches && <span className="w-1.5 h-1.5 rounded-full bg-cyan-400" />}
                              {config.name}
                            </div>
                            <div className="text-[9px] text-white/35 font-mono truncate text-left">
                              μ={(config.params.drift * 100).toFixed(0)}% | σ={(config.params.volatility * 100).toFixed(0)}% | T={config.params.timeHorizon}y {config.isCompareMode ? "(with B)" : ""}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleLoadConfig(config)}
                              className={`px-2 py-0.5 rounded text-[10px] font-mono transition cursor-pointer select-none ${
                                isMatches 
                                  ? "bg-cyan-400 text-black font-extrabold" 
                                  : "bg-white/5 hover:bg-white/10 text-cyan-400 hover:text-white border border-white/10"
                              }`}
                            >
                              {isMatches ? "Active" : "Load"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteConfig(config.id)}
                              className="p-1 rounded text-white/30 hover:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                              title="Delete configuration"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Quant equation reference */}
        <div className="mt-6 p-4 bg-[#050505] rounded-lg border border-white/10 space-y-2">
          <div className="text-[10px] font-bold text-white/40 font-mono flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 text-cyan-400" />
            STOCHASTIC MOTION MATHEMATICS:
          </div>
          <div className="font-mono text-[10px] text-cyan-400 leading-relaxed text-center py-1.5 bg-black/40 border border-white/5 rounded">
            S(t+Δt) = S(t)·e^[(μ - σ²/2)Δt + σ·√Δt·Z]
          </div>
          <p className="text-[9px] text-white/30 leading-relaxed font-sans">
            Where <span className="text-white/50 font-semibold">Z ~ N(0, 1)</span> represents drawing independent Gaussian variables at every discrete interval step. 
          </p>
        </div>
      </div>

      {/* Interactive Pathways Visualizer (Right Columns) */}
      <div className="lg:col-span-7 space-y-6">
        {/* Statistics highlights top line */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-[#0f0f0f] border border-white/10 p-3.5 rounded-xl text-center space-y-1">
            <span className="text-[10px] font-bold text-white/30 uppercase tracking-widest block">Expected Terminal Value</span>
            {!isCompareMode ? (
              <div className="text-lg font-bold font-mono text-cyan-400">
                ${simulation.expectedTerminal.toFixed(2)}
              </div>
            ) : (
              <div className="space-y-0.5 font-mono text-xs text-left px-1">
                <div className="flex justify-between">
                  <span className="text-cyan-400 font-bold">A:</span>
                  <span className="text-white">${simulation.expectedTerminal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-t border-white/5 pt-0.5">
                  <span className="text-purple-400 font-bold">B:</span>
                  <span className="text-white">${compareSimulation?.expectedTerminal.toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>

          <div className="bg-[#0f0f0f] border border-white/10 p-3.5 rounded-xl text-center space-y-1">
            <span className="text-[10px] font-bold text-white/30 uppercase tracking-widest block">Empirical Terminal StdDev</span>
            {!isCompareMode ? (
              <div className="text-lg font-bold font-mono text-white">
                ${simulation.actualStdDev.toFixed(2)}
              </div>
            ) : (
              <div className="space-y-0.5 font-mono text-xs text-left px-1">
                <div className="flex justify-between">
                  <span className="text-cyan-400 font-bold">A:</span>
                  <span className="text-white">${simulation.actualStdDev.toFixed(2)}</span>
                </div>
                <div className="flex justify-between border-t border-white/5 pt-0.5">
                  <span className="text-purple-400 font-bold">B:</span>
                  <span className="text-white">${compareSimulation?.actualStdDev.toFixed(2)}</span>
                </div>
              </div>
            )}
          </div>

          <div className="bg-[#0f0f0f] border border-white/10 p-3.5 rounded-xl text-center space-y-1">
            <span className="text-[10px] font-bold text-white/30 uppercase tracking-widest block">Prob. ending Call ITM</span>
            {!isCompareMode ? (
              <>
                <div className="text-lg font-bold font-mono text-emerald-400">
                  {(simulation.itmProbabilityCall * 100).toFixed(1)}%
                </div>
                <span className="block text-[8px] text-white/30 font-medium">S_T &gt; ${params.targetStrike}</span>
              </>
            ) : (
              <div className="space-y-0.5 font-mono text-xs text-left px-1">
                <div className="flex justify-between">
                  <span className="text-cyan-400 font-bold">A:</span>
                  <span className="text-emerald-400 font-bold">{(simulation.itmProbabilityCall * 100).toFixed(0)}%</span>
                </div>
                <div className="flex justify-between border-t border-white/5 pt-0.5">
                  <span className="text-purple-400 font-bold">B:</span>
                  <span className="text-purple-400 font-bold">{compareSimulation ? (compareSimulation.itmProbabilityCall * 100).toFixed(0) : 0}%</span>
                </div>
              </div>
            )}
          </div>

          <div className="bg-[#0f0f0f] border border-white/10 p-3.5 rounded-xl text-center space-y-1">
            <span className="text-[10px] font-bold text-white/30 uppercase tracking-widest block">Prob. ending Put ITM</span>
            {!isCompareMode ? (
              <>
                <div className="text-lg font-bold font-mono text-rose-400">
                  {(simulation.itmProbabilityPut * 100).toFixed(1)}%
                </div>
                <span className="block text-[8px] text-white/30 font-medium">S_T &lt; ${params.targetStrike}</span>
              </>
            ) : (
              <div className="space-y-0.5 font-mono text-xs text-left px-1">
                <div className="flex justify-between">
                  <span className="text-cyan-400 font-bold">A:</span>
                  <span className="text-rose-400 font-bold">{(simulation.itmProbabilityPut * 100).toFixed(0)}%</span>
                </div>
                <div className="flex justify-between border-t border-white/5 pt-0.5">
                  <span className="text-purple-400 font-bold">B:</span>
                  <span className="text-purple-400 font-bold">{compareSimulation ? (compareSimulation.itmProbabilityPut * 100).toFixed(0) : 0}%</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Primary Pathway Chart */}
        <div className="bg-[#0f0f0f] border border-white/10 p-5 rounded-xl space-y-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3.5 border-b border-white/5 pb-3">
            <div className="space-y-1">
              <h4 className="text-xs font-semibold text-white/70 uppercase tracking-widest">Discrete Trajectories ({params.numPaths} Realizations)</h4>
              <p className="text-[11px] text-white/40">A continuous distribution of possible pricing timelines over time.</p>
            </div>

            {/* Export options dropdown */}
            <div className="relative self-end sm:self-auto">
              <button
                type="button"
                onClick={() => setShowExportDropdown(!showExportDropdown)}
                className="px-3 py-1.5 bg-white/5 hover:bg-white/10 text-xs font-semibold font-mono text-cyan-400 border border-white/10 rounded-lg flex items-center gap-1.5 transition active:scale-95 cursor-pointer shadow-sm"
                id="export-sim-data-btn"
                title="Download generated pathways to CSV or JSON format"
              >
                <Download className="w-3.5 h-3.5 text-cyan-400" />
                <span>Download Data</span>
                <ChevronDown className="w-3.5 h-3.5 text-white/40" />
              </button>
              {showExportDropdown && (
                <>
                  <div 
                    className="fixed inset-0 z-40 cursor-default" 
                    onClick={() => setShowExportDropdown(false)} 
                  />
                  <div className="absolute right-0 mt-2 w-44 bg-[#0a0a0c] border border-white/15 rounded-lg shadow-xl py-1 z-50 font-mono text-[11px] divide-y divide-white/5">
                    <button
                      type="button"
                      onClick={() => {
                        handleExportCSV();
                        setShowExportDropdown(false);
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-white/5 text-white/80 hover:text-white flex items-center gap-2 transition cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Export as CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleExportJSON();
                        setShowExportDropdown(false);
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-white/5 text-white/80 hover:text-white flex items-center gap-2 transition cursor-pointer"
                    >
                      <FileJson className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Export as JSON</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="relative w-full aspect-[500/250] bg-[#050505] border border-white/5 rounded-lg p-2 overflow-hidden">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              width="100%"
              height="100%"
              className="overflow-visible"
            >
              {/* Y Axis line and Grid reference lines */}
              <line x1={paddingLeft} y1={paddingTop} x2={paddingLeft} y2={svgHeight - paddingBottom} stroke="#222" strokeWidth="1"/>
              <line x1={paddingLeft} y1={svgHeight - paddingBottom} x2={svgWidth - paddingRight} y2={svgHeight - paddingBottom} stroke="#222" strokeWidth="1"/>

              {/* Draw target strike horizontal barrier line */}
              {params.targetStrike && chartPaths.getY(params.targetStrike) >= paddingTop && chartPaths.getY(params.targetStrike) <= svgHeight - paddingBottom && (
                <line
                  x1={paddingLeft}
                  y1={chartPaths.getY(params.targetStrike)}
                  x2={svgWidth - paddingRight}
                  y2={chartPaths.getY(params.targetStrike)}
                  stroke="#fbbf24"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                />
              )}

              {/* Draw trajectory lines */}
              {chartPaths.pathStrings.map((pathStr, idx) => {
                const finalPrice = simulation.paths[idx][params.numSteps];
                
                let isHighlighted = false;
                let isDimmed = false;
                if (hoveredPathIndices !== null) {
                  if (activeHeatmapSource === "A") {
                    if (hoveredPathIndices.includes(idx)) {
                      isHighlighted = true;
                    } else {
                      isDimmed = true;
                    }
                  } else {
                    isDimmed = true;
                  }
                }

                // Default pathway color scheme
                let strokeColor = "rgba(6, 182, 212, 0.4)"; // Soft Cyan for normal paths
                if (isCompareMode) {
                  strokeColor = "rgba(6, 182, 212, 0.28)"; // Adjust transparency for comparative visualization
                } else if (params.targetStrike && finalPrice > params.targetStrike) {
                  strokeColor = "rgba(16, 185, 129, 0.45)"; // Soft Green for Outperforming Calls
                } else if (params.targetStrike && finalPrice < params.targetStrike) {
                  strokeColor = "rgba(244, 63, 94, 0.35)"; // Soft Rose for Underperforming Put regions
                }

                // Style based on interactive heatmap hover overlay state
                let strokeWidth = "1.2";
                if (isHighlighted) {
                  strokeColor = "rgba(245, 158, 11, 0.95)"; // Vibrant amber thermal peak highlight
                  strokeWidth = "2.6";
                } else if (isDimmed) {
                  strokeColor = isCompareMode ? "rgba(6, 182, 212, 0.04)" : "rgba(255, 255, 255, 0.035)"; // Trace light-stencil outline
                  strokeWidth = "0.7";
                }

                return (
                  <path
                    key={`p-${idx}`}
                    d={pathStr}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="transition-all duration-150"
                  />
                );
              })}

              {/* Draw Scenario B trajectory lines if compare mode is enabled */}
              {isCompareMode && chartPaths.comparePathStrings.map((pathStr, idx) => {
                let isHighlighted = false;
                let isDimmed = false;
                if (hoveredPathIndices !== null) {
                  if (activeHeatmapSource === "B") {
                    if (hoveredPathIndices.includes(idx)) {
                      isHighlighted = true;
                    } else {
                      isDimmed = true;
                    }
                  } else {
                    isDimmed = true;
                  }
                }

                let strokeColor = "rgba(168, 85, 247, 0.38)"; // Soft purple for Scenario B
                let strokeWidth = "1.2";

                if (isHighlighted) {
                  strokeColor = "rgba(245, 158, 11, 0.95)"; // Vibrant amber peak highlight
                  strokeWidth = "2.6";
                } else if (isDimmed) {
                  strokeColor = "rgba(168, 85, 247, 0.04)";
                  strokeWidth = "0.7";
                }

                return (
                  <path
                    key={`p-compare-${idx}`}
                    d={pathStr}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={strokeWidth}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="transition-all duration-150"
                  />
                );
              })}

              {/* X Axis Time Labels */}
              {[0, params.timeHorizon / 2, params.timeHorizon].map((tVal, idx) => {
                const stepCount = idx === 0 ? 0 : idx === 1 ? Math.floor(params.numSteps / 2) : params.numSteps;
                const xVal = chartPaths.getX(stepCount);
                return (
                  <text
                    key={`xt-${idx}`}
                    x={xVal}
                    y={svgHeight - paddingBottom + 18}
                    className="text-[9px] font-mono fill-white/30 font-semibold"
                    textAnchor="middle"
                  >
                    T={tVal.toFixed(2)} yr
                  </text>
                );
              })}

              {/* Y Axis Price Labels */}
              {[chartPaths.minVal, (chartPaths.minVal + chartPaths.maxVal) / 2, chartPaths.maxVal].map((pVal, idx) => {
                const yVal = chartPaths.getY(pVal);
                return (
                  <text
                    key={`yp-${idx}`}
                    x={paddingLeft - 8}
                    y={yVal + 3}
                    className="text-[9px] font-mono fill-white/30 font-semibold"
                    textAnchor="end"
                  >
                    ${pVal.toFixed(0)}
                  </text>
                );
              })}

              {/* Barrier target tag */}
              {params.targetStrike && (
                <text
                  x={svgWidth - paddingRight - 10}
                  y={chartPaths.getY(params.targetStrike) - 5}
                  className="text-[9px] font-semibold fill-amber-400 font-mono"
                  textAnchor="end"
                >
                  Target K = ${params.targetStrike}
                </text>
              )}
            </svg>
          </div>

          <div className="flex flex-col sm:flex-row justify-between gap-4 mt-2">
            {/* Simulation Stats explanations */}
            <div className="text-[10px] text-white/40 space-y-1 font-sans">
              <span className="font-semibold text-white/65">Trajectory Color Legend:</span>
              {!isCompareMode ? (
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-1.5 bg-emerald-550 bg-emerald-500 rounded"></span> Ending Call ITM
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-1.5 bg-rose-500 rounded"></span> Ending Put ITM
                  </span>
                  <span className="flex items-center gap-1.5 text-[9px] text-white/20 font-mono">
                    Total runs simulated: {params.numPaths} Paths
                  </span>
                </div>
              ) : (
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-1.5 bg-cyan-400 rounded"></span> Scenario A (Baseline)
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-1.5 bg-purple-500 rounded"></span> Scenario B (Compare)
                  </span>
                  <span className="flex items-center gap-1.5 text-[9px] text-white/20 font-mono">
                    Overlayed total: {params.numPaths * 2} Paths
                  </span>
                </div>
              )}
            </div>

            {/* Distribution Summary Visual block */}
            <div className="bg-[#050505] p-2.5 rounded-lg border border-white/10 sm:w-1/2 space-y-2">
              <span className="text-[9px] font-extrabold uppercase text-white/40 tracking-wider block flex justify-between items-center">
                <span>Terminal Density Histogram</span>
                {isCompareMode && (
                  <span className={`text-[8px] font-mono font-bold px-1 py-0.5 rounded ${activeHeatmapSource === "B" ? "text-purple-400 bg-purple-500/10" : "text-cyan-400 bg-cyan-500/10"}`}>
                    Inspect: {activeHeatmapSource === "B" ? "Scenario B" : "Scenario A"}
                  </span>
                )}
              </span>
              <div className="flex items-end justify-between h-10 px-1 pt-1.5">
                {histogramBuckets.map((bucket, bIdx) => (
                  <div
                    key={`hist-${bIdx}`}
                    className={`w-[8%] rounded-t transition-all relative group cursor-help ${
                      activeHeatmapSource === "B"
                        ? "bg-purple-500/40 hover:bg-purple-400"
                        : "bg-cyan-500/40 hover:bg-cyan-400"
                    }`}
                    style={{ height: `${Math.max(10, bucket.relativeHeight * 100)}%` }}
                  >
                    {/* Hover values tooltip */}
                    <span className="absolute bottom-full left-1/2 -translate-x-1/2 mb-1.5 hidden group-hover:block px-1.5 py-0.5 text-[8px] font-mono bg-[#0a0a0a] border border-white/10 text-white rounded whitespace-nowrap z-20 shadow-md">
                      Price: ~${Math.round(bucket.midPrice)} ({bucket.percentage.toFixed(0)}%)
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex justify-between text-[8px] font-mono text-white/20 border-t border-white/5 pt-1">
                <span>Low: ${Math.round(Math.min(...activeSimulation.terminalValues))}</span>
                <span>density profile</span>
                <span>High: ${Math.round(Math.max(...activeSimulation.terminalValues))}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Dynamic Terminal Price Distribution & Density Heatmap */}
        <TerminalHeatmap
          terminalValues={simulation.terminalValues}
          spotPrice={params.spotPrice}
          targetStrike={params.targetStrike}
          onHoverBucket={setHoveredPathIndices}
          compareTerminalValues={isCompareMode && compareSimulation ? compareSimulation.terminalValues : undefined}
          activeSource={activeHeatmapSource}
          onChangeActiveSource={setActiveHeatmapSource}
        />
      </div>
    </div>

    {/* ------------------ PRINT-ONLY COMPREHENSIVE REPORT ------------------ */}
    <div className="hidden print:block bg-white text-slate-900 p-8 font-sans w-full max-w-4xl mx-auto leading-relaxed" id="mc-simulation-print-report">
      
      {/* Header Title Section */}
      <div className="border-b-4 border-slate-950 pb-4 mb-6">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight uppercase text-slate-950">Odinvest Simulation Report</h1>
            <p className="text-sm font-semibold tracking-wider text-slate-500 mt-1">GEOMETRIC BROWNIAN MOTION (GBM) STOCHASTIC ANALYSIS</p>
          </div>
          <div className="text-right text-[10px] font-mono text-slate-500 font-bold self-end animate-none">
            <div>REPORT ID: GBM-{Math.random().toString(36).substring(2, 8).toUpperCase()}</div>
            <div>DATE: {new Date().toLocaleDateString()}</div>
          </div>
        </div>
      </div>

      {/* Prepared Metadata Box */}
      <div className="grid grid-cols-2 gap-4 bg-slate-50 border border-slate-200 p-4 rounded-lg mb-6 text-xs text-slate-800">
        <div>
          <span className="text-[9px] uppercase tracking-wider font-extrabold text-slate-400 block">Prepared For:</span>
          <span className="text-sm font-semibold font-mono">wasifathar@gmail.com</span>
        </div>
        <div>
          <span className="text-[9px] uppercase tracking-wider font-extrabold text-slate-400 block">Workspace ID:</span>
          <span className="text-sm font-semibold font-mono">fb896be8-70a4-40ec-834e-2812033241a5</span>
        </div>
        <div className="col-span-2 border-t border-slate-200 mt-2 pt-2">
          <span className="text-[9px] uppercase tracking-wider font-extrabold text-slate-400 block">Simulation Methodology:</span>
          <span className="text-[11px] text-slate-600">This audit report provides a rigorous analytical summary of stochastic asset path simulation trials generated under Euler-Maruyama discretization of Geometric Brownian Motion (GBM): dS_t = u*S_t*dt + s*S_t*dW_t. Expected terminal prices and empirical tail-end statistical probabilities are compiled from the generated scenarios.</span>
        </div>
      </div>

      {/* Section 1: Simulation Setup and Parameter Comparison Table */}
      <div className="mb-8 print-avoid-break">
        <h2 className="text-base font-extrabold uppercase text-slate-950 border-b border-slate-300 pb-1 mb-3">1. Stochastic Input Parameterization</h2>
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-400 bg-slate-100 font-bold text-slate-700">
              <th className="py-2 px-3">GBM Coefficient Parameters</th>
              <th className="py-2 px-3 text-right">Scenario A (Baseline)</th>
              <th className="py-2 px-3 text-right">Scenario B (Comparative assumptions)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-slate-900">
            <tr>
              <td className="py-2 px-3 font-semibold text-slate-800">Starting Asset Value (Spot Price S₀)</td>
              <td className="py-2 px-3 text-right font-mono font-bold">${params.spotPrice.toFixed(2)}</td>
              <td className="py-2 px-3 text-right font-mono text-slate-500">
                {isCompareMode ? `$${params.spotPrice.toFixed(2)}` : "N/A (Inactive)"}
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-semibold text-slate-800">Expected Annual Drift coefficient (Long-Term Return μ)</td>
              <td className="py-2 px-3 text-right font-mono font-bold">{(params.drift * 100).toFixed(1)}%</td>
              <td className="py-2 px-3 text-right font-mono text-indigo-700 font-bold">
                {isCompareMode ? `${(compareParams.drift * 100).toFixed(1)}%` : "N/A"}
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-semibold text-slate-800">Annual Volatility parameter (Diffusion σ)</td>
              <td className="py-2 px-3 text-right font-mono font-bold">{(params.volatility * 100).toFixed(1)}%</td>
              <td className="py-2 px-3 text-right font-mono text-indigo-700 font-bold">
                {isCompareMode ? `${(compareParams.volatility * 100).toFixed(1)}%` : "N/A"}
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-semibold text-slate-855">Target Option Strike Barrier (K)</td>
              <td className="py-2 px-3 text-right font-mono font-semibold">${params.targetStrike !== undefined ? params.targetStrike.toFixed(2) : "N/A"}</td>
              <td className="py-2 px-3 text-right font-mono text-slate-550">
                {isCompareMode ? `$${params.targetStrike !== undefined ? params.targetStrike.toFixed(2) : "N/A"}` : "N/A"}
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-semibold text-slate-800">Time Horizon duration (T years)</td>
              <td className="py-2 px-3 text-right font-mono">{params.timeHorizon.toFixed(2)} Years</td>
              <td className="py-2 px-3 text-right font-mono text-slate-500">
                {isCompareMode ? `${params.timeHorizon.toFixed(2)} Years` : "N/A"}
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-semibold text-slate-800">Execution pathways & Step count discretization</td>
              <td className="py-2 px-3 text-right font-mono">{params.numPaths} paths / {params.numSteps} steps</td>
              <td className="py-2 px-3 text-right font-mono text-slate-500">
                {isCompareMode ? `${params.numPaths} paths / ${params.numSteps} steps` : "N/A"}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Section 2: Stochastic Forecast Metrics */}
      <div className="mb-8 print-avoid-break text-xs">
        <h2 className="text-base font-extrabold uppercase text-slate-950 border-b border-slate-300 pb-1 mb-3">2. Terminal Statistical Forecast Results</h2>
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-400 bg-slate-100 font-bold text-slate-700">
              <th className="py-2 px-3">Empirical Forecast Dimension</th>
              <th className="py-2 px-3 text-right font-bold text-teal-800">Scenario A Summary</th>
              <th className="py-2 px-3 text-right font-bold text-indigo-850">Scenario B Summary</th>
              <th className="py-2 px-3 text-right">Absolute Delta Difference</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-slate-900">
            <tr>
              <td className="py-2 px-3 font-semibold text-slate-800">Expected Ending Price (Mean E[S_T])</td>
              <td className="py-2 px-3 text-right font-mono font-bold">${simulation.expectedTerminal.toFixed(2)}</td>
              <td className="py-2 px-3 text-right font-mono font-semibold">
                {isCompareMode && compareSimulation ? `$${compareSimulation.expectedTerminal.toFixed(2)}` : "N/A"}
              </td>
              <td className="py-2 px-3 text-right font-mono">
                {isCompareMode && compareSimulation ? `${(((compareSimulation.expectedTerminal - simulation.expectedTerminal) / simulation.expectedTerminal) * 100).toFixed(2)}%` : "N/A"}
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-semibold text-slate-800">Empirical Path Standard Deviation (σ_emp)</td>
              <td className="py-2 px-3 text-right font-mono font-bold">${simulation.actualStdDev.toFixed(2)}</td>
              <td className="py-2 px-3 text-right font-mono font-semibold">
                {isCompareMode && compareSimulation ? `$${compareSimulation.actualStdDev.toFixed(2)}` : "N/A"}
              </td>
              <td className="py-2 px-3 text-right font-mono">
                {isCompareMode && compareSimulation ? `${(compareSimulation.actualStdDev - simulation.actualStdDev).toFixed(2)}` : "N/A"}
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-semibold text-slate-850">Call Option In-the-Money Probability (strike ${params.targetStrike !== undefined ? params.targetStrike : "N/A"})</td>
              <td className="py-2 px-3 text-right font-mono font-bold text-teal-700">{(simulation.itmProbabilityCall * 100).toFixed(1)}%</td>
              <td className="py-2 px-3 text-right font-mono font-semibold text-indigo-700">
                {isCompareMode && compareSimulation ? `${(compareSimulation.itmProbabilityCall * 100).toFixed(1)}%` : "N/A"}
              </td>
              <td className="py-2 px-3 text-right font-mono">
                {isCompareMode && compareSimulation ? `${((compareSimulation.itmProbabilityCall - simulation.itmProbabilityCall) * 100).toFixed(1)}%` : "N/A"}
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-semibold text-slate-855">Put Option In-the-Money Probability (strike ${params.targetStrike !== undefined ? params.targetStrike : "N/A"})</td>
              <td className="py-2 px-3 text-right font-mono font-bold text-teal-700">{(simulation.itmProbabilityPut * 100).toFixed(1)}%</td>
              <td className="py-2 px-3 text-right font-mono font-semibold text-indigo-700">
                {isCompareMode && compareSimulation ? `${(compareSimulation.itmProbabilityPut * 100).toFixed(1)}%` : "N/A"}
              </td>
              <td className="py-2 px-3 text-right font-mono">
                {isCompareMode && compareSimulation ? `${((compareSimulation.itmProbabilityPut - simulation.itmProbabilityPut) * 100).toFixed(1)}%` : "N/A"}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Section 3: Stochastic Pathways SVG Graph */}
      <div className="print-avoid-break mt-6">
        <h2 className="text-base font-extrabold uppercase text-slate-950 border-b border-slate-300 pb-1 mb-3">3. Stochastic Asset Pathways ({params.numPaths} Realizations)</h2>
        <div className="relative w-full aspect-[500/220] border border-slate-300 bg-slate-50 rounded-xl p-2 overflow-hidden mx-auto max-w-2xl">
          <svg viewBox="0 0 500 220" width="100%" height="100%" className="overflow-visible font-sans text-[8px]">
            {/* Draw axis */}
            <line x1={45} y1={20} x2={45} y2={180} stroke="#475569" strokeWidth="1" />
            <line x1={45} y1={180} x2={480} y2={180} stroke="#475569" strokeWidth="1" />
            
            {(() => {
              const numSteps = params.numSteps;
              const maxVal = chartPaths.maxVal;
              const minVal = chartPaths.minVal;
              
              const getPrintX = (stepIdx: number) => {
                return 45 + (stepIdx / numSteps) * (500 - 45 - 20);
              };

              const getPrintY = (price: number) => {
                const range = maxVal - minVal || 1;
                return 180 - ((price - minVal) / range) * (180 - 20);
              };

              // Map paths to standard SVG coordinate lines
              const printStrings = simulation.paths.map((path) => {
                const coords = path.map((price, idx) => `${getPrintX(idx).toFixed(1)},${getPrintY(price).toFixed(1)}`);
                return "M " + coords.join(" L ");
              });

              const printCompareStrings = isCompareMode && compareSimulation ? compareSimulation.paths.map((path) => {
                const coords = path.map((price, idx) => `${getPrintX(idx).toFixed(1)},${getPrintY(price).toFixed(1)}`);
                return "M " + coords.join(" L ");
              }) : [];

              return (
                <>
                  {/* Scenario A Paths - Thin Slate lines */}
                  {printStrings.slice(0, 30).map((d, idx) => (
                    <path key={`print-path-a-${idx}`} d={d} fill="none" stroke="rgba(14, 116, 144, 0.18)" strokeWidth="1" />
                  ))}

                  {/* Scenario B Paths - Thin Dotted Purple lines */}
                  {isCompareMode && printCompareStrings.slice(0, 30).map((d, idx) => (
                    <path key={`print-path-b-${idx}`} d={d} fill="none" stroke="rgba(109, 40, 217, 0.15)" strokeWidth="1" strokeDasharray="2 1" />
                  ))}

                  {/* Strike Price Target line */}
                  {params.targetStrike !== undefined && (() => {
                    const strikeY = getPrintY(params.targetStrike);
                    if (strikeY >= 20 && strikeY <= 180) {
                      return (
                        <g>
                          <line x1={45} y1={strikeY} x2={480} y2={strikeY} stroke="#b91c1c" strokeWidth="1.5" strokeDasharray="4 4" />
                          <text x={485} y={strikeY + 3} className="text-[7px] font-bold fill-red-800">Strike (${params.targetStrike})</text>
                        </g>
                      );
                    }
                    return null;
                  })()}

                  {/* Spot Price line */}
                  {(() => {
                    const spotY = getPrintY(params.spotPrice);
                    if (spotY >= 20 && spotY <= 180) {
                      return (
                        <g>
                          <line x1={45} y1={spotY} x2={480} y2={spotY} stroke="#0f766e" strokeWidth="1" strokeDasharray="2 1" />
                          <text x={485} y={spotY + 3} className="text-[7px] font-bold fill-teal-800 font-sans">Spot S₀ (${params.spotPrice})</text>
                        </g>
                      );
                    }
                    return null;
                  })()}

                  {/* Mid expected terminal line Scenario A */}
                  {(() => {
                    const meanY = getPrintY(simulation.expectedTerminal);
                    if (meanY >= 20 && meanY <= 180) {
                      return (
                        <g>
                          <line x1={45} y1={meanY} x2={480} y2={meanY} stroke="#0369a1" strokeWidth="1.5" />
                          <text x={50} y={meanY - 4} className="text-[7px] font-extrabold fill-cyan-800 font-sans">Mean E[S_T] (${simulation.expectedTerminal.toFixed(1)})</text>
                        </g>
                      );
                    }
                    return null;
                  })()}

                  {/* X labels (Time steps/Horizon) */}
                  {[0, params.numSteps / 2, params.numSteps].map((step, idx) => {
                    const xVal = getPrintX(step);
                    const timeVal = step * (params.timeHorizon / params.numSteps);
                    return (
                      <text key={`print-mc-xl-${idx}`} x={xVal} y={193} className="text-[7px] fill-slate-800 font-mono" textAnchor="middle">
                        {timeVal.toFixed(2)} Years
                      </text>
                    );
                  })}

                  {/* Y labels (Prices) */}
                  {[minVal, (minVal + maxVal)/2, maxVal].map((price, idx) => {
                    const yVal = getPrintY(price);
                    return (
                      <text key={`print-mc-yl-${idx}`} x={39} y={yVal + 3} className="text-[7px] fill-slate-800 font-mono" textAnchor="end">
                        ${price.toFixed(0)}
                      </text>
                    );
                  })}
                </>
              );
            })()}
          </svg>
        </div>
      </div>

      {/* Footnote / Disclaimer section */}
      <div className="border-t border-slate-300 mt-10 pt-4 text-[9px] text-slate-500 text-center print-avoid-break">
        <p>This report was dynamically compiled on the ODINVEST Quantitative Workspace. All calculations, graphs, and allocations are mathematical simulations based on Classical Geometric Brownian Motion (GBM) model iterations under numerical Euler integration and do not represent guaranteed real financial returns, suggestions or advice.</p>
        <p className="mt-1">ODINVEST Analytical Workspace © {new Date().getFullYear()} • Secure Container ID: fb896be8</p>
      </div>
    </div>
    </>
  );
}
