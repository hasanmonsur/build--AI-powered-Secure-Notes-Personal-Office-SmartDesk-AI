import { EmailMessageItem } from '../types/smartdesk';

export const GMAIL_READONLY_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
export const CALENDAR_EVENTS_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
export const TASKS_SCOPE = 'https://www.googleapis.com/auth/tasks';
export const TASKS_READONLY_SCOPE = 'https://www.googleapis.com/auth/tasks.readonly';

export function hasWorkspaceScope(grantedScopes: string[], requiredScope: string): boolean {
  if (grantedScopes.includes(requiredScope)) return true;
  if (
    (requiredScope === GMAIL_READONLY_SCOPE || requiredScope === GMAIL_SEND_SCOPE) &&
    grantedScopes.includes('https://mail.google.com/')
  ) {
    return true;
  }
  if (
    requiredScope === CALENDAR_EVENTS_SCOPE &&
    grantedScopes.includes('https://www.googleapis.com/auth/calendar')
  ) {
    return true;
  }
  if (requiredScope === TASKS_READONLY_SCOPE && grantedScopes.includes(TASKS_SCOPE)) {
    return true;
  }
  return false;
}

export function isInsufficientScopeError(message: string | null | undefined): boolean {
  if (!message) return false;
  return /insufficient authentication scopes|insufficient permission|missing required.*permission|access_denied/i.test(
    message
  );
}

function decodeBase64Url(input: string): string {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

interface GmailHeader {
  name: string;
  value: string;
}

interface GmailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
}

function extractBodyText(payload: GmailPart | undefined): string {
  if (!payload) return '';
  if (payload.mimeType === 'text/plain' && payload.body?.data) {
    return decodeBase64Url(payload.body.data);
  }
  if (Array.isArray(payload.parts)) {
    for (const part of payload.parts) {
      const text = extractBodyText(part);
      if (text) return text;
    }
  }
  if (payload.body?.data) {
    return decodeBase64Url(payload.body.data).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  return '';
}

export async function fetchGmailInbox(accessToken: string, maxResults = 10): Promise<EmailMessageItem[]> {
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${maxResults}&q=in:inbox`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!listRes.ok) {
    const errData = await listRes.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Gmail list failed (${listRes.status})`);
  }
  const listJson = (await listRes.json()) as { messages?: Array<{ id: string }> };
  const ids = (listJson.messages ?? []).slice(0, maxResults);

  const items: Array<EmailMessageItem | null> = await Promise.all(
    ids.map(async ({ id }): Promise<EmailMessageItem | null> => {
      const msgRes = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );
      if (!msgRes.ok) return null;
      const msg = await msgRes.json();
      const headers: GmailHeader[] = msg?.payload?.headers ?? [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value || '';
      const body = extractBodyText(msg?.payload) || msg?.snippet || '';
      return {
        id: String(msg.id ?? id),
        source: 'gmail',
        from: getHeader('From') || 'Unknown Sender',
        subject: getHeader('Subject') || '(No Subject)',
        date: getHeader('Date') || 'Recent',
        snippet: String(msg.snippet || body.slice(0, 140)),
        body: String(body),
      } satisfies EmailMessageItem;
    })
  );

  return items.filter((item): item is EmailMessageItem => item !== null);
}

export async function sendGmailMessage(
  accessToken: string,
  params: { to: string; subject: string; body: string }
): Promise<{ id: string }> {
  const rawEmail = [
    `To: ${params.to}`,
    `Subject: ${params.subject}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'MIME-Version: 1.0',
    '',
    params.body,
  ].join('\r\n');

  const bytes = new TextEncoder().encode(rawEmail);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const encoded = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw: encoded }),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Failed to send Gmail message (${res.status})`);
  }
  return res.json();
}

export interface GoogleCalendarEventItem {
  id: string;
  summary: string;
  start: string;
  end: string;
  location: string;
  description: string;
  htmlLink?: string;
}

