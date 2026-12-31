import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthScreen } from './components/auth/AuthScreen';
import { ErrorBoundary } from './components/common';
import { AppLayout } from './components/layout';
import { AppProvider } from './context/AppContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WorkspacePage } from './pages/WorkspacePage';

const CollectionsPage = lazy(() =>
  import('./pages/CollectionsPage').then((m) => ({ default: m.CollectionsPage }))
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage }))
);
const EnvironmentsPage = lazy(() =>
  import('./pages/EnvironmentsPage').then((m) => ({ default: m.EnvironmentsPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

function RouteLoadingFallback() {
  return (
    <div
      style={{
        padding: 'var(--space-6)',
        color: 'var(--text-secondary)',
        fontSize: 'var(--text-sm)',
      }}
    >
      Loading view...
    </div>
  );
}

function AuthenticatedApp() {
  const { user, isAuthLoading } = useAuth();

  if (isAuthLoading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'var(--bg-app)',
          color: 'var(--text-secondary)',
          fontSize: 'var(--text-sm)',
        }}
      >
        Restoring session...
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  return (
    <AppProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteLoadingFallback />}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="/" element={<WorkspacePage />} />
              <Route path="/collections" element={<CollectionsPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/environments" element={<EnvironmentsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AppProvider>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AuthenticatedApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
