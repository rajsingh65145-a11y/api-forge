import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import './Modal.css';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function Modal({ isOpen, onClose, title, children, footer }: ModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="af-modal-backdrop" onClick={onClose} role="presentation">
      <div
        className="af-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="af-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="af-modal__header">
          <h2 id="af-modal-title" className="af-modal__title">
            {title}
          </h2>
          <button
            type="button"
            className="af-modal__close"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        <div className="af-modal__body">{children}</div>

        {footer && <div className="af-modal__footer">{footer}</div>}
      </div>
    </div>
  );
}
