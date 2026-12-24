/* VCS shared UI library — every portal composes these primitives.
   Rules: semantic tokens only (brand/ink/line/surface/status), logical
   properties (ms/me/ps/pe/start/end) for RTL, visible focus rings. */
import { cloneElement, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactElement, type ReactNode, type RefObject, type ButtonHTMLAttributes, type InputHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '@/components/icons';

export const cx = (...c: unknown[]) => c.filter((x) => typeof x === 'string' && x).join(' ');
export const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent/60 focus-visible:ring-offset-1 focus-visible:ring-offset-surface';

export function useClickOutside<T extends HTMLElement>(open: boolean, onClose: () => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', h);
    document.addEventListener('keydown', k);
    return () => { document.removeEventListener('mousedown', h); document.removeEventListener('keydown', k); };
  }, [open, onClose]);
  return ref;
}

/* ---------------- Pop-ups ---------------- */
const focusables = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])')];
/** Panel for menus, dropdowns and date pickers. It is drawn above the page and placed next to its anchor, so a table, card
    or dialog that scrolls can't cut it off. It opens upward when there is no room below, follows the anchor while the
    page scrolls, and closes on an outside click, Escape, or when the anchor scrolls out of view. */
export function Popover({ anchor, onClose, align = 'start', match, autoFocus, gap = 4, className, children, ...rest }: { anchor: RefObject<HTMLElement>; onClose: () => void; align?: 'start' | 'end'; /** Same width as the anchor. */ match?: boolean; /** Move focus into the panel when it opens. */ autoFocus?: boolean; gap?: number; className?: string; children: ReactNode } & Omit<HTMLAttributes<HTMLDivElement>, 'autoFocus'>) {
  const pop = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    const a = anchor.current, el = pop.current;
    if (!a || !el) return;
    const edge = 8;
    const place = () => {
      const r = a.getBoundingClientRect(), rtl = getComputedStyle(a).direction === 'rtl';
      el.dir = rtl ? 'rtl' : 'ltr';
      if (match) el.style.width = `${r.width}px`;
      const scrolled = el.scrollTop;
      el.style.maxHeight = '';
      const h = el.offsetHeight, w = el.offsetWidth;
      const below = innerHeight - r.bottom - gap - edge, above = r.top - gap - edge;
      const up = h > below && above > below, room = Math.max(up ? above : below, 80);
      el.style.maxHeight = `${room}px`;
      el.scrollTop = scrolled;
      const x = (align === 'end') !== rtl ? r.right - w : r.left;
      el.style.left = `${Math.max(edge, Math.min(x, innerWidth - w - edge))}px`;
      el.style.top = `${up ? r.top - gap - Math.min(h, room) : r.bottom + gap}px`;
    };
    const outOfView = () => {
      const r = a.getBoundingClientRect(), y = r.top + r.height / 2, x = r.left + r.width / 2;
      if (y < 0 || y > innerHeight || x < 0 || x > innerWidth) return true;
      for (let n = a.parentElement; n && n !== document.body; n = n.parentElement) {
        if (getComputedStyle(n).overflow === 'visible') continue;
        const c = n.getBoundingClientRect();
        if (y < c.top || y > c.bottom || x < c.left || x > c.right) return true;
      }
      return false;
    };
    place();
    const onScroll = (e: Event) => { if (el.contains(e.target as Node)) return; if (outOfView()) close.current(); else place(); };
    const size = new ResizeObserver(place);
    size.observe(a); size.observe(el);
    window.addEventListener('scroll', onScroll, true); window.addEventListener('resize', place);
    return () => { size.disconnect(); window.removeEventListener('scroll', onScroll, true); window.removeEventListener('resize', place); };
  }, [anchor, align, match, gap]);
  useEffect(() => {
    const a = anchor.current, el = pop.current;
    if (!a || !el) return;
    if (autoFocus) focusables(el)[0]?.focus({ preventScroll: true });
    const back = () => { close.current(); focusables(a)[0]?.focus({ preventScroll: true }); };
    const down = (e: MouseEvent) => { const t = e.target as Node; if (!a.contains(t) && !el.contains(t)) close.current(); };
    const key = (e: KeyboardEvent) => {
      // Escape closes only the pop-up, not the dialog behind it.
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); back(); return; }
      if (e.key !== 'Tab') return;
      const at = document.activeElement as HTMLElement, items = focusables(el);
      if (!el.contains(at)) { if (a.contains(at)) close.current(); return; }
      if (at === items[e.shiftKey ? 0 : items.length - 1]) { e.preventDefault(); back(); }
    };
    document.addEventListener('mousedown', down); window.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('mousedown', down); window.removeEventListener('keydown', key, true); };
  }, [anchor, autoFocus]);
  return createPortal(<div {...rest} ref={pop} className={cx('fixed left-0 top-0 z-[150] max-w-[calc(100vw-16px)] overflow-y-auto border border-line bg-surface text-ink shadow-pop', className)}>{children}</div>, document.fullscreenElement ?? document.body);
}

/* ---------------- Buttons ---------------- */
export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'link';
const btnVariant: Record<ButtonVariant, string> = {
  primary: 'bg-brand-dark text-white hover:bg-nav active:bg-nav shadow-card',
  secondary: 'bg-brand-50 text-brand-dark border border-brand-100 hover:bg-brand-100',
  outline: 'bg-surface text-ink border border-line hover:bg-surface-2 hover:border-line-strong',
  ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink',
  destructive: 'bg-error text-white hover:bg-error-700 shadow-card',
  link: 'text-brand-dark underline-offset-4 hover:underline px-0 h-auto',
};
const btnSize = { sm: 'h-8 px-3 text-[13px] gap-1.5', md: 'h-9 px-4 text-[14px] gap-2', lg: 'h-11 px-5 text-[15px] gap-2' };

export function Button({ variant = 'primary', size = 'md', loading, leftIcon, rightIcon, className, children, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: keyof typeof btnSize; loading?: boolean; leftIcon?: IconName; rightIcon?: IconName }) {
  return (
    <button {...rest} disabled={disabled || loading} aria-busy={loading || undefined}
      className={cx('inline-flex items-center justify-center rounded-control font-medium whitespace-nowrap transition-colors select-none cursor-pointer',
        'disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none', focusRing, btnSize[size], btnVariant[variant], className)}>
      {loading ? <Spinner size={size === 'sm' ? 14 : 16} /> : leftIcon && <Icon name={leftIcon} size={size === 'sm' ? 15 : 16} />}
      {children}
      {rightIcon && !loading && <Icon name={rightIcon} size={size === 'sm' ? 15 : 16} className="rtl:-scale-x-100" />}
    </button>
  );
}

