import { useEffect, useMemo, useRef } from "react";
import type { Diagnostic } from "@/lib/turtle-lang";

interface CodeEditorProps {
  value: string;
  onChange: (v: string) => void;
  diagnostics: Diagnostic[];
  /** Position vers laquelle déplacer le caret (line/col 1-based). */
  jumpTo?: { line: number; col: number; length?: number; nonce: number } | null;
}

/**
 * Éditeur léger : <textarea> superposé à un calque de surlignage
 * qui souligne précisément la portion fautive (token) en rouge.
 */
const CodeEditor = ({ value, onChange, diagnostics, jumpTo }: CodeEditorProps) => {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const overlayRef = useRef<HTMLPreElement>(null);

  const highlighted = useMemo(() => {
    const lines = value.split("\n");
    const byLine = new Map<number, Diagnostic[]>();
    for (const d of diagnostics) {
      const arr = byLine.get(d.line) ?? [];
      arr.push(d);
      byLine.set(d.line, arr);
    }
    return lines
      .map((line, idx) => {
        const ln = idx + 1;
        const ds = byLine.get(ln);
        if (!ds || !ds.length) return escapeHtml(line) + "\n";
        const marks: Array<[number, number]> = ds.map((d) => [
          Math.max(1, d.col) - 1,
          Math.max(1, d.col) - 1 + Math.max(1, d.length ?? 1),
        ]);
        marks.sort((a, b) => a[0] - b[0]);

        let out = "";
        let cursor = 0;
        for (const [s, e] of marks) {
          if (s > cursor) out += escapeHtml(line.slice(cursor, s));
          const seg = line.slice(s, Math.min(e, line.length || s + 1));
          out += `<span class="err-underline">${escapeHtml(seg) || "&nbsp;"}</span>`;
          cursor = Math.max(cursor, e);
        }
        if (cursor < line.length) out += escapeHtml(line.slice(cursor));
        return out + "\n";
      })
      .join("");
  }, [value, diagnostics]);

  const syncScroll = () => {
    if (taRef.current && overlayRef.current) {
      overlayRef.current.scrollTop = taRef.current.scrollTop;
      overlayRef.current.scrollLeft = taRef.current.scrollLeft;
    }
  };

  // Saute à une position quand jumpTo change.
  useEffect(() => {
    if (!jumpTo || !taRef.current) return;
    const ta = taRef.current;
    const lines = value.split("\n");
    let offset = 0;
    for (let i = 0; i < jumpTo.line - 1 && i < lines.length; i++) {
      offset += lines[i].length + 1;
    }
    const start = offset + Math.max(0, jumpTo.col - 1);
    const end = start + Math.max(1, jumpTo.length ?? 1);
    ta.focus();
    ta.setSelectionRange(start, end);
    // Scroll approximatif : place la ligne ciblée vers le haut.
    const lineHeight = parseFloat(getComputedStyle(ta).lineHeight || "20");
    ta.scrollTop = Math.max(0, (jumpTo.line - 2) * lineHeight);
    syncScroll();
  }, [jumpTo, value]);

  return (
    <div className="relative w-full h-64 rounded-lg border border-border bg-card font-mono text-sm overflow-hidden">
      <pre
        ref={overlayRef}
        aria-hidden
        className="absolute inset-0 m-0 px-3 py-2 whitespace-pre overflow-auto pointer-events-none text-foreground"
        style={{ tabSize: 2 }}
        // eslint-disable-next-line react/no-danger
        dangerouslySetInnerHTML={{ __html: highlighted + " " }}
      />
      <textarea
        ref={taRef}
        value={value}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        onScroll={syncScroll}
        className="absolute inset-0 w-full h-full px-3 py-2 bg-transparent text-transparent caret-foreground resize-none outline-none whitespace-pre overflow-auto"
        style={{ tabSize: 2 }}
      />
    </div>
  );
};

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export default CodeEditor;
