export type HttpMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'PATCH'
  | 'DELETE'
  | 'HEAD'
  | 'OPTIONS';

export type BodyType = 'none' | 'json' | 'raw' | 'form-data';

export type RequestAuth =
  | { type: 'none' }
  | { type: 'bearer'; token: string }
  | { type: 'basic'; username: string; password: string }
  | { type: 'api-key'; key: string; value: string; addTo?: 'header' | 'query' };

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
  folderId?: string | null;
  auth?: RequestAuth | null;
  description?: string;
}

export interface PreparedRequestConfig {
  url: string;
  method: HttpMethod;
  headers: RequestHeader[] | Record<string, string>;
  params?: QueryParam[];
  bodyType?: BodyType;
  body?: string;
  auth?: RequestAuth | null;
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

export interface ApiFolder {
  id: string;
  collectionId: string;
  parentId: string | null;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedRequest extends ApiRequest {
  collectionId: string;
  folderId?: string | null;
  updatedAt: string;
}

export interface ApiCollection {
  id: string;
  name: string;
  description: string;
  folders?: ApiFolder[];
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
  sizeBytes?: number;
  success?: boolean;
  errorCategory?: string | null;
  authType?: string;
  requiresAuthReentry?: boolean;
  responseHeaders?: Record<string, string> | null;
  responseBody?: string | null;
  error?: RequestError;
}

export interface EnvironmentVariable extends KeyValuePair {
  isSecret?: boolean;
}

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
