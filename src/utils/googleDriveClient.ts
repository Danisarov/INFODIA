export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  parents?: string[];
  webViewLink?: string;
  driveId?: string;
}

export class DriveAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = 'DriveAuthError';
    this.status = status;
  }
}

export const DRIVE_FOLDER_MIME = 'application/vnd.google-apps.folder';
export const DRIVE_GSHEET_MIME = 'application/vnd.google-apps.spreadsheet';
export const DRIVE_XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const ALLOWED_FILE_MIMES = [
  'application/pdf',
  DRIVE_XLSX_MIME,
  'application/vnd.ms-excel',
  'application/vnd.ms-excel.sheet.macroEnabled.12',
  'text/csv',
  DRIVE_GSHEET_MIME,
];

export function isDriveFolder(item: DriveFileItem): boolean {
  return item.mimeType === DRIVE_FOLDER_MIME;
}

export function getDriveFileKind(item: DriveFileItem): 'folder' | 'pdf' | 'excel' | 'gsheet' | 'other' {
  if (item.mimeType === DRIVE_FOLDER_MIME) return 'folder';
  if (item.mimeType === DRIVE_GSHEET_MIME) return 'gsheet';
  const lower = item.name.toLowerCase();
  if (item.mimeType === 'application/pdf' || lower.endsWith('.pdf')) return 'pdf';
  if (
    item.mimeType === DRIVE_XLSX_MIME ||
    item.mimeType === 'application/vnd.ms-excel' ||
    item.mimeType === 'application/vnd.ms-excel.sheet.macroEnabled.12' ||
    item.mimeType === 'text/csv' ||
    lower.endsWith('.xlsx') ||
    lower.endsWith('.xls') ||
    lower.endsWith('.xlsm') ||
    lower.endsWith('.csv')
  ) {
    return 'excel';
  }
  return 'other';
}

export function formatDriveFileSize(sizeStr?: string): string {
  const bytes = Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function escapeDriveQueryValue(raw: string): string {
  return raw.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export type DriveBrowseScope = 'recent' | 'myDrive' | 'shared';

export interface ListDriveFilesOptions {
  scope: DriveBrowseScope;
  folderId?: string | null;
  search?: string;
  yearFilter?: number | null;
}

export async function listDriveFiles(
  accessToken: string,
  options: ListDriveFilesOptions
): Promise<DriveFileItem[]> {
  const trimmedSearch = (options.search || '').trim();
  const mimeClause = [
    ...ALLOWED_FILE_MIMES.map((m) => `mimeType = '${m}'`),
    // Include folders when browsing folder hierarchy without search
    ...(!trimmedSearch && !options.yearFilter && options.scope === 'myDrive'
      ? [`mimeType = '${DRIVE_FOLDER_MIME}'`]
      : []),
    ...(options.scope === 'shared' && options.folderId
      ? [`mimeType = '${DRIVE_FOLDER_MIME}'`]
      : []),
    ...(options.scope === 'shared' && !options.folderId && !trimmedSearch && !options.yearFilter
      ? [`mimeType = '${DRIVE_FOLDER_MIME}'`]
      : []),
  ].join(' or ');

  const clauses: string[] = ['trashed = false', `(${mimeClause})`];

  if (trimmedSearch || options.yearFilter) {
    if (trimmedSearch) {
      clauses.push(`name contains '${escapeDriveQueryValue(trimmedSearch)}'`);
    }
    if (options.yearFilter) {
      clauses.push(`name contains '${options.yearFilter}'`);
    }
    if (options.scope === 'shared') {
      clauses.push('sharedWithMe = true');
    }
  } else if (options.scope === 'myDrive') {
    const parent = options.folderId || 'root';
    clauses.push(`'${escapeDriveQueryValue(parent)}' in parents`);
  } else if (options.scope === 'shared') {
    if (options.folderId) {
      clauses.push(`'${escapeDriveQueryValue(options.folderId)}' in parents`);
    } else {
      clauses.push('sharedWithMe = true');
    }
  }

  const params = new URLSearchParams({
    q: clauses.join(' and '),
    fields: 'files(id,name,mimeType,size,modifiedTime,parents,webViewLink,driveId)',
    pageSize: '100',
    orderBy: options.scope === 'myDrive' ? 'folder,name' : 'modifiedTime desc',
    supportsAllDrives: 'true',
    includeItemsFromAllDrives: 'true',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401 || res.status === 403) {
    const errText = await res.text().catch(() => '');
    throw new DriveAuthError(
      errText.includes('insufficientPermissions')
        ? 'Tu sesión necesita volver a conceder permiso de lectura a Google Drive.'
        : 'Tu conexión temporal con Google Drive expiró. Reconecta para continuar.',
      res.status
    );
  }

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(
      `No se pudo leer Google Drive (HTTP ${res.status}). ${errText.slice(0, 120)}`
    );
  }

  const data = (await res.json()) as { files?: DriveFileItem[] };
  return (data.files || []).filter((item) => getDriveFileKind(item) !== 'other');
}

function ensureExtension(name: string, ext: string): string {
  const lower = name.toLowerCase();
  return lower.endsWith(ext) ? name : `${name}${ext}`;
}

export async function downloadDriveFileAsBrowserFile(
  accessToken: string,
  item: DriveFileItem
): Promise<File> {
  const kind = getDriveFileKind(item);
  if (kind === 'folder' || kind === 'other') {
    throw new Error(`"${item.name}" no es un archivo PDF ni Excel compatible.`);
  }

  let url: string;
  let targetName = item.name;
  let targetMime = item.mimeType;

  if (kind === 'gsheet') {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      item.id
    )}/export?mimeType=${encodeURIComponent(DRIVE_XLSX_MIME)}`;
    targetName = ensureExtension(item.name.trim() || 'INFODIA', '.xlsx');
    targetMime = DRIVE_XLSX_MIME;
  } else {
    url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
      item.id
    )}?alt=media&supportsAllDrives=true`;
    if (kind === 'pdf') {
      targetName = ensureExtension(item.name, '.pdf');
      targetMime = 'application/pdf';
    } else if (!targetMime || targetMime === 'application/octet-stream') {
      targetMime = DRIVE_XLSX_MIME;
    }
  }

  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new DriveAuthError('Tu conexión temporal con Google Drive expiró. Reconecta e intenta nuevamente.', res.status);
  }

  if (!res.ok) {
    throw new Error(`No se pudo descargar "${item.name}" desde Drive (HTTP ${res.status}).`);
  }

  const blob = await res.blob();
  return new File([blob], targetName, {
    type: targetMime || blob.type || 'application/octet-stream',
    lastModified: item.modifiedTime ? new Date(item.modifiedTime).getTime() : Date.now(),
  });
}
