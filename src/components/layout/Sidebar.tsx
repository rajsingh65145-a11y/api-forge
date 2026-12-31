import { useEffect, useState, type FormEvent } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  FolderKanban,
  History,
  Layers,
  Pencil,
  Plus,
  Settings,
  Terminal,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { SavedRequest } from '../../types/api';
import { Badge } from '../common';
import './Sidebar.css';

interface NavItem {
  to: string;
  label: string;
  icon: typeof Terminal;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'API Workspace', icon: Terminal, end: true },
  { to: '/collections', label: 'Collections', icon: FolderKanban },
  { to: '/history', label: 'History', icon: History },
  { to: '/environments', label: 'Environments', icon: Layers },
  { to: '/settings', label: 'Settings', icon: Settings },
];

export function Sidebar() {
  const navigate = useNavigate();
  const {
    isSidebarOpen,
    setIsSidebarOpen,
    collections,
    activeRequest,
    createCollection,
    renameCollection,
    deleteCollection,
    renameSavedRequest,
    deleteSavedRequest,
    loadSavedRequest,
  } = useApp();

  const [expandedCols, setExpandedCols] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    if (collections[0]) {
      initial[collections[0].id] = true;
    }
    return initial;
  });

  const [isAddingCol, setIsAddingCol] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [colError, setColError] = useState<string | null>(null);

  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [editingColName, setEditingColName] = useState('');

  const [editingReqId, setEditingReqId] = useState<string | null>(null);
  const [editingReqName, setEditingReqName] = useState('');

  const closeSidebar = () => setIsSidebarOpen(false);

  useEffect(() => {
    if (!isSidebarOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSidebarOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSidebarOpen, setIsSidebarOpen]);

  const toggleCollection = (id: string) => {
    setExpandedCols((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCreateCollection = async (e: FormEvent) => {
    e.preventDefault();
    const res = await createCollection(newColName);
    if (!res.ok || !res.data) {
      setColError(res.error ?? 'Collection name cannot be empty.');
      return;
    }
    setExpandedCols((prev) => ({ ...prev, [res.data!.id]: true }));
    setNewColName('');
    setColError(null);
    setIsAddingCol(false);
  };

  const handleRenameCollection = async (colId: string) => {
    const res = await renameCollection(colId, editingColName);
    if (res.ok) {
      setEditingColId(null);
    }
  };

  const handleRenameRequest = async (colId: string, reqId: string) => {
    const res = await renameSavedRequest(colId, reqId, editingReqName);
    if (res.ok) {
      setEditingReqId(null);
    }
  };

  const handleLoadRequest = (req: SavedRequest) => {
    loadSavedRequest(req);
    navigate('/');
    closeSidebar();
  };

  return (
    <>
      {isSidebarOpen && (
        <div
          className="af-sidebar-backdrop"
          onClick={closeSidebar}
          aria-hidden="true"
        />
      )}

      <aside
        className={`af-sidebar ${isSidebarOpen ? 'af-sidebar--open' : ''}`}
        aria-label="Primary Navigation"
      >
        <div className="af-sidebar__brand">
          <div className="af-sidebar__logo">
            <Zap size={18} />
          </div>
          <div className="af-sidebar__brand-text">
            <span className="af-sidebar__title">APIForge</span>
            <span className="af-sidebar__version">v0.1.0</span>
          </div>
          <button
            type="button"
            className="af-sidebar__close"
            onClick={closeSidebar}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <div className="af-sidebar__scroll">
          <nav className="af-sidebar__nav">
            <div className="af-sidebar__section-label">Workspace</div>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={closeSidebar}
                  className={({ isActive }) =>
                    `af-sidebar__link ${isActive ? 'af-sidebar__link--active' : ''}`
                  }
                >
                  <Icon size={17} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="af-sidebar__collections">
            <div className="af-sidebar__col-header">
              <span className="af-sidebar__section-label" style={{ padding: 0 }}>
                Collections
              </span>
              <button
                type="button"
                className="af-sidebar__icon-btn"
                title="New Collection"
                aria-label="New Collection"
                onClick={() => {
                  setIsAddingCol((prev) => !prev);
                  setColError(null);
                  setNewColName('');
                }}
              >
                <Plus size={14} />
              </button>
            </div>

            {isAddingCol && (
              <form className="af-sidebar__new-col" onSubmit={handleCreateCollection}>
                <div className="af-sidebar__inline-form">
                  <input
                    type="text"
                    className="af-sidebar__inline-input"
                    placeholder="Collection name..."
                    value={newColName}
                    onChange={(e) => {
                      setNewColName(e.target.value);
                      if (colError) setColError(null);
                    }}
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="af-sidebar__icon-btn af-sidebar__icon-btn--accent"
                    aria-label="Confirm create collection"
                  >
                    <Check size={14} />
                  </button>
                  <button
                    type="button"
                    className="af-sidebar__icon-btn"
                    aria-label="Cancel create collection"
                    onClick={() => {
                      setIsAddingCol(false);
                      setColError(null);
                    }}
                  >
                    <X size={14} />
                  </button>
                </div>
                {colError && <span className="af-sidebar__inline-error">{colError}</span>}
              </form>
            )}

            {collections.length === 0 ? (
              <div className="af-sidebar__empty-cols">
                No collections yet. Click + to create one.
              </div>
            ) : (
              <div className="af-sidebar__col-list">
                {collections.map((col) => {
                  const isExpanded = Boolean(expandedCols[col.id]);
                  const isEditing = editingColId === col.id;

                  return (
                    <div key={col.id} className="af-sidebar__col-group">
                      <div className="af-sidebar__col-row">
                        <button
                          type="button"
                          className="af-sidebar__col-toggle"
                          onClick={() => toggleCollection(col.id)}
                          aria-expanded={isExpanded}
                        >
                          {isExpanded ? (
                            <ChevronDown size={14} />
                          ) : (
                            <ChevronRight size={14} />
                          )}
                          <Folder size={14} className="af-sidebar__folder-icon" />
                        </button>

                        {isEditing ? (
                          <div className="af-sidebar__inline-form af-sidebar__inline-form--grow">
                            <input
                              type="text"
                              className="af-sidebar__inline-input"
                              value={editingColName}
                              onChange={(e) => setEditingColName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleRenameCollection(col.id);
                                if (e.key === 'Escape') setEditingColId(null);
                              }}
                              autoFocus
                            />
                            <button
                              type="button"
                              className="af-sidebar__icon-btn af-sidebar__icon-btn--accent"
                              onClick={() => handleRenameCollection(col.id)}
                              aria-label="Save collection name"
                            >
                              <Check size={13} />
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="af-sidebar__col-name"
                              onClick={() => toggleCollection(col.id)}
                              title={col.name}
                            >
                              <span>{col.name}</span>
                            </button>
                            <span className="af-sidebar__col-count mono">
                              {col.requests.length}
                            </span>
                            <div className="af-sidebar__row-actions">
                              <button
                                type="button"
                                className="af-sidebar__icon-btn"
                                title="Rename collection"
                                aria-label={`Rename ${col.name}`}
                                onClick={() => {
                                  setEditingColId(col.id);
                                  setEditingColName(col.name);
                                }}
                              >
                                <Pencil size={12} />
                              </button>
                              <button
                                type="button"
                                className="af-sidebar__icon-btn af-sidebar__icon-btn--danger"
                                title="Delete collection"
                                aria-label={`Delete ${col.name}`}
                                onClick={() => deleteCollection(col.id)}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </>
                        )}
                      </div>

                      {isExpanded && (
                        <div className="af-sidebar__req-list">
                          {col.requests.length === 0 ? (
                            <div className="af-sidebar__empty-reqs">No saved requests</div>
                          ) : (
                            col.requests.map((req) => {
                              const isReqEditing = editingReqId === req.id;
                              const isActiveReq = activeRequest.id === req.id;

                              return (
                                <div
                                  key={req.id}
                                  className={`af-sidebar__req-row ${
                                    isActiveReq ? 'af-sidebar__req-row--active' : ''
                                  }`}
                                >
                                  {isReqEditing ? (
                                    <div className="af-sidebar__inline-form af-sidebar__inline-form--grow">
                                      <input
                                        type="text"
                                        className="af-sidebar__inline-input"
                                        value={editingReqName}
                                        onChange={(e) => setEditingReqName(e.target.value)}
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            handleRenameRequest(col.id, req.id);
                                          }
                                          if (e.key === 'Escape') setEditingReqId(null);
                                        }}
                                        autoFocus
                                      />
                                      <button
                                        type="button"
                                        className="af-sidebar__icon-btn af-sidebar__icon-btn--accent"
                                        onClick={() => handleRenameRequest(col.id, req.id)}
                                        aria-label="Save request name"
                                      >
                                        <Check size={12} />
                                      </button>
                                    </div>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        className="af-sidebar__req-btn"
                                        onClick={() => handleLoadRequest(req)}
                                        title={`${req.method} ${req.url}`}
                                      >
                                        <Badge tone={req.method} className="af-sidebar__method">
                                          {req.method}
                                        </Badge>
                                        <span className="af-sidebar__req-name">{req.name}</span>
                                      </button>
                                      <div className="af-sidebar__row-actions">
                                        <button
                                          type="button"
                                          className="af-sidebar__icon-btn"
                                          title="Rename request"
                                          aria-label={`Rename ${req.name}`}
                                          onClick={() => {
                                            setEditingReqId(req.id);
                                            setEditingReqName(req.name);
                                          }}
                                        >
                                          <Pencil size={12} />
                                        </button>
                                        <button
                                          type="button"
                                          className="af-sidebar__icon-btn af-sidebar__icon-btn--danger"
                                          title="Delete request"
                                          aria-label={`Delete ${req.name}`}
                                          onClick={() => deleteSavedRequest(col.id, req.id)}
                                        >
                                          <Trash2 size={12} />
                                        </button>
                                      </div>
                                    </>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="af-sidebar__footer">
          <div className="af-sidebar__stat">
            <span>Collections</span>
            <span className="mono">{collections.length}</span>
          </div>
          <div className="af-sidebar__stat">
            <span>Saved Requests</span>
            <span className="mono">
              {collections.reduce((sum, c) => sum + c.requests.length, 0)}
            </span>
          </div>
        </div>
      </aside>
    </>
  );
}
