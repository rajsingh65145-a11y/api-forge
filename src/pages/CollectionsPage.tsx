import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  Download,
  FolderKanban,
  Pencil,
  Play,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Badge, Button, Card, EmptyState, Input, Modal } from '../components/common';
import { ImportCollectionsModal } from '../components/workspace';
import {
  exportAllCollections,
  exportSingleCollection,
} from '../utils/collectionTransfer';
import './Pages.css';
import './CollectionsPage.css';

export function CollectionsPage() {
  const navigate = useNavigate();
  const {
    collections,
    createCollection,
    renameCollection,
    deleteCollection,
    renameSavedRequest,
    deleteSavedRequest,
    loadSavedRequest,
  } = useApp();

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  const [editingColId, setEditingColId] = useState<string | null>(null);
  const [editingColName, setEditingColName] = useState('');

  const [editingReqId, setEditingReqId] = useState<string | null>(null);
  const [editingReqName, setEditingReqName] = useState('');
  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const showFeedback = (message: string) => {
    setStatusMessage(message);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => setStatusMessage(null), 4000);
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await createCollection(newName, newDesc);
    if (!res.ok) {
      setCreateError(res.error ?? 'Collection name cannot be empty.');
      return;
    }
    setNewName('');
    setNewDesc('');
    setCreateError(null);
    setIsCreateOpen(false);
  };

  return (
    <div className="af-page">
      <div className="af-page__header">
        <div>
          <h2 className="af-page__title">Collections</h2>
          <p className="af-page__subtitle">
            Organize saved API requests into reusable folders and load them into the workspace.
          </p>
        </div>

        <div className="af-col-page__header-actions">
          <Button
            variant="secondary"
            leftIcon={<Upload size={15} />}
            onClick={() => setIsImportOpen(true)}
          >
            Import
          </Button>
          <Button
            variant="secondary"
            leftIcon={<Download size={15} />}
            disabled={collections.length === 0}
            onClick={() => {
              exportAllCollections(collections);
              showFeedback(`Exported ${collections.length} collection(s).`);
            }}
          >
            Export All
          </Button>
          <Button
            variant="primary"
            leftIcon={<Plus size={15} />}
            onClick={() => {
              setCreateError(null);
              setNewName('');
              setNewDesc('');
              setIsCreateOpen(true);
            }}
          >
            New Collection
          </Button>
        </div>
      </div>

      {statusMessage && (
        <div className="af-col-page__feedback" role="status">
          <CheckCircle2 size={15} />
          <span>{statusMessage}</span>
        </div>
      )}

      {collections.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FolderKanban size={20} />}
            title="No Collections Yet"
            description="Create a collection to group related endpoints and restore them anytime."
            action={
              <Button
                variant="primary"
                leftIcon={<Plus size={15} />}
                onClick={() => setIsCreateOpen(true)}
              >
                Create Collection
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="af-col-page__list">
          {collections.map((col) => {
            const isEditingCol = editingColId === col.id;
            return (
              <Card key={col.id} padding="none" className="af-col-card">
                <div className="af-col-card__header">
                  <div className="af-col-card__title-wrap">
                    {isEditingCol ? (
                      <div className="af-col-card__edit-row">
                        <input
                          type="text"
                          className="af-col-card__edit-input"
                          value={editingColName}
                          onChange={(e) => setEditingColName(e.target.value)}
                          onKeyDown={async (e) => {
                            if (e.key === 'Enter') {
                              const res = await renameCollection(col.id, editingColName);
                              if (res.ok) setEditingColId(null);
                            }
                            if (e.key === 'Escape') setEditingColId(null);
                          }}
                          autoFocus
                        />
                        <Button
                          size="sm"
                          variant="primary"
                          leftIcon={<Check size={14} />}
                          onClick={async () => {
                            const res = await renameCollection(col.id, editingColName);
                            if (res.ok) setEditingColId(null);
                          }}
                        >
                          Save
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          leftIcon={<X size={14} />}
                          onClick={() => setEditingColId(null)}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="af-col-card__title-line">
                          <h3 className="af-col-card__title">{col.name}</h3>
                          <Badge tone="neutral">
                            {col.requests.length}{' '}
                            {col.requests.length === 1 ? 'request' : 'requests'}
                          </Badge>
                        </div>
                        {col.description && (
                          <p className="af-col-card__desc">{col.description}</p>
                        )}
                      </>
                    )}
                  </div>

                  {!isEditingCol && (
                    <div className="af-col-card__actions">
                      <Button
                        size="sm"
                        variant="ghost"
                        leftIcon={<Download size={14} />}
                        onClick={() => {
                          exportSingleCollection(col);
                          showFeedback(`Exported "${col.name}".`);
                        }}
                      >
                        Export
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        leftIcon={<Pencil size={14} />}
                        onClick={() => {
                          setEditingColId(col.id);
                          setEditingColName(col.name);
                        }}
                      >
                        Rename
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        leftIcon={<Trash2 size={14} />}
                        onClick={() => deleteCollection(col.id)}
                      >
                        Delete
                      </Button>
                    </div>
                  )}
                </div>

                <div className="af-col-card__requests">
                  {col.requests.length === 0 ? (
                    <div className="af-col-card__empty">
                      No saved requests in this collection. Use the Save button in the Request Builder to add one.
                    </div>
                  ) : (
                    col.requests.map((req) => {
                      const isEditingReq = editingReqId === req.id;
                      return (
                        <div key={req.id} className="af-col-req-row">
                          {isEditingReq ? (
                            <div className="af-col-card__edit-row" style={{ flex: 1 }}>
                              <input
                                type="text"
                                className="af-col-card__edit-input"
                                value={editingReqName}
                                onChange={(e) => setEditingReqName(e.target.value)}
                                onKeyDown={async (e) => {
                                  if (e.key === 'Enter') {
                                    const res = await renameSavedRequest(
                                      col.id,
                                      req.id,
                                      editingReqName
                                    );
                                    if (res.ok) setEditingReqId(null);
                                  }
                                  if (e.key === 'Escape') setEditingReqId(null);
                                }}
                                autoFocus
                              />
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={async () => {
                                  const res = await renameSavedRequest(
                                    col.id,
                                    req.id,
                                    editingReqName
                                  );
                                  if (res.ok) setEditingReqId(null);
                                }}
                              >
                                Save
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setEditingReqId(null)}
                              >
                                Cancel
                              </Button>
                            </div>
                          ) : (
                            <>
                              <div className="af-col-req-row__info">
                                <Badge tone={req.method}>{req.method}</Badge>
                                <span className="af-col-req-row__name">{req.name}</span>
                                <span className="af-col-req-row__url mono">{req.url}</span>
                              </div>

                              <div className="af-col-req-row__actions">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  leftIcon={<Play size={13} />}
                                  onClick={() => {
                                    loadSavedRequest(req);
                                    navigate('/');
                                  }}
                                >
                                  Load
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-label={`Rename ${req.name}`}
                                  onClick={() => {
                                    setEditingReqId(req.id);
                                    setEditingReqName(req.name);
                                  }}
                                >
                                  <Pencil size={13} />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-label={`Delete ${req.name}`}
                                  onClick={() => deleteSavedRequest(col.id, req.id)}
                                >
                                  <Trash2 size={13} />
                                </Button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Create Collection"
        footer={
          <>
            <Button variant="ghost" onClick={() => setIsCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-col-form" variant="primary">
              Create
            </Button>
          </>
        }
      >
        <form id="create-col-form" onSubmit={handleCreateSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
          <Input
            id="new-col-name"
            label="Collection Name"
            placeholder="e.g., Auth Service"
            value={newName}
            onChange={(e) => {
              setNewName(e.target.value);
              if (createError) setCreateError(null);
            }}
            autoFocus
          />
          <Input
            id="new-col-desc"
            label="Description (optional)"
            placeholder="Short description of these endpoints"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
          />
          {createError && (
            <div style={{ color: 'var(--status-danger)', fontSize: 'var(--text-xs)' }} role="alert">
              {createError}
            </div>
          )}
        </form>
      </Modal>

      <ImportCollectionsModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        onImported={({ importedCount, skippedCount }) => {
          const parts = [`Imported ${importedCount} collection(s)`];
          if (skippedCount > 0) {
            parts.push(`${skippedCount} duplicate(s) skipped`);
          }
          showFeedback(`${parts.join(', ')}.`);
        }}
      />
    </div>
  );
}
