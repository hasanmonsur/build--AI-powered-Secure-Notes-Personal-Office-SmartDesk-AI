import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import dns from 'dns/promises';
import net from 'net';
import tls from 'tls';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT ? Number(process.env.PORT) : 3000;
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function extractUpstreamError(err: unknown): {
  statusCode: number;
  message: string;
  isTransient: boolean;
} {
  const raw = err instanceof Error ? err.message : String(err);
  let parsedCode: number | undefined;
  let parsedMessage = raw;
  let parsedStatus = '';

  const errObj = err as { status?: number; code?: number } | undefined;
  if (typeof errObj?.status === 'number') parsedCode = errObj.status;
  if (typeof errObj?.code === 'number') parsedCode = errObj.code;

  try {
    const jsonStart = raw.indexOf('{');
    if (jsonStart !== -1) {
      const json = JSON.parse(raw.slice(jsonStart)) as {
        error?: { code?: number; message?: string; status?: string };
      };
      if (json?.error) {
        if (typeof json.error.code === 'number') parsedCode = json.error.code;
        if (typeof json.error.message === 'string') parsedMessage = json.error.message;
        if (typeof json.error.status === 'string') parsedStatus = json.error.status;
      }
    }
  } catch {
    // Keep original message if not JSON
  }

  const isTransient =
    parsedCode === 503 ||
    parsedCode === 500 ||
    parsedCode === 502 ||
    parsedCode === 504 ||
    parsedCode === 429 ||
    /UNAVAILABLE|high demand|overloaded|temporarily|rate limit|ECONNRESET|ETIMEDOUT/i.test(
      `${parsedStatus} ${parsedMessage}`
    );

  const statusCode =
    parsedCode && parsedCode >= 400 && parsedCode < 600
      ? parsedCode
      : isTransient
        ? 503
        : 500;

  if (statusCode === 503 || /high demand|UNAVAILABLE/i.test(`${parsedStatus} ${parsedMessage}`)) {
    return {
      statusCode: 503,
      message:
        'The AI model is temporarily experiencing high demand. Please wait a few seconds and retry.',
      isTransient: true,
    };
  }

  if (statusCode === 429) {
    return {
      statusCode: 429,
      message:
        'AI request rate limit reached. Please wait a moment and try again, or verify your API key quota in Settings > Secrets.',
      isTransient: true,
    };
  }

  return { statusCode, message: parsedMessage, isTransient };
}

async function generateContentWithResilience(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
) {
  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: PRIMARY_MODEL, delayMs: 0 },
    { model: PRIMARY_MODEL, delayMs: 800 },
    { model: PRIMARY_MODEL, delayMs: 1800 },
    { model: FALLBACK_MODEL, delayMs: 400 },
    { model: FALLBACK_MODEL, delayMs: 1400 },
  ];

  let lastErr: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await sleep(attempt.delayMs);
    }
    try {
      return await ai.models.generateContent({
        ...params,
        model: attempt.model,
      });
    } catch (err) {
      lastErr = err;
      const info = extractUpstreamError(err);
      if (!info.isTransient) {
        throw err;
      }
    }
  }
  throw lastErr;
}

