import { useState } from 'react';
import {
  Cpu,
  Server,
  Download,
  CheckCircle2,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import { AiEngineMode, DeploymentRegion, UserProfile } from '../types/smartdesk';
import { testLocalModelEndpoint } from '../lib/aiClient';
import { updateAiDeploymentSettings } from '../lib/firestoreStore';

interface AiDeploymentViewProps {
  uid: string;
  profile: UserProfile;
  onProfileUpdated: (updated: UserProfile) => void;
}

export function AiDeploymentView({
  uid,
  profile,
  onProfileUpdated,
}: AiDeploymentViewProps) {
  const [aiMode, setAiMode] = useState<AiEngineMode>(profile.aiMode);
  const [localEndpoint, setLocalEndpoint] = useState(profile.localEndpoint);
  const [localModel, setLocalModel] = useState(profile.localModel);
  const [deploymentRegion, setDeploymentRegion] = useState<DeploymentRegion>(
    profile.deploymentRegion
  );

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    reachable: boolean;
    models: string[];
    detail: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleTestLocal = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testLocalModelEndpoint(localEndpoint);
    setTestResult(res);
    if (res.reachable && res.models.length > 0 && !res.models.includes(localModel)) {
      setLocalModel(res.models[0]);
    }
    setTesting(false);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    try {
      await updateAiDeploymentSettings(uid, {
        aiMode,
        localEndpoint: localEndpoint.trim() || 'http://localhost:11434',
        localModel: localModel.trim() || 'llama3.3:70b',
        deploymentRegion,
      });
      onProfileUpdated({
        ...profile,
        aiMode,
        localEndpoint: localEndpoint.trim() || 'http://localhost:11434',
        localModel: localModel.trim() || 'llama3.3:70b',
        deploymentRegion,
      });
      setSavedMsg('AI routing and enterprise deployment profile saved.');
    } finally {
      setSaving(false);
    }
  };

  const enterpriseManifest = `services:
  smartdesk-web:
    image: ghcr.io/smartdesk-ai/enterprise-workspace:latest
    ports:
      - "3000:3000"
    environment:
      NODE_ENV: production
      DEPLOYMENT_REGION: ${deploymentRegion}
      AI_ENGINE_MODE: ${aiMode}
      LOCAL_LLM_BASE_URL: http://ollama-private:11434
      ZERO_KNOWLEDGE_VAULT: enforced
    networks:
      - private_vpc

  ollama-private:
    image: ollama/ollama:latest
    volumes:
      - ollama_models:/root/.ollama
    environment:
      OLLAMA_ORIGINS: "https://smartdesk.internal"
    networks:
      - private_vpc

volumes:
  ollama_models:

networks:
  private_vpc:
    internal: true
`;

  const handleDownloadManifest = () => {
    const blob = new Blob([enterpriseManifest], { type: 'text/yaml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smartdesk-enterprise-${deploymentRegion}.yml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Local AI & Enterprise Private Deployment
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Choose between SmartDesk Cloud AI and local Ollama/LM Studio models, and export private VPC deployment manifests
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSaveSettings}
          className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 md:p-6 space-y-5"
        >
          <div className="flex items-center gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <Cpu className="w-4 h-4 text-blue-600" />
            <h2 className="text-sm font-semibold">AI Inference Routing</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setAiMode('cloud_gemini')}
              className={`text-left p-4 rounded-xl border transition-colors ${
                aiMode === 'cloud_gemini'
                  ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                SmartDesk Cloud AI
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Server-side Gemini reasoning with multimodal PDF and image analysis.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setAiMode('local_ollama')}
              className={`text-left p-4 rounded-xl border transition-colors ${
                aiMode === 'local_ollama'
                  ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                Local AI Model
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Route text inference directly from your browser to Ollama, LM Studio, or vLLM.
              </p>
            </button>
          </div>

          <div className="space-y-3 pt-1">
            <div>
              <label className="block text-xs font-medium mb-1">
                Local Model Endpoint (Ollama / OpenAI-Compatible)
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={localEndpoint}
                  onChange={(e) => setLocalEndpoint(e.target.value)}
                  placeholder="http://localhost:11434"
                  className="flex-1 px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
                />
                <button
                  type="button"
                  onClick={handleTestLocal}
                  disabled={testing}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${testing ? 'animate-spin' : ''}`} />
                  <span>Test Endpoint</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Local Model Tag</label>
              <input
                type="text"
                value={localModel}
                onChange={(e) => setLocalModel(e.target.value)}
                placeholder="llama3.3:70b"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
              />
            </div>

            {testResult && (
              <div
                className={`p-3 rounded-lg border text-xs ${
                  testResult.reachable
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                    : 'border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                }`}
              >
                <p>{testResult.detail}</p>
                {testResult.models.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {testResult.models.slice(0, 6).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setLocalModel(m)}
                        className="px-2 py-0.5 text-[11px] font-mono rounded bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800"
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium mb-1">
                Enterprise Data Residency & Topology
              </label>
              <select
                value={deploymentRegion}
                onChange={(e) => setDeploymentRegion(e.target.value as DeploymentRegion)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value="us-east">US-East Dedicated Cloud VPC</option>
                <option value="eu-frankfurt">EU-Frankfurt GDPR Sovereign VPC</option>
                <option value="on-premise">On-Premise Air-Gapped Cluster</option>
              </select>
            </div>
          </div>

          {savedMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 px-4 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white disabled:opacity-50"
          >
            {saving ? 'Saving Configuration...' : 'Save AI & Deployment Settings'}
          </button>
        </form>

        {/* Enterprise Private Deployment Manifest */}
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 md:p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-semibold">Enterprise Private Deployment Blueprint</h2>
            </div>
            <button
              type="button"
              onClick={handleDownloadManifest}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export YAML</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Zero-Knowledge Note Vault</span>
              </div>
              <p className="text-slate-500 dark:text-slate-400">
                Client-side AES-256-GCM encryption ensures plaintext never traverses network storage.
              </p>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <Server className="w-3.5 h-3.5 text-blue-600" />
                <span>Air-Gapped Internal Network</span>
              </div>
              <p className="text-slate-500 dark:text-slate-400">
                Configured for <span className="font-mono">{deploymentRegion}</span> with internal Ollama network isolation.
              </p>
            </div>
          </div>

          <pre className="p-4 rounded-lg bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto leading-relaxed border border-slate-800">
            {enterpriseManifest}
          </pre>
        </section>
      </div>
    </div>
  );
}
