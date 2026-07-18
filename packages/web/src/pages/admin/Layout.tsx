import { type ReactNode } from 'react';
import AdminNav from '../../components/admin/AdminNav';

interface AdminLayoutProps {
  children: ReactNode;
}

const containerStyle: React.CSSProperties = {
  display: 'flex',
  gap: '24px',
  alignItems: 'flex-start',
};

const contentStyle: React.CSSProperties = {
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  gap: '20px',
};

export default function AdminLayout({ children }: AdminLayoutProps) {
  return (
    <div style={containerStyle}>
      <AdminNav />
      <div style={contentStyle}>{children}</div>
    </div>
  );
}
