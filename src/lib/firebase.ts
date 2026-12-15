import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocs,
  getDocFromServer,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  orderBy,
  limit,
  onSnapshot,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  InfodiaReportDoc,
  InfodiaReportFileDoc,
  InfodiaReportPayload,
  WorkspaceInfo,
} from '../types/infodia';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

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
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export function subscribeAuth(cb: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, cb);
}

export async function loginWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  return cred.user;
}

export async function logoutUser(): Promise<void> {
  await signOut(auth);
}

function makeShareCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789abcdefghjkmnpqrstuvwxyz';
  let out = 'inf-';
  for (let i = 0; i < 12; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

export async function joinWorkspaceByInvite(
  user: User,
  workspaceId: string,
  inviteCode: string
): Promise<WorkspaceInfo> {
  const invitePath = `workspaces/${workspaceId}/invites/${inviteCode}`;
  let inviteSnap;
  try {
    inviteSnap = await getDoc(doc(db, 'workspaces', workspaceId, 'invites', inviteCode));
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, invitePath);
  }

  if (!inviteSnap.exists()) {
    throw new Error('El enlace de invitación no existe o fue revocado.');
  }

  const inviteData = inviteSnap.data() as {
    workspaceId: string;
    workspaceName: string;
    role: 'editor' | 'viewer';
    active: boolean;
  };

  if (!inviteData.active) {
    throw new Error('Esta invitación ya no se encuentra activa.');
  }

  const displayName = (user.displayName || user.email || 'Usuario').slice(0, 120);
  const memberPath = `workspaces/${workspaceId}/members/${user.uid}`;
  try {
    const existingMember = await getDoc(doc(db, 'workspaces', workspaceId, 'members', user.uid));
    if (!existingMember.exists()) {
      await setDoc(doc(db, 'workspaces', workspaceId, 'members', user.uid), {
        uid: user.uid,
        displayName,
        role: inviteData.role,
        inviteCode,
        joinedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, memberPath);
  }

  const refPath = `users/${user.uid}/workspaces/${workspaceId}`;
  try {
    const existingRef = await getDoc(doc(db, 'users', user.uid, 'workspaces', workspaceId));
    if (!existingRef.exists()) {
      await setDoc(doc(db, 'users', user.uid, 'workspaces', workspaceId), {
        workspaceId,
        workspaceName: inviteData.workspaceName,
        role: inviteData.role,
        joinedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, refPath);
  }

  const wsPath = `workspaces/${workspaceId}`;
  try {
    const wsSnap = await getDoc(doc(db, 'workspaces', workspaceId));
    const wsData = wsSnap.data() as
      | { name: string; ownerId: string; shareCode: string; publicRead?: boolean }
      | undefined;
    return {
      workspaceId,
      name: wsData?.name || inviteData.workspaceName,
      ownerId: wsData?.ownerId || '',
      shareCode: wsData?.shareCode || inviteCode,
      publicRead: Boolean(wsData?.publicRead),
      role: inviteData.role,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, wsPath);
  }
}

export async function initializeUserWorkspaces(
  user: User,
  joinParams?: { ws?: string | null; code?: string | null }
): Promise<{ workspaces: WorkspaceInfo[]; activeWorkspace: WorkspaceInfo }> {
  const displayName = (user.displayName || user.email || 'Operador').slice(0, 120);
  const email = (user.email || `${user.uid}@local.user`).slice(0, 254);

  if (joinParams?.ws && joinParams?.code) {
    await joinWorkspaceByInvite(user, joinParams.ws, joinParams.code);
  }

  const userWsPath = `users/${user.uid}/workspaces`;
  let refsSnap;
  try {
    refsSnap = await getDocs(query(collection(db, 'users', user.uid, 'workspaces'), limit(20)));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, userWsPath);
  }

  const workspaces: WorkspaceInfo[] = [];

  if (refsSnap.empty) {
    const defaultWsId = `ws_${user.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)}`;
    const shareCode = makeShareCode();
    const wsName = 'Operaciones Flota INFODIA';

    try {
      await setDoc(doc(db, 'workspaces', defaultWsId), {
        name: wsName,
        ownerId: user.uid,
        shareCode,
        publicRead: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `workspaces/${defaultWsId}`);
    }

    try {
      await setDoc(doc(db, 'workspaces', defaultWsId, 'members', user.uid), {
        uid: user.uid,
        displayName,
        role: 'owner',
        joinedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `workspaces/${defaultWsId}/members/${user.uid}`);
    }

    try {
      await setDoc(doc(db, 'workspaces', defaultWsId, 'invites', shareCode), {
        workspaceId: defaultWsId,
        workspaceName: wsName,
        role: 'viewer',
        active: true,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `workspaces/${defaultWsId}/invites/${shareCode}`);
    }

    try {
      await setDoc(doc(db, 'users', user.uid, 'workspaces', defaultWsId), {
        workspaceId: defaultWsId,
        workspaceName: wsName,
        role: 'owner',
        joinedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${user.uid}/workspaces/${defaultWsId}`);
    }

    try {
      await setDoc(doc(db, 'users', user.uid, 'private', 'profile'), {
        uid: user.uid,
        email,
        displayName,
        defaultWorkspaceId: defaultWsId,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/private/profile`);
    }

    const wsInfo: WorkspaceInfo = {
      workspaceId: defaultWsId,
      name: wsName,
      ownerId: user.uid,
      shareCode,
      role: 'owner',
    };
    return { workspaces: [wsInfo], activeWorkspace: wsInfo };
  }

  for (const refDoc of refsSnap.docs) {
    const refData = refDoc.data() as {
      workspaceId: string;
      workspaceName: string;
      role: 'owner' | 'editor' | 'viewer';
    };
    try {
      const wsSnap = await getDoc(doc(db, 'workspaces', refData.workspaceId));
      if (wsSnap.exists()) {
        const wsData = wsSnap.data() as {
          name: string;
          ownerId: string;
          shareCode: string;
          publicRead?: boolean;
        };
        workspaces.push({
          workspaceId: refData.workspaceId,
          name: wsData.name,
          ownerId: wsData.ownerId,
          shareCode: wsData.shareCode,
          publicRead: Boolean(wsData.publicRead),
          role: refData.role,
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `workspaces/${refData.workspaceId}`);
    }
  }

  const activeWorkspace =
    (joinParams?.ws ? workspaces.find((w) => w.workspaceId === joinParams.ws) : undefined) ||
    workspaces[0];

  try {
    await setDoc(doc(db, 'users', user.uid, 'private', 'profile'), {
      uid: user.uid,
      email,
      displayName,
      defaultWorkspaceId: activeWorkspace.workspaceId,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/private/profile`);
  }

  return { workspaces, activeWorkspace };
}

export async function ensureWorkspaceInvite(
  workspace: WorkspaceInfo,
  user: User,
  role: 'viewer' | 'editor'
): Promise<string> {
  const code = `${workspace.shareCode}_${role}`;
  const invitePath = `workspaces/${workspace.workspaceId}/invites/${code}`;
  try {
    const existing = await getDoc(doc(db, 'workspaces', workspace.workspaceId, 'invites', code));
    if (!existing.exists()) {
      await setDoc(doc(db, 'workspaces', workspace.workspaceId, 'invites', code), {
        workspaceId: workspace.workspaceId,
        workspaceName: workspace.name,
        role,
        active: true,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'workspaces', workspace.workspaceId, 'invites', code), {
        active: true,
        role,
        workspaceName: workspace.name,
      });
    }
    return code;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, invitePath);
  }
}

export async function saveInfodiaReport(
  workspaceId: string,
  payload: InfodiaReportPayload,
  user: User
): Promise<void> {
  const reportPath = `workspaces/${workspaceId}/reports/${payload.reportId}`;
  const reportRef = doc(db, 'workspaces', workspaceId, 'reports', payload.reportId);
  const uploadedByName = (user.displayName || user.email || 'Operador').slice(0, 120);

  let exists = false;

  try {
    const snap = await getDoc(reportRef);
    exists = snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, reportPath);
  }

  if (exists) {
    try {
      const { reportId: _rid, reportDate: _rdate, ...mutablePayload } = payload;
      await updateDoc(reportRef, {
        ...mutablePayload,
        uploadedByName,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, reportPath);
    }
  } else {
    try {
      await setDoc(reportRef, {
        ...payload,
        uploadedBy: user.uid,
        uploadedByName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, reportPath);
    }
  }
}

export async function saveInfodiaReportFile(
  workspaceId: string,
  filePayload: {
    reportId: string;
    fileName: string;
    sourceFormat: 'pdf' | 'excel';
    mimeType: string;
    byteSize: number;
    base64Data: string;
  },
  user: User
): Promise<void> {
  // Enforce Firestore document size boundary cleanly
  if (filePayload.byteSize <= 0 || filePayload.byteSize > 700000 || filePayload.base64Data.length > 960000) {
    return;
  }

  const filePath = `workspaces/${workspaceId}/reportFiles/${filePayload.reportId}`;
  const fileRef = doc(db, 'workspaces', workspaceId, 'reportFiles', filePayload.reportId);

  let exists = false;
  try {
    const snap = await getDoc(fileRef);
    exists = snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, filePath);
  }

  if (exists) {
    try {
      await updateDoc(fileRef, {
        fileName: filePayload.fileName.slice(0, 200),
        sourceFormat: filePayload.sourceFormat,
        mimeType: filePayload.mimeType.slice(0, 120),
        byteSize: filePayload.byteSize,
        base64Data: filePayload.base64Data,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, filePath);
    }
  } else {
    try {
      await setDoc(fileRef, {
        reportId: filePayload.reportId,
        fileName: filePayload.fileName.slice(0, 200),
        sourceFormat: filePayload.sourceFormat,
        mimeType: filePayload.mimeType.slice(0, 120),
        byteSize: filePayload.byteSize,
        base64Data: filePayload.base64Data,
        uploadedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, filePath);
    }
  }
}

export async function loadInfodiaReportFile(
  workspaceId: string,
  reportId: string
): Promise<InfodiaReportFileDoc | null> {
  const filePath = `workspaces/${workspaceId}/reportFiles/${reportId}`;
  try {
    const snap = await getDoc(doc(db, 'workspaces', workspaceId, 'reportFiles', reportId));
    if (!snap.exists()) return null;
    return snap.data() as InfodiaReportFileDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, filePath);
  }
}

export async function removeInfodiaReport(workspaceId: string, reportId: string): Promise<void> {
  const reportPath = `workspaces/${workspaceId}/reports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'reports', reportId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, reportPath);
  }
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'reportFiles', reportId));
  } catch {
    // Original file may not exist for older uploads
  }
}

export async function setWorkspacePublicSitesAccess(
  workspace: WorkspaceInfo,
  user: User,
  enabled: boolean
): Promise<void> {
  const wsPath = `workspaces/${workspace.workspaceId}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspace.workspaceId), {
      publicRead: enabled,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, wsPath);
  }

  const configPath = 'siteConfig/published';
  try {
    await setDoc(doc(db, 'siteConfig', 'published'), {
      workspaceId: workspace.workspaceId,
      workspaceName: workspace.name,
      publishedBy: user.uid,
      active: enabled,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, configPath);
  }
}

export async function loadPublicSiteWorkspace(
  requestedWsId?: string | null
): Promise<WorkspaceInfo | null> {
  try {
    let targetWsId = requestedWsId ? requestedWsId.trim() : '';

    if (!targetWsId) {
      const cfgSnap = await getDoc(doc(db, 'siteConfig', 'published'));
      if (!cfgSnap.exists()) return null;
      const cfgData = cfgSnap.data() as {
        workspaceId?: string;
        active?: boolean;
      };
      if (!cfgData.active || !cfgData.workspaceId) return null;
      targetWsId = cfgData.workspaceId;
    }

    const wsSnap = await getDoc(doc(db, 'workspaces', targetWsId));
    if (!wsSnap.exists()) return null;
    const wsData = wsSnap.data() as {
      name: string;
      ownerId: string;
      publicRead?: boolean;
    };
    if (!wsData.publicRead) return null;

    return {
      workspaceId: targetWsId,
      name: wsData.name,
      ownerId: wsData.ownerId,
      shareCode: '',
      publicRead: true,
      role: 'viewer',
    };
  } catch {
    return null;
  }
}

export function subscribeWorkspaceReports(
  workspaceId: string,
  onData: (reports: InfodiaReportDoc[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const reportsPath = `workspaces/${workspaceId}/reports`;
  const q = query(
    collection(db, 'workspaces', workspaceId, 'reports'),
    orderBy('reportDate', 'desc'),
    limit(1500)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as InfodiaReportDoc);
      onData(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, reportsPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}
