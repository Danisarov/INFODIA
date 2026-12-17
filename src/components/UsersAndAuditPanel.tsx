import React, { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Clock,
  Copy,
  Edit3,
  Eye,
  FilePlus2,
  History,
  LogIn,
  Printer,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  ActivityActionType,
  WorkspaceActivityLogDoc,
  WorkspaceInfo,
  WorkspaceMemberDoc,
  WorkspacePresenceDoc,
  WorkspaceRole,
} from '../types/infodia';
import {
  ensureWorkspaceInvite,
  getRoleLabelEs,
  removeWorkspaceMember,
  updateWorkspaceMemberRole,
} from '../lib/firebase';
import { formatDateTimeEs, toTimestampMillis } from '../utils/formatters';
import { isPresenceActive } from './ConnectedUsersBadge';

interface UsersAndAuditPanelProps {
  workspace: WorkspaceInfo;
  user: User | null;
  members: WorkspaceMemberDoc[];
  presenceList: WorkspacePresenceDoc[];
  activityLogs: WorkspaceActivityLogDoc[];
  effectiveBaseUrl: string;
}

const ACTION_META: Record<
  ActivityActionType,
  { label: string; badgeClass: string }
> = {
  login: {
    label: 'Ingreso',
    badgeClass: 'bg-emerald-950/70 text-emerald-200 border-emerald-600/50',
  },
  report_upload: {
    label: 'Subió reporte',
    badgeClass: 'bg-sky-950/70 text-sky-200 border-sky-600/50',
  },
  report_update: {
    label: 'Actualizó reporte',
    badgeClass: 'bg-indigo-950/70 text-indigo-200 border-indigo-600/50',
  },
  report_print: {
    label: 'Imprimió / PDF',
    badgeClass: 'bg-zinc-800/90 text-zinc-200 border-zinc-600/70',
  },
  report_delete: {
    label: 'Eliminó reporte',
    badgeClass: 'bg-rose-950/70 text-rose-200 border-rose-600/50',
  },
  role_change: {
    label: 'Cambio de rol',
    badgeClass: 'bg-amber-950/70 text-amber-200 border-amber-600/50',
  },
  settings_change: {
    label: 'Configuración',
    badgeClass: 'bg-zinc-800/90 text-zinc-300 border-zinc-600/70',
  },
};

function getRolePillClass(role: WorkspaceRole): string {
  if (role === 'owner') return 'bg-amber-950/70 text-amber-200 border-amber-600/50';
  if (role === 'editor') return 'bg-sky-950/70 text-sky-200 border-sky-600/50';
  return 'bg-zinc-800/90 text-zinc-300 border-zinc-700';
}

