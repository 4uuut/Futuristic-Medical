# Firestore Security Rules Specification

## 1. Data Invariants
1. **Default-Deny Catch-All**: Every path not explicitly matched under `/databases/{database}/documents` is denied for all reads and writes.
2. **Verified Admin Writes**: Only verified Google-authenticated administrators (`bisma4qmal7@gmail.com`, `hpopporeno84g@gmail.com` with `email_verified == true` or an entry in `/admins/{uid}`) may create, update, or delete synced SAMD collections, CSV batches, rollback snapshots, and activity logs.
3. **Public Read Isolation (Zero PII)**: Public visitors on AI Studio and Vercel may `get` non-PII documents in `samd_public_meta`, `samd_roster_chunks`, `samd_site_config`, and `samd_public_hub` strictly by deterministic ID where `resource.data.isPublic == true`. Admin/audit collections (`admins`, `samd_csv_batches`, `samd_batch_snapshots`, `samd_activity_logs`) are strictly restricted to authenticated admins.
4. **Path ID & Payload Boundary Hardening**: Every document ID path variable is validated with `isValidId()` (`<= 128` chars, `^[a-zA-Z0-9_\-]+$`), every string enforces `.size()` limits, every list enforces `.size()` limits and first-element type checks, and every timestamp enforces `request.time`.
5. **Identity & Temporal Integrity**: All write operations require `updatedByUid == request.auth.uid` or `ownerUid == request.auth.uid`, and server-enforced `request.time` on `createdAt`/`updatedAt`.

## 2. Dirty Dozen Payloads (Denied by Rules)
1. Unauthenticated `create` on `/samd_public_meta/current` -> `PERMISSION_DENIED`
2. Unverified email (`email_verified: false`) attempting `update` on `/samd_site_config/current` -> `PERMISSION_DENIED`
3. Non-admin signed-in user attempting `create` on `/admins/{theirUid}` (privilege escalation) -> `PERMISSION_DENIED`
4. Shadow field injection (`isSuperAdmin: true`) on `/samd_csv_batches/batch-1` -> `PERMISSION_DENIED` (`hasOnly` check)
5. Spoofed `ownerUid` (`ownerUid: "other-uid"`) on `/samd_activity_logs/log-1` -> `PERMISSION_DENIED`
6. Forged client `createdAt` timestamp (`createdAt != request.time`) on `/samd_csv_batches/batch-1` -> `PERMISSION_DENIED`
7. Oversized `items` array (>200 items) on `/samd_roster_chunks/members_0` -> `PERMISSION_DENIED`
8. Invalid first element (`items: ["bad-string"]`) on `/samd_roster_chunks/members_0` -> `PERMISSION_DENIED`
9. Oversized document ID (`>128` chars or invalid chars like `../`) -> `PERMISSION_DENIED`
10. Unauthenticated `get` on `/admins/{uid}` (PII leak attempt) -> `PERMISSION_DENIED`
11. Unauthenticated `list` on `/samd_csv_batches` -> `PERMISSION_DENIED`
12. `update` mutating immutable `createdAt` or `ownerUid` on `/samd_csv_batches/{batchId}` -> `PERMISSION_DENIED`
