import { Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Layout from './components/Layout';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import Plans from './pages/Plans';
import WeeklyView from './pages/WeeklyView';
import LogWorkout from './pages/LogWorkout';
import Clubs from './pages/Clubs';
import ClubDetail from './pages/ClubDetail';
import Friends from './pages/Friends';
import Feed from './pages/Feed';
import Messages from './pages/Messages';
import MessageThread from './pages/MessageThread';
import AdminLayout from './pages/admin/Layout';
import AdminUsers from './pages/admin/Users';
import AdminHealth from './pages/admin/Health';
import AdminBackups from './pages/admin/Backups';
import AdminLogs from './pages/admin/Logs';

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route element={<ProtectedRoute />}>
          <Route element={<Layout />}>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/plans" element={<Plans />} />
            <Route path="/week" element={<WeeklyView />} />
            <Route path="/log" element={<LogWorkout />} />
            <Route path="/log/:planWorkoutId" element={<LogWorkout />} />
            <Route path="/clubs" element={<Clubs />} />
            <Route path="/clubs/:id" element={<ClubDetail />} />
            <Route path="/friends" element={<Friends />} />
            <Route path="/feed" element={<Feed />} />
            <Route path="/messages" element={<Messages />} />
            <Route path="/messages/:userId" element={<MessageThread />} />
            <Route path="/admin" element={<Navigate to="/admin/users" replace />} />
            <Route path="/admin/users" element={<AdminLayout><AdminUsers /></AdminLayout>} />
            <Route path="/admin/health" element={<AdminLayout><AdminHealth /></AdminLayout>} />
            <Route path="/admin/backups" element={<AdminLayout><AdminBackups /></AdminLayout>} />
            <Route path="/admin/logs" element={<AdminLayout><AdminLogs /></AdminLayout>} />
          </Route>
        </Route>
      </Routes>
    </AuthProvider>
  );
}
