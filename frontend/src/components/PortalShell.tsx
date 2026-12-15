import type { ReactNode } from 'react';
import { BookOpen, ClipboardList, LogOut, LayoutDashboard, Award } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import api from '../lib/api';

export default function PortalShell({ children, title }: { children: ReactNode; title: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const links = [
    { path: '/student', label: 'My attendance', icon: LayoutDashboard },
    { path: '/student#history', label: 'Recent records', icon: ClipboardList },
    { path: '/student#clearance', label: 'Exam clearance', icon: Award },
  ];
  const logout = async () => {
    try { await api.post('/logout'); } finally {
      ['token', 'role', 'userId', 'userName', 'userEmail', 'department', 'countme_profile', 'countme_preferences'].forEach(key => sessionStorage.removeItem(key));
      navigate('/', { replace: true });
    }
  };

  return <div className="portal-shell">
    <aside className="portal-sidebar">
      <div className="portal-brand"><BookOpen size={25} /><div><strong>CountMe</strong><small>Student portal</small></div></div>
      <nav aria-label="Student navigation">
        {links.map(({ path, label, icon: Icon }) => <a key={path} href={path} className={location.pathname === '/student' && (path === '/student' || location.hash === path.split('#')[1]) ? 'active' : ''}>
          <Icon size={18} /><span>{label}</span>
        </a>)}
      </nav>
      <button className="portal-logout" onClick={logout}><LogOut size={17} /> Sign out</button>
    </aside>
    <main className="portal-main">
      <header className="portal-header"><div><p>COUNTME / STUDENT</p><h1>{title}</h1></div><span className="portal-user">{sessionStorage.getItem('userName') || 'Student'}</span></header>
      {children}
    </main>
  </div>;
}
