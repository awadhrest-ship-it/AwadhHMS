import { useState } from 'react';
import api, { apiError } from '../services/api';
import { Button, Card } from '../components/ui';
import { useGet } from '../hooks/useApi';

export default function Reports() {
  const list = useGet('/report-center');
  const [form, setForm] = useState({ key: '', from: '', to: '', column: '', value: '' });
  const [report, setReport] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);
  const items = list.data?.data || list.data || [];
  const params = () => Object.fromEntries(Object.entries({ from: form.from, to: form.to, column: form.value && form.column, value: form.column && form.value }).filter(([, v]) => v));
  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value, ...(k === 'key' ? { column: '', value: '' } : {}) }); if (k === 'key') setReport(null); setFile(null); setMessage(''); };
  const run = async (fn) => { setBusy(true); setMessage(''); try { await fn(); } catch (e) { setMessage(String(apiError(e)?.message || apiError(e))); } setBusy(false); };
  const view = (page = 1) => run(async () => { const r = await api.get(`/report-center/${form.key}`, { params: { ...params(), page } }); setReport(r.data.data); });
  const makePdf = () => run(async () => {
    const r = await api.get(`/report-center/${form.key}`, { params: { ...params(), format: 'pdf' }, responseType: 'blob' });
    setFile(new File([r.data], `${form.key}.pdf`, { type: 'application/pdf' }));
  });
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); };
  const share = () => run(async () => {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: file.name }).catch((e) => { if (e.name !== 'AbortError') throw e; }); return; }
    download();
    window.open(`https://wa.me/?text=${encodeURIComponent(`Awadh Palace report: ${report?.title || form.key}`)}`, '_blank', 'noopener');
    setMessage('The PDF was downloaded. Attach it in WhatsApp and send it yourself.');
  });
  const input = 'rounded border border-slate-300 bg-transparent p-2';
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Reports</h1>
      <div className="flex flex-wrap gap-2">
        <select aria-label="Report" className={`${input} w-full sm:w-auto max-w-full min-w-0`} value={form.key} onChange={set('key')}>
          <option value="">Choose a report</option>
          {items.map((i) => <option key={i.key} value={i.key}>{i.group}: {i.title}</option>)}
        </select>
        <input aria-label="From date" type="date" className={input} value={form.from} onChange={set('from')} />
        <input aria-label="To date" type="date" className={input} value={form.to} onChange={set('to')} />
        {report?.filterColumns?.length > 0 && <>
          <select aria-label="Filter column" className={input} value={form.column} onChange={set('column')}><option value="">Filter by…</option>{report.filterColumns.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}</select>
          <input aria-label="Filter value" placeholder="contains" className={input} value={form.value} onChange={set('value')} />
        </>}
        <Button disabled={!form.key || busy} onClick={() => view()}>{report ? 'Refresh' : 'View report'}</Button>
        <Button disabled={!form.key || busy} onClick={makePdf}>Create PDF</Button>
        {file && <><Button onClick={download}>Download PDF</Button><Button onClick={share}>Share via WhatsApp</Button></>}
      </div>
      <p role="status">{busy ? 'Working…' : message || (list.error ? 'Could not load the report list.' : '')}</p>
      {report && (
        <>
          <p className="text-sm">{report.title}, {report.period.from} to {report.period.to}. Generated {new Date(report.generatedAt).toLocaleString()}.</p>
          {!report.summary.length && !report.tables.length && <p>No records for this period.</p>}
          <dl className="grid gap-2 sm:grid-cols-3">{report.summary.map(([k, v]) => <Card key={k} className="p-3"><dt className="text-sm text-slate-500">{k}</dt><dd className="font-semibold">{String(v)}</dd></Card>)}</dl>
          {report.tables.map((t) => (
            <div key={t.title} className="overflow-x-auto">
              <h2 className="font-semibold">{t.title}</h2>
              <table className="w-full text-sm">
                <thead><tr>{t.columns.map((c) => <th key={c.key} className="p-2 text-left">{c.label}</th>)}</tr></thead>
                <tbody>{t.rows.map((r, i) => <tr key={i} className="border-t">{t.columns.map((c) => <td key={c.key} className="p-2">{String(r[c.key])}</td>)}</tr>)}</tbody>
              </table>
            </div>
          ))}
          {report.pages > 1 && <div className="flex items-center gap-2"><Button disabled={busy || report.page <= 1} onClick={() => view(report.page - 1)}>Previous</Button><span>Page {report.page} of {report.pages}</span><Button disabled={busy || report.page >= report.pages} onClick={() => view(report.page + 1)}>Next</Button></div>}
        </>
      )}
    </div>
  );
}
