import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, ReceiptText } from 'lucide-react';
import { Button, EmptyState, Input } from '@/components/ui';
import { PageHeading } from '@/components/ui/PageHeading';
import { useAuth } from '@/context/AuthContext';
import { campusRequest } from '@/lib/campus-api';

interface Fee { id: string; name: string; amount: string; currency: 'NGN' }
const currency = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' });

export function FeeCataloguePage() {
  const { activeSchool, user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const path = '/schools/' + activeSchool?.id + '/fees';
  const catalogue = useQuery({
    queryKey: ['fee-catalogue', user?.id, activeSchool?.id],
    enabled: Boolean(activeSchool),
    queryFn: ({ signal }) => campusRequest<{ fees: Fee[] }>(path, undefined, signal),
  });

  async function addFee(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setMessage('');
    setError('');
    setSaving(true);
    try {
      await campusRequest<Fee>(path, { name: String(data.get('name')).trim(), amount: String(data.get('amount')).trim() });
      form.reset();
      setMessage('Fee added to the catalogue.');
      await catalogue.refetch();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (!activeSchool) return <EmptyState title="No school selected" description="Choose a school to manage its fees." />;

  return (
    <div className="space-y-section">
      <PageHeading title="Fee catalogue" description="Define the fees your school plans to charge. Adding a fee here creates a catalogue entry only." />
      <form onSubmit={addFee} className="grid items-end gap-4 rounded-panel border bg-white p-5 sm:grid-cols-[2fr_1fr_auto]">
        <Input name="name" label="Fee name" maxLength={120} required />
        <Input name="amount" label="Amount (?)" inputMode="decimal" pattern="[0-9]{1,10}(\.[0-9]{1,2})?" required />
        <Button type="submit" loading={saving}><Plus size={16} /> Add fee</Button>
        {message && <p className="text-sm text-emerald-800 sm:col-span-3" role="status">{message}</p>}
        {error && <p className="text-sm text-error-600 sm:col-span-3" role="alert">{error}</p>}
      </form>
      <section aria-label="School fees" className="rounded-panel border bg-white px-5">
        {catalogue.isPending && <p role="status" className="py-6 text-sm">Loading the fee catalogue?</p>}
        {catalogue.isError && <p role="alert" className="py-6 text-sm text-error-600">{catalogue.error.message}</p>}
        {catalogue.isSuccess && !catalogue.data.fees.length && <EmptyState icon={<ReceiptText size={24} />} title="No fees set up" description="Add an entry such as tuition or a registration fee." />}
        <ul className="divide-y">
          {catalogue.data?.fees.map((fee) => <li key={fee.id} className="flex items-baseline justify-between gap-4 py-4"><span className="min-w-0 break-words font-medium">{fee.name}</span><span className="shrink-0 tabular-nums">{currency.format(Number(fee.amount))}</span></li>)}
        </ul>
      </section>
    </div>
  );
}
