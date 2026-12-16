import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { demoClassroomPath, isDemoWorkspace } from '@/config/workspace';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ToastProvider } from '@/components/ui/Toast';
import { EmptyState, LoadingSpinner } from '@/components/ui/EmptyState';
import { AttendancePage } from '@/pages/AttendancePage';
import { AssessmentsPage } from '@/pages/AssessmentsPage';
import { ResultsPage } from '@/pages/ResultsPage';
import { TimetablePage } from '@/pages/TimetablePage';
import { PlatformDashboard } from '@/pages/PlatformDashboard';
import { DemoClassroomEntry } from '@/pages/DemoClassroomEntry';
import { FeeCataloguePage } from '@/pages/FeeCataloguePage';
import { ClassroomMapPage } from '@/pages/ClassroomMapPage';
import { ClassesManagementPage } from '@/pages/ClassesManagementPage';
import { EnrollmentManagementPage } from '@/pages/EnrollmentManagementPage';
import { StaffManagementPage } from '@/pages/StaffManagementPage';
import { AnnouncementAssistantPage } from '@/pages/AnnouncementAssistantPage';
import { AnnouncementsPage } from '@/pages/AnnouncementsPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import { RegisterPage } from '@/pages/auth/RegisterPage';
import { AppLayout } from '@/components/layout/AppLayout';
import { AdminDashboard } from '@/pages/dashboards/AdminDashboard';
import {
  AcademicDashboard,
  BursarDashboard,
  OwnerDashboard,
  ParentDashboard,
  StudentDashboard,
  TeacherDashboard,
} from '@/pages/dashboards/RoleDashboards';
import { RequireRole } from '@/components/layout/RequireRole';
import { FINANCE_ROLES, MANAGEMENT_ROLES, ROLE_PRIORITY, SETTINGS_ROLES, USERS_ROLES } from '@/config/permissions';
import {
  School,
} from 'lucide-react';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30000, retry: 1 },
  },
});

function ModuleUnavailable() {
  return (
    <EmptyState
      icon={<School className="h-7 w-7" />}
      title="Module unavailable on the Node server"
      description="This workspace module still needs to be connected to the Node API."
    />
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <LoadingSpinner size="lg" />
          <p className="mt-3 text-sm text-slate-500">Loading CampusOS...</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return <Navigate to="/" replace state={{ from: location }} />;
  }

  return <>{children}</>;
}

function RoleDashboard() {
  const { activeRole } = useAuth();

  switch (activeRole) {
    case 'platform_admin':
    case 'school_owner':
      return <OwnerDashboard />;
    case 'school_admin':
      return <AdminDashboard />;
    case 'academic_admin':
      return <AcademicDashboard />;
    case 'bursar':
      return <BursarDashboard />;
    case 'teacher':
      return <TeacherDashboard />;
    case 'parent':
      return <ParentDashboard />;
    case 'student':
      return <StudentDashboard />;
    default:
      return <AdminDashboard />;
  }
}

