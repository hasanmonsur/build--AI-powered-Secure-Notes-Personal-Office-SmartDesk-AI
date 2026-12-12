import {
  AiEngineMode,
  DailySummaryAIResult,
  DocumentAnalysisResult,
  EmailSummaryResult,
  KnowledgeQueryResult,
} from '../types/smartdesk';

export interface AiEngineConfig {
  mode: AiEngineMode;
  localEndpoint: string;
  localModel: string;
}

async function callLocalModelJson<T>(
  endpoint: string,
  model: string,
  systemPrompt: string,
  userPrompt: string
): Promise<T> {
  const normalizedBase = endpoint.replace(/\/+$/, '');
  const isOllamaNative = normalizedBase.endsWith('/api/chat') || normalizedBase.includes(':11434');
  const url = normalizedBase.endsWith('/api/chat') || normalizedBase.endsWith('/chat/completions')
    ? normalizedBase
    : `${normalizedBase}/api/chat`;

  const payload = isOllamaNative
    ? {
        model,
        stream: false,
        format: 'json',
        messages: [
          { role: 'system', content: `${systemPrompt} Respond ONLY with valid JSON.` },
          { role: 'user', content: userPrompt },
        ],
      }
    : {
        model,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: `${systemPrompt} Respond ONLY with valid JSON.` },
          { role: 'user', content: userPrompt },
        ],
      };

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`Local AI endpoint returned HTTP ${res.status}`);
  }

  const data = await res.json();
  const content = data?.message?.content ?? data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') {
    throw new Error('Unexpected response structure from local AI model.');
  }
  return JSON.parse(content) as T;
}

async function postServerAi<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function summarizeEmailWithAI(
  engine: AiEngineConfig,
  params: { subject: string; from: string; date: string; body: string }
): Promise<EmailSummaryResult> {
  if (engine.mode === 'local_ollama') {
    return callLocalModelJson<EmailSummaryResult>(
      engine.localEndpoint,
      engine.localModel,
      'Return JSON with keys: summary (string), priority ("urgent"|"action_required"|"fyi"), keyDates (string[]), actionItems (string[]), suggestedReply (string).',
      `Subject: ${params.subject}\nFrom: ${params.from}\nDate: ${params.date}\n\n${params.body}`
    );
  }
  return postServerAi<EmailSummaryResult>('/api/ai/summarize-email', params);
}

export async function analyzeDocumentWithAI(
  engine: AiEngineConfig,
  params: { filename: string; mimeType: string; textContent?: string; base64Data?: string }
): Promise<DocumentAnalysisResult> {
  if (engine.mode === 'local_ollama' && params.textContent) {
    return callLocalModelJson<DocumentAnalysisResult>(
      engine.localEndpoint,
      engine.localModel,
      'Return JSON with keys: title (string), executiveSummary (string), category ("strategy"|"legal"|"finance"|"operations"|"personal"|"document_analysis"), keyMetricsAndEntities (string[]), riskFlags (string[]), recommendedActions (string[]).',
      `Filename: ${params.filename}\n\n${params.textContent.slice(0, 24000)}`
    );
  }
  return postServerAi<DocumentAnalysisResult>('/api/ai/analyze-document', params);
}

export async function generateDailySummaryWithAI(
  engine: AiEngineConfig,
  params: {
    dateKey: string;
    tasks: Array<{ title: string; priority: string; status: string; dueDate: string }>;
    meetings: Array<{ title: string; startTime: string; location: string }>;
    emails: Array<{ subject: string; from: string; snippet: string }>;
    noteCount: number;
  }
): Promise<DailySummaryAIResult> {
  if (engine.mode === 'local_ollama') {
    return callLocalModelJson<DailySummaryAIResult>(
      engine.localEndpoint,
      engine.localModel,
      'Return JSON with keys: focusHeadline (string), summaryText (string), criticalDecisions (string[]), scheduleInsights (string[]).',
      JSON.stringify(params)
    );
  }
  return postServerAi<DailySummaryAIResult>('/api/ai/daily-summary', params);
}

export async function queryKnowledgeBaseWithAI(
  engine: AiEngineConfig,
  params: {
    question: string;
    entries: Array<{ id: string; title: string; category: string; summary: string; content: string }>;
  }
): Promise<KnowledgeQueryResult> {
  if (engine.mode === 'local_ollama') {
    return callLocalModelJson<KnowledgeQueryResult>(
      engine.localEndpoint,
      engine.localModel,
      'Return JSON with keys: answer (string), citedTitles (string[]), followUpSuggestions (string[]).',
      JSON.stringify(params)
    );
  }
  return postServerAi<KnowledgeQueryResult>('/api/ai/query-knowledge', params);
}

export async function assistNoteWithAI(
  engine: AiEngineConfig,
  params: { mode: 'polish' | 'extract_tasks' | 'executive_brief'; title: string; content: string }
): Promise<{ refinedContent: string; extractedTasks: string[] }> {
  if (engine.mode === 'local_ollama') {
    return callLocalModelJson<{ refinedContent: string; extractedTasks: string[] }>(
      engine.localEndpoint,
      engine.localModel,
      'Return JSON with keys: refinedContent (string), extractedTasks (string[]).',
      `Mode: ${params.mode}\nTitle: ${params.title}\n\n${params.content}`
    );
  }
  return postServerAi<{ refinedContent: string; extractedTasks: string[] }>(
    '/api/ai/assist-note',
    params
  );
}

export async function refineMessageWithAI(
  engine: AiEngineConfig,
  params: {
    channel: string;
    recipient: string;
    subject: string;
    body: string;
    tone: 'executive' | 'concise' | 'diplomatic';
  }
): Promise<{ subject: string; body: string }> {
  if (engine.mode === 'local_ollama') {
    return callLocalModelJson<{ subject: string; body: string }>(
      engine.localEndpoint,
      engine.localModel,
      'Return JSON with keys: subject (string), body (string).',
      JSON.stringify(params)
    );
  }
  return postServerAi<{ subject: string; body: string }>('/api/ai/refine-message', params);
}

export async function testLocalModelEndpoint(endpoint: string): Promise<{
  reachable: boolean;
  models: string[];
  detail: string;
}> {
  const base = endpoint.replace(/\/+$/, '').replace(/\/api\/chat$/, '').replace(/\/v1\/chat\/completions$/, '');
  try {
    const ollamaRes = await fetch(`${base}/api/tags`, { method: 'GET' });
    if (ollamaRes.ok) {
      const data = await ollamaRes.json();
      const models = Array.isArray(data?.models)
        ? data.models.map((m: { name?: string }) => m.name || 'unknown')
        : [];
      return {
        reachable: true,
        models,
        detail: `Connected to local model daemon (${models.length} model(s) ready).`,
      };
    }
  } catch {
    // Try OpenAI-compatible /v1/models next
  }

  try {
    const v1Res = await fetch(`${base}/v1/models`, { method: 'GET' });
    if (v1Res.ok) {
      const data = await v1Res.json();
      const models = Array.isArray(data?.data)
        ? data.data.map((m: { id?: string }) => m.id || 'unknown')
        : [];
      return {
        reachable: true,
        models,
        detail: `Connected to OpenAI-compatible local server (${models.length} model(s) ready).`,
      };
    }
  } catch {
    // Endpoint unreachable from browser
  }

  return {
    reachable: false,
    models: [],
    detail:
      'Local endpoint not reachable from this browser session. Start Ollama or LM Studio with CORS enabled (e.g. OLLAMA_ORIGINS="*") or use SmartDesk Cloud AI.',
  };
}
