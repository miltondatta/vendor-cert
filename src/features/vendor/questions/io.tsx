/* VCS · M8 · Import centre (21), templates (22), upload (23), column mapping (24), validation (25), preview & confirm (26), import history (27) and export (28).
   Everything here is simulated: no file is read, parsed, stored or generated. */
import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Alert, Badge, Button, Checkbox, EmptyState, Field, Modal, Select, Stepper, cx, focusRing } from '@/components/ui';
import { NoResults, TableSkeleton } from '@/features/admin/core/kit';
import { PageHead, Panel, VLoadError, fmtDT, useLoading } from '@/features/vendor/organization/kit';
import { AUTO_MAP, IMPORT_FILE, IMPORT_ROWS, NOW, QTYPES, SOURCE_COLUMNS, TEMPLATES, VCS_FIELDS, cur, personName, qtype, type ImportRec, type ImportRow } from '@/data/domain/vendorQuestions';
import { IO_TABS, QGate, QmTabs, excerpt, useQm } from '@/features/vendor/questions/kit';
import { answerText } from '@/features/vendor/questions/questions';

const ST_TONE: Record<ImportRec['status'], 'success' | 'warning' | 'error' | 'info' | 'neutral'> = { Completed: 'success', 'Completed with errors': 'warning', Failed: 'error', 'In progress': 'info', Cancelled: 'neutral' };
const LIMITS = 'CSV or Excel (.csv, .xlsx) · up to 5 MB and 2,000 rows per file (illustrative limits)';

/* ---------------- 21 · import centre ---------------- */
export function ImportCenter() {
  const { imports, go, bankById, dataMode } = useQm();
  const busy = useLoading('qm-import');
  if (dataMode === 'error') return <><PageHead title="Import questions" /><VLoadError what="the import centre" onRetry={() => go({ page: 'qm', view: 'import' })} /></>;
  return (
    <QGate need="io" what="import or export questions">
      <PageHead title="Import questions" description="Add many questions at once from a spreadsheet. Imported questions arrive as drafts and go through review like any other question." actions={<Button leftIcon="upload" onClick={() => go({ page: 'qm', view: 'import-upload' })}>Start import</Button>} />
      <QmTabs tabs={IO_TABS} value="import" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <button onClick={() => go({ page: 'qm', view: 'import-upload' })} className={cx('flex w-full flex-col items-center gap-2 rounded-card border-2 border-dashed border-brand-200 bg-brand-50/40 p-8 text-center hover:border-brand hover:bg-brand-50 cursor-pointer', focusRing)}>
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-dark text-white"><Icon name="upload" size={22} /></span>
            <span className="text-[16px] font-semibold">Upload a CSV or Excel file</span><span className="text-[13px] text-ink-2">{LIMITS}</span>
          </button>
          <Panel title="How importing works"><ol className="space-y-3">{[['upload', 'Upload', 'Choose a file prepared from one of the templates.'], ['sliders', 'Map columns', 'Match your column headings to VCS question fields. We suggest matches automatically.'], ['shield', 'Validate', 'Each row is checked for missing text, invalid types, missing answers, duplicates and unknown taxonomy values.'], ['check-circle', 'Review and confirm', 'Fix supported fields, exclude invalid rows and choose the destination bank. Rows are imported as drafts.']].map(([i, t, d], k) => <li key={t} className="flex gap-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[13px] font-semibold">{k + 1}</span><span><span className="flex items-center gap-1.5 font-medium"><Icon name={i as IconName} size={14} className="text-ink-3" />{t}</span><span className="text-[13px] text-ink-2">{d}</span></span></li>)}</ol></Panel>
        </div>
        <div className="space-y-5">
          <Panel title="Sample templates" actions={<Button size="sm" variant="ghost" onClick={() => go({ page: 'qm', view: 'templates' })}>All templates</Button>}><ul className="space-y-2">{TEMPLATES.slice(0, 4).map((t) => <li key={t.type} className="flex items-center gap-2 text-[14px]"><Icon name={qtype(t.type).icon as IconName} size={15} className="text-ink-3" /><span className="flex-1">{qtype(t.type).label}</span><Button size="sm" variant="ghost" leftIcon="download" onClick={() => go({ page: 'qm', view: 'templates' })}>Template</Button></li>)}</ul></Panel>
          <Panel title="Supported question types"><div className="flex flex-wrap gap-1.5">{QTYPES.map((t) => <Badge key={t.id} tone={t.id === 'scenario' ? 'neutral' : 'brand'}>{t.short}{t.id === 'scenario' ? ' · editor only' : ''}</Badge>)}</div><p className="mt-2 text-[12px] text-ink-3">Scenario-based questions have linked sub-questions and attachments, so they’re created in the editor.</p></Panel>
          <Panel title="Recent imports" actions={<Button size="sm" variant="ghost" onClick={() => go({ page: 'qm', view: 'import-history' })}>History</Button>} pad={false}>
            {busy ? <TableSkeleton rows={3} cols={2} /> : imports.length ? <ul className="divide-y divide-line">{imports.slice(0, 4).map((i) => <li key={i.id} className="flex items-center gap-3 px-5 py-3 text-[13px]"><Icon name="file" size={16} className="text-ink-3" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{i.file}</span><span className="text-ink-3">{fmtDT(i.at)} · {bankById(i.bankId)?.name}</span></span><Badge tone={ST_TONE[i.status]} dot>{i.status}</Badge></li>)}</ul> : <EmptyState compact icon="upload" title="No imports yet" />}
          </Panel>
        </div>
      </div>
    </QGate>
  );
}

