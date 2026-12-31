import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft, Printer } from 'lucide-react';
import api, { apiError } from '../services/api';
import { useAction, useGet } from '../hooks/useApi';
import { useAuth } from '../store/auth';
import { toast } from '../store/toast';
import { Async, Button, PageHeader } from '../components/ui';
import { FormIIIFields, openPrintWindow, uploadDocument, writePrint } from '../components/formIII';

const fileBlob = (id, slot) => api.get(`/reservations/${id}/form-iii/files/${slot}`, { responseType: 'blob' }).then((r) => r.data);

export default function FormIIIPage() {
  const { id } = useParams(); const draft = useLocation().state?.draft; const can = useAuth((s) => s.can);
  const st = useGet(`/reservations/${id}/form-iii`);
  const [data, setData] = useState(null); const [files, setFiles] = useState({}); const [err, setErr] = useState(''); const [run, busy] = useAction();
  // load once; later reloads (after uploads) must not wipe what is being typed
  useEffect(() => { if (st.data && !data) { setData(draft || st.data.data); setFiles(st.data.files); } }, [st.data]); // eslint-disable-line react-hooks/exhaustive-deps

  return <Async state={st} isEmpty={() => false}>{(v) => {
    if (!data) return null;
    const readOnly = v.status === 'Cancelled' || !['reservations.create', 'reservations.edit', 'reservations.checkin', 'reservations.checkout'].some(can);
    const save = async () => { setErr(''); try { const r = await run(() => api.put(`/reservations/${id}/form-iii`, { data })); setData(r.data.data.data); toast.success('Form III saved'); st.reload(); } catch (e) { setErr(e.message); } };
    const onFile = async (slot, file) => { setErr(''); try { const r = await uploadDocument(id, slot, file); setFiles((f) => ({ ...f, [slot]: r.data.data })); if (slot === 'photo') setData((d) => ({ ...d, office: { ...d.office, photoCollected: 'Yes' } })); toast.success('Document uploaded'); } catch (e) { setErr(apiError(e).message); } };
    const onViewFile = async (slot) => { const w = window.open('', '_blank'); try { const url = URL.createObjectURL(await fileBlob(id, slot)); if (w) w.location = url; else toast.error('Allow pop-ups to view the file'); } catch { w?.close(); toast.error('Could not open the file'); } };
    const print = async () => {
      const w = openPrintWindow(); if (!w) { toast.error('Allow pop-ups to print the form'); return; }
      let photo = '';
      if (files.photo) { try { const blob = await fileBlob(id, 'photo'); photo = await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); }); } catch { /* print without it */ } }
      writePrint(w, { hotel: v.hotel, data, system: v.system, photo });
    };
    return (<div className="mx-auto max-w-3xl">
      <PageHeader title="Form III – foreign guest" subtitle={`${v.reservation.guestName} · ${v.reservation.reservationNumber} (earlier Form C)`}
        back={<Link to={`/reservations/${id}`} className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-slate-500 hover:text-brand-700"><ArrowLeft size={15} />Reservation</Link>}
        actions={<><Button variant="secondary" onClick={print}><Printer size={14} />Print for signature</Button>{!readOnly && <Button onClick={save} loading={busy}>Save form</Button>}</>} />
      {v.reused && <p className="mb-4 rounded-lg bg-brand-50 p-3 text-sm text-brand-800">Filled from this guest’s previous stay. Check the passport and visa against the originals.</p>}
      <FormIIIFields hotel={v.hotel} data={data} onChange={setData} system={v.system} files={files} onFile={onFile} onViewFile={onViewFile} readOnly={readOnly} />
      {err && <p className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{err}</p>}
      {!readOnly && <div className="mt-4 flex justify-end" style={{ paddingBottom: 'var(--safe-bottom)' }}><Button onClick={save} loading={busy}>Save form</Button></div>}
    </div>);
  }}</Async>;
}