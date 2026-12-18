import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  reauthenticateWithPopup,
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
  ActivityActionType,
  InfodiaReportDoc,
  InfodiaReportFileDoc,
  InfodiaReportPayload,
  WorkspaceActivityLogDoc,
  WorkspaceInfo,
  WorkspaceMemberDoc,
  WorkspacePresenceDoc,
  WorkspaceRole,
} from '../types/infodia';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
] as const;

const googleProvider = new GoogleAuthProvider();
GOOGLE_DRIVE_SCOPES.forEach((scope) => googleProvider.addScope(scope));

// In-memory cache only for the short-lived Google Drive OAuth access token
let cachedDriveAccessToken: string | null = null;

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
  return onAuthStateChanged(auth, (u) => {
    if (!u) {
      cachedDriveAccessToken = null;
    }
    cb(u);
  });
}

export function getDriveAccessToken(): string | null {
  return cachedDriveAccessToken;
}

export function clearDriveAccessToken(): void {
  cachedDriveAccessToken = null;
}

export async function loginWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
  if (oauthCred?.accessToken) {
    cachedDriveAccessToken = oauthCred.accessToken;
  }
  return cred.user;
}

export async function connectGoogleDriveToken(): Promise<string> {
  const driveProvider = new GoogleAuthProvider();
  GOOGLE_DRIVE_SCOPES.forEach((scope) => driveProvider.addScope(scope));
  driveProvider.setCustomParameters({ prompt: 'consent' });
  if (auth.currentUser?.email) {
    driveProvider.setCustomParameters({
      prompt: 'consent',
      login_hint: auth.currentUser.email,
    });
  }

  let cred;
  if (auth.currentUser) {
    try {
      cred = await reauthenticateWithPopup(auth.currentUser, driveProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/user-mismatch') {
        throw new Error(
          'Selecciona la misma cuenta de Google con la que iniciaste sesión para conectar Google Drive.'
        );
      }
      throw err;
    }
  } else {
    cred = await signInWithPopup(auth, driveProvider);
  }

  const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
  const token = oauthCred?.accessToken || null;
  if (!token) {
    throw new Error('Google no entregó permiso temporal de lectura para Google Drive. Intenta nuevamente.');
  }
  cachedDriveAccessToken = token;
  return token;
}

export async function logoutUser(): Promise<void> {
  cachedDriveAccessToken = null;
  await signOut(auth);
}

export function getSafeUserDisplayName(user: User): string {
  const raw = user.displayName?.trim();
  if (raw) return raw.slice(0, 120);
  const email = user.email?.trim() || '';
  if (email.includes('@')) {
    const localPart = email.split('@')[0];
    if (localPart.toLowerCase() === 'droa') return 'Daniela Roa';
    if (localPart.toLowerCase() === 'ralfaro') return 'Ramón Alfaro';
    return localPart.slice(0, 120) || 'Operador';
  }
  return 'Operador';
}

export function getRoleLabelEs(role: WorkspaceRole): string {
  if (role === 'owner') return 'Administrador';
  if (role === 'editor') return 'Editor';
  return 'Lector';
}

function makeShareCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789abcdefghjkmnpqrstuvwxyz';
  let out = 'inf-';
  for (let i = 0; i < 12; i++) {
    out += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return out;
}

function makeLogId(): string {
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 10) || 'evt';
  return `log_${Date.now()}_${rand}`;
}

