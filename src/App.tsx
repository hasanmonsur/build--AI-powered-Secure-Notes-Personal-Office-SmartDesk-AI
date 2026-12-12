import { useState, useEffect, useCallback } from 'react';
import { User } from 'firebase/auth';
import {
  LayoutDashboard,
  Lock,
  Mail,
  CheckSquare,
  Send,
  FileSearch,
  BookOpen,
  Cpu,
  Moon,
  Sun,
  LogOut,
  Menu,
  X,
  LayoutGrid,
} from 'lucide-react';
import { SmartDeskLogo } from './components/SmartDeskLogo';
import { OfflineBanner, PWAInstallButton } from './components/PWAInstallButton';
import {
  DailySummaryRecord,
  DecryptedNote,
  EmailConnector,
  EmailMessageItem,
  EncryptedNoteRecord,
  ExecutiveMeeting,
  ExecutiveTask,
  KnowledgeEntry,
  ScheduledMessage,
  UserProfile,
  WorkspaceSection,
} from './types/smartdesk';
import {
  googleSignIn,
  initAuth,
  logoutUser,
  requestWorkspaceAuthorization,
  testFirestoreConnection,
} from './lib/firebase';
import {
  ensureUserProfile,
  fetchDailySummaries,
  fetchEmailConnectors,
  fetchKnowledgeEntries,
  fetchMeetings,
  fetchNotes,
  fetchScheduledMessages,
  fetchTasks,
  updateTaskStatus,
} from './lib/firestoreStore';
import { decryptNoteContent } from './lib/cryptoVault';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SignInGate } from './components/SignInGate';
import { OverviewView } from './components/OverviewView';
import { EncryptedNotesView } from './components/EncryptedNotesView';
import { InboxIntelligenceView } from './components/InboxIntelligenceView';
import { TasksMeetingsView } from './components/TasksMeetingsView';
import { ScheduledMessagesView } from './components/ScheduledMessagesView';
import { DocumentAnalysisView } from './components/DocumentAnalysisView';
import { KnowledgeBaseView } from './components/KnowledgeBaseView';
import { AiDeploymentView } from './components/AiDeploymentView';

const NAV_ITEMS: Array<{
  id: WorkspaceSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'overview', label: 'Daily Briefing', icon: LayoutDashboard },
  { id: 'notes', label: 'Encrypted Notes', icon: Lock },
  { id: 'inbox', label: 'Email & Gmail', icon: Mail },
  { id: 'tasks_meetings', label: 'Tasks & Meetings', icon: CheckSquare },
  { id: 'scheduled', label: 'Scheduled Mail', icon: Send },
  { id: 'documents', label: 'Document Analysis', icon: FileSearch },
  { id: 'knowledge', label: 'Knowledge Base', icon: BookOpen },
  { id: 'ai_deployment', label: 'Local AI & Private', icon: Cpu },
];

