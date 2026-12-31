import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../services/api';
import { useAction, useGet } from '../hooks/useApi';
import { useAuth } from '../store/auth';
import { toast } from '../store/toast';
import { shrinkImage } from './media';
import { Button, Card, Field, Input, Select, Textarea } from './ui';

export const isForeign = (nationality) => !!nationality?.trim() && !/^(india|indian)$/i.test(nationality.trim());

const HOTEL = [['name', 'Hotel / establishment name'], ['address', 'Complete hotel address'], ['state', 'State'], ['city', 'City / district'], ['pin', 'PIN code'], ['contact', 'Hotel contact number'], ['mobile', 'Hotel mobile number'], ['email', 'Hotel email address']];
const YN = ['Yes', 'No'];

// [key, label, type | options, extra]. `auto` = read-only value taken from the booking.
const SECTIONS = [
  { id: 'guest', title: '2. Foreign guest personal details', fields: [['fullName', 'Full name (exactly as in passport)', null, { wide: true }], ['dob', 'Date of birth', 'date'], ['gender', 'Gender', ['Male', 'Female', 'Other']], ['nationality', 'Nationality'], ['residenceCountry', 'Country of residence'], ['permanentAddress', 'Permanent residential address', 'area'], ['city', 'City'], ['state', 'State / province'], ['country', 'Country'], ['postalCode', 'Postal / ZIP code'], ['contactIndia', 'Contact number in India'], ['email', 'Email address']] },
  { id: 'passport', title: '3. Passport details', fields: [['number', 'Passport number'], ['issuingCountry', 'Passport issuing country'], ['placeOfIssue', 'Place of issue'], ['issueDate', 'Date of issue', 'date'], ['expiryDate', 'Passport expiry date', 'date']] },
  { id: 'visa', title: '4. Visa / OCI details', fields: [['number', 'Visa number / OCI card number'], ['type', 'Visa type', ['Tourist', 'Business', 'Employment', 'Student', 'Medical', 'Other']], ['authority', 'Visa issuing authority / country'], ['issueDate', 'Visa issue date', 'date'], ['expiryDate', 'Visa expiry date', 'date']] },
  { id: 'arrival', title: '5. Arrival details', fields: [['indiaDate', 'Date of arrival in India', 'date'], ['hotelArrivalDate', 'Date of arrival at hotel', 'date', { auto: true }], ['hotelArrivalTime', 'Time of arrival at hotel', 'time', { auto: true, hint: 'Filled at check-in' }], ['from', 'Arrived from (country / city)'], ['mode', 'Mode of arrival', ['Air', 'Road', 'Rail', 'Sea', 'Other']], ['transport', 'Flight / train / transport details'], ['purpose', 'Purpose of visit', ['Tourism', 'Business', 'Medical', 'Employment', 'Education', 'Other']], ['prevPlace', 'Previous place of stay'], ['prevHotel', 'Previous hotel / accommodation name'], ['prevAddress', 'Previous place address', 'area'], ['duration', 'Expected duration of stay', null, { auto: true }], ['expectedDeparture', 'Expected departure date', 'date', { auto: true }]] },
  { id: 'address', title: '6. Address / reference in India', note: 'Filled with the hotel address. Change it if the guest has another address in India.', fields: [['address', 'Address in India', 'area'], ['city', 'City'], ['state', 'State'], ['pin', 'PIN code'], ['contact', 'Contact number in India'], ['localContact', 'Local contact person']] },
  { id: 'departure', title: '7. Departure details', later: true, note: 'Complete at check-out.', fields: [['departureDate', 'Actual date of departure', 'date', { auto: true, hint: 'Filled at check-out' }], ['departureTime', 'Actual time of departure', 'time', { auto: true, hint: 'Filled at check-out' }], ['destination', 'Next destination'], ['address', 'Complete address of next destination', 'area'], ['city', 'City'], ['state', 'State'], ['country', 'Country'], ['contact', 'Contact number at next destination']] },
  { id: 'additional', title: '8. Additional information', fields: [['oci', 'Is the guest an OCI cardholder?', YN], ['family', 'Accompanied by family members?', YN], ['accompanying', 'Number of accompanying persons', 'number'], ['emName', 'Emergency contact name'], ['emRelation', 'Emergency contact relationship'], ['emNumber', 'Emergency contact number'], ['emCountry', 'Emergency contact country']] },
  { id: 'declaration', title: '9. Guest declaration', note: 'The guest signs the printed form.', fields: [['name', 'Guest full name'], ['date', 'Date', 'date'], ['place', 'Place']] },
  { id: 'office', title: '10. Hotel / front office use only', later: true, fields: [['bookingId', 'Booking / reservation ID', null, { auto: true }], ['room', 'Room number', null, { auto: true }], ['hotelArrivalDate', 'Guest check-in date', 'date', { auto: true }], ['hotelArrivalTime', 'Guest check-in time', 'time', { auto: true }], ['expectedDeparture', 'Guest check-out date', 'date', { auto: true }], ['passportVerified', 'Passport copy verified', YN], ['visaVerified', 'Visa / OCI copy verified', YN], ['photoCollected', 'Guest photograph collected', YN], ['signatureObtained', 'Guest arrival signature obtained', YN], ['formSubmitted', 'Form III submitted', YN], ['formDate', 'Form III submission date', 'date'], ['formTime', 'Form III submission time', 'time'], ['ackNumber', 'Government acknowledgement / reference no.'], ['depSubmitted', 'Departure information submitted', YN], ['depDate', 'Departure submission date', 'date'], ['depReference', 'Departure submission reference no.'], ['verifiedBy', 'Verified by (receptionist / manager)'], ['remarks', 'Remarks', 'area']] },
];
const DECLARATION = 'I hereby declare that the information and documents provided by me are true and correct to the best of my knowledge. I agree to provide the necessary particulars required under the applicable Indian immigration and foreigners regulations.';
const FILES = [['photo', 'Recent passport-size photograph', 'image/jpeg,image/png,image/webp'], ['passport', 'Passport bio-data page', 'image/jpeg,image/png,image/webp,application/pdf'], ['visa', 'Visa / OCI card copy', 'image/jpeg,image/png,image/webp,application/pdf']];

