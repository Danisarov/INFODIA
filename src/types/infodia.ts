export interface PamVessel {
  pam: string;
  patron: string;
  etd: string;
  qth: string;
  condicion: string;
  jurelMensual: number;
  cabMensual: number;
  otrosMensual: number;
  jurelAnual: number;
  caballaAnual: number;
  otrosAnual: number;
  totalAnual: number;
  mareasAnuales: number;
}

export interface DescargaPam {
  barco: string;
  fecha: string;
  hora: string;
  anunciado: number;
  capturaTon: number;
  foodCorp: number;
  islaQuihua: number;
  landes: number;
  congelado: number;
}

export interface ArtesanalDia {
  fecha: string;
  lota: number;
  sVicente: number;
  ttp: number;
  jibia: number;
  total: number;
}

export interface ArtesanalesTotales {
  mesLota: number;
  mesSVicente: number;
  mesTtp: number;
  mesJibia: number;
  mesTotal: number;
  anoLota: number;
  anoSVicente: number;
  anoTtp: number;
  anoJibia: number;
  anoTotal: number;
}

export interface FlotaTercero {
  empresa: string;
  barco: string;
  estadoPuerto: string;
  citOFecha: string;
}

export interface ResumenMensualAnual {
  mes: string;
  mesNumero: number;
  industrialJurel: number;
  industrialCaballa: number;
  industrialCongProcesado: number;
  otrosFA: number;
  artesanalJibia: number;
  artesanalJurel: number;
  artesanalMote: number;
  artesanalFA: number;
  artesanalSA: number;
}

export interface ReportSummary {
  totalIndustrialMes: number;
  totalArtesanalMes: number;
  totalGeneralMes: number;
  avanceCuotaIndustrialPct: number;
  totalIndustrialAnual: number;
  totalArtesanalAnual: number;
  totalGeneralAnual: number;
  harinaTonMes: number;
  harinaPctMes: number;
  harinaTonAno: number;
  harinaPctAno: number;
  aceiteTonMes: number;
  aceitePctMes: number;
  aceiteTonAno: number;
  aceitePctAno: number;
  congeladoMes: number;
  congeladoAnual: number;
}

export interface CapturasMes {
  industrialJurel: number;
  industrialCaballa: number;
  industrialAsOtros: number;
  artesanalJibia: number;
  artesanalJurel: number;
  artesanalMote: number;
  artesanalAnchoaSComun: number;
  artesanalFaunaAcompanante: number;
}

export interface CapturasAnuales {
  jurel: number;
  caballa: number;
  asYOtros: number;
  totalIndustrial: number;
  jibiaArtesanal: number;
  artesanalJurel: number;
  artesanalAS: number;
  artesanalMote: number;
  artesanalFA: number;
  totalArtesanal: number;
  totalAnual: number;
}

export interface CuotasData {
  cuotaJurelLtpAB: number;
  jurelOropPs: number;
  totalJurelCuota: number;
  porPescarJurel: number;
  cuotaAsVX: number;
  cuotaAIIIIV: number;
  porPescarAs: number;
  cuotaArtesanalRae: number;
  artesanalCesionIndustrial: number;
  artesanalCompra: number;
  totalArtesanalSA: number;
  porPescarArtesanal: number;
}

export interface InfodiaReportPayload {
  reportId: string;
  reportDate: string; // YYYY-MM-DD
  prevDate: string;
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  sourceFileName: string;
  sourceFormat: 'pdf' | 'excel';
  companyName: string;
  summary: ReportSummary;
  capturasMes: CapturasMes;
  capturasAnuales: CapturasAnuales;
  cuotas: CuotasData;
  pamFleet: PamVessel[];
  descargasPam: DescargaPam[];
  artesanalesDiarios: ArtesanalDia[];
  artesanalesTotales: ArtesanalesTotales;
  flotaTerceros: FlotaTercero[];
  resumenAnual: ResumenMensualAnual[];
}

export interface InfodiaReportDoc extends InfodiaReportPayload {
  uploadedBy: string;
  uploadedByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InfodiaReportFileDoc {
  reportId: string;
  fileName: string;
  sourceFormat: 'pdf' | 'excel';
  mimeType: string;
  byteSize: number;
  base64Data: string;
  uploadedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type WorkspaceRole = 'owner' | 'editor' | 'viewer';

export interface WorkspaceInfo {
  workspaceId: string;
  name: string;
  ownerId: string;
  shareCode: string;
  publicRead?: boolean;
  role: WorkspaceRole;
}

export interface WorkspaceMemberDoc {
  uid: string;
  displayName: string;
  role: WorkspaceRole;
  inviteCode?: string;
  joinedAt?: unknown;
}

export interface WorkspacePresenceDoc {
  uid: string;
  displayName: string;
  role: WorkspaceRole;
  online: boolean;
  currentView: string;
  connectedAt?: unknown;
  lastSeenAt?: unknown;
}

export type ActivityActionType =
  | 'login'
  | 'report_upload'
  | 'report_update'
  | 'report_delete'
  | 'report_print'
  | 'role_change'
  | 'settings_change';

export interface WorkspaceActivityLogDoc {
  logId: string;
  actorUid: string;
  actorName: string;
  actorRole: WorkspaceRole;
  actionType: ActivityActionType;
  targetLabel: string;
  details: string;
  createdAt?: unknown;
}

export const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

export const MONTH_SHORT_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];
