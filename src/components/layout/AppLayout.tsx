import { Outlet } from 'react-router-dom';
import { CommandPalette } from './CommandPalette';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import './AppLayout.css';

export function AppLayout() {
  return (
    <div className="af-layout">
      <Sidebar />
      <div className="af-layout__main">
        <Header />
        <main className="af-layout__content">
          <Outlet />
        </main>
      </div>
      <CommandPalette />
    </div>
  );
}
