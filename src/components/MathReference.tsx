/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useMemo } from "react";
import { FormulaReference } from "../types";
import { BookOpen, Copy, Check, Terminal, CheckCircle2, Circle, Search, X, Sparkles, HelpCircle, AlertCircle, Loader2, Calculator } from "lucide-react";
import GammaScalpingSimulator from "./GammaScalpingSimulator";
import { MathFormula, MathTextRenderer } from "./MathRenderer";

interface SdePreset {
  name: string;
  equation: string;
  condition: string;
  description: string;
}

interface CalculusPreset {
  name: string;
  expression: string;
  variable: string;
  condition: string;
  description: string;
}

const calculusPresets: CalculusPreset[] = [
  {
    name: "Black-Scholes Delta (Call Option)",
    expression: "C(S, K, r, tau, sigma) = S * N(d_1) - K * e^{-r * tau} * N(d_2)",
    variable: "S",
    condition: "Differentiate option price C with respect to spot stock price S to derive Delta = N(d_1).",
    description: "Derive the most fundamental option hedge parameter, mapping underlying stock price changes."
  },
  {
    name: "Portfolio Variance (2-Asset Minimum Variance)",
    expression: "Var_p = w^2 * sigma_1^2 + (1 - w)^2 * sigma_2^2 + 2 * w * (1 - w) * Cov_{1,2}",
    variable: "w",
    condition: "Differentiate Var_p with respect to asset weight w and solve for the optimal w* that minimizes portfolio risk.",
    description: "Differentiate portfolio risk exposure to solve for the standard Markowitz Minimum Variance weight."
  },
  {
    name: "Bond Price Macaulay Duration Sensitivity",
    expression: "P(y) = Sum_{t=1}^T [ C / (1 + y)^t ] + M / (1 + y)^T",
    variable: "y",
    condition: "Differentiate Bond Price P with respect to discount yield y. Relate dP/dy to Modified and Macaulay Duration.",
    description: "Apply standard calculus power rule and fractions to derive bond rate price sensitivity equations."
  },
  {
    name: "Standard Option Theta (Time Decay)",
    expression: "C(S, K, r, tau, sigma) = S * N(d_1) - K * e^{-r * tau} * N(d_2)",
    variable: "tau",
    condition: "Derive the rate of option premium decay over time by taking the partial derivative dC/d_tau.",
    description: "Measure option profile time decay dynamics by differentiating option value with respect to time-to-maturity."
  },
  {
    name: "CRR Risk-Neutral Propagator Derivative",
    expression: "q = (e^{r * dt} - d) / (u - d)",
    variable: "dt",
    condition: "Find the partial derivative dq/d(dt) to analyze risk-neutral drift limits as the continuous interval step shrinks.",
    description: "Examine pricing probability slope sensitivities under localized binomially tree intervals."
  }
];

interface CalculusRule {
  name: string;
  formula: string;
  financeApplication: string;
  interactiveExample: string;
}

const calculusRules: CalculusRule[] = [
  {
    name: "Chain Rule",
    formula: "d/dx [ f(g(x)) ] = f'(g(x)) * g'(x)",
    financeApplication: "Essential for differentiating nested probability cumulative densities like option price C with respect to stock price S when using standard normal cumulative distribution N(d_1(S)).",
    interactiveExample: "d/dS [ N(d_1(S)) ] = N'(d_1) * d(d_1)/dS where N'(d) = standard normal probability density distribution function n(d)."
  },
  {
    name: "Product Rule",
    formula: "d/dx [ u(x) * v(x) ] = u'(x)*v(x) + u(x)*v'(x)",
    financeApplication: "Used when both components vary dynamically, such as when differentiating the asset component and its cumulative probabilistic component (S * N(d1)) in option equations.",
    interactiveExample: "d/dS [ S * N(d_1) ] = 1 * N(d_1) + S * d(N(d_1))/dS."
  },
  {
    name: "Quotient Rule",
    formula: "d/dx [ u/v ] = (u'v - uv') / v^2",
    financeApplication: "Helper pattern for differentiating Sharpe ratios, risk-adjusted returns, discount bond yields, and leverage options.",
    interactiveExample: "d/dy [ C / (1+y)^t ] = (0 * (1+y)^t - C * t * (1+y)^{t-1}) / (1+y)^{2t} = -t * C / (1+y)^{t+1}."
  },
  {
    name: "Taylor Series Expansion (1st & 2nd Order)",
    formula: "f(x + h) approx f(x) + f'(x)*h + 0.5 * f''(x)*h^2",
    financeApplication: "Directly explains Option Delta (1st order approximation) and Gamma (2nd order curvature approximation), as well as Bond Duration and Convexity.",
    interactiveExample: "Delta Price approx Delta * Delta S + 0.5 * Gamma * (Delta S)^2 which represents a Taylor expansion of option price."
  },
  {
    name: "Leibniz Integral Rule",
    formula: "d/dy [ Integral_{a(y)}^{b(y)} f(x, y) dx ] = f(b(y), y) * b'(y) - f(a(y), y) * a'(y) + Integral a(y) to b(y) [ partial f/partial y dx ]",
    financeApplication: "Critical for expectations pricing under arbitrary range-bound yield barriers, and deriving risk-neutral state price density profiles from option prices.",
    interactiveExample: "Differentiating standard option expectation integral expressions to extract PDF profiles."
  }
];

const sdePresets: SdePreset[] = [
  {
    name: "Geometric Brownian Motion (GBM)",
    equation: "dS_t = r * S_t * dt + sigma * S_t * dW_t",
    condition: "Find the analytical solution S_t starting from S_0 using Itô's Lemma.",
    description: "The baseline continuous differential system backing the Black-Scholes asset path models."
  },
  {
    name: "Ornstein-Uhlenbeck (OU) Process",
    equation: "dX_t = theta * (mu - X_t) * dt + sigma * dW_t",
    condition: "Solve for X_t analytically and find its asymptotic mean and variance as t -> infinity.",
    description: "A mean-reverting system ideal for capturing interest rates or currency pair-trading pricing spreads."
  },
  {
    name: "Cox-Ingersoll-Ross (CIR) Model",
    equation: "dr_t = k * (theta - r_t) * dt + sigma * sqrt(r_t) * dW_t",
    condition: "Explain the Feller condition and why interest rate values remain strictly positive.",
    description: "A positive-yield mean-reverting process with diffusion proportional to square root rate level."
  },
  {
    name: "Vasicek Interest Rate Process",
    equation: "dr_t = a * (b - r_t) * dt + sigma * dW_t",
    condition: "Integrate to find the analytical formula and explain the risk of negative rates.",
    description: "The classic mean-reverting framework modeling interest rate levels, which may cross below zero."
  },
  {
    name: "Heston Stochastic Volatility SDE",
    equation: "dv_t = k * (theta - v_t) * dt + xi * sqrt(v_t) * dW_t",
    condition: "Derive expectation bounds of the variance process v_t over time.",
    description: "A secondary stochastic differential describing the variance path of asset options."
  }
];