/* ---------------- 22 · templates ---------------- */
export function TemplatesPage() {
  const { toast } = useQm();
  return (
    <QGate need="io" what="import or export questions">
      <PageHead title="Import templates" description="One template per question type. Keep the header row; one question per row." />
      <QmTabs tabs={IO_TABS} value="templates" />
      <div className="grid gap-4 md:grid-cols-2">{TEMPLATES.map((t) => { const T = qtype(t.type); return (
        <section key={t.type} className="flex flex-col rounded-card border border-line bg-surface p-5 shadow-card">
          <header className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name={T.icon as IconName} size={19} /></span><div className="min-w-0 flex-1"><h2 className="text-[16px] font-semibold">{T.label}</h2><p className="text-[13px] text-ink-2">{T.desc}</p></div></header>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div><p className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Required columns</p><ul className="mt-1 space-y-0.5 text-[13px]">{t.required.map((c) => <li key={c} className="flex items-center gap-1.5"><span className="text-error-700" aria-hidden="true">*</span>{c}</li>)}</ul></div>
            <div><p className="text-[12px] font-semibold uppercase tracking-wide text-ink-3">Optional columns</p><ul className="mt-1 space-y-0.5 text-[13px] text-ink-2">{t.optional.map((c) => <li key={c}>{c}</li>)}</ul></div>
          </div>
          <div className="mt-auto flex flex-wrap gap-2 pt-4"><Button size="sm" variant="outline" leftIcon="download" onClick={() => toast({ tone: 'info', title: `${T.short} template (CSV)`, body: 'Prototype — no file was downloaded.' })}>CSV template</Button><Button size="sm" variant="ghost" leftIcon="download" onClick={() => toast({ tone: 'info', title: `${T.short} template (Excel)`, body: 'Prototype — no file was downloaded.' })}>Excel template</Button></div>
        </section>); })}</div>
    </QGate>
  );
}

