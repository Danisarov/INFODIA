import React, { useEffect, useMemo, useState } from 'react';
import { Users } from 'lucide-react';
import type { WorkspacePresenceDoc, WorkspaceRole } from '../types/infodia';
import { getRoleLabelEs } from '../lib/firebase';
import { formatShortTimeEs, toTimestampMillis } from '../utils/formatters';

interface ConnectedUsersBadgeProps {
  presenceList: WorkspacePresenceDoc[];
  currentUserUid: string;
  totalMembersCount: number;
}

const ONLINE_STALE_MS = 120_000;

export function isPresenceActive(p: WorkspacePresenceDoc, nowMs: number): boolean {
  if (!p.online) return false;
  const lastMs = toTimestampMillis(p.lastSeenAt);
  if (lastMs === null) return true; // Local optimistic serverTimestamp pending
  return nowMs - lastMs <= ONLINE_STALE_MS;
}

function getRoleBadgeClass(role: WorkspaceRole): string {
  if (role === 'owner') {
    return 'bg-amber-950/70 text-amber-200 border-amber-600/50';
  }
  if (role === 'editor') {
    return 'bg-sky-950/70 text-sky-200 border-sky-600/50';
  }
  return 'bg-zinc-800/90 text-zinc-300 border-zinc-700';
}

export const ConnectedUsersBadge: React.FC<ConnectedUsersBadgeProps> = ({
  presenceList,
  currentUserUid,
  totalMembersCount,
}) => {
  const [open, setOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const onlineUsers = useMemo(() => {
    const active = presenceList.filter((p) => isPresenceActive(p, nowMs));
    const roleRank: Record<WorkspaceRole, number> = { owner: 0, editor: 1, viewer: 2 };
    return active.sort((a, b) => {
      if (a.uid === currentUserUid && b.uid !== currentUserUid) return -1;
      if (b.uid === currentUserUid && a.uid !== currentUserUid) return 1;
      const rDiff = roleRank[a.role] - roleRank[b.role];
      if (rDiff !== 0) return rDiff;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [presenceList, nowMs, currentUserUid]);

  const count = onlineUsers.length;

  return (
    <div
      className="no-print fixed bottom-4 right-4 z-40"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      {/* Hover Tooltip Balloon (Globo) */}
      {open && (
        <div
          role="tooltip"
          className="absolute bottom-full right-0 mb-2.5 w-80 bg-zinc-950/95 backdrop-blur-md border border-zinc-700/85 rounded-xl shadow-2xl overflow-hidden"
        >
          <div className="px-3.5 py-2.5 border-b border-zinc-800/80 bg-black/70 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <span className="text-xs font-semibold text-white">
                Usuarios conectados ({count})
              </span>
            </div>
            <span className="text-[10px] text-zinc-400 font-mono">
              {Math.max(totalMembersCount, count)} en equipo
            </span>
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-zinc-800/70">
            {onlineUsers.length === 0 ? (
              <div className="px-3.5 py-4 text-xs text-zinc-400 text-center">
                Sincronizando usuarios conectados...
              </div>
            ) : (
              onlineUsers.map((u) => {
                const isMe = u.uid === currentUserUid;
                return (
                  <div key={u.uid} className="px-3.5 py-2.5 flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2 min-w-0">
                      <span className="mt-1.5 w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-white truncate">
                          {u.displayName}{' '}
                          {isMe && <span className="text-[10px] text-zinc-400">(Tú)</span>}
                        </p>
                        <p className="text-[10px] text-zinc-400 truncate mt-0.5">
                          Vista: {u.currentView || 'INFODIA'} · Desde {formatShortTimeEs(u.connectedAt)} hrs
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-medium border shrink-0 ${getRoleBadgeClass(
                        u.role
                      )}`}
                    >
                      {getRoleLabelEs(u.role)}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Corner Badge */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Usuarios conectados: ${count}`}
        className="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-zinc-950/90 backdrop-blur-md border border-zinc-700/80 shadow-xl text-xs text-zinc-100 hover:border-emerald-500/60 transition-colors cursor-pointer"
      >
        <span className="relative flex h-2.5 w-2.5 shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-400" />
        </span>
        <Users className="w-3.5 h-3.5 text-zinc-300 shrink-0" />
        <span className="font-oswald text-sm font-semibold text-white tabular-nums">
          {count}
        </span>
        <span className="text-zinc-300 whitespace-nowrap">
          {count === 1 ? 'conectado' : 'conectados'}
        </span>
      </button>
    </div>
  );
};