/** Same date rules the server enforces, so mistakes show before a booking is made. */
export function dateProblems(data, hotelArrivalDate) {
  const out = []; const { guest = {}, passport = {}, visa = {}, arrival = {} } = data;
  if (guest.dob && guest.dob > new Date().toISOString().slice(0, 10)) out.push('Date of birth cannot be in the future.');
  if (passport.issueDate && passport.expiryDate && passport.expiryDate <= passport.issueDate) out.push('Passport expiry must be after its issue date.');
  if (visa.issueDate && visa.expiryDate && visa.expiryDate <= visa.issueDate) out.push('Visa expiry must be after its issue date.');
  if (arrival.indiaDate && arrival.indiaDate > hotelArrivalDate) out.push('Arrival in India cannot be after arrival at the hotel.');
  return out;
}

export function uploadDocument(reservationId, slot, file) {
  return shrinkImage(file, slot === 'photo' ? 800 : 2000, 0.85).then((blob) => api.post(`/reservations/${reservationId}/form-iii/files/${slot}`, blob, { params: { name: file.name }, headers: { 'Content-Type': blob.type || file.type }, timeout: 60000 }));
}

/** The nine per-guest sections. `early` (new booking) hides departure and office use. */
export function FormIIIFields({ hotel, data, onChange, system, files = {}, onFile, onViewFile, early, readOnly }) {
  const canSetHotel = useAuth((s) => s.can)('property.edit');
  const set = (s, k, v) => onChange({ ...data, [s]: { ...data[s], [k]: v } });
  const warn = [['Passport', data.passport?.expiryDate], ['Visa', data.visa?.expiryDate]].filter(([, d]) => d && d < system.expectedDeparture).map(([n]) => `${n} expires before the expected departure date.`);
  const input = (s, [k, label, type, extra = {}]) => {
    const v = extra.auto ? system[k] || '' : data[s]?.[k] || '';
    const p = { value: v, disabled: extra.auto || readOnly, onChange: (e) => set(s, k, e.target.value), 'aria-label': label };
    return (<Field key={k} label={label} hint={extra.hint && !v ? extra.hint : undefined} className={extra.wide || type === 'area' ? 'sm:col-span-2' : ''}>
      {Array.isArray(type) ? <Select {...p}><option value="">Select…</option>{type.map((o) => <option key={o}>{o}</option>)}</Select> : type === 'area' ? <Textarea rows={2} maxLength={500} {...p} /> : <Input type={type || 'text'} min={type === 'number' ? 0 : undefined} maxLength={500} {...p} />}
    </Field>);
  };
  return (<div className="space-y-4">
    <Card title="1. Hotel / accommodation details" action={canSetHotel && !early && <Link to="/settings/property" className="text-xs font-semibold text-brand-700">Edit hotel details</Link>}>
      <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">{HOTEL.map(([k, l]) => <div key={k}><dt className="label">{l}</dt><dd className="font-semibold">{hotel?.[k] || '—'}</dd></div>)}</dl>
    </Card>
    {SECTIONS.filter((s) => !(early && s.later)).map((s) => (<Card key={s.id} title={s.title}>
      {s.note && <p className="mb-3 text-xs text-slate-500">{s.note}</p>}
      {s.id === 'declaration' && <p className="mb-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{DECLARATION}</p>}
      <div className="grid gap-4 sm:grid-cols-2">{s.fields.map((f) => input(s.id, f))}</div>
      {FILES.filter(([slot]) => ({ guest: 'photo', passport: 'passport', visa: 'visa' })[s.id] === slot).map(([slot, label, accept]) => (
        <Field key={slot} label={label} className="mt-4" hint={files[slot] ? `Selected: ${files[slot].originalName || files[slot].name}` : 'Not uploaded yet'}>
          <div className="flex flex-wrap items-center gap-3">
            {!readOnly && <input type="file" accept={accept} aria-label={label} className="text-sm" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) onFile(slot, file); }} />}
            {files[slot] && onViewFile && <Button type="button" size="sm" variant="secondary" onClick={() => onViewFile(slot)}>View</Button>}
          </div></Field>))}
    </Card>))}
    {warn.length > 0 && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="alert">{warn.join(' ')}</p>}
  </div>);
}

