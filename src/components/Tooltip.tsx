/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Info, HelpCircle } from "lucide-react";

interface TooltipProps {
  content: string | React.ReactNode;
  title?: string;
  children: React.ReactNode;
  position?: "top" | "bottom" | "left" | "right";
  className?: string;
  inline?: boolean;
}

export function Tooltip({
  content,
  title,
  children,
  position = "top",
  className = "",
  inline = true
}: TooltipProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Position classes
  let positionClasses = "";
  let arrowClasses = "";

  switch (position) {
    case "top":
      positionClasses = "bottom-full mb-2.5 left-1/2 -translate-x-1/2 origin-bottom";
      arrowClasses = "top-full left-1/2 -translate-x-1/2 border-t-zinc-800 border-x-transparent border-b-transparent";
      break;
    case "bottom":
      positionClasses = "top-full mt-2.5 left-1/2 -translate-x-1/2 origin-top";
      arrowClasses = "bottom-full left-1/2 -translate-x-1/2 border-b-zinc-800 border-x-transparent border-t-transparent";
      break;
    case "left":
      positionClasses = "right-full mr-2.5 top-1/2 -translate-y-1/2 origin-right";
      arrowClasses = "left-full top-1/2 -translate-y-1/2 border-l-zinc-800 border-y-transparent border-r-transparent";
      break;
    case "right":
      positionClasses = "left-full ml-2.5 top-1/2 -translate-y-1/2 origin-left";
      arrowClasses = "right-full top-1/2 -translate-y-1/2 border-r-zinc-800 border-y-transparent border-l-transparent";
      break;
  }

  return (
    <div
      ref={containerRef}
      className={`relative ${inline ? "inline-block" : "block"} ${className}`}
      onMouseEnter={() => setIsOpen(true)}
      onMouseLeave={() => setIsOpen(false)}
      onFocus={() => setIsOpen(true)}
      onBlur={() => setIsOpen(false)}
    >
      {children}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: position === "top" ? 4 : position === "bottom" ? -4 : 0 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: position === "top" ? 2 : position === "bottom" ? -2 : 0 }}
            transition={{ duration: 0.15, ease: "easeOut" }}
            className={`absolute z-50 w-64 p-3 bg-zinc-900 border border-white/10 rounded-xl shadow-2xl text-xs font-sans text-white/90 pointer-events-none ${positionClasses}`}
            id={`tooltip-${title ? title.toLowerCase().replace(/\s+/g, "-") : "info"}`}
          >
            {/* Tiny arrow pointing to target */}
            <div className={`absolute border-4 ${arrowClasses}`} />
            
            {title && (
              <div className="flex items-center gap-1.5 font-bold text-white mb-1 font-mono tracking-wider uppercase text-[10.5px] border-b border-white/5 pb-1">
                <HelpCircle className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>{title}</span>
              </div>
            )}
            <div className="leading-relaxed text-white/80 text-[10.5px]">
              {content}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// Definition bank for commonly requested terms
export const FinancialDefinitions = {
  deltaNeutral: {
    title: "Delta-Neutral (Δ-Neutral)",
    content: "A risk management strategy where the net premium sensitivity to underlying stock price movements is close to zero. Realized by combining long options with offsetting short/long shares, or balancing calls with puts, so that portfolio Delta sums to 0. Required to scalp Gamma profits without directional exposure."
  },
  sharpeRatio: {
    title: "Sharpe Ratio",
    content: "A standard metric for calculating risk-adjusted return: (Portfolio Return - Risk Free Rate) / Annualized Portfolio Volatility. Ratios above 1.0 are considered good; above 2.0 outstanding. Represents the excess yield harvested per unit of standard deviation risk."
  },
  delta: {
    title: "Delta (Δ)",
    content: "Measures the expected change in option price for a $1.00 move in the underlying asset. Ranges from 0 to 1 for Call Options, and -1 to 0 for Put Options. Also represents the approximate theoretical probability that the option finishes inside the money (ITM)."
  },
  gamma: {
    title: "Gamma (Γ)",
    content: "Measures the absolute rate of change in Delta (Δ) per $1.00 move in the underlying asset. It represents the acceleration of directional pricing. Highest for At-the-Money options near expiration. Crucial for understanding tail-risk spikes."
  },
  vega: {
    title: "Vega (ν)",
    content: "Measures option sensitivity to a 1% absolute shift in global Implied Volatility (IV). Represents the option's value changes relative strictly to market fear/uncertainty metrics. Long option owners are +Vega; short premium sellers are -Vega."
  },
  theta: {
    title: "Theta (θ)",
    content: "Measures option premium time decay, indicating how much the option's theoretical pricing declines per calendar day. Long option buyers lose this value daily (-Theta), whereas short premium credit sellers collect it as linear passive gain (+Theta)."
  },
  rho: {
    title: "Rho (ρ)",
    content: "Measures option sensitivity to a 1% absolute change in the baseline Risk-Free Interest Rate. Call options gain value as interest rates rise (+Rho); Put options decline in value (-Rho)."
  },
  impliedVolatility: {
    title: "Implied Volatility (IV)",
    content: "The market's forecast of a likely standard-deviation movement in the underlying asset price over the lifetime of the option. Solved reversely from option quotes using numerical models (Black-Scholes bisection), encapsulating investor uncertainty."
  },
  efficientFrontier: {
    title: "Efficient Frontier",
    content: "The set of optimal portfolios on a risk-return coordinates scatter-plot that offer the highest expected return for a defined level of risk, or the lowest risk for a given level of expected return. Created via Modern Portfolio Theory (MPT) variance-covariance optimization."
  }
};
