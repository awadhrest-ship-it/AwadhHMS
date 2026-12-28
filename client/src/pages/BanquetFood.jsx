import { useState } from 'react';
import api, { apiError } from '../services/api';
import { Button } from '../components/ui';
import { useGet } from '../hooks/useApi';

const rowsOf = (q) => { const d = q.data?.data ?? q.data; return Array.isArray(d) ? d : d?.items || d?.rows || []; };

export default function BanquetFood() {
  const bookings = useGet('/banquet/bookings');
  const menu = useGet('/restaurant/menu/items');
  const [booking, setBooking] = useState('');
  const [dishes, setDishes] = useState([{ menuItem: '', portions: '' }]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const change = (i, k, v) => setDishes(dishes.map((d, n) => (n === i ? { ...d, [k]: v } : d)));
  const ready = booking && dishes.every((d) => d.menuItem && Number(d.portions) > 0);
  const submit = async () => {
    setBusy(true); setMessage('');
    try {
      const r = await api.post(`/banquet-consumption/${booking}`, { dishes: dishes.map((d) => ({ ...d, portions: Number(d.portions) })) });
      setMessage(r.data.data?.replayed ? 'Stock was already deducted for this booking. Nothing changed.' : 'Kitchen stock deducted.');
    } catch (e) { setMessage(String(apiError(e)?.message || apiError(e))); }
    setBusy(false);
  };
  const input = 'rounded border border-slate-300 bg-transparent p-2';
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Banquet Food Stock</h1>
      <p className="text-sm text-slate-500">Deducts recipe ingredients for an event. This can be done once per booking, so check the portions first.</p>
      {(bookings.error || menu.error) && <p role="alert">Could not load bookings or the menu.</p>}
      <select aria-label="Booking" className={`${input} w-full`} value={booking} onChange={(e) => { setBooking(e.target.value); setMessage(''); }}>
        <option value="">Choose a booking</option>
        {rowsOf(bookings).map((b) => <option key={b._id} value={b._id}>{b.bookingNumber} ({b.status})</option>)}
      </select>
      {dishes.map((d, i) => (
        <div key={i} className="flex gap-2">
          <select aria-label="Dish" className={`${input} min-w-0 flex-1`} value={d.menuItem} onChange={(e) => change(i, 'menuItem', e.target.value)}>
            <option value="">Choose a dish</option>
            {rowsOf(menu).map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
          </select>
          <input aria-label="Portions" type="number" min="1" placeholder="Portions" className={`${input} w-28`} value={d.portions} onChange={(e) => change(i, 'portions', e.target.value)} />
        </div>
      ))}
      <div className="flex gap-2">
        <Button onClick={() => setDishes([...dishes, { menuItem: '', portions: '' }])}>Add dish</Button>
        <Button disabled={!ready || busy} onClick={submit}>Deduct stock</Button>
      </div>
      <p role="status">{message}</p>
    </div>
  );
}
