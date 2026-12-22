// src/app/App.tsx
import { lazy, Suspense, useEffect, useRef } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AccountProvider } from './context/AccountContext';
import { CategoryProvider } from './context/CategoryContext';
import { TransactionProvider } from './context/TransactionContext';
import { TaskProvider } from './context/TaskContext';
import { NoteProvider } from './context/NoteContext';
import { AttachmentProvider } from './context/AttachmentContext';
import { TrashProvider } from './context/TrashContext';
import { Layout } from './components/Layout';
import { RouteErrorBoundary } from './components/RouteErrorBoundary';
import { Loader2 } from 'lucide-react';
import { Toaster } from './components/ui/sonner';
import { Button } from './components/ui/button';

// Lazy-loaded per route so the initial bundle doesn't pull in every page's dependencies.
const Login = lazy(() => import('./pages/Login').then(m => ({ default: m.Login })));
const Register = lazy(() => import('./pages/Register').then(m => ({ default: m.Register })));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword').then(m => ({ default: m.ForgotPassword })));
const ResetPassword = lazy(() => import('./pages/ResetPassword').then(m => ({ default: m.ResetPassword })));
const PINSetup = lazy(() => import('./pages/PINSetup').then(m => ({ default: m.PINSetup })));
const PINLock = lazy(() => import('./pages/PINLock').then(m => ({ default: m.PINLock })));
const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const Accounts = lazy(() => import('./pages/Accounts').then(m => ({ default: m.Accounts })));
const Transactions = lazy(() => import('./pages/Transactions').then(m => ({ default: m.Transactions })));
const TransactionDetail = lazy(() => import('./pages/TransactionDetail').then(m => ({ default: m.TransactionDetail })));
const TransactionImport = lazy(() => import('./pages/TransactionImport').then(m => ({ default: m.TransactionImport })));
const Tasks = lazy(() => import('./pages/Tasks').then(m => ({ default: m.Tasks })));
const TaskDetail = lazy(() => import('./pages/TaskDetail').then(m => ({ default: m.TaskDetail })));
const Notes = lazy(() => import('./pages/Notes').then(m => ({ default: m.Notes })));
const NoteDetail = lazy(() => import('./pages/NoteDetail').then(m => ({ default: m.NoteDetail })));
const Profile = lazy(() => import('./pages/Profile').then(m => ({ default: m.Profile })));
const Settings = lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })));
const Categories = lazy(() => import('./pages/Categories').then(m => ({ default: m.Categories })));
const Trash = lazy(() => import('./pages/Trash').then(m => ({ default: m.Trash })));

function DataProviders({ children }: { children: React.ReactNode }) {
  return (
    <CategoryProvider>
      <AccountProvider>
        <TransactionProvider>
          <TaskProvider>
            <NoteProvider>
              <AttachmentProvider>
                <TrashProvider>
                  {children}
                </TrashProvider>
              </AttachmentProvider>
            </NoteProvider>
          </TaskProvider>
        </TransactionProvider>
      </AccountProvider>
    </CategoryProvider>
  );
}

