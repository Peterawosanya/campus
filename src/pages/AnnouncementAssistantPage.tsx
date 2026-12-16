import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button, Input, Select, Textarea } from '@/components/ui';
import { PageHeading } from '@/components/ui/PageHeading';
import { useAuth } from '@/context/AuthContext';
import { campusRequest } from '@/lib/campus-api';

type Draft = { title: string; body: string; source: 'ai' | 'template' };

export function AnnouncementAssistantPage() {
  const { activeSchool } = useAuth();
  const [draft, setDraft] = useState<Draft>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeSchool) return;
    const form = new FormData(event.currentTarget);
    setError('');
    setLoading(true);
    try {
      setDraft(await campusRequest<Draft>('/schools/' + activeSchool.id + '/announcement-drafts', {
        topic: String(form.get('topic')).trim(),
        details: String(form.get('details')).trim(),
        audience: String(form.get('audience')),
      }));
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-section">
      <PageHeading title="Announcement assistant" description="Turn an event or school update into a draft for the noticeboard." />
      <form onSubmit={generate} className="space-y-4 rounded-panel border bg-white p-5">
        <Input name="topic" label="Announcement title" maxLength={120} required />
        <Select name="audience" label="Audience"><option value="everyone">School community</option><option value="families">Families</option><option value="staff">Staff</option></Select>
        <Textarea name="details" label="Facts to include" placeholder="Include confirmed dates, times and instructions." hint="Use information suitable for a school-wide notice." maxLength={1000} rows={5} required />
        {error && <p role="alert">{error}</p>}
        <Button type="submit" loading={loading}>Create draft</Button>
      </form>
      {draft && activeSchool && <section className="space-y-4 rounded-panel border bg-white p-5" aria-label="Announcement draft">
        <div role="status"><h2 className="font-display text-xl">{draft.title}</h2>
          <p className="text-sm text-slate-600">{draft.source === 'ai' ? 'AI draft ready for review.' : 'Template draft ready for review. AI drafting requires a configured provider.'}</p></div>
        <Input label="Draft title" value={draft.title} maxLength={120} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
        <Textarea label="Draft text" value={draft.body} maxLength={4000} onChange={(event) => setDraft({ ...draft, body: event.target.value })} rows={8} />
        {draft.title.trim() && draft.body.trim() && <Link to="/announcements"
          state={{ draft: { schoolId: activeSchool.id, title: draft.title.trim(), body: draft.body.trim() } }}
          className="inline-block rounded-control border px-4 py-2 text-sm font-semibold text-primary-700 hover:bg-primary-50"
        >Review on the noticeboard</Link>}
      </section>}
    </div>
  );
}
