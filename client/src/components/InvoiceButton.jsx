import { Printer } from 'lucide-react';
import api from '../services/api';
import { useAction } from '../hooks/useApi';
import { toast } from '../store/toast';
import { Button } from './ui';

/** Opens the invoice PDF in a new tab (to print); downloads it if the browser blocks the tab. */
export default function InvoiceButton({ folioId, label = 'Print invoice', variant = 'secondary' }) {
  const [run, busy] = useAction();
  const go = async () => {
    const tab = window.open('', '_blank');
    try {
      const r = await run(() => api.get(`/bills/${folioId}/invoice`, { responseType: 'blob' }));
      const url = URL.createObjectURL(r.data);
      if (tab) tab.location = url; else { const a = document.createElement('a'); a.href = url; a.download = `invoice-${folioId}.pdf`; a.click(); }
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch { tab?.close(); toast.error('The invoice could not be created'); }
  };
  return <Button variant={variant} loading={busy} onClick={go}><Printer size={15} />{label}</Button>;
}