import { useState } from 'react';
import {
  Sparkles,
  Lock,
  Unlock,
  CheckSquare,
  Calendar,
  Clock,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import {
  DailySummaryAIResult,
  DailySummaryRecord,
  EmailMessageItem,
  EncryptedNoteRecord,
  ExecutiveMeeting,
  ExecutiveTask,
  WorkspaceSection,
} from '../types/smartdesk';
import { AiEngineConfig, generateDailySummaryWithAI } from '../lib/aiClient';
import { saveDailySummary } from '../lib/firestoreStore';

interface OverviewViewProps {
  uid: string;
  displayName: string;
  notes: EncryptedNoteRecord[];
  vaultUnlocked: boolean;
  tasks: ExecutiveTask[];
  meetings: ExecutiveMeeting[];
  emails: EmailMessageItem[];
  scheduledCount: number;
  dailySummaries: DailySummaryRecord[];
  aiEngine: AiEngineConfig;
  onNavigate: (section: WorkspaceSection) => void;
  onDailySummarySaved: () => Promise<void>;
  onToggleTaskStatus: (task: ExecutiveTask) => Promise<void>;
}

export function OverviewView({
  uid,
  displayName,
  notes,
  vaultUnlocked,
  tasks,
  meetings,
  emails,
  scheduledCount,
  dailySummaries,
  aiEngine,
  onNavigate,
  onDailySummarySaved,
  onToggleTaskStatus,
}: OverviewViewProps) {
  const [generating, setGenerating] = useState(false);
  const [aiResult, setAiResult] = useState<DailySummaryAIResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);

  const openTasks = tasks.filter((t) => t.status !== 'done' && t.status !== 'archived');
  const urgentTasks = openTasks.filter((t) => t.priority === 'high');
  const upcomingMeetings = meetings.filter((m) => m.status === 'scheduled');
  const latestSaved =
    dailySummaries.find((d) => d.id === selectedHistoryId) ?? dailySummaries[0] ?? null;

  const handleGenerateBriefing = async () => {
    setGenerating(true);
    setError(null);
    try {
      const todayKey = new Date().toISOString().slice(0, 10);
      const result = await generateDailySummaryWithAI(aiEngine, {
        dateKey: todayKey,
        tasks: openTasks.map((t) => ({
          title: t.title,
          priority: t.priority,
          status: t.status,
          dueDate: t.dueDate,
        })),
        meetings: upcomingMeetings.map((m) => ({
          title: m.title,
          startTime: m.startTime,
          location: m.location,
        })),
        emails: emails.slice(0, 10).map((e) => ({
          subject: e.subject,
          from: e.from,
          snippet: e.snippet,
        })),
        noteCount: notes.length,
      });

      setAiResult(result);
      const fullSummary = [
        result.summaryText,
        '',
        ...(result.criticalDecisions.length > 0
          ? ['Critical Decisions:', ...result.criticalDecisions.map((d) => `- ${d}`), '']
          : []),
        ...(result.scheduleInsights.length > 0
          ? ['Schedule Insights:', ...result.scheduleInsights.map((s) => `- ${s}`)]
          : []),
      ]
        .join('\n')
        .trim();

      await saveDailySummary(uid, {
        dateKey: todayKey,
        focusHeadline: result.focusHeadline,
        summaryText: fullSummary,
        taskCount: openTasks.length,
        meetingCount: upcomingMeetings.length,
        emailCount: emails.length,
      });
      await onDailySummarySaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate daily briefing.');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Executive Overview · {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
            Good day, {displayName.split(' ')[0]}
          </h1>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('notes')}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
          >
            {vaultUnlocked ? (
              <Unlock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            )}
            <span>{vaultUnlocked ? 'Vault Unlocked' : 'Unlock Vault'}</span>
          </button>
          <button
            type="button"
            onClick={handleGenerateBriefing}
            disabled={generating}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-700 text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            {generating ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>{generating ? 'Synthesizing...' : 'Generate Daily Briefing'}</span>
          </button>
        </div>
      </div>

      {/* 4-Column Tabular KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('notes')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">Encrypted Notes</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold tabular-nums font-[family-name:var(--font-mono)]">
              {notes.length}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {vaultUnlocked ? 'Decrypted' : 'Sealed'}
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('tasks_meetings')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">Open Action Tasks</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold tabular-nums font-[family-name:var(--font-mono)]">
              {openTasks.length}
            </span>
            <span className="text-xs text-red-600 dark:text-red-400 tabular-nums">
              {urgentTasks.length} high priority
            </span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('tasks_meetings')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">Scheduled Meetings</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold tabular-nums font-[family-name:var(--font-mono)]">
              {upcomingMeetings.length}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">Upcoming</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('scheduled')}
          className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
        >
          <p className="text-xs text-slate-500 dark:text-slate-400">Scheduled Dispatches</p>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-2xl font-bold tabular-nums font-[family-name:var(--font-mono)]">
              {scheduledCount}
            </span>
            <span className="text-xs text-amber-600 dark:text-amber-400">Queued</span>
          </div>
        </button>
      </div>

      {/* Intelligent Daily Work Summary */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Intelligent Daily Work Summary
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Engine: {aiEngine.mode === 'local_ollama' ? `Local AI (${aiEngine.localModel})` : 'SmartDesk Cloud AI'} · Synthesizes tasks, calendar, and inbox signals
            </p>
          </div>
          {dailySummaries.length > 1 && (
            <select
              value={latestSaved?.id || ''}
              onChange={(e) => {
                setAiResult(null);
                setSelectedHistoryId(e.target.value);
              }}
              aria-label="Select archived daily summary"
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200"
            >
              {dailySummaries.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.dateKey} — {item.focusHeadline.slice(0, 38)}
                </option>
              ))}
            </select>
          )}
        </div>

        {error && (
          <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {aiResult ? (
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
              {aiResult.focusHeadline}
            </h3>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {aiResult.summaryText}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-3 border-t border-slate-200 dark:border-slate-800">
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Critical Decisions
                </h4>
                <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                  {aiResult.criticalDecisions.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="font-mono text-xs text-blue-700 dark:text-blue-400 mt-0.5 tabular-nums">
                        0{idx + 1}.
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Schedule Insights
                </h4>
                <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                  {aiResult.scheduleInsights.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="font-mono text-xs text-slate-400 mt-0.5 tabular-nums">
                        0{idx + 1}.
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : latestSaved ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              <span>{latestSaved.dateKey}</span>
              <span>/</span>
              <span>{latestSaved.taskCount} tasks</span>
              <span>/</span>
              <span>{latestSaved.meetingCount} meetings</span>
              <span>/</span>
              <span>{latestSaved.emailCount} emails</span>
            </div>
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
              {latestSaved.focusHeadline}
            </h3>
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
              {latestSaved.summaryText}
            </p>
          </div>
        ) : (
          <div className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-900 dark:text-white">
                No briefing generated for today yet.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add tasks, sync your Gmail/Calendar, or click Generate Daily Briefing to synthesize your executive day plan.
              </p>
            </div>
            <button
              type="button"
              onClick={handleGenerateBriefing}
              disabled={generating}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Run First Briefing
            </button>
          </div>
        )}
      </section>

      {/* Priority Tasks & Upcoming Meetings Split */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-slate-500" />
              <h2 className="text-sm font-semibold">Priority Action Queue</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tasks_meetings')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              <span>Manage Tasks</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {openTasks.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              No open tasks in your queue.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {openTasks.slice(0, 5).map((task) => (
                <div key={task.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <input
                      type="checkbox"
                      checked={task.status === 'done'}
                      onChange={() => onToggleTaskStatus(task)}
                      aria-label={`Mark ${task.title} complete`}
                      className="mt-1 rounded border-slate-300 dark:border-slate-700 text-blue-700 focus:ring-blue-600"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {task.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {task.category} · {task.priority} priority
                        {task.dueDate ? ` · Due ${task.dueDate}` : ''}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-slate-500" />
              <h2 className="text-sm font-semibold">Upcoming Meetings</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tasks_meetings')}
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
            >
              <span>Open Schedule</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {upcomingMeetings.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              No scheduled meetings yet. Sync Google Calendar or add a board briefing.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcomingMeetings.slice(0, 5).map((meeting) => (
                <div key={meeting.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {meeting.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mt-0.5 font-mono tabular-nums">
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>{meeting.startTime}</span>
                      {meeting.location && <span>· {meeting.location}</span>}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
