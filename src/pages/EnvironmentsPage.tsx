import { useEffect, useState, type FormEvent } from 'react';
import { Check, Layers, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Badge, Button, Card, EmptyState, Input, Modal } from '../components/common';
import { KeyValueTable } from '../components/workspace';
import type { Environment } from '../types/api';
import './Pages.css';
import './EnvironmentsPage.css';

export function EnvironmentsPage() {
  const {
    environments,
    activeEnvironmentId,
    setActiveEnvironmentId,
    createEnvironment,
    renameEnvironment,
    deleteEnvironment,
    updateEnvironmentVariables,
  } = useApp();

  const [selectedEnvId, setSelectedEnvId] = useState<string>(
    activeEnvironmentId || environments[0]?.id || ''
  );

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newEnvName, setNewEnvName] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  const [editingEnvId, setEditingEnvId] = useState<string | null>(null);
  const [editingEnvName, setEditingEnvName] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);

  const [confirmDeleteEnv, setConfirmDeleteEnv] = useState<Environment | null>(null);

  useEffect(() => {
    if (!environments.some((e) => e.id === selectedEnvId)) {
      setSelectedEnvId(activeEnvironmentId || environments[0]?.id || '');
    }
  }, [environments, selectedEnvId, activeEnvironmentId]);

  const selectedEnv =
    environments.find((env) => env.id === selectedEnvId) ?? environments[0];

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const res = await createEnvironment(newEnvName);
    if (!res.ok || !res.data) {
      setCreateError(res.error ?? 'Environment name cannot be empty.');
      return;
    }
    setSelectedEnvId(res.data.id);
    setNewEnvName('');
    setCreateError(null);
    setIsCreateOpen(false);
  };

  const handleRenameSave = async (id: string) => {
    const res = await renameEnvironment(id, editingEnvName);
    if (!res.ok) {
      setRenameError(res.error ?? 'Environment name cannot be empty.');
      return;
    }
    setEditingEnvId(null);
    setRenameError(null);
  };

  return (
    <div className="af-page">
      <div className="af-page__header">
        <div>
          <h2 className="af-page__title">Environments</h2>
          <p className="af-page__subtitle">
            Define environment variables and reference them with{' '}
            <code className="mono">{'{{variableName}}'}</code> in URLs, params, headers, or JSON bodies.
          </p>
        </div>

        <Button
          variant="primary"
          leftIcon={<Plus size={15} />}
          onClick={() => {
            setNewEnvName('');
            setCreateError(null);
            setIsCreateOpen(true);
          }}
        >
          New Environment
        </Button>
      </div>

      {environments.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Layers size={20} />}
            title="No Environments Yet"
            description="Create an environment like Development or Production to manage reusable variables."
            action={
              <Button
                variant="primary"
                leftIcon={<Plus size={15} />}
                onClick={() => setIsCreateOpen(true)}
              >
                Create Environment
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="af-env-layout">
          <Card padding="none" className="af-env-sidebar">
            <div className="af-env-sidebar__header">
              <span>Environments</span>
              <Badge tone="neutral">{environments.length}</Badge>
            </div>

            <div className="af-env-list">
              {environments.map((env) => {
                const isSelected = selectedEnv?.id === env.id;
                const isActive = activeEnvironmentId === env.id;
                const isEditing = editingEnvId === env.id;

                return (
                  <div
                    key={env.id}
                    className={`af-env-item ${isSelected ? 'af-env-item--selected' : ''}`}
                    onClick={() => {
                      if (!isEditing) setSelectedEnvId(env.id);
                    }}
                  >
                    {isEditing ? (
                      <div
                        className="af-env-item__edit"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="text"
                          className="af-env-item__input"
                          value={editingEnvName}
                          onChange={(e) => {
                            setEditingEnvName(e.target.value);
                            if (renameError) setRenameError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRenameSave(env.id);
                            if (e.key === 'Escape') {
                              setEditingEnvId(null);
                              setRenameError(null);
                            }
                          }}
                          autoFocus
                        />
                        <button
                          type="button"
                          className="af-env-item__icon-btn"
                          aria-label="Save environment name"
                          onClick={() => handleRenameSave(env.id)}
                        >
                          <Check size={14} />
                        </button>
                        <button
                          type="button"
                          className="af-env-item__icon-btn"
                          aria-label="Cancel rename"
                          onClick={() => {
                            setEditingEnvId(null);
                            setRenameError(null);
                          }}
                        >
                          <X size={14} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="af-env-item__info">
                          <span className="af-env-item__name">{env.name}</span>
                          <div className="af-env-item__badges">
                            {isActive && <Badge tone="success">Active</Badge>}
                            <Badge tone="neutral">{env.variables.length} vars</Badge>
                          </div>
                        </div>

                        <div
                          className="af-env-item__actions"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            className="af-env-item__icon-btn"
                            title="Rename environment"
                            aria-label={`Rename ${env.name}`}
                            onClick={() => {
                              setEditingEnvId(env.id);
                              setEditingEnvName(env.name);
                              setRenameError(null);
                            }}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            className="af-env-item__icon-btn af-env-item__icon-btn--danger"
                            title="Delete environment"
                            aria-label={`Delete ${env.name}`}
                            onClick={() => setConfirmDeleteEnv(env)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {renameError && (
              <div className="af-env-sidebar__error" role="alert">
                {renameError}
              </div>
            )}
          </Card>

          <Card className="af-env-editor">
            {selectedEnv && (
              <div className="af-env-editor__inner">
                <div className="af-env-editor__header">
                  <div>
                    <div className="af-env-editor__title-row">
                      <h3 className="af-env-editor__title">{selectedEnv.name}</h3>
                      {activeEnvironmentId === selectedEnv.id && (
                        <Badge tone="success">Active Environment</Badge>
                      )}
                    </div>
                    <p className="af-env-editor__hint">
                      Variables in this environment can be referenced using{' '}
                      <code className="mono">{'{{variableName}}'}</code>.
                    </p>
                  </div>

                  {activeEnvironmentId !== selectedEnv.id && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setActiveEnvironmentId(selectedEnv.id)}
                    >
                      Set as Active
                    </Button>
                  )}
                </div>

                <KeyValueTable
                  items={selectedEnv.variables}
                  onChange={(vars) => updateEnvironmentVariables(selectedEnv.id, vars)}
                  keyPlaceholder="baseUrl"
                  valuePlaceholder="http://localhost:5000"
                  addLabel="Add Variable"
                />
              </div>
            )}
          </Card>
        </div>
      )}

      <Modal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        title="Create Environment"
        footer={
          <>
            <Button variant="ghost" onClick={() => setIsCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-env-form" variant="primary">
              Create Environment
            </Button>
          </>
        }
      >
        <form
          id="create-env-form"
          onSubmit={handleCreateSubmit}
          style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}
        >
          <Input
            id="new-env-name"
            label="Environment Name"
            placeholder="e.g., Staging"
            value={newEnvName}
            onChange={(e) => {
              setNewEnvName(e.target.value);
              if (createError) setCreateError(null);
            }}
            autoFocus
          />
          {createError && (
            <div style={{ color: 'var(--status-danger)', fontSize: 'var(--text-xs)' }} role="alert">
              {createError}
            </div>
          )}
        </form>
      </Modal>

      <Modal
        isOpen={confirmDeleteEnv !== null}
        onClose={() => setConfirmDeleteEnv(null)}
        title="Delete Environment"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirmDeleteEnv(null)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (confirmDeleteEnv) {
                  deleteEnvironment(confirmDeleteEnv.id);
                  setConfirmDeleteEnv(null);
                }
              }}
            >
              Delete Environment
            </Button>
          </>
        }
      >
        <p style={{ fontSize: 'var(--text-sm)', color: 'var(--text-secondary)' }}>
          Are you sure you want to delete{' '}
          <strong style={{ color: 'var(--text-primary)' }}>
            {confirmDeleteEnv?.name}
          </strong>
          ? All variables inside this environment will be permanently removed.
        </p>
      </Modal>
    </div>
  );
}
