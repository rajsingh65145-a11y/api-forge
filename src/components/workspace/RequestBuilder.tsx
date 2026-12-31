import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eraser,
  Loader2,
  Minimize2,
  Save,
  Send,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { executeHttpRequest } from '../../services/httpClient';
import type { BodyType, HttpMethod, QueryParam } from '../../types/api';
import {
  copyToClipboard,
  downloadJsonFile,
  formatJsonWithIndent,
  minifyJson,
} from '../../utils/jsonUtils';
import {
  buildDisplayUrlWithParams,
  buildHeadersRecord,
  buildUrlWithParams,
  methodSupportsBody,
  resolveRequestVariables,
  validateJsonBody,
  validateUrl,
} from '../../utils/requestUtils';
import { Button, Card, Input, Select, Tabs, type TabItem } from '../common';
import { KeyValueTable } from './KeyValueTable';
import { SaveRequestModal } from './SaveRequestModal';
import './RequestBuilder.css';

type RequestTab = 'params' | 'headers' | 'body';

const HTTP_METHODS: { value: HttpMethod; label: HttpMethod }[] = [
  { value: 'GET', label: 'GET' },
  { value: 'POST', label: 'POST' },
  { value: 'PUT', label: 'PUT' },
  { value: 'PATCH', label: 'PATCH' },
  { value: 'DELETE', label: 'DELETE' },
];

const BODY_TYPES: { value: BodyType; label: string }[] = [
  { value: 'none', label: 'None' },
  { value: 'json', label: 'JSON' },
  { value: 'raw', label: 'Raw Text' },
];

