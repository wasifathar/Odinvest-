/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface BlackScholesInput {
  spotPrice: number;     // S
  strikePrice: number;   // K
  timeToMaturity: number; // T in years (e.g. 0.5 for 6 months)
  riskFreeRate: number;  // r (decimal, e.g. 0.05)
  volatility: number;    // sigma (decimal, e.g. 0.25)
}

export interface OptionResult {
  price: number;
  delta: number;
  gamma: number;
  theta: number;
  vega: number;
  rho: number;
}

export interface BlackScholesOutput {
  call: OptionResult;
  put: OptionResult;
}

export interface MonteCarloInput {
  spotPrice: number;
  drift: number;         // mu (decimal, expected return)
  volatility: number;    // sigma (decimal)
  timeHorizon: number;   // T in years
  numPaths: number;      // e.g. 50
  numSteps: number;      // e.g. 100
  targetStrike?: number; // Optional strike to calculate probability of ending ITM
}

export interface SimulationResult {
  timeSlots: number[];   // [0, dt, 2dt, ... T]
  paths: number[][];     // Array of individual path steps
  expectedTerminal: number;
  actualStdDev: number;
  terminalValues: number[];
  itmProbabilityCall: number; // probability S_T > targetStrike
  itmProbabilityPut: number;  // probability S_T < targetStrike
}

export interface PortfolioAsset {
  id: string;
  name: string;
  expectedReturn: number; // decimal (e.g., 0.12)
  volatility: number;     // decimal (e.g., 0.20)
  weight: number;         // decimal (e.g., 0.25)
  color: string;
  ticker?: string;
}

export interface PortfolioStats {
  expectedReturn: number;
  volatility: number;
  sharpeRatio: number;
}

export interface EfficientFrontierPoint {
  volatility: number;
  expectedReturn: number;
  sharpeRatio: number;
  weights?: number[];
}

export interface FormulaReference {
  id: string;
  title: string;
  category: "Stochastic Calculus" | "Options Pricing" | "Risk Management" | "Time Series";
  latexFormula: string;
  explanation: string;
  exampleProblem: string;
  codeSnippet: string; // Python or C++ pricing snippet
}

export interface QuizQuestion {
  id: string;
  category: "Stochastic Calculus" | "Derivatives" | "Probability" | "Portfolio Theory" | "Market Microstructure";
  difficulty: "Easy" | "Medium" | "Hard";
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}
