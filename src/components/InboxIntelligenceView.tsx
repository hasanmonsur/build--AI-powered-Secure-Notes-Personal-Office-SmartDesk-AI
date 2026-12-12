import { useState } from 'react';
import {
  Mail,
  Sparkles,
  RefreshCw,
  Server,
  Plus,
  Trash2,
  Send,
  CheckSquare,
  Upload,
  CheckCircle2,
  Pencil,
  Pause,
  Play,
  Activity,
  X,
} from 'lucide-react';
import {
  EmailConnector,
  EmailMessageItem,
  EmailSummaryResult,
} from '../types/smartdesk';
import { AiEngineConfig, summarizeEmailWithAI } from '../lib/aiClient';
import {
  fetchGmailInbox,
  GMAIL_READONLY_SCOPE,
  GMAIL_SEND_SCOPE,
  hasWorkspaceScope,
  isInsufficientScopeError,
  sendGmailMessage,
} from '../lib/workspaceApi';
import {
  createEmailConnector,
  createTask,
  deleteEmailConnector,
  updateEmailConnector,
  updateEmailConnectorStatus,
} from '../lib/firestoreStore';
import { ConfirmDialog } from './ConfirmDialog';

interface ConnectorPreset {
  id: string;
  name: string;
  provider: EmailConnector['provider'];
  host: string;
  port: string;
  useTls: boolean;
}

const CONNECTOR_PRESETS: ConnectorPreset[] = [
  {
    id: 'm365',
    name: 'Microsoft 365 / Exchange',
    provider: 'exchange',
    host: 'outlook.office365.com',
    port: '993',
    useTls: true,
  },
  {
    id: 'fastmail',
    name: 'Fastmail',
    provider: 'imap_smtp',
    host: 'imap.fastmail.com',
    port: '993',
    useTls: true,
  },
  {
    id: 'proton',
    name: 'Proton Mail Bridge',
    provider: 'proton_bridge',
    host: '127.0.0.1',
    port: '1143',
    useTls: true,
  },
  {
    id: 'icloud',
    name: 'Apple iCloud Mail',
    provider: 'imap_smtp',
    host: 'imap.mail.me.com',
    port: '993',
    useTls: true,
  },
  {
    id: 'zoho',
    name: 'Zoho Mail',
    provider: 'imap_smtp',
    host: 'imap.zoho.com',
    port: '993',
    useTls: true,
  },
  {
    id: 'custom',
    name: 'Custom Relay / IMAP',
    provider: 'custom_relay',
    host: '',
    port: '993',
    useTls: true,
  },
];

interface ConnectorVerificationResult {
  reachable: boolean;
  tlsVerified: boolean;
  mxRecords: string[];
  detail: string;
}

interface InboxIntelligenceViewProps {
  uid: string;
  accessToken: string | null;
  grantedScopes: string[];
  emails: EmailMessageItem[];
  connectors: EmailConnector[];
  aiEngine: AiEngineConfig;
  onEmailsLoaded: (items: EmailMessageItem[]) => void;
  onReconnectGoogle: () => Promise<{
    accessToken: string | null;
    grantedScopes: string[];
  }>;
  onConnectorsChanged: () => Promise<void>;
  onTasksChanged: () => Promise<void>;
  onPrefillScheduledReply: (draft: { recipient: string; subject: string; body: string }) => void;
}

