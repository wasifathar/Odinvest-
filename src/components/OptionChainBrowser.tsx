/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo, FormEvent } from "react";
import { Search, RefreshCw, Zap, HelpCircle, BookOpen, ChevronRight, Activity, Percent, ArrowUpRight } from "lucide-react";

interface OptionContract {
  strike: number;
  lastPrice: number;
  bid: number;
  ask: number;
  impliedVolatility: number;
  volume: number;
  openInterest: number;
}

interface OptionChainResponse {
  ticker: string;
  underlyingPrice: number;
  expirationDates: number[];
  selectedExpiration: number;
  calls: OptionContract[];
  puts: OptionContract[];
  isFallback: boolean;
}

interface OptionChainBrowserProps {
  currentTicker: string;
  onSelectOption: (strike: number, expirationSec: number, volatility: number, spotPrice: number, optionType: "call" | "put", price: number) => void;
}

export default function OptionChainBrowser({ currentTicker, onSelectOption }: OptionChainBrowserProps) {
  const [ticker, setTicker] = useState<string>(currentTicker || "AAPL");
  const [expirationSec, setExpirationSec] = useState<number | "">("");
  const [data, setData] = useState<OptionChainResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [sideTab, setSideTab] = useState<"both" | "calls" | "puts">("both");
  const [selectedContractKey, setSelectedContractKey] = useState<string | null>(null);

  // Auto-sync ticker when parent state updates
  useEffect(() => {
    if (currentTicker && currentTicker !== ticker) {
      setTicker(currentTicker);
      fetchOptionChain(currentTicker, "");
    }
  }, [currentTicker]);

  const fetchOptionChain = async (symbol: string, expiry: number | "") => {
    if (!symbol.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const cleanSymbol = symbol.trim().toUpperCase();
      let url = `/api/options-chain?ticker=${encodeURIComponent(cleanSymbol)}`;
      if (expiry !== "") {
        url += `&expiration=${expiry}`;
      }
      
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Failed to load option chain (${res.status})`);
      }
      const jsonData: OptionChainResponse = await res.json();
      setData(jsonData);
      setExpirationSec(jsonData.selectedExpiration);
    } catch (err: any) {
      console.error(err);
      setError(err.message || "An unexpected error occurred while fetching option chains.");
    } finally {
      setLoading(false);
    }
  };

  // Initial fetch
  useEffect(() => {
    fetchOptionChain(ticker, "");
  }, []);

  const handleTickerSubmit = (e: FormEvent) => {
    e.preventDefault();
    fetchOptionChain(ticker, "");
  };

  const handleExpirationChange = (val: string) => {
    const num = parseInt(val, 10);
    if (!isNaN(num)) {
      setExpirationSec(num);
      fetchOptionChain(ticker, num);
    }
  };

  const formatDate = (sec: number) => {
    try {
      return new Date(sec * 1000).toLocaleDateString("en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
    } catch {
      return `Exp: ${sec}`;
    }
  };

  // Compute days to maturity
  const daysToMaturity = useMemo(() => {
    if (!expirationSec) return 0;
    const nowSec = Math.floor(Date.now() / 1000);
    const diff = expirationSec - nowSec;
    return Math.max(1, Math.round(diff / 86400));
  }, [expirationSec]);

  // Click handler to populate calculator
  const handleContractClick = (strike: number, type: "call" | "put", contract: OptionContract) => {
    if (!data) return;
    
    const key = `${strike}-${type}`;
    setSelectedContractKey(key);
    
    // BSM uses decimal volatility
    const bsmVol = contract.impliedVolatility;
    // Midpoint price or fallback to lastPrice
    const midpoint = contract.bid > 0 && contract.ask > 0 ? (contract.bid + contract.ask) / 2 : contract.lastPrice;

    onSelectOption(
      strike,
      expirationSec as number,
      bsmVol,
      data.underlyingPrice,
      type,
      midpoint
    );
  };

  // Group options by Strike for side-by-side rendering
  const strikeMap = useMemo(() => {
    if (!data) return [];
    const strikesSet = new Set<number>();
    data.calls.forEach(c => strikesSet.add(c.strike));
    data.puts.forEach(p => strikesSet.add(p.strike));
    const sortedStrikes = Array.from(strikesSet).sort((a, b) => a - b);

    return sortedStrikes.map(strike => {
      const call = data.calls.find(c => c.strike === strike);
      const put = data.puts.find(p => p.strike === strike);
      
      const isCallITM = data.underlyingPrice > strike;
      const isPutITM = data.underlyingPrice < strike;

      return {
        strike,
        call,
        put,
        isCallITM,
        isPutITM
      };
    });
  }, [data]);

  return (
    <div className="bg-[#0f0f11] border border-white/10 rounded-xl p-5 space-y-4" id="option-chain-browser-root">
      {/* Header Block */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h4 className="text-xs font-bold text-yellow-500 uppercase tracking-widest font-mono flex items-center gap-2">
            <Zap className="w-4 h-4 text-yellow-500 animate-pulse shrink-0" />
            Live Option Chain Browser
          </h4>
          <p className="text-[10px] text-white/45">
            Retrieve public option chain parameters. Highlight and click any contract row to instantly populate strike, volatility, spot, and maturity.
          </p>
        </div>

        {/* Ticker Search & Expiration selector */}
        <form onSubmit={handleTickerSubmit} className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          <div className="flex gap-1 bg-black border border-white/10 p-1 rounded-lg">
            <input
              type="text"
              maxLength={10}
              value={ticker}
              onChange={(e) => setTicker(e.target.value.toUpperCase())}
              className="w-20 bg-transparent outline-none text-xs text-white px-2 py-1 font-mono uppercase text-center placeholder-white/20"
              placeholder="AAPL"
            />
            <button
              type="submit"
              disabled={loading}
              className="px-2.5 py-1 bg-yellow-500 hover:bg-yellow-450 text-black font-extrabold text-[10px] uppercase font-mono rounded transition active:scale-95 disabled:opacity-40"
            >
              {loading ? <RefreshCw className="w-3 h-3 animate-spin" /> : "Fetch"}
            </button>
          </div>

          {data && data.expirationDates.length > 0 && (
            <div className="flex flex-col space-y-1">
              <select
                value={expirationSec}
                onChange={(e) => handleExpirationChange(e.target.value)}
                className="bg-black border border-white/10 text-xs text-white max-w-[170px] min-w-[130px] px-2 py-1.5 rounded-lg font-mono outline-none focus:border-yellow-505"
              >
                {data.expirationDates.map((exp) => (
                  <option key={exp} value={exp}>
                    {formatDate(exp)}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Side Tabs for mobile & small screens */}
          <div className="flex bg-black border border-white/10 p-1 rounded-lg">
            {(["both", "calls", "puts"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setSideTab(tab)}
                className={`px-3 py-1 text-[9px] uppercase font-mono font-bold rounded transition cursor-pointer ${
                  sideTab === tab 
                    ? "bg-yellow-500 text-black font-extrabold" 
                    : "text-white/60 hover:text-white"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </form>
      </div>

      {/* Underlying asset info mini banner */}
      {data && (
        <div className="flex flex-wrap lg:flex-nowrap justify-between items-center bg-black/40 p-3 rounded-xl border border-white/5 font-mono text-[10px] gap-4">
          <div className="flex items-center gap-3">
            <div>
              <span className="text-white/30 text-[8.5px] block uppercase font-bold">Ticker</span>
              <span className="text-yellow-400 font-extrabold text-sm">{data.ticker}</span>
            </div>
            <div className="border-l border-white/10 pl-3">
              <span className="text-white/30 text-[8.5px] block uppercase font-bold">Underlying Price</span>
              <span className="text-white font-extrabold text-sm">${data.underlyingPrice.toFixed(2)}</span>
            </div>
            <div className="border-l border-white/10 pl-3">
              <span className="text-white/30 text-[8.5px] block uppercase font-bold">Maturity (T)</span>
              <span className="text-emerald-400 font-bold">
                {(daysToMaturity / 365).toFixed(3)}y <span className="text-white/50 text-[9px]">({daysToMaturity}d)</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {data.isFallback ? (
              <span className="text-[8.5px] bg-amber-500/10 text-amber-400 font-bold px-2 py-0.5 rounded border border-amber-500/10 flex items-center gap-1 uppercase tracking-wider">
                Realistic Simulated Chain
              </span>
            ) : (
              <span className="text-[8.5px] bg-cyan-500/10 text-cyan-400 font-bold px-2 py-0.5 rounded border border-cyan-500/10 flex items-center gap-1 uppercase tracking-wider animate-pulse">
                Live Option Rates
              </span>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 bg-rose-500/5 rounded-xl border border-rose-500/15 text-xs text-rose-450 leading-relaxed font-mono">
          <strong>Fetch Error:</strong> {error}
        </div>
      )}

      {/* Grid Table Workspace */}
      <div className="relative border border-white/10 rounded-xl overflow-hidden bg-black/30">
        {loading ? (
          <div className="h-[250px] flex flex-col gap-2 items-center justify-center font-mono text-xs text-white/50 bg-black/45">
            <RefreshCw className="w-7 h-7 text-yellow-500 animate-spin" />
            <span>Loading Live Option Chain...</span>
          </div>
        ) : strikeMap.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-[10px] border-collapse min-w-[700px]">
              <thead className="bg-[#141416] border-b border-white/10 text-white/45 sticky top-0 uppercase tracking-widest text-[8.5px]">
                <tr>
                  {/* Calls Left Headers */}
                  {(sideTab === "both" || sideTab === "calls") && (
                    <>
                      <th className="px-3 py-2 text-center text-emerald-400 w-[70px]">CALL IV</th>
                      <th className="px-3 py-2 text-right">VOL</th>
                      <th className="px-3 py-2 text-right">BID</th>
                      <th className="px-3 py-2 text-right">ASK</th>
                      <th className="px-3 py-2 text-right text-emerald-400 pr-5">LAST</th>
                    </>
                  )}
                  
                  {/* Center Strike Header */}
                  <th className="px-4 py-2 text-center bg-black/70 border-x border-white/5 text-yellow-400 font-extrabold w-[100px]">STRIKE</th>
                  
                  {/* Puts Right Headers */}
                  {(sideTab === "both" || sideTab === "puts") && (
                    <>
                      <th className="px-3 py-2 pl-5 text-rose-400">LAST</th>
                      <th className="px-3 py-2 text-right">BID</th>
                      <th className="px-3 py-2 text-right">ASK</th>
                      <th className="px-3 py-2 text-right font-mono">VOL</th>
                      <th className="px-3 py-2 text-center text-rose-400 w-[70px]">PUT IV</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04] bg-[#09090b]">
                {strikeMap.map(({ strike, call, put, isCallITM, isPutITM }) => {
                  const callKey = `${strike}-call`;
                  const putKey = `${strike}-put`;
                  
                  const isCallSelected = selectedContractKey === callKey;
                  const isPutSelected = selectedContractKey === putKey;

                  return (
                    <tr key={strike} className="hover:bg-white/[0.02] transition">
                      {/* CALL INFO */}
                      {(sideTab === "both" || sideTab === "calls") && (
                        <>
                          {call ? (
                            <td 
                              onClick={() => handleContractClick(strike, "call", call)}
                              className={`px-3 py-2.5 text-center cursor-pointer transition ${
                                isCallSelected 
                                  ? "bg-emerald-500/10 text-emerald-300 font-semibold border-l-2 border-emerald-500" 
                                  : isCallITM 
                                    ? "bg-emerald-500/[0.02] text-white/80" 
                                    : "text-white/50"
                              }`}
                            >
                              {(call.impliedVolatility * 100).toFixed(1)}%
                            </td>
                          ) : <td className="px-3 py-2.5 text-center text-white/10">-</td>}

                          {call ? (
                            <td 
                              onClick={() => handleContractClick(strike, "call", call)}
                              className={`px-3 py-2.5 text-right cursor-pointer text-white/40 ${isCallSelected ? "bg-emerald-500/10 text-white/90" : ""}`}
                            >
                              {call.volume || 0}
                            </td>
                          ) : <td className="px-3 py-2.5 text-right text-white/10">-</td>}

                          {call ? (
                            <td 
                              onClick={() => handleContractClick(strike, "call", call)}
                              className={`px-3 py-2.5 text-right cursor-pointer text-emerald-450 ${isCallSelected ? "bg-emerald-500/10" : ""}`}
                            >
                              ${call.bid.toFixed(2)}
                            </td>
                          ) : <td className="px-3 py-2.5 text-right text-white/10">-</td>}

                          {call ? (
                            <td 
                              onClick={() => handleContractClick(strike, "call", call)}
                              className={`px-3 py-2.5 text-right cursor-pointer text-emerald-450 ${isCallSelected ? "bg-emerald-500/10" : ""}`}
                            >
                              ${call.ask.toFixed(2)}
                            </td>
                          ) : <td className="px-3 py-2.5 text-right text-white/10">-</td>}

                          {call ? (
                            <td 
                              onClick={() => handleContractClick(strike, "call", call)}
                              className={`px-3 py-2.5 text-right cursor-pointer pr-5 font-bold ${
                                isCallSelected 
                                  ? "bg-emerald-500/10 text-emerald-400" 
                                  : "text-white"
                              }`}
                            >
                              ${call.lastPrice.toFixed(2)}
                            </td>
                          ) : <td className="px-3 py-2.5 text-right text-white/10 pr-5">-</td>}
                        </>
                      )}

                      {/* STRIKE PRICE */}
                      <td className="px-4 py-2.5 text-center bg-black/50 border-x border-white/5 text-xs text-yellow-500 font-extrabold">
                        ${strike.toFixed(1)}
                      </td>

                      {/* PUT INFO */}
                      {(sideTab === "both" || sideTab === "puts") && (
                        <>
                          {put ? (
                            <td 
                              onClick={() => handleContractClick(strike, "put", put)}
                              className={`px-3 py-2.5 cursor-pointer pl-5 font-bold ${
                                isPutSelected 
                                  ? "bg-rose-500/10 text-rose-400" 
                                  : "text-white"
                              }`}
                            >
                              ${put.lastPrice.toFixed(2)}
                            </td>
                          ) : <td className="px-3 py-2.5 cursor-pointer pl-5 text-white/10">-</td>}

                          {put ? (
                            <td 
                              onClick={() => handleContractClick(strike, "put", put)}
                              className={`px-3 py-2.5 text-right cursor-pointer text-rose-400 ${isPutSelected ? "bg-rose-500/10" : ""}`}
                            >
                              ${put.bid.toFixed(2)}
                            </td>
                          ) : <td className="px-3 py-2.5 text-right text-white/10">-</td>}

                          {put ? (
                            <td 
                              onClick={() => handleContractClick(strike, "put", put)}
                              className={`px-3 py-2.5 text-right cursor-pointer text-rose-400 ${isPutSelected ? "bg-rose-500/10" : ""}`}
                            >
                              ${put.ask.toFixed(2)}
                            </td>
                          ) : <td className="px-3 py-2.5 text-right text-white/10">-</td>}

                          {put ? (
                            <td 
                              onClick={() => handleContractClick(strike, "put", put)}
                              className={`px-3 py-2.5 text-right cursor-pointer text-white/40 ${isPutSelected ? "bg-rose-500/10 text-white/90" : ""}`}
                            >
                              {put.volume || 0}
                            </td>
                          ) : <td className="px-3 py-2.5 text-right text-white/10">-</td>}

                          {put ? (
                            <td 
                              onClick={() => handleContractClick(strike, "put", put)}
                              className={`px-3 py-2.5 text-center cursor-pointer transition ${
                                isPutSelected 
                                  ? "bg-rose-500/10 text-rose-300 font-semibold border-r-2 border-rose-500" 
                                  : isPutITM 
                                    ? "bg-rose-500/[0.02] text-white/80" 
                                    : "text-white/50"
                              }`}
                            >
                              {(put.impliedVolatility * 100).toFixed(1)}%
                            </td>
                          ) : <td className="px-3 py-2.5 text-center text-white/10">-</td>}
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="h-[200px] flex items-center justify-center text-xs text-white/30 italic">
            No options strikes returned. Pick a different ticker symbol or check connection.
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 p-3 bg-yellow-500/5 rounded-lg border border-yellow-500/10 font-sans text-[10px] text-white/40">
        <ArrowUpRight className="w-3.5 h-3.5 text-yellow-500 shrink-0" />
        <span>
          <strong>Pro-Tip:</strong> Highlighting and choosing rows above automatically adjusts the calculator parameter fields. Call highlights are styled in <span className="text-emerald-400 font-bold">Green</span>, while Put highlights are in <span className="text-rose-400 font-bold">Rose</span>.
        </span>
      </div>
    </div>
  );
}