export function RequestBuilder() {
  const {
    activeRequest,
    setActiveRequest,
    setActiveResponse,
    isSending,
    setIsSending,
    setRequestError,
    addHistoryEntry,
    environments,
    activeEnvironmentId,
    settings,
  } = useApp();

  const [activeTab, setActiveTab] = useState<RequestTab>('params');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [jsonValidNotice, setJsonValidNotice] = useState<boolean>(false);
  const [jsonIndent, setJsonIndent] = useState<2 | 4>(2);
  const [bodyCopied, setBodyCopied] = useState<boolean>(false);
  const [isSaveModalOpen, setIsSaveModalOpen] = useState<boolean>(false);

  const validTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setUrlError(null);
    setJsonError(null);
    setJsonValidNotice(false);
  }, [activeRequest.id]);

  useEffect(() => {
    return () => {
      if (validTimerRef.current !== null) window.clearTimeout(validTimerRef.current);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const supportsBody = methodSupportsBody(activeRequest.method);

  const tabItems: TabItem<RequestTab>[] = [
    {
      id: 'params',
      label: 'Params',
      count: activeRequest.params.filter((p) => p.enabled && p.key.trim() !== '').length,
    },
    {
      id: 'headers',
      label: 'Headers',
      count: activeRequest.headers.filter((h) => h.enabled && h.key.trim() !== '').length,
    },
    { id: 'body', label: 'Body' },
  ];

  const handleParamsChange = (params: QueryParam[]) => {
    setActiveRequest((prev) => ({
      ...prev,
      params,
      url: prev.url.trim() ? buildDisplayUrlWithParams(prev.url, params) : prev.url,
    }));
  };

  const handleFormatJson = () => {
    const res = formatJsonWithIndent(activeRequest.body, jsonIndent);
    if (!res.ok) {
      setJsonValidNotice(false);
      setJsonError(res.error);
      return;
    }
    setJsonError(null);
    setJsonValidNotice(false);
    setActiveRequest((prev) => ({ ...prev, body: res.output }));
  };

  const handleMinifyJson = () => {
    const res = minifyJson(activeRequest.body);
    if (!res.ok) {
      setJsonValidNotice(false);
      setJsonError(res.error);
      return;
    }
    setJsonError(null);
    setJsonValidNotice(false);
    setActiveRequest((prev) => ({ ...prev, body: res.output }));
  };

  const handleValidateJson = () => {
    if (!activeRequest.body.trim()) {
      setJsonValidNotice(false);
      setJsonError('JSON input is empty.');
      return;
    }
    const validation = validateJsonBody(activeRequest.body);
    if (!validation.valid) {
      setJsonValidNotice(false);
      setJsonError(validation.error ?? 'Invalid JSON.');
      return;
    }
    setJsonError(null);
    setJsonValidNotice(true);
    if (validTimerRef.current !== null) window.clearTimeout(validTimerRef.current);
    validTimerRef.current = window.setTimeout(() => setJsonValidNotice(false), 2000);
  };

  const handleCopyBody = async () => {
    const ok = await copyToClipboard(activeRequest.body);
    if (ok) {
      setBodyCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setBodyCopied(false), 1800);
    }
  };

  const handleDownloadBody = () => {
    downloadJsonFile(activeRequest.body, 'request-body.json');
  };

  const handleClearBody = () => {
    setJsonError(null);
    setJsonValidNotice(false);
    setActiveRequest((prev) => ({ ...prev, body: '' }));
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (isSending) return;

    const activeEnvironment = environments.find(
      (env) => env.id === activeEnvironmentId
    );
    const resolved = resolveRequestVariables(activeRequest, activeEnvironment);
    if (!resolved.ok) {
      setUrlError(resolved.error);
      return;
    }

    const urlValidation = validateUrl(resolved.url);
    if (!urlValidation.valid) {
      setUrlError(urlValidation.error ?? 'Invalid URL.');
      return;
    }
    setUrlError(null);

    let requestBody: string | undefined;
    if (supportsBody && activeRequest.bodyType !== 'none') {
      if (activeRequest.bodyType === 'json') {
        const jsonValidation = validateJsonBody(resolved.body);
        if (!jsonValidation.valid) {
          setJsonError(jsonValidation.error ?? 'Invalid JSON payload.');
          setActiveTab('body');
          return;
        }
        setJsonError(null);
      }
      requestBody = resolved.body;
    } else {
      setJsonError(null);
    }

    const finalUrl = buildUrlWithParams(resolved.url, resolved.params);
    const headers = buildHeadersRecord(resolved.headers);

    if (
      supportsBody &&
      activeRequest.bodyType === 'json' &&
      !Object.keys(headers).some((k) => k.toLowerCase() === 'content-type')
    ) {
      headers['Content-Type'] = 'application/json';
    }

    setIsSending(true);
    setRequestError(null);

    const result = await executeHttpRequest(
      {
        url: finalUrl,
        method: activeRequest.method,
        headers,
        bodyType: activeRequest.bodyType,
        body: requestBody,
        auth: activeRequest.auth,
      },
      {
        timeoutMs: settings.requestTimeoutMs,
        followRedirects: settings.followRedirects,
        prettyPrintJson: settings.prettyPrintJson,
      }
    );

    if (result.ok) {
      setActiveResponse(result.response);
      addHistoryEntry({
        method: activeRequest.method,
        url: finalUrl,
        params: activeRequest.params,
        headers: activeRequest.headers,
        bodyType: activeRequest.bodyType,
        body: activeRequest.body,
        status: result.response.status,
        statusText: result.response.statusText,
        timeMs: result.response.timeMs,
      });
    } else {
      setActiveResponse(null);
      setRequestError(result.error);
      addHistoryEntry({
        method: activeRequest.method,
        url: finalUrl,
        params: activeRequest.params,
        headers: activeRequest.headers,
        bodyType: activeRequest.bodyType,
        body: activeRequest.body,
        status: null,
        timeMs: result.timeMs,
        error: result.error,
      });
    }

    setIsSending(false);
  };

  return (
    <Card padding="none" className="af-req-builder">
      <form className="af-req-builder__bar" onSubmit={handleSend} noValidate>
        <div className="af-req-builder__method">
          <Select
            aria-label="HTTP Method"
            mono
            value={activeRequest.method}
            onChange={(e) => {
              const nextMethod = e.target.value as HttpMethod;
              setJsonError(null);
              setActiveRequest((prev) => ({
                ...prev,
                method: nextMethod,
              }));
            }}
            options={HTTP_METHODS}
          />
        </div>

        <div className="af-req-builder__url">
          <Input
            aria-label="Request URL"
            mono
            placeholder="https://api.example.com/v1/resource"
            value={activeRequest.url}
            onChange={(e) => {
              if (urlError) setUrlError(null);
              setActiveRequest((prev) => ({ ...prev, url: e.target.value }));
            }}
          />
        </div>

        <div className="af-req-builder__actions">
          <Button
            type="button"
            variant="secondary"
            leftIcon={<Save size={15} />}
            onClick={() => setIsSaveModalOpen(true)}
          >
            Save
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={isSending}
            leftIcon={
              isSending ? (
                <Loader2 size={15} className="af-spin" />
              ) : (
                <Send size={15} />
              )
            }
          >
            {isSending ? 'Sending...' : 'Send'}
          </Button>
        </div>
      </form>

      <SaveRequestModal
        isOpen={isSaveModalOpen}
        onClose={() => setIsSaveModalOpen(false)}
      />

      {urlError && (
        <div className="af-req-builder__error" role="alert">
          <AlertCircle size={15} />
          <span>{urlError}</span>
        </div>
      )}

      <Tabs items={tabItems} activeTab={activeTab} onChange={setActiveTab} />

      <div className="af-req-builder__panel">
        {activeTab === 'params' && (
          <KeyValueTable
            items={activeRequest.params}
            onChange={handleParamsChange}
            keyPlaceholder="Query parameter"
            valuePlaceholder="Value"
            addLabel="Add Parameter"
          />
        )}

        {activeTab === 'headers' && (
          <KeyValueTable
            items={activeRequest.headers}
            onChange={(headers) => setActiveRequest((prev) => ({ ...prev, headers }))}
            keyPlaceholder="Header name"
            valuePlaceholder="Header value"
            addLabel="Add Header"
          />
        )}

        {activeTab === 'body' && (
          <div className="af-req-builder__body">
            {!supportsBody ? (
              <div className="af-req-builder__empty-body">
                Request body is available for POST, PUT, and PATCH methods. Current method:{' '}
                <strong className="mono">{activeRequest.method}</strong>.
              </div>
            ) : (
              <>
                <div className="af-req-builder__body-bar">
                  <div className="af-req-builder__body-left">
                    <span className="af-req-builder__hint">Payload Format</span>
                    <div className="af-req-builder__body-select">
                      <Select
                        aria-label="Body Type"
                        value={activeRequest.bodyType}
                        onChange={(e) => {
                          setJsonError(null);
                          setActiveRequest((prev) => ({
                            ...prev,
                            bodyType: e.target.value as BodyType,
                          }));
                        }}
                        options={BODY_TYPES}
                      />
                    </div>
                  </div>

                  {activeRequest.bodyType === 'json' && (
                    <div className="af-req-builder__json-tools">
                      <div className="af-req-builder__indent-select">
                        <Select
                          aria-label="JSON Indentation"
                          value={String(jsonIndent)}
                          onChange={(e) => setJsonIndent(Number(e.target.value) as 2 | 4)}
                          options={[
                            { value: '2', label: '2 spaces' },
                            { value: '4', label: '4 spaces' },
                          ]}
                        />
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<Sparkles size={14} />}
                        onClick={handleFormatJson}
                      >
                        Format
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<Minimize2 size={14} />}
                        onClick={handleMinifyJson}
                      >
                        Minify
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<CheckCircle2 size={14} />}
                        onClick={handleValidateJson}
                      >
                        Validate
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={bodyCopied ? <Check size={14} /> : <Copy size={14} />}
                        onClick={handleCopyBody}
                        disabled={!activeRequest.body.trim()}
                      >
                        {bodyCopied ? 'Copied' : 'Copy'}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<Download size={14} />}
                        onClick={handleDownloadBody}
                        disabled={!activeRequest.body.trim()}
                      >
                        .json
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        leftIcon={<Eraser size={14} />}
                        onClick={handleClearBody}
                        disabled={!activeRequest.body}
                      >
                        Clear
                      </Button>
                    </div>
                  )}
                </div>

                {activeRequest.bodyType === 'none' ? (
                  <div className="af-req-builder__empty-body">
                    This request does not have a body. Select JSON or Raw Text to attach a payload.
                  </div>
                ) : (
                  <>
                    <textarea
                      className={`af-req-builder__editor mono ${
                        jsonError ? 'af-req-builder__editor--error' : ''
                      }`}
                      rows={8}
                      value={activeRequest.body}
                      onChange={(e) => {
                        if (jsonError) setJsonError(null);
                        setActiveRequest((prev) => ({ ...prev, body: e.target.value }));
                      }}
                      placeholder='{"key": "value"}'
                      spellCheck={false}
                    />
                    {jsonError && (
                      <div className="af-req-builder__json-error" role="alert">
                        <AlertCircle size={14} />
                        <span className="mono">{jsonError}</span>
                      </div>
                    )}
                    {jsonValidNotice && !jsonError && (
                      <div className="af-req-builder__json-valid" role="status">
                        <CheckCircle2 size={14} />
                        <span>Valid JSON</span>
                      </div>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
