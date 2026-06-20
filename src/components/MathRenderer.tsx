/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from "react";
import katex from "katex";
import { Terminal, Copy, Check } from "lucide-react";

interface MathFormulaProps {
  math: string;
  block?: boolean;
  className?: string;
  key?: React.Key;
}

export function MathFormula({ math, block = false, className = "" }: MathFormulaProps) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(math, {
        displayMode: block,
        throwOnError: false,
      });
    } catch (e) {
      console.error("KaTeX error compiling: ", math, e);
      return math;
    }
  }, [math, block]);

  return (
    <span
      className={`inline-block max-w-full overflow-x-auto overflow-y-hidden vertical-align-middle ${className} ${
        block ? "w-full py-2 my-1 text-center" : "px-0.5"
      }`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

interface TextChunk {
  type: "text" | "math" | "code";
  content: string;
  isBlock?: boolean;
  language?: string;
}

export function parseText(text: string): TextChunk[] {
  if (!text) return [];

  const chunks: TextChunk[] = [];
  
  // Step 1: Split by markdown code blocks
  const codeBlockRegex = /```(\w*)\n([\s\S]+?)```/g;
  let lastIndex = 0;
  let match;

  while ((match = codeBlockRegex.exec(text)) !== null) {
    const textBefore = text.substring(lastIndex, match.index);
    if (textBefore) {
      chunks.push({ type: "text", content: textBefore });
    }
    
    chunks.push({
      type: "code",
      content: match[2],
      language: match[1] || "python"
    });
    
    lastIndex = codeBlockRegex.lastIndex;
  }
  
  const remainingText = text.substring(lastIndex);
  if (remainingText) {
    chunks.push({ type: "text", content: remainingText });
  }

  // Step 2: For each text chunk, split by math blocks
  const finalChunks: TextChunk[] = [];
  
  for (const chunk of chunks) {
    if (chunk.type !== "text") {
      finalChunks.push(chunk);
      continue;
    }

    // Match double dollar [$$...$$], bracket display [\[...\]], parenthesis inline [\(...\)], or single dollar inline [$...$]
    const mathRegex = /\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^\$\s](?:[^\$]*?[^\$\s])?)\$/g;
    let mathLastIndex = 0;
    let mathMatch;
    const chunkText = chunk.content;

    while ((mathMatch = mathRegex.exec(chunkText)) !== null) {
      const textBeforeMath = chunkText.substring(mathLastIndex, mathMatch.index);
      if (textBeforeMath) {
        finalChunks.push({ type: "text", content: textBeforeMath });
      }

      const blockMath1 = mathMatch[1]; // $$ ... $$
      const blockMath2 = mathMatch[2]; // \[ ... \]
      const inlineMath1 = mathMatch[3]; // \( ... \)
      const inlineMath2 = mathMatch[4]; // $ ... $

      const isBlock = !!(blockMath1 || blockMath2);
      const mathContent = blockMath1 || blockMath2 || inlineMath1 || inlineMath2;

      finalChunks.push({
        type: "math",
        content: mathContent.trim(),
        isBlock
      });

      mathLastIndex = mathRegex.lastIndex;
    }

    const remainingTextAfterMath = chunkText.substring(mathLastIndex);
    if (remainingTextAfterMath) {
      finalChunks.push({ type: "text", content: remainingTextAfterMath });
    }
  }

  return finalChunks;
}

export function CodeBlock({ code, language }: { code: string; language?: string; key?: React.Key }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="border border-white/5 rounded-xl overflow-hidden bg-black/60 my-4 text-xs">
      <div className="bg-[#0c0c0c] px-4 py-2 flex justify-between items-center border-b border-white/5 select-none text-[10px]">
        <div className="flex items-center gap-1.5">
          <Terminal className="w-3.5 h-3.5 text-white/35" />
          <span className="font-semibold text-white/45 font-mono uppercase tracking-wider">{language || "Code"}</span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="font-mono text-white/45 hover:text-white flex items-center gap-1 bg-black/40 p-1 px-2.5 rounded transition active:scale-95 cursor-pointer border border-white/5 hover:border-white/10"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? "COPIED" : "COPY"}</span>
        </button>
      </div>
      <pre className="p-4 overflow-x-auto text-[10.5px] font-mono text-emerald-300 leading-relaxed bg-black/40 whitespace-pre">
        {code}
      </pre>
    </div>
  );
}