function AppRoutes() {
  const { session, loading, activeSchool } = useAuth();
  const { search } = useLocation();
  const signInDestination = isDemoWorkspace && new URLSearchParams(search).get('open') === 'classroom' ? demoClassroomPath : session?.platformAccess ? '/platform' : '/dashboard';

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center">
          <LoadingSpinner size="lg" />
          <p className="mt-3 text-sm text-slate-500">Loading CampusOS...</p>
        </div>
      </div>
    );
  }

  if (!session) {
    return (
      <Routes>
        <Route path="/" element={<LoginPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/platform" element={<LoginPage platform />} />
        {isDemoWorkspace && <Route path="/demo/classroom" element={<DemoClassroomEntry />} />}
        <Route path="/register" element={isDemoWorkspace ? <Navigate to="/login" replace /> : <RegisterPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/" element={<Navigate to={signInDestination} replace />} />
      <Route path="/login" element={<Navigate to={signInDestination} replace />} />
      <Route path="/platform" element={<PlatformDashboard />} />
      {isDemoWorkspace && <Route path="/demo/classroom" element={<DemoClassroomEntry />} />}
      <Route path="/register" element={<Navigate to="/dashboard" replace />} />
      <Route
        path="/*"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Routes key={activeSchool?.id}>
                <Route path="/dashboard" element={<RoleDashboard />} />
                <Route
                  path="/users"
                  element={
                    <RequireRole roles={USERS_ROLES}>
                      <ModuleUnavailable />
                    </RequireRole>
                  }
                />
                <Route
                  path="/settings"
                  element={
                    <RequireRole roles={SETTINGS_ROLES}>
                      <ModuleUnavailable />
                    </RequireRole>
                  }
                />
                <Route path="/students" element={<RequireRole roles={['platform_admin', 'school_owner', 'school_admin', 'academic_admin']}><ModuleUnavailable /></RequireRole>} />
                <Route path="/students/:studentId" element={<RequireRole roles={['platform_admin', 'school_owner', 'school_admin', 'academic_admin']}><ModuleUnavailable /></RequireRole>} />
                <Route path="/guardians" element={<RequireRole roles={['platform_admin', 'school_owner', 'school_admin', 'academic_admin']}><ModuleUnavailable /></RequireRole>} />
                <Route path="/staff" element={<RequireRole roles={['platform_admin', 'school_owner', 'school_admin']}><StaffManagementPage /></RequireRole>} />
                <Route path="/schools" element={<RequireRole roles={['platform_admin']}><Navigate to="/platform" replace /></RequireRole>} />
                <Route path="/admissions" element={<RequireRole roles={['platform_admin', 'school_owner', 'school_admin']}><ModuleUnavailable /></RequireRole>} />
                <Route path="/classes" element={<RequireRole roles={['platform_admin', 'school_owner', 'school_admin', 'academic_admin']}><ClassesManagementPage /></RequireRole>} />
                <Route path="/classes/:sectionId/map" element={<RequireRole roles={['platform_admin', 'school_owner', 'school_admin', 'academic_admin', 'teacher']}><ClassroomMapPage /></RequireRole>} />
                <Route path="/enrollments" element={<RequireRole roles={['platform_admin', 'school_owner', 'school_admin', 'academic_admin']}><EnrollmentManagementPage /></RequireRole>} />
                <Route path="/attendance" element={<RequireRole roles={['platform_admin', 'school_owner', 'school_admin', 'academic_admin', 'teacher', 'parent', 'student']}><AttendancePage /></RequireRole>} />
                <Route path="/timetable" element={<RequireRole roles={['platform_admin', 'school_owner', 'school_admin', 'academic_admin', 'teacher', 'parent', 'student']}><TimetablePage /></RequireRole>} />
                <Route path="/assessments" element={<RequireRole roles={['platform_admin', 'school_owner', 'school_admin', 'academic_admin', 'teacher']}><AssessmentsPage /></RequireRole>} />
                <Route path="/results" element={<RequireRole roles={['platform_admin', 'school_owner', 'school_admin', 'academic_admin', 'teacher', 'parent', 'student']}><ResultsPage /></RequireRole>} />
                <Route path="/report-cards" element={<RequireRole roles={['platform_admin', 'school_owner', 'school_admin', 'academic_admin', 'teacher', 'parent', 'student']}><ResultsPage /></RequireRole>} />
                <Route path="/finance" element={<RequireRole roles={FINANCE_ROLES}><FeeCataloguePage /></RequireRole>} />
                <Route path="/announcements" element={<RequireRole roles={ROLE_PRIORITY}><AnnouncementsPage /></RequireRole>} />
                <Route path="/ai" element={<RequireRole roles={MANAGEMENT_ROLES}><AnnouncementAssistantPage /></RequireRole>} />
                <Route path="*" element={<Navigate to="/dashboard" replace />} />
              </Routes>
            </AppLayout>
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}

export default function WorkspaceApp() {
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}
