import type { ReactNode } from 'react';
import './Tabs.css';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
}

interface TabsProps<T extends string> {
  items: TabItem<T>[];
  activeTab: T;
  onChange: (id: T) => void;
  rightSlot?: ReactNode;
}

export function Tabs<T extends string>({
  items,
  activeTab,
  onChange,
  rightSlot,
}: TabsProps<T>) {
  return (
    <div className="af-tabs">
      <div className="af-tabs__list" role="tablist">
        {items.map((item) => {
          const isActive = item.id === activeTab;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`af-tabs__tab ${isActive ? 'af-tabs__tab--active' : ''}`}
              onClick={() => onChange(item.id)}
            >
              <span>{item.label}</span>
              {typeof item.count === 'number' && (
                <span className="af-tabs__count">{item.count}</span>
              )}
            </button>
          );
        })}
      </div>
      {rightSlot && <div className="af-tabs__right">{rightSlot}</div>}
    </div>
  );
}