export async function recordWorkspaceActivity(
  workspaceId: string,
  user: User,
  actorRole: WorkspaceRole,
  actionType: ActivityActionType,
  targetLabel: string,
  details: string
): Promise<void> {
  if (!workspaceId || !user?.uid) return;
  const logId = makeLogId();
  const logPath = `workspaces/${workspaceId}/activityLogs/${logId}`;
  const safeName = getSafeUserDisplayName(user);
  const safeTarget = (targetLabel || '').slice(0, 160);
  const safeDetails = (details || 'Actividad registrada').slice(0, 300) || 'Actividad registrada';

  try {
    await setDoc(doc(db, 'workspaces', workspaceId, 'activityLogs', logId), {
      logId,
      actorUid: user.uid,
      actorName: safeName,
      actorRole,
      actionType,
      targetLabel: safeTarget,
      details: safeDetails,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, logPath);
  }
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

  const displayName = getSafeUserDisplayName(user);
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

async function tryAutoJoinPublicWorkspaceAsViewer(
  user: User,
  requestedWsId?: string | null
): Promise<WorkspaceInfo | null> {
  try {
    let targetWsId = requestedWsId ? requestedWsId.trim() : '';
    if (!targetWsId) {
      const cfgSnap = await getDoc(doc(db, 'siteConfig', 'published'));
      if (!cfgSnap.exists()) return null;
      const cfgData = cfgSnap.data() as { workspaceId?: string; active?: boolean };
      if (!cfgData.active || !cfgData.workspaceId) return null;
      targetWsId = cfgData.workspaceId;
    }

    const wsSnap = await getDoc(doc(db, 'workspaces', targetWsId));
    if (!wsSnap.exists()) return null;
    const wsData = wsSnap.data() as {
      name: string;
      ownerId: string;
      shareCode?: string;
      publicRead?: boolean;
    };
    if (!wsData.publicRead) return null;

    const assignedRole: WorkspaceRole = wsData.ownerId === user.uid ? 'owner' : 'viewer';
    const displayName = getSafeUserDisplayName(user);

    const memberSnap = await getDoc(doc(db, 'workspaces', targetWsId, 'members', user.uid));
    if (!memberSnap.exists()) {
      await setDoc(doc(db, 'workspaces', targetWsId, 'members', user.uid), {
        uid: user.uid,
        displayName,
        role: assignedRole,
        joinedAt: serverTimestamp(),
      });
    }

    const effectiveRole = memberSnap.exists()
      ? ((memberSnap.data() as WorkspaceMemberDoc).role || assignedRole)
      : assignedRole;

    await setDoc(doc(db, 'users', user.uid, 'workspaces', targetWsId), {
      workspaceId: targetWsId,
      workspaceName: wsData.name,
      role: effectiveRole,
      joinedAt: serverTimestamp(),
    });

    return {
      workspaceId: targetWsId,
      name: wsData.name,
      ownerId: wsData.ownerId,
      shareCode: wsData.shareCode || '',
      publicRead: true,
      role: effectiveRole,
    };
  } catch {
    return null;
  }
}

export async function initializeUserWorkspaces(
  user: User,
  joinParams?: { ws?: string | null; code?: string | null },
  requestedWsId?: string | null
): Promise<{ workspaces: WorkspaceInfo[]; activeWorkspace: WorkspaceInfo }> {
  const displayName = getSafeUserDisplayName(user);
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
    const autoJoined = await tryAutoJoinPublicWorkspaceAsViewer(user, requestedWsId);
    if (autoJoined) {
      try {
        await setDoc(doc(db, 'users', user.uid, 'private', 'profile'), {
          uid: user.uid,
          email,
          displayName,
          defaultWorkspaceId: autoJoined.workspaceId,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}/private/profile`);
      }
      return { workspaces: [autoJoined], activeWorkspace: autoJoined };
    }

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
      role: WorkspaceRole;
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

        let authoritativeRole: WorkspaceRole = refData.role;
        let stillMember = true;
        try {
          const memberSnap = await getDoc(
            doc(db, 'workspaces', refData.workspaceId, 'members', user.uid)
          );
          if (memberSnap.exists()) {
            authoritativeRole = (memberSnap.data() as WorkspaceMemberDoc).role;
            if (authoritativeRole !== refData.role || wsData.name !== refData.workspaceName) {
              await updateDoc(doc(db, 'users', user.uid, 'workspaces', refData.workspaceId), {
                workspaceName: wsData.name,
                role: authoritativeRole,
              }).catch(() => {});
            }
          } else {
            stillMember = false;
          }
        } catch {
          // Keep refData.role if member read fails transiently
        }

        if (stillMember) {
          workspaces.push({
            workspaceId: refData.workspaceId,
            name: wsData.name,
            ownerId: wsData.ownerId,
            shareCode: wsData.shareCode,
            publicRead: Boolean(wsData.publicRead),
            role: authoritativeRole,
          });
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `workspaces/${refData.workspaceId}`);
    }
  }

  if (workspaces.length === 0) {
    const autoJoined = await tryAutoJoinPublicWorkspaceAsViewer(user, requestedWsId);
    if (autoJoined) {
      workspaces.push(autoJoined);
    }
  }

  const activeWorkspace =
    (joinParams?.ws ? workspaces.find((w) => w.workspaceId === joinParams.ws) : undefined) ||
    (requestedWsId ? workspaces.find((w) => w.workspaceId === requestedWsId) : undefined) ||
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
  user: User,
  actorRole: WorkspaceRole = 'editor'
): Promise<void> {
  const reportPath = `workspaces/${workspaceId}/reports/${payload.reportId}`;
  const reportRef = doc(db, 'workspaces', workspaceId, 'reports', payload.reportId);
  const uploadedByName = getSafeUserDisplayName(user);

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

    await recordWorkspaceActivity(
      workspaceId,
      user,
      actorRole,
      'report_update',
      `${payload.reportDate} · ${payload.sourceFileName}`,
      `Actualizó reporte INFODIA existente (${payload.sourceFormat.toUpperCase()})`
    );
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

    await recordWorkspaceActivity(
      workspaceId,
      user,
      actorRole,
      'report_upload',
      `${payload.reportDate} · ${payload.sourceFileName}`,
      `Cargó nuevo reporte diario INFODIA (${payload.sourceFormat.toUpperCase()})`
    );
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

export async function removeInfodiaReport(
  workspaceId: string,
  reportId: string,
  user?: User | null,
  actorRole: WorkspaceRole = 'owner'
): Promise<void> {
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
  if (user) {
    await recordWorkspaceActivity(
      workspaceId,
      user,
      actorRole,
      'report_delete',
      reportId,
      `Eliminó reporte INFODIA del historial (${reportId})`
    );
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

  await recordWorkspaceActivity(
    workspace.workspaceId,
    user,
    workspace.role,
    'settings_change',
    'Acceso Google Sites',
    enabled ? 'Activó acceso público de solo lectura en Google Sites' : 'Desactivó acceso público en Google Sites'
  );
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

export function subscribeCurrentMemberRole(
  workspaceId: string,
  uid: string,
  onRole: (role: WorkspaceRole | null) => void
): Unsubscribe {
  const memberRef = doc(db, 'workspaces', workspaceId, 'members', uid);
  return onSnapshot(
    memberRef,
    (snap) => {
      if (!snap.exists()) {
        onRole(null);
        return;
      }
      const data = snap.data() as WorkspaceMemberDoc;
      onRole(data.role);
    },
    () => {
      // Ignore transient listener errors; member check handled by workspace bootstrap
    }
  );
}

export function subscribeWorkspaceMembers(
  workspaceId: string,
  onData: (members: WorkspaceMemberDoc[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const membersPath = `workspaces/${workspaceId}/members`;
  const q = query(collection(db, 'workspaces', workspaceId, 'members'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as WorkspaceMemberDoc);
      const roleOrder: Record<WorkspaceRole, number> = { owner: 0, editor: 1, viewer: 2 };
      list.sort((a, b) => {
        const diff = roleOrder[a.role] - roleOrder[b.role];
        if (diff !== 0) return diff;
        return a.displayName.localeCompare(b.displayName);
      });
      onData(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, membersPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function updateWorkspaceMemberRole(
  workspaceId: string,
  targetUid: string,
  targetDisplayName: string,
  newRole: 'editor' | 'viewer',
  actorUser: User,
  actorRole: WorkspaceRole
): Promise<void> {
  const memberPath = `workspaces/${workspaceId}/members/${targetUid}`;
  try {
    await updateDoc(doc(db, 'workspaces', workspaceId, 'members', targetUid), {
      role: newRole,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, memberPath);
  }

  await recordWorkspaceActivity(
    workspaceId,
    actorUser,
    actorRole,
    'role_change',
    `${targetDisplayName} → ${getRoleLabelEs(newRole)}`,
    `Cambió el rol de ${targetDisplayName} a ${getRoleLabelEs(newRole)}`
  );
}

export async function removeWorkspaceMember(
  workspaceId: string,
  targetUid: string,
  targetDisplayName: string,
  actorUser: User,
  actorRole: WorkspaceRole
): Promise<void> {
  const memberPath = `workspaces/${workspaceId}/members/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'members', targetUid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, memberPath);
  }

  try {
    await deleteDoc(doc(db, 'workspaces', workspaceId, 'presence', targetUid));
  } catch {
    // Presence doc may not exist
  }

  await recordWorkspaceActivity(
    workspaceId,
    actorUser,
    actorRole,
    'settings_change',
    targetDisplayName,
    `Revocó el acceso de ${targetDisplayName} al espacio de trabajo`
  );
}

export async function upsertWorkspacePresence(
  workspaceId: string,
  user: User,
  role: WorkspaceRole,
  currentView: string,
  online: boolean
): Promise<void> {
  if (!workspaceId || !user?.uid) return;
  const presencePath = `workspaces/${workspaceId}/presence/${user.uid}`;
  const presenceRef = doc(db, 'workspaces', workspaceId, 'presence', user.uid);
  const displayName = getSafeUserDisplayName(user);
  const safeView = (currentView || 'INFODIA').slice(0, 60);

  let snap;
  try {
    snap = await getDoc(presenceRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, presencePath);
  }

  if (!snap.exists()) {
    try {
      await setDoc(presenceRef, {
        uid: user.uid,
        displayName,
        role,
        online,
        currentView: safeView,
        connectedAt: serverTimestamp(),
        lastSeenAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, presencePath);
    }
    return;
  }

  const prev = snap.data() as WorkspacePresenceDoc;
  const reconnecting = !prev.online && online;
  try {
    await updateDoc(presenceRef, {
      displayName,
      role,
      online,
      currentView: safeView,
      ...(reconnecting ? { connectedAt: serverTimestamp() } : {}),
      lastSeenAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, presencePath);
  }
}

export function subscribeWorkspacePresence(
  workspaceId: string,
  onData: (list: WorkspacePresenceDoc[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const presencePath = `workspaces/${workspaceId}/presence`;
  const q = query(collection(db, 'workspaces', workspaceId, 'presence'), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as WorkspacePresenceDoc);
      onData(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, presencePath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export function subscribeWorkspaceActivityLogs(
  workspaceId: string,
  onData: (logs: WorkspaceActivityLogDoc[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const logsPath = `workspaces/${workspaceId}/activityLogs`;
  const q = query(
    collection(db, 'workspaces', workspaceId, 'activityLogs'),
    orderBy('createdAt', 'desc'),
    limit(150)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as WorkspaceActivityLogDoc);
      onData(list);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, logsPath);
      } catch (wrapped) {
        onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}