function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please add your API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function safeJsonParse(raw: string | undefined, fallbackError: string) {
  if (!raw) {
    throw new Error(fallbackError);
  }
  return JSON.parse(raw.trim());
}

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '15mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'smartdesk-ai' });
  });

  app.post('/api/ai/summarize-email', async (req, res) => {
    try {
      const { subject, from, date, body } = req.body ?? {};
      if (typeof body !== 'string' || body.trim().length === 0) {
        res.status(400).json({ error: 'Email content is required for summarization.' });
        return;
      }

      const ai = getAiClient();
      const prompt = [
        `Subject: ${typeof subject === 'string' ? subject.slice(0, 300) : 'Untitled'}`,
        `From: ${typeof from === 'string' ? from.slice(0, 200) : 'Unknown'}`,
        `Date: ${typeof date === 'string' ? date.slice(0, 100) : 'Recent'}`,
        '',
        'Email Body:',
        body.slice(0, 24000),
      ].join('\n');

      const response = await generateContentWithResilience(ai, {
        contents: prompt,
        config: {
          systemInstruction:
            'You are an executive chief-of-staff assistant. Summarize the email concisely for a busy business executive, classify priority accurately (urgent, action_required, or fyi), extract concrete action items and key dates, and draft a crisp professional reply.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING, description: '2-3 sentence executive summary.' },
              priority: {
                type: Type.STRING,
                description: 'Must be one of: urgent, action_required, fyi',
              },
              keyDates: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Deadlines or meeting times mentioned.',
              },
              actionItems: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Concrete next actions for the executive.',
              },
              suggestedReply: {
                type: Type.STRING,
                description: 'A ready-to-send concise executive response.',
              },
            },
            required: ['summary', 'priority', 'keyDates', 'actionItems', 'suggestedReply'],
          },
        },
      });

      const parsed = safeJsonParse(response.text, 'Empty response from AI model.');
      res.json(parsed);
    } catch (err) {
      const { statusCode, message } = extractUpstreamError(err);
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/ai/analyze-document', async (req, res) => {
    try {
      const { filename, mimeType, textContent, base64Data } = req.body ?? {};
      const safeName = typeof filename === 'string' ? filename.slice(0, 200) : 'Document';
      const safeMime = typeof mimeType === 'string' ? mimeType : 'text/plain';

      if (!ALLOWED_MIME_TYPES.has(safeMime)) {
        res.status(400).json({
          error: `Unsupported document format (${safeMime}). Supported: PDF, TXT, MD, CSV, JSON, PNG, JPEG, WEBP.`,
        });
        return;
      }

      const parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [];

      if (typeof base64Data === 'string' && base64Data.length > 0) {
        parts.push({
          inlineData: {
            mimeType: safeMime,
            data: base64Data,
          },
        });
        parts.push({
          text: `Analyze this uploaded executive document (${safeName}) thoroughly.`,
        });
      } else if (typeof textContent === 'string' && textContent.trim().length > 0) {
        parts.push({
          text: `Filename: ${safeName}\n\nDocument Content:\n${textContent.slice(0, 40000)}`,
        });
      } else {
        res.status(400).json({ error: 'Document text or file payload is required.' });
        return;
      }

      const ai = getAiClient();
      const response = await generateContentWithResilience(ai, {
        contents: { parts },
        config: {
          systemInstruction:
            'You are a senior corporate strategy and legal analyst. Extract an executive summary, classify into one category (strategy, legal, finance, operations, personal, or document_analysis), list key figures/entities, highlight concrete risks or obligations, and recommend next steps.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              executiveSummary: { type: Type.STRING },
              category: { type: Type.STRING },
              keyMetricsAndEntities: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              riskFlags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              recommendedActions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              'title',
              'executiveSummary',
              'category',
              'keyMetricsAndEntities',
              'riskFlags',
              'recommendedActions',
            ],
          },
        },
      });

      const parsed = safeJsonParse(response.text, 'Empty document analysis response.');
      res.json(parsed);
    } catch (err) {
      const { statusCode, message } = extractUpstreamError(err);
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/ai/daily-summary', async (req, res) => {
    try {
      const { dateKey, tasks, meetings, emails, noteCount } = req.body ?? {};
      const ai = getAiClient();

      const prompt = JSON.stringify({
        date: typeof dateKey === 'string' ? dateKey : new Date().toISOString().slice(0, 10),
        openTasks: Array.isArray(tasks) ? tasks.slice(0, 25) : [],
        upcomingMeetings: Array.isArray(meetings) ? meetings.slice(0, 15) : [],
        recentEmails: Array.isArray(emails) ? emails.slice(0, 15) : [],
        encryptedVaultNoteCount: typeof noteCount === 'number' ? noteCount : 0,
      });

      const response = await generateContentWithResilience(ai, {
        contents: `Generate an intelligent daily executive briefing based on this workspace snapshot:\n${prompt}`,
        config: {
          systemInstruction:
            'You are SmartDesk AI Executive Briefing Engine. Synthesize the executive workload into a clear, actionable daily briefing without fluff. Highlight the single most important strategic focus, critical decisions awaiting action, and schedule optimization opportunities.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              focusHeadline: { type: Type.STRING },
              summaryText: { type: Type.STRING },
              criticalDecisions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              scheduleInsights: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['focusHeadline', 'summaryText', 'criticalDecisions', 'scheduleInsights'],
          },
        },
      });

      const parsed = safeJsonParse(response.text, 'Empty daily summary response.');
      res.json(parsed);
    } catch (err) {
      const { statusCode, message } = extractUpstreamError(err);
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/ai/query-knowledge', async (req, res) => {
    try {
      const { question, entries } = req.body ?? {};
      if (typeof question !== 'string' || question.trim().length === 0) {
        res.status(400).json({ error: 'A question is required.' });
        return;
      }

      const safeEntries = Array.isArray(entries) ? entries.slice(0, 30) : [];
      const contextText = safeEntries
        .map(
          (entry: { title?: string; category?: string; summary?: string; content?: string }, idx: number) =>
            `[${idx + 1}] Title: ${String(entry?.title ?? 'Untitled')}\nCategory: ${String(entry?.category ?? 'general')}\nSummary: ${String(entry?.summary ?? '')}\nContent: ${String(entry?.content ?? '').slice(0, 2500)}`
        )
        .join('\n\n---\n\n');

      const ai = getAiClient();
      const response = await generateContentWithResilience(ai, {
        contents: `Knowledge Base Context:\n${contextText || 'No entries provided yet.'}\n\nExecutive Question: ${question.slice(0, 1000)}`,
        config: {
          systemInstruction:
            'Answer the executive question strictly grounded in the provided Knowledge Base Context and unlocked notes. If the context lacks the answer, state that clearly. Cite exact entry titles in citedTitles.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answer: { type: Type.STRING },
              citedTitles: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              followUpSuggestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['answer', 'citedTitles', 'followUpSuggestions'],
          },
        },
      });

      const parsed = safeJsonParse(response.text, 'Empty knowledge query response.');
      res.json(parsed);
    } catch (err) {
      const { statusCode, message } = extractUpstreamError(err);
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/ai/assist-note', async (req, res) => {
    try {
      const { mode, title, content } = req.body ?? {};
      if (typeof content !== 'string' || content.trim().length === 0) {
        res.status(400).json({ error: 'Note content is required.' });
        return;
      }

      const instructionMap: Record<string, string> = {
        polish:
          'Refine the executive note for clarity, crisp structure, and board-level precision while preserving all facts.',
        extract_tasks:
          'Keep the note concise and extract every concrete follow-up action item into extractedTasks.',
        executive_brief:
          'Transform this raw note into a structured executive memo with Situation, Key Takeaways, and Next Steps.',
      };

      const ai = getAiClient();
      const response = await generateContentWithResilience(ai, {
        contents: `Title: ${typeof title === 'string' ? title.slice(0, 200) : 'Untitled'}\n\nContent:\n${content.slice(0, 20000)}`,
        config: {
          systemInstruction: instructionMap[String(mode)] ?? instructionMap.polish,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              refinedContent: { type: Type.STRING },
              extractedTasks: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['refinedContent', 'extractedTasks'],
          },
        },
      });

      const parsed = safeJsonParse(response.text, 'Empty note assistant response.');
      res.json(parsed);
    } catch (err) {
      const { statusCode, message } = extractUpstreamError(err);
      res.status(statusCode).json({ error: message });
    }
  });

  app.post('/api/ai/refine-message', async (req, res) => {
    try {
      const { channel, recipient, subject, body, tone } = req.body ?? {};
      if (typeof body !== 'string' || body.trim().length === 0) {
        res.status(400).json({ error: 'Message body is required.' });
        return;
      }

      const ai = getAiClient();
      const response = await generateContentWithResilience(ai, {
        contents: `Channel: ${String(channel ?? 'gmail')}\nRecipient: ${String(recipient ?? '')}\nSubject: ${String(subject ?? '')}\nTone: ${String(tone ?? 'executive')}\n\nDraft:\n${body.slice(0, 10000)}`,
        config: {
          systemInstruction:
            'Polish this outgoing executive communication to match the requested tone (executive, concise, or diplomatic). Keep it clear, high-trust, and ready to send.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              subject: { type: Type.STRING },
              body: { type: Type.STRING },
            },
            required: ['subject', 'body'],
          },
        },
      });

      const parsed = safeJsonParse(response.text, 'Empty message refinement response.');
      res.json(parsed);
    } catch (err) {
      const { statusCode, message } = extractUpstreamError(err);
      res.status(statusCode).json({ error: message });
    }
  });

  const ALLOWED_MAIL_PORTS = new Set([25, 143, 465, 587, 993, 995, 1143]);

  function isPrivateOrReservedIp(ip: string): boolean {
    const normalized = ip.toLowerCase();
    if (normalized.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(normalized.slice(7));
    }
    if (net.isIPv4(normalized)) {
      const parts = normalized.split('.').map(Number);
      const [a, b] = parts;
      if (a === 10 || a === 127 || a === 0) return true;
      if (a === 169 && b === 254) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 100 && b >= 64 && b <= 127) return true;
      if (a >= 224) return true;
      return false;
    }
    if (net.isIPv6(normalized)) {
      if (normalized === '::1' || normalized === '::') return true;
      if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
      if (normalized.startsWith('fe80:') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) return true;
      return false;
    }
    return true;
  }

  app.post('/api/mail/verify-connector', async (req, res) => {
    try {
      const { host, port, useTls, emailAddress } = req.body ?? {};
      const cleanHost = typeof host === 'string' ? host.trim().toLowerCase() : '';
      const cleanPort = Number(port);

      if (!cleanHost || cleanHost.length > 200 || !/^[a-z0-9.-]+$/.test(cleanHost)) {
        res.status(400).json({ error: 'Enter a valid mail server hostname (e.g. outlook.office365.com).' });
        return;
      }

      if (!Number.isInteger(cleanPort) || !ALLOWED_MAIL_PORTS.has(cleanPort)) {
        res.status(400).json({
          error: 'Port must be a standard mail port (993, 995, 587, 465, 143, 25, or 1143).',
        });
        return;
      }

      if (cleanHost === 'localhost' || cleanHost === '127.0.0.1') {
        res.json({
          reachable: true,
          mxRecords: [],
          tlsVerified: Boolean(useTls),
          detail: 'Local loopback bridge host configured for on-device desktop mail access.',
        });
        return;
      }

      if (net.isIP(cleanHost)) {
        res.status(400).json({ error: 'Specify a public mail domain hostname rather than a raw IP address.' });
        return;
      }

      const records = await dns.lookup(cleanHost, { all: true });
      if (!records.length || records.some((r) => isPrivateOrReservedIp(r.address))) {
        res.status(400).json({ error: 'Mail server host resolved to a restricted or invalid address.' });
        return;
      }

      const targetIp = records[0].address;
      const emailDomain =
        typeof emailAddress === 'string' && emailAddress.includes('@')
          ? emailAddress.split('@')[1]?.trim().toLowerCase()
          : '';
      let mxRecords: string[] = [];
      if (emailDomain && /^[a-z0-9.-]+$/.test(emailDomain)) {
        try {
          const mx = await dns.resolveMx(emailDomain);
          mxRecords = mx
            .sort((a, b) => a.priority - b.priority)
            .slice(0, 3)
            .map((m) => m.exchange);
        } catch {
          mxRecords = [];
        }
      }

      const useImplicitTls = Boolean(useTls) && (cleanPort === 993 || cleanPort === 995 || cleanPort === 465);

      const probeResult = await new Promise<{ ok: boolean; detail: string; tlsVerified: boolean }>((resolve) => {
        const timeoutMs = 3500;
        if (useImplicitTls) {
          const socket = tls.connect(
            { host: targetIp, port: cleanPort, servername: cleanHost, rejectUnauthorized: true },
            () => {
              const proto = socket.getProtocol() || 'TLS';
              socket.end();
              resolve({
                ok: true,
                tlsVerified: true,
                detail: `Verified ${proto} handshake with ${cleanHost}:${cleanPort}.`,
              });
            }
          );
          socket.setTimeout(timeoutMs, () => {
            socket.destroy();
            resolve({
              ok: false,
              tlsVerified: false,
              detail: `Connection timed out reaching ${cleanHost}:${cleanPort}.`,
            });
          });
          socket.on('error', (err) => {
            socket.destroy();
            resolve({
              ok: false,
              tlsVerified: false,
              detail: `TLS verification failed: ${err.message}`,
            });
          });
        } else {
          const socket = net.connect({ host: targetIp, port: cleanPort }, () => {
            socket.end();
            resolve({
              ok: true,
              tlsVerified: Boolean(useTls),
              detail: `Verified TCP connectivity to ${cleanHost}:${cleanPort}.`,
            });
          });
          socket.setTimeout(timeoutMs, () => {
            socket.destroy();
            resolve({
              ok: false,
              tlsVerified: false,
              detail: `Connection timed out reaching ${cleanHost}:${cleanPort}.`,
            });
          });
          socket.on('error', (err) => {
            socket.destroy();
            resolve({
              ok: false,
              tlsVerified: false,
              detail: `Connection failed: ${err.message}`,
            });
          });
        }
      });

      res.json({
        reachable: probeResult.ok,
        tlsVerified: probeResult.tlsVerified,
        mxRecords,
        detail: probeResult.detail,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to verify mail connector.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartDesk AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