export async function fetchUpcomingCalendarEvents(
  accessToken: string,
  maxResults = 15
): Promise<GoogleCalendarEventItem[]> {
  const nowIso = new Date().toISOString();
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${encodeURIComponent(
      nowIso
    )}&singleEvents=true&orderBy=startTime&maxResults=${maxResults}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Calendar fetch failed (${res.status})`);
  }
  const json = await res.json();
  const items = Array.isArray(json.items) ? json.items : [];
  return items.map((ev: Record<string, unknown>) => {
    const startObj = (ev.start as Record<string, string> | undefined) ?? {};
    const endObj = (ev.end as Record<string, string> | undefined) ?? {};
    return {
      id: String(ev.id ?? ''),
      summary: String(ev.summary ?? 'Untitled Event'),
      start: startObj.dateTime || startObj.date || '',
      end: endObj.dateTime || endObj.date || '',
      location: String(ev.location ?? ''),
      description: String(ev.description ?? ''),
      htmlLink: typeof ev.htmlLink === 'string' ? ev.htmlLink : undefined,
    };
  });
}

export async function createGoogleCalendarEvent(
  accessToken: string,
  params: {
    summary: string;
    startIso: string;
    endIso: string;
    location?: string;
    description?: string;
  }
): Promise<GoogleCalendarEventItem> {
  const res = await fetch(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        summary: params.summary,
        location: params.location || undefined,
        description: params.description || undefined,
        start: { dateTime: new Date(params.startIso).toISOString() },
        end: { dateTime: new Date(params.endIso).toISOString() },
      }),
    }
  );
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Calendar event creation failed (${res.status})`);
  }
  const ev = await res.json();
  return {
    id: ev.id,
    summary: ev.summary,
    start: ev.start?.dateTime || params.startIso,
    end: ev.end?.dateTime || params.endIso,
    location: ev.location || '',
    description: ev.description || '',
    htmlLink: ev.htmlLink,
  };
}

export interface GoogleTaskListItem {
  id: string;
  title: string;
  updated?: string;
}

export interface GoogleTaskItem {
  id: string;
  taskListId: string;
  title: string;
  notes: string;
  status: 'needsAction' | 'completed';
  due?: string;
  updated?: string;
  webViewLink?: string;
}

export async function fetchGoogleTaskLists(
  accessToken: string
): Promise<GoogleTaskListItem[]> {
  const res = await fetch(
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=25',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Google Tasks lists fetch failed (${res.status})`);
  }
  const json = await res.json();
  const items = Array.isArray(json.items) ? json.items : [];
  return items.map((list: Record<string, unknown>) => ({
    id: String(list.id ?? '@default'),
    title: String(list.title ?? 'My Tasks'),
    updated: typeof list.updated === 'string' ? list.updated : undefined,
  }));
}

export async function fetchGoogleTasks(
  accessToken: string,
  taskListId = '@default',
  maxResults = 40
): Promise<GoogleTaskItem[]> {
  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks?showCompleted=true&showHidden=true&maxResults=${maxResults}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Google Tasks fetch failed (${res.status})`);
  }
  const json = await res.json();
  const items = Array.isArray(json.items) ? json.items : [];
  return items
    .filter((t: Record<string, unknown>) => !t.deleted)
    .map((t: Record<string, unknown>) => ({
      id: String(t.id ?? ''),
      taskListId,
      title: String(t.title ?? '(Untitled Task)'),
      notes: String(t.notes ?? ''),
      status: t.status === 'completed' ? 'completed' : 'needsAction',
      due: typeof t.due === 'string' ? t.due : undefined,
      updated: typeof t.updated === 'string' ? t.updated : undefined,
      webViewLink: typeof t.webViewLink === 'string' ? t.webViewLink : undefined,
    }));
}

export async function createGoogleTask(
  accessToken: string,
  taskListId: string,
  params: { title: string; notes?: string; dueDate?: string }
): Promise<GoogleTaskItem> {
  const body: Record<string, unknown> = {
    title: params.title,
  };
  if (params.notes?.trim()) {
    body.notes = params.notes.trim();
  }
  if (params.dueDate) {
    body.due = `${params.dueDate}T00:00:00.000Z`;
  }

  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Failed to create Google Task (${res.status})`);
  }
  const t = await res.json();
  return {
    id: String(t.id ?? ''),
    taskListId,
    title: String(t.title ?? params.title),
    notes: String(t.notes ?? ''),
    status: t.status === 'completed' ? 'completed' : 'needsAction',
    due: typeof t.due === 'string' ? t.due : undefined,
    updated: typeof t.updated === 'string' ? t.updated : undefined,
    webViewLink: typeof t.webViewLink === 'string' ? t.webViewLink : undefined,
  };
}

export async function updateGoogleTaskStatus(
  accessToken: string,
  taskListId: string,
  taskId: string,
  status: 'needsAction' | 'completed'
): Promise<GoogleTaskItem> {
  const payload =
    status === 'completed'
      ? { status: 'completed' }
      : { status: 'needsAction', completed: null };

  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Failed to update Google Task (${res.status})`);
  }
  const t = await res.json();
  return {
    id: String(t.id ?? taskId),
    taskListId,
    title: String(t.title ?? ''),
    notes: String(t.notes ?? ''),
    status: t.status === 'completed' ? 'completed' : 'needsAction',
    due: typeof t.due === 'string' ? t.due : undefined,
    updated: typeof t.updated === 'string' ? t.updated : undefined,
    webViewLink: typeof t.webViewLink === 'string' ? t.webViewLink : undefined,
  };
}

export async function deleteGoogleTask(
  accessToken: string,
  taskListId: string,
  taskId: string
): Promise<void> {
  const res = await fetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData?.error?.message || `Failed to delete Google Task (${res.status})`);
  }
}
