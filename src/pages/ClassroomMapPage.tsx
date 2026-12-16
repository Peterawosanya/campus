import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Armchair, Grid2X2, List, PencilLine, Save, X } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Input';
import { PageHeading } from '@/components/ui/PageHeading';
import { LoadingSpinner } from '@/components/ui/EmptyState';
import { TableScroll } from '@/components/ui/TableScroll';
import { useAuth } from '@/context/AuthContext';
import { campusRequest } from '@/lib/campus-api';
import { cn } from '@/lib/utils';

type Position = { row: number; column: number };
type Seat = Position & { enrollmentId: string };
type Layout = { rows: number; columns: number; revision: number; seats: Seat[] };
type Pupil = { id: string; name: string; attendance: string | null; attendanceDate: string | null };
type MapData = { classroom: { name: string; room: string | null }; roster: Pupil[]; layout: Layout };
type PupilResult = { subject: string; term: string; grade: string; score: number; status: 'approved' | 'published' };

const seatLabel = ({ row, column }: Position) => String.fromCharCode(65 + row) + (column + 1);
const atPosition = (a: Position, b: Position) => a.row === b.row && a.column === b.column;
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

function PupilPanel({ pupil, seat, endpoint, onClose }: {
  pupil: Pupil; seat?: Seat; endpoint: string; onClose: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: window.matchMedia('(min-width: 1280px)').matches });
  }, [pupil.id]);
  const details = useQuery({
    queryKey: ['classroom-pupil', endpoint, pupil.id],
    queryFn: ({ signal }) => campusRequest<{ results: PupilResult[]; attendance: { date: string; status: string }[] }>(endpoint + '/pupils/' + pupil.id, undefined, signal),
    gcTime: 0, retry: false,
  });
  return (
    <Card className="classroom-detail self-start">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary-700">{seat ? 'Seat ' + seatLabel(seat) : 'Unseated pupil'}</p>
          <h2 ref={heading} tabIndex={-1} className="mt-2 break-words text-2xl">{pupil.name}</h2>
        </div>
        <Button variant="ghost" aria-label="Close pupil details" onClick={onClose}><X className="size-4" /></Button>
      </div>
      <section className="mt-5 border-t pt-4">
        <h3 className="font-sans text-sm font-semibold">Attendance activity</h3>
        <p className="mt-1 text-sm text-slate-600">
          {pupil.attendance ? <><span className="capitalize">{pupil.attendance}</span> · {pupil.attendanceDate}</> : 'No attendance recorded for this enrollment.'}
        </p>
        {details.data && details.data.attendance.length > 1 && <ul className="mt-2 space-y-1 text-xs text-slate-600">
          {details.data.attendance.slice(1).map((event) => <li key={event.date}><span className="capitalize">{event.status}</span> · {event.date}</li>)}
        </ul>}
      </section>
      <section className="mt-4 border-t pt-4">
        <h3 className="font-sans text-sm font-semibold">Recent approved results</h3>
        {details.isPending ? <p role="status" className="mt-1 text-sm">Loading results…</p>
          : details.isError ? <p role="alert" className="mt-1 text-sm text-error-700">{details.error.message}</p>
          : details.data.results.length ? (
            <ul className="mt-2 divide-y text-sm">
              {details.data.results.map((result) => (
                <li key={result.subject + ':' + result.term} className="flex items-start justify-between gap-3 py-2">
                  <div><p>{result.subject}</p><p className="text-xs text-slate-600">{result.term}</p></div>
                  <span className="shrink-0 tabular-nums">{result.grade} · {result.score}%</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-1 text-sm text-slate-600">No approved results available for your role.</p>}
      </section>
    </Card>
  );
}

function Classroom({ data, endpoint, queryKey, onReload }: {
  data: MapData; endpoint: string; queryKey: string[]; onReload: () => void;
}) {
  const cache = useQueryClient();
  const [view, setView] = useState<'map' | 'list'>(() => window.matchMedia('(max-width: 639px)').matches ? 'list' : 'map');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string>();
  const pupilTrigger = useRef<HTMLButtonElement | null>(null);
  const seatChooser = useRef<HTMLSelectElement>(null);
  const [position, setPosition] = useState<Position>();
  useEffect(() => { if (position) seatChooser.current?.focus(); }, [position]);
  const [draft, setDraft] = useState<Layout>();
  const [message, setMessage] = useState('');
  const layout = draft ?? data.layout;
  const roster = new Map(data.roster.map((pupil) => [pupil.id, pupil]));
  const seated = new Map(layout.seats.map((seat) => [seat.enrollmentId, seat]));
  const positions = new Map(layout.seats.map((seat) => [seatLabel(seat), seat]));
  const selectedPupil = selected ? roster.get(selected) : undefined;
  const unseated = data.roster.filter((pupil) => !seated.has(pupil.id));
  const searchKey = search.trim().toLowerCase();
  const matching = (pupil: Pupil) => pupil.name.toLowerCase().includes(searchKey);

  const save = useMutation({
    mutationFn: (next: Layout) => campusRequest<Layout>(endpoint + '/layout', next),
    onSuccess: (saved) => {
      cache.setQueryData<MapData>(queryKey, (current) => current && ({ ...current, layout: saved }));
      setDraft(undefined);
      setPosition(undefined);
      setMessage('Seating layout saved.');
    },
  });

  function openPupil(id: string, trigger: HTMLButtonElement) {
    pupilTrigger.current = trigger;
    setSelected(id);
  }

  function closePupil() {
    setSelected(undefined);
    pupilTrigger.current?.focus();
  }

  function resize(key: 'rows' | 'columns', count: number) {
    if (!draft || save.isPending) return;
    const next = { ...draft, [key]: count };
    if (draft.seats.some((seat) => seat.row >= next.rows || seat.column >= next.columns)) {
      setMessage('Move or clear the occupied seats before removing their row or column.');
      return;
    }
    setDraft(next);
    setPosition(undefined);
    setMessage('');
  }

  function assign(enrollmentId: string) {
    if (!draft || !position || save.isPending) return;
    const seats = draft.seats.filter((seat) => !atPosition(seat, position) && seat.enrollmentId !== enrollmentId);
    if (enrollmentId) seats.push({ ...position, enrollmentId });
    setDraft({ ...draft, seats });
    setMessage(enrollmentId ? `Assigned ${roster.get(enrollmentId)?.name} to ${seatLabel(position)}.` : `Seat ${seatLabel(position)} cleared.`);
  }

  return (
    <div className="space-y-section">
      <PageHeading title="Classroom Map" description={data.classroom.name + (data.classroom.room ? ' · ' + data.classroom.room : '')}
        actions={draft ? <>
          <Button variant="outline" disabled={save.isPending} onClick={() => { setDraft(undefined); setPosition(undefined); save.reset(); setMessage(''); }}>Cancel editing</Button>
          <Button loading={save.isPending} onClick={() => save.mutate(draft)}><Save className="size-4" /> Save seating</Button>
        </> : <Button onClick={() => { setDraft(data.layout); setView('map'); setMessage(''); }}><PencilLine className="size-4" /> Edit seating</Button>} />
      <div className="flex flex-wrap items-center gap-2">
        <Button variant={view === 'map' ? 'primary' : 'outline'} aria-pressed={view === 'map'} onClick={() => setView('map')}><Grid2X2 className="size-4" /> Map</Button>
        <Button variant={view === 'list' ? 'primary' : 'outline'} aria-pressed={view === 'list'} disabled={Boolean(draft)} onClick={() => setView('list')}><List className="size-4" /> List</Button>
        <span className="ml-auto text-sm text-slate-600">{data.roster.length} pupils · {unseated.length} unseated</span>
      </div>
      {message && <p role="status" className="text-sm text-slate-700">{message}</p>}
      {save.isError && <div role="alert" className="flex flex-wrap items-center gap-3 border-l-4 border-error-600 bg-error-50 p-3 text-sm text-error-700">
        <span>{save.error.message}</span>
        <Button size="sm" variant="outline" onClick={onReload}>Reload saved map</Button>
      </div>}
      {draft && <Card className="grid items-end gap-3 sm:grid-cols-3">
        <Select label="Rows" value={draft.rows} disabled={save.isPending} onChange={(event) => resize('rows', Number(event.target.value))}>
          {Array.from({ length: 12 }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
        </Select>
        <Select label="Desks per row" value={draft.columns} disabled={save.isPending} onChange={(event) => resize('columns', Number(event.target.value))}>
          {Array.from({ length: 10 }, (_, index) => <option key={index} value={index + 1}>{index + 1}</option>)}
        </Select>
        {position ? <Select ref={seatChooser} label={'Pupil in seat ' + seatLabel(position)} value={positions.get(seatLabel(position))?.enrollmentId ?? ''} disabled={save.isPending} onChange={(event) => assign(event.target.value)}>
          <option value="">Empty desk</option>
          {data.roster.map((pupil) => <option key={pupil.id} value={pupil.id}>{pupil.name}{seated.has(pupil.id) ? ' · ' + seatLabel(seated.get(pupil.id)!) : ''}</option>)}
        </Select> : <p className="pb-2 text-sm text-slate-600">Choose any desk on the map to assign or move a pupil.</p>}
      </Card>}
      <div className={cn('grid min-w-0 gap-4', selectedPupil && !draft && 'xl:grid-cols-[minmax(0,1fr)_minmax(16rem,21rem)]')}>
        <div className="min-w-0 space-y-4">
          {view === 'map' ? (
            <Card className="classroom-floor">
              <p className="classroom-board">Front of room</p>
              <TableScroll label="Classroom desks">
                <div className="classroom-grid" style={{ '--desk-columns': layout.columns } as CSSProperties}>
                  {Array.from({ length: layout.rows * layout.columns }, (_, index) => {
                    const current = { row: Math.floor(index / layout.columns), column: index % layout.columns };
                    const label = seatLabel(current);
                    const seat = positions.get(label);
                    const pupil = seat ? roster.get(seat.enrollmentId) : undefined;
                    const isSelected = draft ? Boolean(position && atPosition(position, current)) : Boolean(pupil && selected === pupil.id);
                    return (
                      <button key={label} type="button" disabled={save.isPending || (!draft && !pupil)}
                        aria-label={pupil ? `${label}, ${pupil.name}, ${pupil.attendance ?? 'attendance not recorded'}` : label + ', empty desk'}
                        aria-pressed={isSelected}
                        className={cn('classroom-desk group', !pupil && 'classroom-desk-empty', isSelected && 'classroom-desk-selected',
                          layout.columns > 2 && current.column === Math.floor(layout.columns / 2) && 'classroom-aisle')}
                        onClick={(event) => { if (draft) setPosition(current); else if (pupil) openPupil(pupil.id, event.currentTarget); }}>
                        <span className="classroom-seat-label">{label}</span>
                        {pupil ? <><span aria-hidden="true" className="classroom-initials">{initials(pupil.name)}</span>
                          <span className="block truncate text-xs font-semibold">{pupil.name}</span></>
                          : <><Armchair aria-hidden="true" className="mx-auto size-5" /><span className="text-xs">Empty</span></>}
                        {pupil && !draft && <span aria-hidden="true" className="classroom-seat-preview">{pupil.attendance ? `${pupil.attendance} · ${pupil.attendanceDate}` : 'Attendance not recorded'}</span>}
                      </button>
                    );
                  })}
                </div>
              </TableScroll>
            </Card>
          ) : (
            <Card className="space-y-3">
              <Input label="Find a pupil" value={search} onChange={(event) => setSearch(event.target.value)} />
              <ul className="divide-y">
                {data.roster.filter(matching).map((pupil) => <li key={pupil.id}>
                  <button type="button" className="flex w-full items-center justify-between gap-3 py-3 text-left hover:text-primary-700" onClick={(event) => openPupil(pupil.id, event.currentTarget)}>
                    <span className="min-w-0 break-words font-medium">{pupil.name}</span>
                    <Badge variant="navy">{seated.has(pupil.id) ? seatLabel(seated.get(pupil.id)!) : 'Unseated'}</Badge>
                  </button>
                </li>)}
              </ul>
              {!data.roster.some(matching) && <p className="text-sm text-slate-600">{searchKey ? 'No pupils match this search.' : 'This class has no active enrollments.'}</p>}
            </Card>
          )}
          {view === 'map' && unseated.length > 0 && <Card>
            <h2 className="mb-3 text-xl">Unseated pupils</h2>
            <ul className="flex flex-wrap gap-2">
              {unseated.map((pupil) => <li key={pupil.id}>
                <Button size="sm" variant="outline" className="h-auto whitespace-normal break-words text-left"
                  disabled={Boolean(draft && !position) || save.isPending}
                  onClick={(event) => draft ? assign(pupil.id) : openPupil(pupil.id, event.currentTarget)}>{pupil.name}</Button>
              </li>)}
            </ul>
          </Card>}
        </div>
        {selectedPupil && !draft && <PupilPanel pupil={selectedPupil} endpoint={endpoint} seat={seated.get(selectedPupil.id)} onClose={closePupil} />}
      </div>
    </div>
  );
}

export function ClassroomMapPage() {
  const { activeSchool, user } = useAuth();
  const { sectionId } = useParams();
  const [reload, setReload] = useState(0);
  const endpoint = '/schools/' + encodeURIComponent(activeSchool?.id ?? '') + '/classrooms/' + encodeURIComponent(sectionId ?? '');
  const queryKey = ['classroom-map', user?.id ?? '', endpoint];
  const request = useQuery({
    queryKey, enabled: Boolean(activeSchool && sectionId && user),
    queryFn: ({ signal }) => campusRequest<MapData>(endpoint, undefined, signal),
    staleTime: 0, gcTime: 0, retry: false,
  });

  if (!activeSchool) return <Card><p>Select a school to open its classroom.</p></Card>;
  if (request.isPending) return <LoadingSpinner />;
  if (request.isError) return <Card className="space-y-3"><p role="alert">{request.error.message}</p><Link to="/dashboard" className="text-primary-700 underline">Back to workspace</Link></Card>;
  return <Classroom key={endpoint + ':' + reload} data={request.data} endpoint={endpoint} queryKey={queryKey}
    onReload={() => { void request.refetch().then((result) => { if (result.isSuccess) setReload((current) => current + 1); }); }} />;
}
