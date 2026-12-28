import { useApp } from '../context/AppContext';
import { Card, Input, Select } from '../components/common';
import type { AppSettings } from '../types/api';
import './Pages.css';

export function SettingsPage() {
  const { settings, setSettings } = useApp();

  return (
    <div className="af-page">
      <div className="af-page__header">
        <div>
          <h2 className="af-page__title">Settings</h2>
          <p className="af-page__subtitle">
            Configure request defaults and editor preferences. Changes persist to LocalStorage.
          </p>
        </div>
      </div>

      <div className="af-page__grid">
        <Card>
          <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 600, marginBottom: 'var(--space-4)' }}>
            Request Defaults
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            <Input
              label="Request Timeout (ms)"
              type="number"
              mono
              value={settings.requestTimeoutMs}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  requestTimeoutMs: Number(e.target.value) || 10000,
                }))
              }
            />

            <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', fontSize: 'var(--text-sm)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={settings.followRedirects}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    followRedirects: e.target.checked,
                  }))
                }
              />
              <span>Follow HTTP redirects automatically</span>
            </label>
          </div>
        </Card>

        <Card>
          <h3 style={{ fontSize: 'var(--text-base)', fontWeight: 600, marginBottom: 'var(--space-4)' }}>
            Editor & Formatting
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            <Select
              label="Editor Font Size"
              value={settings.editorFontSize}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  editorFontSize: e.target.value as AppSettings['editorFontSize'],
                }))
              }
              options={[
                { value: 'sm', label: 'Small (12px)' },
                { value: 'md', label: 'Medium (13px)' },
                { value: 'lg', label: 'Large (14px)' },
              ]}
            />

            <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)', fontSize: 'var(--text-sm)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={settings.prettyPrintJson}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    prettyPrintJson: e.target.checked,
                  }))
                }
              />
              <span>Pretty-print JSON responses</span>
            </label>
          </div>
        </Card>
      </div>
    </div>
  );
}
