import { useEffect, useState } from 'react';
import { Plus, Printer, Trash2 } from 'lucide-react';
import api, { apiError } from '../services/api';
import { useAction } from '../hooks/useApi';
import { useAuth } from '../store/auth';
import { toast } from '../store/toast';
import { Button, Field, Input, Spinner } from './ui';
import { Modal } from './feedback';

const FIELDS = [
  ['name', 'Name'], ['mobile', 'Mobile No.'], ['address', 'Address'], ['city', 'City'], ['company', 'Company'], ['gstin', 'GSTIN No.'], ['nationality', 'Nationality'],
  ['refNo', 'Ref. No.'], ['refDate', 'Ref. date'], ['grcNo', 'GRC No.'], ['roomNo', 'Room No.'], ['roomType', 'Room type'], ['tariff', 'Room tariff'], ['pax', 'PAX'],
  ['checkIn', 'CheckIn date & time'], ['checkOut', 'CheckOut date & time'], ['remark', 'Remark'], ['checkOutTime', 'Check out time'], ['preparedBy', 'Prepared by'],
];
const COLUMNS = [['date', 'Date', 'w-28'], ['particulars', 'Particulars', 'w-72'], ['pax', 'PAX', 'w-16'], ['rate', 'Declared rate', 'w-28'], ['hsn', 'HSN / SAC', 'w-24'], ['gross', 'Gross amount', 'w-28'], ['cgstRate', 'CGST %', 'w-20'], ['cgst', 'CGST', 'w-24'], ['sgstRate', 'SGST %', 'w-20'], ['sgst', 'SGST', 'w-24']];
const NUMERIC = ['rate', 'gross', 'cgstRate', 'cgst', 'sgstRate', 'sgst'];
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }); // with paise, as printed
const money = (n) => inr.format(n || 0);
const round = (n) => Math.round(n * 100) / 100;
const toBody = (lines) => lines.map((l) => ({ ...l, pax: l.pax === '' ? '' : Number(l.pax), ...Object.fromEntries(NUMERIC.map((k) => [k, Number(l[k]) || 0])) }));
const total = (l) => (Number(l.gross) || 0) + (Number(l.cgst) || 0) + (Number(l.sgst) || 0);

export default function BillPrintDialog({ folioId, onClose }) {
  const can = useAuth((s) => s.can); const canSave = can('bills.payment') || can('bills.edit'); const canLines = can('bills.edit');
  const [data, setData] = useState(null); const [fields, setFields] = useState({}); const [lines, setLines] = useState([]);
  const [err, setErr] = useState(''); const [run, busy] = useAction();
  const fill = (d) => { setData(d); setFields(d.fields); setLines(d.lines); };
  useEffect(() => { let live = true; api.get(`/bills/${folioId}/invoice-details`).then((r) => live && fill(r.data.data)).catch((e) => live && setErr(apiError(e).message)); return () => { live = false; }; }, [folioId]);

  // Changing an amount or a GST % recalculates that line's tax.
  const edit = (i, key, value) => setLines((rows) => rows.map((row, n) => {
    if (n !== i) return row;
    const next = { ...row, [key]: value };
    for (const tax of ['cgst', 'sgst']) if (key === 'gross' || key === `${tax}Rate`) next[tax] = round(((Number(next.gross) || 0) * (Number(next[`${tax}Rate`]) || 0)) / 100);
    return next;
  }));
  const addLine = () => setLines((rows) => [...rows, { date: fields.refDate || '', particulars: '', pax: '', rate: 0, hsn: '', gross: 0, cgstRate: 0, cgst: 0, sgstRate: 0, sgst: 0 }]);

  const print = async () => {
    setErr('');
    const tab = window.open('', '_blank'); // opened now so the browser does not block it
    try {
      await run(async () => {
        if (canSave) fill((await api.put(`/bills/${folioId}/invoice-details`, { fields, lines: canLines || data.linesEdited ? toBody(lines) : null })).data.data);
        const r = await api.get(`/bills/${folioId}/invoice`, { responseType: 'blob' });
        const url = URL.createObjectURL(r.data);
        if (tab) tab.location = url; else { const a = document.createElement('a'); a.href = url; a.download = `invoice-${folioId}.pdf`; a.click(); }
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      });
    } catch (e) { tab?.close(); setErr(e.message || 'The invoice could not be created'); toast.error('The invoice could not be created'); }
  };
  const reset = () => { setFields(data.defaults.fields); if (canLines) setLines(data.defaults.lines); };
  const net = round(lines.reduce((s, l) => s + total(l), 0));

  return (
    <Modal open onClose={onClose} size="xl" title="Bill details" footer={<><Button variant="secondary" onClick={onClose}>Close</Button>{canSave && <Button variant="secondary" onClick={reset} disabled={!data}>Reset to auto-filled</Button>}<Button onClick={print} loading={busy} disabled={!data}><Printer size={15} />{canSave ? 'Save & print' : 'Print'}</Button></>}>
      {!data ? (err ? <p className="text-sm text-red-600" role="alert">{err}</p> : <Spinner />) : <>
        <p className="mb-3 text-xs text-slate-500">Filled from the booking and guest details. Changes here affect the printed bill only, not charges or payments.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map(([k, label]) => <Field key={k} label={label} className={k === 'address' || k === 'remark' ? 'sm:col-span-2' : ''}><Input value={fields[k] ?? ''} maxLength={200} disabled={!canSave} onChange={(e) => setFields({ ...fields, [k]: e.target.value })} /></Field>)}
        </div>
        <p className="label mt-5">Bill lines</p>
        {data.stale && <p className="mb-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Charges changed after the lines were last edited, so they have been filled again from the bill.</p>}
        <div className="overflow-x-auto">
          <table className="text-sm">
            <thead><tr>{COLUMNS.map(([k, h]) => <th key={k} className="px-1 text-left text-xs font-semibold text-slate-500">{h}</th>)}<th className="px-2 text-right text-xs font-semibold text-slate-500">Amount</th><th /></tr></thead>
            <tbody>{lines.map((l, i) => <tr key={i}>
              {COLUMNS.map(([k, h, w]) => <td key={k} className="p-1"><div className={w}><Input aria-label={`${h}, line ${i + 1}`} type={NUMERIC.includes(k) || k === 'pax' ? 'number' : 'text'} step="0.01" value={l[k] ?? ''} disabled={!canLines} onChange={(e) => edit(i, k, e.target.value)} /></div></td>)}
              <td className="whitespace-nowrap px-2 text-right">{money(total(l))}</td>
              <td>{canLines && <button type="button" className="p-1 text-slate-500 hover:text-red-600" aria-label={`Remove line ${i + 1}`} onClick={() => setLines(lines.filter((_, n) => n !== i))}><Trash2 size={14} /></button>}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {canLines && <Button size="sm" variant="ghost" onClick={addLine}><Plus size={13} />Add line</Button>}
        <p className="mt-2 text-right font-bold">Net amount on printed bill: {money(net)}</p>
        {Math.abs(net - data.billed) > 0.009 && <p className="mt-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="alert">This differs from the amount actually charged, {money(data.billed)}. To change what the guest owes, change the bill itself.</p>}
        {err && <p className="mt-3 text-sm text-red-600" role="alert">{err}</p>}
      </>}
    </Modal>);
}