import { useMemo, useRef } from "react";
import type { Diagnostic } from "@/lib/turtle-lang";

interface CodeEditorProps {
  value: string;
  onChange: (v: string) => void;
  diagnostics: Diagnostic[];
}

/**
 * Éditeur léger : un <textarea> superposé à un calque de surlignage
 * qui colore en rouge les portions d'erreur (lexicale/syntaxique/sémantique).
 */
const CodeEditor = ({ value, onChange, diagnostics }: CodeEditorProps) => {
  const taRef = useRef<HTMLTextAreaElement>(null);
  const overlayRef = useRef<HTMLPreElement>(null);

  const highlighted = useMemo(() => {
    const lines = value.split("\n");
    // Pour chaque ligne, on récupère les diagnostics qui y pointent.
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
        // Marque chaque tranche [col, col+length).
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
          out += `<span class="err-underline">${
            escapeHtml(seg) || "&nbsp;"
          }</span>`;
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
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export default CodeEditor;
