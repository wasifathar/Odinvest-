/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from "react";
import { QuizQuestion } from "../types";
import { Award, Check, X, RotateCcw, AlertTriangle, ChevronRight } from "lucide-react";

interface QuantQuizProps {
  onQuizCompleted?: (correctCategories: string[]) => void;
  onQuestionCorrect?: (category: string) => void;
}

export default function QuantQuiz({
  onQuizCompleted,
  onQuestionCorrect,
}: QuantQuizProps) {
  const quizQuestions: QuizQuestion[] = [
    {
      id: "q1",
      category: "Derivatives",
      difficulty: "Medium",
      question: "Under standard Put-Call Parity, if a European call is priced at $5.00, the put is at $3.00, the strike (K) is $100, the risk-free rate is 5% (annual compounding), and expiration is exactly T = 1 year, what must the underlying stock spot price S₀ be to prevent arbitrage?",
      options: [
        "$98.13",
        "$97.12",
        "$100.00",
        "$95.12"
      ],
      correctIndex: 1, // $97.12
      explanation: "By Put-Call Parity: C + K·e^(-r·T) = P + S₀. Solving for S₀: S₀ = C - P + K·e^(-r·T) = 5.00 - 3.00 + 100·e^(-0.05 * 1.0) = 2.00 + 100·(0.951229) = 2.00 + 95.1229 = $97.12. If the price differs, arbitrageurs can earn riskless profits."
    },
    {
      id: "q2",
      category: "Stochastic Calculus",
      difficulty: "Hard",
      question: "Let dS_t = μ S_t dt + σ S_t dW_t represent a standard stock log-normal process (GBM). Using Itô's Lemma, find the drift coefficient of the process Y_t = S_t³.",
      options: [
        "3·μ + 3·σ²",
        "S_t³ (3·μ + σ²)",
        "S_t³ (3·μ + 3·σ²)",
        "3 · S_t³ · μ"
      ],
      correctIndex: 2, // S_t³ (3·μ + 3·σ²)
      explanation: "Let f(S) = S³. Derivatives are: f'(S) = 3S², f''(S) = 6S, f_t = 0. By Itô's Lemma, the differential is: df = [f_t + f'·(drift of S) + 0.5·f''·(diffusion of S)²]dt + f'·(diffusion)dW = [0 + 3S²·(μS) + 0.5·6S·(σS)²]dt + 3S²·(σS)dW = S³(3μ + 3σ²)dt + 3σS³dW. Thus, the drift coefficient is S_t³(3μ + 3σ²)."
    },
    {
      id: "q3",
      category: "Probability",
      difficulty: "Medium",
      question: "You flip a fair coin. If it lands heads, you win $2. If tails, you flip again. If this second flip is heads, you win $4. If tails, the game stops, and you win $0. What is the expected payout of this game?",
      options: [
        "$1.50",
        "$2.50",
        "$2.00",
        "$3.00"
      ],
      correctIndex: 2, // $2.00
      explanation: "Let's summarize the payouts and their probabilities: (1) Heads on first flip: p = 1/2, payout = $2. (2) Tails on first, heads on second: p = 1/4, payout = $4. (3) Tails then tails: p = 1/4, payout = $0. Expected Value = (1/2 * 2) + (1/4 * 4) + (1/4 * 0) = 1.00 + 1.00 + 0 = $2.00."
    },
    {
      id: "q4",
      category: "Portfolio Theory",
      difficulty: "Easy",
      question: "A portfolio has an expected return of 14% with an expected volatility of 20%. If the risk-free interest cash rate sits steady at 4.0%, what is the portfolio's Sharpe Ratio?",
      options: [
        "0.700",
        "0.500",
        "0.600",
        "0.800"
      ],
      correctIndex: 1, // 0.500
      explanation: "Sharpe Ratio = (R_p - R_f) / Volatility = (0.14 - 0.04) / 0.20 = 0.10 / 0.20 = 0.500. This measures excess portfolio return fetched per unit of volatility hazard."
    },
    {
      id: "q5",
      category: "Market Microstructure",
      difficulty: "Medium",
      question: "In standard centralized equity limit order books, which pricing execution mechanism takes absolute precedence in matching orders?",
      options: [
        "Time-Size precedence",
        "Price-Time precedence",
        "Volume-Price precedence",
        "Brokerage-Time precedence"
      ],
      correctIndex: 1, // Price-Time precedence
      explanation: "Almost all major digital exchanges enforce Price-Time precedence. This means orders are matched first by the best available price (highest bid or lowest ask), and among multiple orders at the identical price level, orders are filled based on who submitted them first chronologically."
    }
  ];

  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [score, setScore] = useState(0);
  const [showSummary, setShowSummary] = useState(false);
  const [historyAnswers, setHistoryAnswers] = useState<Array<{ qIndex: number; selected: number; isCorrect: boolean }>>([]);

  const currentQuestion = quizQuestions[currentIdx];

  const handleOptionSelect = (idx: number) => {
    if (quizSubmitted) return;
    setSelectedOpt(idx);
  };

  const handleSubmitAnswer = () => {
    if (selectedOpt === null || quizSubmitted) return;

    const isCorrect = selectedOpt === currentQuestion.correctIndex;
    if (isCorrect) {
      setScore((prev) => prev + 1);
      if (onQuestionCorrect) {
        onQuestionCorrect(currentQuestion.category);
      }
    }

    setHistoryAnswers((prev) => [
      ...prev,
      { qIndex: currentIdx, selected: selectedOpt, isCorrect }
    ]);

    setQuizSubmitted(true);
  };

  const handleNextQuestion = () => {
    if (currentIdx < quizQuestions.length - 1) {
      setCurrentIdx((prev) => prev + 1);
      setSelectedOpt(null);
      setQuizSubmitted(false);
    } else {
      setShowSummary(true);
      if (onQuizCompleted) {
        const acedCats = historyAnswers
          .filter((ans) => ans.isCorrect)
          .map((ans) => quizQuestions[ans.qIndex].category);
        onQuizCompleted(acedCats);
      }
    }
  };

  const handleRestartQuiz = () => {
    setCurrentIdx(0);
    setSelectedOpt(null);
    setQuizSubmitted(false);
    setScore(0);
    setShowSummary(false);
    setHistoryAnswers([]);
  };

  return (
    <div className="bg-[#0f0f0f] border border-white/10 rounded-xl p-6 max-w-3xl mx-auto" id="quant-quiz-root">
      {!showSummary ? (
        <div className="space-y-6">
          {/* Header Progress step */}
          <div className="flex justify-between items-center border-b border-white/10 pb-4">
            <div className="space-y-1">
              <span className="text-[10px] uppercase font-bold text-white/30 tracking-wider">Quant interview prep mock</span>
              <h3 className="text-sm font-semibold text-white">
                Question {currentIdx + 1} of {quizQuestions.length}
              </h3>
            </div>
            <div className="flex gap-2">
              <span className="text-xs bg-[#050505]/40 border border-white/5 px-2.5 py-1 rounded-full font-bold font-mono text-emerald-400">
                Score: {score}/{currentIdx + (quizSubmitted ? 1 : 0)}
              </span>
              <span className={`text-[10px] px-2 py-1 rounded font-bold tracking-wider uppercase ${
                currentQuestion.difficulty === "Easy" ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/10" :
                currentQuestion.difficulty === "Medium" ? "bg-amber-500/10 text-amber-400 border border-amber-500/10" :
                "bg-red-500/10 text-red-400 border border-red-500/10"
              }`}>
                {currentQuestion.difficulty}
              </span>
            </div>
          </div>

          {/* Question text */}
          <div className="space-y-4">
            <span className="text-[9px] font-bold uppercase bg-[#050505] text-white/40 px-2 py-0.5 rounded tracking-wider border border-white/5">
              {currentQuestion.category}
            </span>
            <p className="text-sm font-semibold text-white leading-relaxed font-sans">
              {currentQuestion.question}
            </p>
          </div>

          {/* Answer Options listing */}
          <div className="space-y-2.5">
            {currentQuestion.options.map((option, idx) => {
              let btnStyle = "bg-[#050505] border-white/5 hover:border-white/10 text-white/70";
              
              if (selectedOpt === idx) {
                btnStyle = "bg-[#050505] border-cyan-500 text-white ring-1 ring-cyan-500/40";
              }

              if (quizSubmitted) {
                if (idx === currentQuestion.correctIndex) {
                  btnStyle = "bg-emerald-500/10 border-emerald-500/40 text-emerald-400 font-semibold";
                } else if (selectedOpt === idx) {
                  btnStyle = "bg-red-500/15 border-red-500/40 text-red-400";
                } else {
                  btnStyle = "bg-[#050505] border-transparent text-white/20 opacity-30";
                }
              }

              return (
                <button
                  key={idx}
                  onClick={() => handleOptionSelect(idx)}
                  disabled={quizSubmitted}
                  className={`w-full text-left p-3.5 rounded-xl border text-xs transition duration-150 flex items-center justify-between cursor-pointer ${btnStyle}`}
                >
                  <span className="font-sans leading-relaxed">{option}</span>
                  {quizSubmitted && idx === currentQuestion.correctIndex && (
                    <Check className="w-4 h-4 text-emerald-400" />
                  )}
                  {quizSubmitted && selectedOpt === idx && idx !== currentQuestion.correctIndex && (
                    <X className="w-4 h-4 text-red-400" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Submissions or progression row */}
          <div className="flex justify-end pt-3 border-t border-white/10">
            {!quizSubmitted ? (
              <button
                onClick={handleSubmitAnswer}
                disabled={selectedOpt === null}
                className={`text-xs font-bold px-5 py-2.5 rounded-xl transition cursor-pointer ${
                  selectedOpt === null
                    ? "bg-white/5 text-white/20 cursor-not-allowed border border-white/5"
                    : "bg-emerald-500 text-black font-extrabold hover:bg-emerald-400 active:scale-95"
                }`}
              >
                Submit Answer
              </button>
            ) : (
              <button
                onClick={handleNextQuestion}
                className="text-xs font-bold px-5 py-2.5 bg-white/5 text-cyan-400 hover:bg-white/10 transition flex items-center gap-1 rounded-xl active:scale-95 border border-[#222] cursor-pointer"
              >
                {currentIdx < quizQuestions.length - 1 ? "Next Question" : "Finish Quiz"}
                <ChevronRight className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Detailed explanations feedback block */}
          {quizSubmitted && (
            <div className="p-4 bg-[#050505] border border-white/10 rounded-xl mt-4 space-y-2">
              <span className="text-[10px] font-bold uppercase font-mono text-emerald-400 block tracking-wider">
                Solution Explanation:
              </span>
              <p className="text-xs text-white/50 leading-relaxed font-sans">
                {currentQuestion.explanation}
              </p>
            </div>
          )}
        </div>
      ) : (
        /* Summary Scorecard page */
        <div className="py-6 text-center space-y-6">
          <div className="w-16 h-16 bg-emerald-500/10 rounded-full flex items-center justify-center mx-auto border border-emerald-500/20">
            <Award className="w-8 h-8 text-emerald-400" />
          </div>

          <div className="space-y-2">
            <h3 className="text-xl font-bold text-white">Congratulations on Completing the Quiz!</h3>
            <p className="text-xs text-white/40 max-w-sm mx-auto">
              Review your aggregate results and cross-reference concepts to refine your mathematical depth for quant pricing roles.
            </p>
          </div>

          {/* Score highlight */}
          <div className="bg-[#050505] border border-white/10 p-6 rounded-xl max-w-sm mx-auto space-y-1">
            <span className="text-[10px] font-semibold text-white/3o uppercase tracking-widest block">Final Score Report</span>
            <div className="text-4xl font-extrabold text-emerald-400 font-mono">
              {score} / {quizQuestions.length}
            </div>
            <span className="text-xs font-semibold text-white/40 block pt-1">
              ({Math.round((score / quizQuestions.length) * 100)}% Accuracy)
            </span>
          </div>

          {/* Question history list */}
          <div className="max-w-md mx-auto space-y-2 text-left bg-[#050505] p-4 rounded-xl border border-white/10">
            <span className="text-[9px] font-bold text-white/40 uppercase tracking-widest block mb-1">Answer History Summary:</span>
            {historyAnswers.map((ans, idx) => (
              <div key={idx} className="flex justify-between items-center text-xs py-1.5 border-b border-white/5 last:border-0">
                <span className="text-white/50 font-medium">Question {idx + 1} ({quizQuestions[idx].category})</span>
                <span className={`font-semibold font-mono flex items-center gap-1 ${ans.isCorrect ? "text-emerald-400" : "text-red-400"}`}>
                  {ans.isCorrect ? (
                    <>
                      <Check className="w-3.5 h-3.5" /> Correct
                    </>
                  ) : (
                    <>
                      <X className="w-3.5 h-3.5" /> Incorrect
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>

          {/* Quick interactive restart */}
          <button
            onClick={handleRestartQuiz}
            className="text-xs font-bold px-6 py-2.5 bg-white/5 text-white/90 hover:bg-white/10 transition rounded-xl flex items-center gap-1.5 mx-auto active:scale-95 border border-[#222] shadow-sm cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            Restart Quiz
          </button>
        </div>
      )}
    </div>
  );
}
