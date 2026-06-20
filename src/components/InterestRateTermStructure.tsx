/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo, useEffect } from "react";
import { 
  Percent, 
  HelpCircle, 
  Sparkles, 
  RefreshCw, 
  TrendingUp, 
  Sliders, 
  Play, 
  Check, 
  Info, 
  AlertCircle,
  TrendingDown,
  Layers,
  Activity,
  Maximize2
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface TreasuryPoint {
  label: string;
  maturity: number; // in years
  marketYield: number; // in percent (e.g. 4.5)
}

// 4 distinct Preset Yield Curve regimes (actual historical proxy curves)
const PRESETS: Record<string, { name: string; description: string; points: TreasuryPoint[] }> = {
  normal: {
    name: "Classic Upward Sloping (Standard Expansion)",
    description: "Standard yield environment where long-term debts carry maturity premia.",
    points: [
      { label: "1M", maturity: 1/12, marketYield: 3.20 },
      { label: "3M", maturity: 3/12, marketYield: 3.35 },
      { label: "6M", maturity: 6/12, marketYield: 3.50 },
      { label: "1Y", maturity: 1.0, marketYield: 3.80 },
      { label: "2Y", maturity: 2.0, marketYield: 4.10 },
      { label: "3Y", maturity: 3.0, marketYield: 4.30 },
      { label: "5Y", maturity: 5.0, marketYield: 4.60 },
      { label: "7Y", maturity: 7.0, marketYield: 4.80 },
      { label: "10Y", maturity: 10.0, marketYield: 5.00 },
      { label: "20Y", maturity: 20.0, marketYield: 5.25 },
      { label: "30Y", maturity: 30.0, marketYield: 5.40 },
    ]
  },
  inverted: {
    name: "Severely Inverted Curve (Pre-Recession / Inflation)",
    description: "Short-term rates driven up by high policy rates while long term predicts sluggish growth.",
    points: [
      { label: "1M", maturity: 1/12, marketYield: 5.40 },
      { label: "3M", maturity: 3/12, marketYield: 5.45 },
      { label: "6M", maturity: 6/12, marketYield: 5.50 },
      { label: "1Y", maturity: 1.0, marketYield: 5.35 },
      { label: "2Y", maturity: 2.0, marketYield: 4.90 },
      { label: "3Y", maturity: 3.0, marketYield: 4.65 },
      { label: "5Y", maturity: 5.0, marketYield: 4.30 },
      { label: "7Y", maturity: 7.0, marketYield: 4.15 },
      { label: "10Y", maturity: 10.0, marketYield: 4.05 },
      { label: "20Y", maturity: 20.0, marketYield: 4.15 },
      { label: "30Y", maturity: 30.0, marketYield: 4.10 },
    ]
  },
  flat: {
    name: "Flat Curve (Cycle Transition)",
    description: "Indecision in capital markets during transitional policy regimes.",
    points: [
      { label: "1M", maturity: 1/12, marketYield: 4.50 },
      { label: "3M", maturity: 3/12, marketYield: 4.52 },
      { label: "6M", maturity: 6/12, marketYield: 4.55 },
      { label: "1Y", maturity: 1.0, marketYield: 4.60 },
      { label: "2Y", maturity: 2.0, marketYield: 4.58 },
      { label: "3Y", maturity: 3.0, marketYield: 4.55 },
      { label: "5Y", maturity: 5.0, marketYield: 4.50 },
      { label: "7Y", maturity: 7.0, marketYield: 4.48 },
      { label: "10Y", maturity: 10.0, marketYield: 4.50 },
      { label: "20Y", maturity: 20.0, marketYield: 4.52 },
      { label: "30Y", maturity: 30.0, marketYield: 4.55 },
    ]
  },
  humped: {
    name: "Humped Curve (Monetary Squeeze Premium)",
    description: "Peak yields concentrated in mid-term durations with declining long-term interest rates.",
    points: [
      { label: "1M", maturity: 1/12, marketYield: 3.50 },
      { label: "3M", maturity: 3/12, marketYield: 3.80 },
      { label: "6M", maturity: 6/12, marketYield: 4.10 },
      { label: "1Y", maturity: 1.0, marketYield: 4.60 },
      { label: "2Y", maturity: 2.0, marketYield: 5.00 },
      { label: "3Y", maturity: 3.0, marketYield: 5.15 },
      { label: "5Y", maturity: 5.0, marketYield: 4.90 },
      { label: "7Y", maturity: 7.0, marketYield: 4.65 },
      { label: "10Y", maturity: 10.0, marketYield: 4.45 },
      { label: "20Y", maturity: 20.0, marketYield: 4.25 },
      { label: "30Y", maturity: 30.0, marketYield: 4.15 },
    ]
  }
};

export default function InterestRateTermStructure() {
  const [activePreset, setActivePreset] = useState<"normal" | "inverted" | "flat" | "humped">("normal");
  const [marketPoints, setMarketPoints] = useState<TreasuryPoint[]>(PRESETS.normal.points);
  
  // Model Configuration selectors
  const [modelType, setModelType] = useState<"nelson-siegel" | "svensson">("nelson-siegel");
  const [chartMode, setChartMode] = useState<"spot" | "forward" | "both">("both");
  const [isFitting, setIsFitting] = useState<boolean>(false);
  const [fitProgress, setFitProgress] = useState<number>(0);
  const [showExplanation, setShowExplanation] = useState<boolean>(false);

  // Model parameters (Nelson-Siegel & Svensson configurations)
  const [beta0, setBeta0] = useState<number>(5.5);   // Long-term level
  const [beta1, setBeta1] = useState<number>(-2.0);  // Short-term slope
  const [beta2, setBeta2] = useState<number>(-1.5);  // Medium-term curvature 1
  const [beta3, setBeta3] = useState<number>(1.0);   // Medium-term curvature 2 (Svensson only)
  const [tau1, setTau1] = useState<number>(1.5);     // Decay factor 1
  const [tau2, setTau2] = useState<number>(5.0);     // Decay factor 2 (Svensson only)

  // Yield Shock & Stress Testing states (Basis points)
  const [parallelShock, setParallelShock] = useState<number>(0); // in bps (-300 to +300)
  const [twistShock, setTwistShock] = useState<number>(0);       // in bps (-300 to +300) rotate around 5Y pivot
  
  // Custom Bond configuration states
  const [customBondMaturity, setCustomBondMaturity] = useState<number>(8); // 1 to 30 years
  const [customBondCoupon, setCustomBondCoupon] = useState<number>(4.5);   // 0% to 15%

  // Sync to Preset Selection modifications
  const handlePresetSelect = (presetKey: "normal" | "inverted" | "flat" | "humped") => {
    setActivePreset(presetKey);
    setMarketPoints(PRESETS[presetKey].points);
    // Instant initial ballpark configurations depending on curve preset state
    if (presetKey === "normal") {
      setBeta0(5.5); setBeta1(-2.4); setBeta2(-1.0); setBeta3(0.5); setTau1(1.8); setTau2(5.0);
    } else if (presetKey === "inverted") {
      setBeta0(4.0); setBeta1(1.6); setBeta2(-1.0); setBeta3(1.0); setTau1(2.5); setTau2(6.0);
    } else if (presetKey === "flat") {
      setBeta0(4.5); setBeta1(-0.05); setBeta2(0.1); setBeta3(0.0); setTau1(2.0); setTau2(4.0);
    } else if (presetKey === "humped") {
      setBeta0(4.0); setBeta1(-0.8); setBeta2(3.5); setBeta3(-2.0); setTau1(1.5); setTau2(5.5);
    }
  };

  // Modify individual Treasury points via sliders directly
  const handlePointChange = (index: number, newYield: number) => {
    setMarketPoints(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], marketYield: Math.max(0, parseFloat(newYield.toFixed(2))) };
      return copy;
    });
  };

  // 1. Core Mathematical Modeling Implementations
  const getCalculatedYield = (t: number, b0: number, b1: number, b2: number, b3: number, t1: number, t2: number): number => {
    const termT = Math.max(0.001, t);
    
    // Nelson-Siegel component calculation
    // Spot: B0 + B1 * ((1 - e^(-t/T1)) / (t/T1)) + B2 * (((1 - e^(-t/T1)) / (t/T1)) - e^(-t/T1))
    const decayFactor1 = (1 - Math.exp(-termT / t1)) / (termT / t1);
    const curvatureFactor1 = decayFactor1 - Math.exp(-termT / t1);

    if (modelType === "nelson-siegel") {
      return b0 + b1 * decayFactor1 + b2 * curvatureFactor1;
    } else {
      // Svensson expansion component calculation
      // Adding: + B3 * (((1 - e^(-t/T2)) / (t/T2)) - e^(-t/T2))
      const decayFactor2 = (1 - Math.exp(-termT / t2)) / (termT / t2);
      const curvatureFactor2 = decayFactor2 - Math.exp(-termT / t2);
      return b0 + b1 * decayFactor1 + b2 * curvatureFactor1 + b3 * curvatureFactor2;
    }
  };

  // Analytical Implied Instantaneous Forward Rate Formula
  const getCalculatedForward = (t: number, b0: number, b1: number, b2: number, b3: number, t1: number, t2: number): number => {
    const termT = Math.max(0.001, t);
    
    // NS Forward: B0 + B1 * e^(-t/T1) + B2 * (t/T1) * e^(-t/T1)
    const factor1 = Math.exp(-termT / t1);
    const nsForward = b0 + b1 * factor1 + b2 * (termT / t1) * factor1;

    if (modelType === "nelson-siegel") {
      return nsForward;
    } else {
      // Svensson Forward expansion: + B3 * (t/T2) * e^(-t/T2)
      const factor2 = Math.exp(-termT / t2);
      const svenssonTerm = b3 * (termT / t2) * factor2;
      return nsForward + svenssonTerm;
    }
  };

  // Helper to compute basis points shock as a percentage rate shift at a given maturity (t)
  const getShockAmount = (t: number): number => {
    // parallelShock and twistShock are in basis points (100 bps = 1.0%)
    // Twist is pivoted at 5.0 years and normalized relative to 25 years (30Y maturity limit)
    return (parallelShock + twistShock * (t - 5) / 25) / 100;
  };

  // Generate continuous plots
  const curvePointsCount = 60;
  const continuousCurves = useMemo(() => {
    const spots: { maturity: number; yieldVal: number }[] = [];
    const forwards: { maturity: number; yieldVal: number }[] = [];
    const shockedSpots: { maturity: number; yieldVal: number }[] = [];

    for (let i = 0; i <= curvePointsCount; i++) {
      // Scale maturities quadratically or logarithmically to get high density at front end (shorter maturities)
      const pct = i / curvePointsCount;
      const maturityVal = 0.083 + pct * pct * 29.917; // spreads 1M up to 30Y nicely
      
      const yVal = getCalculatedYield(maturityVal, beta0, beta1, beta2, beta3, tau1, tau2);
      const fVal = getCalculatedForward(maturityVal, beta0, beta1, beta2, beta3, tau1, tau2);

      const shock = getShockAmount(maturityVal);
      const yShockedVal = Math.max(0.01, yVal + shock);

      spots.push({ maturity: maturityVal, yieldVal: yVal });
      forwards.push({ maturity: maturityVal, yieldVal: fVal });
      shockedSpots.push({ maturity: maturityVal, yieldVal: yShockedVal });
    }

    return { spots, forwards, shockedSpots };
  }, [modelType, beta0, beta1, beta2, beta3, tau1, tau2, parallelShock, twistShock]);

  // Calculate Fitting Errors Statistics
  const fittingStats = useMemo(() => {
    let sse = 0;
    marketPoints.forEach(pt => {
      const modelY = getCalculatedYield(pt.maturity, beta0, beta1, beta2, beta3, tau1, tau2);
      const error = pt.marketYield - modelY;
      sse += error * error;
    });

    const rmse = Math.sqrt(sse / marketPoints.length);
    // Relative explanation index R^2 style
    const meanMarket = marketPoints.reduce((sum, p) => sum + p.marketYield, 0) / marketPoints.length;
    let totalVar = 0;
    marketPoints.forEach(pt => {
      const dev = pt.marketYield - meanMarket;
      totalVar += dev * dev;
    });
    const rSquared = totalVar > 0 ? Math.max(0, 1 - (sse / totalVar)) : 1;

    return { sse, rmse, rSquared };
  }, [marketPoints, modelType, beta0, beta1, beta2, beta3, tau1, tau2]);

  // Analytical Bond Pricing and Sensitivity valuation model
  const bondValuation = useMemo(() => {
    const faceValue = 1000;
    const maturity = Math.max(1, Math.round(customBondMaturity));
    const coupon = customBondCoupon;
    const couponPayment = (coupon / 100) * faceValue;

    // 1. Discount payments under standard Base Curve
    let basePrice = 0;
    let baseWeightedYears = 0;
    for (let t = 1; t <= maturity; t++) {
      const yieldAtT = getCalculatedYield(t, beta0, beta1, beta2, beta3, tau1, tau2);
      const discountFactor = 1 / Math.pow(1 + yieldAtT / 100, t);
      const cashFlow = (t === maturity) ? (couponPayment + faceValue) : couponPayment;
      const discountedCF = cashFlow * discountFactor;
      basePrice += discountedCF;
      baseWeightedYears += t * discountedCF;
    }

    // 2. Discount payments under shocked/stressed Curve
    let shockedPrice = 0;
    for (let t = 1; t <= maturity; t++) {
      const yieldAtT = getCalculatedYield(t, beta0, beta1, beta2, beta3, tau1, tau2);
      const shock = getShockAmount(t);
      const shockedYield = Math.max(0.01, yieldAtT + shock);
      const discountFactor = 1 / Math.pow(1 + shockedYield / 100, t);
      const cashFlow = (t === maturity) ? (couponPayment + faceValue) : couponPayment;
      shockedPrice += cashFlow * discountFactor;
    }

    // Macaulay and Modified Duration sensitivities
    const macDuration = basePrice > 0 ? (baseWeightedYears / basePrice) : 0;
    const terminalYield = getCalculatedYield(maturity, beta0, beta1, beta2, beta3, tau1, tau2) / 100;
    const modDuration = macDuration / (1 + terminalYield);

    // Percentage & absolute delta changes
    const absChange = shockedPrice - basePrice;
    const pctChange = basePrice > 0 ? (absChange / basePrice) * 100 : 0;

    return {
      basePrice,
      shockedPrice,
      absChange,
      pctChange,
      macDuration,
      modDuration
    };
  }, [customBondMaturity, customBondCoupon, beta0, beta1, beta2, beta3, tau1, tau2, parallelShock, twistShock]);

  // 2. High Quality Curve Auto-Fitting Engine (Heuristic Solver)
  const runAutoFitSolver = () => {
    setIsFitting(true);
    setFitProgress(10);

    let progress = 10;
    const interval = setInterval(() => {
      progress += Math.floor(Math.random() * 20) + 10;
      if (progress >= 100) {
        clearInterval(interval);
        
        // Execute the optimization heuristic using multi-pass random search & hill-climbing convergence
        // Targets the global minimum sum of squared errors
        let bestB0 = beta0, bestB1 = beta1, bestB2 = beta2, bestB3 = beta3;
        let bestT1 = tau1, bestT2 = tau2;
        
        const computeSSE = (b0: number, b1: number, b2: number, b3: number, t1: number, t2: number) => {
          let sumSc = 0;
          marketPoints.forEach(pt => {
            const fitRate = getCalculatedYield(pt.maturity, b0, b1, b2, b3, t1, t2);
            const dev = pt.marketYield - fitRate;
            sumSc += dev * dev;
          });
          return sumSc;
        };

        let bestSSE = computeSSE(bestB0, bestB1, bestB2, bestB3, bestT1, bestT2);

        // Run direct grid exploration pass
        const iterations = modelType === "nelson-siegel" ? 8000 : 15000;
        for (let i = 0; i < iterations; i++) {
          // Add perturbations proportional to search stage (simulated annealing scale decay)
          const coolingMod = Math.exp(-3 * (i / iterations));
          
          let candidateB0 = bestB0 + (Math.random() * 6 - 3) * coolingMod;
          let candidateB1 = bestB1 + (Math.random() * 8 - 4) * coolingMod;
          let candidateB2 = bestB2 + (Math.random() * 10 - 5) * coolingMod;
          let candidateB3 = modelType === "svensson" ? bestB3 + (Math.random() * 10 - 5) * coolingMod : 0;
          let candidateT1 = Math.max(0.1, Math.min(10, bestT1 + (Math.random() * 2 - 1) * coolingMod));
          let candidateT2 = modelType === "svensson" ? Math.max(0.5, Math.min(15, bestT2 + (Math.random() * 4 - 2) * coolingMod)) : 5.0;

          // Boundary filters
          candidateB0 = Math.max(0.1, Math.min(15.0, candidateB0));
          candidateB1 = Math.max(-15.0, Math.min(15.0, candidateB1));
          candidateB2 = Math.max(-20.0, Math.min(20.0, candidateB2));

          const candidateSSE = computeSSE(candidateB0, candidateB1, candidateB2, candidateB3, candidateT1, candidateT2);
          if (candidateSSE < bestSSE) {
            bestSSE = candidateSSE;
            bestB0 = candidateB0;
            bestB1 = candidateB1;
            bestB2 = candidateB2;
            bestB3 = candidateB3;
            bestT1 = candidateT1;
            bestT2 = candidateT2;
          }
        }

        // Apply fitted analytical optimal parameters
        setBeta0(parseFloat(bestB0.toFixed(4)));
        setBeta1(parseFloat(bestB1.toFixed(4)));
        setBeta2(parseFloat(bestB2.toFixed(4)));
        setBeta3(parseFloat(bestB3.toFixed(4)));
        setTau1(parseFloat(bestT1.toFixed(4)));
        setTau2(parseFloat(bestT2.toFixed(4)));
        
        setFitProgress(100);
        setTimeout(() => setIsFitting(false), 200);
      } else {
        setFitProgress(progress);
      }
    }, 150);
  };

  // Chart projection limits & functions for beautiful custom SVG mapping
  const plotConfig = useMemo(() => {
    const width = 640;
    const height = 300;
    const paddingLeft = 45;
    const paddingRight = 20;
    const paddingTop = 25;
    const paddingBottom = 40;

    // Domain bounds of maturity index (0y up to 30y)
    const minM = 0;
    const maxM = 30;

    // Range bounds of treasury rate yields
    const allRates = [
      ...marketPoints.map(p => p.marketYield), 
      ...continuousCurves.spots.map(c => c.yieldVal),
      ...continuousCurves.forwards.map(c => c.yieldVal),
      ...continuousCurves.shockedSpots.map(c => c.yieldVal)
    ];
    const minR = Math.max(0, Math.min(...allRates, 2) - 0.5);
    const maxR = Math.max(...allRates, 6.5) + 0.5;

    const getX = (m: number) => paddingLeft + (m / maxM) * (width - paddingLeft - paddingRight);
    const getY = (r: number) => height - paddingBottom - ((r - minR) / (maxR - minR)) * (height - paddingTop - paddingBottom);

    return { width, height, paddingLeft, paddingRight, paddingTop, paddingBottom, minM, maxM, minR, maxR, getX, getY };
  }, [marketPoints, continuousCurves]);

  // Convert smooth continuous coordinate data into exact SVG path strings
  const svgPaths = useMemo(() => {
    const spotsPoly = continuousCurves.spots.map(pt => `${plotConfig.getX(pt.maturity).toFixed(1)},${plotConfig.getY(pt.yieldVal).toFixed(1)}`).join(" ");
    const forwardsPoly = continuousCurves.forwards.map(pt => `${plotConfig.getX(pt.maturity).toFixed(1)},${plotConfig.getY(pt.yieldVal).toFixed(1)}`).join(" ");
    const shockedSpotsPoly = continuousCurves.shockedSpots.map(pt => `${plotConfig.getX(pt.maturity).toFixed(1)},${plotConfig.getY(pt.yieldVal).toFixed(1)}`).join(" ");
    
    return {
      spots: spotsPoly ? `M ${spotsPoly.replace(/,/g, " ").replace(/ /g, " L ")}` : "",
      forwards: forwardsPoly ? `M ${forwardsPoly.replace(/,/g, " ").replace(/ /g, " L ")}` : "",
      shockedSpots: shockedSpotsPoly ? `M ${shockedSpotsPoly.replace(/,/g, " ").replace(/ /g, " L ")}` : ""
    };
  }, [continuousCurves, plotConfig]);

  return (
    <div className="bg-[#0f0f0f] border border-white/10 p-5 rounded-xl space-y-6" id="interest-rate-term-structure-workspace">
      
      {/* Tab/Component Header Block */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-white/5 pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="p-1 px-2.5 bg-yellow-500/10 text-yellow-500 text-[9px] font-extrabold font-mono tracking-wider rounded uppercase flex items-center gap-1">
              <Activity className="w-2.5 h-2.5" /> Term Structure
            </span>
            <span className="p-1 px-2.5 bg-emerald-500/10 text-emerald-400 text-[9px] font-extrabold font-mono tracking-wider rounded uppercase flex items-center gap-1">
              <Sparkles className="w-2.5 h-2.5" /> Interpolation
            </span>
          </div>
          <h2 className="text-base font-bold text-white uppercase tracking-wider flex items-center gap-2">
            Interest Rate Term Structure Estimator
          </h2>
          <p className="text-xs text-white/45">
            Model the macroeconomic sovereign risk-free curve. Simulate spot yields and instantaneous forward premium rates through econometric models.
          </p>
        </div>

        <button
          onClick={() => setShowExplanation(!showExplanation)}
          className="text-xs font-mono px-3 py-1.5 bg-white/5 border border-white/10 rounded-lg text-white/60 hover:text-white flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
          type="button"
          id="toggle-curve-explanation-math"
        >
          <HelpCircle className="w-3.5 h-3.5 text-yellow-500" />
          <span>Curvature Math Principles</span>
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
            <div className="bg-white/[0.02] border border-white/5 rounded-lg p-4 space-y-3.5 text-[11px] leading-relaxed text-white/50 font-sans">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider">Nelson-Siegel &amp; Svensson Core Mechanics</h4>
              <p>
                In sovereign and debt capital markets, fitting a continuous mathematical model to discrete yields ensures consistent bond pricing and arbitrage-free curve calculations.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1 bg-black/45 p-3 rounded-lg border border-white/5">
                  <span className="font-bold text-white uppercase text-[10px] block">1. Nelson-Siegel Model (1987)</span>
                  <p className="text-[10px] text-white/40">
                    Calculates yields as a linear combination of Level ($\beta_0$), Slope ($\beta_1$), and Curvature ($\beta_2$). The decaying scale parameter ($\tau_1$) determines the maturity peak for hump/curvature shapes. Excellent for stable, monotonic, or simple hump shapes.
                  </p>
                </div>
                <div className="space-y-1 bg-black/45 p-3 rounded-lg border border-white/5">
                  <span className="font-bold text-white uppercase text-[10px] block">2. Svensson Extension (1994)</span>
                  <p className="text-[10px] text-white/40">
                    Expands Nelson-Siegel by adding a second curvature parameter ($\beta_3$) regulated by a secondary scale factor ($\tau_2$). This second hump term provides supreme mathematical flexibility, allowing the model to fit complex double-hump or S-shaped curves.
                  </p>
                </div>
              </div>
              <p>
                Furthermore, from the continuous zero yield curve, we analytically derive the **implied Instantaneous Forward Rate Curve** which outlines the market's expected short-term borrowing premium at future dates without requiring structural arbitrage matrices.
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Preset Curve environment selector */}
      <div className="bg-white/[0.01] border border-white/5 p-4 rounded-xl space-y-3" style={{ contentVisibility: "auto" }}>
        <span className="text-[10px] uppercase font-mono font-extrabold text-yellow-500 tracking-wider block">
          Macroeconomic Interest Rate Presets
        </span>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {Object.entries(PRESETS).map(([key, item]) => (
            <button
              key={key}
              onClick={() => handlePresetSelect(key as any)}
              className={`py-2 px-3 text-left rounded-lg border text-xs transition cursor-pointer select-none space-y-1 relative ${
                activePreset === key
                  ? "bg-yellow-500/10 border-yellow-500/30 text-white"
                  : "bg-black/35 border-white/5 text-white/45 hover:text-white/80 hover:bg-black/50"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold uppercase tracking-wider text-[10px]">{key} Curve</span>
                {activePreset === key && <Check className="w-3.5 h-3.5 text-yellow-500" />}
              </div>
              <span className="text-[10px] text-white/35 block leading-normal">{item.name.split(" (")[0]}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Main interactive area split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Left Column: Yield curve Plot + Error metrics */}
        <div className="lg:col-span-8 space-y-5">
          
          {/* Main SVG Plotting frame */}
          <div className="border border-white/10 bg-[#020202] rounded-xl p-4.5 relative" style={{ contentVisibility: "auto" }}>
            <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3 mb-4 pb-2 border-b border-white/5">
              <span className="text-[10.5px] font-mono uppercase text-white/40 tracking-wider flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5 text-yellow-500" />
                Treasury Curve Continuous Interpolation
              </span>

              {/* Curve Layer Toggle selectors */}
              <div className="flex rounded-lg bg-black/50 border border-white/5 p-0.5 text-[9px] font-mono shrink-0">
                <button
                  type="button"
                  onClick={() => setChartMode("spot")}
                  className={`px-2 py-1 rounded transition ${chartMode === "spot" ? "bg-yellow-500/15 text-yellow-500 font-bold" : "text-white/40 hover:text-white"}`}
                >
                  Spot Rates
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode("forward")}
                  className={`px-2 py-1 rounded transition ${chartMode === "forward" ? "bg-cyan-500/15 text-cyan-400 font-bold" : "text-white/40 hover:text-white"}`}
                >
                  Implied Fwds
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode("both")}
                  className={`px-2 py-1 rounded transition ${chartMode === "both" ? "bg-white/10 text-white font-bold" : "text-white/40 hover:text-white"}`}
                >
                  Both
                </button>
              </div>
            </div>

            {/* Custom SVG canvas */}
            <div className="relative">
              <svg
                width="100%"
                height={plotConfig.height}
                viewBox={`0 0 ${plotConfig.width} ${plotConfig.height}`}
                className="overflow-visible"
              >
                {/* Horizontal reference rate grid lines */}
                {[0, 1, 2, 3, 4, 5, 6, 7].map((rate) => {
                  if (rate < plotConfig.minR || rate > plotConfig.maxR) return null;
                  const yVal = plotConfig.getY(rate);
                  return (
                    <g key={`rgrid-${rate}`}>
                      <line
                        x1={plotConfig.paddingLeft}
                        y1={yVal}
                        x2={plotConfig.width - plotConfig.paddingRight}
                        y2={yVal}
                        stroke="rgba(255,255,255,0.03)"
                        strokeDasharray="2 3"
                      />
                      <text
                        x={plotConfig.paddingLeft - 8}
                        y={yVal + 3}
                        className="text-[8.5px] font-mono fill-white/25 font-bold"
                        textAnchor="end"
                      >
                        {rate.toFixed(1)}%
                      </text>
                    </g>
                  );
                })}

                {/* Vertical Maturity grid lines */}
                {[0, 1, 2, 3, 5, 7, 10, 20, 30].map((yr) => {
                  const xVal = plotConfig.getX(yr);
                  return (
                    <g key={`mgrid-${yr}`}>
                      <line
                        x1={xVal}
                        y1={plotConfig.paddingTop}
                        x2={xVal}
                        y2={plotConfig.height - plotConfig.paddingBottom}
                        stroke="rgba(255,255,255,0.03)"
                        strokeDasharray="2 3"
                      />
                      <text
                        x={xVal}
                        y={plotConfig.height - plotConfig.paddingBottom + 12}
                        className="text-[8 px] font-mono fill-white/25 text-center font-bold"
                        textAnchor="middle"
                      >
                        {yr === 0 ? "0" : `${yr}Y`}
                      </text>
                    </g>
                  );
                })}

                {/* 1. Continuous Spot zero-yield Fitted Curve */}
                {["spot", "both"].includes(chartMode) && svgPaths.spots && (
                  <path
                    d={svgPaths.spots}
                    fill="none"
                    stroke="#eab308"
                    strokeWidth="2"
                    strokeLinecap="round"
                    className="transition-all duration-300"
                  />
                )}

                {/* 2. Implied Continuous Forward Rate Curve */}
                {["forward", "both"].includes(chartMode) && svgPaths.forwards && (
                  <path
                    d={svgPaths.forwards}
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth="1.5"
                    strokeDasharray="3 2"
                    strokeLinecap="round"
                    className="transition-all duration-300 opacity-80"
                  />
                )}

                {/* Shocked Spot zero-yield Curve */}
                {["spot", "both"].includes(chartMode) && (parallelShock !== 0 || twistShock !== 0) && svgPaths.shockedSpots && (
                  <path
                    d={svgPaths.shockedSpots}
                    fill="none"
                    stroke="#f43f5e"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray="4 2"
                    className="transition-all duration-300 ease-out"
                  />
                )}

                {/* 3. Discrete Spot Yield points indicators from actual Treasuries */}
                {marketPoints.map((point, index) => {
                  const x = plotConfig.getX(point.maturity);
                  const y = plotConfig.getY(point.marketYield);
                  
                  // Calculate model prediction coordinate for comparison vertical dashes
                  const fittedY = plotConfig.getY(getCalculatedYield(point.maturity, beta0, beta1, beta2, beta3, tau1, tau2));

                  return (
                    <g key={`tpt-${index}`} className="group/dot">
                      {/* Vertical spreads error indicator line */}
                      <line
                        x1={x}
                        y1={y}
                        x2={x}
                        y2={fittedY}
                        stroke="rgba(239,68,68,0.4)"
                        strokeWidth="1"
                        strokeDasharray="2 2"
                      />
                      <circle
                        cx={x}
                        cy={y}
                        r="6"
                        className="fill-yellow-500/10 stroke-none group-hover/dot:fill-yellow-500/25 transition-all"
                      />
                      <circle
                        cx={x}
                        cy={y}
                        r="3.5"
                        className="fill-black stroke-yellow-500 stroke-[1.5] cursor-pointer transition-transform duration-200 group-hover/dot:scale-125"
                      />
                      {/* Hover stats label */}
                      <text
                        x={x}
                        y={y - 10}
                        className="text-[8.5px] font-mono fill-white opacity-0 group-hover/dot:opacity-100 transition-opacity font-bold bg-black"
                        textAnchor="middle"
                      >
                        {point.marketYield.toFixed(2)}% ({point.label})
                      </text>
                    </g>
                  );
                })}

                {/* X Axis label title */}
                <text
                  x={(plotConfig.width + plotConfig.paddingLeft - plotConfig.paddingRight) / 2}
                  y={plotConfig.height - 8}
                  className="text-[9px] font-mono fill-white/30 uppercase tracking-widest text-center"
                  textAnchor="middle"
                >
                  Maturity Duration (Tenor years)
                </text>
              </svg>

              {/* Floating Chart Legenda */}
              <div className="absolute top-2.5 right-4 bg-black/60 border border-white/5 px-3 py-1.5 rounded-lg text-[9.5px] font-mono space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-[2px] bg-yellow-500 block" />
                  <span className="text-white/60">Fitted Zero Yield (Spot)</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-[2px] bg-cyan-400 stroke-dasharray block" style={{ borderBottom: "1px dashed #22d3ee" }} />
                  <span className="text-white/60">Implied Instantaneous Forward</span>
                </div>
                {(parallelShock !== 0 || twistShock !== 0) && (
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-[2px] bg-rose-500 block" style={{ borderBottom: "1.5px dashed #f43f5e" }} />
                    <span className="text-rose-400 font-bold">Shocked Spot Yield</span>
                  </div>
                )}
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full border border-yellow-500 bg-black block" />
                  <span className="text-white/60">Market Treasury rates</span>
                </div>
              </div>
            </div>
          </div>

          {/* Model Fitting Performance Scoreboard Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4" id="curve-fitting-statistics">
            <div className="bg-white/[0.01] border border-white/5 rounded-xl p-3.5 space-y-1.5 text-center">
              <span className="text-[9.5px] font-mono text-white/30 uppercase block">Fitting Loss (SSE)</span>
              <div className="text-base font-bold font-mono text-white leading-none">
                {fittingStats.sse.toFixed(4)}
              </div>
              <span className="text-[9px] text-white/40 block leading-tight font-sans">Sum of Squared Errors</span>
            </div>

            <div className="bg-white/[0.01] border border-white/5 rounded-xl p-3.5 space-y-1.5 text-center">
              <span className="text-[9.5px] font-mono text-white/30 uppercase block">Residual standard error</span>
              <div className="text-base font-bold font-mono text-white leading-none">
                {fittingStats.rmse.toFixed(4)}%
              </div>
              <span className="text-[9px] text-white/40 block leading-tight font-sans">Root Mean Squared dispersion</span>
            </div>

            <div className="bg-[#0c0c0c] border border-white/10 rounded-xl p-3.5 space-y-1.5 text-center relative overflow-hidden">
              <div className="absolute top-0 inset-x-0 h-[2px] bg-gradient-to-r from-yellow-500 via-cyan-400 to-emerald-500" />
              <span className="text-[9.5px] font-mono text-white/30 uppercase block">Model Quality (R²)</span>
              <div className="text-base font-bold font-mono text-emerald-400 leading-none">
                {(fittingStats.rSquared * 100).toFixed(2)}%
              </div>
              <span className="text-[9px] text-white/40 block leading-tight font-sans">Proportion of variance explained</span>
            </div>
          </div>
        </div>

        {/* Right Column: Mathematical controllers, auto fittings sliders */}
        <div className="lg:col-span-4 space-y-5">
          
          {/* Optimization fitting controls dashboard block */}
          <div className="bg-white/[0.01] border border-white/5 rounded-xl p-4.5 space-y-4" style={{ contentVisibility: "auto" }}>
            <span className="text-[10px] uppercase font-mono font-extrabold text-yellow-500 tracking-wider block border-b border-white/5 pb-2">
              Econometric Model Solver
            </span>

            {/* Model Type selection tabs */}
            <div className="space-y-1.5">
              <label className="text-[10px] text-white/40 uppercase font-mono block">Curve Fitting Algorithm</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setModelType("nelson-siegel");
                    setBeta3(0); // clear second hump
                  }}
                  className={`py-2 px-3 text-xs font-bold rounded-lg border transition text-center cursor-pointer ${
                    modelType === "nelson-siegel"
                      ? "bg-yellow-500/10 border-yellow-500/40 text-yellow-500"
                      : "bg-black/45 border-white/5 text-white/50 hover:bg-black"
                  }`}
                >
                  Nelson-Siegel
                </button>
                <button
                  type="button"
                  onClick={() => setModelType("svensson")}
                  className={`py-2 px-3 text-xs font-bold rounded-lg border transition text-center cursor-pointer ${
                    modelType === "svensson"
                      ? "bg-yellow-500/10 border-yellow-500/40 text-yellow-500"
                      : "bg-black/45 border-white/5 text-white/50 hover:bg-black"
                  }`}
                >
                  Svensson Model
                </button>
              </div>
            </div>

            {/* Auto Fitting trigger Button with loading progress indicator */}
            <div className="space-y-2 pt-1">
              <button
                onClick={runAutoFitSolver}
                disabled={isFitting}
                className="w-full py-2.5 bg-yellow-500 hover:bg-yellow-400 text-black rounded-lg text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition cursor-pointer select-none disabled:opacity-50"
                type="button"
                id="solve-treasury-fitting-now"
              >
                <RefreshCw className={`w-4 h-4 ${isFitting ? "animate-spin" : ""}`} />
                <span>{isFitting ? `Fitting... ${fitProgress}%` : "Auto-Fit Parameters"}</span>
              </button>

              {isFitting && (
                <div className="h-1 w-full bg-white/5 rounded-full overflow-hidden">
                  <div className="h-full bg-yellow-500 transition-all duration-150" style={{ width: `${fitProgress}%` }} />
                </div>
              )}
            </div>

            {/* Parameters manual control inputs block */}
            <div className="space-y-3 pt-3 border-t border-white/5" id="model-parameters-dashboard">
              <div className="flex items-center gap-1.5 justify-between">
                <span className="text-[10px] uppercase font-mono font-bold text-white/55">Adjust Model Coefficients</span>
                <Sliders className="w-3.5 h-3.5 text-white/30" />
              </div>

              {/* Beta0 slider */}
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-mono">
                  <span className="text-white/40">Beta-0 (Long asymptote / level):</span>
                  <span className="text-yellow-400 font-bold">{beta0.toFixed(3)}%</span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="15.0"
                  step="0.05"
                  value={beta0}
                  onChange={(e) => setBeta0(parseFloat(e.target.value))}
                  className="w-full accent-yellow-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                />
              </div>

              {/* Beta1 slider */}
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-mono">
                  <span className="text-white/40">Beta-1 (Short slope coefficient):</span>
                  <span className={`font-bold ${beta1 < 0 ? "text-rose-400" : "text-emerald-400"}`}>{beta1.toFixed(3)}%</span>
                </div>
                <input
                  type="range"
                  min="-15.0"
                  max="15.0"
                  step="0.05"
                  value={beta1}
                  onChange={(e) => setBeta1(parseFloat(e.target.value))}
                  className="w-full accent-yellow-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                />
              </div>

              {/* Beta2 slider */}
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-mono">
                  <span className="text-white/40">Beta-2 (Medium curvature hump):</span>
                  <span className={`font-bold ${beta2 < 0 ? "text-rose-400" : "text-emerald-400"}`}>{beta2.toFixed(3)}%</span>
                </div>
                <input
                  type="range"
                  min="-15.0"
                  max="20.0"
                  step="0.05"
                  value={beta2}
                  onChange={(e) => setBeta2(parseFloat(e.target.value))}
                  className="w-full accent-yellow-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                />
              </div>

              {/* Svensson exclusive parameters: Beta3  */}
              {modelType === "svensson" && (
                <div className="space-y-1 animate-fadeIn">
                  <div className="flex justify-between text-[10px] font-mono">
                    <span className="text-white/40">Beta-3 (Svensson extra hump):</span>
                    <span className="text-cyan-400 font-bold">{beta3.toFixed(3)}%</span>
                  </div>
                  <input
                    type="range"
                    min="-15.0"
                    max="15.0"
                    step="0.05"
                    value={beta3}
                    onChange={(e) => setBeta3(parseFloat(e.target.value))}
                    className="w-full accent-cyan-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                  />
                </div>
              )}

              {/* Tau1 Decay parameter slider */}
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-mono">
                  <span className="text-white/40">Tau-1 (Hump peak decay years):</span>
                  <span className="text-amber-500 font-bold">{tau1.toFixed(2)}y</span>
                </div>
                <input
                  type="range"
                  min="0.1"
                  max="10.0"
                  step="0.05"
                  value={tau1}
                  onChange={(e) => setTau1(parseFloat(e.target.value))}
                  className="w-full accent-yellow-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                />
              </div>

              {/* Svensson exclusive parameters: Tau 2 */}
              {modelType === "svensson" && (
                <div className="space-y-1 animate-fadeIn">
                  <div className="flex justify-between text-[10px] font-mono">
                    <span className="text-white/40">Tau-2 (Svensson scale years):</span>
                    <span className="text-cyan-400 font-bold">{tau2.toFixed(2)}y</span>
                  </div>
                  <input
                    type="range"
                    min="0.5"
                    max="15.0"
                    step="0.1"
                    value={tau2}
                    onChange={(e) => setTau2(parseFloat(e.target.value))}
                    className="w-full accent-cyan-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Stressed Yield & Risk Shock Simulator Panel */}
          <div className="bg-white/[0.01] border border-white/5 rounded-xl p-4.5 space-y-4" style={{ contentVisibility: "auto" }} id="stress-test-yield-shock-card">
            <div className="flex items-center justify-between border-b border-white/5 pb-2">
              <span className="text-[10px] uppercase font-mono font-extrabold text-rose-500 tracking-wider block">
                Stress Test &amp; Shift Simulator
              </span>
              {(parallelShock !== 0 || twistShock !== 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setParallelShock(0);
                    setTwistShock(0);
                  }}
                  className="text-[9px] text-rose-400 font-mono hover:text-white bg-rose-500/10 border border-rose-500/20 px-2 py-0.5 rounded transition cursor-pointer"
                >
                  Reset Shock
                </button>
              )}
            </div>

            <div className="space-y-4">
              {/* Parallel Shift Slider */}
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-mono">
                  <span className="text-white/40">Parallel Rate Shift:</span>
                  <span className={`font-bold ${parallelShock > 0 ? "text-rose-400" : parallelShock < 0 ? "text-emerald-400" : "text-white/60"}`}>
                    {parallelShock > 0 ? "+" : ""}{parallelShock} bps ({ (parallelShock/100).toFixed(2) }%)
                  </span>
                </div>
                <input
                  type="range"
                  min="-300"
                  max="300"
                  step="5"
                  value={parallelShock}
                  onChange={(e) => setParallelShock(parseInt(e.target.value))}
                  className="w-full accent-rose-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                />
              </div>

              {/* Angle/Twist Steepener Slider */}
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-mono">
                  <span className="text-white/40">Curve Twist rotation (5Y Pivot):</span>
                  <span className={`font-bold ${twistShock > 0 ? "text-amber-400" : twistShock < 0 ? "text-cyan-400" : "text-white/60"}`}>
                    {twistShock > 0 ? "Steepener " : twistShock < 0 ? "Flattener " : ""}{twistShock > 0 ? "+" : ""}{twistShock} bps
                  </span>
                </div>
                <input
                  type="range"
                  min="-300"
                  max="300"
                  step="5"
                  value={twistShock}
                  onChange={(e) => setTwistShock(parseInt(e.target.value))}
                  className="w-full accent-rose-500 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                />
                <p className="text-[8.5px] text-white/35 font-normal leading-normal">
                  Pivots at the 5-year duration point. Rotates &amp; flexes long maturities relative to the short end.
                </p>
              </div>
            </div>
          </div>

          {/* Custom Bond Pricing & Pricing Impact Panel */}
          <div className="bg-[#0b0b0b] border border-white/5 rounded-xl p-4.5 space-y-4 relative overflow-hidden" id="bond-valuation-simulation-card">
            {/* Soft background glow if shocked */}
            {(parallelShock !== 0 || twistShock !== 0) && (
              <div className="absolute inset-0 bg-rose-500/[0.02] pointer-events-none" />
            )}
            
            <div className="flex items-center gap-1.5 justify-between border-b border-white/5 pb-2">
              <span className="text-[10px] uppercase font-mono font-extrabold text-[#22d3ee] tracking-wider block">
                Bond Pricing Model Sensitivity
              </span>
              <span className="p-0.5 px-1.5 bg-cyan-500/10 text-cyan-400 text-[8.5px] font-extrabold font-mono tracking-wider rounded uppercase">
                Valuation Engine
              </span>
            </div>

            <div className="space-y-3.5">
              {/* Maturity years slider */}
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-mono">
                  <span className="text-white/40">Bond maturity term:</span>
                  <span className="text-[#22d3ee] font-bold">{customBondMaturity} Years</span>
                </div>
                <input
                  type="range"
                  min="1"
                  max="30"
                  step="1"
                  value={customBondMaturity}
                  onChange={(e) => setCustomBondMaturity(parseInt(e.target.value))}
                  className="w-full accent-cyan-400 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                />
              </div>

              {/* Coupon Rate slider */}
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-mono">
                  <span className="text-white/40">Annual coupon rate ($1,000 Face):</span>
                  <span className="text-[#22d3ee] font-bold">{customBondCoupon.toFixed(2)}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="15.0"
                  step="0.25"
                  value={customBondCoupon}
                  onChange={(e) => setCustomBondCoupon(parseFloat(e.target.value))}
                  className="w-full accent-cyan-400 h-1 bg-white/10 rounded-lg appearance-none cursor-pointer"
                />
              </div>

              {/* Valuation Dashboard Grid */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/5">
                <div className="bg-black/30 p-2.5 rounded-lg border border-white/5 space-y-1 text-center">
                  <span className="text-[8.5px] uppercase font-mono text-white/35 block">Baseline Price</span>
                  <span className="text-sm font-extrabold text-white font-mono block">
                    ${bondValuation.basePrice.toFixed(2)}
                  </span>
                  <span className="text-[8px] text-white/30 block">At fitted spot yields</span>
                </div>

                <div className={`p-2.5 rounded-lg border text-center space-y-1 transition duration-300 ${
                  parallelShock === 0 && twistShock === 0 
                  ? "bg-black/30 border-white/5" 
                  : "bg-rose-500/5 border-rose-500/20"
                }`}>
                  <span className="text-[8.5px] uppercase font-mono text-white/35 block">Stressed Price</span>
                  <span className={`text-sm font-extrabold font-mono block transition-colors duration-300 ${
                     bondValuation.absChange < -0.01 ? "text-rose-400 animate-pulse" : bondValuation.absChange > 0.01 ? "text-emerald-400 animate-pulse" : "text-white"
                  }`}>
                    ${bondValuation.shockedPrice.toFixed(2)}
                  </span>
                  <span className="text-[8px] text-white/30 block">Under applied shock</span>
                </div>
              </div>

              {/* Pricing Delta Block */}
              {(parallelShock !== 0 || twistShock !== 0) && (
                <div className={`p-2 rounded-lg border text-center font-mono space-y-1 transition duration-300 ${
                  bondValuation.absChange < 0 
                  ? "bg-rose-500/10 border-rose-500/20 text-rose-300" 
                  : "bg-emerald-500/10 border-emerald-500/20 text-emerald-300"
                }`}>
                  <div className="text-[9px] uppercase text-white/40">Indured Valuation Impact</div>
                  <div className="text-xs font-extrabold flex items-center justify-center gap-1.5">
                    {bondValuation.absChange < 0 ? "↓" : "↑"} 
                    {bondValuation.absChange < 0 ? "-" : "+"}${Math.abs(bondValuation.absChange).toFixed(2)} 
                    ({bondValuation.pctChange < 0 ? "" : "+"}{bondValuation.pctChange.toFixed(2)}%)
                  </div>
                </div>
              )}

              {/* Sensitivities parameters (Duration / Convexity approximations) */}
              <div className="bg-black/40 p-3 rounded-lg border border-white/5 grid grid-cols-2 gap-2 text-center text-xs font-mono">
                <div className="space-y-0.5 border-r border-white/5 pr-2">
                  <span className="text-[8px] uppercase text-white/35 block">Macaulay Duration</span>
                  <span className="text-[#22d3ee] font-bold text-[11px] block">{bondValuation.macDuration.toFixed(2)}y</span>
                </div>
                <div className="space-y-0.5 pl-2">
                  <span className="text-[8px] uppercase text-white/35 block">Modified Duration</span>
                  <span className="text-[#22d3ee] font-bold text-[11px] block">{bondValuation.modDuration.toFixed(2)}y</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Grid containing sliders to modify specific market Treasury rates */}
      <div className="bg-white/[0.01] border border-white/5 rounded-xl p-5 space-y-4" style={{ contentVisibility: "auto" }}>
        <div className="flex items-center gap-1.5 justify-between border-b border-white/5 pb-2">
          <span className="text-[10px] uppercase font-mono font-extrabold text-white/55 tracking-wider block">
            Market Treasury Curve Durations Slider (Interactive Input Matrix)
          </span>
          <span className="text-[9px] font-mono text-white/30 hidden sm:inline">Modify individual points to simulate custom shocks</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 lg:grid-cols-11 gap-3.5">
          {marketPoints.map((point, i) => (
            <div key={point.label} className="bg-black/45 hover:bg-black p-2.5 rounded-lg border border-white/5 space-y-2 text-center text-xs font-mono">
              <div className="flex justify-between items-center text-[10px] text-white/40">
                <span className="font-extrabold text-white/60">{point.label}</span>
                <span>{point.maturity < 1 ? `${(point.maturity * 12).toFixed(0)}M` : `${point.maturity}Y`}</span>
              </div>
              <div className="text-sm font-bold text-yellow-500">
                {point.marketYield.toFixed(2)}%
              </div>
              <input
                type="range"
                min="0.5"
                max="8.0"
                step="0.05"
                value={point.marketYield}
                onChange={(e) => handlePointChange(i, parseFloat(e.target.value))}
                className="w-full accent-yellow-500 h-1 bg-white/5 roundedappearance-none cursor-pointer"
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