export function InboxIntelligenceView({
  uid,
  accessToken,
  grantedScopes,
  emails,
  connectors,
  aiEngine,
  onEmailsLoaded,
  onReconnectGoogle,
  onConnectorsChanged,
  onTasksChanged,
  onPrefillScheduledReply,
}: InboxIntelligenceViewProps) {
  const [activeTab, setActiveTab] = useState<'gmail' | 'external' | 'connectors'>('gmail');
  const [loadingGmail, setLoadingGmail] = useState(false);
  const [selectedEmail, setSelectedEmail] = useState<EmailMessageItem | null>(
    emails[0] ?? null
  );
  const [summaryMap, setSummaryMap] = useState<Record<string, EmailSummaryResult>>({});
  const [summarizing, setSummarizing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // External / EML email paste analyzer
  const [extFrom, setExtFrom] = useState('');
  const [extSubject, setExtSubject] = useState('');
  const [extBody, setExtBody] = useState('');

  // External Connector form & editing state
  const [editingConnectorId, setEditingConnectorId] = useState<string | null>(null);
  const [connProvider, setConnProvider] = useState<EmailConnector['provider']>('imap_smtp');
  const [connLabel, setConnLabel] = useState('');
  const [connEmail, setConnEmail] = useState('');
  const [connHost, setConnHost] = useState('');
  const [connPort, setConnPort] = useState('993');
  const [connTls, setConnTls] = useState(true);
  const [savingConnector, setSavingConnector] = useState(false);
  const [verifyingHost, setVerifyingHost] = useState<string | null>(null);
  const [verifyResult, setVerifyResult] = useState<ConnectorVerificationResult | null>(null);

  // Send Reply Confirmation Dialog
  const [sendReplyConfirm, setSendReplyConfirm] = useState<{
    to: string;
    subject: string;
    body: string;
  } | null>(null);
  const [sendingReply, setSendingReply] = useState(false);
  const [deleteConnTarget, setDeleteConnTarget] = useState<EmailConnector | null>(null);

  const hasGmailRead = hasWorkspaceScope(grantedScopes, GMAIL_READONLY_SCOPE);
  const hasGmailSend = hasWorkspaceScope(grantedScopes, GMAIL_SEND_SCOPE);

  const handleReauthorizeGoogle = async (): Promise<string | null> => {
    setError(null);
    try {
      const res = await onReconnectGoogle();
      if (!res.accessToken) {
        setError('Google did not return an access token. Please try authorizing again.');
        return null;
      }
      if (
        res.grantedScopes.length > 0 &&
        !hasWorkspaceScope(res.grantedScopes, GMAIL_READONLY_SCOPE)
      ) {
        setError(
          'Gmail read permission was not granted. In the Google popup, please check the Gmail & Calendar permission boxes before continuing.'
        );
        return null;
      }
      setToast('Google Workspace permissions updated.');
      return res.accessToken;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google authorization failed.');
      return null;
    }
  };

  const handleSyncGmail = async () => {
    setError(null);
    let tokenToUse = accessToken;
    if (!tokenToUse || (grantedScopes.length > 0 && !hasGmailRead)) {
      tokenToUse = await handleReauthorizeGoogle();
      if (!tokenToUse) return;
    }
    setLoadingGmail(true);
    try {
      const items = await fetchGmailInbox(tokenToUse, 12);
      onEmailsLoaded(items);
      if (items.length > 0) setSelectedEmail(items[0]);
      setToast(`Synced ${items.length} recent message(s) from Gmail.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sync Gmail.');
    } finally {
      setLoadingGmail(false);
    }
  };

  const handleSummarize = async (msg: EmailMessageItem) => {
    setSummarizing(true);
    setError(null);
    try {
      const result = await summarizeEmailWithAI(aiEngine, {
        subject: msg.subject,
        from: msg.from,
        date: msg.date,
        body: msg.body,
      });
      setSummaryMap((prev) => ({ ...prev, [msg.id]: result }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Email summarization failed.');
    } finally {
      setSummarizing(false);
    }
  };

  const handleAnalyzeExternal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extBody.trim()) return;
    const item: EmailMessageItem = {
      id: `external-${Date.now()}`,
      source: 'external',
      from: extFrom || 'External Corporate Mail',
      subject: extSubject || 'Imported Message',
      date: new Date().toLocaleDateString(),
      snippet: extBody.slice(0, 120),
      body: extBody,
    };
    setSelectedEmail(item);
    await handleSummarize(item);
  };

  const handleEmlFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const subjectMatch = text.match(/^Subject:\s*(.+)$/im);
    const fromMatch = text.match(/^From:\s*(.+)$/im);
    if (subjectMatch) setExtSubject(subjectMatch[1].trim());
    if (fromMatch) setExtFrom(fromMatch[1].trim());
    setExtBody(text.slice(0, 24000));
  };

  const resetConnectorForm = () => {
    setEditingConnectorId(null);
    setConnProvider('imap_smtp');
    setConnLabel('');
    setConnEmail('');
    setConnHost('');
    setConnPort('993');
    setConnTls(true);
    setVerifyResult(null);
  };

  const applyPreset = (preset: ConnectorPreset) => {
    setConnProvider(preset.provider);
    if (preset.host) setConnHost(preset.host);
    setConnPort(preset.port);
    setConnTls(preset.useTls);
    if (!connLabel.trim()) setConnLabel(preset.name);
    setVerifyResult(null);
  };

  const verifyConnectorEndpoint = async (params: {
    host: string;
    port: number;
    useTls: boolean;
    emailAddress: string;
    key: string;
  }) => {
    setError(null);
    setVerifyingHost(params.key);
    setVerifyResult(null);
    try {
      const res = await fetch('/api/mail/verify-connector', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: params.host,
          port: params.port,
          useTls: params.useTls,
          emailAddress: params.emailAddress,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || 'Mail server verification failed.');
        return;
      }
      setVerifyResult(data as ConnectorVerificationResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach verification service.');
    } finally {
      setVerifyingHost(null);
    }
  };

  const handleSaveConnector = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavingConnector(true);
    try {
      const payload: Omit<EmailConnector, 'id' | 'ownerId'> = {
        provider: connProvider,
        label: connLabel.trim(),
        emailAddress: connEmail.trim(),
        host: connHost.trim().toLowerCase(),
        port: Number(connPort) || 993,
        useTls: connTls,
        status: 'configured',
      };
      if (editingConnectorId) {
        await updateEmailConnector(uid, editingConnectorId, payload);
        setToast(`Updated mail connector "${payload.label}".`);
      } else {
        await createEmailConnector(uid, payload);
        setToast(`Saved mail connector "${payload.label}".`);
      }
      resetConnectorForm();
      await onConnectorsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save connector.');
    } finally {
      setSavingConnector(false);
    }
  };

  const startEditConnector = (connector: EmailConnector) => {
    setEditingConnectorId(connector.id);
    setConnProvider(connector.provider);
    setConnLabel(connector.label);
    setConnEmail(connector.emailAddress);
    setConnHost(connector.host);
    setConnPort(String(connector.port));
    setConnTls(connector.useTls);
    setVerifyResult(null);
  };

  const currentSummary = selectedEmail ? summaryMap[selectedEmail.id] : undefined;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Email Intelligence & Connectors
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Gmail inbox sync, external corporate mail servers, and AI executive summarization
          </p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('connectors')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Server className="w-3.5 h-3.5" />
            <span>Configure Mail Connector</span>
          </button>
          <button
            type="button"
            onClick={handleSyncGmail}
            disabled={loadingGmail}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingGmail ? 'animate-spin' : ''}`} />
            <span>
              {!accessToken
                ? 'Connect Gmail'
                : grantedScopes.length > 0 && !hasGmailRead
                  ? 'Grant Gmail Permission'
                  : 'Sync Gmail Inbox'}
            </span>
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-slate-200/60 dark:bg-slate-900 rounded-lg w-fit">
        {[
          { id: 'gmail' as const, label: 'Gmail Inbox' },
          { id: 'external' as const, label: 'Analyze External Email / .EML' },
          { id: 'connectors' as const, label: `Mail Connectors (${connectors.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === tab.id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="font-medium">{error}</p>
            {(isInsufficientScopeError(error) || /permission/i.test(error)) && (
              <p className="text-[11px] opacity-90">
                Please grant Gmail and Calendar scopes by selecting all permission checkboxes in the Google consent screen.
              </p>
            )}
          </div>
          {(isInsufficientScopeError(error) || /permission/i.test(error)) && (
            <button
              type="button"
              onClick={handleSyncGmail}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-700 hover:bg-red-800 text-white whitespace-nowrap shrink-0"
            >
              Grant Gmail & Calendar Permissions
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

      {activeTab === 'connectors' ? (
        <div className="space-y-6">
          {/* Primary Gmail OAuth Connector Status */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-blue-600" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Primary Gmail Connector
                </h2>
                <span className="text-xs text-slate-400">·</span>
                <span
                  className={`text-xs font-medium ${
                    !accessToken
                      ? 'text-amber-600 dark:text-amber-400'
                      : grantedScopes.length > 0 && (!hasGmailRead || !hasGmailSend)
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {!accessToken
                    ? 'Authorization Required'
                    : grantedScopes.length > 0 && (!hasGmailRead || !hasGmailSend)
                      ? 'Permissions Missing'
                      : 'Connected'}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Gmail Read: {hasGmailRead ? 'Granted' : grantedScopes.length > 0 ? 'Missing' : 'Unverified'} · Gmail Send: {hasGmailSend ? 'Granted' : grantedScopes.length > 0 ? 'Missing' : 'Unverified'} · Token held strictly in session memory
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleReauthorizeGoogle}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {accessToken ? 'Re-authorize Permissions' : 'Authorize Gmail'}
              </button>
              {accessToken && (
                <button
                  type="button"
                  onClick={handleSyncGmail}
                  className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white whitespace-nowrap"
                >
                  Test & Sync Gmail
                </button>
              )}
            </div>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleSaveConnector}
              className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <Server className="w-4 h-4 text-blue-600" />
                  <h2 className="text-sm font-semibold">
                    {editingConnectorId ? 'Edit Mail Connector' : 'Add External Mail Connector'}
                  </h2>
                </div>
                {editingConnectorId && (
                  <button
                    type="button"
                    onClick={resetConnectorForm}
                    className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel</span>
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Quick Provider Presets
                </p>
                <div className="grid grid-cols-2 gap-1.5">
                  {CONNECTOR_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className="text-left px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 hover:border-blue-500 transition-colors truncate"
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">Provider Protocol</label>
                <select
                  value={connProvider}
                  onChange={(e) => setConnProvider(e.target.value as EmailConnector['provider'])}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                >
                  <option value="imap_smtp">Standard IMAP / SMTP</option>
                  <option value="exchange">Microsoft Exchange / M365</option>
                  <option value="proton_bridge">Proton Mail Bridge</option>
                  <option value="custom_relay">Private Enterprise Relay</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Account Label</label>
                <input
                  type="text"
                  required
                  value={connLabel}
                  onChange={(e) => setConnLabel(e.target.value)}
                  placeholder="Board Corporate Mail"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={connEmail}
                  onChange={(e) => setConnEmail(e.target.value)}
                  placeholder="exec@enterprise.com"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium mb-1">Mail Server Host</label>
                  <input
                    type="text"
                    required
                    value={connHost}
                    onChange={(e) => setConnHost(e.target.value)}
                    placeholder="outlook.office365.com"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Port</label>
                  <input
                    type="number"
                    required
                    value={connPort}
                    onChange={(e) => setConnPort(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                <input
                  type="checkbox"
                  checked={connTls}
                  onChange={(e) => setConnTls(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700"
                />
                <span>Require TLS 1.3 / STARTTLS encryption</span>
              </label>

              {verifyResult && (
                <div
                  className={`p-3 rounded-lg border text-xs space-y-1 ${
                    verifyResult.reachable
                      ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                      : 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                  }`}
                >
                  <p className="font-medium">{verifyResult.detail}</p>
                  {verifyResult.mxRecords.length > 0 && (
                    <p className="font-mono text-[11px] opacity-90">
                      Domain MX: {verifyResult.mxRecords.join(', ')}
                    </p>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={!connHost.trim() || verifyingHost === 'form'}
                  onClick={() =>
                    verifyConnectorEndpoint({
                      host: connHost,
                      port: Number(connPort) || 993,
                      useTls: connTls,
                      emailAddress: connEmail,
                      key: 'form',
                    })
                  }
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-50"
                >
                  <Activity className="w-3.5 h-3.5" />
                  <span>{verifyingHost === 'form' ? 'Testing...' : 'Test Connection'}</span>
                </button>
                <button
                  type="submit"
                  disabled={savingConnector}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-4 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {savingConnector
                      ? 'Saving...'
                      : editingConnectorId
                        ? 'Update Connector'
                        : 'Save Connector'}
                  </span>
                </button>
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Passwords and app-specific secrets are never stored in SmartDesk cloud records.
              </p>
            </form>

            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                <h2 className="text-sm font-semibold">Configured Mail Routing Profiles</h2>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {connectors.length} profile(s)
                </span>
              </div>

              {connectors.length === 0 ? (
                <div className="py-8 text-center space-y-2">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No external corporate mail profiles configured yet.
                  </p>
                  <p className="text-xs text-slate-400">
                    Select a provider preset on the left to verify TLS connectivity and save your corporate mail routing profile.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {connectors.map((c) => (
                    <div
                      key={c.id}
                      className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {c.label}
                          </p>
                          <span className="text-xs text-slate-400">·</span>
                          <span
                            className={`text-xs font-medium ${
                              c.status === 'configured'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                            }`}
                          >
                            {c.status === 'configured' ? 'Active' : 'Paused'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono truncate">
                          {c.emailAddress} · {c.host}:{c.port} · {c.useTls ? 'TLS' : 'Plain'}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={verifyingHost === c.id}
                          onClick={() =>
                            verifyConnectorEndpoint({
                              host: c.host,
                              port: c.port,
                              useTls: c.useTls,
                              emailAddress: c.emailAddress,
                              key: c.id,
                            })
                          }
                          className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          {verifyingHost === c.id ? 'Testing...' : 'Test'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            const nextStatus =
                              c.status === 'configured' ? 'paused' : 'configured';
                            await updateEmailConnectorStatus(uid, c.id, nextStatus);
                            await onConnectorsChanged();
                            setToast(
                              `${c.label} ${nextStatus === 'paused' ? 'paused' : 'resumed'}.`
                            );
                          }}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                          aria-label={c.status === 'configured' ? 'Pause connector' : 'Resume connector'}
                        >
                          {c.status === 'configured' ? (
                            <Pause className="w-3.5 h-3.5" />
                          ) : (
                            <Play className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditConnector(c)}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                          aria-label={`Edit connector ${c.label}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConnTarget(c)}
                          className="p-2 rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                          aria-label={`Delete connector ${c.label}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left pane: Gmail list OR External Email input */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {activeTab === 'gmail' ? (
              emails.length === 0 ? (
                <div className="p-6 text-center space-y-3">
                  <Mail className="w-6 h-6 mx-auto text-slate-400" />
                  <p className="text-sm font-medium text-slate-900 dark:text-white">
                    Gmail Inbox Ready
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Click Sync Gmail Inbox above to fetch your latest messages for AI executive summarization.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[600px] overflow-y-auto">
                  {emails.map((msg) => (
                    <div
                      key={msg.id}
                      onClick={() => setSelectedEmail(msg)}
                      className={`p-4 cursor-pointer transition-colors ${
                        selectedEmail?.id === msg.id
                          ? 'bg-blue-50/70 dark:bg-blue-950/30'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
                          {msg.from}
                        </p>
                        {summaryMap[msg.id] && (
                          <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 shrink-0">
                            Summarized
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate mt-0.5">
                        {msg.subject}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-1">
                        {msg.snippet}
                      </p>
                    </div>
                  ))}
                </div>
              )
            ) : (
              <form onSubmit={handleAnalyzeExternal} className="p-5 space-y-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold">Import Corporate Email</h2>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Load .EML</span>
                    <input
                      type="file"
                      accept=".eml,.txt"
                      onChange={handleEmlFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={extFrom}
                  onChange={(e) => setExtFrom(e.target.value)}
                  placeholder="From (e.g. cfo@partner.com)"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={extSubject}
                  onChange={(e) => setExtSubject(e.target.value)}
                  placeholder="Subject"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <textarea
                  rows={10}
                  required
                  value={extBody}
                  onChange={(e) => setExtBody(e.target.value)}
                  placeholder="Paste full email thread from Outlook, Exchange, or corporate mail..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  disabled={summarizing}
                  className="w-full py-2.5 px-4 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
                >
                  {summarizing ? 'Analyzing...' : 'Summarize Email with AI'}
                </button>
              </form>
            )}
          </div>

          {/* Right pane: Selected Email & AI Summary */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 md:p-6 space-y-5">
            {!selectedEmail ? (
              <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                Select an email message or import an external email to inspect and summarize.
              </div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                  <div className="min-w-0 space-y-1">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      {selectedEmail.subject}
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      From: {selectedEmail.from} · {selectedEmail.date}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSummarize(selectedEmail)}
                    disabled={summarizing}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white whitespace-nowrap shrink-0 disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{summarizing ? 'Summarizing...' : 'AI Summarize'}</span>
                  </button>
                </div>

                {currentSummary && (
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        AI Executive Summary
                      </span>
                      <span
                        className={`text-xs font-semibold capitalize ${
                          currentSummary.priority === 'urgent'
                            ? 'text-red-600 dark:text-red-400'
                            : currentSummary.priority === 'action_required'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        Priority: {currentSummary.priority.replace('_', ' ')}
                      </span>
                    </div>

                    <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                      {currentSummary.summary}
                    </p>

                    {currentSummary.actionItems.length > 0 && (
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                          Action Items
                        </p>
                        {currentSummary.actionItems.map((act, idx) => (
                          <div
                            key={idx}
                            className="flex items-center justify-between gap-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2"
                          >
                            <span>{act}</span>
                            <button
                              type="button"
                              onClick={async () => {
                                await createTask(uid, {
                                  title: act,
                                  notes: `From email: ${selectedEmail.subject}`,
                                  category: 'business',
                                  priority: currentSummary.priority === 'urgent' ? 'high' : 'medium',
                                  status: 'todo',
                                  dueDate: currentSummary.keyDates[0] || '',
                                  source: 'email',
                                });
                                await onTasksChanged();
                                setToast(`Created task: ${act.slice(0, 45)}`);
                              }}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                            >
                              <CheckSquare className="w-3 h-3" />
                              <span>Add Task</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {currentSummary.suggestedReply && (
                      <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                            Suggested Executive Reply
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                onPrefillScheduledReply({
                                  recipient: selectedEmail.from,
                                  subject: `Re: ${selectedEmail.subject}`,
                                  body: currentSummary.suggestedReply,
                                })
                              }
                              className="px-2.5 py-1 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-900"
                            >
                              Schedule Reply
                            </button>
                            {selectedEmail.source === 'gmail' && accessToken && (
                              <button
                                type="button"
                                onClick={() =>
                                  setSendReplyConfirm({
                                    to: selectedEmail.from,
                                    subject: `Re: ${selectedEmail.subject}`,
                                    body: currentSummary.suggestedReply,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-blue-700 text-white hover:bg-blue-800"
                              >
                                <Send className="w-3 h-3" />
                                <span>Send via Gmail</span>
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 whitespace-pre-line">
                          {currentSummary.suggestedReply}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Original Message
                  </h3>
                  <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap max-h-72 overflow-y-auto p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    {selectedEmail.body}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(sendReplyConfirm)}
        title="Confirm Sending Gmail Message"
        description="Are you sure you want to send this reply from your connected Gmail account?"
        details={
          sendReplyConfirm
            ? [
                `To: ${sendReplyConfirm.to}`,
                `Subject: ${sendReplyConfirm.subject}`,
                `Preview: ${sendReplyConfirm.body.slice(0, 120)}...`,
              ]
            : undefined
        }
        confirmLabel="Send Email"
        busy={sendingReply}
        onCancel={() => setSendReplyConfirm(null)}
        onConfirm={async () => {
          if (!sendReplyConfirm) return;
          setSendingReply(true);
          try {
            let tokenToUse = accessToken;
            if (!tokenToUse || (grantedScopes.length > 0 && !hasGmailSend)) {
              const res = await onReconnectGoogle();
              tokenToUse = res.accessToken;
              if (
                !tokenToUse ||
                (res.grantedScopes.length > 0 &&
                  !hasWorkspaceScope(res.grantedScopes, GMAIL_SEND_SCOPE))
              ) {
                setSendReplyConfirm(null);
                setError(
                  'Gmail send permission was not granted. Please re-authorize and check all permission boxes.'
                );
                return;
              }
            }
            await sendGmailMessage(tokenToUse, sendReplyConfirm);
            setToast(`Email sent to ${sendReplyConfirm.to}.`);
            setSendReplyConfirm(null);
          } catch (err) {
            setSendReplyConfirm(null);
            setError(err instanceof Error ? err.message : 'Failed to send email.');
          } finally {
            setSendingReply(false);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteConnTarget)}
        title="Remove Mail Connector"
        description="Remove this external mail routing profile from SmartDesk AI?"
        details={deleteConnTarget ? [`${deleteConnTarget.label} (${deleteConnTarget.emailAddress})`] : undefined}
        confirmLabel="Remove"
        danger
        onCancel={() => setDeleteConnTarget(null)}
        onConfirm={async () => {
          if (!deleteConnTarget) return;
          await deleteEmailConnector(uid, deleteConnTarget.id);
          setDeleteConnTarget(null);
          await onConnectorsChanged();
        }}
      />
    </div>
  );
}