export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" className={cx('animate-spin', className)} aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" fill="none" /><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" fill="none" /></svg>;
}

export function IconButton({ icon, label, variant = 'ghost', size = 'md', badge, tooltip = true, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: IconName; label: string; variant?: 'ghost' | 'outline' | 'primary' | 'nav'; size?: 'sm' | 'md'; badge?: number | boolean; tooltip?: boolean }) {
  const v = { ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink', outline: 'border border-line bg-surface text-ink-2 hover:bg-surface-2 hover:text-ink', primary: 'bg-brand-dark text-white hover:bg-nav', nav: 'text-nav-text/80 hover:bg-nav-hover hover:text-nav-text' }[variant];
  const btn = (
    <button aria-label={label} {...rest} className={cx('relative inline-flex items-center justify-center rounded-control transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed', focusRing, size === 'sm' ? 'h-8 w-8' : 'h-9 w-9', v, className)}>
      <Icon name={icon} size={size === 'sm' ? 16 : 18} />
      {badge ? <span className={cx('absolute -top-0.5 -end-0.5 min-w-[16px] h-4 px-1 rounded-full bg-error text-white text-[10px] font-semibold leading-4 text-center ring-2', variant === 'nav' ? 'ring-nav' : 'ring-surface')}>{typeof badge === 'number' ? (badge > 9 ? '9+' : badge) : ''}</span> : null}
    </button>
  );
  return tooltip ? <Tooltip label={label}>{btn}</Tooltip> : btn;
}

/* ---------------- Tooltip (hover + keyboard focus) ---------------- */
export function Tooltip({ label, side = 'bottom', children }: { label: ReactNode; side?: 'top' | 'bottom' | 'start' | 'end'; children: ReactNode }) {
  const anchor = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  /* Drawn at the end of the page and placed by measurement, so a scrolling table or card can't cut it off. */
  useLayoutEffect(() => {
    if (!open || !anchor.current || !tip.current) return;
    const a = anchor.current.getBoundingClientRect(), t = tip.current.getBoundingClientRect(), gap = 8, edge = 8;
    const rtl = getComputedStyle(anchor.current).direction === 'rtl';
    const midX = a.left + a.width / 2 - t.width / 2, midY = a.top + a.height / 2 - t.height / 2;
    const above = a.top - gap - t.height, below = a.bottom + gap, before = a.left - gap - t.width, after = a.right + gap;
    const fits = { above: above >= edge, below: below + t.height <= innerHeight - edge, before: before >= edge, after: after + t.width <= innerWidth - edge };
    let x = midX, y = midY;
    if (side === 'top') y = fits.above || !fits.below ? above : below;
    else if (side === 'bottom') y = fits.below || !fits.above ? below : above;
    else if ((side === 'start') !== rtl) x = fits.before || !fits.after ? before : after;
    else x = fits.after || !fits.before ? after : before;
    tip.current.style.left = `${Math.max(edge, Math.min(x, innerWidth - t.width - edge))}px`;
    tip.current.style.top = `${Math.max(edge, Math.min(y, innerHeight - t.height - edge))}px`;
  }, [open, side, label]);
  useEffect(() => {
    if (!open) return;
    const hide = () => setOpen(false);
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') hide(); };
    window.addEventListener('scroll', hide, true); window.addEventListener('resize', hide); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('scroll', hide, true); window.removeEventListener('resize', hide); window.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <span ref={anchor} className="relative inline-flex" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}>
      {children}
      {open && createPortal(<span ref={tip} role="tooltip" className="pointer-events-none fixed left-0 top-0 z-[200] w-max max-w-[280px] rounded-md bg-ink px-2 py-1 text-start text-[12px] font-medium text-white shadow-pop">{label}</span>, document.body)}
    </span>
  );
}

/* ---------------- Badge / Avatar ---------------- */
export type Tone = 'neutral' | 'brand' | 'success' | 'warning' | 'error' | 'info';
const toneCls: Record<Tone, string> = {
  neutral: 'bg-surface-2 text-ink-2 border-line', brand: 'bg-brand-50 text-brand-dark border-brand-100',
  success: 'bg-success-50 text-success-700 border-success/20', warning: 'bg-warning-50 text-warning-700 border-warning/25',
  error: 'bg-error-50 text-error-700 border-error/20', info: 'bg-info-50 text-info-700 border-info/20',
};
const toneDot: Record<Tone, string> = { neutral: 'bg-ink-3', brand: 'bg-brand', success: 'bg-success', warning: 'bg-warning', error: 'bg-error', info: 'bg-info' };
export function Badge({ tone = 'neutral', dot, children, className }: { tone?: Tone; dot?: boolean; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[12px] font-medium leading-4 whitespace-nowrap', toneCls[tone], className)}>{dot && <span className={cx('h-1.5 w-1.5 rounded-full', toneDot[tone])} />}{children}</span>;
}

export function Avatar({ name, size = 32, className, tone = 'brand' }: { name: string; size?: number; className?: string; tone?: 'brand' | 'light' }) {
  const ini = name.split(' ').map((s) => s[0]).slice(0, 2).join('').toUpperCase();
  return <span style={{ width: size, height: size, fontSize: Math.max(11, size * 0.38) }} className={cx('inline-flex shrink-0 items-center justify-center rounded-full font-semibold', tone === 'brand' ? 'bg-brand-100 text-brand-dark' : 'bg-nav-text/15 text-nav-text', className)} aria-hidden="true">{ini}</span>;
}

/* ---------------- Card ---------------- */
export function Card({ title, description, actions, children, className, bodyClass, footer }: { title?: ReactNode; description?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string; bodyClass?: string; footer?: ReactNode }) {
  return (
    <section className={cx('min-w-0 rounded-card border border-line bg-surface shadow-card', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 border-b border-line px-5 py-4">
          <div className="min-w-0">
            {title && <h3 className="text-h3 font-semibold text-ink">{title}</h3>}
            {description && <p className="mt-0.5 text-[13px] text-ink-3">{description}</p>}
          </div>
          {actions && <div className="flex max-w-full shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx('p-5', bodyClass)}>{children}</div>
      {footer && <footer className="flex items-center justify-end gap-2 border-t border-line bg-surface-2 px-5 py-3 rounded-b-card">{footer}</footer>}
    </section>
  );
}

/* ---------------- Form primitives ---------------- */
export function Field({ label, htmlFor, hint, error, required, optional, children, className }: { label: string; htmlFor?: string; hint?: string; error?: string; required?: boolean; optional?: boolean; children: ReactNode; className?: string }) {
  // Link the label to a single child control automatically when no htmlFor is given.
  const autoId = useId();
  const child = !htmlFor && isValidElement(children) ? (children as ReactElement<{ id?: string }>) : null;
  const linkId = htmlFor ?? (child ? child.props.id ?? autoId : undefined);
  if (child && !htmlFor && !child.props.id) children = cloneElement(child, { id: autoId });
  return (
    <div className={cx('flex min-w-0 flex-col gap-1.5', className)}>
      <label htmlFor={linkId} className="text-[13px] font-medium text-ink">
        {label}{required && <span className="text-error ms-0.5" aria-hidden="true">*</span>}
        {optional && <span className="ms-1 font-normal text-ink-3">(optional)</span>}
      </label>
      {children}
      {error ? <p className="flex items-center gap-1 text-[12px] text-error-700" role="alert"><Icon name="x-circle" size={13} />{error}</p>
        : hint ? <p className="text-[12px] text-ink-3">{hint}</p> : null}
    </div>
  );
}

export const controlBase = 'w-full rounded-control border bg-surface text-[14px] text-ink placeholder:text-ink-3 transition-colors disabled:cursor-not-allowed disabled:bg-surface-2 disabled:text-ink-3 focus:outline-none focus:ring-2';
export const controlState = (invalid?: boolean, valid?: boolean) => invalid ? 'border-error focus:ring-error/25 focus:border-error' : valid ? 'border-success focus:ring-success/25' : 'border-line hover:border-line-strong focus:border-brand focus:ring-brand-accent/25';

export function TextInput({ invalid, valid, leftIcon, rightSlot, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean; valid?: boolean; leftIcon?: IconName; rightSlot?: ReactNode }) {
  return (
    <div className={cx('relative', className)}>
      {leftIcon && <Icon name={leftIcon} size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-3" />}
      <input aria-invalid={invalid || undefined} {...rest} className={cx(controlBase, controlState(invalid, valid), 'h-9 px-3', leftIcon && 'ps-9', (rightSlot || valid || invalid) && 'pe-9')} />
      {rightSlot ? <span className="absolute end-2 top-1/2 -translate-y-1/2">{rightSlot}</span>
        : valid ? <Icon name="check" size={16} className="absolute end-3 top-1/2 -translate-y-1/2 text-success" />
        : invalid ? <Icon name="alert" size={16} className="absolute end-3 top-1/2 -translate-y-1/2 text-error" /> : null}
    </div>
  );
}

export function Textarea({ invalid, className, maxLength, value, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return (
    <div className="relative">
      <textarea aria-invalid={invalid || undefined} maxLength={maxLength} value={value} {...rest} className={cx(controlBase, controlState(invalid), 'min-h-[88px] px-3 py-2 resize-y', className)} />
      {maxLength != null && <span className="absolute bottom-2 end-3 text-[11px] text-ink-3 tabular">{String(value ?? '').length}/{maxLength}</span>}
    </div>
  );
}

export function SearchField({ value, onChange, placeholder = 'Search…', className, shortcut }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string; shortcut?: string }) {
  return (
    <div className={cx('relative', className)}>
      <Icon name="search" size={16} className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-3" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
        className={cx(controlBase, controlState(), 'h-9 ps-9 pe-16 [&::-webkit-search-cancel-button]:hidden')} />
      <span className="absolute end-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
        {value ? <button type="button" aria-label="Clear search" onClick={() => onChange('')} className={cx('-me-1 inline-flex h-6 w-6 items-center justify-center rounded text-ink-3 hover:bg-surface-2 hover:text-ink cursor-pointer', focusRing)}><Icon name="x" size={14} /></button>
          : shortcut ? <kbd className="rounded border border-line bg-surface-2 px-1.5 text-[11px] font-medium text-ink-3">{shortcut}</kbd> : null}
      </span>
    </div>
  );
}

export type Option = { value: string; label: string; hint?: string };

export function Select({ id, options, value, onChange, placeholder = 'Select…', invalid, disabled }: { id?: string; options: Option[]; value: string | null; onChange: (v: string) => void; placeholder?: string; invalid?: boolean; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const lid = useId();
  const cur = options.find((o) => o.value === value);
  const onKey = (e: React.KeyboardEvent) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setOpen(true); setActive(Math.max(0, options.findIndex((o) => o.value === value))); return; }
    if (!open) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(options.length - 1, a + 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    if (e.key === 'Enter') { e.preventDefault(); onChange(options[active].value); setOpen(false); }
  };
  return (
    <div className="relative" ref={ref}>
      <button id={id} type="button" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-controls={lid} aria-invalid={invalid || undefined} onClick={() => setOpen((o) => !o)} onKeyDown={onKey}
        className={cx(controlBase, controlState(invalid), 'h-9 px-3 flex items-center justify-between gap-2 text-start cursor-pointer', !cur && 'text-ink-3')}>
        <span className="truncate">{cur ? cur.label : placeholder}</span>
        <Icon name="chevron-down" size={16} className={cx('shrink-0 text-ink-3 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <Popover anchor={ref} onClose={() => setOpen(false)} match className="rounded-control"><ul id={lid} role="listbox" className="max-h-60 overflow-auto p-1">
          {options.map((o, i) => (
            <li key={o.value} role="option" aria-selected={o.value === value} onMouseEnter={() => setActive(i)} onClick={() => { onChange(o.value); setOpen(false); }}
              className={cx('flex cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-[14px]', i === active ? 'bg-brand-50 text-ink' : 'text-ink-2')}>
              <span className="truncate">{o.label}{o.hint && <span className="ms-2 text-[12px] text-ink-3">{o.hint}</span>}</span>
              {o.value === value && <Icon name="check" size={15} className="text-brand-dark" />}
            </li>
          ))}
        </ul></Popover>
      )}
    </div>
  );
}

export function MultiSelect({ id, options, value, onChange, placeholder = 'Select…', invalid, max }: { id?: string; options: Option[]; value: string[]; onChange: (v: string[]) => void; placeholder?: string; invalid?: boolean; max?: number }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : max && value.length >= max ? value : [...value, v]);
  const filtered = options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="relative" ref={ref}>
      <div id={id} role="combobox" aria-expanded={open} tabIndex={0} onClick={() => setOpen(true)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'ArrowDown') setOpen(true); }}
        className={cx(controlBase, controlState(invalid), 'min-h-9 px-2 py-1 flex flex-wrap items-center gap-1 cursor-pointer pe-8')}>
        {value.length === 0 && <span className="px-1 text-ink-3">{placeholder}</span>}
        {value.map((v) => (
          <span key={v} className="inline-flex items-center gap-1 rounded-md bg-brand-50 border border-brand-100 ps-2 pe-1 py-0.5 text-[12px] font-medium text-brand-dark">
            {options.find((o) => o.value === v)?.label}
            <button type="button" aria-label={`Remove ${v}`} onClick={(e) => { e.stopPropagation(); toggle(v); }} className={cx('-my-1 -me-1 inline-flex h-6 w-6 items-center justify-center rounded hover:bg-brand-100 cursor-pointer', focusRing)}><Icon name="x" size={12} /></button>
          </span>
        ))}
        <Icon name="chevron-down" size={16} className="absolute end-3 top-1/2 -translate-y-1/2 text-ink-3" />
      </div>
      {open && (
        <Popover anchor={ref} onClose={() => setOpen(false)} match className="rounded-control p-1">
          <div className="p-1"><TextInput autoFocus leftIcon="search" placeholder="Filter options" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <ul role="listbox" aria-multiselectable="true" className="max-h-52 overflow-auto">
            {filtered.length === 0 && <li className="px-3 py-3 text-[13px] text-ink-3">No matches for “{q}”</li>}
            {filtered.map((o) => {
              const on = value.includes(o.value);
              return (
                <li key={o.value} role="option" aria-selected={on} onClick={() => toggle(o.value)} className="flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[14px] text-ink-2 hover:bg-brand-50">
                  <span className={cx('flex h-4 w-4 items-center justify-center rounded border', on ? 'bg-brand-dark border-brand-dark text-white' : 'border-line-strong bg-surface')}>{on && <Icon name="check" size={12} strokeWidth={3} />}</span>
                  {o.label}
                </li>
              );
            })}
          </ul>
          {max && <p className="border-t border-line px-3 py-1.5 text-[12px] text-ink-3">{value.length} of {max} selected</p>}
        </Popover>
      )}
    </div>
  );
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const fmtDate = (d: Date) => `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()].slice(0, 3)} ${d.getFullYear()}`;
export function DatePicker({ id, value, onChange, invalid, minDate, placeholder = 'DD MMM YYYY' }: { id?: string; value: Date | null; onChange: (d: Date) => void; invalid?: boolean; minDate?: Date; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  const base = value ?? new Date(2026, 11, 18);
  const [view, setView] = useState({ y: base.getFullYear(), m: base.getMonth() });
  const ref = useRef<HTMLDivElement>(null);
  const first = new Date(view.y, view.m, 1).getDay();
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
  const shift = (n: number) => setView((v) => { const d = new Date(v.y, v.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const today = new Date(2026, 11, 18);
  return (
    <div className="relative" ref={ref}>
      <button id={id} type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className={cx(controlBase, controlState(invalid), 'h-9 px-3 flex items-center gap-2 text-start cursor-pointer', !value && 'text-ink-3')}>
        <Icon name="calendar" size={16} className="text-ink-3" /><span className="flex-1">{value ? fmtDate(value) : placeholder}</span>
      </button>
      {open && (
        <Popover anchor={ref} onClose={() => setOpen(false)} autoFocus role="dialog" aria-label="Choose date" className="w-72 rounded-card p-3">
          <div className="mb-2 flex items-center justify-between">
            <IconButton icon="chevron-left" label="Previous month" size="sm" tooltip={false} onClick={() => shift(-1)} className="rtl:-scale-x-100" />
            <span className="text-[14px] font-semibold text-ink">{MONTHS[view.m]} {view.y}</span>
            <IconButton icon="chevron-right" label="Next month" size="sm" tooltip={false} onClick={() => shift(1)} className="rtl:-scale-x-100" />
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center text-[11px] font-medium text-ink-3">{['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => <span key={d} className="py-1">{d}</span>)}</div>
          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((d, i) => {
              if (!d) return <span key={i} />;
              const date = new Date(view.y, view.m, d);
              const sel = value && date.toDateString() === value.toDateString();
              const isToday = date.toDateString() === today.toDateString();
              const dis = minDate && date < minDate;
              return <button key={i} type="button" disabled={!!dis} onClick={() => { onChange(date); setOpen(false); }}
                className={cx('h-9 rounded-md text-[13px] tabular cursor-pointer disabled:cursor-not-allowed disabled:text-line-strong', focusRing, sel ? 'bg-brand-dark text-white font-semibold' : isToday ? 'text-brand-dark font-semibold ring-1 ring-inset ring-brand-200 hover:bg-brand-50' : 'text-ink hover:bg-brand-50')}>{d}</button>;
            })}
          </div>
          <div className="mt-2 flex justify-between border-t border-line pt-2">
            <Button variant="ghost" size="sm" onClick={() => { onChange(today); setOpen(false); }}>Today</Button>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Close</Button>
          </div>
        </Popover>
      )}
    </div>
  );
}

export function Checkbox({ checked, onChange, label, description, disabled, indeterminate, invalid }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; description?: ReactNode; disabled?: boolean; indeterminate?: boolean; invalid?: boolean }) {
  return (
    <label className={cx('relative inline-flex items-start gap-2.5', disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer')}>
      <input type="checkbox" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} aria-invalid={invalid || undefined} />
      <span className={cx('mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-brand-accent/60',
        checked || indeterminate ? 'bg-brand-dark border-brand-dark text-white' : invalid ? 'border-error bg-surface' : 'border-line-strong bg-surface')}>
        {indeterminate ? <Icon name="minus" size={12} strokeWidth={3} /> : checked && <Icon name="check" size={12} strokeWidth={3} />}
      </span>
      {(label || description) && <span className="flex flex-col"><span className="text-[14px] text-ink leading-5">{label}</span>{description && <span className="text-[12px] text-ink-3">{description}</span>}</span>}
    </label>
  );
}

export function RadioGroup({ name, options, value, onChange, disabled, inline }: { name: string; options: (Option & { disabled?: boolean })[]; value: string; onChange: (v: string) => void; disabled?: boolean; inline?: boolean }) {
  return (
    <div role="radiogroup" className={cx('flex gap-3', inline ? 'flex-row flex-wrap gap-x-5' : 'flex-col')}>
      {options.map((o) => {
        const dis = disabled || o.disabled;
        return (
          <label key={o.value} className={cx('relative inline-flex items-start gap-2.5', dis ? 'cursor-not-allowed opacity-50' : 'cursor-pointer')}>
            <input type="radio" name={name} className="peer sr-only" checked={value === o.value} disabled={dis} onChange={() => onChange(o.value)} />
            <span className={cx('mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border peer-focus-visible:ring-2 peer-focus-visible:ring-brand-accent/60', value === o.value ? 'border-brand' : 'border-line-strong bg-surface')}>
              {value === o.value && <span className="h-2 w-2 rounded-full bg-brand" />}
            </span>
            <span className="flex flex-col"><span className="text-[14px] text-ink leading-5">{o.label}</span>{o.hint && <span className="text-[12px] text-ink-3">{o.hint}</span>}</span>
          </label>
        );
      })}
    </div>
  );
}

export function Toggle({ checked, onChange, label, description, disabled, size = 'md', ariaLabel }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; description?: ReactNode; disabled?: boolean; size?: 'sm' | 'md'; /** Accessible name when no visible label is passed (e.g. a toggle in a table row). */ ariaLabel?: string }) {
  const lid = useId();
  const w = size === 'sm' ? 'w-8 h-[18px]' : 'w-10 h-[22px]';
  const k = size === 'sm' ? 'h-3.5 w-3.5' : 'h-[18px] w-[18px]';
  const tx = size === 'sm' ? 'translate-x-[14px] rtl:-translate-x-[14px]' : 'translate-x-[18px] rtl:-translate-x-[18px]';
  return (
    <label className={cx('relative inline-flex items-start gap-3', disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer')}>
      <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} aria-label={label ? undefined : ariaLabel} aria-labelledby={label ? lid : undefined}
        className={cx('relative inline-flex shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer disabled:cursor-not-allowed', focusRing, w, checked ? 'bg-brand' : 'bg-line-strong')}>
        <span className={cx('rounded-full bg-white shadow-card transition-transform', k, checked && tx)} />
      </button>
      {(label || description) && <span className="flex flex-col"><span id={lid} className="text-[14px] text-ink leading-5">{label}</span>{description && <span className="text-[12px] text-ink-3">{description}</span>}</span>}
    </label>
  );
}

type UploadFile = { name: string; size: number; progress: number; error?: string };
export function FileUpload({ accept = '.pdf,.png,.jpg,.csv', maxMb = 10, disabled }: { accept?: string; maxMb?: number; disabled?: boolean }) {
  const [files, setFiles] = useState<UploadFile[]>([
    { name: 'academy-logo-primary.png', size: 248000, progress: 100 },
    { name: 'certification-blueprint-v3.pdf', size: 1620000, progress: 64 },
  ]);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!files.some((f) => f.progress < 100 && !f.error)) return;
    const t = setInterval(() => setFiles((fs) => fs.map((f) => (f.error || f.progress >= 100 ? f : { ...f, progress: Math.min(100, f.progress + 9) }))), 350);
    return () => clearInterval(t);
  }, [files]);
  const add = (list: FileList | null) => {
    if (!list) return;
    setFiles((fs) => [...fs, ...Array.from(list).map((f) => ({ name: f.name, size: f.size, progress: f.size > maxMb * 1e6 ? 0 : 5, error: f.size > maxMb * 1e6 ? `Exceeds ${maxMb} MB limit` : undefined }))]);
  };
  const kb = (n: number) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.round(n / 1000)} KB`);
  return (
    <div className="flex flex-col gap-2">
      <div role="button" tabIndex={disabled ? -1 : 0} aria-disabled={disabled} onClick={() => !disabled && input.current?.click()} onKeyDown={(e) => e.key === 'Enter' && input.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
        className={cx('flex flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed px-4 py-6 text-center sm:px-6 transition-colors', focusRing,
          disabled ? 'cursor-not-allowed border-line bg-surface-2 opacity-60' : drag ? 'border-brand bg-brand-50 cursor-copy' : 'border-line-strong bg-surface-2 hover:border-brand hover:bg-brand-50/50 cursor-pointer')}>
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-100 text-brand-dark"><Icon name="upload" size={18} /></span>
        <p className="text-[14px] text-ink"><span className="font-semibold text-brand-dark">Click to upload</span> or drag and drop</p>
        <p className="text-[12px] text-ink-3">PDF, PNG, JPG or CSV · up to {maxMb} MB each</p>
        <input ref={input} type="file" multiple accept={accept} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => add(e.target.files)} />
      </div>
      <ul className="flex flex-col gap-2">
        {files.map((f, i) => (
          <li key={i} className={cx('flex items-center gap-3 rounded-control border px-3 py-2', f.error ? 'border-error/40 bg-error-50' : 'border-line bg-surface')}>
            <Icon name="file" size={18} className={f.error ? 'text-error' : 'text-ink-3'} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2"><span className="truncate text-[13px] font-medium text-ink">{f.name}</span><span className="shrink-0 text-[12px] text-ink-3 tabular">{f.error ? '' : f.progress < 100 ? `${f.progress}%` : kb(f.size)}</span></div>
              {f.error ? <p className="text-[12px] text-error-700">{f.error}</p> : f.progress < 100 && <div className="mt-1 h-1 rounded-full bg-line"><div className="h-1 rounded-full bg-brand transition-all" style={{ width: `${f.progress}%` }} /></div>}
            </div>
            {f.progress >= 100 && !f.error && <Icon name="check-circle" size={16} className="text-success" />}
            <IconButton icon="x" label={`Remove ${f.name}`} size="sm" tooltip={false} onClick={() => setFiles((fs) => fs.filter((_, j) => j !== i))} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- Menus / Tabs / Breadcrumb ---------------- */
export type MenuItem = { label: string; icon?: IconName; onSelect?: () => void; danger?: boolean; shortcut?: string; divider?: boolean; disabled?: boolean; checked?: boolean };
export function Menu({ trigger, items, align = 'end', header, width = 'w-56', block }: { trigger: (p: { open: boolean; toggle: () => void }) => ReactNode; items: MenuItem[]; align?: 'start' | 'end'; header?: ReactNode; width?: string; block?: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const onKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const list = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=menuitem]:not(:disabled)')], at = list.indexOf(document.activeElement as HTMLElement);
    list[e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (at + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
  };
  return (
    <div className={cx('relative', block ? 'flex w-full min-w-0' : 'inline-flex')} ref={ref}>
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <Popover anchor={ref} onClose={() => setOpen(false)} align={align} gap={6} autoFocus role="menu" onKeyDown={onKey} className={cx('rounded-card p-1', width)}>
          {header}
          {items.map((it, i) => it.divider ? <div key={i} role="separator" className="my-1 h-px bg-line" /> : (
            <button key={i} role="menuitem" type="button" disabled={it.disabled} onClick={() => { it.onSelect?.(); setOpen(false); }}
              className={cx('flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-start text-[14px] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50', focusRing, it.danger ? 'text-error-700 hover:bg-error-50' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')}>
              {it.icon && <Icon name={it.icon} size={16} className={it.danger ? '' : 'text-ink-3'} />}
              <span className="flex-1">{it.label}</span>
              {it.checked && <Icon name="check" size={15} className="text-brand-dark" />}
              {it.shortcut && <kbd className="text-[11px] text-ink-3">{it.shortcut}</kbd>}
            </button>
          ))}
        </Popover>
      )}
    </div>
  );
}

export function Tabs({ tabs, value, onChange, variant = 'line' }: { tabs: { value: string; label: string; count?: number; icon?: IconName }[]; value: string; onChange: (v: string) => void; variant?: 'line' | 'pill' }) {
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const dir = (document.documentElement.dir || (e.currentTarget.closest('[dir]') as HTMLElement | null)?.dir) === 'rtl' ? -1 : 1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const n = (i + (e.key === 'ArrowRight' ? dir : -dir) + tabs.length) % tabs.length; onChange(tabs[n].value); (e.currentTarget.parentElement?.children[n] as HTMLElement)?.focus(); }
  };
  return (
    <div role="tablist" className={cx('flex gap-1 overflow-x-auto', variant === 'line' ? 'border-b border-line' : 'rounded-control bg-surface-2 p-1 border border-line w-fit max-w-full')}>
      {tabs.map((t, i) => {
        const on = t.value === value;
        return (
          <button key={t.value} role="tab" aria-selected={on} tabIndex={on ? 0 : -1} onClick={() => onChange(t.value)} onKeyDown={(e) => onKey(e, i)}
            className={cx('inline-flex items-center gap-2 whitespace-nowrap text-[14px] font-medium transition-colors cursor-pointer', focusRing,
              variant === 'line' ? cx('-mb-px border-b-2 px-3 py-2.5', on ? 'border-brand text-brand-dark' : 'border-transparent text-ink-3 hover:text-ink hover:border-line-strong')
                : cx('rounded-md px-3 py-1.5', on ? 'bg-surface text-ink shadow-card' : 'text-ink-3 hover:text-ink'))}>
            {t.icon && <Icon name={t.icon} size={16} />}{t.label}
            {t.count != null && <span className={cx('rounded-full px-1.5 text-[11px] leading-[18px] tabular', on ? 'bg-brand-100 text-brand-dark' : 'bg-surface-2 text-ink-3 border border-line')}>{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Breadcrumb({ items }: { items: { label: string; onClick?: () => void }[] }) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className="flex flex-wrap items-center gap-1 text-[13px]">
        {items.map((it, i) => {
          const last = i === items.length - 1;
          return (
            <li key={i} className="flex items-center gap-1">
              {i === 0 && <Icon name="home" size={14} className="text-ink-3" />}
              {last ? <span aria-current="page" className="font-medium text-ink">{it.label}</span>
                : <button type="button" onClick={it.onClick} className={cx('rounded text-ink-3 hover:text-brand-dark cursor-pointer', focusRing)}>{it.label}</button>}
              {!last && <Icon name="chevron-right" size={14} className="text-line-strong rtl:-scale-x-100" />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function Stepper({ steps, current, onStep, orientation = 'horizontal' }: { steps: { label: string; description?: string; error?: boolean }[]; current: number; onStep?: (i: number) => void; orientation?: 'horizontal' | 'vertical' }) {
  const vert = orientation === 'vertical';
  return (
    <ol className={cx('flex', vert ? 'flex-col gap-0' : 'items-start gap-2')}>
      {steps.map((s, i) => {
        const done = i < current, on = i === current;
        const clickable = onStep && i <= current;
        return (
          <li key={i} className={cx('flex', vert ? 'gap-3' : 'flex-1 flex-col gap-2 min-w-0')}>
            <div className={cx('flex items-center', vert ? 'flex-col' : 'gap-2')}>
              <button type="button" disabled={!clickable} onClick={() => clickable && onStep?.(i)} aria-current={on ? 'step' : undefined}
                aria-label={`Step ${i + 1}: ${s.label}${s.error ? ' (has errors)' : done ? ' (completed)' : on ? ' (current)' : ''}`}
                className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-[13px] font-semibold transition-colors', focusRing, clickable ? 'cursor-pointer' : 'cursor-default',
                  s.error ? 'border-error bg-error-50 text-error-700' : done ? 'border-brand-dark bg-brand-dark text-white' : on ? 'border-brand bg-surface text-brand-dark' : 'border-line bg-surface text-ink-3')}>
                {s.error ? <Icon name="alert" size={14} /> : done ? <Icon name="check" size={15} strokeWidth={2.5} /> : i + 1}
              </button>
              {i < steps.length - 1 && <span className={cx(vert ? 'my-1 w-0.5 flex-1 min-h-6' : 'h-0.5 flex-1', done ? 'bg-brand' : 'bg-line')} />}
            </div>
            <div className={cx('min-w-0', vert && 'pb-5')}>
              <p className={cx('text-[13px] font-semibold truncate', on || done ? 'text-ink' : 'text-ink-3')}>{s.label}</p>
              {s.description && <p className="text-[12px] text-ink-3 truncate">{s.description}</p>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/* ---------------- Overlays ---------------- */
export function Modal({ open, onClose, title, description, children, footer, size = 'md', icon, tone }: { open: boolean; onClose: () => void; title: string; description?: ReactNode; children?: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg'; icon?: IconName; tone?: Tone }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    ref.current?.focus();
    return () => document.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  const w = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl' }[size];
  const iconTone = tone === 'error' ? 'bg-error-50 text-error' : tone === 'warning' ? 'bg-warning-50 text-warning' : 'bg-brand-50 text-brand-dark';
  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-ink/40 animate-in fade-in" onClick={onClose} aria-hidden="true" />
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={cx('relative w-full rounded-t-modal sm:rounded-modal bg-surface shadow-modal outline-none animate-in fade-in zoom-in-95 duration-150', w)}>
        <div className="flex items-start gap-4 px-6 pt-5 pb-4">
          {icon && <span className={cx('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', iconTone)}><Icon name={icon} size={20} /></span>}
          <div className="min-w-0 flex-1">
            <h2 className="text-h2 font-semibold text-ink">{title}</h2>
            {description && <p className="mt-1 text-[14px] text-ink-2">{description}</p>}
          </div>
          <IconButton icon="x" label="Close dialog" size="sm" tooltip={false} onClick={onClose} className="-me-2 -mt-1" />
        </div>
        {children && <div className="px-6 pb-5">{children}</div>}
        {footer && <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 border-t border-line bg-surface-2 px-6 py-3.5 rounded-b-modal">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({ open, onClose, title, description, children, footer, width = 'max-w-md' }: { open: boolean; onClose: () => void; title: string; description?: ReactNode; children?: ReactNode; footer?: ReactNode; width?: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    return () => document.removeEventListener('keydown', k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[100] flex justify-end">
      <div className="absolute inset-0 bg-ink/40 animate-in fade-in" onClick={onClose} aria-hidden="true" />
      <aside role="dialog" aria-modal="true" aria-label={title} className={cx('relative flex h-full w-full flex-col bg-surface shadow-modal animate-in slide-in-from-right rtl:slide-in-from-left duration-200', width)}>
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div><h2 className="text-h2 font-semibold text-ink">{title}</h2>{description && <p className="mt-0.5 text-[13px] text-ink-3">{description}</p>}</div>
          <IconButton icon="x" label="Close panel" size="sm" tooltip={false} onClick={onClose} />
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer && <footer className="flex justify-end gap-2 border-t border-line bg-surface-2 px-5 py-3">{footer}</footer>}
      </aside>
    </div>
  );
}

/* ---------------- Feedback ---------------- */
const alertIcon: Record<Exclude<Tone, 'neutral' | 'brand'>, IconName> = { success: 'check-circle', warning: 'alert', error: 'x-circle', info: 'info' };
export function Alert({ tone = 'info', title, children, onClose, action }: { tone?: 'success' | 'warning' | 'error' | 'info'; title: string; children?: ReactNode; onClose?: () => void; action?: ReactNode }) {
  const bar = { success: 'border-s-success', warning: 'border-s-warning', error: 'border-s-error', info: 'border-s-info' }[tone];
  const ic = { success: 'text-success', warning: 'text-warning', error: 'text-error', info: 'text-info' }[tone];
  const bg = { success: 'bg-success-50', warning: 'bg-warning-50', error: 'bg-error-50', info: 'bg-info-50' }[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cx('flex items-start gap-3 rounded-control border border-line border-s-4 px-4 py-3', bar, bg)}>
      <Icon name={alertIcon[tone]} size={18} className={cx('mt-0.5 shrink-0', ic)} />
      <div className="min-w-0 flex-1"><p className="text-[14px] font-semibold text-ink">{title}</p>{children && <div className="mt-0.5 text-[13px] text-ink-2">{children}</div>}{action && <div className="mt-2 flex gap-2">{action}</div>}</div>
      {onClose && <IconButton icon="x" label="Dismiss" size="sm" tooltip={false} onClick={onClose} className="-me-1 -mt-1" />}
    </div>
  );
}

export type ToastT = { id: number; tone: 'success' | 'warning' | 'error' | 'info'; title: string; body?: string };
export function useToasts() {
  const [toasts, setToasts] = useState<ToastT[]>([]);
  const push = (t: Omit<ToastT, 'id'>) => { const id = Date.now() + Math.random(); setToasts((ts) => [...ts, { ...t, id }]); setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 4500); };
  const dismiss = (id: number) => setToasts((ts) => ts.filter((x) => x.id !== id));
  return { toasts, push, dismiss };
}
export function Toast({ t, onClose }: { t: ToastT; onClose: () => void }) {
  const ic = { success: 'text-success', warning: 'text-warning', error: 'text-error', info: 'text-info' }[t.tone];
  return (
    <div role="status" className="pointer-events-auto flex w-80 max-w-[calc(100vw-2rem)] items-start gap-3 rounded-card border border-line bg-surface px-4 py-3 shadow-modal animate-in slide-in-from-bottom-2 fade-in">
      <Icon name={alertIcon[t.tone]} size={18} className={cx('mt-0.5 shrink-0', ic)} />
      <div className="min-w-0 flex-1"><p className="text-[14px] font-semibold text-ink">{t.title}</p>{t.body && <p className="text-[13px] text-ink-2">{t.body}</p>}</div>
      <IconButton icon="x" label="Dismiss notification" size="sm" tooltip={false} onClick={onClose} className="-me-1 -mt-1" />
    </div>
  );
}
export function ToastViewport({ toasts, dismiss }: { toasts: ToastT[]; dismiss: (id: number) => void }) {
  return <div aria-live="polite" className="pointer-events-none fixed bottom-4 end-4 z-[200] flex flex-col gap-2">{toasts.map((t) => <Toast key={t.id} t={t} onClose={() => dismiss(t.id)} />)}</div>;
}

export function EmptyState({ icon = 'inbox', title, body, action, compact }: { icon?: IconName; title: string; body?: string; action?: ReactNode; compact?: boolean }) {
  return (
    <div className={cx('flex flex-col items-center justify-center text-center', compact ? 'py-8 px-4' : 'py-14 px-6')}>
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-dark ring-8 ring-brand-50/50"><Icon name={icon} size={22} /></span>
      <p className="text-h3 font-semibold text-ink">{title}</p>
      {body && <p className="mt-1 max-w-sm text-[14px] text-ink-3">{body}</p>}
      {action && <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', body = 'We could not load this content. Check your connection and try again.', onRetry, code }: { title?: string; body?: string; onRetry?: () => void; code?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-error-50 text-error"><Icon name="alert" size={22} /></span>
      <p className="text-h3 font-semibold text-ink">{title}</p>
      <p className="mt-1 max-w-sm text-[14px] text-ink-3">{body}</p>
      {code && <p className="mt-2 font-mono text-[12px] text-ink-3">Reference: {code}</p>}
      {onRetry && <Button variant="outline" leftIcon="refresh" className="mt-4" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <span aria-hidden="true" className={cx('vcs-skeleton block rounded-md', className)} />;

export function KpiCard({ label, value, delta, trend = 'up', icon, hint, spark, invert }: { label: string; value: string; delta?: string; trend?: 'up' | 'down' | 'flat'; icon: IconName; hint?: string; spark?: number[]; /** When a rise is bad (e.g. suspensions): up = red, down = green. */ invert?: boolean }) {
  const tcls = trend === (invert ? 'down' : 'up') ? 'text-success-700 bg-success-50' : trend === (invert ? 'up' : 'down') ? 'text-error-700 bg-error-50' : 'text-ink-2 bg-surface-2';
  const pts = spark ? spark.map((v, i) => `${(i / (spark.length - 1)) * 100},${30 - ((v - Math.min(...spark)) / (Math.max(...spark) - Math.min(...spark) || 1)) * 26}`).join(' ') : '';
  return (
    <div className="rounded-card border border-line bg-surface p-5 shadow-card">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium text-ink-3">{label}</p>
        <span className="flex h-8 w-8 items-center justify-center rounded-control bg-brand-50 text-brand-dark"><Icon name={icon} size={16} /></span>
      </div>
      <div className="mt-2 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-display font-semibold text-ink tabular tracking-tight">{value}</p>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            {delta && <span className={cx('inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[12px] font-semibold tabular', tcls)}>{trend !== 'flat' && <Icon name={trend === 'up' ? 'arrow-up' : 'arrow-down'} size={12} strokeWidth={2.5} />}{delta}</span>}
            {hint && <span className="text-[12px] text-ink-3">{hint}</span>}
          </div>
        </div>
        {spark && <svg viewBox="0 0 100 32" className="h-8 w-24 min-w-10 shrink text-brand-accent" preserveAspectRatio="none" aria-hidden="true"><polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" /></svg>}
      </div>
    </div>
  );
}

export function Pagination({ page, pageCount, onPage, total, pageSize, onPageSize }: { page: number; pageCount: number; onPage: (p: number) => void; total: number; pageSize: number; onPageSize?: (n: number) => void }) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1, to = Math.min(total, page * pageSize);
  const nums: (number | '…')[] = [];
  for (let i = 1; i <= pageCount; i++) { if (i === 1 || i === pageCount || Math.abs(i - page) <= 1) nums.push(i); else if (nums[nums.length - 1] !== '…') nums.push('…'); }
  return (
    <nav aria-label="Pagination" className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3">
      <div className="flex items-center gap-3 text-[13px] text-ink-3">
        <span className="tabular">Showing <b className="font-medium text-ink">{from}–{to}</b> of <b className="font-medium text-ink">{total}</b></span>
        {onPageSize && <label className="hidden sm:flex items-center gap-1.5">Rows
          <select value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))} className={cx('h-8 rounded-control border border-line bg-surface px-2 text-[13px] text-ink cursor-pointer', focusRing)}>{[5, 10, 20].map((n) => <option key={n}>{n}</option>)}</select>
        </label>}
      </div>
      <div className="flex items-center gap-1">
        <IconButton icon="chevron-left" label="Previous page" variant="outline" size="sm" tooltip={false} disabled={page <= 1} onClick={() => onPage(page - 1)} className="rtl:-scale-x-100" />
        {nums.map((n, i) => n === '…' ? <span key={i} className="px-1 text-ink-3">…</span> : (
          <button key={i} onClick={() => onPage(n)} aria-current={n === page ? 'page' : undefined}
            className={cx('h-8 min-w-8 rounded-control px-2 text-[13px] font-medium tabular cursor-pointer', focusRing, n === page ? 'bg-brand-dark text-white' : 'text-ink-2 hover:bg-surface-2')}>{n}</button>
        ))}
        <IconButton icon="chevron-right" label="Next page" variant="outline" size="sm" tooltip={false} disabled={page >= pageCount} onClick={() => onPage(page + 1)} className="rtl:-scale-x-100" />
      </div>
    </nav>
  );
}

export function PageHeader({ title, description, actions, meta }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; meta?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2"><h1 className="text-h1 font-semibold tracking-tight text-ink">{title}</h1>{meta}</div>
        {description && <p className="mt-1 text-[14px] text-ink-2 max-w-2xl">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 md:max-w-[70%] md:shrink-0 md:justify-end">{actions}</div>}
    </div>
  );
}

export function SectionTitle({ eyebrow, title, description }: { eyebrow?: string; title: string; description?: string }) {
  return (
    <div className="mb-4">
      {eyebrow && <p className="text-[12px] font-semibold uppercase tracking-wider text-brand-dark">{eyebrow}</p>}
      <h2 className="text-h2 font-semibold text-ink">{title}</h2>
      {description && <p className="mt-1 text-[14px] text-ink-3 max-w-3xl">{description}</p>}
    </div>
  );
}