interface GlossaryItem {
  id: string;
  term: string;
  symbol?: string;
  category: string;
  definition: string;
  context: string;
}

const glossaryItems: GlossaryItem[] = [
  {
    id: "wiener-process",
    term: "Wiener Process / Brownian Motion",
    symbol: "dW_t",
    category: "Stochastic Symbol",
    definition: "A continuous-time stochastic process with independent, normally distributed increments. A standard Brownian increment dW_t is normally distributed with a mean of 0 and variance equal to the infinitesimal time step dt.",
    context: "Serves as the vital mathematical noise source (diffusion) driving Geometric Brownian Motion and standard yield curves."
  },
  {
    id: "drift",
    term: "Drift Coefficient",
    symbol: "μ",
    category: "Model Parameter",
    definition: "The annualized percentage expected growth-rate or steady compound return rate of the underlying asset over a continuous interval.",
    context: "Represents the deterministic, trend-based upward slope of the geometric asset trajectory before random noise is applied."
  },
  {
    id: "volatility",
    term: "Annual Volatility",
    symbol: "σ",
    category: "Model Parameter",
    definition: "The annualized standard deviation of logarithmic asset returns. It defines the amplitude, scale, and dispersion of pricing variations.",
    context: "Drastically expands the distribution variance at terminal points and scales the stochastic random shock dW_t."
  },
  {
    id: "delta",
    term: "Delta",
    symbol: "Δ",
    category: "The Greeks",
    definition: "Measures the rate of change of derivative pricing with respect to small changes in the spot price of the underlying asset.",
    context: "Essential for static portfolio replication and delta-neutral automated trading hedges."
  },
  {
    id: "gamma",
    term: "Gamma",
    symbol: "Γ",
    category: "The Greeks",
    definition: "The second derivative measures the rate of change of an option's Delta per unit change in the underlying asset's market value.",
    context: "Reflects the velocity and curvature of Delta hedging needs. Gamma peaks near-the-money as the contract approaches maturity."
  },
  {
    id: "theta",
    term: "Theta",
    symbol: "θ",
    category: "The Greeks",
    definition: "Represents the time-decay of an option, measuring the expected daily decrease in a contract's pricing premium as time-to-expiry gets closer.",
    context: "All else equal, long options exhibit negative theta, acting as a structural rent fee paid for holding leverage."
  },
  {
    id: "vega",
    term: "Vega",
    symbol: "ν",
    category: "The Greeks",
    definition: "Measures the absolute sensitivity of an option's market premium to a 1% absolute shift in the implied volatility of the underlying.",
    context: "Reflects option dependency on volatility expectations. Long options thrive under expanding implied volatility regimes."
  },
  {
    id: "implied-vol",
    term: "Implied Volatility (IV)",
    category: "Market Pricing",
    definition: "The standard annualized standard deviation implied by the market prices of option contracts when solved through the Black-Scholes pricing PDE.",
    context: "Reflects the market aggregate's consensus risk estimation for the underlying over the option contract's lifespan."
  },
  {
    id: "sharpe",
    term: "Sharpe Ratio",
    category: "Risk Metrics",
    definition: "A classic risk-adjusted return metric defining the average excess returns earned over the risk-free rate, divided by portfolio volatility.",
    context: "Formula: (μ - r) / σ. It indicates whether a portfolio's returns are earned through smart asset selection or excess systemic risk."
  },
  {
    id: "risk-neutral",
    term: "Risk-Neutral Measure",
    category: "Pricing Concepts",
    definition: "A probability measure in finance where the expected value of all assets grows precisely at the risk-free rate, allowing risk-free discounted derivatives valuation.",
    context: "An elegant baseline allowing developers to use Monte Carlo routines with r (interest rate) replacing general drift μ."
  },
  {
    id: "gbm",
    term: "Geometric Brownian Motion",
    category: "Pricing Models",
    definition: "A continuous-time stochastic differential equation where log returns are independent, and the diffusion grows with the spot asset level.",
    context: "Model SDE: dS_t = μ S_t dt + σ S_t dW_t. This mathematical framework guarantees that price levels never dip below zero."
  },
  {
    id: "martingale",
    term: "Martingale",
    category: "Probability Theory",
    definition: "A stochastic sequence of variables where the conditional expected value of the next observation, given historical observations, equals the current value.",
    context: "Forms the mathematical backbone of efficient markets, where asset prices under the risk-neutral measure operate as martingales."
  }
];

interface MathReferenceProps {
  activeFormulaId: string;
  setActiveFormulaId: (id: string) => void;
  completedFormulas: string[];
  onToggleFormula: (id: string) => void;
}

