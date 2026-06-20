/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { 
  Upload, 
  Download, 
  DownloadCloud, 
  Play, 
  FileText, 
  FileSpreadsheet,
  Sparkles, 
  TrendingUp, 
  LineChart, 
  Coins, 
  AlertTriangle, 
  HelpCircle, 
  Trash2, 
  CheckCircle, 
  BarChart2,
  ChevronRight,
  Calculator,
  Compass,
  ArrowRight
} from "lucide-react";
import { Tooltip, FinancialDefinitions } from "./Tooltip";
import { calculateBlackScholes, simulateGBM, getPortfolioStats, generatePortfolioCloud } from "../utils/quant";
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as ChartTooltip, Legend, ScatterChart, Scatter, LabelList, Cell } from "recharts";
import { normalInversePdf } from "./PortfolioOptimizer";

// Standard CSV Parsing utility
function parseCSV(text: string): string[][] {
  const lines = text.split(/\r?\n/);
  return lines
    .map(line => {
      const result: string[] = [];
      let current = "";
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') {
          inQuotes = !inQuotes;
        } else if (char === ',' && !inQuotes) {
          result.push(current.trim());
          current = "";
        } else {
          current += char;
        }
      }
      result.push(current.trim());
      return result;
    })
    .filter(row => row.length > 0 && row.some(cell => cell !== ""));
}