export const UsersAndAuditPanel: React.FC<UsersAndAuditPanelProps> = ({
  workspace,
  user,
  members,
  presenceList,
  activityLogs,
  effectiveBaseUrl,
}) => {
  const [userFilter, setUserFilter] = useState<string>('all');
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [copiedRoleInvite, setCopiedRoleInvite] = useState<'editor' | 'viewer' | null>(null);
  const [inviteLoading, setInviteLoading] = useState<'editor' | 'viewer' | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const isOwner = Boolean(user && workspace.role === 'owner' && workspace.ownerId === user.uid);
  const nowMs = Date.now();

  const presenceByUid = useMemo(() => {
    const map = new Map<string, WorkspacePresenceDoc>();
    presenceList.forEach((p) => map.set(p.uid, p));
    return map;
  }, [presenceList]);

  const userStatsByUid = useMemo(() => {
    const map = new Map<
      string,
      { lastLogAt: unknown; logins: number; modifications: number; prints: number }
    >();
    activityLogs.forEach((log) => {
      const curr = map.get(log.actorUid) || {
        lastLogAt: log.createdAt,
        logins: 0,
        modifications: 0,
        prints: 0,
      };
      if (
        (toTimestampMillis(log.createdAt) || 0) > (toTimestampMillis(curr.lastLogAt) || 0)
      ) {
        curr.lastLogAt = log.createdAt;
      }
      if (log.actionType === 'login') curr.logins += 1;
      else if (log.actionType === 'report_print') curr.prints += 1;
      else curr.modifications += 1;
      map.set(log.actorUid, curr);
    });
    return map;
  }, [activityLogs]);

  const lastSeenByUid = useMemo(() => {
    const map = new Map<string, unknown>();
    members.forEach((m) => {
      const pres = presenceByUid.get(m.uid);
      const stats = userStatsByUid.get(m.uid);
      const presMs = toTimestampMillis(pres?.lastSeenAt) || 0;
      const logMs = toTimestampMillis(stats?.lastLogAt) || 0;
      const joinMs = toTimestampMillis(m.joinedAt) || 0;
      if (presMs >= logMs && presMs >= joinMs && pres?.lastSeenAt) {
        map.set(m.uid, pres.lastSeenAt);
      } else if (logMs >= joinMs && stats?.lastLogAt) {
        map.set(m.uid, stats.lastLogAt);
      } else {
        map.set(m.uid, m.joinedAt);
      }
    });
    presenceList.forEach((p) => {
      if (!map.has(p.uid) && p.lastSeenAt) {
        map.set(p.uid, p.lastSeenAt);
      }
    });
    return map;
  }, [members, presenceByUid, userStatsByUid, presenceList]);

  const filterUserOptions = useMemo(() => {
    const map = new Map<string, string>();
    members.forEach((m) => map.set(m.uid, m.displayName));
    activityLogs.forEach((l) => {
      if (!map.has(l.actorUid)) map.set(l.actorUid, l.actorName);
    });
    return Array.from(map.entries()).map(([uid, name]) => ({ uid, name }));
  }, [members, activityLogs]);

  const filteredLogs = useMemo(() => {
    return activityLogs.filter((log) => {
      if (userFilter !== 'all' && log.actorUid !== userFilter) return false;
      if (actionFilter === 'login' && log.actionType !== 'login') return false;
      if (
        actionFilter === 'modifications' &&
        !['report_upload', 'report_update', 'report_delete'].includes(log.actionType)
      ) {
        return false;
      }
      if (actionFilter === 'prints' && log.actionType !== 'report_print') return false;
      if (
        actionFilter === 'admin' &&
        !['role_change', 'settings_change'].includes(log.actionType)
      ) {
        return false;
      }
      return true;
    });
  }, [activityLogs, userFilter, actionFilter]);

  const handleRoleChange = async (member: WorkspaceMemberDoc, newRole: 'editor' | 'viewer') => {
    if (!user || !isOwner || member.role === 'owner' || member.role === newRole) return;
    setUpdatingUid(member.uid);
    setActionError(null);
    try {
      await updateWorkspaceMemberRole(
        workspace.workspaceId,
        member.uid,
        member.displayName,
        newRole,
        user,
        workspace.role
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo cambiar el rol.');
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleRemoveMember = async (member: WorkspaceMemberDoc) => {
    if (!user || !isOwner || member.role === 'owner') return;
    setUpdatingUid(member.uid);
    setActionError(null);
    try {
      await removeWorkspaceMember(
        workspace.workspaceId,
        member.uid,
        member.displayName,
        user,
        workspace.role
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo quitar al usuario.');
    } finally {
      setUpdatingUid(null);
    }
  };

  const handleCopyRoleInvite = async (targetRole: 'editor' | 'viewer') => {
    if (!user || !isOwner) return;
    setInviteLoading(targetRole);
    setActionError(null);
    try {
      const code = await ensureWorkspaceInvite(workspace, user, targetRole);
      const url = `${effectiveBaseUrl}/?ws=${encodeURIComponent(
        workspace.workspaceId
      )}&code=${encodeURIComponent(code)}`;
      await navigator.clipboard.writeText(url);
      setCopiedRoleInvite(targetRole);
      setTimeout(() => setCopiedRoleInvite(null), 2500);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'No se pudo copiar el enlace.');
    } finally {
      setInviteLoading(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. User Role Definitions */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <ShieldCheck className="w-4 h-4 text-zinc-300" />
          <h3 className="text-sm font-semibold text-white">
            Tipos de Usuarios y Permisos en la Plataforma
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-zinc-900/75 border border-amber-700/40 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-950/80 text-amber-200 border border-amber-600/50">
                Administrador
              </span>
              <span className="text-[11px] font-medium text-zinc-300">Daniela Roa</span>
            </div>
            <p className="text-xs font-semibold text-white">Acceso total a todo</p>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Puede subir, actualizar, eliminar e imprimir reportes INFODIA, gestionar roles de usuarios, publicar en Google Sites y revisar el historial completo.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-900/75 border border-sky-700/40 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-sky-950/80 text-sky-200 border border-sky-600/50">
                Editor
              </span>
              <span className="text-[11px] font-medium text-zinc-300">Ramón Alfaro</span>
            </div>
            <p className="text-xs font-semibold text-white">Solo subir e imprimir reportes</p>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Puede cargar archivos INFODIA diarios/históricos e imprimir o descargar fichas PDF. No puede eliminar reportes ni modificar usuarios.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-zinc-900/75 border border-zinc-700/70 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-zinc-800 text-zinc-200 border border-zinc-600">
                Lector
              </span>
              <span className="text-[11px] font-medium text-zinc-400">Todo usuario adicional</span>
            </div>
            <p className="text-xs font-semibold text-white">Solo lectura operativa</p>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Todo usuario adicional que ingrese accede como Lector para visualizar tableros, flota, mapas e históricos sin realizar cambios.
            </p>
          </div>
        </div>
      </div>

      {/* 2. Registered Workspace Members + Last Connection Time */}
      <div className="border-t border-zinc-800/80 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-zinc-300" />
            <div>
              <h3 className="text-sm font-semibold text-white">
                Usuarios Registrados y Última Conexión ({members.length})
              </h3>
              <p className="text-[11px] text-zinc-400">
                Estado en tiempo real, permisos asignados y última hora de conexión registrada
              </p>
            </div>
          </div>

          {isOwner && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={inviteLoading !== null}
                onClick={() => handleCopyRoleInvite('editor')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-lg bg-sky-950/60 border border-sky-700/60 text-sky-100 hover:bg-sky-900/60 transition-colors cursor-pointer disabled:opacity-50"
              >
                {copiedRoleInvite === 'editor' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <UserPlus className="w-3.5 h-3.5" />
                )}
                {copiedRoleInvite === 'editor'
                  ? 'Enlace Editor copiado'
                  : 'Invitar Editor (Ramón Alfaro)'}
              </button>
              <button
                type="button"
                disabled={inviteLoading !== null}
                onClick={() => handleCopyRoleInvite('viewer')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-lg bg-zinc-900/90 border border-zinc-700/80 text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer disabled:opacity-50"
              >
                {copiedRoleInvite === 'viewer' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedRoleInvite === 'viewer'
                  ? 'Enlace Lector copiado'
                  : 'Invitar Lector (Adicional)'}
              </button>
            </div>
          )}
        </div>

        {actionError && (
          <div className="mb-3 p-2.5 rounded-lg bg-rose-950/60 border border-rose-700/60 text-xs text-rose-200">
            {actionError}
          </div>
        )}

        <div className="border border-zinc-800/80 rounded-xl overflow-hidden bg-black/50">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-800/80 bg-zinc-900/80 text-zinc-300">
                  <th className="py-2.5 px-3.5 font-medium">Usuario</th>
                  <th className="py-2.5 px-3.5 font-medium">Tipo / Rol</th>
                  <th className="py-2.5 px-3.5 font-medium">Estado</th>
                  <th className="py-2.5 px-3.5 font-medium">Última hora de conexión</th>
                  <th className="py-2.5 px-3.5 font-medium text-right">Actividad</th>
                  {isOwner && <th className="py-2.5 px-3.5 font-medium text-right">Gestión</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/80">
                {members.length === 0 ? (
                  <tr>
                    <td colSpan={isOwner ? 6 : 5} className="py-6 px-4 text-center text-zinc-400">
                      Sin usuarios registrados en este espacio.
                    </td>
                  </tr>
                ) : (
                  members.map((m) => {
                    const pres = presenceByUid.get(m.uid);
                    const online = Boolean(pres && isPresenceActive(pres, nowMs));
                    const lastSeenVal = lastSeenByUid.get(m.uid);
                    const stats = userStatsByUid.get(m.uid);
                    const isMe = Boolean(user && m.uid === user.uid);

                    return (
                      <tr key={m.uid} className="hover:bg-zinc-900/50 transition-colors">
                        <td className="py-2.5 px-3.5">
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                online ? 'bg-emerald-400' : 'bg-zinc-600'
                              }`}
                            />
                            <div className="min-w-0">
                              <span className="font-medium text-white">
                                {m.displayName}
                              </span>
                              {isMe && (
                                <span className="ml-1.5 text-[10px] text-zinc-400">(Tú)</span>
                              )}
                              {online && pres?.currentView && (
                                <span className="block text-[10px] text-emerald-300/90">
                                  Viendo: {pres.currentView}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3.5">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${getRolePillClass(
                              m.role
                            )}`}
                          >
                            {getRoleLabelEs(m.role)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5 whitespace-nowrap">
                          {online ? (
                            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                              En línea
                            </span>
                          ) : (
                            <span className="text-[11px] text-zinc-400">Desconectado</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 whitespace-nowrap font-mono text-[11px] text-zinc-200">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3 h-3 text-zinc-400 shrink-0" />
                            {formatDateTimeEs(lastSeenVal)}
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5 text-right whitespace-nowrap text-[11px] text-zinc-300">
                          <span className="font-mono">
                            {stats?.logins || 0} ing · {stats?.modifications || 0} mod ·{' '}
                            {stats?.prints || 0} imp
                          </span>
                        </td>
                        {isOwner && (
                          <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                            {m.role === 'owner' ? (
                              <span className="text-[11px] text-zinc-500">Acceso total</span>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <select
                                  aria-label={`Cambiar rol de ${m.displayName}`}
                                  disabled={updatingUid === m.uid}
                                  value={m.role}
                                  onChange={(e) =>
                                    handleRoleChange(m, e.target.value as 'editor' | 'viewer')
                                  }
                                  className="px-2 py-1 text-[11px] bg-zinc-900 border border-zinc-700 rounded text-white focus:outline-none focus:border-zinc-500"
                                >
                                  <option value="editor">Editor</option>
                                  <option value="viewer">Lector</option>
                                </select>
                                <button
                                  type="button"
                                  disabled={updatingUid === m.uid}
                                  onClick={() => handleRemoveMember(m)}
                                  title={`Quitar acceso a ${m.displayName}`}
                                  className="p-1 text-zinc-400 hover:text-rose-400 rounded hover:bg-zinc-800 cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 3. Login & Modification Audit History */}
      <div className="border-t border-zinc-800/80 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-zinc-300" />
            <div>
              <h3 className="text-sm font-semibold text-white">
                Historial de Ingresos y Modificaciones ({filteredLogs.length})
              </h3>
              <p className="text-[11px] text-zinc-400">
                Registro cronológico por usuario con fecha, acción y última hora de conexión
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrar historial por usuario"
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-zinc-900/90 border border-zinc-700/80 rounded-lg text-zinc-100"
            >
              <option value="all">Todos los usuarios</option>
              {filterUserOptions.map((u) => (
                <option key={u.uid} value={u.uid}>
                  {u.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar historial por tipo"
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-zinc-900/90 border border-zinc-700/80 rounded-lg text-zinc-100"
            >
              <option value="all">Todos los eventos</option>
              <option value="login">Ingresos</option>
              <option value="modifications">Subidas y modificaciones</option>
              <option value="prints">Impresiones / PDF</option>
              <option value="admin">Roles y configuración</option>
            </select>
          </div>
        </div>

        <div className="border border-zinc-800/80 rounded-xl overflow-hidden bg-black/50">
          <div className="max-h-72 overflow-y-auto overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-10 bg-zinc-900/95 backdrop-blur-sm">
                <tr className="border-b border-zinc-800/80 text-zinc-300">
                  <th className="py-2 px-3.5 font-medium">Fecha y Hora</th>
                  <th className="py-2 px-3.5 font-medium">Usuario</th>
                  <th className="py-2 px-3.5 font-medium">Acción</th>
                  <th className="py-2 px-3.5 font-medium">Detalle / Archivo</th>
                  <th className="py-2 px-3.5 font-medium whitespace-nowrap">Últ. Conexión</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/75">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-zinc-400">
                      No hay registros de ingresos o modificaciones para el filtro actual.
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log) => {
                    const meta = ACTION_META[log.actionType] || ACTION_META.settings_change;
                    const userLastSeen = lastSeenByUid.get(log.actorUid) || log.createdAt;
                    return (
                      <tr key={log.logId} className="hover:bg-zinc-900/45 transition-colors">
                        <td className="py-2 px-3.5 whitespace-nowrap font-mono text-[11px] text-zinc-300">
                          {formatDateTimeEs(log.createdAt)}
                        </td>
                        <td className="py-2 px-3.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-white">{log.actorName}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] border ${getRolePillClass(
                                log.actorRole
                              )}`}
                            >
                              {getRoleLabelEs(log.actorRole)}
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${meta.badgeClass}`}
                          >
                            {log.actionType === 'login' && <LogIn className="w-3 h-3" />}
                            {log.actionType === 'report_upload' && <FilePlus2 className="w-3 h-3" />}
                            {log.actionType === 'report_update' && <Edit3 className="w-3 h-3" />}
                            {log.actionType === 'report_print' && <Printer className="w-3 h-3" />}
                            {log.actionType === 'report_delete' && <Trash2 className="w-3 h-3" />}
                            {log.actionType === 'role_change' && <ShieldCheck className="w-3 h-3" />}
                            {log.actionType === 'settings_change' && <Eye className="w-3 h-3" />}
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-2 px-3.5 max-w-[260px]">
                          <p className="text-zinc-200 truncate font-medium" title={log.targetLabel}>
                            {log.targetLabel || '—'}
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate" title={log.details}>
                            {log.details}
                          </p>
                        </td>
                        <td className="py-2 px-3.5 whitespace-nowrap font-mono text-[11px] text-zinc-400">
                          {formatDateTimeEs(userLastSeen)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
