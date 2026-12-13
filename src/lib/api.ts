import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { clinicBrand } from '@/constants/clinic-brand';

const apiBaseUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ?? '';
const tokenKey = `${clinicBrand.id}-clinic-access-token`;
const activeTenantKey = `${clinicBrand.id}-clinic-active-tenant`;
let accessToken: string | null | undefined;
let activeTenantId: string | null | undefined;
let toastHandler: ((message: string, tone: 'success' | 'error') => void) | null = null;

export function setApiToastHandler(handler: ((message: string, tone: 'success' | 'error') => void) | null) {
  toastHandler = handler;
}

export const isBackendConfigured = Boolean(apiBaseUrl);

export class ApiError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
    this.name = 'ApiError';
  }
}

export type ApiProfile = {
  id: number | string;
  user_id: string;
  full_name: string | null;
  phone: string;
  role: 'patient' | 'doctor' | 'admin';
};

async function readToken() {
  if (accessToken !== undefined) return accessToken;
  accessToken = Platform.OS === 'web'
    ? globalThis.localStorage?.getItem(tokenKey) ?? null
    : await SecureStore.getItemAsync(tokenKey);
  return accessToken;
}

export const getAccessToken = readToken;

async function readActiveTenantId() {
  if (activeTenantId !== undefined) return activeTenantId;
  activeTenantId = Platform.OS === 'web'
    ? globalThis.localStorage?.getItem(activeTenantKey) ?? null
    : await SecureStore.getItemAsync(activeTenantKey);
  return activeTenantId;
}

export const getActiveTenantId = readActiveTenantId;

export async function saveActiveTenantId(tenantId: string | null) {
  activeTenantId = tenantId;
  if (Platform.OS === 'web') {
    if (tenantId) globalThis.localStorage?.setItem(activeTenantKey, tenantId);
    else globalThis.localStorage?.removeItem(activeTenantKey);
    return;
  }
  if (tenantId) await SecureStore.setItemAsync(activeTenantKey, tenantId);
  else await SecureStore.deleteItemAsync(activeTenantKey);
}

export async function saveAccessToken(token: string | null) {
  accessToken = token;
  if (Platform.OS === 'web') {
    if (token) globalThis.localStorage?.setItem(tokenKey, token);
    else globalThis.localStorage?.removeItem(tokenKey);
    return;
  }
  if (token) await SecureStore.setItemAsync(tokenKey, token);
  else await SecureStore.deleteItemAsync(tokenKey);
}

function requestUrl(action: string, params?: Record<string, string | number | boolean | undefined>) {
  if (!apiBaseUrl) {
    throw new Error(`${clinicBrand.appName} API URL is not configured. Set EXPO_PUBLIC_API_URL in your app environment.`);
  }
  const url = new URL(apiBaseUrl);
  url.searchParams.set('action', action);
  Object.entries(params ?? {}).forEach(([key, value]) => {
    if (value !== undefined) url.searchParams.set(key, String(value));
  });
  return url.toString();
}

async function request<T>(
  action: string,
  method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE',
  body?: unknown,
  params?: Record<string, string | number | boolean | undefined>,
  isForm = false,
): Promise<T> {
  const token = await readToken();
  const tenantId = await readActiveTenantId();
  const headers: Record<string, string> = {};
  if (tenantId) headers['X-Tenant-ID'] = tenantId;
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!isForm && body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(requestUrl(action, params), {
    method,
    headers,
    body: body === undefined ? undefined : isForm ? body as FormData : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null) as { error?: string } | null;
  if (!response.ok) {
    toastHandler?.(payload?.error ?? `The server returned HTTP ${response.status}.`, 'error');
    throw new ApiError(payload?.error ?? `The server returned HTTP ${response.status}.`, response.status);
  }
  if (method !== 'GET' && !['login', 'register', 'logout'].includes(action)) {
    toastHandler?.('Saved successfully.', 'success');
  }
  return payload as T;
}

export function apiGet<T>(
  action: string,
  params?: Record<string, string | number | boolean | undefined>,
) {
  return request<T>(action, 'GET', undefined, params);
}

export function apiPost<T>(
  action: string,
  body?: unknown,
  params?: Record<string, string | number | boolean | undefined>,
) {
  return request<T>(action, 'POST', body, params);
}

export function apiPatch<T>(
  action: string,
  body: unknown,
  params?: Record<string, string | number | boolean | undefined>,
) {
  return request<T>(action, 'PATCH', body, params);
}

export function apiPut<T>(
  action: string,
  body: unknown,
  params?: Record<string, string | number | boolean | undefined>,
) {
  return request<T>(action, 'PUT', body, params);
}

export function apiDelete<T>(
  action: string,
  params?: Record<string, string | number | boolean | undefined>,
) {
  return request<T>(action, 'DELETE', undefined, params);
}

export async function apiUpload<T>(
  action: string,
  params: Record<string, string>,
  asset: { uri: string; fileName?: string | null; mimeType?: string | null },
) {
  const form = new FormData();
  const name = asset.fileName || 'clinical-report.jpg';
  const response = await fetch(asset.uri);
  if (!response.ok) {
    throw new Error('The selected image could not be read from this device.');
  }
  form.append('file', await response.blob(), name);
  return request<T>(action, 'POST', form, params, true);
}
