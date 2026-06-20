/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo, useEffect } from "react";
import { PortfolioAsset } from "../types";
import { getPortfolioStats, generatePortfolioCloud, CORRELATION_MATRIX } from "../utils/quant";
import { Info, HelpCircle, RefreshCw, Download, Zap, Search, Check, FileDown, Coins, Compass, Sparkles, Activity, ShieldAlert } from "lucide-react";
import { jsPDF } from "jspdf";
import PortfolioDashboard from "./PortfolioDashboard";
import CorrelationHeatmap from "./CorrelationHeatmap";
import PortfolioBacktester from "./PortfolioBacktester";
import PortfolioRebalancer from "./PortfolioRebalancer";
import PortfolioRiskMetrics from "./PortfolioRiskMetrics";
import PortfolioStressTest from "./PortfolioStressTest";
import WhatIfSimulator from "./WhatIfSimulator";
import PortfolioPerformanceAttribution from "./PortfolioPerformanceAttribution";
import PortfolioHeatmap from "./PortfolioHeatmap";
import { Tooltip, FinancialDefinitions } from "./Tooltip";

// Helper: Inverse standard normal cumulative distribution function
export const normalInversePdf = (p: number): number => {
  if (p <= 0.0001) return -4.0;
  if (p >= 0.9999) return 4.0;
  const c0 = 2.515517;
  const c1 = 0.802853;
  const c2 = 0.010328;
  const d1 = 1.432788;
  const d2 = 0.189269;
  const d3 = 0.001308;
  const q = p < 0.5 ? p : 1.0 - p;
  const t = Math.sqrt(-2.0 * Math.log(q));
  const num = c0 + c1 * t + c2 * t * t;
  const den = 1.0 + d1 * t + d2 * t * t + d3 * t * t * t;
  const xp = t - num / den;
  return p < 0.5 ? -xp : xp;
};

// Helper: Standard Normal Probability Density Function
export const normalPDFValue = (x: number): number => {
  return (1 / Math.sqrt(2 * Math.PI)) * Math.exp(-0.5 * x * x);
};

// Helper to calculate daily/weekly/monthly/annual VaR & CVaR (percentage)
export const calcVaRRate = (expectedReturn: number, volatility: number, alpha: number, days: number): { varRate: number; cvarRate: number } => {
  const timeRatio = days / 252;
  const scaledRet = expectedReturn * timeRatio;
  const scaledVol = volatility * Math.sqrt(timeRatio);
  const z = normalInversePdf(alpha);
  
  const varR = (z * scaledVol) - scaledRet;
  
  const pdfVal = normalPDFValue(z);
  const denominator = 1 - alpha;
  const cvarR = scaledVol * (pdfVal / denominator) - scaledRet;

  return {
    varRate: Math.max(0, varR * 100),
    cvarRate: Math.max(0, cvarR * 100)
  };
};

