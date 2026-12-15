import { Suspense, lazy, type ReactNode } from 'react';
import { Navigate, Routes, Route } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import Login from './pages/Login';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const PublicCheckIn = lazy(() => import('./pages/PublicCheckIn'));
const FaceEnrollment = lazy(() => import('./pages/FaceEnrollment'));
const AttendanceAppealConfirmation = lazy(() => import('./pages/AttendanceAppealConfirmation'));
const ParentActivation = lazy(() => import('./pages/ParentActivation'));
const ParentDashboard = lazy(() => import('./pages/ParentDashboard'));
const ParentPhoneLogin = lazy(() => import('./pages/ParentPhoneLogin'));
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = lazy(() => import('./pages/ResetPassword'));
const StudentPortal = lazy(() => import('./pages/StudentPortal'));
const VerifyDocket = lazy(() => import('./pages/VerifyDocket'));

function RouteLoader() {
  return (
    <div style={{ minHeight: '100vh', display: 'flex', justifyContent: 'center', alignItems: 'center', background: 'var(--bg-primary)' }}>
      <Loader2 size={36} className="animate-spin" color="var(--primary-color)" />
    </div>
  );
}

function RoleRoute({ allowedRoles, children }: { allowedRoles: string[]; children: ReactNode }) {
  const role = sessionStorage.getItem('role');

  if (!sessionStorage.getItem('token')) {
    return <Navigate to="/" replace />;
  }
  if (allowedRoles.includes(role || '')) {
    return children;
  }
  if (role === 'SUPER_ADMIN' || role === 'HOD') {
    return <Navigate to="/admin" replace />;
  }
  if (role === 'LECTURER') {
    return <Navigate to="/dashboard" replace />;
  }
  if (role === 'PARENT') {
    return <Navigate to="/parent" replace />;
  }
  if (role === 'STUDENT') {
    return <Navigate to="/student" replace />;
  }
  return <Navigate to="/" replace />;
}

function App() {
  return (
    <Suspense fallback={<RouteLoader />}>
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/dashboard" element={<RoleRoute allowedRoles={['LECTURER']}><Dashboard /></RoleRoute>} />
        <Route path="/admin" element={<RoleRoute allowedRoles={['SUPER_ADMIN', 'HOD']}><AdminDashboard /></RoleRoute>} />
        <Route path="/parent" element={<RoleRoute allowedRoles={['PARENT']}><ParentDashboard /></RoleRoute>} />
        <Route path="/student" element={<RoleRoute allowedRoles={['STUDENT']}><StudentPortal /></RoleRoute>} />
        <Route path="/verify-docket" element={<VerifyDocket />} />
        <Route path="/parent/login" element={<ParentPhoneLogin />} />
        <Route path="/parent/activate" element={<ParentActivation />} />
        <Route path="/check-in/:token" element={<PublicCheckIn />} />
        <Route path="/enroll/:token" element={<FaceEnrollment />} />
        <Route path="/attendance-appeal/:token" element={<AttendanceAppealConfirmation />} />
      </Routes>
    </Suspense>
  );
}

export default App;
