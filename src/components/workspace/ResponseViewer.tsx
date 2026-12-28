import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Database,
  Download,
  Loader2,
  Maximize2,
  Minimize2,
  Search,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  copyToClipboard,
  countJsonMatches,
  downloadJsonFile,
  formatJsonWithIndent,
  minifyJson,
  parseJsonSafely,
} from '../../utils/jsonUtils';
import { Badge, Button, Card, EmptyState, Input, Select, Tabs, type TabItem } from '../common';
import { JsonViewer } from './JsonViewer';
import './ResponseViewer.css';

type ResponseTab = 'body' | 'headers';
type JsonViewMode = 'tree' | 'pretty' | 'minified';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(2)} KB`;
}

export function ResponseViewer() {
  const { activeResponse, isSending, requestError } = useApp();
  const [activeTab, setActiveTab] = useState<ResponseTab>('body');
  const [viewMode, setViewMode] = useState<JsonViewMode>('tree');
  const [indent, setIndent] = useState<2 | 4>(2);
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [expandAllSignal, setExpandAllSignal] = useState(0);
  const [collapseAllSignal, setCollapseAllSignal] = useState(0);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const parsedJsonState = useMemo(() => {
    if (!activeResponse || !activeResponse.isJson || !activeResponse.body) {
      return { isParsed: false as const };
    }
    const res = parseJsonSafely(activeResponse.body);
    return res.ok
      ? { isParsed: true as const, data: res.data }
      : { isParsed: false as const };
  }, [activeResponse]);

  const rawDisplayText = useMemo(() => {
    if (!activeResponse) return '';
    if (!parsedJsonState.isParsed) return activeResponse.body;

    if (viewMode === 'minified') {
      const min = minifyJson(activeResponse.body);
      return min.ok ? min.output : activeResponse.body;
    }

    const formatted = formatJsonWithIndent(activeResponse.body, indent);
    return formatted.ok ? formatted.output : activeResponse.body;
  }, [activeResponse, parsedJsonState, viewMode, indent]);

  const matchCount = useMemo(() => {
    if (!searchQuery.trim() || !activeResponse) return 0;
    if (parsedJsonState.isParsed) {
      return countJsonMatches(parsedJsonState.data, searchQuery);
    }
    const q = searchQuery.trim().toLowerCase();
    return activeResponse.body.toLowerCase().split(q).length - 1;
  }, [parsedJsonState, activeResponse, searchQuery]);

  if (isSending) {
    return (
      <Card>
        <div className="af-res-viewer__loading" role="status" aria-live="polite">
          <Loader2 size={24} className="af-spin af-res-viewer__spinner" />
          <span className="af-res-viewer__loading-title">Sending Request...</span>
          <span className="af-res-viewer__loading-sub">
            Waiting for server response
          </span>
        </div>
      </Card>
    );
  }

  if (requestError) {
    return (
      <Card>
        <div className="af-res-viewer__error" role="alert">
          <div className="af-res-viewer__error-icon">
            <AlertTriangle size={20} />
          </div>
          <h3 className="af-res-viewer__error-title">{requestError.title}</h3>
          <p className="af-res-viewer__error-msg">{requestError.message}</p>
        </div>
      </Card>
    );
  }

  if (!activeResponse) {
    return (
      <Card>
        <EmptyState
          icon={<Activity size={20} />}
          title="No Response Yet"
          description="Enter a URL above and click Send to inspect the response payload, headers, and timing."
        />
      </Card>
    );
  }

  const headerEntries = Object.entries(activeResponse.headers);
  const statusTone =
    activeResponse.status >= 200 && activeResponse.status < 300
      ? 'success'
      : activeResponse.status >= 400
      ? 'danger'
      : 'warning';

  const tabItems: TabItem<ResponseTab>[] = [
    { id: 'body', label: 'Body' },
    { id: 'headers', label: 'Headers', count: headerEntries.length },
  ];

  const handleCopy = async () => {
    const ok = await copyToClipboard(rawDisplayText);
    if (ok) {
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownload = () => {
    const formatted = parsedJsonState.isParsed
      ? formatJsonWithIndent(activeResponse.body, indent)
      : null;
    const content =
      formatted && formatted.ok ? formatted.output : activeResponse.body;
    downloadJsonFile(content, `apiforge-response-${activeResponse.status}.json`);
  };

  const metaSlot = (
    <div className="af-res-viewer__meta">
      <Badge tone={statusTone}>
        {activeResponse.status} {activeResponse.statusText}
      </Badge>
      <span className="af-res-viewer__metric mono">
        <Clock size={13} />
        {activeResponse.timeMs} ms
      </span>
      <span className="af-res-viewer__metric mono">
        <Database size={13} />
        {formatBytes(activeResponse.sizeBytes)}
      </span>
    </div>
  );

  return (
    <Card padding="none" className="af-res-viewer">
      <Tabs
        items={tabItems}
        activeTab={activeTab}
        onChange={setActiveTab}
        rightSlot={metaSlot}
      />

      <div className="af-res-viewer__panel">
        {activeTab === 'body' && (
          activeResponse.body ? (
            <div className="af-res-viewer__body-wrap">
              <div className="af-res-viewer__toolbar">
                <div className="af-res-viewer__search">
                  <Input
                    aria-label="Search response"
                    leftIcon={<Search size={14} />}
                    placeholder="Search response..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  {searchQuery.trim() !== '' && (
                    <span className="af-res-viewer__match-count mono">
                      {matchCount} {matchCount === 1 ? 'match' : 'matches'}
                    </span>
                  )}
                </div>

                <div className="af-res-viewer__tools">
                  {parsedJsonState.isParsed && (
                    <>
                      <div className="af-res-viewer__select-sm">
                        <Select
                          aria-label="JSON View Mode"
                          value={viewMode}
                          onChange={(e) => setViewMode(e.target.value as JsonViewMode)}
                          options={[
                            { value: 'tree', label: 'Tree' },
                            { value: 'pretty', label: 'Pretty' },
                            { value: 'minified', label: 'Minified' },
                          ]}
                        />
                      </div>

                      {viewMode === 'pretty' && (
                        <div className="af-res-viewer__select-sm">
                          <Select
                            aria-label="Indentation"
                            value={String(indent)}
                            onChange={(e) => setIndent(Number(e.target.value) as 2 | 4)}
                            options={[
                              { value: '2', label: '2 spaces' },
                              { value: '4', label: '4 spaces' },
                            ]}
                          />
                        </div>
                      )}

                      {viewMode === 'tree' && (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            leftIcon={<Maximize2 size={13} />}
                            onClick={() => setExpandAllSignal((n) => n + 1)}
                          >
                            Expand
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            leftIcon={<Minimize2 size={13} />}
                            onClick={() => setCollapseAllSignal((n) => n + 1)}
                          >
                            Collapse
                          </Button>
                        </>
                      )}
                    </>
                  )}

                  <Button
                    size="sm"
                    variant="secondary"
                    leftIcon={copied ? <Check size={13} /> : <Copy size={13} />}
                    onClick={handleCopy}
                  >
                    {copied ? 'Copied' : 'Copy'}
                  </Button>

                  {parsedJsonState.isParsed && (
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<Download size={13} />}
                      onClick={handleDownload}
                    >
                      .json
                    </Button>
                  )}
                </div>
              </div>

              {parsedJsonState.isParsed && viewMode === 'tree' ? (
                <JsonViewer
                  data={parsedJsonState.data}
                  searchQuery={searchQuery}
                  expandAllSignal={expandAllSignal}
                  collapseAllSignal={collapseAllSignal}
                />
              ) : (
                <pre className="af-res-viewer__code mono">
                  <code>{rawDisplayText}</code>
                </pre>
              )}
            </div>
          ) : (
            <div className="af-res-viewer__empty-body">
              Response body is empty ({activeResponse.status} {activeResponse.statusText}).
            </div>
          )
        )}

        {activeTab === 'headers' && (
          headerEntries.length === 0 ? (
            <div className="af-res-viewer__empty-body">
              No response headers were exposed by the server.
            </div>
          ) : (
            <div className="af-res-viewer__headers">
              {headerEntries.map(([key, val]) => (
                <div key={key} className="af-res-viewer__header-row">
                  <span className="af-res-viewer__header-key mono">{key}</span>
                  <span className="af-res-viewer__header-val mono">{val}</span>
                </div>
              ))}
            </div>
          )
        )}
      </div>
    </Card>
  );
}
