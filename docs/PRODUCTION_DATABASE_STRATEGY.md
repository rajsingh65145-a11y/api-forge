# APIForge — Production Database Strategy ($0/month Budget)

## 1. Current Staging Limitation

The staging database (`apiforge-staging-db` on Render PostgreSQL Free) **expires 30 days after creation (January 30, 2027)** and has no automated backups. It must **never** be used as a permanent production database.

---

## 2. Free-Tier Managed PostgreSQL Comparison ($0/month)

| Provider | Free Plan Expiry | Storage | Compute / Sleep Policy | Connection Pooling | Automated Backups | Production Suitability ($0) |
|---|---|---|---|---|---|---|
| **Render PostgreSQL Free** | **30 days** (+14d grace) | `1 GB` | Always-on (until 30d expiry) | None | None (`pg_dump` only) | **Not suitable** for production due to 30-day deletion. |
| **Neon Free** | **No 30-day expiry** | `0.5 GB` | Scales to zero after 5 min idle (cold start) | Built-in PgBouncer pooler | Point-in-time history (short window on Free) | **Recommended $0 option** for low-traffic production, with cold-start & `0.5 GB` limits. |
| **Supabase Free** | **No 30-day expiry** | `500 MB` | Pauses after **7 days** of inactivity | Built-in Supavisor pooler | None on Free (`pg_dump` only) | Viable if kept active, but 7-day pause requires manual wake-up. |

**Recommendation ($0 Budget)**: **Neon Free** (non-expiring, built-in connection pooling, Singapore/APAC region availability).  
**Honest Limitation**: No `$0/month` database provides zero-cold-start SLA + multi-week automated PITR backups + high storage; upgrading to a paid tier (`$6–$19/mo`) is required when SLA or >0.5 GB storage is needed.

---

## 3. Schema, Reliability & Maintenance

- **Ownership Isolation**: Every user-owned table (`Collection`, `Folder`, `Request`, `RequestHistory`, `Environment`, `UserSettings`, `RevokedToken`) is scoped by `userId` with `onDelete: Cascade`.
- **Indexes**: Indexed on `userId`, `(userId, executedAt DESC)`, `collectionId`, `folderId`, `(userId, method)`, `(userId, status)`, `(userId, success)`, and `RevokedToken(expiresAt)`.
- **RevokedToken Pruning**: `server.ts` runs `pruneExpiredRevokedTokens()` every 6 hours (`DELETE FROM "RevokedToken" WHERE "expiresAt" < NOW()`) using an `.unref()` timer.

---

## 4. Backup, Restore, Migration & Recovery Procedures

- **Logical Backup** (`pg_dump`):
  ```bash
  pg_dump "$DIRECT_DATABASE_URL" --format=custom --no-owner --no-acl -f apiforge_backup_$(date +%F).dump
  ```
- **Logical Restore** (`pg_restore`):
  ```bash
  pg_restore --dbname="$DIRECT_DATABASE_URL" --clean --if-exists --no-owner --no-acl apiforge_backup_YYYY-MM-DD.dump
  ```
- **Production Migrations**: Always run `npx prisma migrate deploy` (never `migrate dev` or `migrate reset`).
- **Encryption Key Backup**: Store `ENVIRONMENT_ENCRYPTION_KEY` in an offline/vault backup separate from the database; losing it permanently prevents decrypting `EnvironmentVariable` secrets (`isSecret = true`).
