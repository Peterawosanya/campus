import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Button, EmptyState, Input } from '@/components/ui';
import { PageHeading } from '@/components/ui/PageHeading';
import { TableScroll } from '@/components/ui/TableScroll';
import { useAuth } from '@/context/AuthContext';
import { campusRequest } from '@/lib/campus-api';
import { isDemoWorkspace } from '@/config/workspace';

interface PlatformSchool { id: string; name: string; type: string; active: boolean; registeredAt: string }
const dateFormat = new Intl.DateTimeFormat('en-NG', { dateStyle: 'medium', timeZone: 'Africa/Lagos' });

export function PlatformDashboard() {
  const { session, signIn, signOut } = useAuth();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [accountError, setAccountError] = useState('');
  const [switchingDemoAccount, setSwitchingDemoAccount] = useState(false);
  const directory = useQuery({
    queryKey: ['platform-schools', session?.user.id, search, page],
    enabled: Boolean(session?.platformAccess),
    queryFn: ({ signal }) => campusRequest<{ schools: PlatformSchool[]; hasNext: boolean }>(
      '/platform/schools?' + new URLSearchParams({ search, page: String(page) }), undefined, signal,
    ),
  });
  async function openDemoPlatform() {
    setSwitchingDemoAccount(true);
    setAccountError('');
    const { error } = await signIn('platform@cedarfield.edu.ng', 'cedarfield2026');
    setAccountError(error ?? '');
    setSwitchingDemoAccount(false);
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    setSearch(String(new FormData(event.currentTarget).get('school')).trim());
  }

  return (
    <div className="mx-auto max-w-6xl space-y-section p-workspace">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <p className="font-display text-2xl">{isDemoWorkspace ? 'CampusOS platform demo' : 'CampusOS platform'}</p>
        <div className="flex items-center gap-4">
          {!!session?.memberships.length && <Link to="/dashboard" className="text-sm font-semibold text-primary-700 underline">School workspace</Link>}
          <Button variant="outline" onClick={async () => { const result = await signOut(); setAccountError(result.error ?? ''); }}>Sign out</Button>
        </div>
      </header>
      {accountError && <p role="alert">{accountError}</p>}
      {!session?.platformAccess ? (
        <EmptyState title="Platform access required" description="The school directory is available to CampusOS platform operators."
          action={isDemoWorkspace && <Button loading={switchingDemoAccount} onClick={() => void openDemoPlatform()}>Open as demo platform operator</Button>} />
      ) : (
        <>
          <PageHeading title="Registered schools" description="Find school workspaces and check their registration dates and status." />
          <form onSubmit={submitSearch} className="flex max-w-lg flex-wrap items-end gap-2">
            <div className="grow"><Input name="school" label="School name" maxLength={100} /></div>
            <Button type="submit">Search</Button>
          </form>
          {directory.isPending && <p role="status">Loading schools?</p>}
          {directory.isError && <p role="alert">{directory.error.message}</p>}
          {directory.isSuccess && directory.data.schools.length === 0 && <EmptyState title="No schools found" description="Registered schools matching your search will appear here." />}
          {!!directory.data?.schools.length && <TableScroll label="Registered schools">
            <table className="workspace-table min-w-[520px]">
              <thead><tr><th>School</th><th>Type</th><th>Status</th><th>Registered</th></tr></thead>
              <tbody>{directory.data.schools.map((school) => <tr key={school.id}>
                <td className="font-semibold">{school.name}</td><td className="capitalize">{school.type === 'both' ? 'Primary and secondary' : school.type}</td><td>{school.active ? 'Active' : 'Inactive'}</td><td>{dateFormat.format(new Date(school.registeredAt))}</td>
              </tr>)}</tbody>
            </table>
          </TableScroll>}
          {(page > 1 || directory.data?.hasNext) && <nav aria-label="School directory pages" className="flex gap-3">
            <Button variant="outline" disabled={page === 1 || directory.isPending} onClick={() => setPage(page - 1)}>Previous</Button>
            <Button variant="outline" disabled={!directory.data?.hasNext || directory.isPending} onClick={() => setPage(page + 1)}>Next</Button>
          </nav>}
        </>
      )}
    </div>
  );
}
