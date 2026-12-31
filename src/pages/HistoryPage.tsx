import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Clock,
  History as HistoryIcon,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import type { HttpMethod } from '../types/api';
import { Badge, Button, Card, EmptyState, Input, Select } from '../components/common';
import './Pages.css';
import './HistoryPage.css';

type MethodFilter = 'ALL' | HttpMethod;

const METHOD_FILTER_OPTIONS: { value: MethodFilter; label: string }[] = [
  { value: 'ALL', label: 'All Methods' },
  { value: 'GET', label: 'GET' },
  { value: 'POST', label: 'POST' },
  { value: 'PUT', label: 'PUT' },
  { value: 'PATCH', label: 'PATCH' },
  { value: 'DELETE', label: 'DELETE' },
];

function formatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function HistoryPage() {
  const navigate = useNavigate();
  const { history, deleteHistoryEntry, clearHistory, restoreHistoryEntry } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [methodFilter, setMethodFilter] = useState<MethodFilter>('ALL');

  const filteredHistory = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return history.filter((entry) => {
      const matchesMethod =
        methodFilter === 'ALL' || entry.method === methodFilter;
      const matchesQuery =
        !query || entry.url.toLowerCase().includes(query);
      return matchesMethod && matchesQuery;
    });
  }, [history, searchQuery, methodFilter]);

  const hasFilters = searchQuery.trim() !== '' || methodFilter !== 'ALL';

  return (
    <div className="af-page">
      <div className="af-page__header">
        <div>
          <h2 className="af-page__title">Request History</h2>
          <p className="af-page__subtitle">
            Automatically recorded API requests (latest 100 entries). Click any entry to restore it in the workspace.
          </p>
        </div>

        <Button
          variant="danger"
          leftIcon={<Trash2 size={15} />}
          disabled={history.length === 0}
          onClick={clearHistory}
        >
          Clear All History
        </Button>
      </div>

      {history.length > 0 && (
        <Card padding="sm">
          <div className="af-history__toolbar">
            <div className="af-history__search">
              <Input
                aria-label="Search history by URL"
                leftIcon={<Search size={15} />}
                placeholder="Search by URL..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            <div className="af-history__filter">
              <Select
                aria-label="Filter by HTTP method"
                value={methodFilter}
                onChange={(e) => setMethodFilter(e.target.value as MethodFilter)}
                options={METHOD_FILTER_OPTIONS}
              />
            </div>

            <span className="af-history__count mono">
              {filteredHistory.length} / {history.length}
            </span>
          </div>
        </Card>
      )}

      {history.length === 0 ? (
        <Card>
          <EmptyState
            icon={<HistoryIcon size={20} />}
            title="No Request History"
            description="Executed requests (both successful and failed) will appear here automatically."
          />
        </Card>
      ) : filteredHistory.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Search size={20} />}
            title="No Matching History"
            description="No history entries match your current URL search or HTTP method filter."
            action={
              hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchQuery('');
                    setMethodFilter('ALL');
                  }}
                >
                  Reset Filters
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <Card padding="none">
          <div className="af-history__list">
            {filteredHistory.map((entry) => {
              const isSuccess =
                entry.status !== null && entry.status >= 200 && entry.status < 300;
              const isError = entry.status === null || entry.status >= 400;

              return (
                <div
                  key={entry.id}
                  className="af-history__row"
                  role="button"
                  tabIndex={0}
                  onClick={async () => {
                    await restoreHistoryEntry(entry);
                    navigate('/');
                  }}
                  onKeyDown={async (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      await restoreHistoryEntry(entry);
                      navigate('/');
                    }
                  }}
                >
                  <div className="af-history__main">
                    <Badge tone={entry.method}>{entry.method}</Badge>
                    <div className="af-history__url-wrap">
                      <span className="af-history__url mono" title={entry.url}>
                        {entry.url}
                      </span>
                      {entry.error && (
                        <span className="af-history__err-note">
                          <AlertTriangle size={12} />
                          {entry.error.title}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="af-history__meta">
                    <Badge
                      tone={
                        entry.status === null
                          ? 'danger'
                          : isSuccess
                          ? 'success'
                          : isError
                          ? 'danger'
                          : 'warning'
                      }
                    >
                      {entry.status !== null
                        ? `${entry.status}${entry.statusText ? ` ${entry.statusText}` : ''}`
                        : 'Failed'}
                    </Badge>

                    <span className="af-history__time mono">
                      <Clock size={12} />
                      {entry.timeMs} ms
                    </span>

                    <span className="af-history__date">
                      {formatTimestamp(entry.timestamp)}
                    </span>

                    <div
                      className="af-history__actions"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Restore in Workspace"
                        aria-label={`Restore ${entry.method} ${entry.url}`}
                        onClick={() => {
                          restoreHistoryEntry(entry);
                          navigate('/');
                        }}
                      >
                        <RotateCcw size={13} />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        title="Delete entry"
                        aria-label={`Delete ${entry.method} ${entry.url}`}
                        onClick={() => deleteHistoryEntry(entry.id)}
                      >
                        <Trash2 size={13} />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
