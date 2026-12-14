# Security Specification — INFODIA Fleet & Catch Analytics

## 1. Data Invariants
1. **Default Deny**: All unspecified paths under `/databases/{database}/documents` are denied (`allow read, write: if false;`).
2. **PII Isolation**: User email addresses are stored exclusively in `/users/{userId}/private/profile` and are readable/writable only when `request.auth.uid == userId`.
3. **Workspace Ownership & Membership**: Only the workspace `ownerId` can create/modify/delete the workspace or issue/revoke invite tokens. Subcollections (`/reports/`, `/members/`) require parent membership verification via `exists()`/`get()`.
4. **Role Escalation Prevention**: Users joining via invite can only acquire the exact `role` (`viewer` or `editor`) recorded on an active invite document; they cannot self-assign `owner`.
5. **Report Integrity & Bounds**: Every INFODIA report must include `reportDate` matching `^[0-9]{4}-[0-9]{2}-[0-9]{2}$`, `year` between 2020 and 2100, `month` 1..12, `day` 1..31, bounded arrays (`pamFleet.size() <= 30`, `descargasPam.size() <= 60`, `artesanalesDiarios.size() <= 35`, `flotaTerceros.size() <= 100`, `resumenAnual.size() <= 15`), and server timestamps (`createdAt == request.time`, `updatedAt == request.time`).
6. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)
1. **Unauthenticated read on reports**: Anonymous user tries `get(/workspaces/ws1/reports/2026-12-13)`.
2. **Cross-user PII read**: User B tries `get(/users/userA/private/profile)`.
3. **Blanket list on workspaces**: User tries `list(/workspaces)` without `where('ownerId', '==', uid)`.
4. **Blanket list on invites**: User tries `list(/workspaces/ws1/invites)` to enumerate share codes.
5. **Self-promotion to owner**: User B joins `/workspaces/ws1/members/userB` with `role: "owner"` when `workspaces/ws1.ownerId == userA`.
6. **Fake invite join**: User B joins `/workspaces/ws1/members/userB` with `inviteCode: "invalid_code"`.
7. **Shadow field injection on report create**: Editor creates report with extra ghost key `isAdminApproved: true`.
8. **Shadow field injection on report update**: Editor updates report modifying `uploadedBy` or `createdAt`.
9. **Viewer write attempt**: Member with `role: "viewer"` attempts `create` or `update` on `/workspaces/ws1/reports/2026-12-13`.
10. **ID Poisoning**: Attacker attempts `create` on `/workspaces/ws1/reports/` with 500-char invalid ID containing `$` or spaces.
11. **Timestamp Forgery**: Editor creates report with backdated `createdAt` not equal to `request.time`.
12. **Array Exhaustion**: Editor submits `flotaTerceros` with > 100 elements or non-map element `[ "evil" ]`.
