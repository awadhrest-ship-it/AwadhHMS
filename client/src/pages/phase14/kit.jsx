/** Phase 14 UI kit: small, declarative building blocks (list pages, forms, modals, reports, settings) on top of the existing design system.
 *  Every control calls a real backend route; nothing here renders fake data. */
import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Plus, RefreshCw, Search, X } from 'lucide-react';
import api, { apiError } from '../../services/api';
import { useAction, useDebounced, useGet } from '../../hooks/useApi';
import { useAuth } from '../../store/auth';
import { toast } from '../../store/toast';
import { Async as BaseAsync, Badge, Button, Card, EmptyState, Field, Input, PageHeader, Select, Switch, Table, Textarea, cx } from '../../components/ui';

/** Phase 14 pages pass plain children and a boolean isEmpty; adapt to the existing render-prop Async. */
export function Async({ state, children, empty, isEmpty }) { return <BaseAsync state={state} empty={empty} isEmpty={() => !!isEmpty}>{() => children}</BaseAsync>; }
export const money = (minor) => `₹${((Number(minor) || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const dt = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');
export const dd = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '—');
export const toLocalInput = (d) => { if (!d) return ''; const x = new Date(d); const p = (n) => String(n).padStart(2, '0'); return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`; };
export const todayStr = () => toLocalInput(new Date()).slice(0, 10);
export const STATUS_TONE = { New: 'blue', Contacted: 'blue', Confirmed: 'green', Completed: 'green', Settled: 'green', Closed: 'slate', Active: 'green', Approved: 'green', Delivered: 'green', Returned: 'green', Resolved: 'green', 'Checked Out': 'slate', Inside: 'blue', Hold: 'amber', Pending: 'amber', 'Pending Approval': 'amber', Draft: 'slate', Lost: 'red', Cancelled: 'red', Rejected: 'red', Expired: 'red', Missed: 'red', Critical: 'red', High: 'amber', Medium: 'blue', Low: 'slate', Open: 'amber', Reported: 'amber', 'Issue Reported': 'red', 'In Progress': 'blue', Escalated: 'red', Unclaimed: 'amber', Disposed: 'slate', 'No Show': 'red', 'Incident Reported': 'red' };
export const SB = ({ s }) => <Badge tone={STATUS_TONE[s] || 'slate'}>{s || '—'}</Badge>;
export const KV = ({ k, v }) => <div className="flex justify-between gap-3 border-b border-slate-100 py-1.5 text-sm last:border-0"><span className="text-slate-500">{k}</span><span className="text-right font-medium text-slate-800">{v ?? '—'}</span></div>;
export function ModuleNav({ items }) { return <div className="scroll-thin mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">{items.map((i) => <NavLink key={i.to} to={i.to} end={i.end} className={({ isActive }) => cx('whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium', isActive ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800')}>{i.label}</NavLink>)}</div>; }

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  return <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
    <div className={cx('card my-8 w-full', wide ? 'max-w-3xl' : 'max-w-lg')}><div className="flex items-center justify-between border-b border-slate-100 px-5 py-3"><h3 className="font-semibold text-slate-900">{title}</h3><button onClick={onClose} aria-label="Close" className="rounded p-1 text-slate-400 hover:bg-slate-100"><X size={18} /></button></div><div className="p-5">{children}</div></div></div>;
}
/** Remote option lists: {url, value:'_id', label:'name'|fn} -> [{value,label}] */
function useOptions(f) { const g = useGet(f.optionsUrl || null, f.optionsParams || {}); const list = f.optionsUrl ? (Array.isArray(g.data) ? g.data : g.data?.rows || []) : (f.options || []); return list.map((o) => (typeof o === 'string' ? { value: o, label: o } : o.value !== undefined ? o : { value: o[f.optionValue || '_id'], label: typeof f.optionLabel === 'function' ? f.optionLabel(o) : o[f.optionLabel || 'name'] })); }
function FieldInput({ f, value, onChange }) {
  const opts = useOptions(f); const v = value ?? '';
  if (f.type === 'textarea') return <Textarea value={v} onChange={(e) => onChange(e.target.value)} />;
  if (f.type === 'select') return <Select value={v} onChange={(e) => onChange(e.target.value)}><option value="">{f.placeholder || 'Select…'}</option>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>;
  if (f.type === 'checkbox') return <Switch checked={!!value} onChange={onChange} label={f.checkLabel || ''} />;
  if (f.type === 'tags') return <Input value={v} placeholder="comma, separated" onChange={(e) => onChange(e.target.value)} />;
  if (f.type === 'datetime') return <Input type="datetime-local" value={v} onChange={(e) => onChange(e.target.value)} />;
  if (f.type === 'date') return <Input type="date" value={v} onChange={(e) => onChange(e.target.value)} />;
  if (f.type === 'number' || f.type === 'money') return <Input type="number" step={f.type === 'money' ? '0.01' : f.step || '1'} min={f.min ?? 0} value={v} onChange={(e) => onChange(e.target.value)} />;
  return <Input type={f.type === 'tel' ? 'tel' : 'text'} value={v} onChange={(e) => onChange(e.target.value)} />;
}
/** Converts form values to an API body: datetimes -> ISO, tags -> arrays, numbers/money -> numbers, empty -> omitted. Dotted names build nested objects (contact.name). */
export function toBody(fields, values) {
  const out = {};
  for (const f of fields) { let v = values[f.name]; if (v === '' || v === undefined || v === null) { if (f.type === 'checkbox') v = !!v; else continue; }
    if (f.type === 'datetime') v = new Date(v).toISOString(); else if (f.type === 'tags') v = String(v).split(',').map((x) => x.trim()).filter(Boolean); else if (f.type === 'number' || f.type === 'money') v = Number(v);
    const path = f.name.split('.'); let o = out; path.slice(0, -1).forEach((k) => { o[k] = o[k] || {}; o = o[k]; }); o[path.at(-1)] = v; }
  return out;
}
export function DynForm({ fields, initial = {}, onSubmit, submitLabel = 'Save', busy, onCancel }) {
  const [v, setV] = useState(() => { const o = {}; for (const f of fields) { const x = f.name.split('.').reduce((a, k) => a?.[k], initial); o[f.name] = f.type === 'tags' && Array.isArray(x) ? x.join(', ') : f.type === 'datetime' ? toLocalInput(x) : f.type === 'date' && x ? String(x).slice(0, 10) : f.type === 'money' && f.minor && x != null ? x / 100 : x ?? f.default ?? ''; } return o; });
  const [err, setErr] = useState('');
  const submit = async (e) => { e.preventDefault(); const miss = fields.filter((f) => f.required && (v[f.name] === '' || v[f.name] == null) && f.type !== 'checkbox'); if (miss.length) return setErr(`Please fill: ${miss.map((m) => m.label).join(', ')}`); setErr(''); try { await onSubmit(toBody(fields, v)); } catch (ex) { setErr(typeof ex === 'string' ? ex : ex?.message || 'Failed'); } };
  return <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
    {fields.filter((f) => !f.hidden).map((f) => <Field key={f.name} label={f.label} required={f.required} hint={f.hint} className={f.wide || f.type === 'textarea' ? 'sm:col-span-2' : ''}><FieldInput f={f} value={v[f.name]} onChange={(x) => setV((s) => ({ ...s, [f.name]: x }))} /></Field>)}
    {err && <p className="sm:col-span-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
    <div className="flex justify-end gap-2 sm:col-span-2">{onCancel && <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>}<Button type="submit" loading={busy}>{submitLabel}</Button></div></form>;
}
/** Button with optional confirmation or required-reason prompt, running a real API call. */
export function ActionBtn({ label, onDo, confirm, prompt, promptLabel = 'Reason', variant = 'secondary', size = 'sm', icon: Icon, disabled, onDone, fields }) {
  const [open, setOpen] = useState(false); const [text, setText] = useState(''); const [run, busy] = useAction();
  const go = async (extra) => { try { const r = await run(() => onDo(extra)); toast.success(typeof r === 'string' ? r : 'Done'); setOpen(false); setText(''); onDone?.(r); } catch (e) { toast.error(typeof e === 'string' ? e : e?.message || 'Failed'); } };
  const click = () => (prompt || confirm || fields ? setOpen(true) : go());
  return <>
    <Button variant={variant} size={size} disabled={disabled} loading={busy && !open} onClick={click}>{Icon && <Icon size={14} />}{label}</Button>
    {open && <Modal title={label} onClose={() => setOpen(false)}>
      {fields ? <DynForm fields={fields} busy={busy} submitLabel={label} onCancel={() => setOpen(false)} onSubmit={(b) => go(b)} /> : <div className="space-y-3">
        {confirm && <p className="text-sm text-slate-700">{confirm}</p>}
        {prompt && <Field label={promptLabel} required><Textarea value={text} onChange={(e) => setText(e.target.value)} /></Field>}
        <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button loading={busy} disabled={prompt && text.trim().length < 3} onClick={() => go(prompt ? text.trim() : undefined)}>{label}</Button></div></div>}
    </Modal>}</>;
}
export function useList(url, params, deps = []) {
  const [page, setPage] = useState(1); const key = JSON.stringify(params || {}); useEffect(() => setPage(1), [key]);
  const g = useGet(url, { ...params, page, limit: params?.limit || 25 }, deps); const meta = g.raw?.meta; return { ...g, rows: Array.isArray(g.data) ? g.data : g.data?.rows || [], meta, page, setPage };
}
export function Pager({ meta, page, setPage }) { if (!meta || meta.pages <= 1) return null; return <div className="flex items-center justify-between border-t border-slate-100 px-4 py-2 text-sm text-slate-500"><span>{meta.total} records</span><div className="flex items-center gap-2"><Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><span>Page {page} of {meta.pages}</span><Button size="sm" variant="secondary" disabled={page >= meta.pages} onClick={() => setPage(page + 1)}>Next</Button></div></div>; }
/** Declarative list page: search, filters, pagination, create form, row actions. */
export function ListPage({ title, subtitle, url, params = {}, columns, filters = [], search = true, create, onRow, actions, emptyText = 'Nothing here yet.', perm, nav, headerExtra, reloadKey }) {
  const can = useAuth((s) => s.can); const [q, setQ] = useState(''); const sq = useDebounced(q); const [f, setF] = useState({}); const [open, setOpen] = useState(false); const [run, busy] = useAction();
  const list = useList(url, { ...params, ...f, ...(sq ? { search: sq } : {}) }, [reloadKey]);
  const submit = async (b) => { await run(() => (create.onSubmit ? create.onSubmit(b) : api.post(create.url, b))); toast.success(create.success || 'Saved'); setOpen(false); list.reload(); };
  return <div>{nav}<PageHeader title={title} subtitle={subtitle} actions={<div className="flex flex-wrap gap-2">{headerExtra}<Button variant="secondary" onClick={list.reload} aria-label="Refresh"><RefreshCw size={15} /></Button>{create && (!create.perm || can(create.perm)) && <Button onClick={() => setOpen(true)}><Plus size={15} /> {create.label || 'New'}</Button>}</div>} />
    <Card pad={false}>
      {(search || filters.length > 0) && <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3">
        {search && <div className="relative"><Search size={15} className="absolute left-3 top-2.5 text-slate-400" /><Input className="!pl-9" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} /></div>}
        {filters.map((x) => x.type === 'date' ? <Input key={x.name} type="date" title={x.label} value={f[x.name] || ''} onChange={(e) => setF((s) => ({ ...s, [x.name]: e.target.value }))} /> : <Select key={x.name} value={f[x.name] || ''} onChange={(e) => setF((s) => ({ ...s, [x.name]: e.target.value }))}><option value="">{x.label}</option>{x.options.map((o) => (typeof o === 'string' ? <option key={o}>{o}</option> : <option key={o.value} value={o.value}>{o.label}</option>))}</Select>)}</div>}
      <Async state={list} isEmpty={!list.rows.length} empty={<EmptyState title={emptyText} />}>
        <Table columns={[...columns, ...(actions ? [{ header: '', key: 'a', render: (r) => <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>{actions(r, list.reload)}</div> }] : [])]} rows={list.rows} onRow={onRow} />
        <Pager meta={list.meta} page={list.page} setPage={list.setPage} /></Async></Card>
    {open && create && <Modal title={create.label || title} wide onClose={() => setOpen(false)}><DynForm fields={create.fields} initial={create.initial} busy={busy} onCancel={() => setOpen(false)} onSubmit={submit} submitLabel={create.submitLabel || 'Save'} /></Modal>}</div>;
}
/** Generic report viewer: picks a report from the list, shows its rows as a table (columns derived from the real data), with print / CSV. */
export function ReportsPage({ title, base, types, nav }) {
  const [type, setType] = useState(types[0].key); const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const g = useGet(`${base}/${type}`, { ...(from ? { from } : {}), ...(to ? { to } : {}) });
  const rows = useMemo(() => { const d = g.data; if (!d) return []; if (Array.isArray(d)) return d; if (Array.isArray(d.rows)) return d.rows; const arr = Object.values(d).find((x) => Array.isArray(x) && x.length && typeof x[0] === 'object'); return arr || []; }, [g.data]);
  const flat = (r) => Object.fromEntries(Object.entries(r).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date) && Object.keys(v).length <= 6 ? Object.entries(v).map(([a, b]) => [`${k}.${a}`, b]) : [[k, v]])));
  const frows = rows.map(flat); const cols = [...new Set(frows.flatMap((r) => Object.keys(r)))].filter((c) => !/^_id$|\.__v$|^__v$|history|tokenHash/.test(c)).slice(0, 12);
  const show = (k, v) => (v == null ? '—' : /Minor$/.test(k) ? money(v) : typeof v === 'boolean' ? (v ? 'Yes' : 'No') : Array.isArray(v) ? v.map((x) => (typeof x === 'object' ? JSON.stringify(x) : x)).join(', ') : /(At|Date|date|from|to)$/.test(k) && /^\d{4}-\d{2}-\d{2}T/.test(String(v)) ? dt(v) : typeof v === 'object' ? JSON.stringify(v) : String(v));
  const csv = () => { const esc = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`; const body = [cols.join(','), ...frows.map((r) => cols.map((c) => esc(show(c, r[c]))).join(','))].join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([body], { type: 'text/csv' })); a.download = `${type}.csv`; a.click(); };
  return <div>{nav}<PageHeader title={title} subtitle="Built from stored records - nothing is estimated" actions={<div className="flex gap-2 no-print"><Button variant="secondary" onClick={csv} disabled={!frows.length}>CSV</Button><Button variant="secondary" onClick={() => window.print()}>Print / PDF</Button></div>} />
    <Card pad={false}><div className="no-print flex flex-wrap items-center gap-2 border-b border-slate-100 p-3"><Select value={type} onChange={(e) => setType(e.target.value)}>{types.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</Select><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} title="From" /><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} title="To" /></div>
      <Async state={g}>{g.data?.note && <p className="border-b border-slate-100 bg-amber-50 px-4 py-2 text-xs text-amber-800">{g.data.note}</p>}
        {frows.length ? <Table dense columns={cols.map((c) => ({ key: c, header: c.replace(/Minor$/, '').replace(/([A-Z])/g, ' $1').replace(/[._]/g, ' ').trim(), render: (r) => show(c, r[c]) }))} rows={frows} rowKey="__k" /> : <EmptyState title="No records for this report and period" />}
        {g.data && !Array.isArray(g.data) && Object.entries(g.data).filter(([k, v]) => typeof v === 'number' || typeof v === 'string').filter(([k]) => k !== 'note').length > 0 && <div className="grid gap-x-6 border-t border-slate-100 px-4 py-3 sm:grid-cols-2">{Object.entries(g.data).filter(([k, v]) => (typeof v === 'number' || typeof v === 'string') && k !== 'note').map(([k, v]) => <KV key={k} k={k.replace(/([A-Z])/g, ' $1')} v={/Minor$/.test(k) ? money(v) : String(v)} />)}</div>}</Async></Card></div>;
}
/** Settings editor generated from the real settings object: numbers / booleans / strings / string lists get proper inputs, nested structures are edited as JSON. */
export function SettingsPage({ title, base, nav, perm }) {
  const can = useAuth((s) => s.can); const g = useGet(`${base}/settings`); const [draft, setDraft] = useState(null); const [run, busy] = useAction(); const [err, setErr] = useState('');
  useEffect(() => { if (g.data) setDraft(Object.fromEntries(Object.entries(g.data).map(([k, v]) => [k, Array.isArray(v) && v.every((x) => typeof x === 'string') ? v.join(', ') : typeof v === 'object' && v !== null ? JSON.stringify(v, null, 1) : v]))); }, [g.data]);
  const save = async () => { setErr(''); try { const body = {}; for (const [k, v] of Object.entries(g.data)) { const d = draft[k]; if (Array.isArray(v) && v.every((x) => typeof x === 'string')) body[k] = String(d).split(',').map((x) => x.trim()).filter(Boolean); else if (typeof v === 'object' && v !== null) body[k] = JSON.parse(d); else if (typeof v === 'number') body[k] = Number(d); else body[k] = d; } await run(() => api.put(`${base}/settings`, body)); toast.success('Settings saved'); g.reload(); } catch (e) { setErr(e instanceof SyntaxError ? 'One of the structured fields is not valid JSON' : typeof e === 'string' ? e : e?.message); } };
  const editable = !perm || can(perm);
  return <div>{nav}<PageHeader title={title} subtitle="Provisional operational defaults - not hotel policy. Change them to match the property." actions={editable && <Button loading={busy} onClick={save}>Save settings</Button>} />
    <Async state={g}>{draft && <Card><div className="grid gap-4 md:grid-cols-2">{Object.entries(g.data).map(([k, v]) => <Field key={k} label={k.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())} className={typeof v === 'object' && v !== null && !(Array.isArray(v) && v.every((x) => typeof x === 'string')) ? 'md:col-span-2' : ''}>
      {typeof v === 'boolean' ? <Switch checked={!!draft[k]} disabled={!editable} onChange={(x) => setDraft((s) => ({ ...s, [k]: x }))} label={draft[k] ? 'On' : 'Off'} /> : typeof v === 'object' && v !== null && !(Array.isArray(v) && v.every((x) => typeof x === 'string')) ? <Textarea rows={5} disabled={!editable} className="font-mono text-xs" value={draft[k]} onChange={(e) => setDraft((s) => ({ ...s, [k]: e.target.value }))} /> : <Input disabled={!editable} type={typeof v === 'number' ? 'number' : 'text'} value={draft[k] ?? ''} onChange={(e) => setDraft((s) => ({ ...s, [k]: e.target.value }))} />}</Field>)}</div>{err && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}</Card>}</Async></div>;
}
export const PRINT_CSS = '@media print { aside, header, nav, .no-print { display: none !important; } main { padding: 0 !important; } body { background: #fff !important; } .card { box-shadow: none !important; border: 0 !important; } }';
export const Dash = ({ items }) => <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">{items.map((i) => <div key={i.label} className={cx('card p-4', i.to && 'hover:border-brand-300')}>{i.to ? <Link to={i.to}><p className="text-xs text-slate-500">{i.label}</p><p className="text-2xl font-bold text-slate-900">{i.value ?? '—'}</p></Link> : <><p className="text-xs text-slate-500">{i.label}</p><p className="text-2xl font-bold text-slate-900">{i.value ?? '—'}</p></>}</div>)}</div>;
export { api, apiError, useGet, useAction, Badge, Button, Card, EmptyState, PageHeader, Table, toast, useAuth, Link, Field, Input, Select, Switch, Textarea, cx };