function LoadingScreen() {
  const { reconnecting } = useAuth();

  // A reload retries at once instead of waiting for supabase's 60 s retry cooldown
  useEffect(() => {
    if (!reconnecting) return;
    const reload = () => window.location.reload();
    window.addEventListener('online', reload);
    return () => window.removeEventListener('online', reload);
  }, [reconnecting]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6 text-center bg-background">
      <Loader2 className="w-8 h-8 animate-spin text-primary" />
      {reconnecting && (
        <div role="status" className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Reconnecting… You are still signed in. Check your internet connection.
          </p>
          <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
            Try again
          </Button>
        </div>
      )}
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, session, loading, profileLoading, hasPin } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingScreen />;
  if (!session) return <Navigate to="/login" replace />;
  if (profileLoading || !user) return <LoadingScreen />;
  if (!hasPin()) return <Navigate to="/pin-setup" replace />;

  const pinUnlocked = sessionStorage.getItem('pinUnlocked');
  if (!pinUnlocked) {
    // Remember where the user was headed so PIN unlock can return them there
    return <Navigate to="/pin-lock" replace state={{ from: location.pathname + location.search }} />;
  }

  return <>{children}</>;
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { user, session, loading, profileLoading, hasPin } = useAuth();

  if (loading) return <LoadingScreen />;

  if (session) {
    if (profileLoading || !user) return <LoadingScreen />;
    if (!hasPin()) return <Navigate to="/pin-setup" replace />;

    const pinUnlocked = sessionStorage.getItem('pinUnlocked');
    if (!pinUnlocked) return <Navigate to="/pin-lock" replace />;

    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

function PINRoute({ children, requireNotUnlocked = false }: {
  children: React.ReactNode;
  requireNotUnlocked?: boolean;
}) {
  const { session, loading, profileLoading, user, hasPin } = useAuth();
  const location = useLocation();

  if (loading) return <LoadingScreen />;
  if (!session) return <Navigate to="/login" replace />;
  if (profileLoading || !user) return <LoadingScreen />;

  if (requireNotUnlocked) {
    const pinUnlocked = sessionStorage.getItem('pinUnlocked');
    const from = (location.state as { from?: string } | null)?.from ?? '/';
    if (pinUnlocked && hasPin()) return <Navigate to={from} replace />;
  }

  return <>{children}</>;
}

const PIN_RELOCK_MS = 5 * 60 * 1000;

// Re-locks the app with the PIN (not a full logout) when the tab has been
// hidden for longer than PIN_RELOCK_MS. hiddenAt lives in sessionStorage so a
// tab discarded and restored by the browser (common on Android) is covered too.
function usePinAutoLock() {
  const navigate = useNavigate();
  const location = useLocation();
  const locationRef = useRef(location);
  locationRef.current = location;

  useEffect(() => {
    const relockIfStale = () => {
      const hiddenAt = Number(sessionStorage.getItem('hiddenAt'));
      sessionStorage.removeItem('hiddenAt');
      if (!hiddenAt || Date.now() - hiddenAt < PIN_RELOCK_MS) return;
      if (!sessionStorage.getItem('pinUnlocked')) return;

      sessionStorage.removeItem('pinUnlocked');
      const { pathname, search } = locationRef.current;
      navigate('/pin-lock', { replace: true, state: { from: pathname + search } });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        sessionStorage.setItem('hiddenAt', String(Date.now()));
      } else {
        relockIfStale();
      }
    };

    relockIfStale();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [navigate]);
}

function AppRoutes() {
  usePinAutoLock();

  return (
    <DataProviders>
      <Suspense fallback={<LoadingScreen />}>
      <Routes>
        {/* Public routes */}
        <Route path="/login"           element={<PublicRoute><Login /></PublicRoute>} />
        <Route path="/register"        element={<PublicRoute><Register /></PublicRoute>} />
        <Route path="/forgot-password" element={<PublicRoute><ForgotPassword /></PublicRoute>} />

        {/* Reset password — tidak pakai PublicRoute agar bisa diakses via link email */}
        <Route path="/reset-password"  element={<ResetPassword />} />

        {/* PIN routes */}
        <Route path="/pin-setup" element={<PINRoute><PINSetup /></PINRoute>} />
        <Route path="/pin-lock"  element={<PINRoute requireNotUnlocked><PINLock /></PINRoute>} />

        {/* Protected routes */}
        <Route path="/"                  element={<ProtectedRoute><Layout><Dashboard /></Layout></ProtectedRoute>} />
        <Route path="/accounts"          element={<ProtectedRoute><Layout><Accounts /></Layout></ProtectedRoute>} />
        <Route path="/transactions"      element={<ProtectedRoute><Layout><Transactions /></Layout></ProtectedRoute>} />
        <Route path="/transactions/new"  element={<ProtectedRoute><Layout><TransactionDetail /></Layout></ProtectedRoute>} />
        <Route path="/transactions/import" element={<ProtectedRoute><Layout><TransactionImport /></Layout></ProtectedRoute>} />
        <Route path="/transactions/:id"  element={<ProtectedRoute><Layout><TransactionDetail /></Layout></ProtectedRoute>} />
        <Route path="/tasks"             element={<ProtectedRoute><Layout><Tasks /></Layout></ProtectedRoute>} />
        <Route path="/tasks/new"         element={<ProtectedRoute><Layout><TaskDetail /></Layout></ProtectedRoute>} />
        <Route path="/tasks/:id"         element={<ProtectedRoute><Layout><TaskDetail /></Layout></ProtectedRoute>} />
        <Route path="/notes"             element={<ProtectedRoute><Layout><Notes /></Layout></ProtectedRoute>} />
        <Route path="/notes/new"         element={<ProtectedRoute><Layout><NoteDetail /></Layout></ProtectedRoute>} />
        <Route path="/notes/:id"         element={<ProtectedRoute><Layout><NoteDetail /></Layout></ProtectedRoute>} />
        <Route path="/profile"           element={<ProtectedRoute><Layout><Profile /></Layout></ProtectedRoute>} />
        <Route path="/settings"          element={<ProtectedRoute><Layout><Settings /></Layout></ProtectedRoute>} />
        <Route path="/categories"        element={<ProtectedRoute><Layout><Categories /></Layout></ProtectedRoute>} />
        <Route path="/trash"             element={<ProtectedRoute><Layout><Trash /></Layout></ProtectedRoute>} />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
    </DataProviders>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Toaster
            position="top-center"
            richColors
            closeButton
            duration={3000}
            toastOptions={{
              style: { fontSize: '14px' },
            }}
          />
          <RouteErrorBoundary>
            <AppRoutes />
          </RouteErrorBoundary>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}