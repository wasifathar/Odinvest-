/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useRef, useEffect } from "react";
import { Send, Loader2, BookOpen, Terminal, Sparkles, HelpCircle, AlertCircle } from "lucide-react";
import { MathTextRenderer } from "./MathRenderer";

interface ChatMessage {
  role: "user" | "model";
  text: string;
}

export default function AIQuantTutor() {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "model",
      text: "Hello! I am your ODINVEST Advisor. I can help you with Stochastic Calculus (Itô's Lemma, Brownian motion differentials), Derivatives Pricing (replication proofs, Monte Carlo, FDM matrices), Volatility Forecasting (ARCH/GARCH), Risk Management thresholds (VaR/CVaR), and full quantitative code implementations in Python or C++. What pricing or risk question shall we analyze today?"
    }
  ]);
  const [userInput, setUserInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on thread update
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  // Pre-loaded coaching prompt tags
  const promptPills = [
    { label: "Explain Itô's Lemma simply", prompt: "Explain Itô's Lemma simply. Show the standard equations, and then walk me through a simple, intuitive derivation showing why we must include the second-order volatility variance derivative term." },
    { label: "Python: Implemented Implied Vol", prompt: "Write a complete, highly optimized Python function to calculate Option Implied Volatility using the Newton-Raphson numerical search method. Ensure you handle divide-by-zero, out-of-bounds, and non-convergence scenarios safely." },
    { label: "Derive BSM replicating portfolio", prompt: "Walk me step-by-step through the standard hedge-portfolio replication proof for the Black-Scholes Partial Differential Equation (PDE). Start at assembling the portfolio consisting of buying a share of stock and shorting an option, and complete at the final BSM PDE equation." },
    { label: "Explain GARCH stationary limits", prompt: "Explain the stationarity requirements for a GARCH(1,1) model. What happens if the sum of alpha and beta coefficients compiles to >= 1? Detail how this translates to mean reversion and pricing stability." }
  ];

  const handleSendMessage = async (customPrompt?: string) => {
    const textToSend = customPrompt || userInput;
    if (!textToSend.trim() || isLoading) return;

    setErrorText(null);
    const updatedMessages: ChatMessage[] = [...messages, { role: "user", text: textToSend }];
    setMessages(updatedMessages);
    if (!customPrompt) setUserInput("");

    setIsLoading(true);

    try {
      const response = await fetch("/api/quant-tutor", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          prompt: textToSend,
          // Sending historical chat as context
          history: messages.map(msg => ({
            role: msg.role,
            text: msg.text
          }))
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "An error occurred while pricing the tutor request.");
      }

      setMessages(prev => [...prev, { role: "model", text: data.text }]);
    } catch (err: any) {
      console.error(err);
      setErrorText(err.message || "Failed to communicate with the advisor. Is the system API Key active?");
    } finally {
      setIsLoading(false);
    }
  };

  const handlePillSelect = (prompt: string) => {
    handleSendMessage(prompt);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 h-[calc(100vh-210px)] min-h-[500px]" id="ai-quant-tutor-root">
      {/* Suggestions and Pills column */}
      <div className="lg:col-span-4 bg-[#0f0f0f] border border-white/10 p-4 rounded-xl flex flex-col justify-between">
        <div className="space-y-4">
          <div className="space-y-11 mb-2">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-white/40 uppercase tracking-widest flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-emerald-400" />
                Prompt Pills
              </h3>
              <p className="text-xs text-white/45">Click a prompt below to launch advanced mathematical derivations or Python scripts instantly.</p>
            </div>
          </div>

          <div className="space-y-2.5">
            {promptPills.map((p, idx) => (
              <button
                key={idx}
                onClick={() => handlePillSelect(p.prompt)}
                disabled={isLoading}
                className="w-full text-left p-3 rounded-lg border border-white/5 bg-[#050505]/60 hover:bg-[#050505] hover:border-white/10 hover:text-white text-xs font-semibold text-white/40 transition leading-relaxed disabled:opacity-50 cursor-pointer"
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Informational advice box */}
        <div className="bg-[#050505] border border-white/10 p-3.5 rounded-lg text-[10px] leading-relaxed space-y-1.5 font-sans">
          <p className="text-white/60 flex items-center gap-1 font-bold uppercase tracking-wider">
            <AlertCircle className="w-4 h-4 text-emerald-400" />
            Full-Stack Safety:
          </p>
          <p className="text-white/40 leading-normal">
            This module routes request parameters via a secure Express pathway to our dedicated analytical servers. All workspace configurations remain completely confidential and are never sent to client browsers.
          </p>
        </div>
      </div>

      {/* Primary Chat Box */}
      <div className="lg:col-span-8 bg-[#0f0f0f] border border-white/10 rounded-xl flex flex-col justify-between overflow-hidden relative">
        {/* Top Header info */}
        <div className="bg-[#050505]/40 px-5 py-3 border-b border-white/10 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="text-xs font-semibold text-white/70">Active Coaching Thread</span>
          </div>
          <span className="text-[10px] text-white/30 font-mono">Engine: ODINVEST Core v3.5</span>
        </div>

        {/* Chat Messages flow */}
        <div className="p-5 flex-1 overflow-y-auto space-y-4 max-h-[calc(100vh-340px)] min-h-[300px]">
          {messages.map((msg, idx) => {
            const isModel = msg.role === "model";
            return (
              <div
                key={idx}
                className={`flex gap-3 leading-relaxed max-w-[85%] ${
                  isModel ? "self-start mr-auto" : "self-end ml-auto flex-row-reverse"
                }`}
              >
                {/* Avatar Icon */}
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold text-xs flex-shrink-0 border uppercase ${
                  isModel 
                    ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" 
                    : "bg-cyan-500/10 border-cyan-500/20 text-cyan-400"
                }`}>
                  {isModel ? "A" : "U"}
                </div>

                {/* Message Balloon */}
                <div className={`p-4 rounded-xl border text-xs text-white/95 font-sans space-y-2 overflow-x-auto max-w-full ${
                  isModel 
                    ? "bg-[#050505]/70 border-white/5 rounded-tl-none" 
                    : "bg-[#050505] border-white/10 rounded-tr-none"
                }`}>
                  <MathTextRenderer text={msg.text} />
                </div>
              </div>
            );
          })}

          {/* Typing Indicator */}
          {isLoading && (
            <div className="flex gap-3 max-w-[85%] self-start mr-auto">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/10 flex items-center justify-center font-bold text-xs flex-shrink-0 animate-pulse text-emerald-400">
                A
              </div>
              <div className="p-4 rounded-xl border bg-[#050505]/70 border-white/5 rounded-tl-none flex items-center gap-2 text-white/40 text-xs font-sans">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                <span>Formulating math response...</span>
              </div>
            </div>
          )}

          {/* Error notifications */}
          {errorText && (
            <div className="bg-red-500/10 border border-red-500/20 text-red-300 p-4 rounded-xl text-xs flex items-start gap-2 max-w-[85%]">
              <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
              <div>
                <span className="font-bold">Coaching Error:</span> {errorText}
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* User Input Input Row */}
        <div className="p-4 bg-[#050505] border-t border-white/10">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex gap-2.5 items-center"
          >
            <input
              type="text"
              value={userInput}
              onChange={(e) => setUserInput(e.target.value)}
              placeholder="Ask about stochastic drift, replicating delta proofs, Sharpe weights..."
              disabled={isLoading}
              className="flex-1 bg-[#0f0f0f] border border-[#222] outline-none text-xs text-white px-4 py-3 rounded-lg focus:border-white/20 transition"
            />
            <button
              type="submit"
              disabled={isLoading || !userInput.trim()}
              className={`p-3 rounded-lg font-bold transition flex items-center justify-center ${
                isLoading || !userInput.trim()
                  ? "bg-white/5 border border-white/5 text-white/20 cursor-not-allowed"
                  : "bg-emerald-500 text-black hover:bg-emerald-400 cursor-pointer active:scale-95"
              }`}
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
