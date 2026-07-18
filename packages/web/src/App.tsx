import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import WeeklyView from './pages/WeeklyView';
import LogWorkout from './pages/LogWorkout';

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/week" element={<WeeklyView />} />
        <Route path="/log" element={<LogWorkout />} />
        <Route path="/log/:planWorkoutId" element={<LogWorkout />} />
      </Routes>
    </Layout>
  );
}
