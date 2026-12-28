import type { ReactNode } from 'react';
import './EmptyState.css';

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="af-empty">
      <div className="af-empty__icon">{icon}</div>
      <h3 className="af-empty__title">{title}</h3>
      <p className="af-empty__description">{description}</p>
      {action && <div className="af-empty__action">{action}</div>}
    </div>
  );
}
