import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { LoadingSpinner } from '@/components/ui/EmptyState';
import { AcademicWorkflowDemoPage } from '@/pages/AcademicWorkflowDemoPage';

const WorkspaceApp = lazy(() => import('./WorkspaceApp'));

export default function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<div className="p-workspace"><LoadingSpinner /></div>}>
        <Routes>
          <Route path="/demo/academic-workflow" element={<AcademicWorkflowDemoPage />} />
          <Route path="*" element={<WorkspaceApp />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
