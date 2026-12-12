import { useState } from 'react';
import {
  FileText,
  Upload,
  Sparkles,
  BookOpen,
  Lock,
  CheckSquare,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { DocumentAnalysisResult, UserProfile } from '../types/smartdesk';
import { AiEngineConfig, analyzeDocumentWithAI } from '../lib/aiClient';
import {
  createEncryptedNote,
  createKnowledgeEntry,
  createTask,
} from '../lib/firestoreStore';
import { encryptNoteContent } from '../lib/cryptoVault';

interface DocumentAnalysisViewProps {
  uid: string;
  profile: UserProfile;
  vaultKey: CryptoKey | null;
  aiEngine: AiEngineConfig;
  onKnowledgeChanged: () => Promise<void>;
  onNotesChanged: () => Promise<void>;
  onTasksChanged: () => Promise<void>;
}

export function DocumentAnalysisView({
  uid,
  profile,
  vaultKey,
  aiEngine,
  onKnowledgeChanged,
  onNotesChanged,
  onTasksChanged,
}: DocumentAnalysisViewProps) {
  const [filename, setFilename] = useState('');
  const [mimeType, setMimeType] = useState('text/plain');
  const [textContent, setTextContent] = useState('');
  const [base64Data, setBase64Data] = useState<string | undefined>(undefined);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<DocumentAnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setToast(null);
    if (file.size > 10 * 1024 * 1024) {
      setError('File exceeds the 10 MB upload limit. Please select a smaller document.');
      return;
    }
    setFilename(file.name);
    const detectedType = file.type || 'text/plain';
    setMimeType(detectedType);

    if (
      detectedType === 'application/pdf' ||
      detectedType.startsWith('image/')
    ) {
      const buffer = await file.arrayBuffer();
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      setBase64Data(btoa(binary));
      setTextContent('');
    } else {
      const text = await file.text();
      setTextContent(text);
      setBase64Data(undefined);
    }
  };

  const runAnalysis = async () => {
    if (!textContent.trim() && !base64Data) {
      setError('Upload a document or paste text to analyze.');
      return;
    }
    setAnalyzing(true);
    setError(null);
    setToast(null);
    try {
      const res = await analyzeDocumentWithAI(aiEngine, {
        filename: filename || 'Executive_Memo.txt',
        mimeType: base64Data ? mimeType : 'text/plain',
        textContent: base64Data ? undefined : textContent,
        base64Data,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    await runAnalysis();
  };

  const handleSaveToKnowledge = async () => {
    if (!result) return;
    const fullBody = [
      result.executiveSummary,
      '',
      'Key Metrics & Entities:',
      ...result.keyMetricsAndEntities.map((m) => `- ${m}`),
      '',
      'Risk Flags:',
      ...result.riskFlags.map((r) => `- ${r}`),
      '',
      'Recommended Actions:',
      ...result.recommendedActions.map((a) => `- ${a}`),
    ].join('\n');

    await createKnowledgeEntry(uid, {
      title: result.title || filename || 'Analyzed Document',
      category: result.category || 'document_analysis',
      summary: result.executiveSummary.slice(0, 1400),
      content: fullBody.slice(0, 28000),
      sourceFilename: filename || undefined,
    });
    await onKnowledgeChanged();
    setToast('Saved structured analysis to your Personal Knowledge Base.');
  };

  const handleSaveAsEncryptedNote = async () => {
    if (!result || !vaultKey || !profile.vaultSalt) return;
    const body = [
      result.executiveSummary,
      '',
      'Risks:',
      ...result.riskFlags.map((r) => `- ${r}`),
      '',
      'Next Steps:',
      ...result.recommendedActions.map((a) => `- ${a}`),
    ].join('\n');

    const { ciphertext, iv } = await encryptNoteContent(vaultKey, {
      title: result.title || filename || 'Document Analysis',
      body,
      tags: ['document-analysis'],
    });
    await createEncryptedNote(uid, {
      category: 'business',
      sensitivity: 'confidential',
      titlePreview: (result.title || 'Document Analysis').slice(0, 140),
      ciphertext,
      iv,
      salt: profile.vaultSalt,
      pinned: false,
    });
    await onNotesChanged();
    setToast('Analysis encrypted with AES-256-GCM and stored in your Notes Vault.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          AI Document Analysis
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Extract financial figures, contractual obligations, and risk flags from PDFs, scans, and memos
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <span>{error}</span>
          {(textContent.trim() || base64Data) && (
            <button
              type="button"
              onClick={runAnalysis}
              disabled={analyzing}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-700 hover:bg-red-800 text-white whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {analyzing ? 'Retrying...' : 'Retry Analysis'}
            </button>
          )}
        </div>
      )}
      {toast && (
        <div className="p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleAnalyze}
          className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold">Document Input</h2>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
              <Upload className="w-3.5 h-3.5" />
              <span>Upload File</span>
              <input
                type="file"
                accept=".pdf,.txt,.md,.csv,.json,.png,.jpg,.jpeg,.webp"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
          </div>

          <input
            type="text"
            value={filename}
            onChange={(e) => setFilename(e.target.value)}
            placeholder="Document title or filename (e.g. Series_B_Term_Sheet.pdf)"
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />

          {base64Data ? (
            <div className="p-4 rounded-lg border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/30 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-blue-800 dark:text-blue-300">
                <FileText className="w-4 h-4" />
                <span className="truncate">{filename}</span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Binary document loaded ({mimeType}). Ready for multimodal AI inspection.
              </p>
              <button
                type="button"
                onClick={() => {
                  setBase64Data(undefined);
                  setFilename('');
                }}
                className="text-[11px] text-red-600 hover:underline"
              >
                Clear uploaded file
              </button>
            </div>
          ) : (
            <textarea
              rows={12}
              value={textContent}
              onChange={(e) => setTextContent(e.target.value)}
              placeholder="Paste contract clauses, board deck notes, financial summaries, or upload a PDF/image..."
              className="w-full px-3 py-2.5 text-xs leading-relaxed rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          )}

          <button
            type="submit"
            disabled={analyzing}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{analyzing ? 'Analyzing Document...' : 'Run AI Document Analysis'}</span>
          </button>
        </form>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 md:p-6 space-y-5">
          {!result ? (
            <div className="py-16 text-center space-y-2">
              <FileText className="w-7 h-7 mx-auto text-slate-400" />
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                Ready for Executive Review
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Upload a PDF, image scan, CSV, or memo to generate a structured risk, metric, and action breakdown.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                    Category: {result.category.replace('_', ' ')}
                  </p>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                    {result.title}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSaveToKnowledge}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>Save to Knowledge Base</span>
                  </button>
                  {vaultKey && (
                    <button
                      type="button"
                      onClick={handleSaveAsEncryptedNote}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Save Encrypted Note</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Executive Summary
                </h3>
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  {result.executiveSummary}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Key Metrics & Entities
                  </h3>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                    {result.keyMetricsAndEntities.map((item, idx) => (
                      <li key={idx} className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-red-600 dark:text-red-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Risk & Compliance Flags</span>
                  </h3>
                  <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
                    {result.riskFlags.map((item, idx) => (
                      <li key={idx} className="p-2 rounded-lg bg-red-50/50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/60">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="space-y-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Recommended Actions
                </h3>
                <div className="space-y-1.5">
                  {result.recommendedActions.map((act, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                    >
                      <span>{act}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await createTask(uid, {
                            title: act,
                            notes: `From document: ${result.title}`,
                            category: 'business',
                            priority: 'high',
                            status: 'todo',
                            dueDate: '',
                            source: 'document',
                          });
                          await onTasksChanged();
                          setToast(`Task created: ${act.slice(0, 40)}`);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        <CheckSquare className="w-3 h-3" />
                        <span>Add Task</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
