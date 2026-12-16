import { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { isDemoWorkspace } from '@/config/workspace';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { getNavItemsForRoles } from '@/config/navigation';
import { Avatar } from '@/components/ui/Avatar';
import { ROLE_LABELS, ROLE_SHORT_LABELS } from '@/types';
import { cn } from '@/lib/utils';
import { ChevronDown, Menu, X, LogOut } from 'lucide-react';

function trapDialogFocus(event: React.KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== 'Tab') return;

  const dialog = event.currentTarget;
  const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  ));
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const focusOutside = !dialog.contains(document.activeElement);

  if (!first || !last) {
    event.preventDefault();
    dialog.focus();
  } else if ((event.shiftKey && (document.activeElement === first || focusOutside)) ||
    (!event.shiftKey && document.activeElement === last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  } else if (!event.shiftKey && focusOutside) {
    event.preventDefault();
    first.focus();
  }
}

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { profile, memberships, activeSchool, activeRole, activeRoles, setActiveSchoolId, setActiveRole, signOut } = useAuth();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [schoolMenuOpen, setSchoolMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const mobileNavigation = useRef<HTMLDialogElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  const navSections = getNavItemsForRoles(activeRoles);
  const schools = Array.from(
    new Map(
      memberships
        .map((m) => m.schools)
        .filter(Boolean)
        .map((s) => [s!.id, s!]),
    ).values(),
  );

  const currentPath = location.pathname;
  const breadcrumb = (() => {
    if (/^\/classes\/[^/]+\/map$/.test(currentPath)) return 'Classroom Map';
    const allItems = navSections.flatMap((s) => s.items);
    const current = allItems.find((i) => i.path === currentPath);
    return current?.label ?? 'Dashboard';
  })();

  const { toast } = useToast();
  const handleSignOut = async () => {
    const { error } = await signOut();
    if (error) {
      toast(error, 'error');
      return;
    }
    navigate('/');
  };

  useEffect(() => {
    const dialog = mobileNavigation.current;
    const trigger = menuButton.current;
    if (!sidebarOpen || !dialog) return;

    dialog.showModal();
    dialog.querySelector<HTMLButtonElement>('[aria-label="Close navigation"]')?.focus();
    return () => {
      if (dialog.open) dialog.close();
      trigger?.focus();
    };
  }, [sidebarOpen]);

  const sidebar = (
    <div data-dark-surface className="flex h-full flex-col bg-navy-900 text-white">
      {/* Logo */}
      <div className="flex min-h-20 items-center gap-3 border-b border-navy-600 px-5">
        <span aria-hidden="true" className="campus-mark"><span /><span /><span /></span>
        <span className="font-display text-2xl tracking-tight">CampusOS</span>
        <button onClick={() => setSidebarOpen(false)} aria-label="Close navigation" className="ml-auto lg:hidden text-navy-200 hover:text-white">
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* School selector */}
      {schools.length > 0 && (
        <div className="px-3 py-3 border-b border-navy-600 relative">
          <button
            onClick={() => setSchoolMenuOpen(!schoolMenuOpen)}
            aria-expanded={schoolMenuOpen}
            className="w-full flex items-center gap-2 rounded-lg px-3 py-2.5 bg-navy-600 hover:bg-navy-700 transition-colors"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-primary-500 text-sm font-bold flex-shrink-0">
              {activeSchool?.short_name?.charAt(0) ?? activeSchool?.name.charAt(0) ?? 'S'}
            </div>
            <div className="flex-1 text-left min-w-0">
              <p className="text-sm font-medium truncate">{activeSchool?.name ?? 'Select school'}</p>
              <p className="text-xs text-navy-200">{activeRole ? ROLE_SHORT_LABELS[activeRole] : ''}</p>
            </div>
            <ChevronDown className={cn('h-4 w-4 text-navy-300 transition-transform', schoolMenuOpen && 'rotate-180')} />
          </button>

          {schoolMenuOpen && (
            <div className="absolute left-3 right-3 top-full mt-1 rounded-lg bg-navy-600 border border-navy-500 shadow-lg z-20 overflow-hidden">
              {schools.map((s) => (
                <button
                  key={s.id}
                  onClick={() => {
                    setActiveSchoolId(s.id);
                    setSchoolMenuOpen(false);
                  }}
                  className={cn(
                    'w-full flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-navy-700 transition-colors',
                    s.id === activeSchool?.id && 'bg-primary-500/20',
                  )}
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-md bg-primary-500 text-xs font-bold flex-shrink-0">
                    {s.short_name?.charAt(0) ?? s.name.charAt(0)}
                  </div>
                  <span className="truncate">{s.name}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {activeRoles.length > 1 && (
        <div className="px-3 py-2 border-b border-navy-600">
          <p className="px-3 mb-1.5 text-2xs font-semibold uppercase tracking-wider text-navy-300">Acting as</p>
          <select
            aria-label="Acting role"
            value={activeRole ?? ''}
            onChange={(e) => setActiveRole(e.target.value as typeof activeRoles[number])}
            className="w-full rounded-lg bg-navy-600 border border-navy-500 px-3 py-2 text-sm text-white "
          >
            {activeRoles.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role]}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Navigation */}
      <nav aria-label="Primary navigation" className="flex-1 overflow-y-auto scrollbar-thin px-3 py-4 space-y-4">
        {isDemoWorkspace && <NavLink to="/demo/classroom" onClick={() => setSidebarOpen(false)} className="block rounded-control px-3 py-2 text-sm font-semibold text-white hover:bg-white/10">Demo Classroom Map</NavLink>}
        {navSections.map((section) => (
          <div key={section.label}>
            <p className="px-3 mb-2 text-2xs font-semibold uppercase tracking-wider text-navy-300">{section.label}</p>
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                        isActive
                          ? 'border-l-2 border-[#f4cf86] bg-navy-500 text-white'
                          : 'text-navy-100 hover:bg-navy-600 hover:text-white',
                      )
                    }
                  >
                    <Icon className="h-4 w-4 flex-shrink-0" />
                    <span className="flex-1">{item.label}</span>
                    {item.badge && (
                      <span className="rounded-full bg-success-100 px-1.5 py-0.5 text-2xs font-semibold text-success-900">
                        {item.badge}
                      </span>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* User card */}
      <div className="border-t border-navy-600 p-3">
        <button
          onClick={() => setProfileMenuOpen(!profileMenuOpen)}
          aria-expanded={profileMenuOpen}
          className="w-full flex items-center gap-3 rounded-lg px-3 py-2 hover:bg-navy-600 transition-colors"
        >
          <Avatar
            firstName={profile?.first_name ?? 'U'}
            lastName={profile?.last_name ?? ''}
            size="sm"
          />
          <div className="flex-1 text-left min-w-0">
            <p className="text-sm font-medium truncate">{profile?.first_name} {profile?.last_name}</p>
            <p className="text-xs text-navy-200 truncate">{profile?.email}</p>
          </div>
        </button>

        {profileMenuOpen && (
          <div className="mt-1 rounded-lg bg-navy-600 border border-navy-500 overflow-hidden">
            <button
              onClick={handleSignOut}
              className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-navy-100 hover:bg-navy-700 transition-colors"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 w-64 hidden lg:block">
        {sidebar}
      </aside>

      {/* Mobile sidebar */}
      {sidebarOpen && (
        <dialog
          ref={mobileNavigation}
          id="mobile-primary-navigation"
          aria-label="Primary navigation"
          onCancel={(event) => { event.preventDefault(); setSidebarOpen(false); }}
          onKeyDown={trapDialogFocus}
          className="fixed inset-0 m-0 h-dvh max-h-dvh w-screen max-w-none overflow-hidden border-0 bg-transparent p-0 text-white backdrop:bg-navy-900/60"
        >
          <div className="relative flex h-full w-full">
            <div aria-hidden="true" className="absolute inset-0" onClick={() => setSidebarOpen(false)} />
            <aside className="relative z-10 h-full w-64 animate-slide-in">{sidebar}</aside>
          </div>
        </dialog>
      )}

      {/* Main content */}
      <div className="min-w-0 lg:pl-64">
        {/* Top nav */}
        <header className="sticky top-0 z-30 min-h-14 bg-white border-b border-slate-200 flex items-center px-workspace gap-3">
          <button
            ref={menuButton}
            onClick={() => setSidebarOpen(true)}
            aria-label="Open navigation"
            aria-expanded={sidebarOpen}
            aria-controls={sidebarOpen ? 'mobile-primary-navigation' : undefined}
            className="lg:hidden text-navy-500 hover:bg-slate-100 p-2 rounded-lg"
          >
            <Menu className="h-5 w-5" />
          </button>

          {/* Breadcrumb */}
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-sm">
            <span className="min-w-0 break-words font-semibold text-navy-500">{activeSchool?.name ?? 'CampusOS'}{isDemoWorkspace && <span className="ml-2 inline-block whitespace-nowrap text-xs font-normal text-slate-600">Fictional demo</span>}</span>
            <span aria-hidden="true" className="text-slate-500">/</span>
            <span className="font-medium text-navy-500">{breadcrumb}</span>
          </div>

          {/* Avatar */}
          <button
            onClick={handleSignOut}
            className="ml-auto flex items-center gap-2 p-1 pr-2 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <span className="sr-only">Sign out</span>
            <Avatar
              firstName={profile?.first_name ?? 'U'}
              lastName={profile?.last_name ?? ''}
              size="sm"
            />
            <span className="hidden md:block text-sm font-medium text-navy-500">
              {profile?.first_name}
            </span>
          </button>
        </header>

        {/* Page content */}
        <main className="mx-auto min-w-0 max-w-7xl px-workspace pb-10 pt-5 sm:pt-8">{children}</main>
      </div>
    </div>
  );
}
