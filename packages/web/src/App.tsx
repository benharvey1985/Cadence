import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import WeeklyView from './pages/WeeklyView';
import LogWorkout from './pages/LogWorkout';
import Clubs from './pages/Clubs';
import ClubDetail from './pages/ClubDetail';
import Friends from './pages/Friends';
import Feed from './pages/Feed';
import Messages from './pages/Messages';
import MessageThread from './pages/MessageThread';

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/week" element={<WeeklyView />} />
        <Route path="/log" element={<LogWorkout />} />
        <Route path="/log/:planWorkoutId" element={<LogWorkout />} />
        <Route path="/clubs" element={<Clubs />} />
        <Route path="/clubs/:id" element={<ClubDetail />} />
        <Route path="/friends" element={<Friends />} />
        <Route path="/feed" element={<Feed />} />
        <Route path="/messages" element={<Messages />} />
        <Route path="/messages/:userId" element={<MessageThread />} />
      </Routes>
    </Layout>
  );
}
