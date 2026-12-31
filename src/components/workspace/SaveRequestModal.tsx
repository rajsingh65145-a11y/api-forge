import { useEffect, useState, type FormEvent } from 'react';
import { FolderPlus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Badge, Button, Input, Modal, Select } from '../common';
import './SaveRequestModal.css';

interface SaveRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function SaveRequestModal({ isOpen, onClose }: SaveRequestModalProps) {
  const {
    activeRequest,
    collections,
    createCollection,
    saveRequestToCollection,
  } = useApp();

  const [requestName, setRequestName] = useState('');
  const [selectedCollectionId, setSelectedCollectionId] = useState('');
  const [isCreatingCollection, setIsCreatingCollection] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setRequestName(activeRequest.name || 'Untitled Request');
    const fallbackId =
      activeRequest.collectionId &&
      collections.some((c) => c.id === activeRequest.collectionId)
        ? activeRequest.collectionId
        : collections[0]?.id ?? '';
    setSelectedCollectionId(fallbackId);
    setIsCreatingCollection(collections.length === 0);
    setNewCollectionName('');
    setError(null);
  }, [isOpen, activeRequest, collections]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    let targetCollectionId = selectedCollectionId;

    if (isCreatingCollection) {
      const colResult = await createCollection(newCollectionName);
      if (!colResult.ok || !colResult.data) {
        setError(colResult.error ?? 'Collection name cannot be empty.');
        return;
      }
      targetCollectionId = colResult.data.id;
    }

    const saveResult = await saveRequestToCollection(
      targetCollectionId,
      requestName,
      activeRequest
    );

    if (!saveResult.ok) {
      setError(saveResult.error ?? 'Unable to save request.');
      return;
    }

    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Save Request to Collection"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="save-request-form" variant="primary">
            Save Request
          </Button>
        </>
      }
    >
      <form id="save-request-form" className="af-save-modal__form" onSubmit={handleSubmit}>
        <div className="af-save-modal__preview">
          <Badge tone={activeRequest.method}>{activeRequest.method}</Badge>
          <span className="af-save-modal__url mono">
            {activeRequest.url || 'No URL entered'}
          </span>
        </div>

        <Input
          id="save-req-name"
          label="Request Name"
          placeholder="e.g., Get Active Users"
          value={requestName}
          onChange={(e) => setRequestName(e.target.value)}
          autoFocus
        />

        {!isCreatingCollection && collections.length > 0 ? (
          <div className="af-save-modal__col-row">
            <Select
              id="save-req-collection"
              label="Collection"
              value={selectedCollectionId}
              onChange={(e) => setSelectedCollectionId(e.target.value)}
              options={collections.map((c) => ({
                value: c.id,
                label: `${c.name} (${c.requests.length})`,
              }))}
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              leftIcon={<FolderPlus size={14} />}
              onClick={() => {
                setIsCreatingCollection(true);
                setError(null);
              }}
            >
              Or create a new collection
            </Button>
          </div>
        ) : (
          <div className="af-save-modal__col-row">
            <Input
              id="save-new-col-name"
              label="New Collection Name"
              placeholder="e.g., User Service"
              value={newCollectionName}
              onChange={(e) => setNewCollectionName(e.target.value)}
            />
            {collections.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setIsCreatingCollection(false);
                  setError(null);
                }}
              >
                Select existing collection instead
              </Button>
            )}
          </div>
        )}

        {error && (
          <div className="af-save-modal__error" role="alert">
            {error}
          </div>
        )}
      </form>
    </Modal>
  );
}