/* ---------------- 23–26 · import wizard ---------------- */
type Step = 'upload' | 'map' | 'validate' | 'confirm' | 'running' | 'done';
const STEPS: Step[] = ['upload', 'map', 'validate', 'confirm'];
type FileT = { name: string; size: string; type: string; progress: number; done: boolean; error?: string };
export function ImportWizard() {
  const { route, go, banks, bankById, setImports, toast, logQ, meId, org, imports } = useQm();
  const start = (route.filter?.step as Step) ?? 'upload';
  const [step, setStep] = useState<Step>(start);
  const [file, setFile] = useState<FileT | null>(start === 'upload' ? (route.filter?.file === 'uploading' ? { name: IMPORT_FILE.name, size: IMPORT_FILE.size, type: IMPORT_FILE.type, progress: 35, done: false } : null) : { name: IMPORT_FILE.name, size: IMPORT_FILE.size, type: IMPORT_FILE.type, progress: 100, done: true });
  const [drag, setDrag] = useState(false);
  const [map, setMap] = useState<Record<string, string>>(() => ({ ...AUTO_MAP, ...(start !== 'upload' && start !== 'map' ? { 'Topic area': 'subject' } : {}) }));
  const [validating, setValidating] = useState(start === 'validate');
  const [filter, setFilter] = useState<'all' | 'error' | 'warning' | 'duplicate'>('all');
  const [fix, setFix] = useState<Record<number, Partial<ImportRow>>>({});
  const [skipDup, setSkipDup] = useState(true);
  const [bank, setBank] = useState(route.filter?.bank ?? 'QB-101');
  const [run, setRun] = useState(start === 'running' ? 40 : 0);
  const [cancelAsk, setCancelAsk] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<number>();
  // simulated upload progress
  useEffect(() => { if (!file || file.done || file.error) return; timer.current = window.setInterval(() => setFile((f) => (f && !f.done ? (f.progress >= 100 ? { ...f, progress: 100, done: true } : { ...f, progress: Math.min(100, f.progress + 13) }) : f)), 180); return () => window.clearInterval(timer.current); }, [file?.name, file?.done, file?.error]);
  useEffect(() => { if (!validating) return; const t = window.setTimeout(() => setValidating(false), 1100); return () => window.clearTimeout(t); }, [validating]);
  useEffect(() => { if (step !== 'running') return; const t = window.setInterval(() => setRun((r) => (r >= 100 ? 100 : r + 12)), 200); return () => window.clearInterval(t); }, [step]);
  useEffect(() => { if (step === 'running' && run >= 100) finish(); }, [run, step]);
  const accept = (name: string, bytes: number) => {
    const ext = name.split('.').pop()?.toLowerCase();
    if (!['csv', 'xlsx', 'xls'].includes(ext ?? '')) { setFile({ name, size: `${Math.max(1, Math.round(bytes / 1024))} KB`, type: ext?.toUpperCase() ?? 'Unknown', progress: 0, done: false, error: 'Unsupported file type. Use a .csv or .xlsx file.' }); return; }
    if (bytes > 5 * 1024 * 1024) { setFile({ name, size: `${(bytes / 1048576).toFixed(1)} MB`, type: ext!.toUpperCase(), progress: 0, done: false, error: 'This file is larger than 5 MB.' }); return; }
    setFile({ name, size: bytes ? `${Math.max(1, Math.round(bytes / 1024))} KB` : IMPORT_FILE.size, type: ext === 'csv' ? 'CSV (comma-separated)' : 'Excel workbook', progress: 0, done: false });
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) accept(f.name, f.size); };
  // mapping state
  const mapped = Object.values(map).filter(Boolean);
  const missingReq = VCS_FIELDS.filter((f) => f.required && !mapped.includes(f.id));
  const unmapped = SOURCE_COLUMNS.filter((c) => !map[c]);
  const dupTargets = mapped.filter((v, i) => mapped.indexOf(v) !== i);
  // rows after fixes
  const rows = IMPORT_ROWS.map((r) => { const f = fix[r.row]; if (!f) return r; const issues = r.issues.filter((i) => !((i.field === 'Marks' && f.marks && /^\d+(\.\d+)?$/.test(f.marks)) || (i.field === 'Question type' && f.type) || (i.field === 'Subject' && f.subject))); return { ...r, ...f, issues }; });
  const has = (r: ImportRow, l: string) => r.issues.some((i) => i.level === l);
  const nErr = rows.filter((r) => has(r, 'error')).length, nWarn = rows.filter((r) => has(r, 'warning')).length, nDup = rows.filter((r) => has(r, 'duplicate')).length;
  const importable = rows.filter((r) => !has(r, 'error') && !(skipDup && has(r, 'duplicate')));
  const idx = STEPS.indexOf(step === 'running' || step === 'done' ? 'confirm' : step);
  const finish = () => {
    const rec: ImportRec = { id: `IMP-${3015 + imports.length}`, orgId: org.id, file: file?.name ?? IMPORT_FILE.name, by: meId, at: NOW, total: rows.length, ok: importable.length, failed: rows.length - importable.length, status: rows.length - importable.length ? 'Completed with errors' : 'Completed', bankId: bank, type: file?.type.startsWith('CSV') ? 'CSV' : 'Excel' };
    setImports((xs) => [rec, ...xs]); logQ({ kind: 'imported', text: `ran a simulated import of ${importable.length} of ${rows.length} rows into ${bankById(bank)?.name}`, ref: rec.id });
    setStep('done'); toast({ tone: 'success', title: 'Import simulated', body: 'No questions were created — this prototype doesn’t process files.' });
  };
  const fixable = rows.filter((r) => IMPORT_ROWS.find((o) => o.row === r.row)!.issues.some((i) => ['Marks', 'Question type', 'Subject'].includes(i.field)));
  return (
    <QGate need="io" what="import questions">
      <PageHead title="Import questions" description={`${org.name} · rows are imported as drafts`} back={{ label: 'Import centre', onClick: () => go({ page: 'qm', view: 'import' }) }} />
      <div className="mb-6 overflow-x-auto"><Stepper current={idx} steps={[{ label: 'Upload file' }, { label: 'Map columns', error: step === 'map' && missingReq.length > 0 }, { label: 'Validate' }, { label: 'Review & confirm' }]} onStep={(i) => { if (i < idx && step !== 'running' && step !== 'done') setStep(STEPS[i]); }} /></div>

      {step === 'upload' && <Panel title="Upload file">
        {!file ? <div onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop} className={cx('flex flex-col items-center gap-3 rounded-card border-2 border-dashed p-10 text-center transition-colors', drag ? 'border-brand bg-brand-50' : 'border-line-strong')}>
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-dark"><Icon name="upload" size={22} /></span>
          <p className="text-[15px] font-semibold">Drag and drop your file here</p><p className="text-[13px] text-ink-3">{LIMITS}</p>
          <div className="flex flex-wrap justify-center gap-2"><Button variant="outline" onClick={() => input.current?.click()}>Browse files</Button><Button variant="ghost" onClick={() => accept(IMPORT_FILE.name, 48 * 1024)}>Use sample file</Button></div>
          <input ref={input} type="file" accept=".csv,.xlsx,.xls" className="sr-only" aria-label="Choose a file to import" onChange={(e) => { const f = e.target.files?.[0]; if (f) accept(f.name, f.size); e.target.value = ''; }} />
          <p className="text-[12px] text-ink-3">The file isn’t read or uploaded in this prototype — only its name and size are shown.</p>
        </div> : <div className="space-y-4">
          <div className={cx('flex items-center gap-3 rounded-control border p-3', file.error ? 'border-error bg-error-50/40' : 'border-line')}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-surface-2"><Icon name="file" size={18} /></span>
            <div className="min-w-0 flex-1"><p className="truncate text-[14px] font-medium">{file.name}</p><p className="text-[12px] text-ink-3">{file.size} · {file.type}</p>
              {file.error ? <p className="mt-1 text-[13px] text-error-700" role="alert">{file.error}</p> : <div className="mt-2 flex items-center gap-2"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={file.progress} aria-valuemin={0} aria-valuemax={100} aria-label="Upload progress"><div className={cx('h-full rounded-full transition-all', file.done ? 'bg-success' : 'bg-brand')} style={{ width: `${file.progress}%` }} /></div><span className="w-24 text-end text-[12px] tabular text-ink-2">{file.done ? 'Uploaded' : `${file.progress}%`}</span></div>}</div>
            {!file.done && !file.error ? <Button size="sm" variant="ghost" onClick={() => { window.clearInterval(timer.current); setFile(null); toast({ tone: 'info', title: 'Upload cancelled' }); }}>Cancel</Button> : <Button size="sm" variant="ghost" leftIcon="trash" onClick={() => setFile(null)}>Remove</Button>}
          </div>
          {file.done && <p className="text-[13px] text-ink-2"><Icon name="check-circle" size={14} className="me-1 inline text-success" />Sample contents: {IMPORT_FILE.rows} rows, {SOURCE_COLUMNS.length} columns.</p>}
        </div>}
        <div className="mt-5 flex justify-end gap-2"><Button variant="outline" onClick={() => go({ page: 'qm', view: 'import' })}>Cancel</Button><Button rightIcon="arrow-right" disabled={!file?.done} onClick={() => setStep('map')}>Continue to mapping</Button></div>
      </Panel>}

      {step === 'map' && <Panel title="Map columns" actions={<Badge tone="info">{Object.keys(AUTO_MAP).length} suggested automatically</Badge>}>
        {missingReq.length > 0 && <div className="mb-4"><Alert tone="error" title="Required fields aren’t mapped">{missingReq.map((f) => f.label).join(', ')} — choose which column provides {missingReq.length > 1 ? 'them' : 'it'}.</Alert></div>}
        {dupTargets.length > 0 && <div className="mb-4"><Alert tone="error" title="A field is mapped twice">{[...new Set(dupTargets)].map((d) => VCS_FIELDS.find((f) => f.id === d)?.label).join(', ')} — each VCS field can come from one column.</Alert></div>}
        {unmapped.length > 0 && <div className="mb-4"><Alert tone="warning" title={`${unmapped.length} column${unmapped.length > 1 ? 's' : ''} won’t be imported`}>{unmapped.join(', ')}. Map them or leave them unmapped to skip.</Alert></div>}
        <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-[14px]"><thead><tr className="border-b border-line text-[12px] text-ink-3"><th className="py-2 text-start font-semibold">Your column</th><th className="py-2 text-start font-semibold">Sample value</th><th className="py-2 text-start font-semibold">VCS field</th><th className="py-2 text-start font-semibold" /></tr></thead>
          <tbody>{SOURCE_COLUMNS.map((c) => { const v = map[c] ?? ''; const sug = AUTO_MAP[c] === v && !!v; const sample: Record<string, string> = { Question: IMPORT_ROWS[0].text, Type: 'MCQ', A: 'Security groups', B: 'Microsegmentation', C: 'Auto scaling', D: 'Key rotation', Answer: 'B', Why: 'Segments contain lateral movement…', 'Topic area': 'Network security', Level: 'Medium', Lang: 'English', Points: '1', Labels: 'zero-trust', 'Internal ref': 'NW-IMP-01' };
            return <tr key={c} className="border-b border-line/70 last:border-0"><td className="py-2 pe-3 font-mono text-[13px]">{c}</td><td className="max-w-[220px] truncate py-2 pe-3 text-[13px] text-ink-3">{sample[c]}</td>
              <td className="py-2 pe-3"><select aria-label={`VCS field for column ${c}`} value={v} onChange={(e) => setMap({ ...map, [c]: e.target.value })} className={cx('h-9 w-full min-w-[180px] rounded-control border bg-surface px-2 text-[14px] cursor-pointer', focusRing, !v ? 'border-warning' : 'border-line')}><option value="">Don’t import</option>{VCS_FIELDS.map((f) => <option key={f.id} value={f.id}>{f.label}{f.required ? ' *' : ''}</option>)}</select></td>
              <td className="py-2 text-[12px] whitespace-nowrap">{sug ? <Badge tone="info">Suggested</Badge> : v ? <Badge tone="brand">Manual</Badge> : <Badge tone="warning">Unmapped</Badge>}</td></tr>; })}</tbody></table></div>
        <p className="mt-3 text-[12px] text-ink-3"><span className="text-error-700">*</span> Required: {VCS_FIELDS.filter((f) => f.required).map((f) => f.label).join(', ')}.</p>
        <div className="mt-5 flex justify-between gap-2"><Button variant="outline" leftIcon="arrow-left" onClick={() => setStep('upload')}>Back</Button><Button rightIcon="arrow-right" disabled={missingReq.length > 0 || dupTargets.length > 0} onClick={() => { setStep('validate'); setValidating(true); }}>Validate rows</Button></div>
      </Panel>}

      {step === 'validate' && <Panel title="Validation results">
        {validating ? <div className="py-10 text-center" aria-live="polite"><span className="mx-auto mb-3 block h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" /><p className="font-medium">Checking {rows.length} rows…</p><p className="text-[13px] text-ink-3">Simulated validation</p></div> : <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">{([['Total rows', rows.length, 'file', 'bg-surface-2 text-ink-2', 'all'], ['Valid', rows.filter((r) => !r.issues.length).length, 'check-circle', 'bg-success-50 text-success-700', 'all'], ['Invalid', nErr, 'x-circle', 'bg-error-50 text-error-700', 'error'], ['Possible duplicates', nDup, 'copy', 'bg-info-50 text-info', 'duplicate'], ['Warnings', nWarn, 'alert', 'bg-warning-50 text-warning-700', 'warning']] as const).map(([l, v, i, t, f]) => <button key={l} onClick={() => setFilter(f)} aria-pressed={filter === f && l !== 'Total rows' && l !== 'Valid'} className={cx('flex items-center gap-3 rounded-card border border-line bg-surface p-3 text-start cursor-pointer hover:border-brand-200', focusRing)}><span className={cx('flex h-9 w-9 items-center justify-center rounded-control', t)}><Icon name={i} size={17} /></span><span><span className="block text-[12px] text-ink-3">{l}</span><span className="text-[20px] font-semibold tabular">{v}</span></span></button>)}</div>
          {nErr > 0 && <div className="mb-3"><Alert tone="error" title={`${nErr} rows have errors`}>Invalid rows can’t be imported. You can correct marks, type and subject in the next step, or fix the file and upload it again.</Alert></div>}
          {nDup > 0 && <div className="mb-3"><Alert tone="warning" title="Possible duplicate detected">Similarity is based on matching text and references in this prototype — it’s an indicator, not a definitive check.</Alert></div>}
          <div className="mb-2 flex flex-wrap gap-1" role="group" aria-label="Show rows">{(['all', 'error', 'warning', 'duplicate'] as const).map((f) => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)} className={cx('h-8 rounded-full px-3 text-[12px] font-medium capitalize cursor-pointer', focusRing, filter === f ? 'bg-brand-dark text-white' : 'bg-surface-2 text-ink-2 hover:bg-line')}>{f === 'all' ? 'All issues' : `${f}s`}</button>)}</div>
          <IssueTable rows={rows.filter((r) => r.issues.length && (filter === 'all' || has(r, filter)))} />
          <div className="mt-5 flex justify-between gap-2"><Button variant="outline" leftIcon="arrow-left" onClick={() => setStep('map')}>Back to mapping</Button><Button rightIcon="arrow-right" onClick={() => setStep('confirm')}>Continue</Button></div></>}
      </Panel>}

      {(step === 'confirm' || step === 'running' || step === 'done') && <div className="space-y-5">
        {step === 'done' ? <Panel><div className="py-6 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-50 text-success-700"><Icon name="check-circle" size={24} /></span><h2 className="mt-3 text-h2 font-semibold">Import simulated</h2><p className="mx-auto mt-1 max-w-lg text-[14px] text-ink-2">In the product, {importable.length} draft questions would be added to <b>{bankById(bank)?.name}</b> and {rows.length - importable.length} rows reported as not imported. No questions were created in this prototype.</p><div className="mt-5 flex flex-wrap justify-center gap-2"><Button onClick={() => go({ page: 'qm', view: 'import-history' })}>View import history</Button><Button variant="outline" onClick={() => go({ page: 'qm', view: 'import' })}>Back to import centre</Button></div></div></Panel>
        : step === 'running' ? <Panel title="Import in progress"><div aria-live="polite"><div className="flex items-center justify-between text-[14px]"><span>Importing {importable.length} rows into {bankById(bank)?.name}…</span><span className="tabular">{Math.min(100, run)}%</span></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={run} aria-valuemin={0} aria-valuemax={100} aria-label="Import progress"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${Math.min(100, run)}%` }} /></div><p className="mt-2 text-[12px] text-ink-3">Simulated progress — you can leave this page; the import appears in history.</p><div className="mt-4"><Button variant="outline" onClick={() => setCancelAsk(true)}>Cancel import</Button></div></div></Panel>
        : <>
          <Panel title="Destination and options"><div className="grid gap-4 sm:grid-cols-2">
            <Field label="Destination bank" htmlFor="imp-bank" required><Select id="imp-bank" value={bank} onChange={setBank} options={banks.filter((b) => b.status === 'Active').map((b) => ({ value: b.id, label: b.name, hint: b.id }))} /></Field>
            <div className="space-y-2 pt-6"><Checkbox checked disabled onChange={() => {}} label="Exclude invalid rows" description="Rows with errors are never imported." /><Checkbox checked={skipDup} onChange={setSkipDup} label="Exclude possible duplicates" description={`${nDup} row${nDup === 1 ? '' : 's'} flagged as similar to an existing question.`} /></div>
          </div></Panel>
          {fixable.length > 0 && <Panel title="Correct supported fields" pad={false}><div className="overflow-x-auto"><table className="w-full min-w-[640px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th className="px-4 py-2 text-start font-semibold">Row</th><th className="px-4 py-2 text-start font-semibold">Question</th><th className="px-4 py-2 text-start font-semibold">Correction</th><th className="px-4 py-2 text-start font-semibold">Status</th></tr></thead>
            <tbody>{fixable.map((r) => { const o = IMPORT_ROWS.find((x) => x.row === r.row)!; const field = o.issues.find((i) => ['Marks', 'Question type', 'Subject'].includes(i.field))!.field; const okRow = !has(r, 'error');
              return <tr key={r.row} className="border-b border-line/70 last:border-0"><td className="px-4 py-2 tabular">{r.row}</td><td className="max-w-[260px] truncate px-4 py-2 text-[13px]">{r.text}</td>
                <td className="px-4 py-2">{field === 'Marks' ? <label className="flex items-center gap-2 text-[13px]">Marks<input aria-label={`Marks for row ${r.row}`} value={fix[r.row]?.marks ?? o.marks} onChange={(e) => setFix({ ...fix, [r.row]: { marks: e.target.value } })} className={cx('h-8 w-20 rounded-control border border-line px-2', focusRing)} /></label>
                  : field === 'Question type' ? <label className="flex items-center gap-2 text-[13px]">Type<select aria-label={`Type for row ${r.row}`} value={fix[r.row]?.type ?? ''} onChange={(e) => setFix({ ...fix, [r.row]: { type: e.target.value } })} className={cx('h-8 rounded-control border border-line px-2', focusRing)}><option value="">{o.type} (invalid)</option><option value="TF">True/False</option></select></label>
                  : <label className="flex items-center gap-2 text-[13px]">Subject<select aria-label={`Subject for row ${r.row}`} value={fix[r.row]?.subject ?? ''} onChange={(e) => setFix({ ...fix, [r.row]: { subject: e.target.value } })} className={cx('h-8 rounded-control border border-line px-2', focusRing)}><option value="">{o.subject} (unknown)</option>{(bankById(bank)?.subjects ?? []).map((s) => <option key={s}>{s}</option>)}</select></label>}</td>
                <td className="px-4 py-2">{okRow ? <Badge tone="success" dot>Fixed</Badge> : <Badge tone="error" dot>Invalid</Badge>}</td></tr>; })}</tbody></table></div></Panel>}
          <Panel title="Rows to import" pad={false}><div className="max-h-80 overflow-auto"><table className="w-full min-w-[640px] text-[14px]"><thead className="sticky top-0 bg-surface-2"><tr className="border-b border-line text-[12px] text-ink-3"><th className="px-4 py-2 text-start font-semibold">Row</th><th className="px-4 py-2 text-start font-semibold">Question</th><th className="px-4 py-2 text-start font-semibold">Type</th><th className="px-4 py-2 text-start font-semibold">Subject</th><th className="px-4 py-2 text-start font-semibold">Result</th></tr></thead>
            <tbody>{rows.map((r) => { const inc = importable.includes(r); return <tr key={r.row} className={cx('border-b border-line/70 last:border-0', !inc && 'text-ink-3')}><td className="px-4 py-2 tabular">{r.row}</td><td className="max-w-[300px] truncate px-4 py-2 text-[13px]">{r.text || <i>Missing text</i>}</td><td className="px-4 py-2 text-[13px]">{r.type}</td><td className="px-4 py-2 text-[13px]">{r.subject}</td><td className="px-4 py-2">{inc ? <Badge tone="success">Import as draft</Badge> : <Badge tone={has(r, 'duplicate') && !has(r, 'error') ? 'warning' : 'neutral'}>{has(r, 'error') ? 'Excluded · invalid' : 'Excluded · duplicate'}</Badge>}</td></tr>; })}</tbody></table></div></Panel>
          <Panel title="Summary"><dl className="grid gap-3 text-[14px] sm:grid-cols-4">{[['Will be imported', importable.length], ['Excluded (invalid)', rows.filter((r) => has(r, 'error')).length], ['Excluded (duplicates)', skipDup ? rows.filter((r) => has(r, 'duplicate') && !has(r, 'error')).length : 0], ['Status after import', 'Draft']].map(([k, v]) => <div key={k as string} className="rounded-control bg-surface-2 p-3"><dt className="text-[12px] text-ink-3">{k}</dt><dd className="text-[20px] font-semibold tabular">{v}</dd></div>)}</dl>
            <p className="mt-3 text-[13px] text-ink-2">Imported questions are drafts with you as the author; each needs review before use. Destination: <b>{bankById(bank)?.name}</b>.</p></Panel>
          <div className="flex justify-between gap-2"><Button variant="outline" leftIcon="arrow-left" onClick={() => setStep('validate')}>Back</Button><Button leftIcon="upload" disabled={!importable.length || !bank} onClick={() => { setRun(0); setStep('running'); }}>Import {importable.length} rows</Button></div>
        </>}
      </div>}
      <Modal open={cancelAsk} onClose={() => setCancelAsk(false)} title="Cancel this import?" icon="alert" tone="warning" footer={<><Button variant="outline" onClick={() => setCancelAsk(false)}>Keep importing</Button><Button variant="destructive" onClick={() => { setCancelAsk(false); setImports((xs) => [{ id: `IMP-${3015 + xs.length}`, orgId: org.id, file: file?.name ?? IMPORT_FILE.name, by: meId, at: NOW, total: rows.length, ok: 0, failed: 0, status: 'Cancelled', bankId: bank, type: 'CSV' }, ...xs]); toast({ tone: 'info', title: 'Import cancelled (simulated)' }); go({ page: 'qm', view: 'import-history' }); }}>Cancel import</Button></>}><p className="text-[14px] text-ink-2">Rows already processed in this run would be discarded in the product. Nothing is imported in this prototype.</p></Modal>
    </QGate>
  );
}
function IssueTable({ rows }: { rows: ImportRow[] }) {
  if (!rows.length) return <EmptyState compact icon="check-circle" title="No rows in this view" />;
  const L = { error: ['error', 'x-circle'], warning: ['warning', 'alert'], duplicate: ['info', 'copy'] } as const;
  return <div className="overflow-x-auto rounded-control border border-line"><table className="w-full min-w-[720px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3"><th className="px-3 py-2 text-start font-semibold">Row</th><th className="px-3 py-2 text-start font-semibold">Question</th><th className="px-3 py-2 text-start font-semibold">Field</th><th className="px-3 py-2 text-start font-semibold">Issue</th></tr></thead>
    <tbody>{rows.flatMap((r) => r.issues.map((i, k) => <tr key={`${r.row}-${k}`} className="border-b border-line/70 last:border-0 align-top"><td className="px-3 py-2 tabular">{r.row}</td><td className="max-w-[260px] truncate px-3 py-2 text-[13px]">{r.text || <i className="text-ink-3">(empty)</i>}</td><td className="px-3 py-2 text-[13px]">{i.field}</td><td className="px-3 py-2 text-[13px]"><span className="inline-flex items-start gap-1.5"><Badge tone={L[i.level][0]}>{i.level === 'duplicate' ? 'Duplicate' : i.level === 'error' ? 'Error' : 'Warning'}</Badge>{i.msg}</span></td></tr>))}</tbody></table></div>;
}

/* ---------------- 27 · import history ---------------- */
export function ImportHistory() {
  const { imports, bankById, go, toast } = useQm();
  const busy = useLoading('qm-imp-hist');
  const [st, setSt] = useState('');
  const [view, setView] = useState<ImportRec | null>(null);
  const rows = imports.filter((i) => !st || i.status === st);
  return (
    <QGate need="io" what="view import history">
      <PageHead title="Import history" description="Every import run for this organization, including cancelled and failed runs." actions={<Button leftIcon="upload" onClick={() => go({ page: 'qm', view: 'import-upload' })}>New import</Button>} />
      <QmTabs tabs={IO_TABS} value="import-history" />
      <div className="mb-3"><select aria-label="Status" value={st} onChange={(e) => setSt(e.target.value)} className={cx('h-10 rounded-control border border-line bg-surface px-2 text-[14px] cursor-pointer', focusRing)}><option value="">All statuses</option>{Object.keys(ST_TONE).map((s) => <option key={s}>{s}</option>)}</select></div>
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {busy ? <TableSkeleton rows={5} cols={8} /> : !imports.length ? <EmptyState icon="upload" title="No imports yet" action={<Button onClick={() => go({ page: 'qm', view: 'import-upload' })}>Start import</Button>} /> : !rows.length ? <NoResults filtered onClear={() => setSt('')} /> :
        <div className="overflow-x-auto"><table className="w-full min-w-[960px] text-[14px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{['Import ID', 'File', 'Imported by', 'Date and time', 'Total', 'Successful', 'Failed', 'Status', ''].map((h, i) => <th key={i} className={cx('px-3 py-2.5 font-semibold', i >= 4 && i <= 6 ? 'text-end' : 'text-start')}>{h || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
          <tbody>{rows.map((i) => <tr key={i.id} className="border-b border-line/70 last:border-0"><td className="px-3 py-3 font-mono text-[12px]">{i.id}</td><td className="px-3 py-3"><span className="font-medium">{i.file}</span><span className="block text-[12px] text-ink-3">{i.type} · {bankById(i.bankId)?.name}</span></td><td className="px-3 py-3 text-[13px]">{personName(i.by)}</td><td className="px-3 py-3 text-[13px] whitespace-nowrap">{fmtDT(i.at)}</td><td className="px-3 py-3 text-end tabular">{i.total}</td><td className="px-3 py-3 text-end tabular">{i.ok}</td><td className={cx('px-3 py-3 text-end tabular', i.failed && 'font-semibold text-error-700')}>{i.failed}</td><td className="px-3 py-3"><Badge tone={ST_TONE[i.status]} dot>{i.status}</Badge></td>
            <td className="px-3 py-3 text-end"><div className="flex justify-end gap-1"><Button size="sm" variant="ghost" onClick={() => setView(i)}>View</Button><Button size="sm" variant="ghost" leftIcon="download" disabled={!i.failed} onClick={() => toast({ tone: 'info', title: `Error report for ${i.id}`, body: 'Prototype — no file was downloaded.' })}>Errors</Button></div></td></tr>)}</tbody></table></div>}
      </div>
      {view && <Modal open onClose={() => setView(null)} title={`${view.id} · ${view.file}`} description={`${fmtDT(view.at)} by ${personName(view.by)}`} footer={<Button variant="outline" onClick={() => setView(null)}>Close</Button>}>
        <dl className="grid grid-cols-3 gap-3 text-center">{[['Total', view.total], ['Successful', view.ok], ['Failed', view.failed]].map(([k, v]) => <div key={k} className="rounded-control bg-surface-2 p-3"><dt className="text-[12px] text-ink-3">{k}</dt><dd className="text-[22px] font-semibold tabular">{v}</dd></div>)}</dl>
        <p className="mt-3 text-[14px]">Destination: <b>{bankById(view.bankId)?.name}</b> · Status <Badge tone={ST_TONE[view.status]} dot>{view.status}</Badge></p>
        {view.status === 'In progress' && <div className="mt-3"><Alert tone="info" title="Import in progress">Rows are still being processed (simulated). Refresh later to see results.</Alert></div>}
        {view.failed > 0 && <div className="mt-3"><p className="mb-2 text-[13px] font-semibold text-ink-3">Example errors</p><IssueTable rows={IMPORT_ROWS.filter((r) => r.issues.some((x) => x.level === 'error')).slice(0, Math.min(3, view.failed))} /></div>}
      </Modal>}
    </QGate>
  );
}

/* ---------------- 28 · export ---------------- */
const EXPORT_FIELDS = [['id', 'Question ID'], ['text', 'Question text'], ['type', 'Type'], ['options', 'Options'], ['answer', 'Correct answer'], ['explanation', 'Explanation'], ['subject', 'Subject'], ['topic', 'Topic'], ['difficulty', 'Difficulty'], ['marks', 'Marks'], ['tags', 'Tags'], ['status', 'Status'], ['version', 'Version'], ['author', 'Author']] as const;
export function ExportPage() {
  const { questions, banks, route, go, toast, logQ } = useQm();
  const [scope, setScope] = useState(route.filter?.scope ?? (route.select?.length ? 'selected' : 'all'));
  const [bank, setBank] = useState(route.filter?.bank ?? banks[0]?.id ?? '');
  const [status, setStatus] = useState('Published');
  const [fmt, setFmt] = useState<'csv' | 'xlsx'>('csv');
  const [fields, setFields] = useState<string[]>(['id', 'text', 'type', 'options', 'answer', 'explanation', 'subject', 'difficulty', 'marks', 'tags']);
  const [confirm, setConfirm] = useState(route.dialog === 'confirm');
  const sel = route.select ?? [];
  const rows = scope === 'selected' ? questions.filter((q) => sel.includes(q.id)) : scope === 'bank' ? questions.filter((q) => q.bankId === bank) : scope === 'filtered' ? questions.filter((q) => q.status === status) : questions;
  const val = (q: (typeof questions)[number], f: string) => { const c = cur(q); return ({ id: q.id, text: excerpt(q, 60), type: qtype(q.type).short, options: (c.content.options ?? []).map((o) => o.text).join(' | ') || '—', answer: answerText(q.type, c.content), explanation: c.content.explanation || '—', subject: c.meta.subject, topic: c.meta.topic, difficulty: c.meta.difficulty, marks: String(c.meta.marks), tags: c.meta.tags.join(';'), status: q.status, version: `v${c.v}`, author: personName(q.authorId) } as Record<string, string>)[f]; };
  return (
    <QGate need="io" what="export questions">
      <PageHead title="Export questions" description="Configure an export of your organization’s questions. Nothing is generated in this prototype." />
      <QmTabs tabs={IO_TABS} value="export" />
      <div className="grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className="space-y-5">
          <Panel title="Scope"><div className="space-y-2">{([['all', 'All questions', `${questions.length} questions`], ['selected', 'Selected questions', sel.length ? `${sel.length} selected` : 'Select questions in All questions first'], ['filtered', 'Filtered questions', 'By status'], ['bank', 'A question bank', 'All questions in one bank']] as const).map(([v, l, d]) => <label key={v} className={cx('flex cursor-pointer items-start gap-2 rounded-control border p-3 text-[14px]', scope === v ? 'border-brand bg-brand-50' : 'border-line', v === 'selected' && !sel.length && 'opacity-60')}><input type="radio" name="exp-scope" checked={scope === v} disabled={v === 'selected' && !sel.length} onChange={() => setScope(v)} className="mt-0.5 accent-[var(--color-brand)]" /><span><span className="font-medium">{l}</span><span className="block text-[12px] text-ink-3">{d}</span></span></label>)}
            {scope === 'bank' && <Field label="Bank" htmlFor="exp-bank"><Select id="exp-bank" value={bank} onChange={setBank} options={banks.map((b) => ({ value: b.id, label: b.name }))} /></Field>}
            {scope === 'filtered' && <Field label="Status" htmlFor="exp-st"><Select id="exp-st" value={status} onChange={setStatus} options={['Draft', 'In Review', 'Approved', 'Published', 'Rejected', 'Archived'].map((s) => ({ value: s, label: s }))} /></Field>}
          </div></Panel>
          <Panel title="Format"><div className="grid grid-cols-2 gap-2">{([['csv', 'CSV', 'file'], ['xlsx', 'Excel', 'grid']] as const).map(([v, l, i]) => <label key={v} className={cx('flex cursor-pointer items-center justify-center gap-2 rounded-control border p-3 text-[14px] font-medium', fmt === v ? 'border-brand bg-brand-50 text-brand-dark' : 'border-line')}><input type="radio" name="exp-fmt" checked={fmt === v} onChange={() => setFmt(v)} className="sr-only" /><Icon name={i} size={16} />{l}</label>)}</div></Panel>
          <Panel title="Fields" actions={<Button size="sm" variant="ghost" onClick={() => setFields(fields.length === EXPORT_FIELDS.length ? ['id', 'text'] : EXPORT_FIELDS.map((f) => f[0]))}>{fields.length === EXPORT_FIELDS.length ? 'Minimum' : 'Select all'}</Button>}><div className="grid grid-cols-2 gap-2">{EXPORT_FIELDS.map(([k, l]) => <Checkbox key={k} checked={fields.includes(k)} disabled={k === 'id'} onChange={(v) => setFields(v ? [...fields, k] : fields.filter((x) => x !== k))} label={l} />)}</div></Panel>
        </div>
        <div className="min-w-0 space-y-4">
          <Panel title={`Preview · ${rows.length} question${rows.length === 1 ? '' : 's'}`} actions={<Badge>{fmt === 'csv' ? '.csv' : '.xlsx'} · {fields.length} columns</Badge>} pad={false}>
            {rows.length ? <div className="overflow-x-auto"><table className="vcs-table-wide w-full text-[13px]"><thead><tr className="border-b border-line bg-surface-2 text-[12px] text-ink-3">{EXPORT_FIELDS.filter(([k]) => fields.includes(k)).map(([k, l]) => <th key={k} className="whitespace-nowrap px-3 py-2 text-start font-semibold">{l}</th>)}</tr></thead>
              <tbody>{rows.slice(0, 5).map((q) => <tr key={q.id} className="border-b border-line/70 last:border-0">{EXPORT_FIELDS.filter(([k]) => fields.includes(k)).map(([k]) => <td key={k} className="max-w-[220px] truncate px-3 py-2">{val(q, k)}</td>)}</tr>)}</tbody></table>
              {rows.length > 5 && <p className="border-t border-line px-3 py-2 text-[12px] text-ink-3">…and {rows.length - 5} more rows</p>}</div> : <EmptyState compact icon="download" title="Nothing to export" body="The chosen scope has no questions." />}
          </Panel>
          <Alert tone="info" title="Exports respect permissions">Only questions in {''}your organization’s banks are included. Internal notes and review comments are never exported.</Alert>
          <div className="flex justify-end"><Button leftIcon="download" disabled={!rows.length} onClick={() => setConfirm(true)}>Export {rows.length} questions</Button></div>
        </div>
      </div>
      <Modal open={confirm} onClose={() => setConfirm(false)} title="Confirm export" icon="download" footer={<><Button variant="outline" onClick={() => setConfirm(false)}>Cancel</Button><Button onClick={() => { setConfirm(false); logQ({ kind: 'updated', text: `prepared a simulated ${fmt.toUpperCase()} export of ${rows.length} questions` }); toast({ tone: 'success', title: 'Export prepared (simulated)', body: 'No file was generated — this prototype doesn’t process files.' }); }}>Export</Button></>}>
        <dl className="space-y-1.5 text-[14px]"><div className="flex justify-between"><dt className="text-ink-3">Questions</dt><dd className="font-semibold tabular">{rows.length}</dd></div><div className="flex justify-between"><dt className="text-ink-3">Format</dt><dd>{fmt === 'csv' ? 'CSV' : 'Excel'}</dd></div><div className="flex justify-between gap-4"><dt className="text-ink-3">Fields</dt><dd className="text-end">{EXPORT_FIELDS.filter(([k]) => fields.includes(k)).map(([, l]) => l).join(', ')}</dd></div></dl>
        {fields.includes('answer') && <div className="mt-3"><Alert tone="warning" title="Contains correct answers">Store the file securely and share it only with people allowed to see answer keys.</Alert></div>}
      </Modal>
    </QGate>
  );
}
export { QTYPES };
