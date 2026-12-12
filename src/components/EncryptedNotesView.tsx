import { useState, useMemo } from 'react';
import {
  Lock,
  Unlock,
  Plus,
  Search,
  Pin,
  Trash2,
  Sparkles,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
import { DecryptedNote, EncryptedNoteRecord, UserProfile } from '../types/smartdesk';
import {
  createVaultVerifier,
  decryptNoteContent,
  encryptNoteContent,
  unlockVaultWithPassphrase,
} from '../lib/cryptoVault';
import {
  createEncryptedNote,
  createTask,
  deleteEncryptedNote,
  saveVaultSetup,
  toggleNotePin,
  updateEncryptedNote,
} from '../lib/firestoreStore';
import { AiEngineConfig, assistNoteWithAI } from '../lib/aiClient';
import { ConfirmDialog } from './ConfirmDialog';

interface EncryptedNotesViewProps {
  uid: string;
  profile: UserProfile;
  encryptedNotes: EncryptedNoteRecord[];
  vaultKey: CryptoKey | null;
  decryptedNotes: Record<string, DecryptedNote>;
  aiEngine: AiEngineConfig;
  onVaultUnlocked: (key: CryptoKey, decryptedMap: Record<string, DecryptedNote>, updatedSalt?: string, updatedVerifier?: string) => void;
  onVaultLocked: () => void;
  onNotesChanged: () => Promise<void>;
  onTasksChanged: () => Promise<void>;
}

export function EncryptedNotesView({
  uid,
  profile,
  encryptedNotes,
  vaultKey,
  decryptedNotes,
  aiEngine,
  onVaultUnlocked,
  onVaultLocked,
  onNotesChanged,
  onTasksChanged,
}: EncryptedNotesViewProps) {
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const [categoryFilter, setCategoryFilter] = useState<'all' | 'business' | 'personal' | 'pinned'>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState<'business' | 'personal'>('business');
  const [sensitivity, setSensitivity] = useState<'standard' | 'confidential' | 'restricted'>('confidential');
  const [tagsText, setTagsText] = useState('');
  const [pinned, setPinned] = useState(false);
  const [obfuscateTitle, setObfuscateTitle] = useState(false);

  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [extractedTasks, setExtractedTasks] = useState<string[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EncryptedNoteRecord | null>(null);

  const hasExistingVault = Boolean(profile.vaultSalt && profile.vaultVerifier);

  const handleInitializeVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultError(null);
    if (passphrase.length < 8) {
      setVaultError('Use at least 8 characters for your Master Vault Passphrase.');
      return;
    }
    if (passphrase !== confirmPassphrase) {
      setVaultError('Passphrases do not match.');
      return;
    }
    setUnlocking(true);
    try {
      const { salt, verifier } = await createVaultVerifier(passphrase);
      await saveVaultSetup(uid, salt, verifier);
      const key = await unlockVaultWithPassphrase(passphrase, salt, verifier);
      setPassphrase('');
      setConfirmPassphrase('');
      onVaultUnlocked(key, {}, salt, verifier);
    } catch (err) {
      setVaultError(err instanceof Error ? err.message : 'Failed to initialize vault.');
    } finally {
      setUnlocking(false);
    }
  };

  const handleUnlockVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setVaultError(null);
    if (!profile.vaultSalt || !profile.vaultVerifier) return;
    setUnlocking(true);
    try {
      const key = await unlockVaultWithPassphrase(
        passphrase,
        profile.vaultSalt,
        profile.vaultVerifier
      );
      const map: Record<string, DecryptedNote> = {};
      for (const rec of encryptedNotes) {
        try {
          const dec = await decryptNoteContent(key, rec.ciphertext, rec.iv);
          map[rec.id] = {
            id: rec.id,
            category: rec.category,
            sensitivity: rec.sensitivity,
            title: dec.title,
            body: dec.body,
            tags: dec.tags,
            pinned: rec.pinned,
            updatedAtMs: rec.updatedAtMs,
          };
        } catch {
          // Skip notes encrypted under a rotated key if any
        }
      }
      setPassphrase('');
      onVaultUnlocked(key, map);
    } catch {
      setVaultError('Incorrect Master Vault Passphrase. Zero-knowledge key verification failed.');
    } finally {
      setUnlocking(false);
    }
  };

  const selectNoteForEditing = (rec: EncryptedNoteRecord) => {
    setSelectedNoteId(rec.id);
    const dec = decryptedNotes[rec.id];
    if (dec) {
      setTitle(dec.title);
      setBody(dec.body);
      setCategory(dec.category);
      setSensitivity(dec.sensitivity);
      setTagsText(dec.tags.join(', '));
      setPinned(dec.pinned);
      setObfuscateTitle(rec.titlePreview === 'Encrypted Note');
    }
    setExtractedTasks([]);
    setStatusMessage(null);
  };

  const startNewNote = () => {
    setSelectedNoteId(null);
    setTitle('');
    setBody('');
    setCategory('business');
    setSensitivity('confidential');
    setTagsText('');
    setPinned(false);
    setObfuscateTitle(false);
    setExtractedTasks([]);
    setStatusMessage(null);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vaultKey || !profile.vaultSalt) return;
    if (!title.trim() || !body.trim()) {
      setStatusMessage('Please enter both a note title and body.');
      return;
    }
    setSaving(true);
    setStatusMessage(null);
    try {
      const tags = tagsText
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 8);
      const { ciphertext, iv } = await encryptNoteContent(vaultKey, {
        title: title.trim(),
        body: body.trim(),
        tags,
      });

      const payload = {
        category,
        sensitivity,
        titlePreview: obfuscateTitle ? 'Encrypted Note' : title.trim().slice(0, 140),
        ciphertext,
        iv,
        salt: profile.vaultSalt,
        pinned,
      };

      if (selectedNoteId) {
        await updateEncryptedNote(uid, selectedNoteId, payload);
        setStatusMessage('Note re-encrypted and saved.');
      } else {
        const newId = await createEncryptedNote(uid, payload);
        setSelectedNoteId(newId);
        setStatusMessage('Note encrypted with AES-256-GCM and stored.');
      }
      await onNotesChanged();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to save encrypted note.');
    } finally {
      setSaving(false);
    }
  };

  const handleAssistNote = async (mode: 'polish' | 'extract_tasks' | 'executive_brief') => {
    if (!body.trim()) return;
    setAiBusy(true);
    setStatusMessage(null);
    try {
      const res = await assistNoteWithAI(aiEngine, {
        mode,
        title: title || 'Untitled Note',
        content: body,
      });
      if (mode !== 'extract_tasks' && res.refinedContent) {
        setBody(res.refinedContent);
      }
      if (Array.isArray(res.extractedTasks) && res.extractedTasks.length > 0) {
        setExtractedTasks(res.extractedTasks);
      } else {
        setExtractedTasks([]);
      }
      setStatusMessage(
        mode === 'extract_tasks'
          ? `Extracted ${res.extractedTasks.length} action item(s).`
          : 'Note refined by AI. Remember to save to re-encrypt.'
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'AI note assistant failed.');
    } finally {
      setAiBusy(false);
    }
  };

  const handlePromoteTask = async (taskTitle: string) => {
    await createTask(uid, {
      title: taskTitle,
      notes: `Extracted from encrypted note: ${title || 'Confidential Note'}`,
      category,
      priority: sensitivity === 'restricted' ? 'high' : 'medium',
      status: 'todo',
      dueDate: '',
      source: 'manual',
    });
    await onTasksChanged();
    setExtractedTasks((prev) => prev.filter((t) => t !== taskTitle));
    setStatusMessage(`Added "${taskTitle.slice(0, 40)}" to your Action Tasks.`);
  };

  const filteredNotes = useMemo(() => {
    return encryptedNotes.filter((rec) => {
      if (categoryFilter === 'business' && rec.category !== 'business') return false;
      if (categoryFilter === 'personal' && rec.category !== 'personal') return false;
      if (categoryFilter === 'pinned' && !rec.pinned) return false;
      if (!searchTerm.trim()) return true;
      const dec = decryptedNotes[rec.id];
      const hay = dec
        ? `${dec.title} ${dec.body} ${dec.tags.join(' ')}`.toLowerCase()
        : rec.titlePreview.toLowerCase();
      return hay.includes(searchTerm.toLowerCase());
    });
  }, [encryptedNotes, categoryFilter, searchTerm, decryptedNotes]);

  if (!vaultKey) {
    return (
      <div className="max-w-xl mx-auto py-8">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 md:p-8 space-y-6">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-blue-700 dark:text-blue-400">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                {hasExistingVault ? 'Unlock Encrypted Notes Vault' : 'Create Master Vault Passphrase'}
              </h1>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {hasExistingVault
                  ? `Your ${encryptedNotes.length} note(s) are encrypted client-side with AES-256-GCM. Your passphrase never leaves your browser memory.`
                  : 'Set a Master Vault Passphrase to derive a 256-bit AES-GCM encryption key via PBKDF2-SHA256 (210,000 iterations). Store this passphrase securely—it cannot be recovered if lost.'}
              </p>
            </div>
          </div>

          <form
            onSubmit={hasExistingVault ? handleUnlockVault : handleInitializeVault}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Master Vault Passphrase
              </label>
              <input
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="Enter vault passphrase"
                required
                className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {!hasExistingVault && (
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Confirm Passphrase
                </label>
                <input
                  type="password"
                  value={confirmPassphrase}
                  onChange={(e) => setConfirmPassphrase(e.target.value)}
                  placeholder="Re-enter vault passphrase"
                  required
                  className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}

            {vaultError && (
              <div className="p-3 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{vaultError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={unlocking}
              className="w-full py-2.5 px-4 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white transition-colors disabled:opacity-50"
            >
              {unlocking
                ? 'Deriving AES-256 Key...'
                : hasExistingVault
                  ? 'Unlock Vault'
                  : 'Initialize Encrypted Vault'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Encrypted Notes Vault
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Zero-knowledge AES-256-GCM encryption · Personal & Business compartments
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onVaultLocked}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Lock Vault</span>
          </button>
          <button
            type="button"
            onClick={startNewNote}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Encrypted Note</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Note Index */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 space-y-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search decrypted notes..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
              {(['all', 'business', 'personal', 'pinned'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setCategoryFilter(tab)}
                  className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                    categoryFilter === tab
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
            {filteredNotes.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No encrypted notes match your filter.
              </div>
            ) : (
              filteredNotes.map((rec) => {
                const dec = decryptedNotes[rec.id];
                const isSelected = selectedNoteId === rec.id;
                return (
                  <div
                    key={rec.id}
                    onClick={() => selectNoteForEditing(rec)}
                    className={`p-4 cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {dec ? dec.title : rec.titlePreview}
                      </h3>
                      {rec.pinned && <Pin className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">
                      {dec ? dec.body : 'Ciphertext locked under different key'}
                    </p>
                    <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="capitalize">{rec.category}</span>
                      <span>·</span>
                      <span className="capitalize">{rec.sensitivity}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(rec.updatedAtMs).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Encrypted Note Editor */}
        <form
          onSubmit={handleSaveNote}
          className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 md:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
              <Unlock className="w-3.5 h-3.5" />
              <span>Decrypted in session memory</span>
            </div>
            <div className="flex items-center gap-2">
              {selectedNoteId && (
                <>
                  <button
                    type="button"
                    onClick={async () => {
                      await toggleNotePin(uid, selectedNoteId, !pinned);
                      setPinned(!pinned);
                      await onNotesChanged();
                    }}
                    className={`p-2 rounded-lg border text-xs transition-colors ${
                      pinned
                        ? 'border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                    }`}
                    aria-label="Pin note"
                  >
                    <Pin className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const rec = encryptedNotes.find((n) => n.id === selectedNoteId);
                      if (rec) setDeleteTarget(rec);
                    }}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                    aria-label="Delete note"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Compartment
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as 'business' | 'personal')}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value="business">Business</option>
                <option value="personal">Personal</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Classification
              </label>
              <select
                value={sensitivity}
                onChange={(e) =>
                  setSensitivity(e.target.value as 'standard' | 'confidential' | 'restricted')
                }
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value="standard">Standard</option>
                <option value="confidential">Confidential</option>
                <option value="restricted">Restricted / Board-Only</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Tags (comma separated)
              </label>
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="board, q4, m&a"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Note title..."
              className="w-full px-3.5 py-2.5 text-base font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <textarea
              rows={11}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write sensitive executive memos, board notes, or private strategy here..."
              className="w-full px-3.5 py-3 text-sm leading-relaxed rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={obfuscateTitle}
                onChange={(e) => setObfuscateTitle(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700 text-blue-700"
              />
              <span>Mask title preview in database when locked</span>
            </label>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={aiBusy || !body.trim()}
                onClick={() => handleAssistNote('polish')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                <span>Polish Prose</span>
              </button>
              <button
                type="button"
                disabled={aiBusy || !body.trim()}
                onClick={() => handleAssistNote('executive_brief')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <span>Format Brief</span>
              </button>
              <button
                type="button"
                disabled={aiBusy || !body.trim()}
                onClick={() => handleAssistNote('extract_tasks')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                <span>Extract Tasks</span>
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white transition-colors disabled:opacity-50"
              >
                {saving ? 'Encrypting...' : selectedNoteId ? 'Save & Re-Encrypt' : 'Encrypt & Save'}
              </button>
            </div>
          </div>

          {statusMessage && (
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{statusMessage}</span>
            </div>
          )}

          {extractedTasks.length > 0 && (
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Extracted Action Items
              </p>
              <div className="space-y-1.5">
                {extractedTasks.map((taskStr, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                  >
                    <span className="text-slate-800 dark:text-slate-200">{taskStr}</span>
                    <button
                      type="button"
                      onClick={() => handlePromoteTask(taskStr)}
                      className="px-2.5 py-1 text-[11px] font-semibold rounded bg-blue-700 text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
                    >
                      Add Task
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Encrypted Note"
        description="This permanently removes the encrypted note ciphertext from your Firestore vault. This action cannot be undone."
        details={
          deleteTarget
            ? [
                `Title: ${decryptedNotes[deleteTarget.id]?.title || deleteTarget.titlePreview}`,
                `Compartment: ${deleteTarget.category}`,
              ]
            : undefined
        }
        confirmLabel="Delete Note"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteEncryptedNote(uid, deleteTarget.id);
          setDeleteTarget(null);
          startNewNote();
          await onNotesChanged();
        }}
      />
    </div>
  );
}
