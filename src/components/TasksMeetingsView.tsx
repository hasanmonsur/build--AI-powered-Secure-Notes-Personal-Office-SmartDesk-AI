import { useState } from 'react';
import {
  Plus,
  Calendar,
  CheckSquare,
  Trash2,
  RefreshCw,
  Clock,
  MapPin,
  Download,
} from 'lucide-react';
import { ExecutiveMeeting, ExecutiveTask } from '../types/smartdesk';
import {
  createMeeting,
  createTask,
  deleteMeeting,
  deleteTask,
  updateMeetingStatus,
  updateTaskStatus,
} from '../lib/firestoreStore';
import {
  CALENDAR_EVENTS_SCOPE,
  createGoogleCalendarEvent,
  createGoogleTask,
  deleteGoogleTask,
  fetchGoogleTaskLists,
  fetchGoogleTasks,
  fetchUpcomingCalendarEvents,
  GoogleCalendarEventItem,
  GoogleTaskItem,
  GoogleTaskListItem,
  hasWorkspaceScope,
  isInsufficientScopeError,
  TASKS_READONLY_SCOPE,
  TASKS_SCOPE,
  updateGoogleTaskStatus,
} from '../lib/workspaceApi';
import { ConfirmDialog } from './ConfirmDialog';

interface TasksMeetingsViewProps {
  uid: string;
  accessToken: string | null;
  grantedScopes: string[];
  tasks: ExecutiveTask[];
  meetings: ExecutiveMeeting[];
  onTasksChanged: () => Promise<void>;
  onMeetingsChanged: () => Promise<void>;
  onReconnectGoogle: () => Promise<{
    accessToken: string | null;
    grantedScopes: string[];
  }>;
}

