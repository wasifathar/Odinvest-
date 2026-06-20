/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, Keyboard, ArrowRight, Zap, RefreshCw, Sparkles, HelpCircle } from "lucide-react";

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTab: (tab: "greeks" | "montecarlo" | "portfolio" | "termstructure" | "cheatsheet" | "quiz" | "tutor" | "csvworkspace") => void;
  activeTab: string;
}

export default function KeyboardShortcutsModal({
  isOpen,
  onClose,
  onSelectTab,
  activeTab
}: KeyboardShortcutsModalProps) {
  
  const tabsList = [
    { num: "1", label: "Option Greeks (BSM)", tabId: "greeks" as const },
    { num: "2", label: "GBM Path Simulator", tabId: "montecarlo" as const },
    { num: "3", label: "MPT Portfolio Optimizer", tabId: "portfolio" as const },
    { num: "4", label: "Term Structure Curve", tabId: "termstructure" as const },
    { num: "5", label: "Formula Reference", tabId: "cheatsheet" as const },
    { num: "6", label: "Interview Prep Quiz", tabId: "quiz" as const },
    { num: "7", label: "ODINVEST Advisor", tabId: "tutor" as const },
    { num: "8", label: "CSV Data Workspace", tabId: "csvworkspace" as const },
  ];

  const generalActionsList = [
    { keys: ["Alt", "K"], action: "Toggle keyboard shortcuts cheat sheet panel" },
    { keys: ["Shift", "?"], action: "Open shortcuts cheatsheet (outside inputs)" },
    { keys: ["Esc"], action: "Close shortcuts modal or exit detail view modal" },
    { keys: ["Alt", "R"], action: "Reset study streak and checked-off formula lists" },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          {/* Backdrop Blur overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-black/85 backdrop-blur-md cursor-pointer"
          />

          {/* Modal Container */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 15 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: "spring", duration: 0.4, bounce: 0.15 }}
            className="relative bg-zinc-950 border border-white/10 w-full max-w-xl rounded-2xl shadow-3xl overflow-hidden z-10 font-sans"
            id="keyboard-shortcuts-modal"
          >
            {/* Header */}
            <div className="bg-[#0b0b0b] border-b border-white/10 px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded bg-cyan-500/15 flex items-center justify-center text-cyan-400 border border-cyan-500/20">
                  <Keyboard className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white tracking-wide uppercase font-mono">ODINVEST Shortcuts</h3>
                  <p className="text-[10px] text-zinc-500 font-medium">In-Workspace Navigation & Functional Hotkeys</p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-7 h-7 bg-white/5 border border-white/5 rounded-full flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition active:scale-95 cursor-pointer"
                aria-label="Close shortcuts modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Content Body */}
            <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto custom-scrollbar">
              
              {/* Alert prompt about shortcuts */}
              <div className="p-3 bg-cyan-900/10 border border-cyan-500/15 rounded-xl flex items-start gap-2.5">
                <Zap className="w-4 h-4 text-cyan-400 mt-0.5 shrink-0 animate-pulse" />
                <p className="text-[10.5px] text-cyan-200/80 leading-relaxed font-normal">
                  Toggle navigation and core features at light-speed directly. Users holding Mac devices can make use of standard <kbd className="bg-black/60 font-mono text-[10px] px-1.5 py-0.5 border border-white/10 rounded mx-0.5 text-white/90">Option</kbd> modifier keys instead of <kbd className="bg-black/60 font-mono text-[10px] px-1.5 py-0.5 border border-white/10 rounded mx-0.5 text-white/90">Alt</kbd>.
                </p>
              </div>

              {/* Grid section */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                
                {/* Panel A: Module Tabs Switcher */}
                <div className="space-y-3">
                  <h4 className="text-[11px] font-bold text-cyan-400 font-mono uppercase tracking-widest flex items-center gap-1.5 border-b border-white/5 pb-1">
                    <span className="w-1.5 h-1.5 bg-cyan-400 rounded-full"></span>
                    Workspace Modules
                  </h4>
                  <div className="space-y-1.5">
                    {tabsList.map((item) => {
                      const isActive = activeTab === item.tabId;
                      return (
                        <button
                          key={item.num}
                          onClick={() => {
                            onSelectTab(item.tabId);
                            onClose();
                          }}
                          className={`w-full flex items-center justify-between p-2 rounded-lg text-left text-[11px] font-medium border transition group cursor-pointer ${
                            isActive
                              ? "bg-cyan-500/10 border-cyan-500/20 text-cyan-300"
                              : "bg-black/30 border-white/5 hover:border-white/10 text-white/70 hover:text-white"
                          }`}
                        >
                          <span className="truncate pr-2">{item.label}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[9px] text-white/30 group-hover:text-cyan-400/40 transition">
                              {isActive ? "ACTIVE" : "GO TO"}
                            </span>
                            <div className="flex gap-0.5 font-mono">
                              <kbd className="bg-black px-1.5 py-0.5 border border-white/10 rounded font-semibold text-white/60">Alt</kbd>
                              <span className="text-white/40 font-semibold self-center">+</span>
                              <kbd className="bg-zinc-800 px-1.5 py-0.5 rounded font-bold text-cyan-300 border border-cyan-500/25">{item.num}</kbd>
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Panel B: Global Functions */}
                <div className="space-y-3">
                  <h4 className="text-[11px] font-bold text-emerald-400 font-mono uppercase tracking-widest flex items-center gap-1.5 border-b border-white/5 pb-1">
                    <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full"></span>
                    General Actions
                  </h4>
                  <div className="space-y-2">
                    {generalActionsList.map((item, idx) => (
                      <div
                        key={idx}
                        className="flex items-start justify-between p-2.5 rounded-lg bg-black/40 border border-white/5 space-y-0.5 flex-col"
                      >
                        <span className="text-[10.5px] text-white/65 leading-tight">{item.action}</span>
                        <div className="flex items-center gap-0.5 pt-1.5 font-mono">
                          {item.keys.map((key, kIdx) => (
                            <React.Fragment key={kIdx}>
                              {kIdx > 0 && <span className="text-white/30 text-[9px] px-0.5">+</span>}
                              <kbd className={`px-1.5 py-0.5 rounded border text-[10px] ${
                                key === "Alt" || key === "Shift"
                                  ? "bg-black border-white/10 text-white/50"
                                  : "bg-zinc-900 border-white/15 text-emerald-400 font-bold"
                              }`}>
                                {key}
                              </kbd>
                            </React.Fragment>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Bonus interactive diagnostic info */}
                  <div className="p-3 bg-white/5 border border-white/5 rounded-xl space-y-1.5">
                    <div className="flex justify-between text-[9px] font-mono text-white/45">
                      <span>SYSTEM KEYMAPS:</span>
                      <span className="text-emerald-400 font-bold">OPTIMIZED</span>
                    </div>
                    <p className="text-[9.5px] text-white/30 leading-normal">
                      Hotkeys auto-suspend when focused on inputs and textareas to ensure seamless parameters typing or advisor request typing.
                    </p>
                  </div>
                </div>

              </div>

            </div>

            {/* Footer */}
            <div className="bg-[#0b0b0b] border-t border-white/10 px-6 py-4 flex items-center justify-between text-[10px] font-mono text-white/40">
              <span className="flex items-center gap-1">
                <HelpCircle className="w-3 h-3 text-cyan-400" />
                Press <kbd className="bg-black px-1.5 py-0.5 rounded border border-white/10 text-white/60">Esc</kbd> anytime to exit
              </span>
              <button
                onClick={onClose}
                className="text-cyan-400 hover:text-cyan-300 font-bold uppercase transition select-none tracking-wide"
              >
                DISMISS REFERENCE
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
