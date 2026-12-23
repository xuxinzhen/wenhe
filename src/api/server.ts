/**
 * Client for the WenHe local server (本机服务端).
 *
 * The web app is served BY the server, so all REST calls are same-origin
 * relative URLs (`/api/...`).  During `vite dev` the same paths are proxied to
 * the local server (see vite.config.ts).
 */
export interface AuthInfo {
  phone: string;
  masked: string;
  token: string;
}

export interface ServerHealth {
  ok: boolean;
  name: string;
  version: string;
  model: string;
  tts: boolean;
  lan_ips: string[];
  https_urls: string[];
  primary_url?: string | null;
  tailscale?: {
    available: boolean;
    ip: string | null;
    dns_name: string | null;
    backend_state: string | null;
  };
  tailscale_urls?: string[];
  http_local: string;
  stats: { users: number; coach_sessions: number };
  dist_ready: boolean;
}

export interface CoachForm {
  text: string;
  speak: string;
  level: string;
  kind: string;
  t: number;
}

export interface CoachEvent {
  t: number;
  kind: string; // rep | form | praise | milestone | segment_start | segment_end | session_end
  ex?: string | null;
  text: string;
  speak: string;
  rep?: number | null;
  rep_total?: number;
  voice_key?: string | null;
  level?: string;
  data?: Record<string, unknown>;
}

export interface CoachState {
  type: 'state';
  t: number;
  exercise: string;
  kind: 'reps' | 'hold';
  ok: boolean;
  ready: boolean;
  phase: string | null;
  reps: number;
  hold: number;
  target?: number | null;
  form?: CoachForm | null;
  metrics?: Record<string, number | boolean>;
  events: CoachEvent[];
  fps: number;
  pose_ms: number;
  frames: number;
}

const AUTH_KEY = 'wenhe_auth_v2';

export function getAuth(): AuthInfo | null {
  try {
    const raw = window.localStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const a = JSON.parse(raw) as AuthInfo;
    if (!a || !a.token || !a.phone) return null;
    return a;
  } catch {
    return null;
  }
}

export function setAuth(a: AuthInfo | null): void {
  try {
    if (a) window.localStorage.setItem(AUTH_KEY, JSON.stringify(a));
    else window.localStorage.removeItem(AUTH_KEY);
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { auth?: AuthInfo | null } = {}
): Promise<T> {
  const { auth, headers, ...rest } = options;
  const h: Record<string, string> = {
    ...(headers as Record<string, string> | undefined),
  };
  if (auth?.token) h.Authorization = `Bearer ${auth.token}`;
  if (rest.body && !h['Content-Type']) h['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(path, { ...rest, headers: h });
  } catch {
    throw new ApiError(0, '无法连接本机服务：请确认电脑端已启动服务，且手机已打开 Tailscale');
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const msg =
      (data && typeof data === 'object' && 'detail' in data
        ? String((data as { detail: unknown }).detail)
        : '') || `请求失败（${res.status}）`;
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

export async function fetchHealth(): Promise<ServerHealth> {
  return apiFetch<ServerHealth>('/api/health');
}

export async function loginWithPhone(phone: string): Promise<AuthInfo> {
  const res = await apiFetch<{
    ok: boolean;
    token: string;
    phone: string;
    masked: string;
  }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ phone }),
  });
  return { phone: res.phone, masked: res.masked, token: res.token };
}

export async function fetchServerState(
  auth: AuthInfo
): Promise<{ state: Record<string, unknown> | null; updated_at: number | null }> {
  return apiFetch('/api/state', { auth });
}

export async function putServerState(
  auth: AuthInfo,
  state: unknown,
  keepalive = false
): Promise<{ updated_at: number }> {
  return apiFetch('/api/state', {
    method: 'PUT',
    auth,
    keepalive,
    body: JSON.stringify({ state }),
  });
}

export async function fetchMe(auth: AuthInfo): Promise<{
  ok: boolean;
  phone: string;
  masked: string;
  has_state: boolean;
  state_updated_at: number | null;
  coach_sessions: Array<{
    id: number;
    exercise: string;
    reps: number;
    hold_sec: number;
    ended_at: number;
  }>;
}> {
  return apiFetch('/api/me', { auth });
}

/** WebSocket URL for a live video-coaching session (same host as the page). */
export function coachWsUrl(
  token: string,
  exercise: 'pushup' | 'crunch' | 'plank',
  target: number
): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const q = new URLSearchParams({
    token,
    exercise,
    target: String(target),
  });
  return `${proto}//${window.location.host}/ws/coach?${q.toString()}`;
}

/** URL of a server-synthesised coaching line (wav, cached by the server). */
export function ttsUrl(text: string): string {
  return `/api/tts?text=${encodeURIComponent(text)}`;
}

export function isCameraAvailable(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) &&
    (window.isSecureContext || window.location.hostname === 'localhost')
  );
}
