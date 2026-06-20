/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect } from "react";
import { Newspaper, RefreshCw, ExternalLink, CheckCircle, Search, HelpCircle, AlertCircle } from "lucide-react";

interface NewsItem {
  title: string;
  source: string;
  summary: string;
  url: string;
  date: string;
}

interface ReferenceLink {
  title: string;
  uri: string;
}

export default function QuantDigest() {
  const [news, setNews] = useState<NewsItem[]>([]);
  const [references, setReferences] = useState<ReferenceLink[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isFallback, setIsFallback] = useState<boolean>(false);
  const [refreshCount, setRefreshCount] = useState<number>(0);

  useEffect(() => {
    let active = true;
    async function fetchDigest() {
      setLoading(true);
      setError(null);
      try {
        const url = refreshCount > 0 ? "/api/quant-digest?force=true" : "/api/quant-digest";
        const res = await fetch(url);
        if (!res.ok) {
          throw new Error("Server responded with error code");
        }
        const data = await res.json();
        if (active) {
          setNews(data.news || []);
          setReferences(data.references || []);
          setIsFallback(!!data.isFallback);
        }
      } catch (err: any) {
        if (active) {
          setError(err.message || "Failed to load feed");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    fetchDigest();
    return () => {
      active = false;
    };
  }, [refreshCount]);

  const triggerRefresh = () => {
    setRefreshCount(prev => prev + 1);
  };

  return (
    <div className="bg-[#0f0f0f] border border-white/10 rounded-xl p-5 space-y-4 shadow-lg text-sans" id="quant-digest-sidebar">
      {/* Header section */}
      <div className="flex items-center justify-between border-b border-white/5 pb-2.5">
        <div className="flex items-center gap-2">
          <Newspaper className="w-4 h-4 text-cyan-400" />
          <h4 className="text-xs font-semibold text-white uppercase tracking-widest leading-none">
            Quantitative Digest
          </h4>
        </div>
        <button
          onClick={triggerRefresh}
          disabled={loading}
          type="button"
          className="p-1 cursor-pointer rounded hover:bg-white/5 text-white/40 hover:text-white transition disabled:opacity-30"
          title="Refresh grounding headlines"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-cyan-400" : ""}`} />
        </button>
      </div>

      {/* Loading Skeletons */}
      {loading ? (
        <div className="space-y-3 pt-1">
          {[1, 2, 3].map((n) => (
            <div key={n} className="space-y-2 animate-pulse">
              <div className="flex justify-between items-center">
                <div className="h-3 w-3/4 bg-white/10 rounded" />
                <div className="h-2.5 w-1/6 bg-white/5 rounded" />
              </div>
              <div className="h-2 w-full bg-white/5 rounded" />
              <div className="h-2 w-5/6 bg-white/5 rounded" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="p-3 border border-rose-500/25 bg-rose-500/5 rounded-lg text-xs text-rose-300 space-y-2 flex flex-col items-center text-center">
          <AlertCircle className="w-5 h-5 text-rose-400" />
          <p className="leading-relaxed">Could not establish ground connection to real-time search feed.</p>
          <button
            onClick={triggerRefresh}
            className="px-2.5 py-1 text-[10px] font-mono font-bold bg-rose-500/10 hover:bg-rose-500/20 text-rose-200 border border-rose-500/30 rounded cursor-pointer transition"
          >
            RECONNECT
          </button>
        </div>
      ) : (
        <>
          {/* Headlines feed */}
          <div className="space-y-3.5" id="news-stories-nodes">
            {news.map((item, idx) => (
              <div key={idx} className="group border-b border-white/[0.03] last:border-b-0 pb-3 last:pb-0 font-sans space-y-1.5">
                <div className="flex justify-between items-start gap-2.5">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer referrer"
                    className="text-xs font-semibold text-white/90 hover:text-cyan-400 leading-snug tracking-tight hover:underline cursor-pointer transition block"
                  >
                    {item.title}
                  </a>
                  <span className="text-[9px] shrink-0 font-mono font-bold text-white/20 uppercase tracking-wider bg-white/5 px-1 py-0.5 rounded">
                    {item.date}
                  </span>
                </div>
                
                <p className="text-[10px] text-white/50 leading-relaxed font-sans">
                  {item.summary}
                </p>

                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-mono font-bold text-cyan-450 uppercase tracking-widest">
                    Source: {item.source}
                  </span>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer referrer"
                    className="text-[9px] font-mono font-bold text-white/30 hover:text-white flex items-center gap-1 hover:underline cursor-pointer"
                  >
                    READ ARTICLE <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
              </div>
            ))}
          </div>

          {/* Grounding Citations Panel */}
          {references.length > 0 && (
            <div className="pt-2 border-t border-white/5 space-y-2 font-mono">
              <div className="flex items-center gap-1 text-[9px] uppercase font-bold text-white/30">
                <Search className="w-3 h-3 text-emerald-400" />
                <span>Search references & Grounding cite</span>
              </div>
              <div className="grid grid-cols-1 gap-1">
                {references.map((ref, idx) => (
                  <a
                    key={idx}
                    href={ref.uri}
                    target="_blank"
                    rel="noreferrer referrer"
                    className="text-[9px] text-white/40 hover:text-emerald-400 truncate flex items-center gap-1 hover:underline cursor-pointer transition"
                    title={ref.title}
                  >
                    <span className="text-emerald-400/50">[{idx + 1}]</span>
                    <span className="truncate">{ref.title || ref.uri}</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* System Grounding Status */}
          <div className="bg-[#050505] p-2.5 border border-white/5 rounded-lg flex items-center justify-between text-[8.5px] font-mono tracking-wider uppercase font-bold text-white/35">
            <span className="flex items-center gap-1 text-emerald-400">
              <CheckCircle className="w-3 h-3 text-emerald-400 animate-pulse" />
              {isFallback ? "PROXIED (FALLBACK)" : "COGNITIVE SEARCH LIVE"}
            </span>
            <span>ENGINE: ODINVEST CORE</span>
          </div>
        </>
      )}
    </div>
  );
}
