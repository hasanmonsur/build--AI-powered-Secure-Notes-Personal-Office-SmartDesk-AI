import { useState, useEffect } from 'react';
import { Send, Clock, Sparkles, Trash2, CheckCircle2 } from 'lucide-react';
import { ScheduledMessage } from '../types/smartdesk';
import {
  createScheduledMessage,
  deleteScheduledMessage,
  updateScheduledMessageStatus,
} from '../lib/firestoreStore';
import { AiEngineConfig, refineMessageWithAI } from '../lib/aiClient';
import {
  GMAIL_SEND_SCOPE,
  hasWorkspaceScope,
  isInsufficientScopeError,
  sendGmailMessage,
} from '../lib/workspaceApi';
import { ConfirmDialog } from './ConfirmDialog';

interface ScheduledMessagesViewProps {
  uid: string;
  accessToken: string | null;
  grantedScopes: string[];
  messages: ScheduledMessage[];
  aiEngine: AiEngineConfig;
  prefillDraft?: { recipient: string; subject: string; body: string } | null;
  onClearPrefill: () => void;
  onMessagesChanged: () => Promise<void>;
  onReconnectGoogle: () => Promise<{
    accessToken: string | null;
    grantedScopes: string[];
  }>;
}

export function ScheduledMessagesView({
  uid,
  accessToken,
  grantedScopes,
  messages,
  aiEngine,
  prefillDraft,
  onClearPrefill,
  onMessagesChanged,
  onReconnectGoogle,
}: ScheduledMessagesViewProps) {
  const [channel, setChannel] = useState<ScheduledMessage['channel']>('gmail');
  const [recipient, setRecipient] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [scheduledFor, setScheduledFor] = useState('');
  const [filter, setFilter] = useState<'all' | 'scheduled' | 'sent' | 'cancelled'>('all');

  const [refining, setRefining] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [sendTarget, setSendTarget] = useState<ScheduledMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ScheduledMessage | null>(null);

  useEffect(() => {
    if (prefillDraft) {
      setChannel('gmail');
      setRecipient(prefillDraft.recipient);
      setSubject(prefillDraft.subject);
      setBody(prefillDraft.body);
      onClearPrefill();
    }
  }, [prefillDraft, onClearPrefill]);

  const handleRefine = async (tone: 'executive' | 'concise' | 'diplomatic') => {
    if (!body.trim()) return;
    setRefining(true);
    setError(null);
    try {
      const res = await refineMessageWithAI(aiEngine, {
        channel,
        recipient,
        subject,
        body,
        tone,
      });
      if (res.subject) setSubject(res.subject);
      if (res.body) setBody(res.body);
      setToast(`Draft refined in ${tone} tone.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to refine message.');
    } finally {
      setRefining(false);
    }
  };

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recipient.trim() || !subject.trim() || !body.trim() || !scheduledFor) return;
    setSaving(true);
    setError(null);
    try {
      await createScheduledMessage(uid, {
        channel,
        recipient: recipient.trim(),
        subject: subject.trim(),
        body: body.trim(),
        scheduledFor,
        status: 'scheduled',
      });
      setRecipient('');
      setSubject('');
      setBody('');
      setScheduledFor('');
      await onMessagesChanged();
      setToast('Message scheduled in your dispatch queue.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule message.');
    } finally {
      setSaving(false);
    }
  };

  const visibleMessages = messages.filter((m) => (filter === 'all' ? true : m.status === filter));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Scheduled Email & Messages
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Draft, AI-polish, schedule, and dispatch Gmail or corporate executive communications
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="font-medium">{error}</p>
            {(isInsufficientScopeError(error) || /permission/i.test(error)) && (
              <p className="text-[11px] opacity-90">
                Please grant Gmail Send permission by selecting all permission checkboxes in the Google consent screen.
              </p>
            )}
          </div>
          {(isInsufficientScopeError(error) || /permission/i.test(error)) && (
            <button
              type="button"
              onClick={async () => {
                setError(null);
                try {
                  const res = await onReconnectGoogle();
                  if (
                    res.grantedScopes.length > 0 &&
                    !hasWorkspaceScope(res.grantedScopes, GMAIL_SEND_SCOPE)
                  ) {
                    setError(
                      'Gmail send permission was not granted. Please check all permission boxes in the Google popup.'
                    );
                    return;
                  }
                  setToast('Gmail Send permission granted. Click Send Now to dispatch.');
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : 'Google Workspace authorization failed.'
                  );
                }
              }}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-700 hover:bg-red-800 text-white whitespace-nowrap shrink-0"
            >
              Grant Gmail Send Permission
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
          onSubmit={handleSchedule}
          className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3.5"
        >
          <h2 className="text-sm font-semibold pb-3 border-b border-slate-200 dark:border-slate-800">
            Compose Scheduled Dispatch
          </h2>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Channel</label>
              <select
                value={channel}
                onChange={(e) => setChannel(e.target.value as ScheduledMessage['channel'])}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value="gmail">Gmail</option>
                <option value="corporate_mail">Corporate Mail</option>
                <option value="executive_memo">Executive Memo</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Scheduled Date & Time</label>
              <input
                type="datetime-local"
                required
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Recipient</label>
            <input
              type="text"
              required
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              placeholder="board@company.com or stakeholder name"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Subject</label>
            <input
              type="text"
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Q1 Capital Allocation Follow-Up"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Message Body</label>
            <textarea
              rows={7}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Draft your email or executive message..."
              className="w-full px-3 py-2.5 text-xs leading-relaxed rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5">
              {(['executive', 'concise', 'diplomatic'] as const).map((tone) => (
                <button
                  key={tone}
                  type="button"
                  disabled={refining || !body.trim()}
                  onClick={() => handleRefine(tone)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 capitalize disabled:opacity-50"
                >
                  <Sparkles className="w-3 h-3 text-blue-600" />
                  <span>{tone}</span>
                </button>
              ))}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
            >
              {saving ? 'Scheduling...' : 'Queue Message'}
            </button>
          </div>
        </form>

        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <h2 className="text-sm font-semibold">Dispatch Queue</h2>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-950 rounded-lg">
              {(['all', 'scheduled', 'sent', 'cancelled'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setFilter(st)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md capitalize transition-colors ${
                    filter === st
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {visibleMessages.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
              No messages in this queue filter.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {visibleMessages.map((msg) => (
                <div key={msg.id} className="py-4 space-y-2">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {msg.subject}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        To: {msg.recipient} · {msg.channel.replace('_', ' ')} ·{' '}
                        <span
                          className={
                            msg.status === 'sent'
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : msg.status === 'cancelled'
                                ? 'text-slate-400'
                                : 'text-amber-600 dark:text-amber-400 font-medium'
                          }
                        >
                          {msg.status}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {msg.status === 'scheduled' && msg.channel === 'gmail' && (
                        <button
                          type="button"
                          onClick={async () => {
                            setError(null);
                            const hasSend = hasWorkspaceScope(grantedScopes, GMAIL_SEND_SCOPE);
                            if (!accessToken || (grantedScopes.length > 0 && !hasSend)) {
                              try {
                                const res = await onReconnectGoogle();
                                if (
                                  !res.accessToken ||
                                  (res.grantedScopes.length > 0 &&
                                    !hasWorkspaceScope(res.grantedScopes, GMAIL_SEND_SCOPE))
                                ) {
                                  setError(
                                    'Gmail send permission was not granted. Please check all permission boxes in the Google popup.'
                                  );
                                  return;
                                }
                              } catch (err) {
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Google authorization failed.'
                                );
                                return;
                              }
                            }
                            setSendTarget(msg);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
                        >
                          <Send className="w-3 h-3" />
                          <span>Send Now</span>
                        </button>
                      )}
                      {msg.status === 'scheduled' && (
                        <button
                          type="button"
                          onClick={async () => {
                            await updateScheduledMessageStatus(uid, msg.id, 'cancelled');
                            await onMessagesChanged();
                          }}
                          className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          Cancel
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(msg)}
                        className="p-1.5 rounded text-slate-400 hover:text-red-600"
                        aria-label={`Delete message ${msg.subject}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                    {msg.body}
                  </p>
                  <p className="text-[11px] font-mono tabular-nums text-slate-400 flex items-center gap-1.5">
                    <Clock className="w-3 h-3" />
                    <span>Scheduled for {msg.scheduledFor}</span>
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(sendTarget)}
        title="Confirm Sending Scheduled Email"
        description="Send this scheduled message immediately from your connected Gmail account?"
        details={
          sendTarget
            ? [
                `To: ${sendTarget.recipient}`,
                `Subject: ${sendTarget.subject}`,
                `Body: ${sendTarget.body.slice(0, 140)}...`,
              ]
            : undefined
        }
        confirmLabel="Send via Gmail"
        busy={sending}
        onCancel={() => setSendTarget(null)}
        onConfirm={async () => {
          if (!sendTarget || !accessToken) return;
          setSending(true);
          try {
            await sendGmailMessage(accessToken, {
              to: sendTarget.recipient,
              subject: sendTarget.subject,
              body: sendTarget.body,
            });
            await updateScheduledMessageStatus(uid, sendTarget.id, 'sent');
            setSendTarget(null);
            await onMessagesChanged();
            setToast('Scheduled email delivered via Gmail.');
          } catch (err) {
            setSendTarget(null);
            setError(err instanceof Error ? err.message : 'Failed to send scheduled email.');
          } finally {
            setSending(false);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Scheduled Message"
        description="Remove this scheduled message from your queue?"
        details={deleteTarget ? [deleteTarget.subject] : undefined}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteScheduledMessage(uid, deleteTarget.id);
          setDeleteTarget(null);
          await onMessagesChanged();
        }}
      />
    </div>
  );
}
