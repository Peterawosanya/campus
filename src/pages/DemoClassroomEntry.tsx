import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Button } from '@/components/ui';
import { demoClassroomPath } from '@/config/workspace';
import { useAuth } from '@/context/AuthContext';

export function DemoClassroomEntry() {
  const { activeRoles, signIn } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  if (activeRoles.some((role) => ['teacher', 'platform_admin', 'school_owner', 'school_admin', 'academic_admin'].includes(role))) {
    return <Navigate to={demoClassroomPath} replace />;
  }
  async function openClassroom() {
    setLoading(true);
    setError('');
    const result = await signIn('teacher@cedarfield.edu.ng', 'cedarfield2026');
    setError(result.error ?? '');
    setLoading(false);
  }
  return (
    <main className="mx-auto max-w-xl space-y-5 p-workspace">
      <h1 className="font-display text-4xl">Cedarfield Classroom Map</h1>
      <p>Explore the seating plan for Primary 4 A with fictional pupils.</p>
      <Button loading={loading} onClick={() => void openClassroom()}>Open as demo teacher</Button>
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
