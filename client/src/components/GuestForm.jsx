import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAction, useGet } from '../hooks/useApi';
import { useAuth } from '../store/auth';
import { toast } from '../store/toast';
import { Button, Field, Input, Select, Switch, Textarea } from './ui';
import { Modal } from './feedback';
import { DynForm, Modal as FormModal } from '../pages/phase14/kit';
import { partyFields, fixContacts } from '../pages/phase14/partyFields';

const ADD_NEW = '__add_new__';

/** The same "New account" form as Corporate sales -> Accounts, opened on top of the guest form. */
function NewCompany({ onClose, onCreated }) {
  const [run, busy] = useAction();
  const submit = async (b) => { const r = await run(() => api.post('/sales/accounts', fixContacts(b))); toast.success('Company added'); onCreated(r.data.data); };
  return createPortal(<FormModal wide title="New account" onClose={onClose}><DynForm fields={partyFields(false)} busy={busy} onCancel={onClose} onSubmit={submit} /></FormModal>, document.body);
}

/** Create / edit a guest. Duplicate (configurable repeat-guest rule, TBC) returns 409 with the existing guest. */
export default function GuestForm({ guest, onClose, onSaved }) {
  const prop = useGet('/property');
  const canAddCompany = useAuth((s) => s.can)('sales.account.manage');
  const companies = useGet('/guests/companies'); const [adding, setAdding] = useState(false);
  const [f, setF] = useState({
    firstName: guest?.firstName || '', lastName: guest?.lastName || '', phone: guest?.phone || '', email: guest?.email || '', address: guest?.address || '',
    title: guest?.title || '', city: guest?.city || '', nationality: guest?.nationality || 'India', gstin: guest?.gstin || '',
    corpName: guest?.corporate?.name || '', corpDesig: guest?.corporate?.designation || '', agentName: guest?.travelAgent?.name || '',
    preferences: (guest?.preferences || []).join(', '), vip: !!guest?.vip, blacklist: !!guest?.blacklist, blacklistReason: guest?.blacklistReason || '',
    marketingConsent: !!guest?.marketingConsent, whatsapp: !!guest?.communicationPreferences?.whatsapp, sms: !!guest?.communicationPreferences?.sms, emailPref: !!guest?.communicationPreferences?.email, notes: guest?.notes || '',
  });
  const [run, busy] = useAction(); const [errs, setErrs] = useState({}); const [dups, setDups] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (force) => {
    setErrs({}); setDups(null);
    const body = { firstName: f.firstName.trim(), lastName: f.lastName.trim(), phone: f.phone.trim(), email: f.email.trim(), address: f.address,
      title: f.title, city: f.city.trim(), nationality: f.nationality.trim(), gstin: f.gstin.trim().toUpperCase(),
      // Editing a guest who had a company: always send it, so choosing "No company" really clears it.
      corporate: f.corpName || f.corpDesig || guest?.corporate?.name || guest?.corporate?.designation ? { name: f.corpName, designation: f.corpDesig, contactNote: guest?.corporate?.contactNote || undefined } : undefined, travelAgent: f.agentName ? { name: f.agentName } : undefined,
      preferences: f.preferences.split(',').map((x) => x.trim()).filter(Boolean), vip: f.vip, blacklist: f.blacklist, blacklistReason: f.blacklist ? f.blacklistReason : '',
      marketingConsent: f.marketingConsent, communicationPreferences: { whatsapp: f.whatsapp, sms: f.sms, email: f.emailPref }, notes: f.notes };
    try {
      const r = guest ? await run(() => api.put(`/guests/${guest._id}`, body)) : await run(() => api.post(`/guests${force ? '?force=true' : ''}`, body));
      toast.success(guest ? 'Guest updated' : 'Guest created'); onSaved(r.data.data);
    } catch (e) { if (e.status === 409 && e.details) setDups(e.details); else setErrs({ ...e.fields, _: e.message }); }
  };
  const list = companies.data || [];
  const pickCompany = (e) => (e.target.value === ADD_NEW ? setAdding(true) : setF({ ...f, corpName: e.target.value }));
  return (<>
    <Modal open onClose={() => !adding && onClose()} size="lg" title={guest ? `Edit ${guest.firstName}` : 'New guest'} footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={() => save(false)} loading={busy} disabled={!f.firstName || !f.phone}>{guest ? 'Save changes' : 'Create guest'}</Button></>}>
      {dups && <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm" role="alert"><p className="font-semibold text-amber-900">This looks like a returning guest</p>
        <ul className="mt-1 space-y-1">{dups.map((d) => <li key={d.id}><Link className="font-semibold text-brand-700 underline" to={`/guests/${d.id}`} onClick={onClose}>{d.name}</Link> <span className="text-slate-500">· {d.guestId} · {d.phone}</span></li>)}</ul>
        <div className="mt-3 flex gap-2"><Button size="sm" variant="secondary" onClick={() => save(true)}>Create anyway</Button></div></div>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Title"><Select value={f.title} onChange={set('title')}><option value="">None</option>{['Mr.', 'Mrs.', 'Ms.', 'Dr.'].map((t) => <option key={t}>{t}</option>)}</Select></Field><Field label="Nationality"><Input value={f.nationality} onChange={set('nationality')} /></Field>
        <Field label="First name" required error={errs.firstName}><Input value={f.firstName} onChange={set('firstName')} error={errs.firstName} autoFocus /></Field>
        <Field label="Last name"><Input value={f.lastName} onChange={set('lastName')} /></Field>
        <Field label="Phone" required error={errs.phone}><Input inputMode="tel" value={f.phone} onChange={set('phone')} error={errs.phone} /></Field>
        <Field label="Email" error={errs.email}><Input type="email" value={f.email} onChange={set('email')} error={errs.email} /></Field>
        <Field label="Address" className="sm:col-span-2"><Input value={f.address} onChange={set('address')} /></Field>
        <Field label="City"><Input value={f.city} onChange={set('city')} /></Field><Field label="GSTIN" error={errs.gstin}><Input value={f.gstin} maxLength={20} onChange={set('gstin')} /></Field>
        <Field label="Company (corporate account)" error={companies.error && 'Could not load the company list'} hint={canAddCompany ? undefined : 'Not listed? Ask your Front Office Manager to add it.'}>
          <Select value={f.corpName} onChange={pickCompany}>
            <option value="">No company</option>
            {f.corpName && !list.some((c) => c.name === f.corpName) && <option value={f.corpName}>{f.corpName}{companies.data ? ' (not in corporate module)' : ''}</option>}
            {list.map((c) => <option key={c._id} value={c.name}>{c.name}{c.status === 'On Hold' ? ' (on hold)' : ''}</option>)}
            {canAddCompany && <option value={ADD_NEW}>+ Add new company…</option>}
          </Select>
        </Field><Field label="Designation"><Input value={f.corpDesig} onChange={set('corpDesig')} /></Field>
        <Field label="Travel agent (agent profile)" className="sm:col-span-2"><Input value={f.agentName} onChange={set('agentName')} /></Field>
        <Field label="Preferences" hint="Comma separated, e.g. Ground floor, Extra pillows" className="sm:col-span-2"><Input value={f.preferences} onChange={set('preferences')} /></Field>
        <div className="space-y-3 sm:col-span-2"><div className="flex flex-wrap gap-x-8 gap-y-3"><Switch checked={f.vip} onChange={(v) => setF({ ...f, vip: v })} label="VIP" /><Switch checked={f.marketingConsent} onChange={(v) => setF({ ...f, marketingConsent: v })} label="Marketing consent" /></div>
          {f.marketingConsent && <div className="flex flex-wrap gap-x-6 gap-y-2 rounded-lg bg-slate-50 p-3"><span className="text-xs text-slate-500">Preferred channels (data only — the system does not send messages):</span><Switch checked={f.whatsapp} onChange={(v) => setF({ ...f, whatsapp: v })} label="WhatsApp" /><Switch checked={f.sms} onChange={(v) => setF({ ...f, sms: v })} label="SMS" /><Switch checked={f.emailPref} onChange={(v) => setF({ ...f, emailPref: v })} label="Email" /></div>}
          <Switch checked={f.blacklist} onChange={(v) => setF({ ...f, blacklist: v })} label="Blacklisted (cannot be booked)" />{f.blacklist && <Field label="Blacklist reason"><Input value={f.blacklistReason} onChange={set('blacklistReason')} /></Field>}</div>
        <Field label="Notes" className="sm:col-span-2"><Textarea value={f.notes} onChange={set('notes')} /></Field>
      </div>
      {errs._ && !dups && <p className="mt-3 text-sm text-red-600" role="alert">{errs._}</p>}
    </Modal>
    {adding && <NewCompany onClose={() => setAdding(false)} onCreated={(c) => { setAdding(false); setF((s) => ({ ...s, corpName: c.name })); companies.reload(); }} />}
  </>);
}