export default function CSVWorkspace() {
  const [activeUploaderMode, setActiveUploaderMode] = useState<"options" | "series" | "portfolio">("options");
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // States for dynamic CSV data
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [selectedMappings, setSelectedMappings] = useState<Record<string, number>>({});

  // States for calculated outputs
  // 1. Opt greeks state
  const [solvedOptions, setSolvedOptions] = useState<any[] | null>(null);
  // 2. Stock series stats & simulator paths
  const [solvedPathsState, setSolvedPathsState] = useState<{
    originalPrices: number[];
    dailyReturns: number[];
    drift: number;
    volatility: number;
    simulation: any;
    startPrice: number;
  } | null>(null);
  // 3. Portfolio optimization stats & efficient frontier
  const [solvedPortfolio, setSolvedPortfolio] = useState<{
    assets: any[];
    stats: any;
    cloud: any[];
    frontier: any[];
    optStats: any;
    stressedScenario: string | null;
    stressedStats: any | null;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // States for live ticker-data fetches
  const [tickerInput, setTickerInput] = useState("");
  const [isFetchingLive, setIsFetchingLive] = useState(false);

  // States for virtual inline editing & workbook sandbox
  const [editingCell, setEditingCell] = useState<{ rowIdx: number; colIdx: number } | null>(null);
  const [editingValue, setEditingValue] = useState<string>("");

  const handleInitializeManualSandbox = () => {
    let headers: string[] = [];
    let rows: string[][] = [];
    let initialMappings: Record<string, number> = {};

    if (activeUploaderMode === "options") {
      headers = ["SpotPrice", "Strike", "VolatilityPercent", "TimeDays", "InterestRatePercent", "OptionType"];
      rows = [
        ["150.00", "150.00", "22.5", "45", "4.5", "call"],
        ["150.00", "160.00", "24.0", "45", "4.5", "call"],
        ["150.00", "140.00", "21.0", "45", "4.5", "put"],
      ];
      initialMappings = { spotPrice: 0, strike: 1, volatility: 2, time: 3, ir: 4, type: 5 };
    } else if (activeUploaderMode === "series") {
      headers = ["Day/Date", "StockPrice"];
      rows = [
        ["1", "100.00"],
        ["2", "101.50"],
        ["3", "99.80"],
        ["4", "102.10"],
        ["5", "103.40"],
        ["6", "105.00"],
      ];
      initialMappings = { day: 0, price: 1 };
    } else {
      headers = ["AssetTicker", "ExpectedReturnPercent", "VolatilityPercent", "AllocationWeightPercent"];
      rows = [
        ["SPY", "9.5", "15.0", "40.0"],
        ["QQQ", "12.0", "19.5", "30.0"],
        ["TLT", "5.0", "12.0", "20.0"],
        ["GLD", "6.5", "14.5", "10.0"],
      ];
      initialMappings = { ticker: 0, expectedReturn: 1, volatility: 2, weight: 3 };
    }

    setCsvHeaders(headers);
    setCsvRows(rows);
    setUploadedFileName("Manual Sandbox Dataset");
    setSelectedMappings(initialMappings);
    runProcessorWithMappings(activeUploaderMode, rows, initialMappings);
    setSuccessMessage("Initialized Manual Sandbox Dataset. Click on any cell in the Spreadsheet Preview to edit values, or Add/Remove rows below!");
  };

  const handleAddRow = () => {
    let newRow: string[] = [];
    if (activeUploaderMode === "options") {
      newRow = ["150.00", "150.00", "22.5", "45", "4.5", "call"];
    } else if (activeUploaderMode === "series") {
      const idx = csvRows.length + 1;
      const lastPrice = csvRows.length > 0 ? parseFloat(csvRows[csvRows.length - 1][1]) : 100;
      newRow = [idx.toString(), isNaN(lastPrice) ? "100.00" : lastPrice.toFixed(2)];
    } else {
      newRow = ["XYZ", "8.0", "15.0", "25.0"];
    }
    const updated = [...csvRows, newRow];
    setCsvRows(updated);
    runProcessorWithMappings(activeUploaderMode, updated, selectedMappings);
    setSuccessMessage("Added a new row. Feel free to click any cell to edit!");
  };

  const handleRemoveRow = (rowIdx: number) => {
    const updated = csvRows.filter((_, rIdx) => rIdx !== rowIdx);
    setCsvRows(updated);
    runProcessorWithMappings(activeUploaderMode, updated, selectedMappings);
    setSuccessMessage("Pruned row from active calculations.");
  };

  const handleCellSave = (rowIdx: number, colIdx: number, value: string) => {
    const updated = csvRows.map((r, rIdx) => {
      if (rIdx === rowIdx) {
        return r.map((c, cIdx) => (cIdx === colIdx ? value : c));
      }
      return r;
    });
    setCsvRows(updated);
    setEditingCell(null);
    runProcessorWithMappings(activeUploaderMode, updated, selectedMappings);
  };

  // Simplified guideline specs for user expected CSV layouts
  const templatesGuide = {
    options: {
      headers: ["SpotPrice", "Strike", "VolatilityPercent", "TimeDays", "InterestRatePercent", "OptionType"],
      description: "Bulk pricing list of options contracts. Columns can be in any sequence, but must provide Spot vs. Strike fields to recalculate custom Black-Scholes premium lattices."
    },
    series: {
      headers: ["Day/Date", "StockPrice"],
      description: "Asset historical close price sequence. Translates sequence values to logarithmic drift (μ) and volatility (σ) to run Geometric Brownian simulations."
    },
    portfolio: {
      headers: ["AssetTicker", "ExpectedReturnPercent", "VolatilityPercent", "AllocationWeightPercent"],
      description: "Defined asset target mix. Extracts allocation share vectors and volatility coordinates to optimize standard risk-adjusted Sharpe boundaries."
    }
  };

  // Helper function to check if the first row is a header row
  const isFirstRowHeader = (row: string[]): boolean => {
    if (!row || row.length === 0) return false;
    let nonNumericCount = 0;
    let filledCount = 0;
    for (const cell of row) {
      if (!cell || cell.trim() === "") continue;
      filledCount++;
      const cleaned = cell.trim().replace(/[$%,]/g, "");
      if (isNaN(Number(cleaned))) {
        nonNumericCount++;
      }
    }
    if (filledCount === 0) return false;
    return nonNumericCount >= filledCount / 3;
  };

  const findBestHeaderIndex = (headers: string[], keys: string[]): number => {
    const normalized = headers.map(h => h.trim().toLowerCase());
    for (const key of keys) {
      const idx = normalized.findIndex(h => h === key || h.includes(key));
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const autoDetectMappings = (mode: "options" | "series" | "portfolio", headers: string[]): Record<string, number> => {
    const mappings: Record<string, number> = {};

    if (mode === "options") {
      mappings.spotPrice = findBestHeaderIndex(headers, ["spot", "underlying", "stockprice", "spotprice", "price", "stock_price", "asset", "s", "s0", "current_price"]);
      mappings.strike = findBestHeaderIndex(headers, ["strike", "exercise", "strikeprice", "k", "x", "strike_price", "exercise_price"]);
      mappings.volatility = findBestHeaderIndex(headers, ["vol", "sigma", "iv", "implied", "volatility", "percent", "v", "sig"]);
      mappings.time = findBestHeaderIndex(headers, ["time", "days", "expiry", "maturity", "t", "duration", "weeks", "term", "days_to_expiry"]);
      mappings.ir = findBestHeaderIndex(headers, ["interest", "rate", "free", "r", "rf", "risk", "interestratepercent"]);
      mappings.type = findBestHeaderIndex(headers, ["type", "call", "put", "cp", "style", "class", "option_type", "optiontype"]);

      // Fallbacks if not detected
      if (mappings.spotPrice === -1) mappings.spotPrice = 0;
      if (mappings.strike === -1) mappings.strike = headers.length > 1 ? 1 : 0;
      if (mappings.volatility === -1) mappings.volatility = headers.length > 2 ? 2 : -1;
      if (mappings.time === -1) mappings.time = headers.length > 3 ? 3 : -1;
      if (mappings.ir === -1) mappings.ir = headers.length > 4 ? 4 : -1;
      if (mappings.type === -1) mappings.type = headers.length > 5 ? 5 : -1;
    } else if (mode === "series") {
      mappings.price = findBestHeaderIndex(headers, ["price", "stockprice", "stock_price", "close", "adj", "val", "last", "s"]);
      mappings.day = findBestHeaderIndex(headers, ["day", "date", "time", "index", "idx", "t", "row"]);

      if (mappings.price === -1) mappings.price = headers.length > 1 ? 1 : 0;
      if (mappings.day === -1) mappings.day = headers.length > 1 ? 0 : -1;
    } else if (mode === "portfolio") {
      mappings.ticker = findBestHeaderIndex(headers, ["ticker", "symbol", "asset", "name", "token", "stock", "id"]);
      mappings.expectedReturn = findBestHeaderIndex(headers, ["return", "expected", "ret", "mu", "yield", "expectedreturnpercent", "growth", "annualized"]);
      mappings.volatility = findBestHeaderIndex(headers, ["vol", "sigma", "variance", "std", "volatilitypercent", "risk"]);
      mappings.weight = findBestHeaderIndex(headers, ["weight", "alloc", "percent", "allocation", "w", "allocationweightpercent"]);

      if (mappings.ticker === -1) mappings.ticker = 0;
      if (mappings.expectedReturn === -1) mappings.expectedReturn = headers.length > 1 ? 1 : -1;
      if (mappings.volatility === -1) mappings.volatility = headers.length > 2 ? 2 : -1;
      if (mappings.weight === -1) mappings.weight = headers.length > 3 ? 3 : -1;
    }

    return mappings;
  };

  const fetchLiveTickerData = async (mode: "options" | "series" | "portfolio") => {
    if (!tickerInput || tickerInput.trim() === "") {
      setErrorMessage("Please enter at least one valid ticker symbol (e.g. AAPL, MSFT, GLD).");
      return;
    }
    const symbols = tickerInput.split(",").map(sym => sym.trim().toUpperCase()).filter(Boolean);
    await fetchLiveTickerDataForSymbols(symbols, mode);
  };

  const fetchLiveTickerDataForSymbols = async (symbols: string[], mode: "options" | "series" | "portfolio") => {
    setIsFetchingLive(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      if (mode === "series") {
        const symbol = symbols[0];
        const res = await fetch(`/api/ticker-data?ticker=${encodeURIComponent(symbol)}`);
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Server query failed with status ${res.status}`);
        }
        const data = await res.json();
        
        if (!data.historyWithVol || data.historyWithVol.length < 3) {
          throw new Error(`Insufficient historical pricing returned from live database for ticker '${symbol}'.`);
        }

        // Map into table headers and rows
        const headers = ["Date", "Close Price"];
        const rows = data.historyWithVol.map((h: any) => [h.date, h.price.toString()]);

        setCsvHeaders(headers);
        setCsvRows(rows);
        setUploadedFileName(`Live market API: ${data.ticker}`);

        const initialMappings = { day: 0, price: 1 };
        setSelectedMappings(initialMappings);
        runProcessorWithMappings("series", rows, initialMappings);

        setSuccessMessage(`Successfully fetched ${rows.length} rows of real daily close prices for ticker '${data.ticker}' from server. Drift & volatility calculated automatically!`);
      } 
      else if (mode === "portfolio") {
        const fetches = symbols.map(async (sym) => {
          const res = await fetch(`/api/ticker-data?ticker=${encodeURIComponent(sym)}`);
          if (!res.ok) {
            throw new Error(`Server fetch failed for symbol: ${sym}`);
          }
          return res.json();
        });

        const results = await Promise.all(fetches);

        // Map into portfolio matrix headers and rows
        const headers = ["Asset Ticker", "Expected Return (%)", "Volatility (%)", "Allocation Weight (%)"];
        const equalWeight = (100 / results.length).toFixed(1);
        const rows = results.map((r: any) => [
          r.ticker,
          (r.expectedReturn * 100).toFixed(2),
          (r.volatility * 100).toFixed(2),
          equalWeight
        ]);

        setCsvHeaders(headers);
        setCsvRows(rows);
        setUploadedFileName(`Live portfolio API: ${results.map(r => r.ticker).join(", ")}`);

        const initialMappings = { ticker: 0, expectedReturn: 1, volatility: 2, weight: 3 };
        setSelectedMappings(initialMappings);
        runProcessorWithMappings("portfolio", rows, initialMappings);

        setSuccessMessage(`Successfully fetched evaluation variables for [${results.map(r => r.ticker).join(", ")}] from server. Markowitz frontier optimized immediately!`);
      } 
      else if (mode === "options") {
        const symbol = symbols[0];
        const res = await fetch(`/api/ticker-data?ticker=${encodeURIComponent(symbol)}`);
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || `Server query failed with status ${res.status}`);
        }
        const data = await res.json();
        const spot = Math.max(1, data.currentPrice);
        const vol = data.volatility;

        // Generate synthetic option sheet layout centered at current spot
        const headers = ["SpotPrice", "Strike", "VolatilityPercent", "TimeDays", "InterestRatePercent", "OptionType"];
        
        // Generate a strike ladder: -15%, -10%, -5%, ATM, +5%, +10%, +15%
        const offsets = [0.85, 0.90, 0.95, 1.00, 1.05, 1.10, 1.15];
        const rows = offsets.map((multiplier, idx) => {
          const strike = Math.round(spot * multiplier);
          const type = multiplier < 1.0 ? "put" : "call";
          return [
            spot.toFixed(2),
            strike.toFixed(2),
            (vol * 100).toFixed(2),
            "45", 
            "4.5", 
            type
          ];
        });

        setCsvHeaders(headers);
        setCsvRows(rows);
        setUploadedFileName(`Live market option chain: ${data.ticker}`);

        const initialMappings = { spotPrice: 0, strike: 1, volatility: 2, time: 3, ir: 4, type: 5 };
        setSelectedMappings(initialMappings);
        runProcessorWithMappings("options", rows, initialMappings);

        setSuccessMessage(`Successfully fetched live spot $${spot.toFixed(2)} for '${data.ticker}'. Standard options strike chain generated around current asset price resolved instantly!`);
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Failed to retrieve real-time data from financial server. Double-check stock ticker symbol.");
    } finally {
      setIsFetchingLive(false);
    }
  };

  const downloadSolvedCSV = () => {
    if (activeUploaderMode === "options" && solvedOptions) {
      const headers = ["Index", "SpotPrice", "Strike", "VolatilityPercent", "TimeWeeks", "InterestRatePercent", "OptionType", "CallPrice", "PutPrice", "Delta", "Gamma", "Vega", "Theta", "Rho"];
      const rows = solvedOptions.map((opt, i) => [
        i + 1,
        opt.spotPrice,
        opt.strike,
        opt.volatilityPercent,
        opt.timeDays,
        opt.interestRatePercent,
        opt.optionType,
        opt.greeks.call.price.toFixed(3),
        opt.greeks.put.price.toFixed(3),
        opt.selectedDelta.toFixed(3),
        opt.selectedGamma.toFixed(4),
        opt.greeks.call.vega.toFixed(4),
        opt.selectedTheta.toFixed(4),
        opt.selectedRho.toFixed(4)
      ]);
      const csvString = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
      const encodedUri = encodeURI("data:text/csv;charset=utf-8," + csvString);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", "odinvest_solved_options.csv");
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } else if (activeUploaderMode === "portfolio" && solvedPortfolio) {
      const headers = ["Metric", "UserPortfolioAllocation", "MPTOptimalSharpePortfolio", "Difference"];
      const portfolioStats = solvedPortfolio.stats;
      const optStats = solvedPortfolio.optStats;
      const rows = [
        ["Expected Return (%)", (portfolioStats.expectedReturn * 100).toFixed(2), (optStats.expectedReturn * 100).toFixed(2), ((optStats.expectedReturn - portfolioStats.expectedReturn) * 100).toFixed(2)],
        ["Combined Volatility (%)", (portfolioStats.volatility * 100).toFixed(2), (optStats.volatility * 100).toFixed(2), ((optStats.volatility - portfolioStats.volatility) * 100).toFixed(2)],
        ["Sharpe Ratio (Risk Adj)", portfolioStats.sharpeRatio.toFixed(3), optStats.sharpeRatio.toFixed(3), (optStats.sharpeRatio - portfolioStats.sharpeRatio).toFixed(3)],
      ];
      const csvString = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
      const encodedUri = encodeURI("data:text/csv;charset=utf-8," + csvString);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", "odinvest_portfolio_optimized_comparison.csv");
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  // ==================== RUN PROCESSORS WITH DYNAMIC MAPPINGS ====================
  const runProcessorWithMappings = (mode: "options" | "series" | "portfolio", rows: string[][], mappings: Record<string, number>) => {
    setErrorMessage(null);
    try {
      if (mode === "options") {
        processOptionsDataWithMappings(rows, mappings);
      } else if (mode === "series") {
        processSeriesDataWithMappings(rows, mappings);
      } else if (mode === "portfolio") {
        processPortfolioDataWithMappings(rows, mappings);
      }
    } catch (err: any) {
      setErrorMessage(err.message || "Numerical calculations failed on the dynamically mapped rows. Please verify selected mappings represent numeric attributes.");
    }
  };

  // Process 1: Options dynamic rows solver
  const processOptionsDataWithMappings = (rows: string[][], mappings: Record<string, number>) => {
    const spotIdx = mappings.spotPrice ?? 0;
    const strikeIdx = mappings.strike ?? 1;
    const volIdx = mappings.volatility ?? 2;
    const timeIdx = mappings.time ?? 3;
    const irIdx = mappings.ir ?? 4;
    const typeIdx = mappings.type ?? 5;

    const parsedOptions = rows.map((row) => {
      const spotRaw = spotIdx !== -1 && spotIdx < row.length ? parseFloat(row[spotIdx]?.replace(/[$%,]/g, "")) : NaN;
      const spotPrice = Math.max(0.01, isNaN(spotRaw) ? 100 : spotRaw);

      const strikeRaw = strikeIdx !== -1 && strikeIdx < row.length ? parseFloat(row[strikeIdx]?.replace(/[$%,]/g, "")) : NaN;
      const strike = Math.max(0.01, isNaN(strikeRaw) ? 100 : strikeRaw);

      const volRaw = volIdx !== -1 && volIdx < row.length ? parseFloat(row[volIdx]?.replace(/[$%,]/g, "")) : NaN;
      let volPct = isNaN(volRaw) ? 20 : volRaw;
      if (volPct > 0 && volPct < 1) {
        volPct = volPct * 100;
      }
      volPct = Math.max(0.1, volPct);

      const timeRaw = timeIdx !== -1 && timeIdx < row.length ? parseFloat(row[timeIdx]?.replace(/[$%,]/g, "")) : NaN;
      let timeDays = isNaN(timeRaw) ? 30 : timeRaw;
      if (timeDays > 0 && timeDays < 1) {
        timeDays = timeDays * 365;
      }
      timeDays = Math.max(1, timeDays);

      const irRaw = irIdx !== -1 && irIdx < row.length ? parseFloat(row[irIdx]?.replace(/[$%,]/g, "")) : NaN;
      let irPct = isNaN(irRaw) ? 4.5 : irRaw;
      if (irPct > 0 && irPct < 15 / 100) {
        irPct = irPct * 100;
      }

      let optionType = "call";
      if (typeIdx !== -1 && typeIdx < row.length && row[typeIdx]) {
        const typeStr = row[typeIdx].trim().toLowerCase();
        if (typeStr.startsWith("p") || typeStr.includes("put")) {
          optionType = "put";
        }
      }

      const inputs = {
        spotPrice,
        strikePrice: strike,
        timeToMaturity: timeDays / 365,
        riskFreeRate: irPct / 100,
        volatility: volPct / 100
      };

      const greeks = calculateBlackScholes(inputs);
      const selectedNode = optionType === "call" ? greeks.call : greeks.put;

      return {
        spotPrice,
        strike,
        volatilityPercent: volPct,
        timeDays,
        interestRatePercent: irPct,
        optionType,
        greeks,
        selectedPrice: selectedNode.price,
        selectedDelta: selectedNode.delta,
        selectedGamma: selectedNode.gamma,
        selectedTheta: selectedNode.theta,
        selectedRho: selectedNode.rho,
        intrinsicVal: optionType === "call" ? Math.max(0, spotPrice - strike) : Math.max(0, strike - spotPrice),
        timeValue: Math.max(0, selectedNode.price - (optionType === "call" ? Math.max(0, spotPrice - strike) : Math.max(0, strike - spotPrice)))
      };
    });

    setSolvedOptions(parsedOptions);
    setSolvedPathsState(null);
    setSolvedPortfolio(null);
  };

  // Process 2: Pricing Returns Series dynamic solver
  const processSeriesDataWithMappings = (rows: string[][], mappings: Record<string, number>) => {
    const priceIdx = mappings.price ?? 1;

    // Extract continuous prices
    const prices = rows
      .map(r => {
        if (priceIdx !== -1 && priceIdx < r.length) {
          return parseFloat(r[priceIdx]?.replace(/[$%,]/g, ""));
        }
        return NaN;
      })
      .filter(p => !isNaN(p) && p > 0);

    if (prices.length < 3) {
      throw new Error("Historical series requires at least 3 continuous price rows to calculate log drift and volatility.");
    }

    // Compute logs daily returns
    const dailyReturns: number[] = [];
    for (let i = 1; i < prices.length; i++) {
      const logRet = Math.log(prices[i] / prices[i - 1]);
      dailyReturns.push(logRet);
    }

    // Standard stats
    const averageReturn = dailyReturns.reduce((sum, val) => sum + val, 0) / dailyReturns.length;
    const returnVar = dailyReturns.reduce((sum, val) => sum + Math.pow(val - averageReturn, 2), 0) / (dailyReturns.length - 1 || 1);
    const dailyVol = Math.sqrt(returnVar);

    // Annualized parameters assuming 252 trading days
    const annualizedDrift = averageReturn * 252;
    const annualizedVol = dailyVol * Math.sqrt(252);

    // Trigger GBM simulation with parameters
    const startPrice = prices[prices.length - 1]; // seed with last price
    const simInputs = {
      spotPrice: startPrice,
      drift: annualizedDrift,
      volatility: annualizedVol,
      timeHorizon: 30 / 365, // 30 calendar days
      numPaths: 40,
      numSteps: 30,
      targetStrike: startPrice * 1.05 // index target
    };

    const simResult = simulateGBM(simInputs);

    setSolvedPathsState({
      originalPrices: prices,
      dailyReturns,
      drift: annualizedDrift,
      volatility: annualizedVol,
      simulation: simResult,
      startPrice
    });
    setSolvedOptions(null);
    setSolvedPortfolio(null);
  };

  // Process 3: Portfolio MPT allocator dynamic solver
  const processPortfolioDataWithMappings = (rows: string[][], mappings: Record<string, number>) => {
    const tickerIdx = mappings.ticker ?? 0;
    const returnIdx = mappings.expectedReturn ?? 1;
    const volIdx = mappings.volatility ?? 2;
    const weightIdx = mappings.weight ?? 3;

    const assets: any[] = rows.map((row, idx) => {
      const ticker = (tickerIdx !== -1 && tickerIdx < row.length && row[tickerIdx] ? row[tickerIdx] : `Asset ${idx + 1}`).trim().toUpperCase();
      
      const rRaw = returnIdx !== -1 && returnIdx < row.length ? parseFloat(row[returnIdx]?.replace(/[$%,]/g, "")) : NaN;
      let expectedRet = isNaN(rRaw) ? 8.0 : rRaw;
      if (expectedRet > 0 && expectedRet < 1.1) {
        expectedRet = expectedRet * 100;
      }

      const vRaw = volIdx !== -1 && volIdx < row.length ? parseFloat(row[volIdx]?.replace(/[$%,]/g, "")) : NaN;
      let volatility = isNaN(vRaw) ? 15.0 : vRaw;
      if (volatility > 0 && volatility < 1.1) {
        volatility = volatility * 100;
      }

      const wRaw = weightIdx !== -1 && weightIdx < row.length ? parseFloat(row[weightIdx]?.replace(/[$%,]/g, "")) : NaN;
      let weight = isNaN(wRaw) ? 25.0 : wRaw;
      if (weight > 0 && weight < 1.1) {
        weight = weight * 100;
      }

      return {
        id: `custom_${idx}`,
        name: ticker,
        ticker,
        expectedReturn: expectedRet / 100, // convert percentage
        volatility: volatility / 100,
        weight: weight / 100,
        color: ["#10b981", "#06b6d4", "#f59e0b", "#ec4899", "#8b5cf6", "#ef4444"][idx % 6]
      };
    });

    // Normalize weights to ensure they sum to 100%
    const totalWeight = assets.reduce((sum, a) => sum + a.weight, 0);
    const normalizedAssets = assets.map(a => ({
      ...a,
      weight: totalWeight > 0 ? a.weight / totalWeight : 1 / assets.length
    }));

    // Generate portfolio cloud and frontier using MPT
    const stats = getPortfolioStats(normalizedAssets);
    const mptResult = generatePortfolioCloud(normalizedAssets, 0.04);

    setSolvedPortfolio({
      assets: normalizedAssets,
      stats,
      cloud: mptResult.cloud,
      frontier: mptResult.frontier,
      optStats: mptResult.maxSharpePoint || stats,
      stressedScenario: null,
      stressedStats: null
    });
    setSolvedOptions(null);
    setSolvedPathsState(null);
  };

  // ==================== PARSING HANDLERS ====================
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadedFileName(file.name);
    setErrorMessage(null);
    setSuccessMessage(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        if (!text) {
          throw new Error("Empty file uploaded");
        }
        const parsed = parseCSV(text);
        if (parsed.length === 0) {
          throw new Error("No readable spreadsheet lines parsed.");
        }

        let headers: string[] = [];
        let dataRows: string[][] = [];

        const firstRow = parsed[0];
        if (isFirstRowHeader(firstRow)) {
          headers = firstRow;
          dataRows = parsed.slice(1);
        } else {
          headers = firstRow.map((_, i) => `Column ${i + 1} (${String.fromCharCode(65 + (i % 26))})`);
          dataRows = parsed;
        }

        setCsvHeaders(headers);
        setCsvRows(dataRows);

        const initialMappings = autoDetectMappings(activeUploaderMode, headers);
        setSelectedMappings(initialMappings);

        // Run processor immediately
        runProcessorWithMappings(activeUploaderMode, dataRows, initialMappings);
        setSuccessMessage(`Successfully uploaded and parsed '${file.name}' with ${dataRows.length} data rows. Column names were automatically matched, but you can adjust them below!`);
      } catch (err: any) {
        setErrorMessage(err.message || "Failed to parse CSV file. Verify it is a valid comma-separated layout.");
        setUploadedFileName(null);
        setCsvHeaders([]);
        setCsvRows([]);
      }
    };
    reader.readAsText(file);
  };

  // Trigger scenario shocks on custom uploaded assets
  const applyMacroShock = (scenarioKey: "crash" | "inflation" | "rally") => {
    if (!solvedPortfolio) return;

    let retShift = 0;
    let volShift = 0;
    let name = "";

    if (scenarioKey === "crash") {
      retShift = -0.15; // -15% returns shock
      volShift = 2.0;    // Double volatility
      name = "2008 Lehman Systemic Collapse";
    } else if (scenarioKey === "inflation") {
      retShift = -0.05; // -5% stagflation yield squeeze
      volShift = 1.3;    // +30% standard dev increase
      name = "1970s Double-Digit Inflation Spike";
    } else if (scenarioKey === "rally") {
      retShift = 0.12;  // +12% bull run drift
      volShift = 0.7;   // -30% volatility crunch
      name = "Post-Crisis Fed Liquidity Rally";
    }

    const shockedAssets = solvedPortfolio.assets.map(a => ({
      ...a,
      expectedReturn: Math.max(-0.99, a.expectedReturn + retShift),
      volatility: Math.max(0.01, a.volatility * volShift)
    }));

    const stressedStats = getPortfolioStats(shockedAssets);

    setSolvedPortfolio(prev => {
      if (!prev) return prev;
      return {
        ...prev,
        stressedScenario: name,
        stressedStats
      };
    });
  };

  // Reset current workspace states
  const clearCurrentWorkspace = () => {
    setUploadedFileName(null);
    setErrorMessage(null);
    setSuccessMessage(null);
    setSolvedOptions(null);
    setSolvedPathsState(null);
    setSolvedPortfolio(null);
    setCsvHeaders([]);
    setCsvRows([]);
    setSelectedMappings({});
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };  return (
    <div className="bg-[#0a0a0a] border border-white/10 rounded-2xl p-6 space-y-6">
      
      {/* Workspace Header Section */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-white/5 pb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 font-mono font-bold rounded text-[9px] uppercase tracking-wider">SECURE LIVE DATA PIPELINE</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
          </div>
          <h2 className="text-lg font-bold text-white uppercase font-mono flex items-center gap-2">
            <Calculator className="w-5 h-5 text-emerald-400" />
            Empirical Data Workspace & CSV Engine
          </h2>
          <p className="text-[11.5px] text-white/40 leading-relaxed max-w-2xl text-left">
            Incorporate your custom financial datasets inside our quantitative models. Drag-and-drop options tables, price sequences, or query the live financial server via the Yahoo Finance API to run GBM simulations and Markowitz Sharpe allocation savers.
          </p>
        </div>

        {uploadedFileName && (
          <button
            onClick={clearCurrentWorkspace}
            className="flex items-center gap-1.5 py-1.5 px-3 bg-[#f43f5e]/10 hover:bg-rose-500/20 text-[#f43f5e] border border-rose-500/20 text-[10px] font-mono rounded-lg transition active:scale-95 cursor-pointer font-semibold"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Reset Workspace
          </button>
        )}
      </div>

      {/* Selector of Workspace Mode - always visible tab bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 border-b border-white/5 pb-5">
        <button
          onClick={() => {
            setActiveUploaderMode("options");
            setErrorMessage(null);
            setSuccessMessage(null);
            if (csvRows.length > 0) {
              const maps = autoDetectMappings("options", csvHeaders);
              setSelectedMappings(maps);
              runProcessorWithMappings("options", csvRows, maps);
            }
          }}
          className={`p-3.5 rounded-xl text-left border text-sm transition-all flex flex-col space-y-1.5 cursor-pointer ${
            activeUploaderMode === "options"
              ? "bg-[#10b981]/10 border-[#10b981]/30 text-emerald-300 font-semibold"
              : "bg-black/20 border-white/5 hover:border-white/10 text-white/50 hover:text-white"
          }`}
        >
          <div className="flex items-center justify-between w-full">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            <span className="text-[8px] font-mono opacity-50 uppercase font-bold">MODE 1</span>
          </div>
          <span className="font-bold font-mono text-[11.5px]">Options Greeks Bulk Resolver</span>
          <span className="text-[9.5px] text-zinc-400 font-normal leading-normal text-left">
            Examine implied Black-Scholes premium grids, sensitivities, and risk Delta exposures.
          </span>
        </button>

        <button
          onClick={() => {
            setActiveUploaderMode("series");
            setErrorMessage(null);
            setSuccessMessage(null);
            if (csvRows.length > 0) {
              const maps = autoDetectMappings("series", csvHeaders);
              setSelectedMappings(maps);
              runProcessorWithMappings("series", csvRows, maps);
            }
          }}
          className={`p-3.5 rounded-xl text-left border text-sm transition-all flex flex-col space-y-1.5 cursor-pointer ${
            activeUploaderMode === "series"
              ? "bg-[#06b6d4]/10 border-[#06b6d4]/30 text-cyan-300 font-semibold"
              : "bg-black/20 border-white/5 hover:border-white/10 text-white/50 hover:text-white"
          }`}
        >
          <div className="flex items-center justify-between w-full">
            <LineChart className="w-4 h-4 text-cyan-400" />
            <span className="text-[8px] font-mono opacity-50 uppercase font-bold">MODE 2</span>
          </div>
          <span className="font-bold font-mono text-[11.5px]">Historical GBM Simulator</span>
          <span className="text-[9.5px] text-zinc-400 font-normal leading-normal text-left">
            Generate stochastic price paths and Value-at-Risk predictions of historic asset returns.
          </span>
        </button>

        <button
          onClick={() => {
            setActiveUploaderMode("portfolio");
            setErrorMessage(null);
            setSuccessMessage(null);
            if (csvRows.length > 0) {
              const maps = autoDetectMappings("portfolio", csvHeaders);
              setSelectedMappings(maps);
              runProcessorWithMappings("portfolio", csvRows, maps);
            }
          }}
          className={`p-3.5 rounded-xl text-left border text-sm transition-all flex flex-col space-y-1.5 cursor-pointer ${
            activeUploaderMode === "portfolio"
              ? "bg-[#f59e0b]/10 border-[#f59e0b]/30 text-amber-300 font-semibold"
              : "bg-black/20 border-white/5 hover:border-white/10 text-white/50 hover:text-white"
          }`}
        >
          <div className="flex items-center justify-between w-full">
            <Coins className="w-4 h-4 text-amber-500" />
            <span className="text-[8px] font-mono opacity-50 uppercase font-bold">MODE 3</span>
          </div>
          <span className="font-bold font-mono text-[11.5px]">Markowitz Portfolio Optimizer</span>
          <span className="text-[9.5px] text-zinc-400 font-normal leading-normal text-left">
            Construct efficient frontier trade curves and apply stress macro economic shocks.
          </span>
        </button>
      </div>

      {/* UNIFIED INTEGRATION BANNER */}
      <div className="bg-zinc-950/80 border border-white/5 rounded-xl p-4.5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2.5 border-b border-white/5">
          <div className="flex items-center gap-2">
            <span className="p-1.5 bg-[#10b981]/10 rounded text-emerald-400">
              <FileSpreadsheet className="w-4 h-4" />
            </span>
            <div>
              <span className="block text-[8px] font-bold text-zinc-500 font-mono uppercase tracking-widest leading-none text-left">PIPELINE INTEGRATION CONSOLE</span>
              <span className="text-[12px] font-bold text-white font-mono flex items-center gap-1.5 mt-1">
                {uploadedFileName ? (
                  <>
                    <span className="text-emerald-400">{uploadedFileName}</span>
                    <span className="text-[10px] text-zinc-500 font-normal font-sans">({csvRows.length} pricing rows processed)</span>
                  </>
                ) : (
                  <span className="text-zinc-500 italic font-sans font-normal">No dataset currently parsed. Upload a CSV spreadsheet or fetch real stock variables below!</span>
                )}
              </span>
            </div>
          </div>
        </div>

        {/* Dynamic Mapping status badges making column relationships explicitly obvious! */}
        {uploadedFileName ? (
          <div className="space-y-1.5 text-left">
            <span className="block text-[8px] font-bold text-zinc-400 font-mono uppercase tracking-widest">Active Model Parameters Mapping:</span>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {(() => {
                const keys = activeUploaderMode === "options" 
                  ? ["spotPrice", "strike", "volatility", "time", "ir", "type"]
                  : activeUploaderMode === "series" 
                  ? ["day", "price"]
                  : ["ticker", "expectedReturn", "volatility", "weight"];

                const labels: Record<string, string> = {
                  spotPrice: "Spot (S)",
                  strike: "Strike (K)",
                  volatility: "Vol (σ)",
                  time: "Time (T)",
                  ir: "Rate (r)",
                  type: "Call/Put Class",
                  day: "Date steps",
                  price: "Close Price",
                  ticker: "Ticker symbol",
                  expectedReturn: "Expected return",
                  weight: "Percent weight"
                };

                return keys.map((k) => {
                  const mappedIdx = selectedMappings[k];
                  const colName = mappedIdx !== undefined && mappedIdx !== -1 && mappedIdx < csvHeaders.length ? csvHeaders[mappedIdx] : null;
                  return (
                    <span 
                      key={k} 
                      className={`px-2 py-0.5 border text-[9px] font-mono rounded flex items-center gap-1 ${
                        colName 
                          ? "bg-[#10b981]/10 border-[#10b981]/25 text-emerald-400 font-semibold" 
                          : "bg-zinc-900 border-white/5 text-zinc-500 italic"
                      }`}
                    >
                      <span>{labels[k]}:</span>
                      {colName ? (
                        <span className="text-white">Col #{mappedIdx + 1} ("{colName}")</span>
                      ) : (
                        <span>Ignored (Using Default values)</span>
                      )}
                    </span>
                  );
                });
              })()}
            </div>
          </div>
        ) : (
          <p className="text-[10.5px] text-zinc-400 font-sans leading-normal text-left">
            {templatesGuide[activeUploaderMode].description} Expected spreadsheet columns should ideally conform to:{" "}
            <span className="font-mono text-[9.5px] text-[#06b6d4] font-bold">
              {templatesGuide[activeUploaderMode].headers.join(", ")}
            </span>
          </p>
        )}
      </div>

      {/* DUAL INGESTION ZONE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Card A: Local SpreadSheet Drag Dropper */}
        <div className="bg-black/40 border border-white/10 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-1.5 text-left">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-1.5">
              <Upload className="w-3.5 h-3.5 text-emerald-400" />
              Upload local CSV file
            </h3>
            <p className="text-[10px] text-zinc-400 leading-normal font-sans">
              Drag-and-drop or click to parse any standard CSV sheet from your machine. The pipeline will automatically map pricing inputs.
            </p>
          </div>

          <div>
            {!uploadedFileName ? (
              <div className="space-y-3">
                <div 
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-white/10 hover:border-emerald-500/30 rounded-lg p-5 text-center cursor-pointer hover:bg-emerald-500/[0.02] transition flex flex-col items-center justify-center space-y-2 select-none"
                >
                  <div className="w-8 h-8 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-400 border border-emerald-400/10">
                    <Upload className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5">
                    <span className="block text-[10.5px] font-bold text-white">Select Spreadsheet File</span>
                    <span className="block text-[8.5px] text-zinc-500 font-sans">Supports .csv matrices with custom layouts</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleInitializeManualSandbox}
                  className="w-full py-2 bg-emerald-500/10 hover:bg-[#10b981]/20 border border-emerald-500/25 text-[#10b981] font-bold font-mono text-[9.5px] uppercase rounded-lg transition active:scale-95 cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                  Or Start with Sandbox Table
                </button>
              </div>
            ) : (
              <div className="p-3 bg-emerald-500/[0.02] border border-emerald-500/15 rounded-lg flex items-center justify-between text-[10px]">
                <div className="flex items-center gap-2 max-w-[70%]">
                  <div className="p-1.5 bg-emerald-500/10 rounded text-emerald-400 shrink-0">
                    <FileSpreadsheet className="w-4 h-4" />
                  </div>
                  <div className="truncate text-left font-mono">
                    <span className="block font-bold text-white truncate text-[10px]">{uploadedFileName}</span>
                    <span className="block text-[8px] text-zinc-550 leading-none mt-0.5">{csvRows.length} matrix records parsed</span>
                  </div>
                </div>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="py-1 px-2.5 bg-zinc-900 border border-white/10 hover:border-white/20 text-zinc-350 font-bold font-mono text-[8px] uppercase rounded transition active:scale-95 cursor-pointer shrink-0"
                >
                  Swap CSV
                </button>
              </div>
            )}
            
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".csv"
              className="hidden"
            />
          </div>
        </div>

        {/* Card B: Live Yahoo Finance Server API Feeder */}
        <div className="bg-black/40 border border-white/10 rounded-xl p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-1.5 text-left">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-1.5">
              <DownloadCloud className="w-3.5 h-3.5 text-cyan-400" />
              Query Live Yahoo Finance API
            </h3>
            <p className="text-[10px] text-zinc-400 leading-normal font-sans">
              {activeUploaderMode === "options" 
                ? "Input any stock symbol to query historical parameters & generate structured option volatility columns."
                : activeUploaderMode === "series"
                ? "Input any ticker symbol to fetch daily closes over the past quarter & directly simulate paths."
                : "Enter comma-separated tickers (e.g. AAPL,MSFT,TLT). Solvers fetch real expected returns & volatilities."
              }
            </p>
          </div>

          <div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={tickerInput}
                onChange={(e) => setTickerInput(e.target.value)}
                placeholder={
                  activeUploaderMode === "portfolio"
                    ? "e.g. AAPL, MSFT, GLD, TLT"
                    : "e.g. TSLA, NVDA, GOOG, or EURUSD=X"
                }
                className="flex-1 bg-[#050505] hover:bg-zinc-950 border border-white/10 text-white font-mono text-[10px] rounded-lg px-3 py-2 outline-none focus:border-cyan-555 outline-none transition"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    fetchLiveTickerData(activeUploaderMode);
                  }
                }}
              />
              <button
                type="button"
                disabled={isFetchingLive}
                onClick={() => fetchLiveTickerData(activeUploaderMode)}
                className="py-2 px-3.5 bg-cyan-600 hover:bg-cyan-500 disabled:bg-zinc-900 border border-cyan-500/10 text-white font-bold font-mono text-[9px] uppercase rounded-lg transition active:scale-95 cursor-pointer disabled:cursor-not-allowed flex items-center gap-1 shrink-0 select-none"
              >
                {isFetchingLive ? (
                  <>
                    <span className="w-2 h-2 border border-white/30 border-t-white rounded-full animate-spin"></span>
                    Querying...
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3 fill-white animate-pulse" />
                    Query API
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* QUICK CHIP FEEDERS - PERFECT ALTERNATIVE FOR PRESET SAMPLES */}
      {!uploadedFileName && (
        <div className="bg-zinc-950/40 border border-white/5 rounded-xl p-4.5 space-y-3">
          <span className="block text-[8.5px] font-bold text-zinc-400 font-mono uppercase tracking-widest text-center sm:text-left">
            ⚡ Don't have a CSV file on hand? Tap any live financial symbol to query the servers instantly!
          </span>
          <div className="flex flex-wrap gap-2 justify-center sm:justify-start">
            {[
              { symbol: "AAPL", name: "Apple Inc." },
              { symbol: "NVDA", name: "NVIDIA Corp" },
              { symbol: "GLD", name: "Gold Shares" },
              { symbol: "SPY", name: "S&P 500 Index" },
              { symbol: "EURUSD=X", name: "EUR/USD Forex" },
              { symbol: "TSLA", name: "Tesla Motors" }
            ].map((ticker) => (
              <button
                key={ticker.symbol}
                onClick={async () => {
                  setTickerInput(ticker.symbol);
                  await fetchLiveTickerDataForSymbols([ticker.symbol], activeUploaderMode);
                }}
                className="px-2.5 py-1.5 bg-[#050505] hover:bg-zinc-900 border border-white/5 hover:border-zinc-750 text-zinc-3 w-fit rounded-lg text-[10px] font-semibold font-mono flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
              >
                <span className="px-1 py-0.2 bg-zinc-900 rounded text-[8.5px] text-cyan-405 font-bold font-mono">{ticker.symbol}</span>
                <span className="text-zinc-500 font-normal font-sans">{ticker.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Diagnostics Alerts */}
      <AnimatePresence mode="wait">
        {errorMessage && (
          <motion.div
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -5 }}
            className="p-2.5 bg-rose-500/10 border border-rose-500/20 text-rose-400 text-[10px] rounded-xl flex items-center gap-2 font-medium"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="leading-tight">{errorMessage}</span>
          </motion.div>
        )}
        {successMessage && !errorMessage && (
          <motion.div
            initial={{ opacity: 0, y: -5 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -5 }}
            className="p-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-450 text-[10px] rounded-xl flex items-center gap-2 font-medium"
          >
            <CheckCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="leading-tight">{successMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MAIN RENDER GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        
        {/* Left Side: Columns Matching Wizards and spreadsheet cell views */}
        <div className="lg:col-span-5 bg-black/40 border border-white/10 p-5 rounded-xl flex flex-col justify-between space-y-4">
          
          <div className="space-y-4">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider font-mono flex items-center gap-1.5 text-left">
              <Compass className="w-4 h-4 text-emerald-400" />
              Column Alignment & Preview Workspace
            </h3>

            {/* If NO dataset is uploaded */}
            {!uploadedFileName ? (
              <div className="p-3 bg-zinc-950/80 rounded-lg border border-white/5 space-y-3 font-sans text-left">
                <div className="flex justify-between text-[10px] text-zinc-550 font-mono">
                  <span>ACTIVE MODE:</span>
                  <span className="text-cyan-405 font-bold uppercase">{activeUploaderMode} SOLVER</span>
                </div>
                <p className="text-[11px] text-white/55 leading-relaxed">
                  No spreadsheet is currently parsed into our numeric evaluation memory. Load a custom CSV file or query real-time parameters from the Yahoo Finance server.
                </p>
                <div className="space-y-1">
                  <span className="block text-[8px] font-bold text-zinc-500 uppercase tracking-widest font-mono">Accepts custom columns map:</span>
                  <div className="flex flex-wrap gap-1">
                    {templatesGuide[activeUploaderMode].headers.map((h) => (
                      <span key={h} className="px-1.5 py-0.5 bg-zinc-900 border border-white/5 rounded text-[8.5px] font-mono text-zinc-400">{h}</span>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              /* If dataset IS uploaded, render interactive columns mapper & live raw table preview */
              <div className="space-y-4 text-left">
                <div className="p-3.5 bg-zinc-950/80 rounded-xl border border-white/5 space-y-3">
                  <div className="flex items-center justify-between text-[9px] font-mono">
                    <span className="text-zinc-500 uppercase">Adjustment mappings center</span>
                    <span className="text-emerald-400 font-bold">SOLVER MODEL PIPING</span>
                  </div>
                  <p className="text-[10px] text-zinc-400 leading-normal font-sans">
                    Map which spreadsheet columns align with which solver parameter to compute exact results.
                  </p>

                  <div className="divide-y divide-white/5 space-y-2.5 pt-1">
                    {(() => {
                      const fields = 
                        activeUploaderMode === "options" ? [
                          { key: "spotPrice", label: "Spot/Asset Price (S)", required: true, tooltip: "Underlying stock price" },
                          { key: "strike", label: "Strike Price (K)", required: true, tooltip: "Option strike exercise price" },
                          { key: "volatility", label: "Volatility (%)", required: false, tooltip: "e.g., 20 or 20% or 0.2" },
                          { key: "time", label: "Time value", required: false, tooltip: "Maturity of the option in days (e.g. 30)" },
                          { key: "ir", label: "Risk-free Rate (%)", required: false, tooltip: "e.g. 4.5 or 4.5%" },
                          { key: "type", label: "Option Type Class", required: false, tooltip: "call / put style indicator" }
                        ] : activeUploaderMode === "series" ? [
                          { key: "day", label: "Time/Index Row", required: false, tooltip: "Optional step number" },
                          { key: "price", label: "Stock Close Price", required: true, tooltip: "Historical price series values" }
                        ] : [
                          { key: "ticker", label: "Asset Ticker Label", required: true, tooltip: "Asset symbol, e.g. AAPL" },
                          { key: "expectedReturn", label: "Expected Return (%)", required: true, tooltip: "Projected continuous mean returns" },
                          { key: "volatility", label: "Volatility (%)", required: true, tooltip: "Asset historic deviation standard" },
                          { key: "weight", label: "Allocation Weight (%)", required: true, tooltip: "Investment portfolio share ratio" }
                        ];

                      return fields.map((f) => (
                        <div key={f.key} className="flex items-center justify-between gap-4 text-[10px] pt-2">
                          <div className="space-y-0.5">
                            <span className="font-semibold font-mono text-zinc-300 flex items-center gap-1.5">
                              {f.label}
                              {f.required && <span className="text-zinc-550 font-bold">*</span>}
                            </span>
                            <span className="block text-[8.5px] text-zinc-550 leading-none">{f.tooltip}</span>
                          </div>
                          
                          <select
                            value={selectedMappings[f.key] ?? -1}
                            onChange={(e) => {
                              const val = parseInt(e.target.value);
                              const updated = { ...selectedMappings, [f.key]: val };
                              setSelectedMappings(updated);
                              runProcessorWithMappings(activeUploaderMode, csvRows, updated);
                            }}
                            className="bg-black hover:bg-zinc-900 border border-white/10 text-white font-mono text-[9px] rounded px-2 py-1 max-w-[150px] truncate focus:border-cyan-500 cursor-pointer outline-none transition"
                          >
                            {!f.required && (
                              <option value={-1}>-- Ignore / Default --</option>
                            )}
                            {csvHeaders.map((headerText, i) => (
                              <option key={i} value={i}>
                                {headerText} (Col #{i + 1})
                              </option>
                            ))}
                          </select>
                        </div>
                      ));
                    })()}
                  </div>
                </div>

                {/* Live Raw Seeded Spreadsheet preview tab */}
                {csvRows.length > 0 && (
                  <div className="p-3 bg-zinc-950/80 rounded-xl border border-white/5 space-y-2.5 text-left">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[9px] font-bold text-cyan-400 font-mono uppercase tracking-wider flex items-center gap-1.5">
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          Spreadsheet Preview
                        </span>
                        <span className="text-[8px] text-zinc-500 font-normal font-sans">(Click cell to edit value)</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[8.5px] text-zinc-500 font-mono">Total: {csvRows.length} rows</span>
                        <button
                          type="button"
                          onClick={handleAddRow}
                          className="px-2 py-0.5 bg-emerald-500/10 hover:bg-[#10b981]/20 border border-emerald-500/25 text-[#10b981] font-mono font-bold text-[8.5px] uppercase rounded transition active:scale-95 cursor-pointer flex items-center gap-1 select-none"
                        >
                          + Add Row
                        </button>
                      </div>
                    </div>
                    
                    <div className="overflow-x-auto border border-white/5 rounded-lg bg-black/60 max-h-[220px] overflow-y-auto">
                      <table className="w-full text-left border-collapse text-[9px] font-mono whitespace-nowrap">
                        <thead>
                          <tr className="bg-zinc-900 border-b border-white/5 text-zinc-400 font-semibold font-mono text-[8px] uppercase">
                            {csvHeaders.map((headerText, colIdx) => {
                              let mappedFieldLabel = "";
                              if (activeUploaderMode === "options") {
                                if (selectedMappings.spotPrice === colIdx) mappedFieldLabel = "Spot (S)";
                                else if (selectedMappings.strike === colIdx) mappedFieldLabel = "Strike (K)";
                                else if (selectedMappings.volatility === colIdx) mappedFieldLabel = "Vol (σ)";
                                else if (selectedMappings.time === colIdx) mappedFieldLabel = "Time (T)";
                                else if (selectedMappings.ir === colIdx) mappedFieldLabel = "Rate (r)";
                                else if (selectedMappings.type === colIdx) mappedFieldLabel = "Type";
                              } else if (activeUploaderMode === "series") {
                                if (selectedMappings.day === colIdx) mappedFieldLabel = "Time";
                                else if (selectedMappings.price === colIdx) mappedFieldLabel = "Price (S)";
                              } else if (activeUploaderMode === "portfolio") {
                                if (selectedMappings.ticker === colIdx) mappedFieldLabel = "Ticker";
                                else if (selectedMappings.expectedReturn === colIdx) mappedFieldLabel = "Return";
                                else if (selectedMappings.volatility === colIdx) mappedFieldLabel = "Vol";
                                {if (selectedMappings.weight === colIdx) mappedFieldLabel = "Weight";}
                              }

                              return (
                                <th key={colIdx} className="py-2 px-2.5 border-r border-white/5 text-[8.5px]">
                                  <span className="block truncate max-w-[100px]" title={headerText}>{headerText}</span>
                                  {mappedFieldLabel && (
                                    <span className="block text-[7.5px] mt-0.5 text-cyan-400 font-bold tracking-tight lowercase bg-cyan-400/10 px-1 py-0.2 rounded w-fit">
                                      → {mappedFieldLabel}
                                    </span>
                                  )}
                                </th>
                              );
                            })}
                            <th className="py-2 px-2 text-center text-zinc-500 text-[8.5px]">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5 bg-black/35">
                          {csvRows.map((row, rowIdx) => (
                            <tr key={rowIdx} className="hover:bg-white/[0.02] group">
                              {csvHeaders.map((_, colIdx) => {
                                const isEditing = editingCell?.rowIdx === rowIdx && editingCell?.colIdx === colIdx;
                                return isEditing ? (
                                  <td key={colIdx} className="p-1 border-r border-white/5">
                                    <input
                                      type="text"
                                      value={editingValue}
                                      onChange={(e) => setEditingValue(e.target.value)}
                                      onBlur={() => handleCellSave(rowIdx, colIdx, editingValue)}
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                          handleCellSave(rowIdx, colIdx, editingValue);
                                        } else if (e.key === "Escape") {
                                          setEditingCell(null);
                                        }
                                      }}
                                      className="w-full bg-[#050505] border border-cyan-500 text-white font-mono text-[9px] px-1.5 py-0.5 rounded outline-none"
                                      autoFocus
                                    />
                                  </td>
                                ) : (
                                  <td 
                                    key={colIdx} 
                                    onClick={() => {
                                      setEditingCell({ rowIdx, colIdx });
                                      setEditingValue(row[colIdx] || "");
                                    }}
                                    className="py-1.5 px-2.5 text-white/70 border-r border-white/5 truncate max-w-[100px] cursor-pointer hover:bg-white/5 hover:text-white"
                                    title="Click to edit value inline"
                                  >
                                    {row[colIdx] !== undefined ? row[colIdx] : <span className="text-zinc-650">-</span>}
                                  </td>
                                );
                              })}
                              <td className="py-1 px-2 text-center text-[9px]">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveRow(rowIdx)}
                                  className="p-1 bg-rose-500/10 group-hover:bg-rose-500/25 hover:!bg-rose-550/40 text-[#f43f5e] border border-rose-500/10 hover:border-rose-500/20 rounded transition cursor-pointer"
                                  title="Delete this row"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="text-[9px] text-zinc-500 italic font-mono pt-2 text-left">
            Pipeline coordinates computed server-side
          </div>

        </div>

        {/* Right Side: Render calculations models */}
        <div className="lg:col-span-7 bg-black/40 border border-white/10 p-5 rounded-xl flex flex-col justify-center min-h-[350px]">
          
          <AnimatePresence mode="wait">
            
            {/* If NO dataset is uploaded */}
            {!uploadedFileName && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="text-center py-10 space-y-3.5 flex flex-col items-center justify-center my-auto"
              >
                <div className="p-4 bg-zinc-900/60 border border-white/5 rounded-full text-zinc-600">
                  <FileText className="w-10 h-10" />
                </div>
                <div className="space-y-1.5 max-w-sm">
                  <h4 className="text-xs font-bold font-mono text-zinc-400 uppercase tracking-widest">No Active Data Stream</h4>
                  <p className="text-[10.5px] text-zinc-500 leading-relaxed font-sans font-normal">
                    Please upload your custom spreadsheet file or tap a live Yahoo Finance symbol below to fetch parameter metrics directly from the server.
                  </p>
                </div>
                
                <div className="flex gap-2">
                  <button
                    onClick={async () => {
                      setTickerInput("AAPL");
                      await fetchLiveTickerDataForSymbols(["AAPL"], activeUploaderMode);
                    }}
                    className="py-1.5 px-3 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/25 text-cyan-400 font-bold font-mono text-[9.5px] rounded transition active:scale-95 cursor-pointer flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                    Fetch Live AAPL data
                  </button>
                  <button
                    onClick={async () => {
                      setTickerInput("NVDA");
                      await fetchLiveTickerDataForSymbols(["NVDA"], activeUploaderMode);
                    }}
                    className="py-1.5 px-3 bg-emerald-500/10 hover:bg-[#10b981]/20 border border-emerald-500/25 text-[#10b981] font-bold font-mono text-[9.5px] rounded transition active:scale-95 cursor-pointer flex items-center gap-1.5"
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    Query Live NVDA data
                  </button>
                </div>
              </motion.div>
            )}

            {/* Output Panel 1: Solved Options sheet */}
            {uploadedFileName && activeUploaderMode === "options" && solvedOptions && (
              <motion.div
                key="options-solved"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="space-y-5"
              >
                {/* Solved title row */}
                <div className="flex justify-between items-center bg-[#070707] p-2.5 rounded-lg border border-white/5">
                  <div className="space-y-0.5">
                    <span className="text-[9px] text-emerald-450 font-bold font-mono uppercase">Calculated Option Chain Matrix</span>
                    <h4 className="text-xs font-extrabold text-white font-mono">{solvedOptions.length} Derivatives Contracts Solved</h4>
                  </div>
                  <button
                    onClick={downloadSolvedCSV}
                    className="flex items-center gap-1.5 py-1 px-2.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 rounded font-mono text-[10px] uppercase font-bold transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export as Solved CSV
                  </button>
                </div>

                {/* Core table summary */}
                <div className="overflow-x-auto border border-white/5 rounded-xl bg-[#030303]">
                  <table className="w-full text-left border-collapse text-[10px] font-mono">
                    <thead>
                      <tr className="bg-zinc-900/60 border-b border-white/5 text-zinc-400 text-[9px] uppercase tracking-wider font-semibold">
                        <th className="py-2.5 px-3">Type</th>
                        <th className="py-2.5 px-3 text-right">Spot vs Strike</th>
                        <th className="py-2.5 px-3 text-right">BSM Price</th>
                        <th className="py-2.5 px-3 text-right">Delta (Δ)</th>
                        <th className="py-2.5 px-3 text-right">Gamma (Γ)</th>
                        <th className="py-2.5 px-3 text-right">Theta (θ/d)</th>
                        <th className="py-2.5 px-3 text-right">Vega (ν/1%)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {solvedOptions.map((opt, i) => (
                        <tr key={i} className="hover:bg-white/[0.02] transition">
                          <td className="py-2 px-3 font-bold">
                            <span className={`px-1.5 py-0.5 rounded text-[8px] uppercase ${
                              opt.optionType === "call" ? "bg-emerald-500/10 text-emerald-450" : "bg-rose-500/10 text-rose-455"
                            }`}>
                              {opt.optionType}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right">
                            ${opt.spotPrice.toFixed(1)} / <span className="text-zinc-500">${opt.strike.toFixed(1)}</span>
                          </td>
                          <td className="py-2 px-3 text-right text-cyan-400 font-bold">
                            ${opt.selectedPrice.toFixed(3)}
                          </td>
                          <td className={`py-2 px-3 text-right font-semibold ${
                            opt.selectedDelta > 0 ? "text-emerald-400" : "text-rose-400"
                          }`}>
                            {opt.selectedDelta.toFixed(3)}
                          </td>
                          <td className="py-2 px-3 text-right text-white/75">{opt.selectedGamma.toFixed(4)}</td>
                          <td className="py-2 px-3 text-right text-rose-400">{opt.selectedTheta.toFixed(4)}</td>
                          <td className="py-2 px-3 text-right text-white/60">{opt.greeks.call.vega.toFixed(4)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-2 gap-3.5 p-3.5 bg-white/[0.01] rounded-xl border border-white/5 text-[10px] font-sans">
                  <div className="space-y-1">
                    <span className="text-white/40 block">Portfolio Greeks Neutralization:</span>
                    <p className="text-white/70 leading-relaxed font-normal">
                      Net Delta Exposure: <span className="font-mono text-cyan-400 font-semibold">{solvedOptions.reduce((sum, o) => sum + o.selectedDelta, 0).toFixed(2)}</span>
                    </p>
                  </div>
                  <div className="space-y-1 text-right">
                    <span className="text-white/40 block">Total Implied Vol Level:</span>
                    <p className="text-white/70 leading-relaxed font-normal">
                      Range: <span className="font-mono text-cyan-400 font-semibold">{Math.min(...solvedOptions.map(o => o.volatilityPercent))}% - {Math.max(...solvedOptions.map(o => o.volatilityPercent))}%</span>
                    </p>
                  </div>
                </div>

              </motion.div>
            )}

            {/* Output Panel 2: Historical series stats & simulation paths */}
            {uploadedFileName && activeUploaderMode === "series" && solvedPathsState && (
              <motion.div
                key="series-solved"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="space-y-5"
              >
                {/* Stats recap row */}
                <div className="grid grid-cols-3 gap-2 text-center bg-[#070707] p-3 rounded-lg border border-white/5">
                  <div>
                    <span className="text-[8px] text-zinc-500 uppercase font-mono block">Computed Drift (Mean)</span>
                    <span className="text-xs font-mono font-bold text-emerald-400">{(solvedPathsState.drift * 100).toFixed(2)}%</span>
                  </div>
                  <div>
                    <span className="text-[8px] text-zinc-500 uppercase font-mono block">Ann. Volatility (σ)</span>
                    <span className="text-xs font-mono font-bold text-cyan-400">{(solvedPathsState.volatility * 100).toFixed(2)}%</span>
                  </div>
                  <div>
                    <span className="text-[8px] text-zinc-500 uppercase font-mono block">Continuous Period</span>
                    <span className="text-xs font-mono font-bold text-white">{solvedPathsState.originalPrices.length} Daily Steps</span>
                  </div>
                </div>

                {/* Simulation Plotting chart */}
                <div className="h-44 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={solvedPathsState.simulation.timeSlots.map((time: number, idx: number) => {
                        // Gather terminal values distributions across step indices
                        const values = solvedPathsState.simulation.paths.map((p: any) => p[idx]);
                        const average = values.reduce((sum: number, v: number) => sum + v, 0) / values.length;
                        const sorted = [...values].sort((a, b) => a - b);
                        const p5 = sorted[Math.floor(sorted.length * 0.05)];
                        const p95 = sorted[Math.floor(sorted.length * 0.95)];

                        return {
                          step: idx,
                          p5,
                          average,
                          p95
                        };
                      })}
                    >
                      <defs>
                        <linearGradient id="greeksGbmGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.15}/>
                          <stop offset="95%" stopColor="#06b6d4" stopOpacity={0}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.02)" vertical={false} />
                      <XAxis dataKey="step" tick={{ fill: "rgba(255,255,255,0.3)", fontSize: 8 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: "rgba(255,255,255,0.3)", fontSize: 8 }} axisLine={false} tickLine={false} domain={["auto", "auto"]} />
                      <ChartTooltip
                        contentStyle={{
                          backgroundColor: "#0d0d0d",
                          border: "1px solid rgba(255,255,255,0.1)",
                          borderRadius: "8px",
                          fontSize: "10px"
                        }}
                      />
                      <Area type="monotone" dataKey="p95" stroke="rgba(6, 182, 212, 0.4)" fill="url(#greeksGbmGrad)" strokeDasharray="3 3" name="95th percentile ITM" />
                      <Area type="monotone" dataKey="average" stroke="#10b981" fill="none" strokeWidth={1.5} name="Expected Geometric Pathway" />
                      <Area type="monotone" dataKey="p5" stroke="rgba(244, 63, 94, 0.4)" fill="none" strokeDasharray="3 3" name="5th percentile (Tail Risk)" />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                {/* Simulated Metrics explanation */}
                <div className="p-3 bg-zinc-900/40 rounded-xl border border-white/5 space-y-2 text-[10.5px] font-sans">
                  <h5 className="font-bold text-white flex items-center gap-1 font-mono uppercase text-[9.5px]">
                    <BarChart2 className="w-3.5 h-3.5 text-cyan-400" />
                    GBM Solved Path Projection & VaR Rate
                  </h5>
                  <p className="text-white/50 leading-relaxed font-normal">
                    Initial Stock Price: <span className="font-mono text-white font-semibold">${solvedPathsState.startPrice.toFixed(2)}</span>. Model projects terminal average target price of{" "}
                    <span className="font-mono text-emerald-400 font-semibold">${solvedPathsState.simulation.expectedTerminal.toFixed(2)}</span> over 30 calendar days. 
                  </p>
                  <div className="p-2.5 bg-black/60 rounded border border-white/5 font-mono text-[9px] text-[#f43f5e] flex justify-between items-center">
                    <span>95% Expected tail loss value (Value-at-Risk):</span>
                    <span className="font-bold">-${(Math.max(0, solvedPathsState.startPrice - solvedPathsState.simulation.terminalValues.sort((a,b)=>a-b)[Math.floor(solvedPathsState.simulation.paths.length * 0.05)]) / solvedPathsState.startPrice * 100).toFixed(1)}%</span>
                  </div>
                </div>

              </motion.div>
            )}

            {/* Output Panel 3: Portfolio MPT stats & stress metrics */}
            {uploadedFileName && activeUploaderMode === "portfolio" && solvedPortfolio && (
              <motion.div
                key="portfolio-solved"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="space-y-5"
              >
                {/* User mix vs Max Sharpe comparison stats */}
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  <div className="bg-[#050505] p-2.5 rounded-lg border border-white/5">
                    <span className="text-[8px] text-zinc-500 uppercase font-mono block">Portfolio Return</span>
                    <span className="text-xs font-mono font-bold text-white">{(solvedPortfolio.stats.expectedReturn * 100).toFixed(2)}%</span>
                  </div>
                  <div className="bg-[#050505] p-2.5 rounded-lg border border-white/5">
                    <span className="text-[8px] text-zinc-500 uppercase font-mono block">Portfolio Volatility</span>
                    <span className="text-xs font-mono font-bold text-cyan-400">{(solvedPortfolio.stats.volatility * 100).toFixed(2)}%</span>
                  </div>
                  <div className="bg-[#050505] p-2.5 rounded-lg border border-white/5">
                    <span className="text-[8px] text-zinc-500 uppercase font-mono block">Sharpe Portfolio</span>
                    <span className="text-xs font-mono font-bold text-emerald-400">{solvedPortfolio.stats.sharpeRatio.toFixed(3)}</span>
                  </div>
                </div>

                {/* Compare Portfolio weights vs optimal weights layout */}
                <div className="space-y-1/2">
                  <div className="flex justify-between items-center">
                    <span className="text-[9px] font-bold text-white/40 uppercase tracking-widest font-mono">Portfolio Allocations Weights</span>
                    <button
                      onClick={downloadSolvedCSV}
                      className="text-[9.5px] font-bold text-cyan-400 font-mono hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3" /> Exporter metrics table
                    </button>
                  </div>
                  <div className="space-y-1.5 p-3.5 bg-[#030303] border border-white/5 rounded-xl">
                    {solvedPortfolio.assets.map((asset, i) => (
                      <div key={i} className="flex items-center justify-between text-[10.5px] font-mono">
                        <div className="flex items-center gap-1.5 w-24">
                          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: asset.color }}></span>
                          <span className="font-bold text-white">{asset.ticker}</span>
                        </div>
                        <div className="flex-1 mx-2.5 bg-zinc-900 border border-white/10 rounded-full h-1.5 relative overflow-hidden">
                          <div className="h-full bg-cyan-400 rounded-full" style={{ width: `${asset.weight * 100}%` }}></div>
                        </div>
                        <span className="text-white/60 text-right w-12">{(asset.weight * 100).toFixed(1)}%</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Stress Testing Trigger section on custom portfolio */}
                <div className="space-y-2">
                  <span className="text-[9px] font-bold text-rose-400 uppercase tracking-widest font-mono block">Run Macro Scenario Stress Test On Uploaded Assets</span>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      onClick={() => applyMacroShock("crash")}
                      className="py-1.5 px-2 bg-rose-500/[0.04] hover:bg-rose-500/10 border border-rose-500/10 hover:border-rose-500/20 text-rose-450 font-bold font-mono text-[9px] rounded-lg transition active:scale-95 cursor-pointer"
                    >
                      Crisis Squeeze
                    </button>
                    <button
                      onClick={() => applyMacroShock("inflation")}
                      className="py-1.5 px-2 bg-amber-500/[0.04] hover:bg-amber-500/10 border border-amber-500/10 hover:border-amber-500/20 text-amber-500 font-bold font-mono text-[9px] rounded-lg transition active:scale-95 cursor-pointer"
                    >
                      Stagflation Shock
                    </button>
                    <button
                      onClick={() => applyMacroShock("rally")}
                      className="py-1.5 px-2 bg-emerald-500/[0.04] hover:bg-emerald-500/10 border border-emerald-500/10 hover:border-emerald-500/20 text-emerald-400 font-bold font-mono text-[9px] rounded-lg transition active:scale-95 cursor-pointer"
                    >
                      Liquidity Rally
                    </button>
                  </div>
                  
                  {/* Stressed results view */}
                  <AnimatePresence>
                    {solvedPortfolio.stressedScenario && solvedPortfolio.stressedStats && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        className="p-3 bg-rose-950/15 border border-rose-500/15 rounded-xl space-y-1.5"
                      >
                        <div className="flex justify-between items-center text-[9px] font-mono">
                          <span className="text-rose-400 font-bold uppercase">STRESSED OUTCOME: {solvedPortfolio.stressedScenario}</span>
                          <button 
                            onClick={() => setSolvedPortfolio(prev => prev ? { ...prev, stressedScenario: null, stressedStats: null } : null)}
                            className="text-white/40 hover:text-white"
                          >
                            RESET
                          </button>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center text-[10px] font-mono">
                          <div>
                            <span className="text-[8px] text-zinc-500 uppercase block">Expected Yield</span>
                            <span className={`font-bold ${solvedPortfolio.stressedStats.expectedReturn < 0 ? "text-rose-400" : "text-emerald-400"}`}>
                              {(solvedPortfolio.stressedStats.expectedReturn * 100).toFixed(2)}%
                            </span>
                          </div>
                          <div>
                            <span className="text-[8px] text-zinc-500 uppercase block">Implied Vol (Risk)</span>
                            <span className="font-bold text-cyan-400">
                              {(solvedPortfolio.stressedStats.volatility * 100).toFixed(2)}%
                            </span>
                          </div>
                          <div>
                            <span className="text-[8px] text-zinc-500 uppercase block">Risk Efficiency</span>
                            <span className="font-bold text-rose-450 border-b border-rose-550/10">
                              {solvedPortfolio.stressedStats.sharpeRatio.toFixed(3)}
                            </span>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

              </motion.div>
            )}

          </AnimatePresence>

        </div>

      </div>

    </div>
  );
}
