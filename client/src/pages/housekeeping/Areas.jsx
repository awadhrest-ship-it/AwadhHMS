import { useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import api from '../../services/api';
import { useAction, useGet } from '../../hooks/useApi';
import { toast } from '../../store/toast';
import { Async, Badge, Button, Card, EmptyState, Field, Input, PageHeader, Select, Table } from '../../components/ui';
import { ConfirmDialog, Modal } from '../../components/feedback';
import { fmtDateTime } from '../../utils/format';

const CUSTOM = '__custom';
const TONE = { Assigned: 'amber', Completed: 'green', Cancelled: 'slate' };

/** Managers assign cleaning of places that are not rooms. */
export default function Areas() {
  const areas = useGet('/area-cleaning/areas'); const tasks = useGet('/area-cleaning/tasks');
  const [all, setAll] = useState(false); const staff = useGet('/area-cleaning/staff', { all: all ? 1 : undefined });
  const [area, setArea] = useState(''); const [userId, setUser] = useState(''); const [notes, setNotes] = useState('');
  const [edit, setEdit] = useState(null);       // { id?, name } : add when there is no id
  const [remove, setRemove] = useState(null); const [cancel, setCancel] = useState(null);
  const [run, busy] = useAction(); const [err, setErr] = useState('');
  const current = (areas.data || []).find((a) => a._id === area);
  const act = async (fn, message, after) => {
    setErr('');
    try { const r = await run(fn); toast.success(message); after?.(r); areas.reload(); tasks.reload(); staff.reload(); }
    catch (e) { setErr(e.message); toast.error(e.message); }
  };
  const savePlace = () => {
    if (edit.name.trim().length < 2) return;
    act(() => (edit.id ? api.patch(`/area-cleaning/areas/${edit.id}`, { name: edit.name }) : api.post('/area-cleaning/areas', { name: edit.name })),
      edit.id ? 'Place renamed' : 'Place added', (r) => { setArea(r.data.data._id); setEdit(null); });
  };
  const open = (fn) => { setErr(''); fn(); };
  return (<>
    <PageHeader title="Area cleaning" subtitle="Assign cleaning of places other than rooms" />
    <Card title="New cleaning job">
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <Field label="Place"><Select value={area} onChange={(e) => (e.target.value === CUSTOM ? open(() => setEdit({ name: '' })) : setArea(e.target.value))}>
            <option value="">Select a place…</option>
            {(areas.data || []).map((a) => <option key={a._id} value={a._id}>{a.name}</option>)}
            <option value={CUSTOM}>Custom… (add a new place)</option>
          </Select></Field>
          {current && <div className="mt-2 flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => open(() => setEdit({ id: current._id, name: current.name }))}><Pencil size={13} />Edit place</Button>
            <Button size="sm" variant="ghost" onClick={() => open(() => setRemove(current))}><Trash2 size={13} />Remove place</Button>
          </div>}
          {areas.error && <p className="mt-2 text-sm text-red-600" role="alert">The list of places could not be loaded. Refresh the page.</p>}
        </div>
        <div>
          <Field label="Assign to"><Select value={userId} onChange={(e) => setUser(e.target.value)}>
            <option value="">Select a person…</option>
            {(staff.data || []).map((u) => <option key={u._id} value={u._id}>{u.name} · {u.openTasks} open</option>)}
          </Select></Field>
          <label className="mt-2 flex items-center gap-2 text-xs text-slate-500"><input type="checkbox" checked={all} onChange={(e) => { setAll(e.target.checked); setUser(''); }} />Include other departments</label>
        </div>
        <Field label="Notes (optional)" className="md:col-span-2"><Input value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
      <Button className="mt-3" loading={busy} disabled={!current || !userId}
        onClick={() => act(() => api.post('/area-cleaning/tasks', { area, userId, notes: notes.trim() || undefined }), 'Job assigned', () => { setArea(''); setUser(''); setNotes(''); })}>Assign</Button>
    </Card>
    <div className="card mt-4">
      <Async state={tasks} empty={<EmptyState title="No area cleaning jobs yet" text="Choose a place and a person above." />}>
        {(rows) => <Table rows={rows} columns={[
          { header: 'Place', render: (t) => <><b>{t.areaName}</b>{t.notes && <><br /><span className="text-xs text-slate-500">{t.notes}</span></>}</> },
          { header: 'Assigned to', render: (t) => t.assignedToName },
          { header: 'Assigned by', render: (t) => <>{t.assignedByName}<br /><span className="text-xs text-slate-400">{fmtDateTime(t.createdAt)}</span></> },
          { header: 'Status', render: (t) => <Badge tone={TONE[t.status]}>{t.status}</Badge> },
          { header: '', render: (t) => t.status === 'Assigned' && <Button size="sm" variant="ghost" onClick={() => open(() => setCancel(t))}>Cancel job</Button> },
        ]} />}
      </Async>
    </div>
    <Modal open={!!edit} onClose={() => setEdit(null)} size="sm" title={edit?.id ? 'Edit place' : 'Add a place'}
      footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Cancel</Button><Button loading={busy} disabled={(edit?.name.trim().length || 0) < 2} onClick={savePlace}>{edit?.id ? 'Save' : 'Add place'}</Button></>}>
      <Field label="Name of the place"><Input autoFocus value={edit?.name || ''} maxLength={60} onChange={(e) => setEdit({ ...edit, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && !busy && savePlace()} /></Field>
      {err && <p className="mt-2 text-sm text-red-600" role="alert">{err}</p>}
    </Modal>
    {remove && <ConfirmDialog open danger onClose={() => setRemove(null)} busy={busy} error={err} title={`Remove ${remove.name}`} message="It leaves the dropdown. Past jobs stay in the history." confirmLabel="Remove place"
      onConfirm={() => act(() => api.delete(`/area-cleaning/areas/${remove._id}`), 'Place removed', () => { setArea(''); setRemove(null); })} />}
    {cancel && <ConfirmDialog open danger onClose={() => setCancel(null)} busy={busy} error={err} title={`Cancel cleaning of ${cancel.areaName}`} message={`${cancel.assignedToName} will be told.`} confirmLabel="Cancel job"
      onConfirm={() => act(() => api.post(`/area-cleaning/tasks/${cancel._id}/cancel`), 'Job cancelled', () => setCancel(null))} />}
  </>);
}