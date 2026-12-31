# Database Documentation

APIForge uses **PostgreSQL** with **Prisma ORM 6** (`server/prisma/schema.prisma`).

---

## Models & Relationships

- **`User`**: Core account (`id`, `email` unique, `name`, `passwordHash`, timestamps). Owns all user-scoped resources via `onDelete: Cascade`.
- **`UserSettings`**: One-to-one with `User` (`requestTimeoutMs`, `followRedirects`, `prettyPrintJson`, `editorFontSize`, `activeEnvironmentId`).
- **`Collection`**: User-owned request collection (`userId`, `name`, `description`).
- **`Folder`**: Nested folders within a `Collection` (`collectionId`, self-relation `parentId` via `FolderHierarchy` with `onDelete: Cascade`). Deleting a folder moves contained requests to collection root (`folderId: null`) inside a transaction.
- **`Request`**: Saved API request (`collectionId`, optional `folderId` with `onDelete: SetNull`, `method`, `url`, `params`, `headers`, `bodyType`, `body`, `auth`).
- **`RequestHistory`**: Execution audit log (`userId`, sanitized request/response fields, `authType`, `status`, `timeMs`, `sizeBytes`, `success`, `errorCategory`, `executedAt`). Indexed on `(userId)`, `(userId, executedAt DESC)`, `(executedAt)`, `(userId, method)`, `(userId, status)`, and `(userId, success)`.
- **`Environment` & `EnvironmentVariable`**: User-owned environments (`@@unique([userId, name])`) and variables (`@@unique([environmentId, key])`, `isSecret`, `enabled`, `description`).
- **`RevokedToken`**: Server-side JWT revocation list (`jti` unique, `userId`, `expiresAt`, `revokedAt`), indexed on `userId` and `expiresAt`.

---

## Local PostgreSQL Setup

Create a dedicated `apiforge` database (for example, inside a PostgreSQL 17 Docker container):

```sql
CREATE DATABASE apiforge;
```

Configure `DATABASE_URL` in `server/.env`, then validate and generate the Prisma Client:

```bash
cd server
npx prisma validate
npx prisma generate
```

---

## Migration Workflow

### Development
Use `migrate dev` when creating or applying migrations locally:
```bash
cd server
npx prisma migrate dev --name <migration_name>
```

### Production
**Never** run `prisma migrate dev` or `prisma migrate reset` against production. Use `migrate deploy` to apply committed migrations non-destructively:
```bash
cd server
npx prisma migrate deploy
```

---

## Backup, Recovery & Encryption Keys

- **Database Backups**: Enable automated daily snapshots and Point-in-Time Recovery (PITR) on your managed PostgreSQL provider. Test restores periodically into a staging database.
- **Encryption Key Backup**: `EnvironmentVariable` rows with `isSecret = true` are encrypted with `ENVIRONMENT_ENCRYPTION_KEY` (AES-256-GCM). **If `ENVIRONMENT_ENCRYPTION_KEY` is lost, all stored secret variable values become permanently unrecoverable.** Store it in a secure vault with offline backup.
- **Connection Pooling**: For managed/serverless PostgreSQL providers (e.g., Neon, Supabase, Render), configure connection pooling (`?connection_limit=10` or pooler URL) in `DATABASE_URL` and use the direct connection URL for `prisma migrate deploy` if required by the provider.

---

## RevokedToken Cleanup Strategy

- Once `RevokedToken.expiresAt < NOW()`, the JWT's own `exp` claim is expired and rejected by `jwt.verify` before any database lookup.
- Periodically prune expired rows via a scheduled cron or database maintenance job:
  ```sql
  DELETE FROM "RevokedToken" WHERE "expiresAt" < NOW();
  ```
- The existing `@@index([expiresAt])` index keeps this cleanup fast without blocking authentication queries.
