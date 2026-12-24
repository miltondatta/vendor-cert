/* VCS · Formatted text. Shows long authored text (explanations, notes) as paragraphs and lists. Line breaks are kept;
   numbered steps ("1. … 2. …") and answer options ("A … B … C …") become lists even when the text was pasted as one
   paragraph. Supports the marks written by the question editor's toolbar: **bold**, _italic_, `code` and "- " bullets. */
import type { ReactNode } from 'react';
import { cx } from '@/components/ui';

type Item = { marker: string; text: string };
export type TextBlock = { kind: 'p' | 'lead'; text: string } | { kind: 'ul'; items: string[] } | { kind: 'ol'; items: Item[] };
type Mark = { label: string; at: number; from: number };

const LETTERS = 'ABCDEFGH';
const numberOf = { re: /\(?(\d{1,2})[.)]\s+(?=\S)/g, rank: (s: string) => Number(s), bare: false };
const letterOf = { re: /\(?([A-H])([.):]?)\s+(?=\S)/g, rank: (s: string) => LETTERS.indexOf(s) + 1, bare: true };

/** First run of consecutive markers starting at 1 or A. A marker counts only at the start of a line or sentence, and
    letters without punctuation need three in a row, so the article "A" doesn't start a list. */
function findRun(text: string, kind: typeof numberOf): Mark[] | null {
  let run: Mark[] = [], punctuated = true;
  const valid = () => run.length >= (kind.bare && !punctuated ? 3 : 2);
  for (const m of text.matchAll(kind.re)) {
    const at = m.index!;
    if (!/(^|\n[ \t]*|[.!?:;]["”’)]?\s+)$/.test(text.slice(Math.max(0, at - 40), at)) && at !== 0) continue;
    const rank = kind.rank(m[1]);
    if (rank === 1) { if (valid()) break; run = []; punctuated = true; } else if (rank !== run.length + 1) continue;
    if (kind.bare && !m[2]) punctuated = false;
    run.push({ label: m[1], at, from: at + m[0].length });
  }
  return valid() ? run : null;
}

/** Splits off a closing question or "…:" sentence that introduces the list after it. */
function splitLead(text: string): [string, string] {
  const t = text.trimEnd();
  if (!/[?:]$/.test(t)) return [t, ''];
  const cut = Math.max(t.lastIndexOf('\n'), ...[...t.slice(0, -1).matchAll(/[.!?]\s+(?=\S)/g)].map((m) => m.index! + 1));
  return cut < 0 ? ['', t.trim()] : [t.slice(0, cut).trim(), t.slice(cut).trim()];
}

/** Bullets pasted into one line ("require: - An extra week. - A larger budget.") go back to a line each. Two are needed, so a
    single dash in a sentence stays as it is. When the other bullets are one sentence, text after the last one is a new paragraph. */
function splitBullets(line: string): string[] {
  const parts = line.split(/(?<=[.:;?!])\s+[-*•]\s+(?=\S)/);
  if (parts.length < 3) return [line];
  const items = parts.slice(1), last = items.length - 1, end = /[.!?]\s+(?=[A-Z])/;
  let rest = '';
  if (!items.slice(0, last).some((x) => end.test(x))) { const at = end.exec(items[last]); if (at) { rest = items[last].slice(at.index + 1).trim(); items[last] = items[last].slice(0, at.index + 1); } }
  return [parts[0], ...items.map((x) => `- ${x}`), ...(rest ? [rest] : [])];
}

function paragraphs(text: string): TextBlock[] {
  const out: TextBlock[] = [];
  for (const line of text.split('\n').flatMap((l) => splitBullets(l.trim())).filter(Boolean)) {
    const bullet = /^[-*•]\s+(.*)$/.exec(line), last = out[out.length - 1];
    if (!bullet) out.push({ kind: 'p', text: line });
    else if (last?.kind === 'ul') last.items.push(bullet[1]);
    else out.push({ kind: 'ul', items: [bullet[1]] });
  }
  return out;
}

export function parseText(raw: string): TextBlock[] {
  const text = raw.replace(/\r\n?/g, '\n').trim();
  const run = [findRun(text, numberOf), findRun(text, letterOf as typeof numberOf)].filter((r): r is Mark[] => !!r).sort((a, b) => a[0].at - b[0].at)[0];
  if (!run) return paragraphs(text);
  const items = run.map((m, i) => ({ marker: m.label, text: text.slice(m.from, run[i + 1]?.at).trim() }));
  // The last item ends with its line (or at a blank line when the other items span several lines).
  const last = items[items.length - 1];
  const stop = last.text.search(items.slice(0, -1).some((x) => x.text.includes('\n')) ? /\n\s*\n/ : /\n/);
  let rest = stop < 0 ? '' : last.text.slice(stop);
  if (stop >= 0) last.text = last.text.slice(0, stop);
  // Written on one line, a question that introduces answer options starts a new part of the text, not a part of the last step.
  const options = findRun(last.text, letterOf as typeof numberOf);
  if (options) {
    const [own, lead] = splitLead(last.text.slice(0, options[0].at));
    if (own && lead.endsWith('?')) { rest = `${lead}\n${last.text.slice(options[0].at)}${rest}`; last.text = own; }
  }
  const [before, lead] = splitLead(text.slice(0, run[0].at));
  return [...paragraphs(before), ...(lead ? [{ kind: lead.endsWith('?') ? 'lead' : 'p', text: lead } as TextBlock] : []), { kind: 'ol', items }, ...(rest.trim() ? parseText(rest) : [])];
}

const inline = (text: string): ReactNode[] => text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`|(?<![\w])_[^_\n]+_(?![\w]))/g).map((s, i) => (
  i % 2 === 0 ? s : s.startsWith('**') ? <strong key={i} className="font-semibold">{s.slice(2, -2)}</strong>
    : s.startsWith('`') ? <code key={i} className="rounded bg-surface-2 px-1 font-mono text-[0.92em]">{s.slice(1, -1)}</code> : <em key={i}>{s.slice(1, -1)}</em>));

/** "Analyze the change: Evaluate…" shows its short title in bold. */
const itemText = (text: string) => { const m = /^([^.:?!*`\n]{2,60}:)(\s[\s\S]+)$/.exec(text); return m ? <><strong className="font-semibold">{m[1]}</strong>{inline(m[2])}</> : inline(text); };

function Blocks({ blocks, item }: { blocks: TextBlock[]; item?: boolean }) {
  return <>{blocks.map((b, i) => (
    b.kind === 'ul' ? <ul key={i} className="list-disc space-y-1 ps-5">{b.items.map((x, j) => <li key={j}>{itemText(x)}</li>)}</ul>
      : b.kind === 'ol' ? <ol key={i} className="space-y-1.5">{b.items.map((x, j) => <li key={j} className="flex gap-2"><span className="min-w-5 shrink-0 font-semibold tabular text-ink-3">{x.marker}.</span><div className="min-w-0 flex-1 space-y-1.5"><Blocks blocks={parseText(x.text)} item /></div></li>)}</ol>
        : <p key={i} className={cx(b.kind === 'lead' && 'pt-1 font-semibold')}>{item && i === 0 ? itemText(b.text) : inline(b.text)}</p>))}</>;
}

export function FormattedText({ text, className }: { text: string; className?: string }) {
  return <div className={cx('space-y-2.5 break-words', className)}><Blocks blocks={parseText(text)} /></div>;
}
