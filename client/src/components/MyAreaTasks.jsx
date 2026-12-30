import api from '../services/api';
import { useAction, useGet } from '../hooks/useApi';
import { toast } from '../store/toast';
import { Badge, Button, Card } from './ui';
import { fmtDateTime } from '../utils/format';

/** The cleaner's area jobs (to do or finished), shown above the room tasks. */
export default function MyAreaTasks({ tab }) {
  const finished = tab === 'done';
  const st = useGet('/area-cleaning/my-tasks', { status: finished ? 'done' : undefined }, [tab]); const [run, busy] = useAction();
  const done = async (t) => {
    try { await run(() => api.post(`/area-cleaning/my-tasks/${t._id}/complete`)); toast.success(`${t.areaName} marked done`); }
    catch (e) { toast.error(e.message); }
    st.reload();
  };
  if (st.error) return <p className="mb-4 text-sm text-red-600" role="alert">Your area jobs could not be loaded. Refresh the page.</p>;
  if (!st.data?.length) return null;
  return (
    <Card title={finished ? 'Other areas: finished' : 'Other areas to clean'} className="mb-4">
      <ul className="divide-y divide-slate-100">{st.data.map((t) => (
        <li key={t._id} className="flex items-center justify-between gap-3 py-2">
          <div><b className="text-sm">{t.areaName}</b><p className="text-xs text-slate-500">{t.notes ? `${t.notes} · ` : ''}from {t.assignedByName}</p></div>
          {!finished ? <Button size="sm" loading={busy} onClick={() => done(t)}>Mark done</Button>
            : <div className="text-right"><Badge tone={t.status === 'Completed' ? 'green' : 'slate'}>{t.status}</Badge><p className="mt-1 text-xs text-slate-400">{fmtDateTime(t.completedAt || t.cancelledAt)}</p></div>}
        </li>))}</ul>
    </Card>
  );
}