/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BlackScholesInput, BlackScholesOutput, OptionResult, MonteCarloInput, SimulationResult, PortfolioAsset, PortfolioStats, EfficientFrontierPoint } from "../types";

// Standard Normal Cumulative Distribution Function (Phi)
// Uses highly accurate Abramowitz and Stegun approximation (error < 7.5e-8)
export function normalCDF(x: number): number {
  if (x < 0) {
    return 1 - normalCDF(-x);
  }
  const b1 = 0.319381530;
  const b2 = -0.356563782;
  const b3 = 1.781477937;
  const b4 = -1.821255978;
  const b5 = 1.330274429;
  const p = 0.2316419;
  const c = 0.39894228; // 1 / sqrt(2 * pi)

  const t = 1.0 / (1.0 + p * x);
  const pdfVal = c * Math.exp(-0.5 * x * x);
  const cdf = 1.0 - pdfVal * (b1 * t + b2 * t * t + b3 * Math.pow(t, 3) + b4 * Math.pow(t, 4) + b5 * Math.pow(t, 5));
  return cdf;
}

// Standard Normal Probability Density Function (phi)
export function normalPDF(x: number): number {
  return (1 / Math.sqrt(2 * Math.PI)) * Math.exp(-0.5 * x * x);
}

// Black-Scholes pricing and Greeks calculator
export function calculateBlackScholes(input: BlackScholesInput): BlackScholesOutput {
  const S = Math.max(0.0001, input.spotPrice);
  const K = Math.max(0.0001, input.strikePrice);
  const T = Math.max(0.0001, input.timeToMaturity);
  const r = input.riskFreeRate;
  const sigma = Math.max(0.0001, input.volatility);

  const d1 = (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) / (sigma * Math.sqrt(T));
  const d2 = d1 - sigma * Math.sqrt(T);

  const N_d1 = normalCDF(d1);
  const N_d2 = normalCDF(d2);
  const N_minus_d1 = normalCDF(-d1);
  const N_minus_d2 = normalCDF(-d2);
  const phi_d1 = normalPDF(d1);

  const discount = Math.exp(-r * T);

  // Prices
  const callPrice = S * N_d1 - K * discount * N_d2;
  const putPrice = K * discount * N_minus_d2 - S * N_minus_d1;

  // Delta
  const callDelta = N_d1;
  const putDelta = N_d1 - 1;

  // Gamma (Call & Put are identical)
  const gamma = phi_d1 / (S * sigma * Math.sqrt(T));

  // Vega (Call & Put are identical, expressed in $/percentage-point divided by 100 or as standard)
  const vegaUnit = S * phi_d1 * Math.sqrt(T); // Normal vega
  const vega = vegaUnit / 100; // Vega for a 1% change in vol

  // Theta (Call & Put, annualized then divided by 365 to get daily Theta)
  const callThetaAnnual = -(S * phi_d1 * sigma) / (2 * Math.sqrt(T)) - r * K * discount * N_d2;
  const putThetaAnnual = -(S * phi_d1 * sigma) / (2 * Math.sqrt(T)) + r * K * discount * N_minus_d2;
  const callTheta = callThetaAnnual / 365;
  const putTheta = putThetaAnnual / 365;

  // Rho (Call & Put, for 1% change in interest rate)
  const callRhoAnnual = K * T * discount * N_d2;
  const putRhoAnnual = -K * T * discount * N_minus_d2;
  const callRho = callRhoAnnual / 100;
  const putRho = putRhoAnnual / 100;

  return {
    call: {
      price: callPrice,
      delta: callDelta,
      gamma: gamma,
      theta: callTheta,
      vega: vega,
      rho: callRho
    },
    put: {
      price: putPrice,
      delta: putDelta,
      gamma: gamma,
      theta: putTheta,
      vega: vega,
      rho: putRho
    }
  };
}

/**
 * Calculates Implied Volatility from a given market premium using the Bisection method.
 * Robust fallback bounds are established and solved iteratively with error tolerance.
 */
