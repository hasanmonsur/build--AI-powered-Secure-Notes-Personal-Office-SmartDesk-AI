import { useState, useMemo } from 'react';
import { BookOpen, Search, Plus, Trash2, Sparkles } from 'lucide-react';
import { DecryptedNote, KnowledgeEntry, KnowledgeQueryResult } from '../types/smartdesk';
import { createKnowledgeEntry, deleteKnowledgeEntry } from '../lib/firestoreStore';
import { AiEngineConfig, queryKnowledgeBaseWithAI } from '../lib/aiClient';
import { ConfirmDialog } from './ConfirmDialog';

interface KnowledgeBaseViewProps {
  uid: string;
  entries: KnowledgeEntry[];
  decryptedNotes: Record<string, DecryptedNote>;
  aiEngine: AiEngineConfig;
  onKnowledgeChanged: () => Promise<void>;
}

export function KnowledgeBaseView({
  uid,
  entries,
  decryptedNotes,
  aiEngine,
  onKnowledgeChanged,
}: KnowledgeBaseViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | KnowledgeEntry['category']>('all');
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaResult, setQaResult] = useState<KnowledgeQueryResult | null>(null);
  const [qaError, setQaError] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<KnowledgeEntry['category']>('strategy');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);

  const [selectedEntry, setSelectedEntry] = useState<KnowledgeEntry | null>(entries[0] ?? null);
  const [deleteTarget, setDeleteTarget] = useState<KnowledgeEntry | null>(null);

  const filteredEntries = useMemo(() => {
    return entries.filter((e) => (categoryFilter === 'all' ? true : e.category === categoryFilter));
  }, [entries, categoryFilter]);

  const handleAskKnowledge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim()) return;
    setAsking(true);
    setQaError(null);
    try {
      const unlockedNoteEntries = Object.values(decryptedNotes).map((n) => ({
        id: `note-${n.id}`,
        title: `[Encrypted Note] ${n.title}`,
        category: n.category,
        summary: n.body.slice(0, 200),
        content: n.body,
      }));
      const combined = [
        ...entries.map((item) => ({
          id: item.id,
          title: item.title,
          category: item.category,
          summary: item.summary,
          content: item.content,
        })),
        ...unlockedNoteEntries,
      ];
      const res = await queryKnowledgeBaseWithAI(aiEngine, {
        question: question.trim(),
        entries: combined,
      });
      setQaResult(res);
    } catch (err) {
      setQaError(err instanceof Error ? err.message : 'Knowledge query failed.');
    } finally {
      setAsking(false);
    }
  };

  const handleCreateEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    setSaving(true);
    try {
      await createKnowledgeEntry(uid, {
        title: title.trim(),
        category,
        summary: (summary.trim() || content.trim().slice(0, 240)).slice(0, 1500),
        content: content.trim(),
      });
      setTitle('');
      setSummary('');
      setContent('');
      setShowAddForm(false);
      await onKnowledgeChanged();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Personal Knowledge Base
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Curated executive playbooks, SOPs, saved document analyses, and AI-cited Q&A
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm(!showAddForm)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showAddForm ? 'Close Editor' : 'Add Knowledge Entry'}</span>
        </button>
      </div>

      {/* AI Knowledge Q&A Bar */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <form onSubmit={handleAskKnowledge} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask across your Knowledge Base & unlocked encrypted notes..."
              className="w-full pl-10 pr-4 py-2.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <button
            type="submit"
            disabled={asking}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{asking ? 'Searching...' : 'Query Knowledge'}</span>
          </button>
        </form>

        {qaError && (
          <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
            {qaError}
          </div>
        )}

        {qaResult && (
          <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-line">
              {qaResult.answer}
            </p>
            {qaResult.citedTitles.length > 0 && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sources: {qaResult.citedTitles.join(' · ')}
              </p>
            )}
          </div>
        )}
      </section>

      {showAddForm && (
        <form
          onSubmit={handleCreateEntry}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5"
        >
          <h2 className="text-sm font-semibold">New Knowledge Entry</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Title (e.g. Board Governance Checklist)"
              className="sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as KnowledgeEntry['category'])}
              className="px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            >
              <option value="strategy">Strategy</option>
              <option value="legal">Legal</option>
              <option value="finance">Finance</option>
              <option value="operations">Operations</option>
              <option value="personal">Personal</option>
              <option value="document_analysis">Document Analysis</option>
            </select>
          </div>
          <input
            type="text"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="One-line executive summary (optional)"
            className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
          />
          <textarea
            rows={6}
            required
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Full reference content, frameworks, or operational playbook..."
            className="w-full px-3 py-2.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save to Knowledge Base'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1 overflow-x-auto">
            {(['all', 'strategy', 'legal', 'finance', 'operations', 'document_analysis'] as const).map(
              (cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md capitalize whitespace-nowrap transition-colors ${
                    categoryFilter === cat
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {cat.replace('_', ' ')}
                </button>
              )
            )}
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[480px] overflow-y-auto">
            {filteredEntries.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No entries in this category yet.
              </div>
            ) : (
              filteredEntries.map((entry) => (
                <div
                  key={entry.id}
                  onClick={() => setSelectedEntry(entry)}
                  className={`p-4 cursor-pointer transition-colors ${
                    selectedEntry?.id === entry.id
                      ? 'bg-blue-50/70 dark:bg-blue-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                    {entry.category.replace('_', ' ')}
                    {entry.sourceFilename ? ` · ${entry.sourceFilename}` : ''}
                  </p>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
                    {entry.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 mt-1">
                    {entry.summary}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 md:p-6">
          {!selectedEntry ? (
            <div className="py-12 text-center space-y-2">
              <BookOpen className="w-6 h-6 mx-auto text-slate-400" />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Select an entry to read or query your Personal Knowledge Base above.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                    {selectedEntry.category.replace('_', ' ')} · Updated{' '}
                    {new Date(selectedEntry.updatedAtMs).toLocaleDateString()}
                  </p>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                    {selectedEntry.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(selectedEntry)}
                  className="p-2 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                  aria-label="Delete knowledge entry"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 p-3 rounded-lg border border-slate-200 dark:border-slate-800">
                {selectedEntry.summary}
              </p>
              <div className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                {selectedEntry.content}
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Knowledge Entry"
        description="Permanently delete this entry from your Personal Knowledge Base?"
        details={deleteTarget ? [deleteTarget.title] : undefined}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteKnowledgeEntry(uid, deleteTarget.id);
          setDeleteTarget(null);
          setSelectedEntry(null);
          await onKnowledgeChanged();
        }}
      />
    </div>
  );
}
