import type { ClassroomProfile } from '../types/classroom';
import { useClassroomStore } from '../stores/classroomStore';

export class ClassroomApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function extractErrorMessage(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null;
  const err = (body as { error?: unknown }).error;
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object') {
    const flat = err as { formErrors?: string[]; fieldErrors?: Record<string, string[]> };
    const messages = [
      ...(flat.formErrors ?? []),
      ...Object.values(flat.fieldErrors ?? {}).flat(),
    ];
    if (messages.length) return messages.join(', ');
  }
  return null;
}

async function classroomFetch(path: string, options: RequestInit = {}): Promise<Response> {
  const { backendUrl, token } = useClassroomStore.getState();
  if (!backendUrl) throw new ClassroomApiError('Not connected to a classroom server', 0);

  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let res: Response;
  try {
    res = await fetch(`${backendUrl}${path}`, { ...options, headers });
  } catch {
    throw new ClassroomApiError('Could not reach the classroom server', 0);
  }

  return res;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await classroomFetch(path, options);
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ClassroomApiError(extractErrorMessage(body) ?? `Request failed (${res.status})`, res.status);
  }
  return body as T;
}

type Registration = { name: string; username: string; password: string };
type StudentSession = { token: string; student: ClassroomProfile; recoveryCode: string };

export function classroomLoginField(identifier: string) {
  const login = identifier.trim();
  return login.includes('@') ? { email: login } : { identifier: login };
}

export const classroomApi = {
  health: () => request<{ ok: boolean; requiresTeacherSetup: boolean; allowOpenTeacherSignup: boolean }>('/api/health'),

  teacherRegister: (data: Registration & { signupCode?: string }) =>
    request<{ token: string; teacher: ClassroomProfile; recoveryCode: string }>('/api/auth/teacher/register', {
      method: 'POST', body: JSON.stringify(data),
    }),
  teacherLogin: (identifier: string, password: string) =>
    request<{ token: string; teacher: ClassroomProfile }>('/api/auth/teacher/login', {
      method: 'POST', body: JSON.stringify({ ...classroomLoginField(identifier), password }),
    }),
  studentRegister: (data: Registration) =>
    request<StudentSession>('/api/auth/student/register', {
      method: 'POST', body: JSON.stringify(data),
    }),
  studentLogin: (identifier: string, password: string) =>
    request<{ token: string; student: ClassroomProfile } | { requiresPasswordChange: true }>('/api/auth/student/login', {
      method: 'POST', body: JSON.stringify({ ...classroomLoginField(identifier), password }),
    }),
  finishTemporaryPassword: (identifier: string, currentPassword: string, newPassword: string) =>
    request<StudentSession>('/api/auth/student/set-permanent-password', {
      method: 'POST', body: JSON.stringify({ identifier, currentPassword, newPassword }),
    }),

  get: <T>(path: string) => request<T>(path),
  uploadTextbook: async (
    classId: string,
    file: File,
    title: string,
    format: string,
    kind: 'textbook' | 'reading' = 'textbook',
    onProgress?: (fraction: number) => void,
  ): Promise<{ id: string; kind: 'textbook' | 'reading' }> => {
    const CHUNK_BYTES = 16 * 1024 * 1024;
    if (file.size <= CHUNK_BYTES) {
      const res = await request<{ id: string; kind: 'textbook' | 'reading' }>(
        '/api/teacher/textbooks/class/' + classId + '?' + new URLSearchParams({ title, format, kind }),
        { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file },
      );
      onProgress?.(1);
      return res;
    }
    const { uploadId } = await request<{ uploadId: string }>(
      '/api/teacher/textbooks/class/' + classId + '/uploads',
      { method: 'POST', body: JSON.stringify({ size: file.size }) },
    );
    let offset = 0;
    while (offset < file.size) {
      const end = Math.min(file.size, offset + CHUNK_BYTES);
      const chunk = file.slice(offset, end);
      const step = await request<{ offset: number }>(
        '/api/teacher/textbooks/class/' + classId + '/uploads/' + uploadId + '?offset=' + offset,
        { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: chunk },
      );
      offset = step.offset;
      onProgress?.(offset / file.size);
    }
    return request<{ id: string; kind: 'textbook' | 'reading' }>(
      '/api/teacher/textbooks/class/' + classId + '/uploads/' + uploadId + '/complete',
      { method: 'POST', body: JSON.stringify({ title, format, kind, size: file.size }) },
    );
  },
  updateTextbook: (classId: string, id: string, patch: { title?: string; kind?: 'textbook' | 'reading' }) =>
    request('/api/teacher/textbooks/class/' + classId + '/' + id, {
      method: 'PATCH', body: JSON.stringify(patch),
    }),
  downloadTextbook: async (role: 'teacher' | 'student', id: string, fallbackFilename: string) => {
    const { backendUrl } = useClassroomStore.getState();
    const { url } = await request<{ url: string }>('/api/' + role + '/textbooks/' + id + '/download', { method: 'POST' });
    const link = document.createElement('a');
    link.href = backendUrl + url;
    link.download = fallbackFilename;
    link.click();
  },
  textbookBytes: async (path: string, signal: AbortSignal, range?: [number, number]) => {
    const headers = new Headers();
    if (range) headers.set('Range', 'bytes=' + range[0] + '-' + (range[1] - 1));
    const res = await classroomFetch(path, { headers, signal });
    if (res.status !== (range ? 206 : 200)) throw new ClassroomApiError('Textbook unavailable', res.status);
    return res.arrayBuffer();
  },
  saveContentAudio: (path: string, method: 'POST' | 'PUT', content: unknown, audio: File) => {
    const form = new FormData();
    form.set('content', JSON.stringify(content));
    form.set('audio', audio);
    return request(path, { method, body: form });
  },
  getAudio: async (path: string, signal: AbortSignal) => {
    const res = await classroomFetch(path, { signal });
    if (!res.ok) throw new ClassroomApiError('Could not load this recording', res.status);
    return res.blob();
  },
  post: <T>(path: string, data?: unknown) =>
    request<T>(path, { method: 'POST', body: data !== undefined ? JSON.stringify(data) : undefined }),
  put: <T>(path: string, data?: unknown) =>
    request<T>(path, { method: 'PUT', body: data !== undefined ? JSON.stringify(data) : undefined }),
  patch: <T>(path: string, data?: unknown) =>
    request<T>(path, { method: 'PATCH', body: data !== undefined ? JSON.stringify(data) : undefined }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};
