import { useLocation, useNavigate } from 'react-router-dom';
import { Globe, LogOut, Menu, Plus, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../../context/AuthContext';
import { Button, Select } from '../common';
import './Header.css';

const ROUTE_TITLES: Record<string, string> = {
  '/': 'API Workspace',
  '/collections': 'Collections',
  '/history': 'History',
  '/environments': 'Environments',
  '/settings': 'Settings',
};

export function Header() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const {
    environments,
    activeEnvironmentId,
    setActiveEnvironmentId,
    setIsSidebarOpen,
    setIsCommandPaletteOpen,
    resetActiveRequest,
  } = useApp();

  const isMac =
    typeof navigator !== 'undefined' &&
    navigator.userAgent.toUpperCase().includes('MAC');

  const pageTitle = ROUTE_TITLES[location.pathname] ?? 'APIForge';

  const envOptions =
    environments.length > 0
      ? environments.map((env) => ({
          value: env.id,
          label: env.name,
        }))
      : [{ value: '', label: 'No Environment' }];

  return (
    <header className="af-header">
      <div className="af-header__left">
        <button
          type="button"
          className="af-header__menu-btn"
          onClick={() => setIsSidebarOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
        >
          <Menu size={20} />
        </button>
        <h1 className="af-header__title">{pageTitle}</h1>
      </div>

      <div className="af-header__right">
        <button
          type="button"
          className="af-header__search-trigger"
          onClick={() => setIsCommandPaletteOpen(true)}
          aria-label="Open global search and command palette"
        >
          <Search size={14} />
          <span className="af-header__search-text">Search or command...</span>
          <kbd className="af-header__kbd">{isMac ? '⌘K' : 'Ctrl+K'}</kbd>
        </button>

        <div className="af-header__env">
          <Globe size={15} className="af-header__env-icon" />
          <Select
            aria-label="Active Environment"
            value={activeEnvironmentId}
            onChange={(e) => setActiveEnvironmentId(e.target.value)}
            options={envOptions}
          />
        </div>

        <Button
          variant="primary"
          size="sm"
          leftIcon={<Plus size={15} />}
          onClick={() => {
            resetActiveRequest();
            navigate('/');
          }}
        >
          New Request
        </Button>

        {user && (
          <Button
            variant="ghost"
            size="sm"
            leftIcon={<LogOut size={14} />}
            title={`Signed in as ${user.email}`}
            onClick={() => {
              void logout();
            }}
          >
            Sign Out
          </Button>
        )}
      </div>
    </header>
  );
}
