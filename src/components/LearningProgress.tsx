/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BookMarked, HelpCircle, Award, CheckCircle2, Circle, RefreshCw, Star, GraduationCap } from "lucide-react";

interface LearningProgressProps {
  completedFormulas: string[];
  acedQuizzes: string[];
  onToggleFormula: (id: string) => void;
  onNavigateToFormula: (id: string) => void;
  onNavigateToQuiz: () => void;
  onResetProgress: () => void;
}

export default function LearningProgress({
  completedFormulas,
  acedQuizzes,
  onToggleFormula,
  onNavigateToFormula,
  onNavigateToQuiz,
  onResetProgress,
}: LearningProgressProps) {
  
  const formulasMetadata = [
    { id: "itos-lemma", title: "Itô's Calculus", color: "text-emerald-400" },
    { id: "black-scholes-pde", title: "Black-Scholes PDE", color: "text-amber-400" },
    { id: "garch-model", title: "Vol-GARCH(1,1)", color: "text-violet-400" },
    { id: "value-at-risk", title: "Value at Risk", color: "text-rose-400" }
  ];

  const quizMetadata = [
    { category: "Derivatives", title: "Derivatives Pricing", level: "Medium" },
    { category: "Stochastic Calculus", title: "Stochastic Processes", level: "Hard" },
    { category: "Probability", title: "Expectation Probability", level: "Medium" },
    { category: "Portfolio Theory", title: "Portfolio Optimization", level: "Easy" },
    { category: "Market Microstructure", title: "Market Microstructure", level: "Medium" }
  ];

  const totalMilestones = formulasMetadata.length + quizMetadata.length;
  const completedMilestones = completedFormulas.length + acedQuizzes.length;
  const progressPercent = Math.round((completedMilestones / totalMilestones) * 100);

  // Dynamic academic rank calculator based on completion
  const getAcademicRank = (percent: number) => {
    if (percent === 100) return { title: "S-Tier Quant Scientist", style: "text-amber-400 border-amber-500/25 bg-amber-500/5 shadow-[0_0_10px_rgba(245,158,11,0.1)]" };
    if (percent >= 75) return { title: "A-Tier Financial Engineer", style: "text-emerald-400 border-emerald-500/25 bg-emerald-500/5" };
    if (percent >= 50) return { title: "B-Tier Hedger Specialist", style: "text-cyan-400 border-cyan-500/25 bg-cyan-500/5" };
    if (percent >= 25) return { title: "C-Tier Associate Trainee", style: "text-zinc-300 border-zinc-500/10 bg-zinc-500/5" };
    return { title: "D-Tier Junior Freshman", style: "text-zinc-500 border-white/5 bg-white/[0.01]" };
  };

  const currentRank = getAcademicRank(progressPercent);

  return (
    <div className="bg-[#0f0f0f] border border-white/10 rounded-xl p-5 space-y-5 shadow-lg" id="dashboard-sidebar-tracker">
      {/* Header title */}
      <div className="flex items-center justify-between border-b border-white/5 pb-2.5">
        <div className="flex items-center gap-2">
          <GraduationCap className="w-4 h-4 text-emerald-400 animate-pulse" />
          <h4 className="text-xs font-semibold text-white uppercase tracking-widest">
            Workspace Academy
          </h4>
        </div>
        <span className="text-[9px] font-mono font-bold text-white/35 bg-white/5 border border-white/10 rounded px-1.5 py-0.5">
          PROG: {completedMilestones}/{totalMilestones}
        </span>
      </div>

      {/* Global Progress Dial / Bar */}
      <div className="space-y-2 font-mono">
        <div className="flex justify-between items-baseline">
          <span className="text-[10px] text-white/50 uppercase tracking-widest font-bold">Total Mastery Index</span>
          <span className="text-base font-extrabold text-white">{progressPercent}%</span>
        </div>
        
        {/* Progress Bar with modern split cells layout */}
        <div className="h-2 w-full bg-[#050505] border border-white/10 rounded-full overflow-hidden flex p-0.5 gap-0.5">
          {Array.from({ length: totalMilestones }).map((_, i) => (
            <div
              key={i}
              className={`h-full flex-1 rounded-full transition-all duration-305 ${
                i < completedMilestones
                  ? "bg-gradient-to-r from-emerald-400 to-cyan-400"
                  : "bg-white/[0.03]"
              }`}
            />
          ))}
        </div>

        {/* Dynamic Rank Badge */}
        <div className={`mt-2 p-2.5 border rounded-lg text-center font-bold text-[10px] uppercase font-mono tracking-wider transition-all duration-300 ${currentRank.style}`}>
          <div className="flex items-center justify-center gap-1.5">
            <Star className="w-3.5 h-3.5 fill-current" />
            <span>{currentRank.title}</span>
          </div>
        </div>
      </div>

      {/* Section 1: Formulas Reference Chapters */}
      <div className="space-y-3">
        <div className="flex justify-between items-center text-[9px] uppercase font-mono font-bold text-white/35">
          <span className="tracking-wider flex items-center gap-1">
            <BookMarked className="w-3.5 h-3.5 text-emerald-400" />
            Formula Chapters
          </span>
          <span>{completedFormulas.length}/4 Done</span>
        </div>

        <div className="space-y-1.5" id="formula-completion-nodes">
          {formulasMetadata.map((chap) => {
            const isCompleted = completedFormulas.includes(chap.id);
            return (
              <div
                key={chap.id}
                className={`flex items-center justify-between p-2 rounded-lg border transition text-xs font-sans ${
                  isCompleted
                    ? "bg-emerald-500/[0.02] border-emerald-500/20 text-white/90"
                    : "bg-black/35 border-white/5 text-white/40 hover:border-white/10 hover:text-white"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onNavigateToFormula(chap.id)}
                  className="flex-1 text-left font-semibold truncate hover:underline cursor-pointer flex items-center gap-1.5"
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${chap.color}`} />
                  {chap.title}
                </button>

                <button
                  type="button"
                  onClick={() => onToggleFormula(chap.id)}
                  className="p-1 shrink-0 text-white/30 hover:text-white transition cursor-pointer"
                  title={isCompleted ? "Mark incomplete" : "Mark as read"}
                >
                  {isCompleted ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 fill-emerald-400/10" />
                  ) : (
                    <Circle className="w-4 h-4 text-white/10 hover:text-white/30" />
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Section 2: Mock Quizzes Aced */}
      <div className="space-y-3">
        <div className="flex justify-between items-center text-[9px] uppercase font-mono font-bold text-white/35">
          <span className="tracking-wider flex items-center gap-1">
            <HelpCircle className="w-3.5 h-3.5 text-cyan-400" />
            Interview Quiz Modules
          </span>
          <span>{acedQuizzes.length}/5 Aced</span>
        </div>

        <div className="grid grid-cols-1 gap-1.5" id="quiz-completion-nodes">
          {quizMetadata.map((q) => {
            const isAced = acedQuizzes.includes(q.category);
            return (
              <button
                key={q.category}
                type="button"
                onClick={onNavigateToQuiz}
                className={`w-full text-left p-2 rounded-xl border text-xs transition flex justify-between items-center cursor-pointer ${
                  isAced
                    ? "bg-cyan-500/[0.03] border-cyan-500/30 text-white"
                    : "bg-black/35 border-white/5 text-white/40 hover:border-white/10 hover:text-white"
                }`}
              >
                <div className="space-y-0.5 truncate">
                  <span className="font-semibold block truncate leading-tight">{q.title}</span>
                  <span className="text-[8px] font-mono text-white/20 uppercase tracking-widest font-bold">
                    Difficulty: {q.level}
                  </span>
                </div>

                <div className="shrink-0 pl-2">
                  {isAced ? (
                    <div className="flex items-center gap-1 text-[10px] font-mono font-bold text-cyan-450 uppercase animate-fadeIn">
                      <Award className="w-4 h-4 text-cyan-400" />
                      <span>ACED</span>
                    </div>
                  ) : (
                    <span className="text-[9px] font-mono font-semibold opacity-30">Pill</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Career Advice or Motivation Pill */}
      <div className="bg-[#050505] p-3 border border-white/5 rounded-lg text-[10px] leading-relaxed text-white/40 font-sans">
        <span className="font-bold text-white/60 font-mono block mb-0.5 uppercase">Mastery Recommendation:</span>
        {progressPercent === 100 ? (
          "Phenomenal! You've aced every mock and read all stochastic formulations. Your mathematical foundations are thoroughly optimal."
        ) : (
          "Earn the 'S-Tier' status by toggling Formula references as complete and securing correct answers for each of the 5 interview quiz questions."
        )}
      </div>

      {/* Tracker Resets */}
      {completedMilestones > 0 && (
        <button
          onClick={onResetProgress}
          type="button"
          className="w-full flex items-center justify-center gap-1.5 py-1.5 text-[9px] font-mono font-bold text-white/20 hover:text-rose-400 bg-white/[0.01] hover:bg-rose-500/5 border border-white/5 hover:border-rose-500/10 rounded transition cursor-pointer"
        >
          <RefreshCw className="w-3 h-3" />
          CLEAR STUDY ACHIEVEMENTS
        </button>
      )}
    </div>
  );
}