export default function MathReference({
  activeFormulaId,
  setActiveFormulaId,
  completedFormulas,
  onToggleFormula,
}: MathReferenceProps) {
  const formulas: FormulaReference[] = [
    {
      id: "itos-lemma",
      title: "Itô's Lemma",
      category: "Stochastic Calculus",
      latexFormula: "df(t, X_t) = \\left( \\frac{\\partial f}{\\partial t} + \\mu_t \\frac{\\partial f}{\\partial X} + \\frac{1}{2} \\sigma_t^2 \\frac{\\partial^2 f}{\\partial X^2} \\right) dt + \\sigma_t \\frac{\\partial f}{\\partial X} dW_t",
      explanation: "A fundamental identity in stochastic calculus used to find the differential of a time-dependent function of a stochastic process. It is the stochastic counterpart of the Taylor expansion chain rule, adding the critical second-order volatility variance derivative term because (dW_t)² = dt in limit differentials.",
      exampleProblem: "Find the stochastic process for the log stock price f(S) = ln(S), where dS_t = μ S_t dt + σ S_t dW_t.",
      codeSnippet: `def compute_itos_drift(S, mu, sigma):
    # f(S) = ln(S). First & second derivatives:
    # df/dS = 1/S, d2f/dS2 = -1/S^2, df/dt = 0
    # Drift of ln(S) = df/dt + mu*S*(df/dS) + 0.5*(sigma*S)^2*(d2f/dS2)
    #               = 0 + mu*S*(1/S) + 0.5*(sigma^2 * S^2)*(-1/S^2)
    #               = mu - 0.5 * sigma^2
    drift = mu - 0.5 * (sigma ** 2)
    diffusion = sigma
    return drift, diffusion`
    },
    {
      id: "black-scholes-pde",
      title: "Black-Scholes PDE",
      category: "Options Pricing",
      latexFormula: "\\frac{\\partial V}{\\partial t} + r S \\frac{\\partial V}{\\partial S} + \\frac{1}{2} \\sigma^2 S^2 \\frac{\\partial^2 V}{\\partial S^2} - rV = 0",
      explanation: "The partial differential equation governing the price of any derivative dependent on a non-dividend-paying stock under Geometric Brownian Motion. The equation is derived by constructing a risk-free delta-hedged portfolio consisting of shorting the option and long-holding 'Delta' units of stock, then setting its return equivalent to the risk-free rate.",
      exampleProblem: "Explain why there is no drift parameter (mu) in this PDE.",
      codeSnippet: `# Solving the Black-Scholes PDE numerically (Finite Difference Method / Crank-Nicolson)
import numpy as np

def finite_difference_pricing(S_max, K, T, r, sigma, N, M):
    dt = T / N
    dS = S_max / M
    # Set up grid matrix...
    # (Typically used to price American options where analytical solutions don't exist)
    return "FDM Solved Matrix"`
    },
    {
      id: "garch-model",
      title: "GARCH(1,1)",
      category: "Time Series",
      latexFormula: "\\sigma_t^2 = \\omega + \\alpha \\epsilon_{t-1}^2 + \\beta \\sigma_{t-1}^2",
      explanation: "Generalized Autoregressive Conditional Heteroskedasticity. A vital volatility forecasting time-series model where the conditional variance at time t is a function of a baseline constant (omega), the square of yesterday's shock residual (alpha * epsilon²), and yesterday's forecasted variance (beta * σ²). Must satisfy alpha + beta < 1 for mean reversion.",
      exampleProblem: "Forecast next day variance given: constant = 0.000002, ARCH coeff = 0.08, GARCH coeff = 0.90, yesterday return shock squared = 0.0002, yesterday volatility squared = 0.0001.",
      codeSnippet: `def forecast_garch_1_1(omega, alpha, beta, last_return, last_variance):
    # Ensure parameter validation
    if (alpha + beta) >= 1.0:
        print("Warning: Model is non-stationary!")
    
    # Calculate GARCH(1,1) forward conditional volatility
    next_variance = omega + alpha * (last_return ** 2) + beta * last_variance
    return next_variance ** 0.5 # returns forecast volatility standard deviation`
    },
    {
      id: "value-at-risk",
      title: "Value at Risk (VaR)",
      category: "Risk Management",
      latexFormula: "\\text{VaR}_{\\alpha}(X) = \\min \\{ x \\in \\mathbb{R} : P(X \\le x) \\ge \\alpha \\}",
      explanation: "A standard regulatory risk metric measuring the maximum expected dollar loss a portfolio could suffer over a specified time horizon at a given confidence ceiling level alpha (usually 95% or 99%). Frequently computed using historical simulations, Monte Carlo runs, or the parametric parametric delta-normal approach.",
      exampleProblem: "Calculate 1-day 95% Parametric VaR on a $10M portfolio with 2.5% daily volatility. (Note: Z-score for 95% single tail = 1.645)",
      codeSnippet: `import math

def calculate_parametric_var(portfolio_value, daily_vol, confidence_level=0.95):
    # Single-tail Z-scores
    if confidence_level == 0.95:
        z_score = 1.6448
    elif confidence_level == 0.99:
        z_score = 2.3263
    else:
        # Approximate inverse CDF
        z_score = math.sqrt(2) * math.erfinv(2 * confidence_level - 1)
        
    parametric_var = portfolio_value * z_score * daily_vol
    return parametric_var`
    }
  ];

  const activeFormula = formulas.find((f) => f.id === activeFormulaId) || formulas[0];
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"formulas" | "glossary" | "solver" | "playground" | "scalping">("formulas");
  const [glossarySearch, setGlossarySearch] = useState("");
  const [expandedGlossaryId, setExpandedGlossaryId] = useState<string | null>(null);

  // SDE Solver States
  const [sdeInput, setSdeInput] = useState("dS_t = r * S_t * dt + sigma * S_t * dW_t");
  const [sdeCondition, setSdeCondition] = useState("Find the analytical solution S_t starting from S_0 using Itô's Lemma.");
  const [solverResult, setSolverResult] = useState<string | null>(null);
  const [isSolving, setIsSolving] = useState(false);
  const [solverError, setSolverError] = useState<string | null>(null);
  const [copiedSolver, setCopiedSolver] = useState(false);

  // Calculus Playground States
  const [calculusInput, setCalculusInput] = useState("C(S, K, r, tau, sigma) = S * N(d_1) - K * e^{-r * tau} * N(d_2)");
  const [calculusVariable, setCalculusVariable] = useState("S");
  const [calculusCondition, setCalculusCondition] = useState("Differentiate option price C with respect to spot stock price S to derive Delta = N(d_1).");
  const [calculusResult, setCalculusResult] = useState<string | null>(null);
  const [isCalculusSolving, setIsCalculusSolving] = useState(false);
  const [calculusError, setCalculusError] = useState<string | null>(null);
  const [copiedCalculus, setCopiedCalculus] = useState(false);
  const [selectedRuleIdx, setSelectedRuleIdx] = useState<number>(0);

  const handleCalculateCalculus = async () => {
    if (!calculusInput.trim() || isCalculusSolving) return;

    setIsCalculusSolving(true);
    setCalculusError(null);
    setCalculusResult(null);

    const promptMessage = `Provide a meticulous, educational, step-by-step mathematical breakdown and derivation of the symbolic derivative of the following expression:

Expression: ${calculusInput}
Differentiate with respect to variable: ${calculusVariable}
Target Task / Specific Condition: ${calculusCondition}

Structure your response into beautiful structured sections using clear headers:

### SECTION 1: DERIVATION SETUP & CORE RULES
- Classify the financial expression and explain the mathematical role of the variable "${calculusVariable}".
- List the fundamental rules of calculus (e.g., chain rule, product rule, quotient rule) that will be deployed to solve this derivative.

### SECTION 2: STEP-BY-STEP SYMBOLIC DERIVATION
- Detail the algebraic and differentiation steps cleanly.
- Show intermediate transformations, substitutions, and cancellations.
- Render equations in beautiful standard LaTeX notation so they display with mathematical prestige.

### SECTION 3: PHYSICAL FINANCIAL INTERPRETATION
- Discuss the practical significance of this derivative in quantitative finance, trading risk, or portfolio immunization (e.g., what does this greek or gradient tell a portfolio manager?).
- Discuss any second-order effects or cross-sensitivities (e.g., Gamma, convexity, shadow values).

### SECTION 4: PYTHON FINITE DIFFERENCE & VERIFICATION SCRIPT
- Provide a clean, self-contained Python function that computes this derivative numerically using central finite differences: f'(x) approx (f(x+h) - f(x-h)) / (2h).
- Compare the numerical approximation with the analytical values derived above for a specific sample dataset (e.g., S=100, K=100, r=0.05, t=1.0, sigma=0.2). Use standard double-precision float values.`;

    try {
      const response = await fetch("/api/quant-tutor", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: promptMessage,
          history: [], // stateless request
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "The server failed to process the calculus playground request.");
      }

      setCalculusResult(data.text || "No derivative solution details generated.");
    } catch (err: any) {
      console.error(err);
      setCalculusError(err.message || "Failed to establish communication with the Odinvest Advisor. Please check if the required API credential key is active in the Secrets panel.");
    } finally {
      setIsCalculusSolving(false);
    }
  };

  const handleCopyCalculusResult = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedCalculus(true);
    setTimeout(() => setCopiedCalculus(false), 2000);
  };

  const filteredGlossary = useMemo(() => {
    if (!glossarySearch.trim()) return glossaryItems;
    const query = glossarySearch.toLowerCase();
    return glossaryItems.filter(
      (item) =>
        item.term.toLowerCase().includes(query) ||
        item.category.toLowerCase().includes(query) ||
        item.definition.toLowerCase().includes(query) ||
        (item.symbol && item.symbol.toLowerCase().includes(query))
    );
  }, [glossarySearch]);

  const handleCopyCode = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2050);
  };

  const handleSolveSde = async () => {
    if (!sdeInput.trim() || isSolving) return;

    setIsSolving(true);
    setSolverError(null);
    setSolverResult(null);

    const promptMessage = `Provide a meticulous, educational, step-by-step mathematical breakdown and derivation of the solution or profile of the following Stochastic Differential Equation (SDE):

Equation: ${sdeInput}
Task/Condition: ${sdeCondition}

Structure your response into beautiful structured sections using clear headers:

### SECTION 1: SYSTEM CLASSIFICATION & DRIFT/DIFFUSION
- Classify the type of Stochastic Differential Equation (e.g., linear, non-linear, mean-reverting, squareroot pricing, stochastic volatility).
- Identify and mathematically define the drift coefficient component g(t, X_t) and the stochastic diffusion coefficient component h(t, X_t).

### SECTION 2: STEP-BY-STEP ANALYTICAL PROOF & DERIVATION
- Detail the algebraic and stochastic calculus steps needed to solve or integrate the differential.
- Explicitly state any application of Itô's Lemma or integrating factors (e.g., d(e^{theta * t} * X_t)).
- Render your equations beautifully in standard, readable LaTeX notation so they display with mathematical prestige.

### SECTION 3: STATISTICAL MOMENTS & TRAJECTORY ASYMPTOTICS
- Show how to compute the expected value E[X_t] and the variance Var(X_t) of the process.
- Specify what happens to these moments as time approaches infinity (e.g., stationary asymptotic limit values).

### SECTION 4: ROBUST PYTHON NUMERICAL SIMULATION
- Write a clean, self-contained Python template demonstrating path simulation using the Euler-Maruyama discretization scheme.
- Include appropriate parameter initialization, path iteration math, and a brief note on Milstein alternatives. Choose appropriate parameters matching standard finance assets.`;

    try {
      const response = await fetch("/api/quant-tutor", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: promptMessage,
          history: [], // stateless proof request
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "The server failed to process the mathematical request.");
      }

      setSolverResult(data.text || "No response details generated.");
    } catch (err: any) {
      console.error(err);
      setSolverError(err.message || "Failed to establish communication with the Odinvest Advisor. Please check if the required API credential key is active in the Secrets panel.");
    } finally {
      setIsSolving(false);
    }
  };

  const handleCopySolverResult = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedSolver(true);
    setTimeout(() => setCopiedSolver(false), 2000);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6" id="quant-cheat-sheet-root">
      {/* Category selector column */}
      <div className="lg:col-span-4 bg-[#0f0f0f] border border-white/10 p-4 rounded-xl space-y-3 flex flex-col justify-between">
        <div>
          {/* Section Tab Selector */}
          <div className="grid grid-cols-5 gap-1 p-1 bg-black/40 border border-white/5 rounded-lg mb-4 text-[9px] font-mono">
            <button
              onClick={() => setActiveTab("formulas")}
              className={`py-1.5 font-bold rounded cursor-pointer transition-all leading-none ${
                activeTab === "formulas"
                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/25"
                  : "text-white/45 hover:text-white/80"
              }`}
            >
              FORMULAS
            </button>
            <button
              onClick={() => setActiveTab("glossary")}
              className={`py-1.5 font-bold rounded cursor-pointer transition-all leading-none ${
                activeTab === "glossary"
                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/25"
                  : "text-white/45 hover:text-white/80"
              }`}
            >
              GLOSSARY
            </button>
            <button
              onClick={() => setActiveTab("solver")}
              className={`py-1.5 font-bold rounded cursor-pointer transition-all leading-none ${
                activeTab === "solver"
                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/25"
                  : "text-white/45 hover:text-white/80"
              }`}
            >
              SDE
            </button>
            <button
              onClick={() => setActiveTab("playground")}
              className={`py-1.5 font-bold rounded cursor-pointer transition-all leading-none ${
                activeTab === "playground"
                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/25"
                  : "text-white/45 hover:text-white/80"
              }`}
            >
              CALCULUS
            </button>
            <button
              onClick={() => setActiveTab("scalping")}
              className={`py-1.5 font-bold rounded cursor-pointer transition-all leading-none ${
                activeTab === "scalping"
                  ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/25"
                  : "text-white/45 hover:text-white/80"
              }`}
            >
              SCALPING
            </button>
          </div>

          {activeTab === "formulas" && (
            <div className="space-y-3 animate-fadeIn">
              <div className="space-y-1 mb-4">
                <h3 className="text-sm font-bold text-white/40 uppercase tracking-widest flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-emerald-400" />
                  Formula Index
                </h3>
                <p className="text-xs text-white/40">Select a formula block to explore math foundations, derivations, and Python scripts.</p>
              </div>

              <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
                {formulas.map((f) => {
                  const isCompleted = completedFormulas.includes(f.id);
                  return (
                    <button
                      key={f.id}
                      onClick={() => setActiveFormulaId(f.id)}
                      className={`w-full text-left p-3 rounded-lg border transition flex flex-col gap-1 cursor-pointer ${
                        activeFormula.id === f.id
                          ? "bg-[#050505] border-emerald-500/50 text-white"
                          : "bg-[#050505]/45 border-white/5 hover:border-white/10 text-white/40 hover:text-white"
                      }`}
                    >
                      <div className="flex justify-between items-center w-full">
                        <span className="text-xs font-semibold flex items-center gap-1.5 font-sans text-white/85">
                          {isCompleted && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                          {f.title}
                        </span>
                        <span className="text-[9px] font-bold text-white/30 bg-[#0f0f0f] px-1.5 py-0.5 rounded tracking-wider uppercase">
                          {f.category}
                        </span>
                      </div>
                      <div className="text-[10px] text-white/30 font-mono truncate w-full">
                        {f.latexFormula}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "glossary" && (
            <div className="space-y-3 animate-fadeIn">
              <div className="space-y-1 mb-4">
                <h3 className="text-sm font-bold text-white/40 uppercase tracking-widest flex items-center gap-2">
                  <Search className="w-4 h-4 text-emerald-400" />
                  Quick Glossary
                </h3>
                <p className="text-xs text-white/40">Lookup common quantitative finance symbols, definitions, and mathematical processes.</p>
              </div>

              {/* Search input bar */}
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-white/30" />
                <input
                  type="text"
                  placeholder="Search symbols or definitions..."
                  value={glossarySearch}
                  onChange={(e) => setGlossarySearch(e.target.value)}
                  className="w-full bg-black/45 border border-white/5 focus:border-emerald-500/30 rounded-lg pl-8 pr-8 py-2 text-xs text-white placeholder-white/30 focus:outline-none transition-all"
                />
                {glossarySearch && (
                  <button
                    onClick={() => setGlossarySearch("")}
                    className="absolute right-2.5 top-2.5 text-white/30 hover:text-white transition cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {/* Glossary Items List */}
              <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                {filteredGlossary.length === 0 ? (
                  <div className="text-center py-6 text-white/30 text-xs font-sans">
                    No terms or symbols match your search.
                  </div>
                ) : (
                  filteredGlossary.map((item) => {
                    const isExpanded = expandedGlossaryId === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`p-3 rounded-lg border transition-all duration-200 bg-[#050505]/45 ${
                          isExpanded
                            ? "border-emerald-500/30 bg-[#050505]"
                            : "border-white/5 hover:border-white/10"
                        }`}
                      >
                        <button
                          onClick={() => setExpandedGlossaryId(isExpanded ? null : item.id)}
                          className="w-full text-left flex justify-between items-start gap-2 cursor-pointer"
                        >
                          <div className="space-y-0.5 flex-1 min-w-0">
                            <div className="text-xs font-semibold text-white/85 flex items-center gap-1.5 flex-wrap">
                              {item.symbol && (
                                <span className="font-mono text-[10px] text-emerald-400 bg-emerald-500/10 px-1 rounded border border-emerald-500/20">
                                  {item.symbol}
                                </span>
                              )}
                              <span className="truncate">{item.term}</span>
                            </div>
                            <span className="text-[9px] font-bold text-white/35 uppercase tracking-wide inline-block">
                              {item.category}
                            </span>
                          </div>
                          <span className="text-[10px] text-white/30 font-mono self-center select-none ml-1">
                            {isExpanded ? "▲" : "▼"}
                          </span>
                        </button>
                        
                        {isExpanded && (
                          <div className="mt-2.5 pt-2 border-t border-white/5 space-y-2 animate-fadeIn">
                            <p className="text-[11px] text-white/60 leading-relaxed font-sans">
                              {item.definition}
                            </p>
                            <div className="bg-black/30 p-1.5 rounded text-[9.5px] text-white/45 border border-white/5 leading-relaxed">
                              <span className="font-semibold text-white/40 uppercase text-[8.5px] tracking-wider block mb-0.5 font-mono text-emerald-400">Context:</span>
                              {item.context}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {activeTab === "solver" && (
            <div className="space-y-3 animate-fadeIn">
              <div className="space-y-1 mb-4">
                <h3 className="text-sm font-bold text-white/40 uppercase tracking-widest flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-emerald-400" />
                  SDE Academic Presets
                </h3>
                <p className="text-xs text-white/40 font-sans">Select an academic preset structure to auto-populate the symbolic differential solver.</p>
              </div>

              <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                {sdePresets.map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setSdeInput(preset.equation);
                      setSdeCondition(preset.condition);
                    }}
                    className="w-full text-left p-3 rounded-lg border border-white/5 bg-[#050505]/45 hover:bg-[#050505] hover:border-emerald-500/20 transition flex flex-col gap-1 cursor-pointer"
                  >
                    <span className="text-[11px] font-bold text-white/85 flex items-center gap-1.5 font-sans">
                      {preset.name}
                    </span>
                    <span className="text-[10px] text-emerald-400 font-mono font-medium truncate w-full">
                      {preset.equation}
                    </span>
                    <span className="text-[9px] text-white/35 leading-tight italic font-sans shrink-0">
                      {preset.description}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === "playground" && (
            <div className="space-y-4 animate-fadeIn">
              <div className="space-y-1 mb-2">
                <h3 className="text-xs md:text-sm font-bold text-white/40 uppercase tracking-widest flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-emerald-400" />
                  Calculus Presets
                </h3>
                <p className="text-xs text-white/40 font-sans">Select a common financial math expression to analyze with symbolic differentiation.</p>
              </div>

              <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
                {calculusPresets.map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setCalculusInput(preset.expression);
                      setCalculusVariable(preset.variable);
                      setCalculusCondition(preset.condition);
                      setCalculusResult(null);
                      setCalculusError(null);
                    }}
                    className="w-full text-left p-3 rounded-lg border border-white/5 bg-[#050505]/45 hover:bg-[#050505] hover:border-emerald-500/20 transition flex flex-col gap-1 cursor-pointer"
                  >
                    <span className="text-[11px] font-bold text-white/85 flex items-center gap-1.5 font-sans">
                      {preset.name}
                    </span>
                    <span className="text-[10px] text-emerald-400 font-mono font-medium truncate w-full">
                      ∂/∂{preset.variable} [ {preset.expression.split('=')[0]} ]
                    </span>
                    <span className="text-[9px] text-white/35 leading-tight italic font-sans shrink-0">
                      {preset.description}
                    </span>
                  </button>
                ))}
              </div>

              <div className="space-y-2 pt-2 border-t border-white/5 font-sans">
                <h4 className="text-[10px] font-bold text-white/40 uppercase tracking-widest font-mono font-bold">Rules Cheatsheet</h4>
                <div className="grid grid-cols-1 gap-1.5 max-h-[180px] overflow-y-auto pr-1 font-sans">
                  {calculusRules.map((rule, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setSelectedRuleIdx(idx)}
                      className={`text-left p-2 rounded border transition cursor-pointer text-xs ${
                        selectedRuleIdx === idx
                          ? "bg-emerald-500/10 border-emerald-500/30 text-white"
                          : "bg-black/35 border-white/5 text-white/50 hover:text-white/80 hover:bg-[#050505]"
                      }`}
                    >
                      <div className="flex justify-between items-center font-sans">
                        <span className="font-semibold text-[10px] font-mono text-emerald-400/90">{rule.name}</span>
                        {selectedRuleIdx === idx && <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />}
                      </div>
                      <code className="text-[8.5px] font-mono text-emerald-500/70 block mt-0.5 truncate bg-black/50 p-0.5 px-1 rounded">
                        {rule.formula}
                      </code>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === "scalping" && (
            <div className="space-y-4 animate-fadeIn font-sans">
              <div className="space-y-1 mb-2">
                <h3 className="text-xs md:text-sm font-bold text-white/40 uppercase tracking-widest flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-emerald-400" />
                  Greeks Foundations
                </h3>
                <p className="text-xs text-white/40 font-sans">The mathematics matching long premium volatility scalp structures.</p>
              </div>

              <div className="space-y-3 bg-black/45 border border-white/5 rounded-xl p-3.5 text-xs text-white/55">
                <div className="space-y-1">
                  <span className="text-[10px] uppercase font-mono font-bold text-emerald-400 block">The Gamma Profile</span>
                  <p className="text-[11px] text-white/40 leading-relaxed font-sans">
                    Gamma (Γ) is the speed indicator. It measures the change rate of option Delta relative to underlying asset movements. Long Gamma means your portfolio delta increases as price goes up.
                  </p>
                </div>

                <div className="space-y-1 pt-1.5 border-t border-white/5">
                  <span className="text-[10px] uppercase font-mono font-bold text-amber-500 block">The Theta Premium Tax</span>
                  <p className="text-[11px] text-white/44 leading-relaxed font-sans">
                    Theta (Θ) is the time decay tax. It measures the decrease of option premium over time. Gamma scalpers must generate enough cash from trading fluctuations to exceed this time tax.
                  </p>
                </div>

                <div className="space-y-1 pt-1.5 border-t border-white/5">
                  <span className="text-[10px] uppercase font-mono font-bold text-cyan-400 block">The Scalp Trade Rule</span>
                  <p className="text-[11px] text-white/40 leading-relaxed font-sans font-mono italic">
                    Buy cheap in down swings, sell expensive in up swings, returning the overall portfolio delta posture perfectly to 0.0.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Quant research career advice card */}
        <div className="bg-[#050505] p-3.5 border border-white/10 rounded-lg mt-5 space-y-1.5">
          <span className="text-[10px] font-extrabold uppercase text-emerald-450 tracking-wider block">Interview prep tips:</span>
          <p className="text-[10px] text-white/40 leading-relaxed font-sans">
            In quant interviews, you are frequently asked to derive the <span className="font-semibold text-white/70">Black-Scholes PDE</span> from first principles using replicating portfolios, or apply <span className="font-semibold text-white/70">Itô's Lemma</span> to price barrier variations or drift processes.
          </p>
        </div>
      </div>

      {/* Explanations & Sandbox interactive module */}
      <div className="lg:col-span-8 bg-[#0f0f0f] border border-white/10 p-6 rounded-xl space-y-6">
        {activeTab === "solver" ? (
          <div className="space-y-5 animate-fadeIn" id="sde-solver-main-interface">
            {/* Core title */}
            <div className="border-b border-white/10 pb-4 flex justify-between items-center gap-4">
              <div className="space-y-1">
                <span className="text-[9px] font-extrabold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded uppercase tracking-wider font-mono">
                  Symbolic Math Engine
                </span>
                <h3 className="text-xl font-bold text-white">SDE Symbolic Solver & Proofs</h3>
              </div>
            </div>

            <p className="text-xs text-white/40 leading-relaxed font-sans">
              Enter specialized Stochastic Differential Equations (SDEs) below to unleash the Odinvest Analytical Advisor. It will formulate full analytical integration proofs, derive statistical expectancy path trajectories, and write robust Python numerical simulation matrices.
            </p>

            {/* Input System */}
            <div className="bg-[#050505] border border-white/10 p-4 rounded-xl space-y-3.5">
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono uppercase tracking-widest text-emerald-500 block font-bold">
                  Stochastic Differential Equation (SDE)
                </label>
                <input
                  type="text"
                  value={sdeInput}
                  onChange={(e) => setSdeInput(e.target.value)}
                  placeholder="e.g., dS_t = mu * S_t * dt + sigma * S_t * dW_t"
                  className="w-full bg-black/60 border border-white/10 focus:border-emerald-500/50 rounded-lg px-4.5 py-3 text-xs text-emerald-300 font-mono focus:outline-none transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-mono uppercase tracking-widest text-emerald-500 block font-bold">
                  Target Analytical Task / Boundary Conditions
                </label>
                <input
                  type="text"
                  value={sdeCondition}
                  onChange={(e) => setSdeCondition(e.target.value)}
                  placeholder="e.g., Find expectation E[X_t], analyze variance bounds"
                  className="w-full bg-black/60 border border-white/10 focus:border-emerald-500/50 rounded-lg px-4.5 py-3 text-xs text-white placeholder-white/20 focus:outline-none transition-all"
                />
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={handleSolveSde}
                  disabled={isSolving || !sdeInput.trim()}
                  className="bg-emerald-500 hover:bg-emerald-400 disabled:bg-[#050505] disabled:border-white/5 text-black disabled:text-white/30 px-5 py-2 rounded-lg text-xs font-bold font-mono tracking-wide flex items-center gap-2 select-none active:scale-95 transition-all cursor-pointer shadow-md disabled:pointer-events-none"
                >
                  {isSolving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>RESOLVING DIFFERENTIATION...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>SOLVE WITH ANALYTICAL ADVISOR</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Error notifications */}
            {solverError && (
              <div className="bg-red-500/10 border border-red-500/20 text-red-305 text-xs p-4 rounded-xl flex items-start gap-2.5 animate-fadeIn">
                <AlertCircle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
                <div>
                  <span className="font-bold">Solver Error:</span> {solverError}
                </div>
              </div>
            )}

            {/* Calculation details panel */}
            {isSolving ? (
              <div className="border border-white/5 rounded-xl p-8 bg-[#050505]/60 flex flex-col items-center justify-center text-center space-y-4">
                <div className="relative">
                  <div className="w-12 h-12 rounded-full border-2 border-emerald-500/10 border-t-emerald-400 animate-spin flex items-center justify-center"></div>
                  <Sparkles className="w-5 h-5 text-emerald-400 absolute inset-0 m-auto animate-pulse" />
                </div>
                <div className="space-y-1.5 max-w-sm">
                  <h4 className="text-xs font-semibold text-white/80 font-mono tracking-wide">Executing Stochastic Solver</h4>
                  <p className="text-[11px] text-white/40 leading-relaxed animate-pulse">
                    The Odinvest Advisor is formulating Itô calculus integrals, taking conditional expectation paths, and verifying asymptotic variance bounds...
                  </p>
                </div>
              </div>
            ) : solverResult ? (
              <div className="border border-white/10 rounded-xl bg-[#050505]/40 overflow-hidden text-xs text-white/90 font-sans space-y-4 animate-fadeIn">
                <div className="bg-[#050505] px-4 py-3 border-b border-white/10 flex justify-between items-center bg-gradient-to-r from-emerald-500/5 to-transparent">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-emerald-400" />
                    <span className="font-semibold text-white/85">Academic Proof & Solution Details</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopySolverResult(solverResult)}
                    className="text-[10px] font-semibold text-white/60 hover:text-white flex items-center gap-1.5 bg-black p-1.5 rounded px-2.5 transition active:scale-95 cursor-pointer border border-white/10 font-mono"
                  >
                    {copiedSolver ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedSolver ? "COPIED PROOF" : "COPY SOLUTION"}</span>
                  </button>
                </div>
                {/* Solved text block */}
                <div className="p-5 bg-black/30 border-t border-white/5 text-[11px] leading-relaxed max-h-[520px] overflow-y-auto pr-2 custom-scrollbar">
                  <MathTextRenderer text={solverResult} />
                </div>
              </div>
            ) : (
              <div className="border border-dashed border-white/15 rounded-xl p-8 bg-[#050505]/20 flex flex-col items-center justify-center text-center space-y-3">
                <HelpCircle className="w-8 h-8 text-white/20 animate-pulse" />
                <div className="space-y-1.5 max-w-sm font-sans">
                  <h4 className="text-xs font-semibold text-white/60">Ready to Derive Solver Paths</h4>
                  <p className="text-[11px] text-white/30 leading-relaxed">
                    Load one of our SDE academic presets in the sidebar list, or type a custom differential equation to get a fully derived algebraic solution and dynamic Python simulation matrix.
                  </p>
                </div>
              </div>
            )}
          </div>
        ) : activeTab === "playground" ? (
          <div className="space-y-5 animate-fadeIn font-sans" id="calculus-playground-main-interface">
            {/* Core title */}
            <div className="border-b border-white/10 pb-4 flex justify-between items-center gap-4">
              <div className="space-y-1">
                <span className="text-[9px] font-extrabold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded uppercase tracking-wider font-mono">
                  Calculus Sandbox
                </span>
                <h3 className="text-xl font-bold text-white">Calculus Playground & Symbolic Deriver</h3>
              </div>
            </div>

            <p className="text-xs text-white/40 leading-relaxed font-sans">
              Enter financial mathematical expressions or select options/hedges assets below. Define the target variable of differentiation to generate algebraic step-by-step calculus proofs, options greeks, and numerical finite difference scripts.
            </p>

            {/* Interactive Rule Details callout */}
            <div className="bg-[#050505] border border-emerald-500/10 p-4 rounded-xl space-y-2 animate-fadeIn relative overflow-hidden bg-gradient-to-r from-emerald-500/5 to-transparent">
              <div className="absolute top-1 right-2 text-[8px] font-mono text-emerald-500/25">ACTIVE REFERENCE RULE</div>
              <h4 className="text-[11px] font-bold text-emerald-400 uppercase tracking-widest font-mono flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                Rule Focus: {calculusRules[selectedRuleIdx].name}
              </h4>
              <div className="font-mono text-sm text-white font-medium my-1 pb-1 border-b border-white/5">
                {calculusRules[selectedRuleIdx].formula}
              </div>
              <p className="text-xs text-white/50 leading-relaxed font-sans mt-1">
                <span className="font-bold text-white/70">Quant Application: </span>
                {calculusRules[selectedRuleIdx].financeApplication}
              </p>
              <div className="text-[10px] text-emerald-400/80 font-mono leading-relaxed mt-2 bg-black/60 p-2.5 rounded-lg border border-emerald-500/10">
                <span className="font-bold text-emerald-400 block mb-1 text-[9px] uppercase tracking-wide">Step Example:</span>
                {calculusRules[selectedRuleIdx].interactiveExample}
              </div>
            </div>

            {/* Input System */}
            <div className="bg-[#050505] border border-white/10 p-4 rounded-xl space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2 space-y-1.5">
                  <label className="text-[10px] font-mono uppercase tracking-widest text-emerald-500 block font-bold">
                    Mathematical Expression / Function
                  </label>
                  <input
                    type="text"
                    value={calculusInput}
                    onChange={(e) => setCalculusInput(e.target.value)}
                    placeholder="e.g., C(S) = S * N(d1) - K * e^{-rt} * N(d2)"
                    className="w-full bg-black/60 border border-white/10 focus:border-emerald-500/50 rounded-lg px-4.5 py-3 text-xs text-emerald-350 font-mono focus:outline-none transition-all"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono uppercase tracking-widest text-emerald-500 block font-bold block">
                    Differentiate W.R.T
                  </label>
                  <input
                    type="text"
                    value={calculusVariable}
                    onChange={(e) => setCalculusVariable(e.target.value)}
                    placeholder="e.g., S, w, y"
                    className="w-full bg-black/60 border border-white/10 focus:border-emerald-500/50 rounded-lg px-4.5 py-3 text-xs text-emerald-330 font-mono focus:outline-none transition-all"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-mono uppercase tracking-widest text-emerald-500 block font-bold block">
                  Derivation Goal / Target Boundary Options
                </label>
                <input
                  type="text"
                  value={calculusCondition}
                  onChange={(e) => setCalculusCondition(e.target.value)}
                  placeholder="e.g., Derive option theta, show why dC/dS cancels out"
                  className="w-full bg-black/60 border border-white/10 focus:border-emerald-500/50 rounded-lg px-4.5 py-3 text-xs text-white placeholder-white/20 focus:outline-none transition-all"
                />
              </div>

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={handleCalculateCalculus}
                  disabled={isCalculusSolving || !calculusInput.trim()}
                  className="bg-emerald-500 hover:bg-emerald-400 disabled:bg-[#050505] disabled:border-white/5 text-black disabled:text-white/30 px-5 py-2 rounded-lg text-xs font-bold font-mono tracking-wide flex items-center gap-2 select-none active:scale-95 transition-all cursor-pointer shadow-md disabled:pointer-events-none"
                >
                  {isCalculusSolving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>DIFFERENTIATING SYMBOLICALLY...</span>
                    </>
                  ) : (
                    <>
                      <Calculator className="w-3.5 h-3.5" />
                      <span>COMPUTE SYMBOLIC DERIVATIVE</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Error notifications */}
            {calculusError && (
              <div className="bg-red-500/10 border border-red-500/20 text-red-300 text-xs p-4 rounded-xl flex items-start gap-2.5 animate-fadeIn">
                <AlertCircle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
                <div>
                  <span className="font-bold">Solver Error:</span> {calculusError}
                </div>
              </div>
            )}

            {/* Calculation details panel */}
            {isCalculusSolving ? (
              <div className="border border-white/5 rounded-xl p-8 bg-[#050505]/60 flex flex-col items-center justify-center text-center space-y-4">
                <div className="relative">
                  <div className="w-12 h-12 rounded-full border-2 border-emerald-500/10 border-t-emerald-400 animate-spin flex items-center justify-center"></div>
                  <Calculator className="w-5 h-5 text-emerald-400 absolute inset-0 m-auto animate-pulse" />
                </div>
                <div className="space-y-1.5 max-w-sm">
                  <h4 className="text-xs font-semibold text-white/80 font-mono tracking-wide">Executing Symbolic Differentiation</h4>
                  <p className="text-[11px] text-white/40 leading-relaxed animate-pulse">
                    The Odinvest Advisor is formulating partial derivatives, evaluating chain rule steps, isolating differentials, and structuring Python finite difference matrices...
                  </p>
                </div>
              </div>
            ) : calculusResult ? (
              <div className="border border-white/10 rounded-xl bg-[#050505]/40 overflow-hidden text-xs text-white/90 font-sans space-y-4 animate-fadeIn">
                <div className="bg-[#050505] px-4 py-3 border-b border-white/10 flex justify-between items-center bg-gradient-to-r from-emerald-500/5 to-transparent">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-emerald-400" />
                    <span className="font-semibold text-white/85">Step-by-Step Derivation & Calculus Steps</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleCopyCalculusResult(calculusResult)}
                    className="text-[10px] font-semibold text-white/60 hover:text-white flex items-center gap-1.5 bg-black p-1.5 rounded px-2.5 transition active:scale-95 cursor-pointer border border-white/10 font-mono"
                  >
                    {copiedCalculus ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedCalculus ? "COPIED ANALYSIS" : "COPY ANALYSIS"}</span>
                  </button>
                </div>
                {/* Solved text block */}
                <div className="p-5 bg-black/30 border-t border-white/5 text-[11px] leading-relaxed max-h-[520px] overflow-y-auto pr-2 custom-scrollbar">
                  <MathTextRenderer text={calculusResult} />
                </div>
              </div>
            ) : (
              <div className="border border-dashed border-white/15 rounded-xl p-8 bg-[#050505]/20 flex flex-col items-center justify-center text-center space-y-3">
                <HelpCircle className="w-8 h-8 text-white/20 animate-pulse" />
                <div className="space-y-1.5 max-w-sm font-sans">
                  <h4 className="text-xs font-semibold text-white/60">Ready to Derive Calculus Slopes</h4>
                  <p className="text-[11px] text-white/30 leading-relaxed">
                    Load one of our Calculus presets in the sidebar list, or type a custom financial expression to get a fully derived algebraic step breakdown and numerical validation matrix.
                  </p>
                </div>
              </div>
            )}
          </div>
        ) : activeTab === "scalping" ? (
          <div className="space-y-5 animate-fadeIn">
            <GammaScalpingSimulator />
          </div>
        ) : (
          <>
            {/* Core title */}
            <div className="border-b border-white/10 pb-4 flex justify-between items-center gap-4">
              <div className="space-y-1">
                <span className="text-[9px] font-extrabold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded uppercase tracking-wider">
                  {activeFormula.category}
                </span>
                <h3 className="text-xl font-bold text-white">{activeFormula.title}</h3>
              </div>
              
              {/* Chapter completion marker */}
              <button
                type="button"
                onClick={() => onToggleFormula(activeFormula.id)}
                className={`flex items-center gap-1.5 py-1.5 px-3 rounded-lg border text-[10px] font-mono font-bold transition cursor-pointer select-none active:scale-95 ${
                  completedFormulas.includes(activeFormula.id)
                    ? "bg-emerald-500/10 border-emerald-500/35 text-emerald-400"
                    : "bg-white/5 border-white/10 text-white/60 hover:text-white hover:bg-white/10"
                }`}
              >
                {completedFormulas.includes(activeFormula.id) ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>SAVED TO PORTAL</span>
                  </>
                ) : (
                  <>
                    <Circle className="w-3.5 h-3.5 text-white/30" />
                    <span>MARK COMPLETED</span>
                  </>
                )}
              </button>
            </div>

            {/* Equation rendering block */}
            <div className="bg-[#050505] border border-white/10 py-6 px-4 rounded-xl flex items-center justify-center text-center relative overflow-hidden min-h-[90px]">
              <div className="absolute top-1 right-2 text-[8px] font-mono text-white/20">TYPESET EQUATION</div>
              <div className="overflow-x-auto max-w-full py-1">
                <MathFormula math={activeFormula.latexFormula} block={true} className="text-xs md:text-sm text-emerald-300 font-medium font-sans" />
              </div>
            </div>

            {/* Descriptive details */}
            <div className="space-y-4">
              <div className="space-y-1.5">
                <h4 className="text-xs font-semibold text-white/60 uppercase tracking-widest">Theoretical Mechanics</h4>
                <p className="text-xs text-white/40 leading-relaxed font-sans">
                  {activeFormula.explanation}
                </p>
              </div>

              {/* Example problem walk */}
              <div className="bg-[#050505] border border-white/10 p-4 rounded-xl space-y-2">
                <h4 className="text-[10px] font-bold text-amber-400 uppercase tracking-widest font-mono">Conceptual Assignment</h4>
                <p className="text-xs text-white/70 font-semibold italic">
                  &ldquo;{activeFormula.exampleProblem}&rdquo;
                </p>
                <div className="text-[10px] text-white/30 leading-relaxed pt-1.5 border-t border-white/5 font-sans">
                  💡 <span className="font-bold text-white/50">Advisor Tip:</span> Try loading our Advisor in the chat panel with this precise problem pill! It will instantly map out step-by-step calculus integrations or portfolio lagrangians.
                </div>
              </div>
            </div>

            {/* Code Snippet */}
            <div className="border border-white/10 rounded-xl overflow-hidden bg-[#050505]">
              <div className="bg-[#0f0f0f] px-4 py-2 flex justify-between items-center border-b border-white/10">
                <div className="flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-white/45" />
                  <span className="text-[11px] font-semibold text-white/60 font-mono">Python Algorithm Template</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopyCode(activeFormula.id, activeFormula.codeSnippet)}
                  className="text-[10px] font-semibold text-white/60 hover:text-white flex items-center gap-1 bg-[#050505] p-1 rounded px-2 transition active:scale-95 cursor-pointer border border-white/5 font-mono"
                >
                  {copiedId === activeFormula.id ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  {copiedId === activeFormula.id ? "Copied" : "Copy Code"}
                </button>
              </div>
              <pre className="p-4 overflow-x-auto text-[11px] font-mono text-emerald-300 leading-relaxed bg-[#050505]">
                {activeFormula.codeSnippet}
              </pre>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