export default function PortfolioOptimizer() {
  // Preset Asset Configurations (enriched with real financial market proxy tickers)
  const initialAssets: PortfolioAsset[] = [
    { id: "tech", name: "Tech Equities", expectedReturn: 0.12, volatility: 0.22, weight: 25, color: "#10b981", ticker: "QQQ" }, // Green
    { id: "bonds", name: "Govt Bonds", expectedReturn: 0.05, volatility: 0.07, weight: 25, color: "#3b82f6", ticker: "TLT" }, // Blue
    { id: "gold", name: "Gold Commodity", expectedReturn: 0.07, volatility: 0.12, weight: 25, color: "#eab308", ticker: "GLD" }, // Yellow
    { id: "crypto", name: "Crypto Alt", expectedReturn: 0.22, volatility: 0.55, weight: 25, color: "#a855f7", ticker: "BTC-USD" }, // Purple
  ];

  const [assets, setAssets] = useState<PortfolioAsset[]>(initialAssets);
  const [seedCloud, setSeedCloud] = useState(1); // Refresh random portfolios cloud
  const [correlationTrigger, setCorrelationTrigger] = useState(0); // Trigger MPT updates on correlation adjustments
  const [activeMptSubTab, setActiveMptSubTab] = useState<"dashboard" | "sandbox" | "heatmaps" | "historical" | "risk">("dashboard");

  // Local state for market data sync status
  const [fetchingTickerId, setFetchingTickerId] = useState<string | null>(null);
  const [globalFetching, setGlobalFetching] = useState<boolean>(false);
  const [optimizerError, setOptimizerError] = useState<string | null>(null);

  // Market Sentiment Index State
  const [marketSentiment, setMarketSentiment] = useState<{
    value: number;
    classification: string;
    provider: string;
    timestamp: string;
  } | null>(null);
  const [fetchingSentiment, setFetchingSentiment] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    const fetchSentiment = async () => {
      setFetchingSentiment(true);
      try {
        const resp = await fetch("/api/market-sentiment");
        if (resp.ok && active) {
          const data = await resp.json();
          setMarketSentiment(data);
        }
      } catch (err) {
        console.error("Failed to load sentiment meter:", err);
      } finally {
        if (active) {
          setFetchingSentiment(false);
        }
      }
    };
    fetchSentiment();
    return () => {
      active = false;
    };
  }, []);

  const handleTickerChange = (id: string, code: string) => {
    setAssets((prev) =>
      prev.map((asset) => (asset.id === id ? { ...asset, ticker: code.toUpperCase() } : asset))
    );
  };

  const handleFetchAssetTicker = async (id: string, tickerSymbol: string) => {
    if (!tickerSymbol || !tickerSymbol.trim()) return;
    setFetchingTickerId(id);
    setOptimizerError(null);
    try {
      const resp = await fetch(`/api/ticker-data?ticker=${encodeURIComponent(tickerSymbol.trim())}`);
      if (!resp.ok) {
        const errJson = await resp.json().catch(() => ({}));
        throw new Error(errJson.error || `HTTP ${resp.status}`);
      }
      const data = await resp.json();
      setAssets((prev) =>
         prev.map((asset) =>
           asset.id === id
             ? {
                 ...asset,
                 expectedReturn: data.expectedReturn,
                 volatility: data.volatility,
               }
             : asset
         )
      );
    } catch (err: any) {
      console.error(err);
      setOptimizerError(`Ticker ${tickerSymbol.toUpperCase()} sync failed: ${err.message}`);
    } finally {
      setFetchingTickerId(null);
    }
  };

  const handleSyncAllTickers = async () => {
    setGlobalFetching(true);
    setOptimizerError(null);
    try {
      for (const asset of assets) {
        if (!asset.ticker || !asset.ticker.trim()) continue;
        try {
          const resp = await fetch(`/api/ticker-data?ticker=${encodeURIComponent(asset.ticker.trim())}`);
          if (!resp.ok) continue;
          const data = await resp.json();
          setAssets((prev) =>
            prev.map((item) =>
              item.id === asset.id
                ? {
                    ...item,
                    expectedReturn: data.expectedReturn,
                    volatility: data.volatility,
                  }
                : item
            )
          );
        } catch (e) {
          console.error(`Individual ticker fetch fail: ${asset.ticker}`, e);
        }
      }
    } catch (err: any) {
      console.error(err);
      setOptimizerError("Failed to sync one or more tickers. Please ensure symbols are valid.");
    } finally {
      setGlobalFetching(false);
    }
  };

  // Normalization helper
  // Shows final physical percentage weights summing to 100%
  const totalWeightInput = useMemo(() => {
    return assets.reduce((a, b) => a + b.weight, 0) || 1;
  }, [assets]);

  const normalizedAssets = useMemo(() => {
    return assets.map(asset => ({
      ...asset,
      normalizedWeight: (asset.weight / totalWeightInput) * 100
    }));
  }, [assets, totalWeightInput]);

  // Current portfolio stats
  const currentStats = useMemo(() => {
    return getPortfolioStats(assets);
  }, [assets, correlationTrigger]);

  // Modern Portfolio Theory Cloud Simulation
  const mptData = useMemo(() => {
    return generatePortfolioCloud(assets);
    // Recalculates if assets factors change or if they force-regenerate cloud
  }, [seedCloud, correlationTrigger]);

  // Handle Asset slider parameters (modifies returns or asset weight allocations)
  const handleWeightChange = (id: string, newWeight: number) => {
    setAssets(prev =>
      prev.map(asset => (asset.id === id ? { ...asset, weight: newWeight } : asset))
    );
  };

  const handleReturnChange = (id: string, val: number) => {
    setAssets(prev =>
      prev.map(asset => (asset.id === id ? { ...asset, expectedReturn: val } : asset))
    );
  };

  const handleVolChange = (id: string, val: number) => {
    setAssets(prev =>
      prev.map(asset => (asset.id === id ? { ...asset, volatility: val } : asset))
    );
  };

  const handleApplySimulatedWeights = (newWeights: { [id: string]: number }) => {
    setAssets(prev =>
      prev.map(asset => {
        if (newWeights[asset.id] !== undefined) {
          return {
            ...asset,
            weight: newWeights[asset.id]
          };
        }
        return asset;
      })
    );
  };

  // Re-run randomized portfolios
  const handleRegenCloud = () => {
    setSeedCloud(prev => prev + 1);
  };

  // Export current & optimized weights to a CSV file
  const handleExportCSV = () => {
    const headers = ["Asset ID", "Asset Name", "Current Weight (%)", "Optimized Weight (%)", "Expected Return (%)", "Volatility (%)"];
    
    const rows = assets.map((asset, idx) => {
      const currentWeight = normalizedAssets[idx]?.normalizedWeight || 0;
      const optimizedWeight = mptData.maxSharpePoint?.weights
        ? mptData.maxSharpePoint.weights[idx] * 100
        : 0;
      return [
        asset.id,
        asset.name,
        currentWeight.toFixed(2),
        optimizedWeight.toFixed(2),
        (asset.expectedReturn * 100).toFixed(2),
        (asset.volatility * 100).toFixed(2)
      ];
    });

    let csvContent = "";
    csvContent += headers.join(",") + "\n";
    rows.forEach(row => {
      csvContent += row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",") + "\n";
    });

    // Append summary statistics
    csvContent += "\n";
    csvContent += "Portfolio Summary Metrics,Current Portfolio,Optimized Portfolio (Max Sharpe)\n";
    
    const curRet = (currentStats.expectedReturn * 100).toFixed(2) + "%";
    const optRet = mptData.maxSharpePoint ? (mptData.maxSharpePoint.expectedReturn * 100).toFixed(2) + "%" : "N/A";
    csvContent += `Expected Return,${curRet},${optRet}\n`;

    const curVol = (currentStats.volatility * 100).toFixed(2) + "%";
    const optVol = mptData.maxSharpePoint ? (mptData.maxSharpePoint.volatility * 100).toFixed(2) + "%" : "N/A";
    csvContent += `Portfolio Volatility,${curVol},${optVol}\n`;

    const curSharpe = currentStats.sharpeRatio.toFixed(3);
    const optSharpe = mptData.maxSharpePoint ? mptData.maxSharpePoint.sharpeRatio.toFixed(3) : "N/A";
    csvContent += `Sharpe Ratio,${curSharpe},${optSharpe}\n`;

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", "optimized_portfolio_weights.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Generates and downloads a highly styled PDF portfolio performance & downside risk report
  const handleExportPDF = () => {
    window.print();
    return;
    const doc = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4"
    });

    // PAGE 1: EXECUTIVE BRIEFING
    // ===========================

    // Draw header box
    doc.setFillColor(15, 23, 42); // slate-900
    doc.rect(15, 15, 180, 26, "F");

    // Draw title inside header
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.setTextColor(255, 255, 255);
    doc.text("ODINVEST PORTFOLIO REPORT", 21, 23.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(164, 229, 224); // light turquoise
    doc.text("Modern Portfolio Theory (MPT) Optimization & Downside Risk Profile", 21, 31);

    // Decorative accent border
    doc.setFillColor(16, 185, 129); // emerald-500
    doc.rect(15, 41, 180, 1.5, "F");

    // Audit Metadata Box
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(250, 250, 250);
    doc.rect(15, 47, 180, 27, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text("REPORT ANALYSIS METADATA", 20, 52.5);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`Prepared For: wasifathar@gmail.com`, 20, 58.5);
    doc.text(`Academic Workspace ID: fb896be8-70a4-40ec-834e-2812033241a5`, 20, 64.5);
    doc.text(`Analysis Timestamp: 2026-06-19 05:20:11 (UTC-07:00)`, 108, 58.5);
    doc.text(`Engine Status: Modern Portfolio Theory Synced`, 108, 64.5);

    // Section 1: Asset allocations
    let y = 85;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("1. CUSTOM ALLOCATION WEIGHTS & RISK COEFFICIENTS", 15, y);

    y += 1.5;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.4);
    doc.line(15, y, 195, y);

    // Asset Table Headers
    y += 6.5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text("Asset Class Name", 18, y);
    doc.text("Ticker", 64, y);
    doc.text("Current Weight", 90, y, { align: "right" });
    doc.text("Exp. Return", 118, y, { align: "right" });
    doc.text("Volatility (StdDev)", 148, y, { align: "right" });
    doc.text("Optimal weight (Sharpe)", 192, y, { align: "right" });

    y += 2.5;
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.2);
    doc.line(15, y, 195, y);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);

    assets.forEach((asset, idx) => {
      y += 6.5;
      
      const currentW = normalizedAssets[idx]?.normalizedWeight || 0;
      const optimizedW = mptData.maxSharpePoint?.weights
        ? mptData.maxSharpePoint.weights[idx] * 100
        : 0;

      // Asset Name
      doc.setFont("helvetica", "bold");
      doc.text(asset.name, 18, y);
      
      // Ticker symbol
      doc.setFont("helvetica", "normal");
      doc.text(asset.ticker || "N/A", 64, y);
      
      // Weight
      doc.text(`${currentW.toFixed(1)}%`, 90, y, { align: "right" });
      
      // Exp Return
      doc.text(`${(asset.expectedReturn * 100).toFixed(1)}%`, 118, y, { align: "right" });
      
      // Volatility
      doc.text(`${(asset.volatility * 100).toFixed(1)}%`, 148, y, { align: "right" });
      
      // MPT Optimal
      doc.setFont("helvetica", "bold");
      doc.setTextColor(8, 145, 178); // cyan dark
      doc.text(`${optimizedW.toFixed(1)}%`, 192, y, { align: "right" });
      
      doc.setTextColor(51, 65, 85);

      // line
      y += 2;
      doc.setDrawColor(241, 245, 249);
      doc.line(15, y, 195, y);
    });

    // Section 2: Portfolio Aggregations
    y += 12;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("2. AGGREGATE ALLOCATION PERFORMANCE SNAPSHOT", 15, y);

    y += 1.5;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.4);
    doc.line(15, y, 195, y);

    y += 5;
    
    // Left Box - Your Current Mix
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(250, 250, 251);
    doc.rect(15, y, 86, 38, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text("YOUR PORTFOLIO MIX", 20, y + 6);
    
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Expected Annual Return:`, 20, y + 14);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 41, 59);
    doc.text(`${(currentStats.expectedReturn * 100).toFixed(2)}%`, 95, y + 14, { align: "right" });

    doc.setFont("helvetica", "normal");
    doc.setTextColor(100, 116, 139);
    doc.text(`Combined Annual Volatility:`, 20, y + 21);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 41, 59);
    doc.text(`${(currentStats.volatility * 100).toFixed(2)}%`, 95, y + 21, { align: "right" });

    doc.setFont("helvetica", "normal");
    doc.setTextColor(100, 116, 139);
    doc.text(`Portfolio Sharpe Ratio:`, 20, y + 28);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(244, 63, 94); // coral red
    doc.text(`${currentStats.sharpeRatio.toFixed(3)}`, 95, y + 28, { align: "right" });

    // Right Box - MPT Optimal
    doc.setDrawColor(6, 182, 212); // cyan accent
    doc.setFillColor(240, 253, 250); // cyan tint
    doc.rect(109, y, 86, 38, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9.5);
    doc.setTextColor(8, 145, 178);
    doc.text("MPT OPTIMAL MIX (MAX SHARPE)", 114, y + 6);

    const targetOptRet = mptData.maxSharpePoint ? (mptData.maxSharpePoint.expectedReturn * 100).toFixed(2) + "%" : "N/A";
    const targetOptVol = mptData.maxSharpePoint ? (mptData.maxSharpePoint.volatility * 100).toFixed(2) + "%" : "N/A";
    const targetOptSharpe = mptData.maxSharpePoint ? mptData.maxSharpePoint.sharpeRatio.toFixed(3) : "N/A";

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(8, 145, 178);
    doc.text(`Expected Annual Return:`, 114, y + 14);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text(targetOptRet, 189, y + 14, { align: "right" });

    doc.setFont("helvetica", "normal");
    doc.setTextColor(8, 145, 178);
    doc.text(`Combined Annual Volatility:`, 114, y + 21);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(15, 23, 42);
    doc.text(targetOptVol, 189, y + 21, { align: "right" });

    doc.setFont("helvetica", "normal");
    doc.setTextColor(8, 145, 178);
    doc.text(`Portfolio Sharpe Ratio:`, 114, y + 28);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(13, 148, 136); // teal/emerald
    doc.text(targetOptSharpe, 189, y + 28, { align: "right" });

    y += 45;
    doc.setFont("helvetica", "oblique");
    doc.setFontSize(8);
    doc.setTextColor(120, 130, 145);
    doc.text("*Note: Portfolio Sharpe ratios assume an annualized Risk-Free index rate of 4.0% based on recent academic benchmarks. The Optimal Mix models a synthetic portfolio that locates the tangency point of the Efficient Frontier, producing maximum expected risk-adjusted return.", 15, y, { maxWidth: 180 });

    // Footer on page 1
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text("Odinvest Workspace • Generated on 2026-06-19 • Page 1 of 2", 105, 285, { align: "center" });

    // PAGE 2: DETAILED QUANTITATIVE ASSESSMENTS
    // ===========================================
    doc.addPage();

    // Minor header
    doc.setFillColor(15, 23, 42);
    doc.rect(15, 15, 180, 8, "F");
    
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(255, 255, 255);
    doc.text("ODINVEST DETAILED QUANTITATIVE RISK & CORRELATION ASSESSMENTS", 105, 20.2, { align: "center" });

    // Section 3: Downside Tail Risk
    y = 31;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("3. PARAMETRIC DOWNSIDE MARKET RISK & TAIL EXPOSURES", 15, y);

    y += 1.5;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.4);
    doc.line(15, y, 195, y);

    y += 5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text("Downside risk metrics quantify potential drawdowns under high-volatility scenarios. The comparison table below details maximum target loss thresholds (Value-at-Risk - VaR) and Average Expected Shortfall size (Conditional VaR - CVaR) on a nominal account baseline of $10,000 USD at a 95% confidence level across diverse holding period horizons.", 15, y, { maxWidth: 180 });

    // Table Headers
    y += 16;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(30, 41, 59);
    doc.text("Holding Horizon", 18, y);
    doc.text("Current VaR (%)", 60, y, { align: "right" });
    doc.text("Current CVaR (%)", 94, y, { align: "right" });
    doc.text("Optimal VaR (95%)", 136, y, { align: "right" });
    doc.text("Optimal CVaR (95%)", 188, y, { align: "right" });

    y += 2;
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(15, y, 195, y);

    const customAlpha = 0.95;
    const reportHorizons = [
      { label: "1-Day (Daily Horizon)", days: 1 },
      { label: "5-Day (Weekly Horizon)", days: 5 },
      { label: "21-Day (Monthly Horizon)", days: 21 },
      { label: "252-Day (Annual Horizon)", days: 252 }
    ];

    reportHorizons.forEach((hz) => {
      y += 6;
      
      const curMetrics = calcVaRRate(currentStats.expectedReturn, currentStats.volatility, customAlpha, hz.days);
      const optStatsTemp = mptData.maxSharpePoint || currentStats;
      const optMetrics = calcVaRRate(optStatsTemp.expectedReturn, optStatsTemp.volatility, customAlpha, hz.days);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(8);
      doc.setTextColor(51, 65, 85);
      doc.text(hz.label, 18, y);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.text(`${curMetrics.varRate.toFixed(2)}%`, 60, y, { align: "right" });
      
      doc.setTextColor(239, 68, 68); // Red
      doc.text(`${curMetrics.cvarRate.toFixed(2)}%`, 94, y, { align: "right" });
      
      doc.setTextColor(51, 65, 85);
      doc.text(`${optMetrics.varRate.toFixed(2)}%`, 136, y, { align: "right" });

      doc.setTextColor(13, 148, 136); // Teal
      doc.setFont("helvetica", "bold");
      doc.text(`${optMetrics.cvarRate.toFixed(2)}%`, 188, y, { align: "right" });
      doc.setFont("helvetica", "normal");
      doc.setTextColor(51, 65, 85);

      y += 1.5;
      doc.setDrawColor(241, 245, 249);
      doc.line(15, y, 195, y);
    });

    // Section 4: Correlation Matrix Heatmap
    y += 11;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("4. CROSS-ASSET CORRELATION MATRIX HEATMAP GRID", 15, y);

    y += 1.5;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.4);
    doc.line(15, y, 195, y);

    y += 5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text("Below cells provide a tabular rendering of the risk-covariance correlation matrix. Blue or Cyan elements represent assets whose positive directional momentum move synchronized. Red elements demonstrates negative correlation, offering substantial hedge behavior and structural diversification.", 15, y, { maxWidth: 180 });

    // Draw Heatmap Matrix Grid
    const startHeatX = 48;
    const startHeatY = y + 14;
    const cellW = 32;
    const cellH = 11;

    // Draw Heatmap column labels
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    const tblHeaders = ["Tech (QQQ)", "Bonds (TLT)", "Gold (GLD)", "Crypto (BTC)"];
    tblHeaders.forEach((th, cIdx) => {
      doc.text(th, startHeatX + cIdx * cellW + cellW/2, startHeatY - 2.5, { align: "center" });
    });

    assets.forEach((asset, rIdx) => {
      const tickerLabel = asset.ticker || asset.name.slice(0, 4);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(47, 55, 71);
      doc.text(tickerLabel, startHeatX - 4, startHeatY + rIdx * cellH + cellH/2 + 1.5, { align: "right" });

      assets.forEach((colAsset, cIdx) => {
        const rowOrderIdx = ["tech", "bonds", "gold", "crypto"].indexOf(asset.id);
        const colOrderIdx = ["tech", "bonds", "gold", "crypto"].indexOf(colAsset.id);
        const val = (rowOrderIdx !== -1 && colOrderIdx !== -1) ? CORRELATION_MATRIX[rowOrderIdx][colOrderIdx] : 0;

        // Set colors matching d3 heatmap colors
        if (val === 1) {
          doc.setFillColor(164, 229, 224); // light turquoise
          doc.setTextColor(13, 148, 136); // dark teal
        } else if (val > 0.25) {
          doc.setFillColor(207, 250, 254); // cyan-100
          doc.setTextColor(8, 145, 178); // cyan-800
        } else if (val < 0) {
          doc.setFillColor(255, 228, 230); // rose-100
          doc.setTextColor(225, 29, 72); // rose-800
        } else {
          doc.setFillColor(241, 245, 249); // slate-100
          doc.setTextColor(71, 85, 105); // slate-600
        }

        doc.rect(startHeatX + cIdx * cellW, startHeatY + rIdx * cellH, cellW, cellH, "F");
        doc.setDrawColor(226, 232, 240);
        doc.rect(startHeatX + cIdx * cellW, startHeatY + rIdx * cellH, cellW, cellH, "S");

        doc.setFont("helvetica", "bold");
        doc.setFontSize(9);
        doc.text(val.toFixed(2), startHeatX + cIdx * cellW + cellW/2, startHeatY + rIdx * cellH + cellH/2 + 2.5, { align: "center" });
      });
    });

    // Section 5 Methodology footnote box
    y = startHeatY + 4 * cellH + 11;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text("5. METHODOLOGY NOTES & MODEL BOUNDARIES", 15, y);

    y += 1.5;
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.4);
    doc.line(15, y, 195, y);

    y += 4;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.rect(15, y, 180, 25, "FD");

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    
    const lines = [
      "1. Mean-Variance framework relies heavily on stable historical parameters. Absolute future volatility may vary from modeled quantities.",
      "2. Value-at-Risk calculations are parametric and assume returns align with classic Gaussian normal bell curves (leptokurtic risk ignored).",
      "3. All performance estimates are backtested simulations and do not represent guaranteed future investment outcomes or advice.",
      "4. The Risk-Free interest rate used globally across stats computations is an annualized constant of 4.0%."
    ];
    lines.forEach((ln, lIdx) => {
      doc.text(ln, 18, y + 4.5 + lIdx * 4.5);
    });

    // Footer on Page 2
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text("Odinvest Workspace • Generated on 2026-06-19 • Page 2 of 2", 105, 285, { align: "center" });

    // Save and download
    doc.save("odinvest_portfolio_report.pdf");
  };

  // SVG Coordinates Projection
  const svgWidth = 500;
  const svgHeight = 270;
  const paddingLeft = 45;
  const paddingRight = 20;
  const paddingTop = 20;
  const paddingBottom = 40;

  const chartProjection = useMemo(() => {
    const cloudPoints = mptData.cloud;

    // Define axes boundaries dynamically using the cloud
    const vols = cloudPoints.map(p => p.volatility);
    const rets = cloudPoints.map(p => p.expectedReturn);

    // Hard borders with margin
    const minVol = 0.03;
    const maxVol = Math.max(...vols, 0.40);
    const minRet = 0.03;
    const maxRet = Math.max(...rets, 0.20);

    const getX = (volValue: number) => {
      return paddingLeft + ((volValue - minVol) / (maxVol - minVol)) * (svgWidth - paddingLeft - paddingRight);
    };

    const getY = (retValue: number) => {
      return svgHeight - paddingBottom - ((retValue - minRet) / (maxRet - minRet)) * (svgHeight - paddingTop - paddingBottom);
    };

    return {
      getX,
      getY,
      minVol,
      maxVol,
      minRet,
      maxRet,
    };
  }, [mptData]);

  const frontierPathString = useMemo(() => {
    if (mptData.frontier.length === 0) return "";
    const coords = mptData.frontier.map(pt => {
      return `${chartProjection.getX(pt.volatility).toFixed(1)},${chartProjection.getY(pt.expectedReturn).toFixed(1)}`;
    });
    return "M " + coords.join(" L ");
  }, [mptData, chartProjection]);

  return (
    <>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 print:hidden" id="mpt-portfolio-optimizer-root">
      {/* Portfolio Optimizer Header Block with Actionable Download Report Button & Sentiment Widget */}
      <div className="lg:col-span-12 bg-[#0f0f0f] border border-white/10 rounded-xl p-5 flex flex-col xl:flex-row justify-between items-start xl:items-center gap-4" id="portfolio-optimizer-main-header">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-yellow-500 animate-pulse"></span>
            <h2 className="text-sm font-bold text-white tracking-widest uppercase font-mono">Modern Portfolio Theory Workspace</h2>
          </div>
          <p className="text-xs text-white/45 leading-relaxed max-w-4xl">
            Analyze the Markowitz Efficient Frontier, risk-return trajectories, and covariance correlation relationships. Generate comprehensive audit reports including Gaussian tail downside risk boundaries.
          </p>
        </div>

        {/* Header Actions Block containing Live Sentiment and Report Exports */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full xl:w-auto shrink-0" id="header-interactive-actions">
          {/* Market Sentiment Widget */}
          <div 
            className="flex items-center gap-3 bg-black/45 border border-white/10 px-4 py-2 rounded-lg text-xs"
            id="market-sentiment-widget"
          >
            <div className="relative flex items-center justify-center w-8 h-8 rounded-full border border-white/5 bg-gradient-to-br from-white/10 to-transparent">
              {marketSentiment ? (
                <span className="text-[11px] font-extrabold font-mono text-white">
                  {marketSentiment.value}
                </span>
              ) : (
                <div className="w-3.5 h-3.5 border-2 border-rose-500 border-t-transparent rounded-full animate-spin"></div>
              )}
            </div>
            
            <div className="flex flex-col text-left">
              <span className="text-[9px] uppercase font-mono font-bold text-white/30 tracking-widest">
                Sentiment Index
              </span>
              <div className="flex items-center gap-2 mt-0.5">
                <span className={`text-[9px] font-mono font-bold px-1.5 py-0.5 rounded uppercase ${
                  marketSentiment?.classification?.toLowerCase().includes("extreme greed") ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" :
                  marketSentiment?.classification?.toLowerCase().includes("greed") ? "bg-cyan-500/10 text-cyan-400 border border-cyan-500/20" :
                  marketSentiment?.classification?.toLowerCase().includes("fear") ? "bg-rose-500/10 text-rose-400 border border-rose-500/20" :
                  "bg-white/5 text-white/70 border border-white/10"
                }`}>
                  {marketSentiment ? marketSentiment.classification : "Syncing..."}
                </span>
                
                {marketSentiment && (
                  <div className="w-12 h-1 bg-white/5 rounded-full overflow-hidden hidden md:block border border-white/10">
                    <div 
                      className={`h-full rounded-full transition-all duration-500 ${
                        marketSentiment.value >= 75 ? "bg-emerald-500" :
                        marketSentiment.value >= 55 ? "bg-cyan-500" :
                        marketSentiment.value >= 45 ? "bg-yellow-500" :
                        marketSentiment.value >= 25 ? "bg-orange-500" : "bg-rose-500"
                      }`}
                      style={{ width: `${marketSentiment.value}%` }}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Download Button */}
          <button
            onClick={handleExportPDF}
            className="px-4 py-2 bg-rose-500 hover:bg-rose-400 text-black text-xs font-bold rounded-lg flex items-center justify-center gap-2 cursor-pointer transition active:scale-95 shadow-md font-mono uppercase self-center"
            title="Generates a multi-page PDF report covering performance benchmarks, correlation matrices, and parametric Value-at-Risk profiles"
            id="btn-download-pdf-report"
          >
            <FileDown className="w-4 h-4 text-black" />
            Download Report
          </button>
        </div>
      </div>

      {/* Left Column: Asset configuration and Inputs */}
      <div className="lg:col-span-6 space-y-6">
        {/* Portfolio Config */}
        <div className="bg-[#0f0f0f] border border-white/10 rounded-xl p-5 flex flex-col justify-between h-full" id="portfolio-asset-config-card">
        <div className="space-y-5">
          <div className="flex justify-between items-start gap-4">
            <div className="space-y-1">
              <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                Asset Configuration
              </h3>
              <p className="text-xs text-white/40">Define weight allocations and expected return profiles to find your optimized Sharpe Ratio.</p>
            </div>
            <button
              onClick={handleSyncAllTickers}
              disabled={globalFetching}
              className="px-3 py-1.5 text-[10px] bg-cyan-500 hover:bg-cyan-400 disabled:bg-cyan-950 disabled:text-cyan-800 text-black font-extrabold rounded-lg flex items-center gap-1 cursor-pointer transition active:scale-95 disabled:opacity-40 font-mono uppercase self-center shadow-md select-none"
              title="Secures historical logs sequence, computes volatility over past business quarter, and updates risk factors instantly"
            >
              <Zap className={`w-3.5 h-3.5 text-black ${globalFetching ? "animate-bounce" : ""}`} />
              {globalFetching ? "Syncing..." : "Sync All"}
            </button>
          </div>

          {optimizerError && (
            <div className="p-3 bg-rose-500/10 border border-rose-500/10 rounded-xl text-rose-400 text-xs font-medium leading-relaxed" id="optimizer-error-container">
              {optimizerError}
            </div>
          )}

          <div className="space-y-4">
            {normalizedAssets.map((asset) => (
              <div key={asset.id} className="p-3.5 bg-[#050505] rounded-xl border border-white/10 space-y-3">
                {/* Header Row with dynamic stock ticker input */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full animate-pulse mr-0.5" style={{ backgroundColor: asset.color }}></span>
                    <span className="text-xs font-bold text-white font-sans">
                      {asset.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center bg-black/50 border border-white/10 rounded px-2 py-1 max-w-[155px]">
                      <span className="text-[9px] text-white/30 uppercase font-mono mr-1">Ticker:</span>
                      <input
                        type="text"
                        className="bg-transparent text-white font-mono text-[10px] w-16 uppercase outline-none font-bold"
                        value={asset.ticker || ""}
                        onChange={(e) => handleTickerChange(asset.id, e.target.value)}
                        placeholder="NONE"
                        title="Edit asset benchmark ticker symbol"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => handleFetchAssetTicker(asset.id, asset.ticker || "")}
                      disabled={fetchingTickerId === asset.id || !asset.ticker}
                      className="p-1.5 bg-[#121212] hover:bg-cyan-500 border border-white/10 hover:border-transparent text-white/60 hover:text-black rounded-lg flex items-center justify-center transition active:scale-95 disabled:opacity-30 cursor-pointer h-[26px] w-[26px]"
                      title={`Fetch live stats for ${asset.ticker}`}
                    >
                      {fetchingTickerId === asset.id ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Search className="w-3.5 h-3.5" />
                      )}
                    </button>

                    <div className="text-[10px] font-mono text-white/55 ml-1">
                      Weight: <span className="font-bold text-white">{asset.normalizedWeight.toFixed(1)}%</span>
                    </div>
                  </div>
                </div>

                {/* Weights slider, plus mini return/risk parameters config */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                  <div className="md:col-span-6">
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value={asset.weight}
                      onChange={(e) => handleWeightChange(asset.id, parseFloat(e.target.value))}
                      className="w-full h-1 bg-black/40 rounded appearance-none cursor-pointer"
                      style={{ accentColor: asset.color }}
                    />
                  </div>
                  {/* Expected return input slider */}
                  <div className="md:col-span-3 space-y-0.5">
                    <label className="text-[9px] text-white/40 font-semibold uppercase tracking-wider block">Exp. Return</label>
                    <div className="flex items-center justify-between bg-black/40 border border-white/5 px-2 py-1 rounded">
                      <input
                        type="number"
                        min="0"
                        max="0.4"
                        step="0.01"
                        value={asset.expectedReturn}
                        onChange={(e) => handleReturnChange(asset.id, parseFloat(e.target.value) || 0)}
                        className="w-full bg-transparent border-none outline-none text-white font-mono text-[10px] p-0"
                      />
                      <span className="text-[10px] text-white/30 font-mono">%</span>
                    </div>
                  </div>
                  {/* Asset volatility input slider */}
                  <div className="md:col-span-3 space-y-0.5">
                    <label className="text-[9px] text-white/40 font-semibold uppercase tracking-wider block">Assoc. Volatility</label>
                    <div className="flex items-center justify-between bg-black/40 border border-white/5 px-2 py-1 rounded">
                      <input
                        type="number"
                        min="0.01"
                        max="1.5"
                        step="0.01"
                        value={asset.volatility}
                        onChange={(e) => handleVolChange(asset.id, parseFloat(e.target.value) || 0.05)}
                        className="w-full bg-transparent border-none outline-none text-white font-mono text-[10px] p-0"
                      />
                      <span className="text-[10px] text-white/30 font-mono">%</span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Informative Diversification block */}
        <div className="mt-6 p-3.5 bg-[#050505] rounded-xl border border-white/10 flex items-start gap-2.5">
          <Info className="w-4 h-4 text-emerald-500 mt-0.5 flex-shrink-0" />
          <p className="text-[10px] text-white/40 leading-relaxed font-sans">
            <span className="text-white/60 font-semibold">The Power of Low Correlation:</span> Notice how Tech stocks and US Government Bonds have a negative correlation (<span className="text-blue-300 font-mono">-0.15</span>) in our fixed covariance matrix. Combining them actively dampens total portfolio risk below their weighted average volatilities!
          </p>
        </div>
      </div>

      {/* Portfolio Analytics Display (Right Column) */}
      <div className="lg:col-span-6 space-y-6">
        {/* Core Portfolio Stats Summary */}
        <div className="grid grid-cols-3 gap-4">
          <Tooltip 
            title="Expected Return" 
            content="The weighted average of annualized historical and forecasted expected yields from the underlying asset allocations."
            position="bottom"
            className="w-full"
          >
            <div className="bg-[#0f0f0f] border border-white/10 p-4 rounded-xl text-center space-y-1 cursor-help hover:border-cyan-500/30 transition h-full min-h-[92px]">
              <span className="text-[10px] font-semibold text-white/40 uppercase tracking-widest block">Expected Return</span>
              <div className="text-xl font-bold font-mono text-white pt-1">
                {(currentStats.expectedReturn * 100).toFixed(2)}%
              </div>
            </div>
          </Tooltip>

          <Tooltip 
            title="Combined Portfolio Vol" 
            content="Standard deviation of the combined asset bundle. Demonstrates the diversification benefit: non-perfect correlation (< 1) pulls portfolio volatility lower than the weighted avg of independent assets."
            position="bottom"
            className="w-full"
          >
            <div className="bg-[#0f0f0f] border border-white/10 p-4 rounded-xl text-center space-y-1 cursor-help hover:border-cyan-500/30 transition h-full min-h-[92px]">
              <span className="text-[10px] font-semibold text-white/40 uppercase tracking-widest block">Combined Portfolio Vol</span>
              <div className="text-xl font-bold font-mono text-cyan-400 pt-1">
                {(currentStats.volatility * 100).toFixed(2)}%
              </div>
            </div>
          </Tooltip>

          <Tooltip 
            title={FinancialDefinitions.sharpeRatio.title} 
            content={FinancialDefinitions.sharpeRatio.content} 
            position="bottom"
            className="w-full"
          >
            <div className="bg-[#0f0f0f] border border-white/10 p-4 rounded-xl text-center space-y-1 cursor-help hover:border-cyan-500/30 transition h-full min-h-[92px]">
              <span className="text-[10px] font-semibold text-white/40 uppercase tracking-widest block">Sharpe Ratio</span>
              <div className="text-xl font-bold font-mono text-emerald-400 pt-0.5">
                {currentStats.sharpeRatio.toFixed(3)}
              </div>
              <span className="block text-[8px] text-white/30">rf=4.0% cash</span>
            </div>
          </Tooltip>
        </div>

        {/* Markowitz Efficient Frontier Graph */}
        <div className="bg-[#0f0f0f] border border-white/10 p-5 rounded-xl space-y-4">
          <div className="flex justify-between items-center">
            <div className="space-y-1">
              <h4 className="text-xs font-semibold text-white/70 uppercase tracking-widest">Markowitz Efficient Frontier</h4>
              <p className="text-[11px] text-white/40">Comparing returns vs volatilities for all possible weights allocations.</p>
            </div>
            <button
              onClick={handleRegenCloud}
              className="p-1 px-2.5 text-[10px] font-semibold bg-white/5 hover:bg-white/10 text-white/40 hover:text-white rounded border border-white/10 flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
              title="Re-generate MPT randomized portfolio points cloud"
            >
              <RefreshCw className="w-3 h-3" />
              Re-Seed
            </button>
          </div>

          {/* SVG Frame plotting the portfolios bullet cloud */}
          <div className="relative w-full aspect-[500/270] bg-[#050505] border border-white/5 rounded-lg p-2 overflow-hidden">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              width="100%"
              height="100%"
              className="overflow-visible"
            >
              {/* Axes lines */}
              <line x1={paddingLeft} y1={paddingTop} x2={paddingLeft} y2={svgHeight - paddingBottom} stroke="#222" strokeWidth="1" />
              <line x1={paddingLeft} y1={svgHeight - paddingBottom} x2={svgWidth - paddingRight} y2={svgHeight - paddingBottom} stroke="#222" strokeWidth="1" />

              {/* Draw random portfolio points in the cloud */}
              {mptData.cloud.map((pt, idx) => {
                const xVal = chartProjection.getX(pt.volatility);
                const yVal = chartProjection.getY(pt.expectedReturn);

                // Only render inside visual boundaries
                if (xVal >= paddingLeft && xVal <= svgWidth - paddingRight && yVal >= paddingTop && yVal <= svgHeight - paddingBottom) {
                  return (
                    <circle
                      key={`pt-${idx}`}
                      cx={xVal.toFixed(1)}
                      cy={yVal.toFixed(1)}
                      r="1.2"
                      fill={pt.sharpeRatio > currentStats.sharpeRatio ? "rgba(6, 182, 212, 0.2)" : "rgba(255, 255, 255, 0.05)"}
                    />
                  );
                }
                return null;
              })}

              {/* Draw Efficient Frontier outer envelope curve boundary */}
              {frontierPathString && (
                <path
                  d={frontierPathString}
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray="4 2"
                />
              )}

              {/* Draw Active Portfolio Location indicator marker */}
              {(() => {
                const activeX = chartProjection.getX(currentStats.volatility);
                const activeY = chartProjection.getY(currentStats.expectedReturn);
                if (activeX >= paddingLeft && activeX <= svgWidth - paddingRight && activeY >= paddingTop && activeY <= svgHeight - paddingBottom) {
                  return (
                    <g>
                      <circle
                        cx={activeX.toFixed(1)}
                        cy={activeY.toFixed(1)}
                        r="8"
                        fill="rgba(239, 68, 68, 0.3)"
                        className="animate-ping"
                      />
                      <circle
                        cx={activeX.toFixed(1)}
                        cy={activeY.toFixed(1)}
                        r="5"
                        fill="#ef4444"
                        stroke="#ffffff"
                        strokeWidth="1.5"
                      />
                    </g>
                  );
                }
                return null;
              })()}

              {/* Draw individual static asset points */}
              {assets.map((as, aIdx) => {
                const asX = chartProjection.getX(as.volatility);
                const asY = chartProjection.getY(as.expectedReturn);
                if (asX >= paddingLeft && asX <= svgWidth - paddingRight && asY >= paddingTop && asY <= svgHeight - paddingBottom) {
                  return (
                    <g key={`marker-as-${aIdx}`}>
                      <circle
                        cx={asX.toFixed(1)}
                        cy={asY.toFixed(1)}
                        r="4"
                        fill={as.color}
                        stroke="#ffffff"
                        strokeWidth="1"
                      />
                      <text
                        x={asX < svgWidth / 2 ? asX + 6 : asX - 6}
                        y={asY - 4}
                        className="text-[8px] font-bold fill-white/50 font-mono"
                        textAnchor={asX < svgWidth / 2 ? "start" : "end"}
                      >
                        {as.name.split(" ")[0]}
                      </text>
                    </g>
                  );
                }
                return null;
              })}

              {/* X Axis: Volatility (Risk) */}
              {[chartProjection.minVol, (chartProjection.minVol + chartProjection.maxVol) / 2, chartProjection.maxVol].map((vVal, idx) => {
                const xVal = chartProjection.getX(vVal);
                return (
                  <text
                    key={`vxt-${idx}`}
                    x={xVal}
                    y={svgHeight - paddingBottom + 18}
                    className="text-[9px] font-mono fill-white/30 font-semibold"
                    textAnchor="middle"
                  >
                    {(vVal * 100).toFixed(0)}% Vol
                  </text>
                );
              })}

              {/* Y Axis: Return */}
              {[chartProjection.minRet, (chartProjection.minRet + chartProjection.maxRet) / 2, chartProjection.maxRet].map((rVal, idx) => {
                const yVal = chartProjection.getY(rVal);
                return (
                  <text
                    key={`ryt-${idx}`}
                    x={paddingLeft - 8}
                    y={yVal + 3}
                    className="text-[9px] font-mono fill-white/30 font-semibold"
                    textAnchor="end"
                  >
                    {(rVal * 100).toFixed(0)}%
                  </text>
                );
              })}
            </svg>
          </div>

          <div className="flex justify-between text-[10px] bg-[#050505] px-4 py-2 border border-white/10 rounded-lg text-white/40">
            <div className="flex items-center gap-1.5">
              <span className="w-2 px-1 bg-[#ef4444] h-2.5 rounded-sm"></span>
              <span>Efficient Frontier Curve</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 bg-[#ef4444] border border-white rounded-full"></span>
              <span>Your Current Mix</span>
            </div>
            <div className="flex items-center gap-1.5 text-[9px] text-white/35">
              <span className="w-2 px-1 bg-white/5 h-2.5 rounded-sm border border-white/5"></span>
              <span>Lower Sharpe Area</span>
            </div>
          </div>
        </div>
      </div>

      {/* Sleek Bloomberg-Style Quant Sub-Tabs Bar Navigation */}
      <div className="lg:col-span-12 border-b border-white/10 pt-4 print:hidden" id="mpt-workspace-subtabs">
        <div className="flex flex-wrap gap-2 pb-px text-xs font-mono">
          <button
            onClick={() => setActiveMptSubTab("dashboard")}
            className={`pb-3 px-4 font-bold border-b-2 transition-all cursor-pointer ${
              activeMptSubTab === "dashboard"
                ? "border-yellow-500 text-yellow-500 font-extrabold"
                : "border-transparent text-white/40 hover:text-white hover:border-white/10"
            } flex items-center gap-2`}
          >
            <Coins className="w-4 h-4 shrink-0" />
            <span>Allocation Dashboard</span>
          </button>
          
          <button
            onClick={() => setActiveMptSubTab("sandbox")}
            className={`pb-3 px-4 font-bold border-b-2 transition-all cursor-pointer ${
              activeMptSubTab === "sandbox"
                ? "border-yellow-500 text-yellow-500 font-extrabold"
                : "border-transparent text-white/40 hover:text-white hover:border-white/10"
            } flex items-center gap-2`}
          >
            <Compass className="w-4 h-4 shrink-0" />
            <span>Sizing Sandbox & Rebalancing</span>
          </button>

          <button
            onClick={() => setActiveMptSubTab("heatmaps")}
            className={`pb-3 px-4 font-bold border-b-2 transition-all cursor-pointer ${
              activeMptSubTab === "heatmaps"
                ? "border-yellow-500 text-yellow-500 font-extrabold"
                : "border-transparent text-white/40 hover:text-white hover:border-white/10"
            } flex items-center gap-2`}
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            <span>Correlation & Risk Heatmaps</span>
          </button>

          <button
            onClick={() => setActiveMptSubTab("historical")}
            className={`pb-3 px-4 font-bold border-b-2 transition-all cursor-pointer ${
              activeMptSubTab === "historical"
                ? "border-yellow-500 text-yellow-500 font-extrabold"
                : "border-transparent text-white/40 hover:text-white hover:border-white/10"
            } flex items-center gap-2`}
          >
            <Activity className="w-4 h-4 shrink-0" />
            <span>Historical Backtester</span>
          </button>

          <button
            onClick={() => setActiveMptSubTab("risk")}
            className={`pb-3 px-4 font-bold border-b-2 transition-all cursor-pointer ${
              activeMptSubTab === "risk"
                ? "border-yellow-500 text-yellow-500 font-extrabold"
                : "border-transparent text-white/40 hover:text-white hover:border-white/10"
            } flex items-center gap-2`}
          >
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>Stress Testing & Analytics</span>
          </button>
        </div>
      </div>

      {/* LOWER COMPREHENSIVE ANALYTICS GIRD: CONDITIONALLY RENDERED BY SUB-TABS */}
      
      {/* TAB 1: ALLOCATION DASHBOARD */}
      {activeMptSubTab === "dashboard" && (
        <>
          <div className="lg:col-span-12" id="expanded-mpt-dashboard">
            <PortfolioDashboard
              assets={assets}
              normalizedAssets={normalizedAssets}
              currentStats={currentStats}
              mptData={mptData}
            />
          </div>

          <div className="lg:col-span-12 h-full" id="expanded-mpt-optimized-weights">
            <div className="bg-[#0f0f0f] border border-white/10 p-5 rounded-xl space-y-4 h-full">
              <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                <div className="space-y-1">
                  <h4 className="text-xs font-semibold text-white/70 uppercase tracking-widest flex items-center gap-1.5 font-mono">
                    <span className="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></span>
                    Optimized Weights vs Current Settings
                  </h4>
                  <p className="text-[11px] text-white/40">Comparing statistical asset weights for the Maximum Sharpe Ratio Mix against user inputs.</p>
                </div>
                <button
                  onClick={handleExportCSV}
                  className="px-3.5 py-2 text-xs font-semibold bg-[#1a1a1a] hover:bg-[#252525] hover:text-emerald-400 text-white/80 rounded-lg flex items-center justify-center gap-1.5 transition active:scale-95 cursor-pointer border border-white/15 shadow-md self-start sm:self-auto font-mono uppercase"
                  title="Export weights and statistics comparison to a standard CSV spreadsheet format"
                >
                  <Download className="w-4 h-4" />
                  Export CSV
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-1">
                {assets.map((asset, idx) => {
                  const currentW = normalizedAssets[idx]?.normalizedWeight || 0;
                  const optimizedW = mptData.maxSharpePoint?.weights
                    ? mptData.maxSharpePoint.weights[idx] * 100
                    : 0;
                    
                  return (
                    <div key={`compare-${asset.id}`} className="space-y-2 bg-[#050505] border border-white/5 p-4 rounded-xl">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-bold flex items-center gap-2 text-white/90">
                          <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: asset.color }} />
                          {asset.name}
                        </span>
                      </div>

                      {/* Dual comparative progress bar */}
                      <div className="space-y-1.5 pt-0.5">
                        {/* Current weight bar */}
                        <div className="flex items-center gap-2">
                          <span className="text-[9px] uppercase font-mono text-white/35 w-12 text-left">Your Mix</span>
                          <div className="flex-1 h-1.5 bg-white/5 rounded-full overflow-hidden">
                            <div 
                              className="h-full rounded-full transition-all duration-500" 
                              style={{ width: `${currentW}%`, backgroundColor: asset.color }} 
                            />
                          </div>
                          <span className="text-[10px] font-mono text-white/50 w-8 text-right font-semibold">{currentW.toFixed(0)}%</span>
                        </div>
                        {/* Optimal Max Sharpe weight bar */}
                        <div className="flex items-center gap-2">
                          <span className="text-[9px] uppercase font-mono text-cyan-400 w-12 text-left font-bold" style={{ textShadow: "0 0 8px rgba(6,182,212,0.2)" }}>Optimal</span>
                          <div className="flex-1 h-1.5 bg-white/5 rounded-full overflow-hidden">
                            <div 
                              className="h-full rounded-full transition-all duration-500" 
                              style={{ width: `${optimizedW}%`, backgroundColor: "#06b6d4" }} 
                            />
                          </div>
                          <span className="text-[10px] font-mono text-cyan-400 w-8 text-right font-bold">{optimizedW.toFixed(0)}%</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {/* TAB 2: SIZING SANDBOX & REBALANCING */}
      {activeMptSubTab === "sandbox" && (
        <>
          <div className="lg:col-span-12" id="expanded-mpt-what-if">
            <WhatIfSimulator
              assets={assets}
              currentStats={currentStats}
              onApplySimulatedWeights={handleApplySimulatedWeights}
            />
          </div>

          <div className="lg:col-span-12" id="expanded-mpt-rebalancer">
            <PortfolioRebalancer 
              assets={assets} 
              normalizedAssets={normalizedAssets}
              optimizedWeights={mptData.maxSharpePoint?.weights || null}
            />
          </div>
        </>
      )}

      {/* TAB 3: RISK & CORRELATION HEATMAPS */}
      {activeMptSubTab === "heatmaps" && (
        <>
          <div className="lg:col-span-12" id="expanded-mpt-heatmap">
            <PortfolioHeatmap assets={assets} />
          </div>

          <div className="lg:col-span-12" id="expanded-correlation-heatmap">
            <CorrelationHeatmap 
              assets={assets} 
              onCorrelationChange={() => setCorrelationTrigger((prev) => prev + 1)} 
            />
          </div>
        </>
      )}

      {/* TAB 4: HISTORICAL BACKTESTER */}
      {activeMptSubTab === "historical" && (
        <>
          <div className="lg:col-span-12" id="expanded-mpt-backtester">
            <PortfolioBacktester assets={assets} />
          </div>

          <div className="lg:col-span-12" id="expanded-performance-attribution">
            <PortfolioPerformanceAttribution 
              assets={assets} 
              normalizedAssets={normalizedAssets} 
            />
          </div>
        </>
      )}

      {/* TAB 5: RISK & STRESS TESTING */}
      {activeMptSubTab === "risk" && (
        <>
          <div className="lg:col-span-12 font-sans" id="expanded-risk-metrics">
            <PortfolioRiskMetrics
              assets={assets}
              currentStats={currentStats}
              optimizedStats={mptData.maxSharpePoint || null}
            />
          </div>

          <div className="lg:col-span-12" id="expanded-mpt-stress-test">
            <PortfolioStressTest assets={assets} />
          </div>
        </>
      )}
    </div>

    {/* ------------------ PRINT-ONLY COMPREHENSIVE REPORT ------------------ */}
    <div className="hidden print:block bg-white text-slate-900 p-8 font-sans w-full max-w-4xl mx-auto leading-relaxed" id="portfolio-optimizer-print-report">
      
      {/* Header Title Section */}
      <div className="border-b-4 border-slate-950 pb-4 mb-6">
        <div className="flex justify-between items-end">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight uppercase text-slate-950">Odinvest Portfolio Analysis</h1>
            <p className="text-sm font-semibold tracking-wider text-slate-500 mt-1">MODERN PORTFOLIO THEORY (MPT) OPTIMIZATION & TAIL RISK PROFILE</p>
          </div>
          <div className="text-right text-[10px] font-mono text-slate-500 font-bold self-end">
            <div>REPORT ID: MPT-{Math.random().toString(36).substring(2, 8).toUpperCase()}</div>
            <div>DATE: {new Date().toLocaleDateString()}</div>
          </div>
        </div>
      </div>

      {/* Prepared Metadata Box */}
      <div className="grid grid-cols-2 gap-4 bg-slate-50 border border-slate-200 p-4 rounded-lg mb-6">
        <div>
          <span className="text-[9px] uppercase tracking-wider font-extrabold text-slate-400 block">Prepared For:</span>
          <span className="text-sm text-slate-800 font-semibold font-mono">wasifathar@gmail.com</span>
        </div>
        <div>
          <span className="text-[9px] uppercase tracking-wider font-extrabold text-slate-400 block">Workspace ID:</span>
          <span className="text-sm text-slate-800 font-mono font-semibold">fb896be8-70a4-40ec-834e-2812033241a5</span>
        </div>
        <div className="col-span-2 border-t border-slate-200 mt-2 pt-2">
          <span className="text-[9px] uppercase tracking-wider font-extrabold text-slate-400 block">Execution Context:</span>
          <span className="text-xs text-slate-600">This audit report provides a quantitative summary of modern Markowitz portfolio optimization parameters, including historical standard deviations, correlation structures, efficient frontiers, and extreme value parametric downside risk profiles of the specified investment allocations.</span>
        </div>
      </div>

      {/* Section 1: Portfolio Aggregates Comparative Performance */}
      <div className="mb-8 print-avoid-break">
        <h2 className="text-lg font-bold uppercase text-slate-950 border-b border-slate-300 pb-1 mb-3">1. Strategic Performance Overview</h2>
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-400 bg-slate-100 font-bold text-slate-700">
              <th className="py-2 px-3">Performance Dimension</th>
              <th className="py-2 px-3 text-right">Current Portfolio Mix</th>
              <th className="py-2 px-3 text-right">MPT Optimal Mix (Max Sharpe)</th>
              <th className="py-2 px-3 text-right">Relative Delta Difference</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            <tr>
              <td className="py-2 px-3 font-semibold text-slate-800">Expected Annual Portfolio Return (μ)</td>
              <td className="py-2 px-3 text-right font-mono font-bold">{(currentStats.expectedReturn * 100).toFixed(2)}%</td>
              <td className="py-2 px-3 text-right font-mono font-bold text-blue-700">
                {mptData.maxSharpePoint ? `${(mptData.maxSharpePoint.expectedReturn * 100).toFixed(2)}%` : "N/A"}
              </td>
              <td className="py-2 px-3 text-right font-mono">
                {mptData.maxSharpePoint ? `${((mptData.maxSharpePoint.expectedReturn - currentStats.expectedReturn) * 100).toFixed(2)}%` : "N/A"}
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-semibold text-slate-800">Combined Portfolio Risk / Volatility (σ)</td>
              <td className="py-2 px-3 text-right font-mono text-red-650">{(currentStats.volatility * 100).toFixed(2)}%</td>
              <td className="py-2 px-3 text-right font-mono font-bold text-green-700">
                {mptData.maxSharpePoint ? `${(mptData.maxSharpePoint.volatility * 100).toFixed(2)}%` : "N/A"}
              </td>
              <td className="py-2 px-3 text-right font-mono">
                {mptData.maxSharpePoint ? `${((mptData.maxSharpePoint.volatility - currentStats.volatility) * 100).toFixed(2)}%` : "N/A"}
              </td>
            </tr>
            <tr>
              <td className="py-2 px-3 font-semibold text-slate-850">Risk-Adjusted Efficiency (Sharpe Ratio)</td>
              <td className="py-2 px-3 text-right font-mono font-bold">{currentStats.sharpeRatio.toFixed(3)}</td>
              <td className="py-2 px-3 text-right font-mono font-bold text-emerald-700">
                {mptData.maxSharpePoint ? mptData.maxSharpePoint.sharpeRatio.toFixed(3) : "N/A"}
              </td>
              <td className="py-2 px-3 text-right font-mono font-semibold">
                {mptData.maxSharpePoint ? `+${(mptData.maxSharpePoint.sharpeRatio - currentStats.sharpeRatio).toFixed(3)}` : "N/A"}
              </td>
            </tr>
          </tbody>
        </table>
        <p className="text-[10px] italic text-slate-500 mt-2">*Computations are based on a cash-equivalent risk-free interest index reference rate of 4.0% annualized.</p>
      </div>

      {/* Section 2: Asset Allocation Details */}
      <div className="mb-8 print-avoid-break">
        <h2 className="text-lg font-bold uppercase text-slate-950 border-b border-slate-300 pb-1 mb-3">2. Comparative Allocation Weights Table</h2>
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-400 bg-slate-100 font-bold text-slate-700">
              <th className="py-2 px-3">Asset Description</th>
              <th className="py-2 px-3">Ticker Symbol</th>
              <th className="py-2 px-3 text-right">Current Weight</th>
              <th className="py-2 px-3 text-right">MPT Optimal Weight</th>
              <th className="py-2 px-3 text-right">Expected Return</th>
              <th className="py-2 px-3 text-right">Assoc. Volatility</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-slate-900">
            {assets.map((asset, idx) => {
              const currentW = normalizedAssets[idx]?.normalizedWeight || 0;
              const optimizedW = mptData.maxSharpePoint?.weights
                ? mptData.maxSharpePoint.weights[idx] * 100
                : 0;
              return (
                <tr key={`print-row-${asset.id}`} className="hover:bg-slate-50">
                  <td className="py-2 px-3 font-semibold text-slate-800">{asset.name}</td>
                  <td className="py-2 px-3 font-mono font-bold text-slate-600">{asset.ticker || "N/A"}</td>
                  <td className="py-2 px-3 text-right font-mono">{currentW.toFixed(1)}%</td>
                  <td className="py-2 px-3 text-right font-mono font-bold text-blue-700">{optimizedW.toFixed(1)}%</td>
                  <td className="py-2 px-3 text-right font-mono">{(asset.expectedReturn * 100).toFixed(1)}%</td>
                  <td className="py-2 px-3 text-right font-mono">{(asset.volatility * 100).toFixed(1)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Section 3: Value-at-Risk Downside Metrics */}
      <div className="mb-8 print-avoid-break">
        <h2 className="text-lg font-bold uppercase text-slate-950 border-b border-slate-300 pb-1 mb-3">3. Parametric Downside Tail Risk Analysis</h2>
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-400 bg-slate-100 font-bold text-slate-700">
              <th className="py-2 px-3">Horizon Frame</th>
              <th className="py-2 px-3 text-right">Current VaR (95%)</th>
              <th className="py-2 px-3 text-right">Current CVaR (95%)</th>
              <th className="py-2 px-3 text-right font-bold text-blue-800">Optimal VaR (95%)</th>
              <th className="py-2 px-3 text-right font-bold text-emerald-800">Optimal CVaR (95%)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 font-mono text-slate-900">
            {[
              { label: "1-Day Horizon (Daily)", days: 1 },
              { label: "5-Day Horizon (Weekly)", days: 5 },
              { label: "21-Day Horizon (Monthly)", days: 21 },
              { label: "252-Day Horizon (Annual)", days: 252 },
            ].map((hz, idx) => {
              const curMetrics = calcVaRRate(currentStats.expectedReturn, currentStats.volatility, 0.95, hz.days);
              const optStatsTemp = mptData.maxSharpePoint || currentStats;
              const optMetrics = calcVaRRate(optStatsTemp.expectedReturn, optStatsTemp.volatility, 0.95, hz.days);
              return (
                <tr key={`print-var-hz-${idx}`}>
                  <td className="py-2 px-3 text-left font-sans font-semibold text-slate-800">{hz.label}</td>
                  <td className="py-2 px-3 text-right">{curMetrics.varRate.toFixed(2)}%</td>
                  <td className="py-2 px-3 text-right text-red-650 font-bold">{curMetrics.cvarRate.toFixed(2)}%</td>
                  <td className="py-2 px-3 text-right text-blue-700">{optMetrics.varRate.toFixed(2)}%</td>
                  <td className="py-2 px-3 text-right text-emerald-700 font-bold">{optMetrics.cvarRate.toFixed(2)}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="text-[10px] italic text-slate-500 mt-2">*Note: Parametric Value-at-Risk (VaR) and Conditional CVaR represent expected downside losses on a standard normal Gaussian distribution curve, excluding leptokurtic black-swan modeling.</p>
      </div>

      {/* Section 4: Cross-Asset correlation Grid */}
      <div className="mb-10 print-avoid-break print-page-break">
        <h2 className="text-lg font-bold uppercase text-slate-950 border-b border-slate-300 pb-1 mb-3">4. Asset covariance Correlation Grid</h2>
        <table className="w-full text-center text-xs border-collapse font-sans">
          <thead>
            <tr className="border-b border-slate-400 bg-slate-100 font-bold text-slate-700 text-center">
              <th className="py-2 px-3 text-left">Asset Standard Class</th>
              {assets.map((as) => (
                <th key={`print-corr-head-${as.id}`} className="py-2 px-3 text-center">{as.ticker || as.name.split(" ")[0]}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-slate-900">
            {assets.map((rowAsset) => (
              <tr key={`print-corr-row-${rowAsset.id}`}>
                <td className="py-2 px-3 text-left font-bold text-slate-800">{rowAsset.name}</td>
                {assets.map((colAsset) => {
                  const rowIdx = ["tech", "bonds", "gold", "crypto"].indexOf(rowAsset.id);
                  const colIdx = ["tech", "bonds", "gold", "crypto"].indexOf(colAsset.id);
                  const value = (rowIdx !== -1 && colIdx !== -1) ? CORRELATION_MATRIX[rowIdx][colIdx] : 0;
                  return (
                    <td key={`print-cell-${rowAsset.id}-${colAsset.id}`} className="py-2 px-3 font-mono">
                      <span className="px-2 py-1 rounded text-xs leading-none font-bold bg-slate-100 text-slate-850">
                        {value.toFixed(2)}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Section 5: Dynamic Markowitz Frontier Plot */}
      <div className="print-avoid-break mt-6">
        <h2 className="text-lg font-bold uppercase text-slate-950 border-b border-slate-300 pb-1 mb-3">5. efficient Frontier Asset Plot</h2>
        <div className="relative w-full aspect-[500/220] border border-slate-300 bg-slate-50 rounded-xl p-2 overflow-hidden mx-auto max-w-2xl">
          <svg viewBox="0 0 500 220" width="100%" height="100%" className="overflow-visible font-sans text-[8px]">
            {/* Draw axis */}
            <line x1={45} y1={20} x2={45} y2={180} stroke="#475569" strokeWidth="1" />
            <line x1={45} y1={180} x2={480} y2={180} stroke="#475569" strokeWidth="1" />
            
            {/* Draw frontier points cloud in light grey */}
            {mptData.cloud.slice(0, 350).map((pt, idx) => {
              const xVal = chartProjection.getX(pt.volatility);
              const yVal = 220 - 45 - ((pt.expectedReturn - chartProjection.minRet) / (chartProjection.maxRet - chartProjection.minRet)) * (220 - 20 - 45);
              return (
                <circle
                  key={`print-cloud-dot-${idx}`}
                  cx={xVal}
                  cy={yVal}
                  r="1.2"
                  fill="rgba(71, 85, 105, 0.25)"
                />
              );
            })}

            {/* Draw Efficient Frontier Curve envelope */}
            {(() => {
              const printCoords = mptData.frontier.map(pt => {
                const xVal = chartProjection.getX(pt.volatility);
                const yVal = 220 - 45 - ((pt.expectedReturn - chartProjection.minRet) / (chartProjection.maxRet - chartProjection.minRet)) * (220 - 20 - 45);
                return `${xVal.toFixed(1)},${yVal.toFixed(1)}`;
              });
              const printPath = "M " + printCoords.join(" L ");
              return printCoords.length > 0 ? (
                <path d={printPath} fill="none" stroke="#2563eb" strokeWidth="2" strokeDasharray="3 1" />
              ) : null;
            })()}

            {/* Draw current portfolio point */}
            {(() => {
              const activeX = chartProjection.getX(currentStats.volatility);
              const activeY = 220 - 45 - ((currentStats.expectedReturn - chartProjection.minRet) / (chartProjection.maxRet - chartProjection.minRet)) * (220 - 20 - 45);
              return (
                <g>
                  <circle cx={activeX} cy={activeY} r="5.5" fill="#dc2626" stroke="#000000" strokeWidth="1" />
                  <text x={activeX + 8} y={activeY + 3} className="text-[8px] font-bold fill-slate-900 font-sans">Your Portfolio</text>
                </g>
              );
            })()}
            
            {/* Draw optimal point */}
            {mptData.maxSharpePoint && (() => {
              const optX = chartProjection.getX(mptData.maxSharpePoint.volatility);
              const optY = 220 - 45 - ((mptData.maxSharpePoint.expectedReturn - chartProjection.minRet) / (chartProjection.maxRet - chartProjection.minRet)) * (220 - 20 - 45);
              return (
                <g>
                  <circle cx={optX} cy={optY} r="5.5" fill="#16a34a" stroke="#000000" strokeWidth="1" />
                  <text x={optX + 8} y={optY + 3} className="text-[8px] font-bold fill-slate-900 font-sans">Tangency (Max Sharpe)</text>
                </g>
              );
            })()}

            {/* X labels */}
            {[chartProjection.minVol, (chartProjection.minVol + chartProjection.maxVol)/2, chartProjection.maxVol].map((val, idx) => {
              const xVal = chartProjection.getX(val);
              return (
                <text key={`print-xl-label-${idx}`} x={xVal} y={193} className="text-[7px] fill-slate-800 font-mono" textAnchor="middle">
                  {(val * 100).toFixed(0)}% Risk
                </text>
              );
            })}
            
            {/* Y labels */}
            {[chartProjection.minRet, (chartProjection.minRet + chartProjection.maxRet)/2, chartProjection.maxRet].map((val, idx) => {
              const yVal = 220 - 45 - ((val - chartProjection.minRet) / (chartProjection.maxRet - chartProjection.minRet)) * (220 - 20 - 45);
              return (
                <text key={`print-yl-label-${idx}`} x={39} y={yVal + 3} className="text-[7px] fill-slate-800 font-mono" textAnchor="end">
                  {(val * 100).toFixed(0)}%
                </text>
              );
            })}
          </svg>
        </div>
      </div>

      {/* Footnote / Disclaimer section */}
      <div className="border-t border-slate-300 mt-10 pt-4 text-[9px] text-slate-500 text-center">
        <p>This report was dynamically compiled on the ODINVEST Quantitative Workspace. All calculations, graphs, and allocations are mathematical simulations based on Classical Mean-Variance MPT optimization methodologies and do not represent guaranteed real financial returns, suggestions or advice.</p>
        <p className="mt-1">ODINVEST Analytical Workspace © {new Date().getFullYear()} • Secure Container ID: fb896be8</p>
      </div>
    </div>
    </>
  );
}
