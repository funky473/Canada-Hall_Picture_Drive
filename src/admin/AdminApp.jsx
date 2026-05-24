import { useState, useEffect } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from '../firebase';
import LoginView from './LoginView';
import MediaGrid from './MediaGrid';
import './Admin.css';

export default function AdminApp() {
  const [user,    setUser]    = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    return onAuthStateChanged(auth, (u) => {
      setUser(u);
      setLoading(false);
    });
  }, []);

  if (loading) {
    return (
      <div className="admin-wrap" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div className="admin-spinner" />
      </div>
    );
  }

  if (!user) return <LoginView />;

  return (
    <div className="admin-wrap">
      <header className="admin-header">
        <img src="/guild-logo.png" alt="UWI Guild STA" className="admin-header-logo" />
        <div className="admin-header-title">
          Admin Dashboard
          <span>UWI Guild STA · Media Drive · Games 2026</span>
        </div>
        <span className="admin-user-email">{user.email}</span>
        <button className="admin-logout-btn" onClick={() => signOut(auth)}>
          Sign out
        </button>
      </header>

      <MediaGrid />
    </div>
  );
}
