import { useState } from 'react';
import { Lock, MailCheck, FileSearch, Cpu, ShieldCheck, Moon, Sun } from 'lucide-react';
import { SmartDeskLogo } from './SmartDeskLogo';
import { OfflineBanner, PWAInstallButton } from './PWAInstallButton';

interface SignInGateProps {
  onSignIn: () => Promise<void>;
  loading: boolean;
  error: string | null;
  darkMode: boolean;
  onToggleDark: () => void;
}

export function SignInGate({
  onSignIn,
  loading,
  error,
  darkMode,
  onToggleDark,
}: SignInGateProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-30 flex items-center justify-between gap-4 md:gap-8 px-4 sm:px-6 md:px-10 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md">
        <a href="#top" className="shrink-0">
          <SmartDeskLogo size="md" subtitle="Executive Office" />
        </a>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
          <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Capabilities
          </a>
          <a href="#encryption" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Vault Security
          </a>
          <a href="#deployment" className="hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Private AI
          </a>
        </nav>
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="hidden sm:block">
            <PWAInstallButton />
          </div>
          <button
            type="button"
            onClick={onToggleDark}
            className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onSignIn}
            disabled={loading}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {loading ? 'Connecting...' : 'Open Workspace'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-[1240px] w-full mx-auto px-6 md:px-10 py-10 md:py-16 space-y-16">
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium tracking-wide text-slate-500 dark:text-slate-400">
              Encrypted Notes · Inbox Intelligence · Knowledge Base · Private AI
            </p>
            <h1 className="text-3xl md:text-5xl font-bold tracking-tight leading-[1.12] text-slate-900 dark:text-white">
              Your private executive command center, secured end to end.
            </h1>
            <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
              SmartDesk AI unifies zero-knowledge AES-256-GCM personal and business notes,
              AI-summarized Gmail and corporate email, calendar meetings, document risk analysis,
              and flexible local or cloud inference in one disciplined workspace.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={onSignIn}
                disabled={loading}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                      style={{ display: 'block' }}
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {loading ? 'Signing in...' : 'Sign in with Google'}
                  </span>
                </div>
              </button>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Grants access to your private Firestore vault, Gmail, and Calendar with permission.
              </span>
            </div>

            {error && (
              <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
                {error}
              </div>
            )}
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-72 lg:h-full min-h-[340px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900">
              {!imgFailed ? (
                <img
                  src="/src/assets/images/executive_vault_architecture_1797098774509.jpg"
                  alt="Modern executive private workspace and boardroom architecture"
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950 text-slate-300 p-8">
                  <div className="text-center space-y-2">
                    <ShieldCheck className="w-10 h-10 mx-auto text-blue-400" />
                    <p className="text-sm font-semibold">SmartDesk AI Executive Vault</p>
                  </div>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-6 text-white space-y-1">
                <p className="text-xs font-mono text-slate-300">
                  AES-256-GCM Client Vault · PBKDF2-SHA256 Key Derivation
                </p>
                <p className="text-base font-semibold">
                  Zero-knowledge personal and boardroom workspace
                </p>
              </div>
            </div>
          </div>
        </section>

        <section
          id="capabilities"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 pt-4 border-t border-slate-200 dark:border-slate-800"
        >
          <div id="encryption" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5">
            <Lock className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">Encrypted Notes Vault</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Personal and business notes encrypted locally in your browser with AES-256-GCM before storage.
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5">
            <MailCheck className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">Gmail & Mail Intelligence</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Summarize inbox threads, extract deadlines into tasks, and schedule executive replies safely.
            </p>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5">
            <FileSearch className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">AI Document & Knowledge Hub</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Analyze PDFs, memos, and contracts for risk flags and build a queryable personal knowledge base.
            </p>
          </div>
          <div id="deployment" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-2.5">
            <Cpu className="w-4 h-4 text-blue-700 dark:text-blue-400" />
            <h2 className="text-sm font-semibold">Local AI & Private Deployment</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Route inference to local Ollama/LM Studio models or generate air-gapped enterprise deployment manifests.
            </p>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 mt-auto pb-20 md:pb-0">
        <div className="max-w-[1240px] w-full mx-auto px-6 md:px-10 py-10 grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="space-y-2.5">
            <SmartDeskLogo size="md" subtitle="Encrypted Executive Office" />
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs">
              Secure digital workspace for executives uniting zero-knowledge encrypted notes, Gmail, Google Calendar, Google Tasks, and private AI intelligence.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              Workspace Modules
            </p>
            <ul className="space-y-1.5 text-xs text-slate-500 dark:text-slate-400">
              <li>
                <a href="#encryption" className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  AES-256-GCM Encrypted Vault
                </a>
              </li>
              <li>
                <a href="#capabilities" className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  Gmail, Calendar & Tasks Intelligence
                </a>
              </li>
              <li>
                <a href="#deployment" className="hover:text-slate-900 dark:hover:text-white transition-colors">
                  Local Models & Enterprise Deployment
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold text-slate-900 dark:text-white">
              Mobile & Desktop App
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Installable standalone mobile app with offline shell support, AES-256-GCM vault encryption, and session-only Google OAuth.
            </p>
            <PWAInstallButton />
          </div>
        </div>
        <div className="border-t border-slate-200 dark:border-slate-800">
          <div className="max-w-[1240px] w-full mx-auto px-6 md:px-10 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span>© {new Date().getFullYear()} SmartDesk AI. All rights reserved.</span>
            <span>Encrypted Personal Office & Executive Suite</span>
          </div>
        </div>
      </footer>

      {/* Mobile App Bottom Action Bar */}
      <nav
        aria-label="Mobile quick actions"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-4 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))]"
      >
        <div className="flex items-center justify-between gap-2.5 max-w-md mx-auto">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onSignIn}
            disabled={loading}
            className="flex-1 py-2.5 px-4 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-center whitespace-nowrap disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Sign in with Google'}
          </button>
        </div>
      </nav>
      <OfflineBanner />
    </div>
  );
}
