import { memo, useEffect, useMemo, useState, type ReactNode } from "react";
import { Badge } from "./components/ui/badge";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "./components/ui/code-block";
import { CodeXmlIcon } from "lucide-react";
import { loadHighlighter } from "./lib/highlighter";

export type CodeDiffFile = {
  path: string;
  status: "added" | "modified" | "deleted" | "renamed";
  additions: number;
  deletions: number;
  patch: string;
  binary?: boolean;
};

type DiffRow = {
  kind: "add" | "delete" | "context" | "hunk";
  oldNumber: string;
  newNumber: string;
  content: string;
};

function diffRows(patch: string): DiffRow[] {
  let oldNumber = 0;
  let newNumber = 0;
  const rows: DiffRow[] = [];
  for (const line of patch.split("\n")) {
    if (!line || line.startsWith("\\ No newline at end of file") || line.startsWith("diff --git") ||
      line.startsWith("index ") || line.startsWith("--- ") || line.startsWith("+++ ")) continue;
    if (line.startsWith("@@")) {
      const match = line.match(/@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (match) { oldNumber = Number(match[1]); newNumber = Number(match[2]); }
      rows.push({ kind: "hunk", oldNumber: "", newNumber: "", content: line });
    } else if (line.startsWith("+") && !line.startsWith("+++")) {
      rows.push({ kind: "add", oldNumber: "", newNumber: String(newNumber++), content: line.slice(1) });
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      rows.push({ kind: "delete", oldNumber: String(oldNumber++), newNumber: "", content: line.slice(1) });
    } else {
      rows.push({ kind: "context", oldNumber: String(oldNumber++), newNumber: String(newNumber++), content: line.startsWith(" ") ? line.slice(1) : line });
    }
  }
  return rows;
}

function languageForPath(path: string): string | null {
  const extension = path.split(".").at(-1)?.toLowerCase();
  const languages: Record<string, string> = {
    astro: "astro", c: "c", cc: "cpp", cjs: "javascript", cpp: "cpp", cs: "csharp", cxx: "cpp",
    css: "css", dockerfile: "docker", go: "go", h: "c", hh: "cpp", hpp: "cpp",
    htm: "html", html: "html", hxx: "cpp", java: "java", js: "javascript", jsx: "jsx", kt: "kotlin",
    json: "json", md: "markdown", mjs: "javascript", mts: "typescript", php: "php",
    py: "python", rb: "ruby", rs: "rust", sh: "bash", sql: "sql", svelte: "svelte",
    toml: "toml", ts: "typescript", tsx: "tsx", vue: "vue", xml: "xml", yaml: "yaml", yml: "yaml",
  };
  return extension ? languages[extension] ?? null : null;
}

export const CodeDiffWorkspace = memo(function CodeDiffWorkspace({
  files,
  activeFile,
  onSelectFile,
}: {
  files: readonly CodeDiffFile[];
  activeFile: CodeDiffFile;
  onSelectFile: (path: string) => void;
}) {
  const rows = useMemo(() => diffRows(activeFile.patch), [activeFile.patch]);
  const language = languageForPath(activeFile.path);
  const [highlighted, setHighlighted] = useState<{ key: string; rows: Map<number, ReactNode[]> }>({ key: "", rows: new Map() });
  const highlightKey = `${activeFile.path}\u0000${activeFile.patch}\u0000${language ?? ""}`;

  useEffect(() => {
    if (!language || rows.length > 2400) {
      setHighlighted({ key: highlightKey, rows: new Map() });
      return;
    }
    let cancelled = false;
    let timer = 0;
    const highlightedRows = new Map<number, ReactNode[]>();
    void loadHighlighter(language).then(highlighter => {
      if (!highlighter || cancelled) return;
      let index = 0;
      type GrammarState = ReturnType<typeof highlighter.highlight>["state"];
      // A unified diff contains two overlapping file histories. Keep a lexer
      // state for each one so multiline strings, comments, and templates stay
      // highlighted correctly across unchanged lines and edits.
      let oldState: GrammarState | undefined;
      let newState: GrammarState | undefined;
      const chunk = () => {
        if (cancelled) return;
        const end = Math.min(rows.length, index + 72);
        for (; index < end; index++) {
          const row = rows[index]!;
          if (row.kind === "hunk") {
            // Hunk headers omit the intervening source, so carrying lexical
            // state across the gap would be misleading.
            oldState = undefined;
            newState = undefined;
            continue;
          }

          if (row.kind === "delete") {
            const result = highlighter.highlight(row.content, oldState);
            oldState = result.state;
            highlightedRows.set(index, result.lines[0] ?? [row.content || " "]);
          } else if (row.kind === "add") {
            const result = highlighter.highlight(row.content, newState);
            newState = result.state;
            highlightedRows.set(index, result.lines[0] ?? [row.content || " "]);
          } else {
            const oldResult = highlighter.highlight(row.content, oldState);
            const newResult = highlighter.highlight(row.content, newState);
            oldState = oldResult.state;
            newState = newResult.state;
            highlightedRows.set(index, newResult.lines[0] ?? [row.content || " "]);
          }
        }
        setHighlighted({ key: highlightKey, rows: new Map(highlightedRows) });
        if (index < rows.length) timer = window.setTimeout(chunk, 0);
      };
      chunk();
    }).catch(() => { /* Plain text remains readable when a language pack fails to load. */ });
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [highlightKey, language, rows]);

  return <div className="canvas-diff-workspace">
    <nav className="canvas-diff-files" aria-label="Files">
      <div className="canvas-diff-files-heading"><strong>Changed files</strong><span>{files.length}</span></div>
      {files.map(file => <button type="button" key={file.path}
        className={`canvas-diff-file ${activeFile.path === file.path ? "is-selected" : ""}`}
        aria-pressed={activeFile.path === file.path} onClick={() => onSelectFile(file.path)}>
        <span className="diff-file-name" title={file.path}><strong>{file.path}</strong></span>
        <span className="diff-file-counts"><i>+{file.additions}</i><i>−{file.deletions}</i></span>
      </button>)}
    </nav>
    <article className="canvas-diff-detail" aria-label={`Diff for ${activeFile.path}`}>
      {activeFile.binary ? <>
        <div className="canvas-diff-file-header"><strong>{activeFile.path}</strong></div>
        <div className="canvas-diff-binary">Binary file changed</div>
      </> :
        <CodeBlock className="canvas-diff-code" size="sm">
          <CodeBlockHeader className="canvas-diff-code-header">
            <CodeBlockTitle className="canvas-diff-code-title">
              <CodeXmlIcon aria-hidden="true" />
              <span className="canvas-diff-path" title={activeFile.path}>{activeFile.path}</span>
              <Badge variant={activeFile.status === "deleted" ? "destructive" : "secondary"}>
                {activeFile.status}
              </Badge>
            </CodeBlockTitle>
            <CodeBlockActions className="canvas-diff-code-actions">
              <div className="diff-file-counts"><i>+{activeFile.additions}</i><i>−{activeFile.deletions}</i></div>
              <CodeBlockCopyButton value={activeFile.patch} title="Copy diff" />
            </CodeBlockActions>
          </CodeBlockHeader>
          <div className="canvas-diff-content" tabIndex={0} aria-label={`Code diff for ${activeFile.path}`}>
            <div className="canvas-diff-lines">
              {rows.map((row, index) => row.kind === "hunk" ?
                <div className="diff-line diff-line-hunk" key={`${activeFile.path}-${index}`}>
                  <code>{row.content}</code>
                </div> :
                <div className={`diff-line diff-line-${row.kind}`} key={`${activeFile.path}-${index}`}>
                  <span className="diff-line-number">{row.oldNumber}</span>
                  <span className="diff-line-number">{row.newNumber}</span>
                  <span className="diff-line-marker" aria-hidden="true">{row.kind === "add" ? "+" : row.kind === "delete" ? "−" : ""}</span>
                  <code>{highlighted.key === highlightKey ? (highlighted.rows.get(index) ?? (row.content || " ")) : (row.content || " ")}</code>
                </div>)}
            </div>
          </div>
        </CodeBlock>}
    </article>
  </div>;
});
