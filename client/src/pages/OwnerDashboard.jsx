import { useGet } from '../hooks/useApi';
import { Async, Button, Card } from '../components/ui';
import { money } from '../utils/format';
import { Link } from 'react-router-dom';

export default function OwnerDashboard() {
  const q = useGet('/owner-dashboard');
  return (
    <Async state={q}>{(res) => {
      const d = res?.data || res;
      const att = d.attendance.map((a) => `${a._id} ${a.count}`).join(', ') || 'Not marked';
      const items = [
        ['Today’s revenue', money(d.todayRevenue), '/finance'], ['Monthly revenue', money(d.monthlyRevenue), '/finance'],
        ['Occupancy', `${d.occupancy.percent}% (${d.occupancy.occupied}/${d.occupancy.sellable})`, '/rooms'], ['Available rooms', d.availableRooms, '/rooms'],
        ['Arrivals', d.arrivals.length, '/reservations'], ['Departures', d.departures.length, '/reservations'],
        ['Restaurant sales', money(d.restaurantSales), '/restaurant'], ['Bar sales', money(d.barSales), '/bar'],
        ['Expenses today', money(d.expenses), '/finance'], ['Pending payments', money((d.pendingPayments.guestFolioMinor + d.pendingPayments.restaurantBillsMinor + d.pendingPayments.receivablesMinor) / 100), '/finance'],
        ['Open complaints', d.complaints.length, '/complaints'], ['Maintenance issues', d.maintenance.length, '/maintenance'],
        ['Low-stock items', d.lowStock.length, '/inventory'], ['Staff attendance', att, '/staff'],
        ['Cash mismatch', `Short ${money(d.cashMismatch.shortageMinor / 100)}, excess ${money(d.cashMismatch.excessMinor / 100)}`, '/finance'],
      ];
      const stay = (r) => `${r.guest?.firstName || ''} ${r.guest?.lastName || ''}, room ${r.room?.roomNumber || 'unassigned'}, ${r.status}`;
      const lists = [
        ['Today’s arrivals', d.arrivals.map(stay), '/reservations'], ['Today’s departures', d.departures.map(stay), '/reservations'],
        ['Complaints', d.complaints.map((c) => `${c.complaintNumber}: ${c.description} (${c.status})`), '/complaints'],
        ['Maintenance', d.maintenance.map((m) => `${m.location || m.category}: ${m.description || m.category} (${m.status})`), '/maintenance'],
        ['Low stock', d.lowStock.map((l) => `${l.item.name}${l.department ? `, ${l.department}` : ''}`), '/inventory'],
      ];
      const departments = (Array.isArray(d.monthByDepartment) ? d.monthByDepartment : Object.entries(d.monthByDepartment || {}).map(([department, v]) => ({ department, ...v })))
        .map((x) => ({ name: x.department || x.name, value: x.netCollections ?? x.net ?? x.total ?? 0 }));
      const largest = Math.max(1, ...departments.map((x) => x.value));
      return (
        <div className="space-y-4">
          <div className="flex items-center justify-between"><h1 className="text-xl font-semibold">Owner Dashboard, {d.date}</h1><Button onClick={() => q.reload()}>Refresh</Button></div>
          <p className="text-sm text-slate-500">{d.basisNote} Updated {new Date(d.generatedAt).toLocaleTimeString()}.</p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {items.map(([label, value, to]) => <Link key={label} to={to}><Card className="p-4"><div className="text-sm text-slate-500">{label}</div><div className="text-lg font-semibold">{value}</div></Card></Link>)}
          </div>
          {departments.length > 0 && (
            <Card className="p-4">
              <h2 className="font-semibold">This month by department (money received)</h2>
              {departments.map((x) => (
                <div key={x.name} className="mt-2 text-sm">
                  <div className="flex justify-between"><span>{x.name}</span><span>{money(x.value)}</span></div>
                  <div className="h-2 rounded bg-amber-600" style={{ width: `${Math.max(0, (x.value / largest) * 100)}%` }} />
                </div>
              ))}
            </Card>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {lists.map(([title, rows, to]) => (
              <Card key={title} className="p-4">
                <h2 className="font-semibold"><Link to={to}>{title}</Link></h2>
                {rows.length ? <ul className="text-sm">{rows.slice(0, 5).map((text, i) => <li key={i} className="border-t py-1">{text}</li>)}</ul> : <p className="text-sm text-slate-500">Nothing to show.</p>}
                {rows.length > 5 && <Link className="text-sm underline" to={to}>View all {rows.length}</Link>}
              </Card>
            ))}
          </div>
        </div>
      );
    }}</Async>
  );
}