export function calculateImpliedVolatility(
  spotPrice: number,
  strikePrice: number,
  timeToMaturity: number,
  riskFreeRate: number,
  marketPrice: number,
  optionType: "call" | "put"
): number | null {
  const S = Math.max(0.0001, spotPrice);
  const K = Math.max(0.0001, strikePrice);
  const T = Math.max(0.0001, timeToMaturity);
  const r = riskFreeRate;

  // Theoretical boundaries for arbitrage-free Black-Scholes pricing
  const discount = Math.exp(-r * T);
  const intrinsicVal = optionType === "call"
    ? Math.max(0, S - K * discount)
    : Math.max(0, K * discount - S);

  const maxPrice = optionType === "call" ? S : K * discount;

  // If the premium is lower than the absolute theoretical minimum (intrinsic value),
  // or higher than the absolute theoretical maximum positive payoff, standard BSM cannot solve.
  if (marketPrice <= intrinsicVal) {
    return 0.0001; // Floor value representing practically zero volatility
  }
  if (marketPrice >= maxPrice) {
    return 5.0; // Ceiling representation
  }

  let lowVol = 0.0001;
  let highVol = 5.0; // 500% volatility cap
  const tolerance = 1e-6;
  const maxIterations = 100;
  let midVol = 0.25;

  for (let i = 0; i < maxIterations; i++) {
    midVol = (lowVol + highVol) / 2;
    const calc = calculateBlackScholes({
      spotPrice: S,
      strikePrice: K,
      timeToMaturity: T,
      riskFreeRate: r,
      volatility: midVol
    });

    const calculatedPrice = optionType === "call" ? calc.call.price : calc.put.price;
    const diff = calculatedPrice - marketPrice;

    if (Math.abs(diff) < tolerance) {
      return midVol;
    }

    if (diff > 0) {
      highVol = midVol;
    } else {
      lowVol = midVol;
    }
  }

  return midVol;
}

