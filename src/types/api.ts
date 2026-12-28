export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type BodyType = 'none' | 'json' | 'raw' | 'form-data';

export interface KeyValuePair {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  description?: string;
}

export type QueryParam = KeyValuePair;
export type RequestHeader = KeyValuePair;

export interface ApiRequest {
  id: string;
  name: string;
  method: HttpMethod;
  url: string;
  params: QueryParam[];
  headers: RequestHeader[];
  bodyType: BodyType;
  body: string;
  collectionId?: string;
}

export interface PreparedRequestConfig {
  url: string;
  method: HttpMethod;
  headers: Record<string, string>;
  body?: string;
}

export interface ApiResponse {
  status: number;
  statusText: string;
  timeMs: number;
  sizeBytes: number;
  headers: Record<string, string>;
  body: string;
  contentType: string;
  isJson: boolean;
}

export interface RequestError {
  title: string;
  message: string;
  isCorsLikely?: boolean;
  isTimeout?: boolean;
}

export interface SavedRequest extends ApiRequest {
  collectionId: string;
  updatedAt: string;
}

export interface ApiCollection {
  id: string;
  name: string;
  description: string;
  requests: SavedRequest[];
  createdAt: string;
  updatedAt: string;
}

export interface HistoryEntry {
  id: string;
  method: HttpMethod;
  url: string;
  params: QueryParam[];
  headers: RequestHeader[];
  bodyType: BodyType;
  body: string;
  timestamp: string;
  status: number | null;
  statusText?: string;
  timeMs: number;
  error?: RequestError;
}

export type EnvironmentVariable = KeyValuePair;

export interface Environment {
  id: string;
  name: string;
  variables: EnvironmentVariable[];
}

export interface AppSettings {
  requestTimeoutMs: number;
  followRedirects: boolean;
  prettyPrintJson: boolean;
  editorFontSize: 'sm' | 'md' | 'lg';
}