function parseInlineStyles(text: string) {
  if (!text) return "";
  
  // Parse inline backticks, then parse markdown bold formatting safely
  const parts = text.split("`");
  return parts.flatMap((part, index) => {
    if (index % 2 === 1) {
      return [
        <code 
          key={`code-${index}`} 
          className="bg-black/80 font-mono text-[10px] text-emerald-300 px-1 py-0.5 rounded border border-white/5 mx-0.5 font-semibold"
        >
          {part}
        </code>
      ];
    }
    
    const boldParts = part.split("**");
    return boldParts.map((boldPart, boldIndex) => {
      if (boldIndex % 2 === 1) {
        return (
          <strong key={`bold-${index}-${boldIndex}`} className="font-bold text-white tracking-wide">
            {boldPart}
          </strong>
        );
      }
      return boldPart;
    });
  });
}

function renderTextParagraph(text: string) {
  const lines = text.split("\n");
  const parsedElements: React.JSX.Element[] = [];
  let inList = false;
  let listItems: React.JSX.Element[] = [];

  const flushList = (key: number) => {
    if (listItems.length > 0) {
      parsedElements.push(
        <ul key={`list-${key}`} className="space-y-1.5 my-3 pl-1 font-sans">
          {listItems}
        </ul>
      );
      listItems = [];
      inList = false;
    }
  };

  lines.forEach((line, lineIdx) => {
    const trimmed = line.trim();
    
    // Check headings
    if (trimmed.startsWith("#### ")) {
      flushList(lineIdx);
      parsedElements.push(
        <h5 key={lineIdx} className="text-xs font-bold text-white/90 mt-4 mb-2 first:mt-1 uppercase tracking-wider font-sans border-l-2 border-emerald-500/30 pl-2">
          {parseInlineStyles(trimmed.substring(5))}
        </h5>
      );
    } else if (trimmed.startsWith("### ")) {
      flushList(lineIdx);
      parsedElements.push(
        <h4 key={lineIdx} className="text-xs font-bold text-emerald-400 mt-5 mb-2 first:mt-1 uppercase tracking-widest font-mono flex items-center gap-1.5 border-b border-white/5 pb-1">
          <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full"></span>
          {parseInlineStyles(trimmed.substring(4))}
        </h4>
      );
    } else if (trimmed.startsWith("## ")) {
      flushList(lineIdx);
      parsedElements.push(
        <h3 key={lineIdx} className="text-sm font-bold text-white mt-6 mb-2.5 first:mt-1 font-sans">
          {parseInlineStyles(trimmed.substring(3))}
        </h3>
      );
    } else if (trimmed.startsWith("# ")) {
      flushList(lineIdx);
      parsedElements.push(
        <h2 key={lineIdx} className="text-base font-bold text-white mt-7 mb-3 first:mt-1 font-sans border-b-2 border-emerald-500/10 pb-1.5">
          {parseInlineStyles(trimmed.substring(2))}
        </h2>
      );
    } else if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      inList = true;
      listItems.push(
        <li key={`li-${lineIdx}`} className="ml-4 list-disc text-white/70 pl-0.5 text-xs font-sans leading-relaxed">
          {parseInlineStyles(trimmed.substring(2))}
        </li>
      );
    } else if (trimmed) {
      flushList(lineIdx);
      parsedElements.push(
        <p key={lineIdx} className="text-xs text-white/75 font-sans leading-relaxed my-2">
          {parseInlineStyles(line)}
        </p>
      );
    } else {
      // Empty line, flush active list
      flushList(lineIdx);
    }
  });

  // Final list flush
  if (inList) {
    flushList(lines.length);
  }

  return <div className="space-y-0.5">{parsedElements}</div>;
}

export function MathTextRenderer({ text }: { text: string }) {
  const chunks = useMemo(() => parseText(text), [text]);

  return (
    <div className="space-y-2 max-w-full text-xs leading-relaxed text-white/85">
      {chunks.map((chunk, idx) => {
        if (chunk.type === "code") {
          return <CodeBlock key={idx} code={chunk.content} language={chunk.language} />;
        }
        if (chunk.type === "math") {
          return (
            <MathFormula
              key={idx}
              math={chunk.content}
              block={chunk.isBlock}
              className={chunk.isBlock ? "text-emerald-400 font-medium py-1.5" : "text-emerald-300 font-semibold"}
            />
          );
        }
        return <div key={idx} className="block-text-segment">{renderTextParagraph(chunk.content)}</div>;
      })}
    </div>
  );
}
