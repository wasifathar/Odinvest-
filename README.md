# ODINVEST Quantitative Workspace & Empirical Sandbox

An advanced, full-stack quantitative research, pricing, and risk management station built by **Wasif Athar**. 

ODINVEST provides asset managers, financial modelers, and quantitative analysts with professional-grade computational utilities, real-time index proxies, options pricing tools, and robust portfolio simulation engines. It combines a high-performance backend server setup with a responsive, high-contrast dark visual workspace.

---

## Key Modules & Capabilities

### 1. Portfolio Backtester & Stress Tester
- **Empirical Backtesting:** Run historical simulations over tailored periods (`1mo`, `3mo`, `6mo`, `1y`, `2y`, `5y`, `max`) with configurable ticker matrices, visualizing returns against benchmark indices.
- **Multidimensional Stress Testing:** Evaluate portfolio allocations under simulated historic regimes (e.g., 2008 Financial Crisis, Black Monday, high-rate inflation scenarios) with real-time volatility shocks.
- **Risk Metrics engine:** Live calculation of critical risk buffers: Sharpe Ratio, maximum drawdown, Value-at-Risk (VaR), and Conditional Value-at-Risk (CVaR).

### 2. Monte Carlo Simulation Engine
- **Path Generation:** Run simulations using classical Geometric Brownian Motion (GBM) model iterations.
- **Euler Integration:** Project trajectory paths with fine-grained control over drift, implied volatility, duration, and time-steps.
- **Simulated Report Compiler:** Export complete PDF and JSON state reports with interactive charts and barrier probabilities.

### 3. Option Chain & Volatility Surface Workspace
- **Black-Scholes-Merton (BSM) Solver:** Real-time Greek derivatives calculation ($\Delta, \Gamma, \Theta, \text{Vega}, \rho$) with interactive multi-leg strategy architecture builders.
- **Interactive Volatility Smile:** Render implicit smile skews and explore dynamic Volatility Surfaces using 3D visualization.
- **Tactical Rebalancing:** Track rebalancing metrics, execution gas/slippage adjustments, and tactical logs persistently across sessions.

### 4. ODINVEST Analytical Advisor Desktop
- **Secure Advisory Thread:** A server-side analytical companion designed to solve quantitative finance formulations.
- **Mathematical Integrations:** Ask complex questions about Stochastic Calculus (Itô's Lemma, drift-diffusion dynamics), Monte Carlo matrices, ARCH/GARCH volatility forecasting models, and receive fully typeset step-by-step proofs.
- **Python Code Generation:** Quickly output Python finite-difference code matrices or NumPy random walk arrays to test modeling schemas in external runtime environments.

---

## Technical Architecture

- **Client:** React 18, Vite, Tailwind CSS, Lucide Icons, and Recharts.
- **Backend:** Express & Node.js with native TypeScript strip-execution, providing secure credentials management.
- **Security & Sandboxing:** Input parameter filtering constraints, strict whitelists on historical query parameters, and server-side secret proxying keeping environment credentials fully confidential from client browsers.
- **Local Persistence:** Progress records, tactical transaction logs, and formulas achievements are stored locally in the workspace partition using secure local storage engines.

- ## License

This project is licensed under the MIT License. See the [LICENSE](./LICENSE) file for details.

## Disclaimer

ODINVEST is a personal educational and portfolio demonstration project. It does not provide financial advice, trading recommendations, or guaranteed investment outcomes.

---

## Author & Developer

ODINVEST was completely designed, engineered, and built by **Wasif Athar** (Contact: [wasifathar@gmail.com](mailto:wasifathar@gmail.com)).


