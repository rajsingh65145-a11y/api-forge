import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { AlertCircle, FileJson, Loader2, Upload } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { ApiCollection } from '../../types/api';
import {
  parseAndValidateImportJson,
  type DuplicateStrategy,
} from '../../utils/collectionTransfer';
import { Badge, Button, Modal } from '../common';
import './ImportCollectionsModal.css';

interface ImportCollectionsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: (summary: { importedCount: number; skippedCount: number }) => void;
}

export function ImportCollectionsModal({
  isOpen,
  onClose,
  onImported,
}: ImportCollectionsModalProps) {
  const { collections, importCollections } = useApp();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [fileName, setFileName] = useState<string>('');
  const [isReading, setIsReading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [parsedCollections, setParsedCollections] = useState<ApiCollection[] | null>(null);
  const [duplicateStrategy, setDuplicateStrategy] = useState<DuplicateStrategy>('rename');

  const existingNamesLower = useMemo(
    () => new Set(collections.map((c) => c.name.trim().toLowerCase())),
    [collections]
  );

  const duplicateCount = useMemo(() => {
    if (!parsedCollections) return 0;
    return parsedCollections.filter((col) =>
      existingNamesLower.has(col.name.trim().toLowerCase())
    ).length;
  }, [parsedCollections, existingNamesLower]);

  const resetState = () => {
    setFileName('');
    setIsReading(false);
    setError(null);
    setParsedCollections(null);
    setDuplicateStrategy('rename');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleClose = () => {
    resetState();
    onClose();
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setError(null);
    setParsedCollections(null);
    setIsReading(true);

    try {
      const text = await file.text();
      const result = parseAndValidateImportJson(text);
      if (!result.ok) {
        setError(result.error);
      } else {
        setParsedCollections(result.collections);
      }
    } catch {
      setError('Failed to read the selected file. Please try again.');
    } finally {
      setIsReading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!parsedCollections || isReading) return;
    setIsReading(true);
    setError(null);
    try {
      const summary = await importCollections(parsedCollections, duplicateStrategy);
      resetState();
      onClose();
      onImported(summary);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to import collections. Please try again.'
      );
      setIsReading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Import Collections"
      footer={
        <>
          <Button variant="ghost" onClick={handleClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={!parsedCollections || isReading}
            onClick={handleConfirmImport}
          >
            Confirm Import
          </Button>
        </>
      }
    >
      <div className="af-import-modal">
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="af-import-modal__file-input"
          onChange={handleFileChange}
        />

        <button
          type="button"
          className="af-import-modal__dropzone"
          onClick={() => fileInputRef.current?.click()}
        >
          {isReading ? (
            <Loader2 size={20} className="af-spin" />
          ) : (
            <Upload size={20} />
          )}
          <span className="af-import-modal__drop-title">
            {fileName ? fileName : 'Choose a .json collection file'}
          </span>
          <span className="af-import-modal__drop-sub">
            Supports single or multi-collection APIForge JSON exports
          </span>
        </button>

        {error && (
          <div className="af-import-modal__error" role="alert">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
        )}

        {parsedCollections && (
          <div className="af-import-modal__preview">
            <div className="af-import-modal__preview-header">
              <span>Import Preview</span>
              <Badge tone="info">{parsedCollections.length} collections</Badge>
            </div>

            <div className="af-import-modal__list">
              {parsedCollections.map((col, idx) => {
                const isDup = existingNamesLower.has(col.name.trim().toLowerCase());
                return (
                  <div key={`${col.id}-${idx}`} className="af-import-modal__item">
                    <div className="af-import-modal__item-main">
                      <FileJson size={14} className="af-import-modal__item-icon" />
                      <span className="af-import-modal__item-name">{col.name}</span>
                    </div>
                    <div className="af-import-modal__item-meta">
                      {isDup && <Badge tone="warning">Duplicate</Badge>}
                      <Badge tone="neutral">
                        {col.requests.length}{' '}
                        {col.requests.length === 1 ? 'request' : 'requests'}
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </div>

            {duplicateCount > 0 && (
              <div className="af-import-modal__dup-box">
                <div className="af-import-modal__dup-title">
                  {duplicateCount} duplicate collection{' '}
                  {duplicateCount === 1 ? 'name' : 'names'} detected
                </div>
                <label className="af-import-modal__radio">
                  <input
                    type="radio"
                    name="duplicate-strategy"
                    checked={duplicateStrategy === 'rename'}
                    onChange={() => setDuplicateStrategy('rename')}
                  />
                  <span>Rename imported collections (e.g., &quot;Name (Imported)&quot;)</span>
                </label>
                <label className="af-import-modal__radio">
                  <input
                    type="radio"
                    name="duplicate-strategy"
                    checked={duplicateStrategy === 'skip'}
                    onChange={() => setDuplicateStrategy('skip')}
                  />
                  <span>Skip duplicate collections</span>
                </label>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