function SmartDeskApp() {
  const [darkMode, setDarkMode] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [grantedScopes, setGrantedScopes] = useState<string[]>([]);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [section, setSection] = useState<WorkspaceSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [notes, setNotes] = useState<EncryptedNoteRecord[]>([]);
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null);
  const [decryptedNotes, setDecryptedNotes] = useState<Record<string, DecryptedNote>>({});
  const [tasks, setTasks] = useState<ExecutiveTask[]>([]);
  const [meetings, setMeetings] = useState<ExecutiveMeeting[]>([]);
  const [scheduledMessages, setScheduledMessages] = useState<ScheduledMessage[]>([]);
  const [knowledgeEntries, setKnowledgeEntries] = useState<KnowledgeEntry[]>([]);
  const [connectors, setConnectors] = useState<EmailConnector[]>([]);
  const [dailySummaries, setDailySummaries] = useState<DailySummaryRecord[]>([]);
  const [emails, setEmails] = useState<EmailMessageItem[]>([]);

  const [prefillReply, setPrefillReply] = useState<{
    recipient: string;
    subject: string;
    body: string;
  } | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    testFirestoreConnection();
    const unsub = initAuth((u, token, scopes) => {
      setUser(u);
      if (token) setAccessToken(token);
      if (scopes.length > 0) setGrantedScopes(scopes);
      if (!u) {
        setAccessToken(null);
        setGrantedScopes([]);
        setProfile(null);
        setVaultKey(null);
        setDecryptedNotes({});
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  const decryptWithActiveKey = useCallback(
    async (key: CryptoKey | null, noteRecords: EncryptedNoteRecord[]) => {
      if (!key) {
        setDecryptedNotes({});
        return;
      }
      const next: Record<string, DecryptedNote> = {};
      for (const rec of noteRecords) {
        try {
          const dec = await decryptNoteContent(key, rec.ciphertext, rec.iv);
          next[rec.id] = {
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
          // Ignore mismatched key records
        }
      }
      setDecryptedNotes(next);
    },
    []
  );

  const loadWorkspaceData = useCallback(
    async (u: User) => {
      const prof = await ensureUserProfile(
        u.uid,
        u.displayName || 'Executive User',
        u.email || ''
      );
      setProfile(prof);
      const [n, t, m, s, k, c, d] = await Promise.all([
        fetchNotes(u.uid),
        fetchTasks(u.uid),
        fetchMeetings(u.uid),
        fetchScheduledMessages(u.uid),
        fetchKnowledgeEntries(u.uid),
        fetchEmailConnectors(u.uid),
        fetchDailySummaries(u.uid),
      ]);
      setNotes(n);
      setTasks(t);
      setMeetings(m);
      setScheduledMessages(s);
      setKnowledgeEntries(k);
      setConnectors(c);
      setDailySummaries(d);
    },
    []
  );

  useEffect(() => {
    if (authReady && user) {
      loadWorkspaceData(user);
    }
  }, [authReady, user, loadWorkspaceData]);

  const handleSignIn = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await googleSignIn();
      setAccessToken(res.accessToken);
      setGrantedScopes(res.grantedScopes);
      setUser(res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRequestWorkspaceAuth = async (): Promise<{
    accessToken: string | null;
    grantedScopes: string[];
  }> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await requestWorkspaceAuthorization();
      setAccessToken(res.accessToken);
      setGrantedScopes(res.grantedScopes);
      setUser(res.user);
      return {
        accessToken: res.accessToken,
        grantedScopes: res.grantedScopes,
      };
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Google Workspace authorization failed.';
      setAuthError(msg);
      throw new Error(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const refreshNotes = async () => {
    if (!user) return;
    const latest = await fetchNotes(user.uid);
    setNotes(latest);
    await decryptWithActiveKey(vaultKey, latest);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 text-sm">
        Initializing SmartDesk AI...
      </div>
    );
  }

  if (!user || !profile) {
    return (
      <SignInGate
        onSignIn={handleSignIn}
        loading={authLoading}
        error={authError}
        darkMode={darkMode}
        onToggleDark={() => setDarkMode(!darkMode)}
      />
    );
  }

  const aiEngine = {
    mode: profile.aiMode,
    localEndpoint: profile.localEndpoint,
    localModel: profile.localModel,
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === section) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-[260px] shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSection('overview')}
            className="text-left"
          >
            <SmartDeskLogo size="md" subtitle="Executive Vault" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-3">
            {!avatarFailed ? (
              <img
                src={user.photoURL || '/src/assets/images/avatar_executive_user_1797098773922.jpg'}
                alt={profile.displayName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-lg bg-slate-200 dark:bg-slate-800 flex items-center justify-center text-xs font-semibold shrink-0">
                {profile.displayName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {profile.displayName}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {profile.aiMode === 'local_ollama' ? 'Local AI Mode' : 'Cloud AI Mode'}
              </p>
            </div>
          </div>

          <PWAInstallButton variant="full" />

          <button
            type="button"
            onClick={() => logoutUser()}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[84vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col z-50 pb-[env(safe-area-inset-bottom)]">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
              <SmartDeskLogo size="md" subtitle="Mobile Workspace" />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white"
                aria-label="Close navigation menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-xs font-medium rounded-lg ${
                      active
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 font-semibold'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <PWAInstallButton variant="full" />
              <button
                type="button"
                onClick={() => logoutUser()}
                className="w-full flex items-center justify-center gap-2 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract (3 zones) */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 px-4 md:px-8 py-3 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSection('overview')}
              className="lg:hidden shrink-0"
            >
              <SmartDeskLogo size="sm" subtitle={currentNav.label} />
            </button>
            <span className="hidden lg:inline text-sm font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap truncate">
              SmartDesk / <span className="text-slate-900 dark:text-white font-semibold">{currentNav.label}</span>
            </span>
          </div>

          <nav className="hidden xl:flex items-center gap-6 text-xs font-medium text-slate-600 dark:text-slate-400">
            <button
              type="button"
              onClick={() => setSection('overview')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Briefing
            </button>
            <button
              type="button"
              onClick={() => setSection('notes')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Vault
            </button>
            <button
              type="button"
              onClick={() => setSection('inbox')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Inbox
            </button>
            <button
              type="button"
              onClick={() => setSection('tasks_meetings')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Tasks & Calendar
            </button>
            <button
              type="button"
              onClick={() => setSection('documents')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Documents
            </button>
            <button
              type="button"
              onClick={() => setSection('knowledge')}
              className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Knowledge
            </button>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:block">
              <PWAInstallButton />
            </div>
            <button
              type="button"
              onClick={() => setDarkMode(!darkMode)}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setSection('notes')}
              className="px-3 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
            >
              {vaultKey ? 'Vault Open' : 'Unlock Notes'}
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-[1280px] w-full mx-auto px-5 md:px-8 py-6 md:py-8">
          {section === 'overview' && (
            <OverviewView
              uid={user.uid}
              displayName={profile.displayName}
              notes={notes}
              vaultUnlocked={Boolean(vaultKey)}
              tasks={tasks}
              meetings={meetings}
              emails={emails}
              scheduledCount={scheduledMessages.filter((m) => m.status === 'scheduled').length}
              dailySummaries={dailySummaries}
              aiEngine={aiEngine}
              onNavigate={setSection}
              onDailySummarySaved={async () => {
                setDailySummaries(await fetchDailySummaries(user.uid));
              }}
              onToggleTaskStatus={async (task) => {
                await updateTaskStatus(
                  user.uid,
                  task.id,
                  task.status === 'done' ? 'todo' : 'done'
                );
                setTasks(await fetchTasks(user.uid));
              }}
            />
          )}

          {section === 'notes' && (
            <EncryptedNotesView
              uid={user.uid}
              profile={profile}
              encryptedNotes={notes}
              vaultKey={vaultKey}
              decryptedNotes={decryptedNotes}
              aiEngine={aiEngine}
              onVaultUnlocked={(key, decMap, salt, verifier) => {
                setVaultKey(key);
                setDecryptedNotes(decMap);
                if (salt && verifier) {
                  setProfile({ ...profile, vaultSalt: salt, vaultVerifier: verifier });
                }
              }}
              onVaultLocked={() => {
                setVaultKey(null);
                setDecryptedNotes({});
              }}
              onNotesChanged={refreshNotes}
              onTasksChanged={async () => setTasks(await fetchTasks(user.uid))}
            />
          )}

          {section === 'inbox' && (
            <InboxIntelligenceView
              uid={user.uid}
              accessToken={accessToken}
              grantedScopes={grantedScopes}
              emails={emails}
              connectors={connectors}
              aiEngine={aiEngine}
              onEmailsLoaded={setEmails}
              onReconnectGoogle={handleRequestWorkspaceAuth}
              onConnectorsChanged={async () =>
                setConnectors(await fetchEmailConnectors(user.uid))
              }
              onTasksChanged={async () => setTasks(await fetchTasks(user.uid))}
              onPrefillScheduledReply={(draft) => {
                setPrefillReply(draft);
                setSection('scheduled');
              }}
            />
          )}

          {section === 'tasks_meetings' && (
            <TasksMeetingsView
              uid={user.uid}
              accessToken={accessToken}
              grantedScopes={grantedScopes}
              tasks={tasks}
              meetings={meetings}
              onTasksChanged={async () => setTasks(await fetchTasks(user.uid))}
              onMeetingsChanged={async () => setMeetings(await fetchMeetings(user.uid))}
              onReconnectGoogle={handleRequestWorkspaceAuth}
            />
          )}

          {section === 'scheduled' && (
            <ScheduledMessagesView
              uid={user.uid}
              accessToken={accessToken}
              grantedScopes={grantedScopes}
              messages={scheduledMessages}
              aiEngine={aiEngine}
              prefillDraft={prefillReply}
              onClearPrefill={() => setPrefillReply(null)}
              onMessagesChanged={async () =>
                setScheduledMessages(await fetchScheduledMessages(user.uid))
              }
              onReconnectGoogle={handleRequestWorkspaceAuth}
            />
          )}

          {section === 'documents' && (
            <DocumentAnalysisView
              uid={user.uid}
              profile={profile}
              vaultKey={vaultKey}
              aiEngine={aiEngine}
              onKnowledgeChanged={async () =>
                setKnowledgeEntries(await fetchKnowledgeEntries(user.uid))
              }
              onNotesChanged={refreshNotes}
              onTasksChanged={async () => setTasks(await fetchTasks(user.uid))}
            />
          )}

          {section === 'knowledge' && (
            <KnowledgeBaseView
              uid={user.uid}
              entries={knowledgeEntries}
              decryptedNotes={decryptedNotes}
              aiEngine={aiEngine}
              onKnowledgeChanged={async () =>
                setKnowledgeEntries(await fetchKnowledgeEntries(user.uid))
              }
            />
          )}

          {section === 'ai_deployment' && (
            <AiDeploymentView
              uid={user.uid}
              profile={profile}
              onProfileUpdated={setProfile}
            />
          )}
        </main>

        <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 mt-auto pb-20 lg:pb-0">
          <div className="max-w-[1280px] w-full mx-auto px-5 md:px-8 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <SmartDeskLogo size="sm" />
              <span>·</span>
              <span>AES-256-GCM Encrypted Office</span>
              <span>·</span>
              <span>{profile.aiMode === 'local_ollama' ? 'Local AI Mode' : 'Cloud AI Mode'}</span>
            </div>

            <nav className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => setSection('notes')}
                className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap"
              >
                Notes Vault
              </button>
              <button
                type="button"
                onClick={() => setSection('inbox')}
                className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap"
              >
                Gmail & Mail
              </button>
              <button
                type="button"
                onClick={() => setSection('tasks_meetings')}
                className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap"
              >
                Tasks & Calendar
              </button>
              <button
                type="button"
                onClick={() => setSection('ai_deployment')}
                className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap"
              >
                Private AI
              </button>
              <span className="text-slate-400 dark:text-slate-500 whitespace-nowrap">
                © {new Date().getFullYear()} SmartDesk AI
              </span>
            </nav>
          </div>
        </footer>
      </div>

      {/* Native-Style Mobile App Bottom Tab Navigation */}
      <nav
        aria-label="Mobile app bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
          {[
            { id: 'overview' as const, label: 'Briefing', icon: LayoutDashboard },
            { id: 'notes' as const, label: 'Vault', icon: Lock },
            { id: 'inbox' as const, label: 'Inbox', icon: Mail },
            { id: 'tasks_meetings' as const, label: 'Tasks', icon: CheckSquare },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'text-blue-700 dark:text-blue-400 font-semibold'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {active && (
                  <span className="absolute top-0 inset-x-4 h-0.5 bg-blue-700 dark:bg-blue-400 rounded-b-full" />
                )}
                <Icon className="w-5 h-5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
              ['scheduled', 'documents', 'knowledge', 'ai_deployment'].includes(section)
                ? 'text-blue-700 dark:text-blue-400 font-semibold'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {['scheduled', 'documents', 'knowledge', 'ai_deployment'].includes(section) && (
              <span className="absolute top-0 inset-x-4 h-0.5 bg-blue-700 dark:bg-blue-400 rounded-b-full" />
            )}
            <LayoutGrid className="w-5 h-5" />
            <span>More</span>
          </button>
        </div>
      </nav>
      <OfflineBanner />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SmartDeskApp />
    </ErrorBoundary>
  );
}
