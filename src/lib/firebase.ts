import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  User,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const DATABASE_ID =
  (firebaseConfig as Record<string, string | undefined>).firestoreDatabaseId ||
  'ai-studio-c5f07d65-83e9-4cc2-b4e8-1606af4e628b';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, DATABASE_ID);
export const auth = getAuth(app);

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/tasks.readonly',
];

function createWorkspaceProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({
    prompt: 'consent',
    include_granted_scopes: 'true',
  });
  return provider;
}

// In-memory access token & granted scope cache (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedGrantedScopes: string[] = [];

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((p) => ({
          providerId: p.providerId,
          email: p.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Firestore connection offline: please verify Firebase configuration.');
    }
  }
}

export async function inspectTokenScopes(token: string): Promise<string[]> {
  try {
    const res = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(token)}`
    );
    if (!res.ok) return [];
    const data = (await res.json()) as { scope?: string };
    return typeof data.scope === 'string'
      ? data.scope.split(/\s+/).filter(Boolean)
      : [];
  } catch {
    return [];
  }
}

export function initAuth(
  onAuthChange: (user: User | null, token: string | null, scopes: string[]) => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      if (!isSigningIn) {
        onAuthChange(user, cachedAccessToken, cachedGrantedScopes);
      } else {
        onAuthChange(user, cachedAccessToken, cachedGrantedScopes);
      }
    } else {
      cachedAccessToken = null;
      cachedGrantedScopes = [];
      onAuthChange(null, null, []);
    }
  });
}

export async function googleSignIn(): Promise<{
  user: User;
  accessToken: string | null;
  grantedScopes: string[];
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, createWorkspaceProvider());
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedAccessToken = credential?.accessToken ?? null;
    cachedGrantedScopes = cachedAccessToken
      ? await inspectTokenScopes(cachedAccessToken)
      : [];
    return {
      user: result.user,
      accessToken: cachedAccessToken,
      grantedScopes: cachedGrantedScopes,
    };
  } finally {
    isSigningIn = false;
  }
}

export async function requestWorkspaceAuthorization(): Promise<{
  user: User;
  accessToken: string | null;
  grantedScopes: string[];
}> {
  try {
    isSigningIn = true;
    const provider = createWorkspaceProvider();
    const result = auth.currentUser
      ? await reauthenticateWithPopup(auth.currentUser, provider)
      : await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedAccessToken = credential?.accessToken ?? null;
    cachedGrantedScopes = cachedAccessToken
      ? await inspectTokenScopes(cachedAccessToken)
      : [];
    return {
      user: result.user,
      accessToken: cachedAccessToken,
      grantedScopes: cachedGrantedScopes,
    };
  } finally {
    isSigningIn = false;
  }
}

export function getAccessToken(): string | null {
  return cachedAccessToken;
}

export function getGrantedScopes(): string[] {
  return cachedGrantedScopes;
}

export async function logoutUser(): Promise<void> {
  cachedAccessToken = null;
  cachedGrantedScopes = [];
  await auth.signOut();
}
