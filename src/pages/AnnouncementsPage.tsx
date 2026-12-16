import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { MessageSquare, PenLine } from 'lucide-react';
import { Button, Input, Textarea } from '@/components/ui';
import { EmptyState } from '@/components/ui/EmptyState';
import { useAuth } from '@/context/AuthContext';
import { campusRequest } from '@/lib/campus-api';

interface NoticeDraft { title: string; body: string }

interface Announcement {
  id: string;
  title: string;
  body: string;
  publishedAt: string;
  author: string | null;
}
type Cursor = { before: string; beforeId: string } | null;
interface Feed { items: Announcement[]; canPublish: boolean; next: Cursor }

export function AnnouncementsPage() {
  const { activeSchool, user } = useAuth();
  if (!activeSchool) return <EmptyState title="No school selected" description="Select a school to see its noticeboard." />;
  return <SchoolNoticeboard key={activeSchool.id + ':' + user?.id} school={activeSchool} userId={user?.id} />;
}

function SchoolNoticeboard({ school, userId }: { school: { id: string; name: string; timezone: string }; userId?: string }) {
  const path = '/schools/' + school.id + '/announcements';
  const location = useLocation();
  const navigate = useNavigate();
  const incoming = location.state?.draft as (Partial<NoticeDraft> & { schoolId?: unknown }) | undefined;
  const [draft, setDraft] = useState<NoticeDraft>(() => incoming?.schoolId === school.id &&
    typeof incoming.title === 'string' && typeof incoming.body === 'string'
    ? { title: incoming.title.slice(0, 120), body: incoming.body.slice(0, 4000) }
    : { title: '', body: '' });
  const [composing, setComposing] = useState(Boolean(draft.title && draft.body));

  useEffect(() => {
    if (incoming) navigate(location.pathname, { replace: true, state: null });
  }, [incoming, location.pathname, navigate]);
  const [publishing, setPublishing] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const feed = useInfiniteQuery({
    queryKey: ['announcements', school.id, userId],
    initialPageParam: null as Cursor,
    queryFn: ({ pageParam, signal }) => campusRequest<Feed>(
      path + (pageParam ? '?' + new URLSearchParams(pageParam).toString() : ''), undefined, signal,
    ),
    getNextPageParam: (page) => page.next ?? undefined,
  });
  const items = feed.data?.pages.flatMap((page) => page.items) ?? [];
  const canPublish = feed.data?.pages[0]?.canPublish ?? false;
  const date = new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeZone: school.timezone });

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setError('');
    setNotice('');
    setPublishing(true);
    try {
      await campusRequest(path, { title: String(data.get('title')).trim(), body: String(data.get('body')).trim() });
      setDraft({ title: '', body: '' });
      setComposing(false);
      setNotice('Announcement published.');
      await feed.refetch();
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setPublishing(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <header className="rounded-panel border-t-4 border-[#d59d40] bg-[#153e35] px-5 py-7 text-white sm:px-8 sm:py-9" data-dark-surface>
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-sm text-emerald-100">{school.name}</p>
            <h1 className="mt-2 font-serif text-4xl font-normal tracking-tight text-white sm:text-5xl">School noticeboard</h1>
          </div>
          {canPublish && <Button variant="secondary" onClick={() => { setNotice(''); setError(''); setComposing(!composing); }} aria-expanded={composing} aria-controls={composing ? 'announcement-compose' : undefined}>
            <PenLine size={16} /> {composing ? 'Close composer' : 'Write announcement'}
          </Button>}
        </div>
      </header>

      <p className="mt-3 text-sm text-emerald-800" role="status">{notice}</p>
      {composing && canPublish && (
        <form id="announcement-compose" onSubmit={publish} className="mt-5 space-y-4 rounded-panel border border-slate-200 bg-white p-5 sm:p-7">
          <Input name="title" label="Title" value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} maxLength={120} required autoFocus />
          <Textarea name="body" label="Announcement" value={draft.body} onChange={(event) => setDraft({ ...draft, body: event.target.value })} rows={5} maxLength={4000} required />
          <p className="text-sm text-slate-600">All active members of {school.name} can read this announcement.</p>
          {error && <p role="alert" className="text-sm text-error-600">{error}</p>}
          <Button type="submit" loading={publishing}>Publish to school</Button>
        </form>
      )}

      <section aria-label="Published announcements" className="mt-6 rounded-panel border border-slate-200 bg-[#fcfbf7] px-5 sm:px-8">
        {feed.isPending && <p role="status" className="py-8 text-sm text-slate-600">Loading announcements?</p>}
        {feed.isError && <div className="py-6" role="alert"><p className="text-sm text-error-600">{feed.error.message}</p><Button className="mt-3" variant="outline" onClick={() => void feed.refetch()}>Try again</Button></div>}
        {feed.isSuccess && !items.length && <EmptyState icon={<MessageSquare size={24} />} title="No announcements yet" description="Published school notices will appear here." />}
        {items.map((item) => (
          <article key={item.id} className="border-b border-slate-200 py-6 last:border-b-0 sm:grid sm:grid-cols-[9rem_1fr] sm:gap-5">
            <div className="mb-2 text-sm text-slate-600 sm:mb-0">
              <time dateTime={item.publishedAt} className="font-semibold text-[#295348]">{date.format(new Date(item.publishedAt))}</time>
              {item.author && <p className="mt-1 break-words">{item.author}</p>}
            </div>
            <div className="min-w-0">
              <h2 className="break-words font-serif text-2xl font-normal">{item.title}</h2>
              <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed text-slate-700">{item.body}</p>
            </div>
          </article>
        ))}
        {feed.hasNextPage && <div className="py-5"><Button variant="outline" loading={feed.isFetchingNextPage} onClick={() => void feed.fetchNextPage()}>Load older announcements</Button></div>}
      </section>
    </div>
  );
}
