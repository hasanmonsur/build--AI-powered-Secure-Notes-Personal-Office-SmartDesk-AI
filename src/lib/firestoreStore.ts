import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DailySummaryRecord,
  EmailConnector,
  EncryptedNoteRecord,
  ExecutiveMeeting,
  ExecutiveTask,
  KnowledgeEntry,
  ScheduledMessage,
  UserProfile,
} from '../types/smartdesk';

function toMillis(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  return Date.now();
}

export async function ensureUserProfile(
  uid: string,
  displayName: string,
  email: string
): Promise<UserProfile> {
  const userPath = `users/${uid}`;
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const defaults: Omit<UserProfile, 'uid'> & { uid: string } = {
        uid,
        displayName: (displayName || 'Executive User').slice(0, 120),
        roleTitle: 'Executive Officer',
        organization: 'Private Workspace',
        aiMode: 'cloud_gemini',
        localEndpoint: 'http://localhost:11434',
        localModel: 'llama3.3:70b',
        deploymentRegion: 'us-east',
      };
      await setDoc(userRef, {
        ...defaults,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (email) {
        const privateRef = doc(db, 'users', uid, 'private', 'account');
        await setDoc(privateRef, {
          ownerId: uid,
          email: email.slice(0, 256),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return defaults;
    }
    const d = snap.data();
    return {
      uid: String(d.uid ?? uid),
      displayName: String(d.displayName ?? displayName ?? 'Executive User'),
      roleTitle: String(d.roleTitle ?? 'Executive Officer'),
      organization: String(d.organization ?? 'Private Workspace'),
      vaultSalt: typeof d.vaultSalt === 'string' ? d.vaultSalt : undefined,
      vaultVerifier: typeof d.vaultVerifier === 'string' ? d.vaultVerifier : undefined,
      aiMode: d.aiMode === 'local_ollama' ? 'local_ollama' : 'cloud_gemini',
      localEndpoint: String(d.localEndpoint ?? 'http://localhost:11434'),
      localModel: String(d.localModel ?? 'llama3.3:70b'),
      deploymentRegion:
        d.deploymentRegion === 'eu-frankfurt' || d.deploymentRegion === 'on-premise'
          ? d.deploymentRegion
          : 'us-east',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}

export async function saveVaultSetup(
  uid: string,
  vaultSalt: string,
  vaultVerifier: string
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      vaultSalt,
      vaultVerifier,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateAiDeploymentSettings(
  uid: string,
  settings: Pick<UserProfile, 'aiMode' | 'localEndpoint' | 'localModel' | 'deploymentRegion'>
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      aiMode: settings.aiMode,
      localEndpoint: settings.localEndpoint.slice(0, 256),
      localModel: settings.localModel.slice(0, 120),
      deploymentRegion: settings.deploymentRegion,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchNotes(uid: string): Promise<EncryptedNoteRecord[]> {
  const path = `users/${uid}/notes`;
  try {
    const q = query(
      collection(db, 'users', uid, 'notes'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        category: data.category === 'personal' ? 'personal' : 'business',
        sensitivity:
          data.sensitivity === 'restricted' || data.sensitivity === 'confidential'
            ? data.sensitivity
            : 'standard',
        titlePreview: String(data.titlePreview ?? 'Encrypted Note'),
        ciphertext: String(data.ciphertext ?? ''),
        iv: String(data.iv ?? ''),
        salt: String(data.salt ?? ''),
        pinned: Boolean(data.pinned),
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createEncryptedNote(
  uid: string,
  note: Omit<EncryptedNoteRecord, 'id' | 'ownerId' | 'createdAtMs' | 'updatedAtMs'>
): Promise<string> {
  const path = `users/${uid}/notes`;
  try {
    const ref = await addDoc(collection(db, 'users', uid, 'notes'), {
      ownerId: uid,
      category: note.category,
      sensitivity: note.sensitivity,
      titlePreview: note.titlePreview.slice(0, 160),
      ciphertext: note.ciphertext.slice(0, 120000),
      iv: note.iv.slice(0, 64),
      salt: note.salt.slice(0, 64),
      pinned: Boolean(note.pinned),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateEncryptedNote(
  uid: string,
  noteId: string,
  note: Omit<EncryptedNoteRecord, 'id' | 'ownerId' | 'createdAtMs' | 'updatedAtMs'>
): Promise<void> {
  const path = `users/${uid}/notes/${noteId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'notes', noteId), {
      category: note.category,
      sensitivity: note.sensitivity,
      titlePreview: note.titlePreview.slice(0, 160),
      ciphertext: note.ciphertext.slice(0, 120000),
      iv: note.iv.slice(0, 64),
      salt: note.salt.slice(0, 64),
      pinned: Boolean(note.pinned),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function toggleNotePin(uid: string, noteId: string, pinned: boolean): Promise<void> {
  const path = `users/${uid}/notes/${noteId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'notes', noteId), {
      pinned,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteEncryptedNote(uid: string, noteId: string): Promise<void> {
  const path = `users/${uid}/notes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'notes', noteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchTasks(uid: string): Promise<ExecutiveTask[]> {
  const path = `users/${uid}/tasks`;
  try {
    const q = query(
      collection(db, 'users', uid, 'tasks'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(60)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        title: String(data.title ?? ''),
        notes: String(data.notes ?? ''),
        category: data.category === 'personal' ? 'personal' : 'business',
        priority:
          data.priority === 'high' || data.priority === 'low' ? data.priority : 'medium',
        status:
          data.status === 'in_progress' || data.status === 'done' || data.status === 'archived'
            ? data.status
            : 'todo',
        dueDate: String(data.dueDate ?? ''),
        source:
          data.source === 'email' || data.source === 'meeting' || data.source === 'document'
            ? data.source
            : 'manual',
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createTask(
  uid: string,
  task: Omit<ExecutiveTask, 'id' | 'ownerId' | 'updatedAtMs'>
): Promise<string> {
  const path = `users/${uid}/tasks`;
  try {
    const ref = await addDoc(collection(db, 'users', uid, 'tasks'), {
      ownerId: uid,
      title: task.title.slice(0, 240),
      notes: task.notes.slice(0, 2000),
      category: task.category,
      priority: task.priority,
      status: task.status,
      dueDate: task.dueDate.slice(0, 40),
      source: task.source,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTaskStatus(
  uid: string,
  taskId: string,
  status: ExecutiveTask['status']
): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'tasks', taskId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTask(uid: string, taskId: string): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'tasks', taskId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchMeetings(uid: string): Promise<ExecutiveMeeting[]> {
  const path = `users/${uid}/meetings`;
  try {
    const q = query(
      collection(db, 'users', uid, 'meetings'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        title: String(data.title ?? ''),
        startTime: String(data.startTime ?? ''),
        endTime: String(data.endTime ?? ''),
        location: String(data.location ?? ''),
        agenda: String(data.agenda ?? ''),
        status:
          data.status === 'completed' || data.status === 'cancelled'
            ? data.status
            : 'scheduled',
        externalCalendarId:
          typeof data.externalCalendarId === 'string' ? data.externalCalendarId : undefined,
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createMeeting(
  uid: string,
  meeting: Omit<ExecutiveMeeting, 'id' | 'ownerId' | 'updatedAtMs'>
): Promise<string> {
  const path = `users/${uid}/meetings`;
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      title: meeting.title.slice(0, 200),
      startTime: meeting.startTime.slice(0, 64),
      endTime: meeting.endTime.slice(0, 64),
      location: meeting.location.slice(0, 200),
      agenda: meeting.agenda.slice(0, 4000),
      status: meeting.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (meeting.externalCalendarId) {
      payload.externalCalendarId = meeting.externalCalendarId.slice(0, 200);
    }
    const ref = await addDoc(collection(db, 'users', uid, 'meetings'), payload);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMeetingStatus(
  uid: string,
  meetingId: string,
  status: ExecutiveMeeting['status']
): Promise<void> {
  const path = `users/${uid}/meetings/${meetingId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'meetings', meetingId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteMeeting(uid: string, meetingId: string): Promise<void> {
  const path = `users/${uid}/meetings/${meetingId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'meetings', meetingId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchScheduledMessages(uid: string): Promise<ScheduledMessage[]> {
  const path = `users/${uid}/scheduledMessages`;
  try {
    const q = query(
      collection(db, 'users', uid, 'scheduledMessages'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        channel:
          data.channel === 'corporate_mail' || data.channel === 'executive_memo'
            ? data.channel
            : 'gmail',
        recipient: String(data.recipient ?? ''),
        subject: String(data.subject ?? ''),
        body: String(data.body ?? ''),
        scheduledFor: String(data.scheduledFor ?? ''),
        status:
          data.status === 'sent' || data.status === 'cancelled' ? data.status : 'scheduled',
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createScheduledMessage(
  uid: string,
  msg: Omit<ScheduledMessage, 'id' | 'ownerId' | 'updatedAtMs'>
): Promise<string> {
  const path = `users/${uid}/scheduledMessages`;
  try {
    const ref = await addDoc(collection(db, 'users', uid, 'scheduledMessages'), {
      ownerId: uid,
      channel: msg.channel,
      recipient: msg.recipient.slice(0, 256),
      subject: msg.subject.slice(0, 240),
      body: msg.body.slice(0, 12000),
      scheduledFor: msg.scheduledFor.slice(0, 64),
      status: msg.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateScheduledMessageStatus(
  uid: string,
  messageId: string,
  status: ScheduledMessage['status']
): Promise<void> {
  const path = `users/${uid}/scheduledMessages/${messageId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'scheduledMessages', messageId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteScheduledMessage(uid: string, messageId: string): Promise<void> {
  const path = `users/${uid}/scheduledMessages/${messageId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'scheduledMessages', messageId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchKnowledgeEntries(uid: string): Promise<KnowledgeEntry[]> {
  const path = `users/${uid}/knowledge`;
  try {
    const q = query(
      collection(db, 'users', uid, 'knowledge'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        title: String(data.title ?? ''),
        category:
          data.category === 'legal' ||
          data.category === 'finance' ||
          data.category === 'operations' ||
          data.category === 'personal' ||
          data.category === 'document_analysis'
            ? data.category
            : 'strategy',
        summary: String(data.summary ?? ''),
        content: String(data.content ?? ''),
        sourceFilename:
          typeof data.sourceFilename === 'string' ? data.sourceFilename : undefined,
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createKnowledgeEntry(
  uid: string,
  entry: Omit<KnowledgeEntry, 'id' | 'ownerId' | 'updatedAtMs'>
): Promise<string> {
  const path = `users/${uid}/knowledge`;
  try {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      title: entry.title.slice(0, 200),
      category: entry.category,
      summary: entry.summary.slice(0, 1500),
      content: entry.content.slice(0, 30000),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (entry.sourceFilename) {
      payload.sourceFilename = entry.sourceFilename.slice(0, 200);
    }
    const ref = await addDoc(collection(db, 'users', uid, 'knowledge'), payload);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteKnowledgeEntry(uid: string, entryId: string): Promise<void> {
  const path = `users/${uid}/knowledge/${entryId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'knowledge', entryId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchEmailConnectors(uid: string): Promise<EmailConnector[]> {
  const path = `users/${uid}/emailConnectors`;
  try {
    const q = query(
      collection(db, 'users', uid, 'emailConnectors'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        provider:
          data.provider === 'exchange' ||
          data.provider === 'proton_bridge' ||
          data.provider === 'custom_relay'
            ? data.provider
            : 'imap_smtp',
        label: String(data.label ?? ''),
        emailAddress: String(data.emailAddress ?? ''),
        host: String(data.host ?? ''),
        port: Number(data.port ?? 993),
        useTls: Boolean(data.useTls),
        status: data.status === 'paused' ? 'paused' : 'configured',
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createEmailConnector(
  uid: string,
  connector: Omit<EmailConnector, 'id' | 'ownerId'>
): Promise<string> {
  const path = `users/${uid}/emailConnectors`;
  try {
    const ref = await addDoc(collection(db, 'users', uid, 'emailConnectors'), {
      ownerId: uid,
      provider: connector.provider,
      label: connector.label.slice(0, 120),
      emailAddress: connector.emailAddress.slice(0, 256),
      host: connector.host.slice(0, 200),
      port: Math.min(65535, Math.max(1, Math.round(connector.port))),
      useTls: Boolean(connector.useTls),
      status: connector.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateEmailConnector(
  uid: string,
  connectorId: string,
  connector: Omit<EmailConnector, 'id' | 'ownerId'>
): Promise<void> {
  const path = `users/${uid}/emailConnectors/${connectorId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'emailConnectors', connectorId), {
      provider: connector.provider,
      label: connector.label.slice(0, 120),
      emailAddress: connector.emailAddress.slice(0, 256),
      host: connector.host.slice(0, 200),
      port: Math.min(65535, Math.max(1, Math.round(connector.port))),
      useTls: Boolean(connector.useTls),
      status: connector.status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateEmailConnectorStatus(
  uid: string,
  connectorId: string,
  status: EmailConnector['status']
): Promise<void> {
  const path = `users/${uid}/emailConnectors/${connectorId}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'emailConnectors', connectorId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteEmailConnector(uid: string, connectorId: string): Promise<void> {
  const path = `users/${uid}/emailConnectors/${connectorId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'emailConnectors', connectorId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchDailySummaries(uid: string): Promise<DailySummaryRecord[]> {
  const path = `users/${uid}/dailySummaries`;
  try {
    const q = query(
      collection(db, 'users', uid, 'dailySummaries'),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(14)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId),
        dateKey: String(data.dateKey ?? ''),
        focusHeadline: String(data.focusHeadline ?? ''),
        summaryText: String(data.summaryText ?? ''),
        taskCount: Number(data.taskCount ?? 0),
        meetingCount: Number(data.meetingCount ?? 0),
        emailCount: Number(data.emailCount ?? 0),
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveDailySummary(
  uid: string,
  summary: Omit<DailySummaryRecord, 'id' | 'ownerId' | 'updatedAtMs'>
): Promise<string> {
  const path = `users/${uid}/dailySummaries`;
  try {
    const ref = await addDoc(collection(db, 'users', uid, 'dailySummaries'), {
      ownerId: uid,
      dateKey: summary.dateKey.slice(0, 20),
      focusHeadline: summary.focusHeadline.slice(0, 240),
      summaryText: summary.summaryText.slice(0, 8000),
      taskCount: Math.max(0, Math.round(summary.taskCount)),
      meetingCount: Math.max(0, Math.round(summary.meetingCount)),
      emailCount: Math.max(0, Math.round(summary.emailCount)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}
