import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, LogIn } from 'lucide-react';
import api, { apiError } from '../services/api';
import { useAction, useGet } from '../hooks/useApi';
import { toast } from '../store/toast';
import { Button, Card, Field, Input, PageHeader, Select, Spinner, TBC, Textarea } from '../components/ui';
import GuestPicker from '../components/GuestPicker';
import { addDaysISO, fmtHotelDate, money, stayRange, todayISO } from '../utils/format';

// hotel time (IST) in the format a datetime-local input uses
const hotelNow = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 16);
const READY = ['Available', 'Reserved', 'Vacant & Clean'];

/** A guest at the desk with no booking: one screen, one button. */
export default function WalkInCheckIn() {
  const nav = useNavigate(); const prop = useGet('/property'); const plans = useGet('/rate-plans'); const today = todayISO();
  const [guest, setGuest] = useState(null);
  const [at, setAt] = useState(hotelNow); const [checkOut, setCheckOut] = useState(() => addDaysISO(todayISO(), 1));
  const [adults, setAdults] = useState(1); const [children, setChildren] = useState(0); const [extraBed, setExtraBed] = useState(false);
  const [roomId, setRoomId] = useState(''); const [ratePlan, setRatePlan] = useState(''); const [requests, setRequests] = useState('');
  const [docType, setDocType] = useState(''); const [docNo, setDocNo] = useState(''); const [idOk, setIdOk] = useState(false);
  const [paid, setPaid] = useState(''); const [method, setMethod] = useState('');
  const [avail, setAvail] = useState({ loading: true, rooms: [], free: {}, error: '' }); const [tries, setTries] = useState(0);
  const [quote, setQuote] = useState({ data: null, error: '' }); const [others, setOthers] = useState([]); const [extraOk, setExtraOk] = useState(false);
  const [err, setErr] = useState(''); const [run, busy] = useAction();
  const nights = Math.round((new Date(checkOut) - new Date(today)) / 864e5);
  const datesOk = nights >= 1;

  useEffect(() => {
    if (!datesOk) return undefined;
    let live = true; setAvail((a) => ({ ...a, loading: true, error: '' }));
    const params = { checkIn: today, checkOut };
    Promise.all([api.get('/rooms/availability', { params }), api.get('/rooms/category-availability', { params })])
      .then(([r, c]) => live && setAvail({ loading: false, error: '', rooms: r.data.data.filter((x) => READY.includes(x.status)), free: Object.fromEntries(c.data.data.map((x) => [x._id, x.free])) }))
      .catch((e) => live && setAvail({ loading: false, rooms: [], free: {}, error: apiError(e).message }));
    return () => { live = false; };
  }, [today, checkOut, datesOk, tries]);

  // Does this guest already have a booking or a room? Stops the same person being billed twice.
  useEffect(() => {
    setOthers([]); setExtraOk(false);
    if (!guest) return undefined;
    let live = true;
    api.get('/reservations', { params: { guest: guest._id, status: 'Pending,Confirmed,Checked In' } }).then((r) => live && setOthers(r.data.data)).catch(() => {});
    return () => { live = false; };
  }, [guest]);

  const sellable = (r) => (avail.free[r.category?._id] || 0) > 0;
  const room = avail.rooms.find((r) => r._id === roomId && sellable(r));
  const capacity = room?.category?.capacity || 0;
  const tooMany = !!room && Number(adults) + Number(children) > capacity + (extraBed ? 1 : 0);

  useEffect(() => {
    setQuote({ data: null, error: '' });
    if (!room || !datesOk || Number(adults) < 1) return undefined;
    let live = true;
    api.post('/rate-plans/quote', { categoryId: room.category._id, ratePlanId: ratePlan || null, checkIn: today, checkOut, adults: Number(adults), children: Number(children), extraBed, clientName: guest?.corporate?.name || guest?.travelAgent?.name, source: 'Walk-in' })
      .then((r) => live && setQuote({ data: r.data.data, error: '' }))
      .catch((e) => live && setQuote({ data: null, error: apiError(e).message }));
    return () => { live = false; };
  }, [room?._id, ratePlan, adults, children, extraBed, checkOut, guest, datesOk]); // eslint-disable-line react-hooks/exhaustive-deps

  const due = others.filter((r) => r.status !== 'Checked In' && r.checkIn.slice(0, 10) <= today && r.checkOut.slice(0, 10) > today);
  const inHouse = others.filter((r) => r.status === 'Checked In');
  const later = others.filter((r) => r.status !== 'Checked In' && r.checkIn.slice(0, 10) > today && r.checkIn.slice(0, 10) < checkOut);
  const methods = prop.data?.settings?.paymentMethods || []; const payMethod = method || methods[0] || '';

  const missing = !guest ? 'Choose the guest' : guest.blacklist ? 'This guest is blacklisted' : !datesOk ? 'Check-out must be after today' : !room ? 'Choose a room'
    : Number(adults) < 1 ? 'At least one adult is needed' : tooMany ? 'Too many guests for this room' : !at ? 'Enter the check-in time'
      : due.length && !extraOk ? 'Confirm the existing booking above' : !idOk ? 'Verify the guest’s identity' : !quote.data ? 'Waiting for the price' : '';

  const submit = async () => {
    setErr('');
    try {
      const r = await run(() => api.post('/reservations/walk-in', {
        guest: guest._id, room: room._id, checkOut, adults: Number(adults), children: Number(children), extraBed, ratePlan: ratePlan || null, specialRequests: requests,
        advanceAmount: Number(paid) || 0, advanceMethod: Number(paid) > 0 ? payMethod : undefined, idVerified: idOk, checkedInAt: `${at}:00+05:30`,
        document: docType ? { type: docType, number: docNo } : undefined,
      }));
      toast.success(`Checked in to room ${room.roomNumber}`); nav(`/reservations/${r.data.data._id}`);
    } catch (e) { setErr(e.message); setTries((n) => n + 1); }
  };
  const bookingLink = (r) => <Link key={r._id} className="font-semibold underline" to={`/check-in?res=${r._id}`}>{r.reservationNumber} ({stayRange(r.checkIn, r.checkOut)})</Link>;

  return (<>
    <PageHeader title="Walk-in check-in" subtitle="For a guest with no booking. Saving creates the stay and checks them in together."
      back={<Link to="/check-in" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-brand-700"><ArrowLeft size={15} />Check-in</Link>} />
    <div className="grid items-start gap-4 lg:grid-cols-[1.6fr_1fr]">
      <div className="space-y-4">
        <Card title="Guest">
          <GuestPicker value={guest} onChange={setGuest} />
          {guest?.blacklist && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">This guest is blacklisted and cannot be checked in.</p>}
          {due.length > 0 && <div className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="alert">
            <p>This guest already has a booking for today: {due.map(bookingLink)}. Open it to check them in.</p>
            <label className="mt-2 flex items-start gap-2"><input type="checkbox" className="mt-1" checked={extraOk} onChange={(e) => setExtraOk(e.target.checked)} />This walk-in is for an additional room</label></div>}
          {inHouse.length > 0 && <p className="mt-3 rounded-lg bg-brand-50 p-3 text-sm text-brand-800">Already staying in {inHouse.map((r) => `room ${r.room?.roomNumber}`).join(', ')}. Continuing adds another room.</p>}
          {later.length > 0 && <p className="mt-3 rounded-lg bg-brand-50 p-3 text-sm text-brand-800">Also has an upcoming booking inside these dates: {later.map((r) => r.reservationNumber).join(', ')}.</p>}
        </Card>

        <Card title="Stay and room">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Check-in date and time" required><Input type="datetime-local" min={`${today}T00:00`} max={hotelNow()} value={at} onChange={(e) => setAt(e.target.value)} /></Field>
            <Field label="Check-out" required error={!datesOk ? 'Check-out must be after today' : ''} hint={datesOk ? `${nights} night${nights > 1 ? 's' : ''}` : ''}><Input type="date" min={addDaysISO(today, 1)} value={checkOut} onChange={(e) => setCheckOut(e.target.value)} /></Field>
            <Field label="Adults" required><Input type="number" min="1" value={adults} onChange={(e) => setAdults(e.target.value)} /></Field>
            <Field label="Children"><Input type="number" min="0" value={children} onChange={(e) => setChildren(e.target.value)} /></Field>
            <Field label="Room" required className="sm:col-span-2" error={avail.error} hint="Only clean, free rooms are listed.">
              <Select value={room ? roomId : ''} onChange={(e) => setRoomId(e.target.value)} disabled={avail.loading}>
                <option value="">{avail.loading ? 'Loading rooms…' : avail.rooms.length ? 'Select a room…' : 'No room is ready for these dates'}</option>
                {avail.rooms.map((r) => <option key={r._id} value={r._id} disabled={!sellable(r)}>{r.roomNumber} · {r.category?.name} · sleeps {r.category?.capacity} · {money(r.category?.basePrice)}{sellable(r) ? '' : ' · held for bookings'}</option>)}
              </Select></Field>
            <Field label="Extra bed" hint={room ? `${money(room.category.extraBedCharge)} / night` : ''}><Select value={extraBed ? 'yes' : 'no'} onChange={(e) => setExtraBed(e.target.value === 'yes')}><option value="no">No</option><option value="yes">Yes</option></Select></Field>
            <Field label="Rate plan"><Select value={ratePlan} onChange={(e) => setRatePlan(e.target.value)}><option value="">Standard (base price)</option>{(plans.data || []).filter((p) => p.active).map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}</Select></Field>
            <Field label="Special requests" className="sm:col-span-2"><Textarea rows={2} value={requests} onChange={(e) => setRequests(e.target.value)} /></Field>
          </div>
          {tooMany && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900" role="alert">This room sleeps {capacity}. Add an extra bed or choose a larger room.</p>}
        </Card>

        <Card title="Identity">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="ID document type" hint="Accepted types TBC"><Select value={docType} onChange={(e) => setDocType(e.target.value)}><option value="">Not recording now</option>{(prop.data?.settings?.identityDocumentTypes || []).map((t) => <option key={t}>{t}</option>)}</Select></Field>
            {docType && <Field label="Document number (or last digits)"><Input value={docNo} onChange={(e) => setDocNo(e.target.value)} /></Field>}
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={idOk} onChange={(e) => setIdOk(e.target.checked)} />I have verified the guest’s identity and details</label>
        </Card>
      </div>

      <Card title="Bill and payment" className="lg:sticky lg:top-20">
        {quote.data ? <dl className="space-y-1.5 text-sm">
          <p className="font-semibold">Room {room?.roomNumber} · {fmtHotelDate(today)} → {fmtHotelDate(checkOut)}</p>
          <div className="flex justify-between"><dt>{nights} night{nights > 1 ? 's' : ''} × {money(quote.data.nightlyRate)}</dt><dd>{money(quote.data.subtotal - quote.data.extraBedAmount)}</dd></div>
          {quote.data.extraBedAmount > 0 && <div className="flex justify-between"><dt>Extra bed</dt><dd>{money(quote.data.extraBedAmount)}</dd></div>}
          <div className="flex justify-between"><dt>Taxes {quote.data.taxTBC && <TBC />}</dt><dd>{money(quote.data.taxAmount)}</dd></div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-extrabold"><dt>Total</dt><dd>{money(quote.data.total)}</dd></div>
        </dl> : quote.error ? <p className="text-sm text-red-600" role="alert">{quote.error}</p> : room && datesOk ? <Spinner /> : <p className="text-sm text-slate-500">Choose a room to see the price.</p>}
        <div className="mt-4 space-y-3">
          <Field label="Payment collected now" hint="Optional. The rest stays on the bill."><Input type="number" min="0" value={paid} onChange={(e) => setPaid(e.target.value)} placeholder="0" /></Field>
          {Number(paid) > 0 && <Field label="Payment method"><Select value={payMethod} onChange={(e) => setMethod(e.target.value)}>{methods.map((m) => <option key={m}>{m}</option>)}</Select></Field>}
        </div>
        {err && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{err}</p>}
        <Button className="mt-4 w-full justify-center" onClick={submit} loading={busy} disabled={!!missing}><LogIn size={15} />Check in</Button>
        {missing && <p className="mt-2 text-center text-xs text-slate-500">{missing}</p>}
      </Card>
    </div>
  </>);
}