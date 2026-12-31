import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Folder,
  FolderPlus,
  Globe,
  History,
  Layers,
  Plus,
  Search,
  Settings,
  Terminal,
  Trash2,
  Variable,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Badge, Button, Input } from '../common';
import './CommandPalette.css';

interface PaletteItem {
  id: string;
  category:
    | 'Commands'
    | 'Collections'
    | 'Saved Requests'
    | 'History'
    | 'Environments'
    | 'Environment Variables';
  title: string;
  subtitle?: string;
  badgeText?: string;
  badgeTone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';
  icon: ReactNode;
  onSelect: () => void;
}

function highlightText(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;

  const lowerText = text.toLowerCase();
  const lowerQuery = q.toLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  let idx = lowerText.indexOf(lowerQuery, cursor);

  while (idx !== -1) {
    if (idx > cursor) {
      parts.push(text.slice(cursor, idx));
    }
    parts.push(
      <mark key={`${idx}-${cursor}`} className="af-cp-mark">
        {text.slice(idx, idx + q.length)}
      </mark>
    );
    cursor = idx + q.length;
    idx = lowerText.indexOf(lowerQuery, cursor);
  }

  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }

  return parts.length > 0 ? parts : text;
}

export function CommandPalette() {
  const navigate = useNavigate();
  const {
    isCommandPaletteOpen,
    setIsCommandPaletteOpen,
    collections,
    history,
    environments,
    activeEnvironmentId,
    setActiveEnvironmentId,
    resetActiveRequest,
    createCollection,
    loadSavedRequest,
    restoreHistoryEntry,
    clearHistory,
  } = useApp();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [isCreatingCollection, setIsCreatingCollection] = useState(false);
  const [newColName, setNewColName] = useState('');
  const [colError, setColError] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Map<number, HTMLButtonElement>>(new Map());

  const closePalette = () => {
    setIsCommandPaletteOpen(false);
    setQuery('');
    setSelectedIndex(0);
    setIsCreatingCollection(false);
    setNewColName('');
    setColError(null);
  };

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [setIsCommandPaletteOpen]);

  // Focus search input on open
  useEffect(() => {
    if (isCommandPaletteOpen) {
      setQuery('');
      setSelectedIndex(0);
      setIsCreatingCollection(false);
      window.setTimeout(() => searchInputRef.current?.focus(), 0);
    }
  }, [isCommandPaletteOpen]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const results: PaletteItem[] = [];

    const commands: PaletteItem[] = [
      {
        id: 'cmd-new-request',
        category: 'Commands',
        title: 'Create New Request',
        subtitle: 'Reset workspace to a blank HTTP request',
        icon: <Plus size={15} />,
        onSelect: () => {
          resetActiveRequest();
          navigate('/');
          closePalette();
        },
      },
      {
        id: 'cmd-new-collection',
        category: 'Commands',
        title: 'Create New Collection',
        subtitle: 'Add a new collection folder',
        icon: <FolderPlus size={15} />,
        onSelect: () => {
          setIsCreatingCollection(true);
          setNewColName('');
          setColError(null);
        },
      },
      {
        id: 'cmd-open-collections',
        category: 'Commands',
        title: 'Open Collections',
        subtitle: 'Manage saved requests and import/export',
        icon: <Folder size={15} />,
        onSelect: () => {
          navigate('/collections');
          closePalette();
        },
      },
      {
        id: 'cmd-open-history',
        category: 'Commands',
        title: 'Open History',
        subtitle: 'View executed API requests',
        icon: <History size={15} />,
        onSelect: () => {
          navigate('/history');
          closePalette();
        },
      },
      {
        id: 'cmd-open-environments',
        category: 'Commands',
        title: 'Open Environments',
        subtitle: 'Manage environment variables',
        icon: <Layers size={15} />,
        onSelect: () => {
          navigate('/environments');
          closePalette();
        },
      },
      {
        id: 'cmd-open-settings',
        category: 'Commands',
        title: 'Open Settings',
        subtitle: 'Configure timeouts and editor preferences',
        icon: <Settings size={15} />,
        onSelect: () => {
          navigate('/settings');
          closePalette();
        },
      },
      ...environments.map((env) => ({
        id: `cmd-switch-env-${env.id}`,
        category: 'Commands' as const,
        title: `Switch Environment: ${env.name}`,
        subtitle:
          env.id === activeEnvironmentId
            ? 'Currently active environment'
            : `Activate ${env.name} (${env.variables.length} variables)`,
        badgeText: env.id === activeEnvironmentId ? 'Active' : undefined,
        badgeTone: 'success' as const,
        icon: <Globe size={15} />,
        onSelect: () => {
          setActiveEnvironmentId(env.id);
          closePalette();
        },
      })),
    ];

    if (history.length > 0) {
      commands.push({
        id: 'cmd-clear-history',
        category: 'Commands',
        title: 'Clear Request History',
        subtitle: `Remove all ${history.length} recorded history entries`,
        icon: <Trash2 size={15} />,
        onSelect: () => {
          clearHistory();
          closePalette();
        },
      });
    }

    for (const cmd of commands) {
      if (
        !q ||
        cmd.title.toLowerCase().includes(q) ||
        (cmd.subtitle?.toLowerCase().includes(q) ?? false)
      ) {
        results.push(cmd);
      }
    }

    if (q) {
      // Collections
      for (const col of collections) {
        if (col.name.toLowerCase().includes(q)) {
          results.push({
            id: `col-${col.id}`,
            category: 'Collections',
            title: col.name,
            subtitle: `${col.requests.length} saved requests`,
            icon: <Folder size={15} />,
            onSelect: () => {
              navigate('/collections');
              closePalette();
            },
          });
        }

        // Saved Requests (match name or URL)
        for (const req of col.requests) {
          if (
            req.name.toLowerCase().includes(q) ||
            req.url.toLowerCase().includes(q)
          ) {
            results.push({
              id: `saved-${req.id}`,
              category: 'Saved Requests',
              title: req.name,
              subtitle: `${col.name} • ${req.url}`,
              badgeText: req.method,
              badgeTone: req.method,
              icon: <Terminal size={15} />,
              onSelect: () => {
                loadSavedRequest(req);
                navigate('/');
                closePalette();
              },
            });
          }
        }
      }

      // History
      for (const entry of history) {
        if (
          entry.url.toLowerCase().includes(q) ||
          entry.method.toLowerCase().includes(q)
        ) {
          results.push({
            id: `hist-${entry.id}`,
            category: 'History',
            title: entry.url,
            subtitle: `${entry.status !== null ? entry.status : 'Failed'} • ${entry.timeMs} ms`,
            badgeText: entry.method,
            badgeTone: entry.method,
            icon: <History size={15} />,
            onSelect: async () => {
              await restoreHistoryEntry(entry);
              navigate('/');
              closePalette();
            },
          });
        }
      }

      // Environments & Variables
      for (const env of environments) {
        if (env.name.toLowerCase().includes(q)) {
          results.push({
            id: `env-${env.id}`,
            category: 'Environments',
            title: env.name,
            subtitle: `${env.variables.length} variables`,
            badgeText: env.id === activeEnvironmentId ? 'Active' : undefined,
            badgeTone: 'success',
            icon: <Layers size={15} />,
            onSelect: () => {
              navigate('/environments');
              closePalette();
            },
          });
        }

        for (const variable of env.variables) {
          if (variable.key.trim() && variable.key.toLowerCase().includes(q)) {
            results.push({
              id: `var-${env.id}-${variable.id}`,
              category: 'Environment Variables',
              title: variable.key,
              subtitle: `${env.name} = ${variable.value || '(empty)'}`,
              icon: <Variable size={15} />,
              onSelect: () => {
                navigate('/environments');
                closePalette();
              },
            });
          }
        }
      }
    }

    return results;
  }, [
    query,
    collections,
    history,
    environments,
    activeEnvironmentId,
    navigate,
    resetActiveRequest,
    setActiveEnvironmentId,
    loadSavedRequest,
    restoreHistoryEntry,
    clearHistory,
  ]);

  // Clamp selectedIndex when items change
  useEffect(() => {
    setSelectedIndex((prev) => {
      if (items.length === 0) return 0;
      return Math.min(prev, items.length - 1);
    });
  }, [items.length]);

  // Scroll highlighted item into view
  useEffect(() => {
    const el = itemRefs.current.get(selectedIndex);
    el?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex]);

  // Keyboard navigation only while palette is open
  useEffect(() => {
    if (!isCommandPaletteOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (isCreatingCollection) {
          setIsCreatingCollection(false);
          setColError(null);
          window.setTimeout(() => searchInputRef.current?.focus(), 0);
        } else {
          closePalette();
        }
        return;
      }

      if (isCreatingCollection) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (items.length > 0) {
          setSelectedIndex((prev) => (prev + 1) % items.length);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (items.length > 0) {
          setSelectedIndex((prev) => (prev - 1 + items.length) % items.length);
        }
      } else if (e.key === 'Enter') {
        if (items.length > 0 && items[selectedIndex]) {
          e.preventDefault();
          items[selectedIndex].onSelect();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCommandPaletteOpen, isCreatingCollection, items, selectedIndex]);

  if (!isCommandPaletteOpen) return null;

  const handleCreateCollectionSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await createCollection(newColName);
    if (!res.ok) {
      setColError(res.error ?? 'Collection name cannot be empty.');
      return;
    }
    closePalette();
    navigate('/collections');
  };

  // Group items by category while preserving flat indices for keyboard navigation
  const groupedSections: { category: PaletteItem['category']; entries: { item: PaletteItem; flatIndex: number }[] }[] = [];
  const sectionMap = new Map<PaletteItem['category'], { item: PaletteItem; flatIndex: number }[]>();

  items.forEach((item, flatIndex) => {
    let list = sectionMap.get(item.category);
    if (!list) {
      list = [];
      sectionMap.set(item.category, list);
      groupedSections.push({ category: item.category, entries: list });
    }
    list.push({ item, flatIndex });
  });

  return (
    <div
      className="af-cp-backdrop"
      onClick={closePalette}
      role="presentation"
    >
      <div
        className="af-cp-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Global Search and Command Palette"
        onClick={(e) => e.stopPropagation()}
      >
        {isCreatingCollection ? (
          <form className="af-cp-create" onSubmit={handleCreateCollectionSubmit}>
            <div className="af-cp-create__header">
              <span className="af-cp-create__title">Create New Collection</span>
              <button
                type="button"
                className="af-cp-clear"
                onClick={() => setIsCreatingCollection(false)}
                aria-label="Back to search"
              >
                <X size={16} />
              </button>
            </div>
            <Input
              id="cp-new-col"
              placeholder="Collection name..."
              value={newColName}
              onChange={(e) => {
                setNewColName(e.target.value);
                if (colError) setColError(null);
              }}
              autoFocus
            />
            {colError && <div className="af-cp-create__error">{colError}</div>}
            <div className="af-cp-create__actions">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIsCreatingCollection(false)}
              >
                Back
              </Button>
              <Button type="submit" variant="primary" size="sm">
                Create Collection
              </Button>
            </div>
          </form>
        ) : (
          <>
            <div className="af-cp-search-bar">
              <Search size={16} className="af-cp-search-icon" />
              <input
                ref={searchInputRef}
                type="text"
                className="af-cp-input"
                placeholder="Search collections, requests, history, environments, or run a command..."
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
              />
              {query && (
                <button
                  type="button"
                  className="af-cp-clear"
                  onClick={() => {
                    setQuery('');
                    setSelectedIndex(0);
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            <div className="af-cp-results">
              {items.length === 0 ? (
                <div className="af-cp-empty">
                  No results found for &quot;{query}&quot;. Try searching a collection, URL, environment, or command.
                </div>
              ) : (
                groupedSections.map((section) => (
                  <div key={section.category} className="af-cp-group">
                    <div className="af-cp-group__label">{section.category}</div>
                    {section.entries.map(({ item, flatIndex }) => {
                      const isSelected = flatIndex === selectedIndex;
                      return (
                        <button
                          key={item.id}
                          ref={(el) => {
                            if (el) itemRefs.current.set(flatIndex, el);
                            else itemRefs.current.delete(flatIndex);
                          }}
                          type="button"
                          className={`af-cp-item ${isSelected ? 'af-cp-item--selected' : ''}`}
                          onMouseEnter={() => setSelectedIndex(flatIndex)}
                          onClick={item.onSelect}
                        >
                          <span className="af-cp-item__icon">{item.icon}</span>
                          <div className="af-cp-item__text">
                            <span className="af-cp-item__title">
                              {highlightText(item.title, query)}
                            </span>
                            {item.subtitle && (
                              <span className="af-cp-item__sub">
                                {highlightText(item.subtitle, query)}
                              </span>
                            )}
                          </div>
                          {item.badgeText && (
                            <Badge tone={item.badgeTone ?? 'neutral'}>
                              {item.badgeText}
                            </Badge>
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>

            <div className="af-cp-footer">
              <div className="af-cp-hints">
                <span><kbd>↑↓</kbd> Navigate</span>
                <span><kbd>↵</kbd> Execute</span>
                <span><kbd>Esc</kbd> Close</span>
              </div>
              <span className="af-cp-count mono">{items.length} results</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