// Generate Standard Normal Random Number using Box-Muller Transform
export function getBoxMullerNormal(): number {
  let u = 0, v = 0;
  while(u === 0) u = Math.random(); 
  while(v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

// Monte Carlo simulation for Geometric Brownian Motion
export function simulateGBM(input: MonteCarloInput): SimulationResult {
  const S0 = input.spotPrice;
  const mu = input.drift;
  const sigma = input.volatility;
  const T = input.timeHorizon;
  const steps = input.numSteps;
  const paths = input.numPaths;
  const strike = input.targetStrike ?? S0;

  const dt = T / steps;
  const timeSlots: number[] = [];
  for (let i = 0; i <= steps; i++) {
    timeSlots.push(i * dt);
  }

  const generatedPaths: number[][] = [];
  const terminalValues: number[] = [];

  for (let p = 0; p < paths; p++) {
    const singlePath = [S0];
    let currentS = S0;
    for (let s = 1; s <= steps; s++) {
      const z = getBoxMullerNormal();
      // dS = mu * S * dt + sigma * S * dW
      // S_t+dt = S_t * exp((mu - 0.5 * sigma^2)*dt + sigma * sqrt(dt) * Z)
      const exponent = (mu - 0.5 * sigma * sigma) * dt + sigma * Math.sqrt(dt) * z;
      currentS = currentS * Math.exp(exponent);
      singlePath.push(Math.max(0.0001, currentS)); // Stock price can never be negative
    }
    generatedPaths.push(singlePath);
    terminalValues.push(currentS);
  }

  // Summary Metrics
  const sumTerminal = terminalValues.reduce((a, b) => a + b, 0);
  const expectedTerminal = sumTerminal / paths;

  // Actual Terminal StdDev
  const variance = terminalValues.reduce((a, b) => a + Math.pow(b - expectedTerminal, 2), 0) / (paths - 1 || 1);
  const actualStdDev = Math.sqrt(variance);

  // Terminal ITM Probability
  const itmPathsCall = terminalValues.filter(val => val > strike).length;
  const itmProbabilityCall = itmPathsCall / paths;
  const itmProbabilityPut = (paths - itmPathsCall) / paths;

  return {
    timeSlots,
    paths: generatedPaths,
    expectedTerminal,
    actualStdDev,
    terminalValues,
    itmProbabilityCall,
    itmProbabilityPut,
  };
}

// Asset pre-loaded correlation matrix:
// 0: Tech Stock (Equities)
// 1: US Govt Bonds (Fixed Income)
// 2: Gold (Commodity)
// 3: Crypto (Alternatives)
export const CORRELATION_MATRIX = [
  [1.00, -0.15,  0.10,  0.45], // Tech
  [-0.15, 1.00,  0.25, -0.20], // Bonds
  [0.10,  0.25,  1.00,  0.05], // Gold
  [0.45, -0.20,  0.05,  1.00]  // Crypto
];

// Returns portfolio statistics (expected return and volatility)
export function getPortfolioStats(assets: PortfolioAsset[]): PortfolioStats {
  let expectedReturn = 0;
  // asset weights must sum to 1 in formulas, normalized internally
  const sumWeights = assets.reduce((a, b) => a + b.weight, 0) || 1;
  const normalizedWeights = assets.map(a => a.weight / sumWeights);

  // Expected portfolio return: Sum of weight * return
  assets.forEach((asset, idx) => {
    expectedReturn += normalizedWeights[idx] * asset.expectedReturn;
  });

  // Expected portfolio variance calculation
  // sigma^2 = sum_i(w_i^2 * s_i^2) + 2 * sum_i sum_j>i (w_i * w_j * s_i * s_j * rho_ij)
  let variance = 0;
  for (let i = 0; i < assets.length; i++) {
    const w_i = normalizedWeights[i];
    const s_i = assets[i].volatility;
    variance += w_i * w_i * s_i * s_i;

    for (let j = i + 1; j < assets.length; j++) {
      const w_j = normalizedWeights[j];
      const s_j = assets[j].volatility;
      const correlation = CORRELATION_MATRIX[i][j];
      variance += 2 * w_i * w_j * s_i * s_j * correlation;
    }
  }

  const riskFreeRate = 0.04; // 4% constant for Sharpe Ratio
  const volatility = Math.sqrt(Math.max(0.00001, variance));
  const sharpeRatio = (expectedReturn - riskFreeRate) / volatility;

  return {
    expectedReturn,
    volatility,
    sharpeRatio
  };
}

// Generate the Modern Portfolio Theory cloud for visualization
// Simulates 1200 random portfolio weights to construct the efficient frontier approximation
export function generatePortfolioCloud(assets: PortfolioAsset[], riskFree: number = 0.04): { cloud: EfficientFrontierPoint[], frontier: EfficientFrontierPoint[], maxSharpePoint?: EfficientFrontierPoint } {
  const points: EfficientFrontierPoint[] = [];
  const numPortfolios = 1200;

  for (let i = 0; i < numPortfolios; i++) {
    // Generate random weights that sum to 1
    const rWeights = assets.map(() => Math.random());
    const rSum = rWeights.reduce((a, b) => a + b, 0) || 1;
    const normWeights = rWeights.map(w => w / rSum);

    // Calc return
    let expectedRet = 0;
    assets.forEach((asset, idx) => {
      expectedRet += normWeights[idx] * asset.expectedReturn;
    });

    // Calc risk
    let variance = 0;
    for (let x = 0; x < assets.length; x++) {
      const w_x = normWeights[x];
      const s_x = assets[x].volatility;
      variance += w_x * w_x * s_x * s_x;
      for (let y = x + 1; y < assets.length; y++) {
        const w_y = normWeights[y];
        const s_y = assets[y].volatility;
        const correlation = CORRELATION_MATRIX[x][y];
        variance += 2 * w_x * w_y * s_x * s_y * correlation;
      }
    }
    const vol = Math.sqrt(Math.max(0.00001, variance));
    const sharpe = (expectedRet - riskFree) / vol;

    points.push({
      volatility: vol,
      expectedReturn: expectedRet,
      sharpeRatio: sharpe,
      weights: normWeights
    });
  }

  // Find point with highest Sharpe
  let maxSharpePoint: EfficientFrontierPoint | undefined = undefined;
  for (const point of points) {
    if (!maxSharpePoint || point.sharpeRatio > maxSharpePoint.sharpeRatio) {
      maxSharpePoint = point;
    }
  }

  // To find the Efficient Frontier branch, represent points clustered by Return bins,
  // and for each Return bin find the portfolio with the SMALLEST volatility.
  // This traces out the left boundaries.
  const numBins = 24;
  const minReturn = Math.min(...points.map(p => p.expectedReturn));
  const maxReturn = Math.max(...points.map(p => p.expectedReturn));
  const binSize = (maxReturn - minReturn) / numBins;

  const frontierMap = new Map<number, EfficientFrontierPoint>();

  for (let point of points) {
    const binIndex = Math.floor((point.expectedReturn - minReturn) / binSize);
    const existing = frontierMap.get(binIndex);
    if (!existing || point.volatility < existing.volatility) {
      frontierMap.set(binIndex, point);
    }
  }

  // Convert map values to sorted array
  const frontier = Array.from(frontierMap.values()).sort((a, b) => a.expectedReturn - b.expectedReturn);

  return {
    cloud: points,
    frontier,
    maxSharpePoint
  };
}
