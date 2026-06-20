/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from "react";
import { 
  TrendingUp, 
  LineChart, 
  Coins, 
  BookOpen, 
  HelpCircle, 
  Sparkles,
  BookMarked,
  Layers,
  GraduationCap,
  Keyboard,
  Database
} from "lucide-react";
import BlackScholesModel from "./components/BlackScholesModel";
import MonteCarloSimulation from "./components/MonteCarloSimulation";
import PortfolioOptimizer from "./components/PortfolioOptimizer";
import MathReference from "./components/MathReference";
import QuantQuiz from "./components/QuantQuiz";
import AIQuantTutor from "./components/AIQuantTutor";
import LearningProgress from "./components/LearningProgress";
import QuantDigest from "./components/QuantDigest";
import InterestRateTermStructure from "./components/InterestRateTermStructure";
import KeyboardShortcutsModal from "./components/KeyboardShortcutsModal";
import CSVWorkspace from "./components/CSVWorkspace";

// tab selection type
type WorkoutTab = "greeks" | "montecarlo" | "portfolio" | "termstructure" | "cheatsheet" | "quiz" | "tutor" | "csvworkspace";

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkoutTab>("greeks");
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement;
      const isInput = active && (
        active.tagName === "INPUT" || 
        active.tagName === "TEXTAREA" || 
        active.tagName === "SELECT" ||
        active.hasAttribute("contenteditable")
      );

      // 1. ESC to close modal (always active)
      if (e.key === "Escape") {
        setIsShortcutsOpen(false);
        return;
      }

      // 2. Alt/Option + 1-8 to switch tabs
      if (e.altKey && !isNaN(Number(e.key))) {
        const num = Number(e.key);
        const tabs: WorkoutTab[] = ["greeks", "montecarlo", "portfolio", "termstructure", "cheatsheet", "quiz", "tutor", "csvworkspace"];
        if (num >= 1 && num <= 8) {
          e.preventDefault();
          setActiveTab(tabs[num - 1]);
        }
        return;
      }

      // If focused inside custom interactive elements, skip simple letter/symbol hotkeys
      if (isInput) return;

      // 3. Alt+K, Alt+/, or '?' key to open cheat sheet modal
      if ((e.altKey && (e.key === "k" || e.key === "K" || e.key === "/")) || e.key === "?") {
        e.preventDefault();
        setIsShortcutsOpen(prev => !prev);
        return;
      }

      // 4. Alt+R to trigger academic progress reset
      if (e.altKey && (e.key === "r" || e.key === "R")) {
        e.preventDefault();
        if (confirm("Reset academic streak, mastered concepts, and quiz progress?")) {
          handleResetProgress();
        }
        return;
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Lifted academic tracking states (persisted in localStorage)
  const [completedFormulas, setCompletedFormulas] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("odinvest_completed_formulas");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [acedQuizzes, setAcedQuizzes] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("odinvest_aced_quizzes");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Track currently active formula globally to support sidebar jump navigation
  const [activeFormulaId, setActiveFormulaId] = useState<string>("itos-lemma");

  const handleToggleFormula = (id: string) => {
    setCompletedFormulas((prev) => {
      const next = prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id];
      localStorage.setItem("odinvest_completed_formulas", JSON.stringify(next));
      return next;
    });
  };

  const handleQuizCompleted = (correctCategories: string[]) => {
    setAcedQuizzes((prev) => {
      const uniqueCats = Array.from(new Set([...prev, ...correctCategories]));
      localStorage.setItem("odinvest_aced_quizzes", JSON.stringify(uniqueCats));
      return uniqueCats;
    });
  };

  const handleQuestionCorrect = (category: string) => {
    setAcedQuizzes((prev) => {
      if (prev.includes(category)) return prev;
      const next = [...prev, category];
      localStorage.setItem("odinvest_aced_quizzes", JSON.stringify(next));
      return next;
    });
  };

  const handleNavigateToFormula = (id: string) => {
    setActiveFormulaId(id);
    setActiveTab("cheatsheet");
  };

  const handleNavigateToQuiz = () => {
    setActiveTab("quiz");
  };

  const handleResetProgress = () => {
    setCompletedFormulas([]);
    setAcedQuizzes([]);
    localStorage.removeItem("odinvest_completed_formulas");
    localStorage.removeItem("odinvest_aced_quizzes");
  };

  return (
    <div className="min-h-screen bg-[#050505] text-[#e5e5e5] flex flex-col justify-between selection:bg-emerald-500 selection:text-black font-sans antialiased" id="quant-finance-app-root">
      
      {/* Primary Workspace Nav Bar Header */}
      <header className="border-b border-white/10 bg-[#0a0a0a] sticky top-0 z-50 print:hidden">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-col md:flex-row justify-between items-center gap-4">
          
          {/* Logo Brand Title with "Elegant Dark" aesthetics */}
          <div className="flex items-center gap-8">
            <div className="flex items-center gap-2">
              <svg className="w-8 h-8 text-emerald-500" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
                <circle cx="50" cy="50" r="44" stroke="currentColor" strokeWidth="6" fill="none" />
                <polygon points="37,28 48,46 37,64 26,46" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                <polyline points="53,29 64,64 75,29" stroke="currentColor" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
              </svg>
              <span className="text-lg font-semibold tracking-wider text-white">OD<span className="text-emerald-500">INVEST</span></span>
            </div>
            <div className="hidden lg:block">
              <p className="text-[10px] text-white/40 font-medium uppercase tracking-widest font-mono">Quantitative Workspace & Empirical Sandbox</p>
            </div>
          </div>

          {/* Practical reference widgets */}
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-white/60">
            <button
              onClick={() => setIsShortcutsOpen(true)}
              className="text-[10px] bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/25 hover:border-cyan-500/40 text-cyan-400 px-2.5 py-1 rounded font-bold flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
              title="Keyboard Shortcuts Cheat Sheet [Alt+K]"
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span>Shortcuts [Alt+K]</span>
            </button>
            <span className="bg-white/5 border border-white/5 px-2.5 py-1 rounded text-[10px]">
              Market Rate (R_f): <span className="text-emerald-400 font-bold">5.0%</span>
            </span>
            <span className="text-[10px] bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 px-2.5 py-1 rounded font-bold sm:flex items-center gap-1.5 shadow-sm hidden">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
              Workspace Synced
            </span>
          </div>

        </div>
      </header>

      {/* Main Core Dashboard Layout */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        
        {/* Navigation Tabs bar with custom Dark accents */}
        <div className="flex flex-wrap gap-1 bg-[#0a0a0a] p-1 border border-white/10 rounded-xl max-w-full overflow-x-auto scrollbar-none shadow-sm print:hidden">
          {/* Option Greeks Tab */}
          <button
            onClick={() => setActiveTab("greeks")}
            className={`flex items-center gap-2 text-xs py-2.5 px-4 font-bold rounded-lg transition-all ${
              activeTab === "greeks"
                ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-md"
                : "text-white/40 hover:text-white hover:bg-white/5"
            }`}
          >
            <TrendingUp className="w-4 h-4" />
            Option Greeks (BSM)
          </button>

          {/* Monte Carlo Simulated Pathways Tab */}
          <button
            onClick={() => setActiveTab("montecarlo")}
            className={`flex items-center gap-2 text-xs py-2.5 px-4 font-bold rounded-lg transition-all ${
              activeTab === "montecarlo"
                ? "bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 shadow-md"
                : "text-white/40 hover:text-white hover:bg-white/5"
            }`}
          >
            <LineChart className="w-4 h-4" />
            GBM Path Simulator
          </button>

          {/* MPT Portfolio Optimization Tab */}
          <button
            onClick={() => setActiveTab("portfolio")}
            className={`flex items-center gap-2 text-xs py-2.5 px-4 font-bold rounded-lg transition-all ${
              activeTab === "portfolio"
                ? "bg-yellow-500/10 text-yellow-500 border border-yellow-500/20 shadow-md"
                : "text-white/40 hover:text-white hover:bg-white/5"
            }`}
          >
            <Coins className="w-4 h-4" />
            MPT Portfolio Optimizer
          </button>

          {/* Interest Rate Term Structure Tab */}
          <button
            onClick={() => setActiveTab("termstructure")}
            className={`flex items-center gap-2 text-xs py-2.5 px-4 font-bold rounded-lg transition-all ${
              activeTab === "termstructure"
                ? "bg-orange-500/10 text-orange-400 border border-orange-500/20 shadow-md"
                : "text-white/40 hover:text-white hover:bg-white/5"
            }`}
          >
            <Layers className="w-4 h-4 text-orange-400" />
            Term Structure
          </button>

          {/* Formulations Cheat sheet Tab */}
          <button
            onClick={() => setActiveTab("cheatsheet")}
            className={`flex items-center gap-2 text-xs py-2.5 px-4 font-bold rounded-lg transition-all ${
              activeTab === "cheatsheet"
                ? "bg-rose-500/10 text-rose-500 border border-rose-500/20 shadow-md"
                : "text-white/40 hover:text-white hover:bg-white/5"
            }`}
          >
            <BookMarked className="w-4 h-4" />
            Formula Reference
          </button>

          {/* Quant Mock Quiz Tab */}
          <button
            onClick={() => setActiveTab("quiz")}
            className={`flex items-center gap-2 text-xs py-2.5 px-4 font-bold rounded-lg transition-all ${
              activeTab === "quiz"
                ? "bg-white/10 text-white border border-white/20 shadow-md"
                : "text-white/40 hover:text-white hover:bg-white/5"
            }`}
          >
            <HelpCircle className="w-4 h-4" />
            Interview Prep Quiz
          </button>

          {/* Secure Advisory Desk Tab */}
          <button
            onClick={() => setActiveTab("tutor")}
            className={`flex items-center gap-2 text-xs py-2.5 px-4 font-bold rounded-lg transition-all ${
              activeTab === "tutor"
                ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-md"
                : "text-white/40 hover:text-white hover:bg-white/5"
            }`}
          >
            <BookOpen className="w-4 h-4 text-emerald-400" />
            ODINVEST Advisor
          </button>

          {/* CSV Data Workspace Tab */}
          <button
            onClick={() => setActiveTab("csvworkspace")}
            className={`flex items-center gap-2 text-xs py-2.5 px-4 font-bold rounded-lg transition-all ${
              activeTab === "csvworkspace"
                ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-md"
                : "text-white/40 hover:text-white hover:bg-white/5"
            }`}
          >
            <Database className="w-4 h-4 text-emerald-400" />
            CSV Data Workspace
          </button>
        </div>

        {/* Main 2-column grid layout with workspace dashboard sidebar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start print:block">
          {/* Main workspace section */}
          <div className={`${
            activeTab === "portfolio" || activeTab === "csvworkspace"
              ? "lg:col-span-12"
              : "lg:col-span-8 xl:col-span-9"
          } space-y-6 print:col-span-12 print:w-full`}>
            {/* Tab Modules Content Panels */}
            <div className="transition-all duration-200">
              {activeTab === "greeks" && <BlackScholesModel />}
              {activeTab === "montecarlo" && <MonteCarloSimulation />}
              {activeTab === "portfolio" && <PortfolioOptimizer />}
              {activeTab === "termstructure" && <InterestRateTermStructure />}
              {activeTab === "cheatsheet" && (
                <MathReference
                  activeFormulaId={activeFormulaId}
                  setActiveFormulaId={setActiveFormulaId}
                  completedFormulas={completedFormulas}
                  onToggleFormula={handleToggleFormula}
                />
              )}
              {activeTab === "quiz" && (
                <QuantQuiz
                  onQuizCompleted={handleQuizCompleted}
                  onQuestionCorrect={handleQuestionCorrect}
                />
              )}
              {activeTab === "tutor" && <AIQuantTutor />}
              {activeTab === "csvworkspace" && <CSVWorkspace />}
            </div>
          </div>

          {/* Persistent Sidebar tracker panel */}
          {activeTab !== "portfolio" && activeTab !== "csvworkspace" && (
            <div className="lg:col-span-4 xl:col-span-3 space-y-6 print:hidden">
              <LearningProgress
                completedFormulas={completedFormulas}
                acedQuizzes={acedQuizzes}
                onToggleFormula={handleToggleFormula}
                onNavigateToFormula={handleNavigateToFormula}
                onNavigateToQuiz={handleNavigateToQuiz}
                onResetProgress={handleResetProgress}
              />
              <QuantDigest />
            </div>
          )}
        </div>

      </main>

      {/* Elegant Dark Status Footer */}
      <footer className="bg-[#0a0a0a] border-t border-white/10 py-5 text-[10px] font-mono text-white/40 print:hidden">
        <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row justify-between items-center gap-4">
          <div className="flex flex-wrap gap-6 justify-center md:justify-start">
            <span>MEM: 2.4GB/16GB</span>
            <span className="text-emerald-500 font-bold">API: CONNECTED</span>
            <span>LATENCY: 14ms</span>
            <span className="hidden sm:inline">© {new Date().getFullYear()} ODINVEST Platform</span>
          </div>
          <div className="flex flex-wrap gap-4 justify-center md:justify-end">
            <span>S&P500 <span className="text-emerald-400 font-semibold">+1.2%</span></span>
            <span>UST10Y <span className="text-rose-400 font-semibold">-0.03%</span></span>
            <span>BTC/USD <span className="text-emerald-400 font-semibold">+4.8%</span></span>
          </div>
        </div>
      </footer>

      {/* Keyboard Shortcuts Interactive Modal Overlay */}
      <KeyboardShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
        onSelectTab={(tab) => setActiveTab(tab)}
        activeTab={activeTab}
      />

    </div>
  );
}
