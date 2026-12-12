export type WorkspaceSection =
  | 'overview'
  | 'notes'
  | 'inbox'
  | 'tasks_meetings'
  | 'scheduled'
  | 'documents'
  | 'knowledge'
  | 'ai_deployment';

export type AiEngineMode = 'cloud_gemini' | 'local_ollama';
export type DeploymentRegion = 'us-east' | 'eu-frankfurt' | 'on-premise';

export interface UserProfile {
  uid: string;
  displayName: string;
  roleTitle: string;
  organization: string;
  vaultSalt?: string;
  vaultVerifier?: string;
  aiMode: AiEngineMode;
  localEndpoint: string;
  localModel: string;
  deploymentRegion: DeploymentRegion;
}

export interface EncryptedNoteRecord {
  id: string;
  ownerId: string;
  category: 'personal' | 'business';
  sensitivity: 'standard' | 'confidential' | 'restricted';
  titlePreview: string;
  ciphertext: string;
  iv: string;
  salt: string;
  pinned: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DecryptedNote {
  id: string;
  category: 'personal' | 'business';
  sensitivity: 'standard' | 'confidential' | 'restricted';
  title: string;
  body: string;
  tags: string[];
  pinned: boolean;
  updatedAtMs: number;
}

export interface ExecutiveTask {
  id: string;
  ownerId: string;
  title: string;
  notes: string;
  category: 'personal' | 'business';
  priority: 'high' | 'medium' | 'low';
  status: 'todo' | 'in_progress' | 'done' | 'archived';
  dueDate: string;
  source: 'manual' | 'email' | 'meeting' | 'document';
  updatedAtMs: number;
}

export interface ExecutiveMeeting {
  id: string;
  ownerId: string;
  title: string;
  startTime: string;
  endTime: string;
  location: string;
  agenda: string;
  status: 'scheduled' | 'completed' | 'cancelled';
  externalCalendarId?: string;
  updatedAtMs: number;
}

export interface ScheduledMessage {
  id: string;
  ownerId: string;
  channel: 'gmail' | 'corporate_mail' | 'executive_memo';
  recipient: string;
  subject: string;
  body: string;
  scheduledFor: string;
  status: 'scheduled' | 'sent' | 'cancelled';
  updatedAtMs: number;
}

export interface KnowledgeEntry {
  id: string;
  ownerId: string;
  title: string;
  category: 'strategy' | 'legal' | 'finance' | 'operations' | 'personal' | 'document_analysis';
  summary: string;
  content: string;
  sourceFilename?: string;
  updatedAtMs: number;
}

export interface EmailConnector {
  id: string;
  ownerId: string;
  provider: 'imap_smtp' | 'exchange' | 'proton_bridge' | 'custom_relay';
  label: string;
  emailAddress: string;
  host: string;
  port: number;
  useTls: boolean;
  status: 'configured' | 'paused';
}

export interface DailySummaryRecord {
  id: string;
  ownerId: string;
  dateKey: string;
  focusHeadline: string;
  summaryText: string;
  taskCount: number;
  meetingCount: number;
  emailCount: number;
  updatedAtMs: number;
}

export interface EmailMessageItem {
  id: string;
  source: 'gmail' | 'external';
  from: string;
  subject: string;
  date: string;
  snippet: string;
  body: string;
}

export interface EmailSummaryResult {
  summary: string;
  priority: 'urgent' | 'action_required' | 'fyi';
  keyDates: string[];
  actionItems: string[];
  suggestedReply: string;
}

export interface DocumentAnalysisResult {
  title: string;
  executiveSummary: string;
  category: 'strategy' | 'legal' | 'finance' | 'operations' | 'personal' | 'document_analysis';
  keyMetricsAndEntities: string[];
  riskFlags: string[];
  recommendedActions: string[];
}

export interface DailySummaryAIResult {
  focusHeadline: string;
  summaryText: string;
  criticalDecisions: string[];
  scheduleInsights: string[];
}

export interface KnowledgeQueryResult {
  answer: string;
  citedTitles: string[];
  followUpSuggestions: string[];
}
