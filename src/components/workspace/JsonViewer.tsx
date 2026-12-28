import { useState, type ReactNode } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import type { JsonValue } from '../../utils/jsonUtils';
import './JsonViewer.css';

interface JsonViewerProps {
  data: JsonValue;
  searchQuery?: string;
  expandAllSignal?: number;
  collapseAllSignal?: number;
}

function highlightMatch(text: string, query: string): ReactNode {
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
      <mark key={`${idx}-${cursor}`} className="af-json-mark">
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

interface JsonNodeProps {
  nodeKey?: string;
  value: JsonValue;
  depth: number;
  isLast: boolean;
  searchQuery: string;
  defaultOpenDepth: number;
  expandAllSignal: number;
  collapseAllSignal: number;
}

function JsonNode({
  nodeKey,
  value,
  depth,
  isLast,
  searchQuery,
  defaultOpenDepth,
  expandAllSignal,
  collapseAllSignal,
}: JsonNodeProps) {
  const [isOpen, setIsOpen] = useState<boolean>(depth < defaultOpenDepth);
  const [lastExpandSignal, setLastExpandSignal] = useState(expandAllSignal);
  const [lastCollapseSignal, setLastCollapseSignal] = useState(collapseAllSignal);

  if (expandAllSignal !== lastExpandSignal) {
    setLastExpandSignal(expandAllSignal);
    setIsOpen(true);
  }
  if (collapseAllSignal !== lastCollapseSignal) {
    setLastCollapseSignal(collapseAllSignal);
    setIsOpen(depth === 0);
  }

  const comma = isLast ? '' : ',';
  const keyPrefix =
    nodeKey !== undefined ? (
      <>
        <span className="af-json__key">
          &quot;{highlightMatch(nodeKey, searchQuery)}&quot;
        </span>
        <span className="af-json__punct">: </span>
      </>
    ) : null;

  if (value === null) {
    return (
      <div className="af-json__line">
        {keyPrefix}
        <span className="af-json__null">{highlightMatch('null', searchQuery)}</span>
        <span className="af-json__punct">{comma}</span>
      </div>
    );
  }

  if (typeof value === 'boolean') {
    return (
      <div className="af-json__line">
        {keyPrefix}
        <span className="af-json__boolean">
          {highlightMatch(String(value), searchQuery)}
        </span>
        <span className="af-json__punct">{comma}</span>
      </div>
    );
  }

  if (typeof value === 'number') {
    return (
      <div className="af-json__line">
        {keyPrefix}
        <span className="af-json__number">
          {highlightMatch(String(value), searchQuery)}
        </span>
        <span className="af-json__punct">{comma}</span>
      </div>
    );
  }

  if (typeof value === 'string') {
    return (
      <div className="af-json__line">
        {keyPrefix}
        <span className="af-json__string">
          &quot;{highlightMatch(value, searchQuery)}&quot;
        </span>
        <span className="af-json__punct">{comma}</span>
      </div>
    );
  }

  const isArray = Array.isArray(value);
  const entries: [string | undefined, JsonValue][] = isArray
    ? value.map((item) => [undefined, item])
    : Object.entries(value);
  const openBracket = isArray ? '[' : '{';
  const closeBracket = isArray ? ']' : '}';
  const countLabel = isArray
    ? `${entries.length} ${entries.length === 1 ? 'item' : 'items'}`
    : `${entries.length} ${entries.length === 1 ? 'key' : 'keys'}`;

  if (entries.length === 0) {
    return (
      <div className="af-json__line">
        {keyPrefix}
        <span className="af-json__punct">
          {openBracket}
          {closeBracket}
          {comma}
        </span>
      </div>
    );
  }

  return (
    <div className="af-json__branch">
      <div className="af-json__line af-json__line--toggle">
        <button
          type="button"
          className="af-json__toggle"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-expanded={isOpen}
          aria-label={isOpen ? 'Collapse node' : 'Expand node'}
        >
          {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>
        {keyPrefix}
        <span className="af-json__punct">{openBracket}</span>
        {!isOpen && (
          <>
            <button
              type="button"
              className="af-json__collapsed-pill"
              onClick={() => setIsOpen(true)}
            >
              {countLabel}
            </button>
            <span className="af-json__punct">
              {closeBracket}
              {comma}
            </span>
          </>
        )}
      </div>

      {isOpen && (
        <>
          <div className="af-json__children">
            {entries.map(([k, v], idx) => (
              <JsonNode
                key={k !== undefined ? `${k}-${idx}` : String(idx)}
                nodeKey={k}
                value={v}
                depth={depth + 1}
                isLast={idx === entries.length - 1}
                searchQuery={searchQuery}
                defaultOpenDepth={defaultOpenDepth}
                expandAllSignal={expandAllSignal}
                collapseAllSignal={collapseAllSignal}
              />
            ))}
          </div>
          <div className="af-json__line">
            <span className="af-json__punct">
              {closeBracket}
              {comma}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

export function JsonViewer({
  data,
  searchQuery = '',
  expandAllSignal = 0,
  collapseAllSignal = 0,
}: JsonViewerProps) {
  return (
    <div className="af-json-viewer mono">
      <JsonNode
        value={data}
        depth={0}
        isLast
        searchQuery={searchQuery}
        defaultOpenDepth={3}
        expandAllSignal={expandAllSignal}
        collapseAllSignal={collapseAllSignal}
      />
    </div>
  );
}
