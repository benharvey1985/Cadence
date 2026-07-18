import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import WeeklyView from './pages/WeeklyView';
import LogWorkout from './pages/LogWorkout';

function DashboardPlaceholder() {
  return <div>Dashboard</div>;
}

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<DashboardPlaceholder />} />
        <Route path="/week" element={<WeeklyView />} />
        <Route path="/log" element={<LogWorkout />} />
        <Route path="/log/:planWorkoutId" element={<LogWorkout />} />
      </Routes>
    </Layout>
  );
}