export function TasksMeetingsView({
  uid,
  accessToken,
  grantedScopes,
  tasks,
  meetings,
  onTasksChanged,
  onMeetingsChanged,
  onReconnectGoogle,
}: TasksMeetingsViewProps) {
  const [taskFilter, setTaskFilter] = useState<'all' | 'todo' | 'in_progress' | 'done'>('all');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskCategory, setTaskCategory] = useState<'business' | 'personal'>('business');
  const [taskPriority, setTaskPriority] = useState<'high' | 'medium' | 'low'>('medium');
  const [taskDue, setTaskDue] = useState('');

  const [syncTaskToGoogle, setSyncTaskToGoogle] = useState(false);
  const [taskLists, setTaskLists] = useState<GoogleTaskListItem[]>([]);
  const [selectedTaskListId, setSelectedTaskListId] = useState('@default');
  const [googleTasks, setGoogleTasks] = useState<GoogleTaskItem[]>([]);
  const [syncingTasks, setSyncingTasks] = useState(false);

  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingStart, setMeetingStart] = useState('');
  const [meetingEnd, setMeetingEnd] = useState('');
  const [meetingLocation, setMeetingLocation] = useState('');
  const [meetingAgenda, setMeetingAgenda] = useState('');
  const [syncToGoogle, setSyncToGoogle] = useState(false);

  const [calendarEvents, setCalendarEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [syncingCal, setSyncingCal] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [confirmCalCreate, setConfirmCalCreate] = useState<{
    title: string;
    startTime: string;
    endTime: string;
    location: string;
    agenda: string;
  } | null>(null);
  const [creatingCal, setCreatingCal] = useState(false);

  const [confirmGoogleTaskCreate, setConfirmGoogleTaskCreate] = useState<{
    title: string;
    category: 'business' | 'personal';
    priority: 'high' | 'medium' | 'low';
    dueDate: string;
    taskListId: string;
  } | null>(null);
  const [creatingGoogleTask, setCreatingGoogleTask] = useState(false);

  const [toggleGoogleTaskTarget, setToggleGoogleTaskTarget] = useState<GoogleTaskItem | null>(null);
  const [updatingGoogleTask, setUpdatingGoogleTask] = useState(false);

  const [deleteGoogleTaskTarget, setDeleteGoogleTaskTarget] = useState<GoogleTaskItem | null>(null);
  const [deletingGoogleTask, setDeletingGoogleTask] = useState(false);

  const [deleteTaskTarget, setDeleteTaskTarget] = useState<ExecutiveTask | null>(null);
  const [deleteMeetingTarget, setDeleteMeetingTarget] = useState<ExecutiveMeeting | null>(null);

  const hasCalendarScope = hasWorkspaceScope(grantedScopes, CALENDAR_EVENTS_SCOPE);
  const hasTasksReadScope = hasWorkspaceScope(grantedScopes, TASKS_READONLY_SCOPE);
  const hasTasksWriteScope = hasWorkspaceScope(grantedScopes, TASKS_SCOPE);

  const ensureTasksAuth = async (requireWrite = false): Promise<string | null> => {
    setError(null);
    const neededScope = requireWrite ? TASKS_SCOPE : TASKS_READONLY_SCOPE;
    const hasNeeded = requireWrite ? hasTasksWriteScope : hasTasksReadScope;
    if (accessToken && (grantedScopes.length === 0 || hasNeeded)) {
      return accessToken;
    }
    try {
      const res = await onReconnectGoogle();
      if (!res.accessToken) {
        setError('Google did not return an access token. Please try authorizing again.');
        return null;
      }
      if (
        res.grantedScopes.length > 0 &&
        !hasWorkspaceScope(res.grantedScopes, neededScope)
      ) {
        setError(
          'Google Tasks permission was not granted. In the Google popup, please check the Google Tasks permission boxes before continuing.'
        );
        return null;
      }
      return res.accessToken;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Tasks authorization failed.');
      return null;
    }
  };

  const loadGoogleTasksForList = async (tokenToUse: string, listId: string) => {
    const items = await fetchGoogleTasks(tokenToUse, listId, 40);
    setGoogleTasks(items);
    return items;
  };

  const handleSyncGoogleTasks = async () => {
    setError(null);
    const tokenToUse = await ensureTasksAuth(false);
    if (!tokenToUse) return;
    setSyncingTasks(true);
    try {
      const lists = await fetchGoogleTaskLists(tokenToUse);
      setTaskLists(lists);
      const activeListId =
        lists.some((l) => l.id === selectedTaskListId)
          ? selectedTaskListId
          : (lists[0]?.id ?? '@default');
      setSelectedTaskListId(activeListId);
      const items = await loadGoogleTasksForList(tokenToUse, activeListId);
      setStatusMsg(`Loaded ${items.length} task(s) from Google Tasks.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Tasks sync failed.');
    } finally {
      setSyncingTasks(false);
    }
  };

  const handleChangeTaskList = async (newListId: string) => {
    setSelectedTaskListId(newListId);
    const tokenToUse = await ensureTasksAuth(false);
    if (!tokenToUse) return;
    setSyncingTasks(true);
    try {
      const items = await loadGoogleTasksForList(tokenToUse, newListId);
      setStatusMsg(`Loaded ${items.length} task(s) from selected Google Task list.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to switch Google Task list.');
    } finally {
      setSyncingTasks(false);
    }
  };

  const persistSmartDeskTask = async (params: {
    title: string;
    category: 'business' | 'personal';
    priority: 'high' | 'medium' | 'low';
    dueDate: string;
    notes?: string;
    source?: ExecutiveTask['source'];
  }) => {
    await createTask(uid, {
      title: params.title,
      notes: params.notes ?? '',
      category: params.category,
      priority: params.priority,
      status: 'todo',
      dueDate: params.dueDate,
      source: params.source ?? 'manual',
    });
    await onTasksChanged();
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setError(null);
    if (syncTaskToGoogle) {
      const tokenToUse = await ensureTasksAuth(true);
      if (!tokenToUse) return;
      setConfirmGoogleTaskCreate({
        title: taskTitle.trim(),
        category: taskCategory,
        priority: taskPriority,
        dueDate: taskDue,
        taskListId: selectedTaskListId || '@default',
      });
      return;
    }
    try {
      await persistSmartDeskTask({
        title: taskTitle.trim(),
        category: taskCategory,
        priority: taskPriority,
        dueDate: taskDue,
      });
      setTaskTitle('');
      setTaskDue('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create task.');
    }
  };

  const ensureCalendarAuth = async (): Promise<string | null> => {
    setError(null);
    if (accessToken && (grantedScopes.length === 0 || hasCalendarScope)) {
      return accessToken;
    }
    try {
      const res = await onReconnectGoogle();
      if (!res.accessToken) {
        setError('Google did not return an access token. Please try authorizing again.');
        return null;
      }
      if (
        res.grantedScopes.length > 0 &&
        !hasWorkspaceScope(res.grantedScopes, CALENDAR_EVENTS_SCOPE)
      ) {
        setError(
          'Google Calendar permission was not granted. In the Google popup, please check the Calendar & Gmail permission boxes before continuing.'
        );
        return null;
      }
      return res.accessToken;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google Calendar authorization failed.');
      return null;
    }
  };

  const handleSyncCalendar = async () => {
    setError(null);
    const tokenToUse = await ensureCalendarAuth();
    if (!tokenToUse) return;
    setSyncingCal(true);
    try {
      const events = await fetchUpcomingCalendarEvents(tokenToUse, 12);
      setCalendarEvents(events);
      setStatusMsg(`Loaded ${events.length} upcoming Google Calendar event(s).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Calendar sync failed.');
    } finally {
      setSyncingCal(false);
    }
  };

  const handleCreateMeetingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meetingTitle.trim() || !meetingStart || !meetingEnd) return;

    if (syncToGoogle) {
      const tokenToUse = await ensureCalendarAuth();
      if (!tokenToUse) return;
      setConfirmCalCreate({
        title: meetingTitle.trim(),
        startTime: meetingStart,
        endTime: meetingEnd,
        location: meetingLocation.trim(),
        agenda: meetingAgenda.trim(),
      });
      return;
    }

    await persistMeeting(undefined);
  };

  const persistMeeting = async (externalCalendarId?: string) => {
    setError(null);
    try {
      await createMeeting(uid, {
        title: meetingTitle.trim(),
        startTime: meetingStart,
        endTime: meetingEnd,
        location: meetingLocation.trim(),
        agenda: meetingAgenda.trim(),
        status: 'scheduled',
        externalCalendarId,
      });
      setMeetingTitle('');
      setMeetingStart('');
      setMeetingEnd('');
      setMeetingLocation('');
      setMeetingAgenda('');
      await onMeetingsChanged();
      setStatusMsg(
        externalCalendarId
          ? 'Meeting created in Google Calendar and saved to SmartDesk.'
          : 'Meeting saved to SmartDesk schedule.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save meeting.');
    }
  };

  const visibleTasks = tasks.filter((t) => {
    if (t.status === 'archived') return false;
    if (taskFilter === 'all') return true;
    return t.status === taskFilter;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Tasks & Executive Meetings
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Action tracking with Google Tasks and Google Calendar synchronization
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleSyncGoogleTasks}
            disabled={syncingTasks}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingTasks ? 'animate-spin' : ''}`} />
            <span>
              {!accessToken
                ? 'Connect Google Tasks'
                : grantedScopes.length > 0 && !hasTasksReadScope
                  ? 'Grant Tasks Permission'
                  : 'Sync Google Tasks'}
            </span>
          </button>
          <button
            type="button"
            onClick={handleSyncCalendar}
            disabled={syncingCal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingCal ? 'animate-spin' : ''}`} />
            <span>
              {!accessToken
                ? 'Connect Calendar'
                : grantedScopes.length > 0 && !hasCalendarScope
                  ? 'Grant Calendar Permission'
                  : 'Sync Google Calendar'}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/50 text-xs text-red-700 dark:text-red-300 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="font-medium">{error}</p>
            {(isInsufficientScopeError(error) || /permission|scope/i.test(error)) && (
              <p className="text-[11px] opacity-90">
                Please grant Google Tasks, Calendar, and Gmail scopes by selecting all permission checkboxes in the Google consent screen.
              </p>
            )}
          </div>
          {(isInsufficientScopeError(error) || /permission|scope/i.test(error)) && (
            <button
              type="button"
              onClick={async () => {
                setError(null);
                try {
                  const res = await onReconnectGoogle();
                  if (!res.accessToken) return;
                  setStatusMsg('Google Workspace permissions updated. Click Sync to refresh your data.');
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : 'Google Workspace authorization failed.'
                  );
                }
              }}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-red-700 hover:bg-red-800 text-white whitespace-nowrap shrink-0"
            >
              Grant Google Permissions
            </button>
          )}
        </div>
      )}
      {statusMsg && (
        <div className="p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-xs text-emerald-700 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Tasks Column */}
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-semibold">Action Tasks</h2>
            </div>
            <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-950 rounded-lg">
              {(['all', 'todo', 'in_progress', 'done'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setTaskFilter(st)}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                    taskFilter === st
                      ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {st === 'in_progress' ? 'Active' : st.charAt(0).toUpperCase() + st.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleCreateTask} className="space-y-2.5">
            <input
              type="text"
              required
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="New executive task or deliverable..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <div className="grid grid-cols-3 gap-2">
              <select
                value={taskCategory}
                onChange={(e) => setTaskCategory(e.target.value as 'business' | 'personal')}
                className="px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value="business">Business</option>
                <option value="personal">Personal</option>
              </select>
              <select
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as 'high' | 'medium' | 'low')}
                className="px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                <option value="high">High Priority</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
              <input
                type="date"
                value={taskDue}
                onChange={(e) => setTaskDue(e.target.value)}
                className="px-2.5 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={syncTaskToGoogle}
                onChange={(e) => setSyncTaskToGoogle(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700"
              />
              <span>Also create in Google Tasks</span>
            </label>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Task</span>
            </button>
          </form>

          {/* Synced Google Tasks Panel */}
          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Google Tasks
                </h3>
                <span className="text-xs text-slate-400 tabular-nums">
                  · {googleTasks.length} synced
                </span>
              </div>
              {taskLists.length > 0 && (
                <select
                  value={selectedTaskListId}
                  onChange={(e) => handleChangeTaskList(e.target.value)}
                  className="px-2.5 py-1 text-[11px] rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  aria-label="Select Google Task list"
                >
                  {taskLists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.title}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {googleTasks.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                Click Sync Google Tasks above to view and manage your Google Tasks lists.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[240px] overflow-y-auto">
                {googleTasks.map((gt) => (
                  <div key={gt.id} className="py-2.5 flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={gt.status === 'completed'}
                        onChange={() => setToggleGoogleTaskTarget(gt)}
                        className="mt-1 rounded border-slate-300 dark:border-slate-700 text-blue-700"
                        aria-label={`Toggle Google Task ${gt.title}`}
                      />
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-medium ${
                            gt.status === 'completed'
                              ? 'line-through text-slate-400'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {gt.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          Google Tasks · {gt.status === 'completed' ? 'Completed' : 'Needs action'}
                          {gt.due ? ` · Due ${gt.due.slice(0, 10)}` : ''}
                        </p>
                        {gt.notes && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                            {gt.notes}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await persistSmartDeskTask({
                            title: gt.title,
                            notes: gt.notes,
                            category: 'business',
                            priority: 'medium',
                            dueDate: gt.due ? gt.due.slice(0, 10) : '',
                            source: 'manual',
                          });
                          setStatusMsg(`Imported "${gt.title}" into SmartDesk tasks.`);
                        }}
                        className="p-1.5 rounded text-slate-400 hover:text-blue-600"
                        title="Import to SmartDesk tasks"
                        aria-label={`Import ${gt.title} to SmartDesk`}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteGoogleTaskTarget(gt)}
                        className="p-1.5 rounded text-slate-400 hover:text-red-600"
                        aria-label={`Delete Google Task ${gt.title}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-[340px] overflow-y-auto">
            {visibleTasks.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                No SmartDesk tasks in this view.
              </p>
            ) : (
              visibleTasks.map((task) => (
                <div key={task.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={task.status === 'done'}
                      onChange={async () => {
                        await updateTaskStatus(
                          uid,
                          task.id,
                          task.status === 'done' ? 'todo' : 'done'
                        );
                        await onTasksChanged();
                      }}
                      className="mt-1 rounded border-slate-300 dark:border-slate-700 text-blue-700"
                    />
                    <div className="min-w-0">
                      <p
                        className={`text-sm font-medium ${
                          task.status === 'done'
                            ? 'line-through text-slate-400'
                            : 'text-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {task.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {task.category} · {task.priority} · {task.source}
                        {task.dueDate ? ` · Due ${task.dueDate}` : ''}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteTaskTarget(task)}
                    className="p-1.5 rounded text-slate-400 hover:text-red-600"
                    aria-label={`Delete task ${task.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Meetings Column */}
        <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-blue-600" />
              <h2 className="text-sm font-semibold">Meetings & Calendar</h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {meetings.length} internal · {calendarEvents.length} Google
            </span>
          </div>

          <form onSubmit={handleCreateMeetingSubmit} className="space-y-2.5">
            <input
              type="text"
              required
              value={meetingTitle}
              onChange={(e) => setMeetingTitle(e.target.value)}
              placeholder="Meeting title (e.g. Q1 Board Strategy Review)"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Start</label>
                <input
                  type="datetime-local"
                  required
                  value={meetingStart}
                  onChange={(e) => setMeetingStart(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">End</label>
                <input
                  type="datetime-local"
                  required
                  value={meetingEnd}
                  onChange={(e) => setMeetingEnd(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 font-mono"
                />
              </div>
            </div>
            <input
              type="text"
              value={meetingLocation}
              onChange={(e) => setMeetingLocation(e.target.value)}
              placeholder="Location or video link"
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <textarea
              rows={2}
              value={meetingAgenda}
              onChange={(e) => setMeetingAgenda(e.target.value)}
              placeholder="Meeting agenda / briefing notes..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={syncToGoogle}
                onChange={(e) => setSyncToGoogle(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700"
              />
              <span>Also create event on my Google Calendar</span>
            </label>
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-lg bg-blue-700 hover:bg-blue-800 text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Schedule Meeting</span>
            </button>
          </form>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[380px] overflow-y-auto">
            {calendarEvents.map((ev) => (
              <div key={ev.id} className="py-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {ev.summary}
                  </p>
                  <span className="text-[11px] font-medium text-blue-700 dark:text-blue-400 shrink-0">
                    Google Calendar
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums flex items-center gap-1.5">
                  <Clock className="w-3 h-3 shrink-0" />
                  <span>{ev.start ? new Date(ev.start).toLocaleString() : 'All day'}</span>
                </p>
                {ev.location && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span>{ev.location}</span>
                  </p>
                )}
              </div>
            ))}

            {meetings.map((m) => (
              <div key={m.id} className="py-3 flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                    {m.title}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {m.startTime} · {m.status}
                  </p>
                  {m.agenda && (
                    <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                      {m.agenda}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {m.status === 'scheduled' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await updateMeetingStatus(uid, m.id, 'completed');
                        await onMeetingsChanged();
                      }}
                      className="px-2 py-1 text-[11px] font-medium rounded border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      Complete
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteMeetingTarget(m)}
                    className="p-1.5 rounded text-slate-400 hover:text-red-600"
                    aria-label={`Delete meeting ${m.title}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(confirmCalCreate)}
        title="Confirm Google Calendar Event Creation"
        description="This will add a new event directly to your primary Google Calendar."
        details={
          confirmCalCreate
            ? [
                `Event: ${confirmCalCreate.title}`,
                `Start: ${confirmCalCreate.startTime}`,
                `End: ${confirmCalCreate.endTime}`,
                confirmCalCreate.location ? `Location: ${confirmCalCreate.location}` : '',
              ].filter(Boolean)
            : undefined
        }
        confirmLabel="Create Calendar Event"
        busy={creatingCal}
        onCancel={() => setConfirmCalCreate(null)}
        onConfirm={async () => {
          if (!confirmCalCreate) return;
          setCreatingCal(true);
          try {
            const tokenToUse = await ensureCalendarAuth();
            if (!tokenToUse) {
              setConfirmCalCreate(null);
              return;
            }
            const created = await createGoogleCalendarEvent(tokenToUse, {
              summary: confirmCalCreate.title,
              startIso: confirmCalCreate.startTime,
              endIso: confirmCalCreate.endTime,
              location: confirmCalCreate.location,
              description: confirmCalCreate.agenda,
            });
            setConfirmCalCreate(null);
            await persistMeeting(created.id);
            const events = await fetchUpcomingCalendarEvents(tokenToUse, 12);
            setCalendarEvents(events);
          } catch (err) {
            setConfirmCalCreate(null);
            setError(err instanceof Error ? err.message : 'Failed to create Google Calendar event.');
          } finally {
            setCreatingCal(false);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmGoogleTaskCreate)}
        title="Confirm Google Task Creation"
        description="This will create a new task in your Google Tasks list and save it to SmartDesk."
        details={
          confirmGoogleTaskCreate
            ? [
                `Task: ${confirmGoogleTaskCreate.title}`,
                `List: ${
                  taskLists.find((l) => l.id === confirmGoogleTaskCreate.taskListId)?.title ||
                  'Default List'
                }`,
                confirmGoogleTaskCreate.dueDate
                  ? `Due: ${confirmGoogleTaskCreate.dueDate}`
                  : 'No due date',
              ]
            : undefined
        }
        confirmLabel="Create Google Task"
        busy={creatingGoogleTask}
        onCancel={() => setConfirmGoogleTaskCreate(null)}
        onConfirm={async () => {
          if (!confirmGoogleTaskCreate) return;
          setCreatingGoogleTask(true);
          try {
            const tokenToUse = await ensureTasksAuth(true);
            if (!tokenToUse) {
              setConfirmGoogleTaskCreate(null);
              return;
            }
            await createGoogleTask(tokenToUse, confirmGoogleTaskCreate.taskListId, {
              title: confirmGoogleTaskCreate.title,
              dueDate: confirmGoogleTaskCreate.dueDate || undefined,
            });
            await persistSmartDeskTask({
              title: confirmGoogleTaskCreate.title,
              category: confirmGoogleTaskCreate.category,
              priority: confirmGoogleTaskCreate.priority,
              dueDate: confirmGoogleTaskCreate.dueDate,
            });
            setConfirmGoogleTaskCreate(null);
            setTaskTitle('');
            setTaskDue('');
            await loadGoogleTasksForList(tokenToUse, confirmGoogleTaskCreate.taskListId);
            setStatusMsg('Task created in Google Tasks and saved to SmartDesk.');
          } catch (err) {
            setConfirmGoogleTaskCreate(null);
            setError(err instanceof Error ? err.message : 'Failed to create Google Task.');
          } finally {
            setCreatingGoogleTask(false);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(toggleGoogleTaskTarget)}
        title="Confirm Google Task Update"
        description={
          toggleGoogleTaskTarget?.status === 'completed'
            ? 'Reopen this task in Google Tasks?'
            : 'Mark this task as completed in Google Tasks?'
        }
        details={toggleGoogleTaskTarget ? [toggleGoogleTaskTarget.title] : undefined}
        confirmLabel={
          toggleGoogleTaskTarget?.status === 'completed' ? 'Reopen Task' : 'Mark Completed'
        }
        busy={updatingGoogleTask}
        onCancel={() => setToggleGoogleTaskTarget(null)}
        onConfirm={async () => {
          if (!toggleGoogleTaskTarget) return;
          setUpdatingGoogleTask(true);
          try {
            const tokenToUse = await ensureTasksAuth(true);
            if (!tokenToUse) {
              setToggleGoogleTaskTarget(null);
              return;
            }
            const nextStatus =
              toggleGoogleTaskTarget.status === 'completed' ? 'needsAction' : 'completed';
            await updateGoogleTaskStatus(
              tokenToUse,
              toggleGoogleTaskTarget.taskListId,
              toggleGoogleTaskTarget.id,
              nextStatus
            );
            const listId = toggleGoogleTaskTarget.taskListId;
            setToggleGoogleTaskTarget(null);
            await loadGoogleTasksForList(tokenToUse, listId);
            setStatusMsg(`Updated Google Task status to ${nextStatus}.`);
          } catch (err) {
            setToggleGoogleTaskTarget(null);
            setError(err instanceof Error ? err.message : 'Failed to update Google Task.');
          } finally {
            setUpdatingGoogleTask(false);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteGoogleTaskTarget)}
        title="Delete Google Task"
        description="Permanently delete this task from your Google Tasks account?"
        details={deleteGoogleTaskTarget ? [deleteGoogleTaskTarget.title] : undefined}
        confirmLabel="Delete from Google Tasks"
        danger
        busy={deletingGoogleTask}
        onCancel={() => setDeleteGoogleTaskTarget(null)}
        onConfirm={async () => {
          if (!deleteGoogleTaskTarget) return;
          setDeletingGoogleTask(true);
          try {
            const tokenToUse = await ensureTasksAuth(true);
            if (!tokenToUse) {
              setDeleteGoogleTaskTarget(null);
              return;
            }
            await deleteGoogleTask(
              tokenToUse,
              deleteGoogleTaskTarget.taskListId,
              deleteGoogleTaskTarget.id
            );
            const listId = deleteGoogleTaskTarget.taskListId;
            setDeleteGoogleTaskTarget(null);
            await loadGoogleTasksForList(tokenToUse, listId);
            setStatusMsg('Deleted task from Google Tasks.');
          } catch (err) {
            setDeleteGoogleTaskTarget(null);
            setError(err instanceof Error ? err.message : 'Failed to delete Google Task.');
          } finally {
            setDeletingGoogleTask(false);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTaskTarget)}
        title="Delete Task"
        description="Permanently delete this task from your workspace?"
        details={deleteTaskTarget ? [deleteTaskTarget.title] : undefined}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTaskTarget(null)}
        onConfirm={async () => {
          if (!deleteTaskTarget) return;
          await deleteTask(uid, deleteTaskTarget.id);
          setDeleteTaskTarget(null);
          await onTasksChanged();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteMeetingTarget)}
        title="Delete Meeting"
        description="Remove this meeting record from your SmartDesk schedule?"
        details={deleteMeetingTarget ? [deleteMeetingTarget.title] : undefined}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteMeetingTarget(null)}
        onConfirm={async () => {
          if (!deleteMeetingTarget) return;
          await deleteMeeting(uid, deleteMeetingTarget.id);
          setDeleteMeetingTarget(null);
          await onMeetingsChanged();
        }}
      />
    </div>
  );
}
