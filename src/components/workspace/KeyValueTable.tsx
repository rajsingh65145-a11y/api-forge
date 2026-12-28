import { Plus, Trash2 } from 'lucide-react';
import type { KeyValuePair } from '../../types/api';
import { Button } from '../common';
import './KeyValueTable.css';

interface KeyValueTableProps {
  items: KeyValuePair[];
  onChange: (items: KeyValuePair[]) => void;
  keyPlaceholder?: string;
  valuePlaceholder?: string;
  addLabel?: string;
}

export function KeyValueTable({
  items,
  onChange,
  keyPlaceholder = 'Key',
  valuePlaceholder = 'Value',
  addLabel = 'Add Row',
}: KeyValueTableProps) {
  const handleUpdate = (id: string, patch: Partial<KeyValuePair>) => {
    onChange(items.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const handleRemove = (id: string) => {
    onChange(items.filter((item) => item.id !== id));
  };

  const handleAdd = () => {
    const newRow: KeyValuePair = {
      id: `kv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      key: '',
      value: '',
      enabled: true,
    };
    onChange([...items, newRow]);
  };

  return (
    <div className="af-kv">
      <div className="af-kv__table-wrap">
        <table className="af-kv__table">
          <thead>
            <tr>
              <th className="af-kv__col-check" aria-label="Enabled" />
              <th>Key</th>
              <th>Value</th>
              <th className="af-kv__col-actions" aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <tr key={row.id} className={!row.enabled ? 'af-kv__row--disabled' : ''}>
                <td className="af-kv__col-check">
                  <input
                    type="checkbox"
                    checked={row.enabled}
                    onChange={(e) => handleUpdate(row.id, { enabled: e.target.checked })}
                    aria-label={`Toggle ${row.key || 'row'}`}
                  />
                </td>
                <td>
                  <input
                    type="text"
                    className="af-kv__input mono"
                    value={row.key}
                    placeholder={keyPlaceholder}
                    onChange={(e) => handleUpdate(row.id, { key: e.target.value })}
                  />
                </td>
                <td>
                  <input
                    type="text"
                    className="af-kv__input mono"
                    value={row.value}
                    placeholder={valuePlaceholder}
                    onChange={(e) => handleUpdate(row.id, { value: e.target.value })}
                  />
                </td>
                <td className="af-kv__col-actions">
                  <button
                    type="button"
                    className="af-kv__delete"
                    onClick={() => handleRemove(row.id)}
                    aria-label="Remove row"
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="af-kv__footer">
        <Button variant="ghost" size="sm" leftIcon={<Plus size={14} />} onClick={handleAdd}>
          {addLabel}
        </Button>
      </div>
    </div>
  );
}
