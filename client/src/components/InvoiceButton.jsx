import { useState } from 'react';
import { Printer } from 'lucide-react';
import { Button } from './ui';
import BillPrintDialog from './BillPrintDialog';

/** Opens the bill details (auto-filled, editable) from which the bill is saved and printed. */
export default function InvoiceButton({ folioId, label = 'Print invoice', variant = 'secondary' }) {
  const [open, setOpen] = useState(false);
  return (<>
    <Button variant={variant} onClick={() => setOpen(true)}><Printer size={15} />{label}</Button>
    {open && <BillPrintDialog folioId={folioId} onClose={() => setOpen(false)} />}
  </>);
}