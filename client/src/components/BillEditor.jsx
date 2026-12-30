import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import api from '../services/api';
import { useAction, useGet } from '../hooks/useApi';
import { useAuth } from '../store/auth';
import { toast } from '../store/toast';
import { Button, Field, Input, Select } from './ui';
import { Modal } from './feedback';
import { money } from '../utils/format';

const TITLES = { addDiscount: 'Add discount', editDiscount: 'Edit discount', removeDiscount: 'Remove discount', addPayment: 'Add payment', editPayment: 'Edit payment', deletePayment: 'Delete payment' };

function Dialog({ bill, action, onClose, onSaved }) {
  const { kind, item } = action; const prop = useGet('/property'); const [run, busy] = useAction(); const [err, setErr] = useState('');
  const [amount, setAmount] = useState(item ? Math.abs(item.amount) : kind === 'addPayment' && bill.outstanding > 0 ? bill.outstanding : '');
  const [method, setMethod] = useState(item?.method || ''); const [reference, setRef] = useState(item?.reference || '');
  const [reason, setReason] = useState(kind === 'editDiscount' ? item.description.replace(/^Discount: /, '') : '');
  const isPay = kind.endsWith('Payment'); const isRemove = kind === 'removeDiscount' || kind === 'deletePayment';
  const needsReason = kind !== 'addPayment' && kind !== 'removeDiscount';
  const methods = [...new Set([...(prop.data?.settings?.paymentMethods || []), ...(item?.method ? [item.method] : [])])];
  const ready = (isRemove || Number(amount) > 0) && (!isPay || isRemove || method) && (!needsReason || reason.trim().length >= 3);
  const base = `/bills/${bill._id}`;
  const send = () => {
    const pay = { amount: Number(amount), method, reference: reference || undefined };
    if (kind === 'addDiscount') return api.post(`${base}/discounts`, { amount: Number(amount), reason });
    if (kind === 'editDiscount') return api.put(`${base}/discounts/${item._id}`, { amount: Number(amount), reason });
    if (kind === 'removeDiscount') return api.delete(`${base}/discounts/${item._id}`);
    if (kind === 'addPayment') return api.post(`${base}/payment`, pay);
    if (kind === 'editPayment') return api.put(`${base}/payments/${item._id}`, { ...pay, reason });
    return api.delete(`${base}/payments/${item._id}`, { data: { reason } });
  };
  const save = async () => { setErr(''); try { const r = await run(send); toast.success(r.data.approvalRequired ? 'Discount sent for approval' : 'Bill updated'); onSaved(); } catch (e) { setErr(e.message); } };
  return (
    <Modal open onClose={onClose} size="sm" title={TITLES[kind]} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={busy} disabled={!ready} onClick={save}>{TITLES[kind]}</Button></>}>
      <div className="grid gap-4">
        {isRemove && <p className="text-sm">{money(Math.abs(item.amount))} will be taken off the bill’s {isPay ? 'payments' : 'discounts'}.</p>}
        {!isRemove && <Field label="Amount (₹)" required><Input type="number" min="0.01" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>}
        {isPay && !isRemove && <><Field label="Method" required><Select value={method} onChange={(e) => setMethod(e.target.value)}><option value="">Select…</option>{methods.map((m) => <option key={m}>{m}</option>)}</Select></Field>
          <Field label="Reference"><Input value={reference} maxLength={80} onChange={(e) => setRef(e.target.value)} /></Field></>}
        {needsReason && <Field label="Reason" required><Input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} /></Field>}
      </div>
      {err && <p className="mt-3 text-sm text-red-600" role="alert">{err}</p>}
    </Modal>
  );
}

/** Charges, discounts and payments of an in-house guest, editable at check-out. */
export default function BillEditor({ bill, onChanged }) {
  const can = useAuth((s) => s.can); const [action, setAction] = useState(null);
  const edit = can('bills.edit');
  const charges = bill.charges.filter((c) => c.type !== 'Discount'); const discounts = bill.charges.filter((c) => c.type === 'Discount');
  const Row = ({ label, amount, onEdit, onRemove }) => (
    <li className="flex items-center gap-2 px-4 py-2"><span className="min-w-0 flex-1">{label}</span><span>{money(amount)}</span>
      {onEdit && <><button type="button" className="p-1 text-slate-500 hover:text-brand-700" aria-label={`Edit ${label}`} onClick={onEdit}><Pencil size={14} /></button><button type="button" className="p-1 text-slate-500 hover:text-red-600" aria-label={`Remove ${label}`} onClick={onRemove}><Trash2 size={14} /></button></>}</li>
  );
  const Section = ({ title, add, children }) => (
    <div className="border-b border-slate-100"><div className="flex items-center justify-between bg-slate-50 px-4 py-1.5"><b className="text-xs text-slate-500">{title}</b>{add}</div><ul className="divide-y divide-slate-100">{children}</ul></div>
  );
  const Add = ({ kind, label }) => <Button size="sm" variant="ghost" onClick={() => setAction({ kind })}><Plus size={13} />{label}</Button>;
  return (<>
    <p className="label">Review guest bill</p>
    <div className="overflow-hidden rounded-xl border border-slate-200 text-sm">
      <Section title="Charges">{charges.map((c) => <Row key={c._id} label={c.description} amount={c.amount} />)}</Section>
      <Section title="Discounts" add={edit && <Add kind="addDiscount" label="Add discount" />}>{discounts.map((c) => <Row key={c._id} label={c.description} amount={c.amount} onEdit={edit ? () => setAction({ kind: 'editDiscount', item: c }) : undefined} onRemove={() => setAction({ kind: 'removeDiscount', item: c })} />)}</Section>
      <Section title="Payments" add={can('bills.payment') && <Add kind="addPayment" label="Add payment" />}>{(bill.payments || []).map((p) => <Row key={p._id} label={`${p.method}${p.kind === 'Advance' ? ' (advance)' : ''}${p.reference ? ` · ${p.reference}` : ''}`} amount={p.amount} onEdit={edit ? () => setAction({ kind: 'editPayment', item: p }) : undefined} onRemove={() => setAction({ kind: 'deletePayment', item: p })} />)}</Section>
      <dl className="space-y-1 bg-slate-50 px-4 py-2 font-bold">
        <div className="flex justify-between"><dt>Total</dt><dd>{money(bill.totalCharges)}</dd></div>
        <div className="flex justify-between text-green-700"><dt>Paid</dt><dd>{money(bill.totalPaid)}</dd></div>
        <div className={`flex justify-between ${bill.outstanding > 0 ? 'text-red-600' : ''}`}><dt>Outstanding</dt><dd>{money(bill.outstanding)}</dd></div>
      </dl>
    </div>
    {action && <Dialog bill={bill} action={action} onClose={() => setAction(null)} onSaved={() => { setAction(null); onChanged(); }} />}
  </>);
}