const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dmy = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split('-').reverse().join('/') : v);

/** Printable copy for the guest's signature. Call openPrintWindow() directly in the click so the pop-up is allowed. */
export const openPrintWindow = () => window.open('', '_blank');
export function writePrint(w, { hotel, data, system, photo }) {
  const table = (rows) => `<table>${rows.map(([l, v]) => `<tr><th>${esc(l)}</th><td>${esc(v)}</td></tr>`).join('')}</table>`;
  const sign = (label) => `<p class="sign">${label}: ______________________</p>`;
  const body = SECTIONS.map((s) => {
    const rows = s.fields.map(([k, label, type, extra = {}]) => { const v = extra.auto ? system[k] : data[s.id]?.[k]; return [label, type === 'date' ? dmy(v || '') : v || (type === YN ? 'Yes / No' : '')]; });
    return `<h2>SECTION ${esc(s.title.toUpperCase())}</h2>${s.id === 'declaration' ? `<p>${DECLARATION}</p>` : ''}${table(rows)}${s.id === 'declaration' ? sign('Guest signature') : ''}${s.id === 'departure' ? sign('Guest signature at departure') : ''}`;
  }).join('');
  w.document.write(`<!doctype html><title>Form III ${esc(system.bookingId)}</title><style>body{font:12px Arial,sans-serif;margin:16px;color:#000}h1{font-size:16px;text-align:center;margin:0}h2{font-size:12px;margin:14px 0 4px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:3px 6px;text-align:left;vertical-align:top}th{width:42%;font-weight:normal}tr{break-inside:avoid}.photo{float:right;width:100px;height:125px;border:1px solid #999;object-fit:cover;text-align:center;font-size:10px}.sign{margin-top:28px}</style>
    ${photo ? `<img class="photo" src="${photo}" alt="Guest photograph">` : '<div class="photo"><br><br><br>Photograph</div>'}
    <h1>FOREIGN GUEST REGISTRATION FORM<br>FORM III – EARLIER FORM C</h1><div style="clear:both"></div>
    <h2>SECTION 1. HOTEL / ACCOMMODATION DETAILS</h2>${table(HOTEL.map(([k, l]) => [l, hotel?.[k]]))}${body}`);
  w.document.close();
  setTimeout(() => { w.focus(); w.print(); }, 300);
}

/** Settings -> Property & rules: typed once, printed on every Form III. */
export function FormIIIHotelCard() {
  const st = useGet('/form-iii/hotel'); const edit = useAuth((s) => s.can)('property.edit');
  const [f, setF] = useState(null); const [run, busy] = useAction();
  useEffect(() => { if (st.data) setF(st.data); }, [st.data]);
  const save = async () => { try { await run(() => api.put('/property', { settings: { formIII: Object.fromEntries(HOTEL.map(([k]) => [k, f[k] || ''])) } })); toast.success('Form III hotel details saved'); st.reload(); } catch (e) { toast.error(e.message); } };
  return (<Card className="mt-4" title="Foreign guest form (Form III) – hotel details" action={edit && <Button size="sm" onClick={save} loading={busy} disabled={!f}>Save hotel details</Button>}>
    <p className="mb-3 text-xs text-slate-500">These fill Section 1 of every foreign guest form automatically. Please check them once.</p>
    {st.error ? <p className="text-sm text-red-600" role="alert">{st.error.message}</p> : f && <div className="grid gap-4 sm:grid-cols-2">{HOTEL.map(([k, l]) => <Field key={k} label={l}><Input value={f[k] || ''} maxLength={300} disabled={!edit} onChange={(e) => setF({ ...f, [k]: e.target.value })} aria-label={l} /></Field>)}</div>}
  </Card>);
}