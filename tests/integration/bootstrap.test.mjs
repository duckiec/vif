import { createHash, randomBytes } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import {
  bootstrapFirstRun,
  createDb,
  createPool,
  defaultSeedBatches,
  loadRootEnv as loadDbEnv,
  resetPassword,
  resolveDatabaseConfig,
  runMigrations,
  runSeedBatches,
} from "../../packages/db/dist/index.js";
import { hashPassword } from "../../packages/domain/dist/index.js";

loadRootEnv();
loadDbEnv();

async function withTempDatabase(callback) {
  const base = resolveDatabaseConfig();
  const baseUrl = new URL(base.connectionString);
  const adminUrl = new URL(baseUrl);
  adminUrl.pathname = "/postgres";
  const adminPool = createPool({ ...base, connectionString: adminUrl.toString(), max: 1 });
  const name = `vif_step043_${randomBytes(6).toString("hex")}`;
  await adminPool.query(`create database "${name}"`);
  const dbUrl = new URL(baseUrl);
  dbUrl.pathname = `/${name}`;
  const pool = createPool({ ...base, connectionString: dbUrl.toString(), max: 4 });
  try {
    return await callback({ pool, url: dbUrl.toString(), name });
  } finally {
    await pool.end().catch(() => undefined);
    await adminPool
      .query(
        "select pg_terminate_backend(pid) from pg_stat_activity where datname = $1 and pid <> pg_backend_pid()",
        [name],
      )
      .catch(() => undefined);
    await adminPool.query(`drop database if exists "${name}"`).catch(() => undefined);
    await adminPool.end();
  }
}

async function withTempApp(databaseUrl, callback) {
  // biome-ignore lint/suspicious/noUndeclaredEnvVars: test points the API at a throwaway database.
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = databaseUrl;
  let app;
  try {
    app = await createApp();
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    return await callback(app);
  } finally {
    if (app) {
      await app.close();
    }
    if (previous === undefined) {
      // biome-ignore lint/suspicious/noUndeclaredEnvVars: test restores the prior API database env.
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = previous;
    }
  }
}

async function withoutEmailEnv(callback) {
  const keys = [
    "SMTP_HOST",
    "SMTP_PORT",
    "SMTP_USER",
    "SMTP_PASS",
    "SMTP_FROM",
    "SMTP_FROM_EMAIL",
    "POSTMARK_SERVER_TOKEN",
    "POSTMARK_MODE",
  ];
  const previous = new Map(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) {
    delete process.env[key];
  }
  try {
    return await callback();
  } finally {
    for (const key of keys) {
      const value = previous.get(key);
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
}

function api(app) {
  return async (method, url, options = {}) => {
    const headers = { ...(options.headers ?? {}) };
    if (options.token) {
      headers.authorization = `Bearer ${options.token}`;
    }
    if (options.cookie) {
      headers.cookie = options.cookie;
    }
    return app.inject({
      method,
      url,
      ...(options.payload !== undefined ? { payload: options.payload } : {}),
      headers,
    });
  };
}

function extractCookie(response) {
  const header = response.headers["set-cookie"];
  const value = Array.isArray(header) ? header[0] : header;
  return typeof value === "string" ? value : undefined;
}

async function createLegacyMigrationsFolder() {
  const tempDir = await mkdtemp(join(tmpdir(), "vif-legacy-migrations-"));
  const source = join(process.cwd(), "packages/db/migrations");
  const folder = join(tempDir, "migrations");
  await mkdir(folder);
  await mkdir(join(folder, "meta"));
  for (const entry of await readdir(source)) {
    if (!entry.endsWith(".sql") || entry.startsWith("0018_")) {
      continue;
    }
    await copyFile(join(source, entry), join(folder, entry));
  }
  const journal = JSON.parse(await readFile(join(source, "meta", "_journal.json"), "utf8"));
  journal.entries = journal.entries.filter((entry) => entry.tag !== "0018_auth_bootstrap");
  await writeFile(join(folder, "meta", "_journal.json"), JSON.stringify(journal, null, 2), "utf8");
  return {
    folder,
    cleanup: () => rm(tempDir, { recursive: true, force: true }),
  };
}

describe("STEP-043 first-run bootstrap, optional email identity, and recovery", () => {
  it("AT-BOOT-01 fresh DB bootstrap prints one-time credentials, logs in without email, and needs no SMTP", async () => {
    await withoutEmailEnv(async () => {
      await withTempDatabase(async ({ pool, url }) => {
        const db = createDb(pool);
        await runMigrations(db);

        const safeSeed = await runSeedBatches({ db, pool }, defaultSeedBatches);
        expect(safeSeed.applied).toBe(1);
        expect((await pool.query("select id from tenant")).rows).toEqual([]);
        expect((await pool.query("select id from app_user")).rows).toEqual([]);

        const boot = await bootstrapFirstRun(pool, {
          tenantName: "Bistro Bootstrap",
          venueName: "Salle Principale",
          ownerName: "Propriétaire Test",
          username: "Patron.Test",
          locale: "fr-CA",
        });
        expect(boot.passwordGenerated).toBe(true);
        expect(boot.password).toMatch(/^[A-Za-z0-9_-]{20,}$/);
        expect(boot.username).toBe("patron.test");
        expect(boot.email).toBeNull();
        expect(boot.venueSlug).toBe("salle-principale");

        const userRow = await pool.query(
          "select email, username, name, password_hash, mfa_enabled, locale from app_user where id = $1",
          [boot.ownerId],
        );
        expect(userRow.rows[0]).toMatchObject({
          email: null,
          username: "patron.test",
          name: "Propriétaire Test",
          mfa_enabled: false,
          locale: "fr-CA",
        });
        expect(userRow.rows[0].password_hash.startsWith("$argon2id$")).toBe(true);
        expect(userRow.rows[0].password_hash).not.toContain(boot.password);
        const membership = await pool.query(
          "select tenant_id, venue_id, role from membership where user_id = $1",
          [boot.ownerId],
        );
        expect(membership.rows).toEqual([
          { tenant_id: boot.tenantId, venue_id: null, role: "owner" },
        ]);
        const audit = await pool.query(
          "select action, entity, after from audit_event where entity_id = $1",
          [boot.tenantId],
        );
        expect(audit.rows).toEqual([
          {
            action: "auth.bootstrap",
            entity: "tenant",
            after: { venueId: boot.venueId, username: "patron.test" },
          },
        ]);
        expect(JSON.stringify(audit.rows)).not.toContain(boot.password);

        await expect(
          bootstrapFirstRun(pool, {
            tenantName: "Second",
            venueName: "Second Venue",
            ownerName: "Second Owner",
            username: "second.owner",
          }),
        ).rejects.toThrow(/already initialized/i);

        await withTempApp(url, async (app) => {
          const call = api(app);
          const invalid = await call("POST", "/v1/auth/login", {
            payload: { password: "missing-identity" },
          });
          expect(invalid.statusCode).toBe(422);

          const login = await call("POST", "/v1/auth/login", {
            payload: { username: "Patron.Test", password: boot.password },
          });
          expect(login.statusCode, login.body).toBe(200);
          const session = login.json();
          expect(session.user).toMatchObject({
            username: "patron.test",
            email: null,
            name: "Propriétaire Test",
            locale: "fr-CA",
          });
          expect(session.roles).toEqual(["owner"]);
          expect(session.tenant.id).toBe(boot.tenantId);
          expect(session.venues.map((venue) => venue.id)).toEqual([boot.venueId]);
          expect(extractCookie(login)).toContain("HttpOnly");
          const token = session.token;

          const me = await call("GET", "/v1/me", { token });
          expect(me.statusCode, me.body).toBe(200);
          expect(me.json().user).toMatchObject({ username: "patron.test", email: null });
          expect(me.json().venues).toEqual([
            expect.objectContaining({
              id: boot.venueId,
              name: "Salle Principale",
              roles: ["owner"],
            }),
          ]);

          const unknown = await call("POST", "/v1/auth/login", {
            payload: { email: "nobody@example.test", password: boot.password },
          });
          expect(unknown.statusCode).toBe(401);
          expect(unknown.json().detail).toBe("Invalid credentials.");

          const inviteResponse = await call("POST", `/v1/tenants/${boot.tenantId}/invites`, {
            token,
            payload: {
              name: "Cuisinier Test",
              role: "kitchen",
              username: "Cuisinier.Test",
              venueId: boot.venueId,
            },
          });
          expect(inviteResponse.statusCode, inviteResponse.body).toBe(201);
          const invite = inviteResponse.json();
          expect(invite).toMatchObject({
            email: null,
            username: "cuisinier.test",
            role: "kitchen",
          });
          expect(invite.invitePath).toBe(`/invite/${invite.token}`);

          const preview = await call("GET", `/v1/auth/invites/${invite.token}`);
          expect(preview.statusCode, preview.body).toBe(200);
          expect(preview.json()).toMatchObject({
            email: null,
            username: "cuisinier.test",
            role: "kitchen",
            venueName: "Salle Principale",
            tenantName: "Bistro Bootstrap",
          });

          const accepted = await call("POST", "/v1/auth/invites/accept", {
            payload: {
              token: invite.token,
              username: "cuisinier.test",
              name: "Cuisinier Test",
              password: "Cuisinier-Pass-2026!",
              locale: "fr-CA",
            },
          });
          expect(accepted.statusCode, accepted.body).toBe(200);
          expect(accepted.json().user).toMatchObject({
            email: null,
            username: "cuisinier.test",
            name: "Cuisinier Test",
          });
          expect(accepted.json().roles).toEqual(["kitchen"]);

          const kitchenLogin = await call("POST", "/v1/auth/login", {
            payload: { username: "cuisinier.test", password: "Cuisinier-Pass-2026!" },
          });
          expect(kitchenLogin.statusCode, kitchenLogin.body).toBe(200);
          expect(kitchenLogin.json().user).toMatchObject({
            email: null,
            username: "cuisinier.test",
          });

          // Offline admin recovery: revoke sessions, clear lockout, reset MFA.
          const firstReset = await resetPassword(pool, { identifier: "patron.test" });
          expect(firstReset.userId).toBe(boot.ownerId);
          expect(firstReset.passwordGenerated).toBe(true);
          expect(firstReset.password).toMatch(/^[A-Za-z0-9_-]{20,}$/);
          expect(firstReset.sessionsRevoked).toBeGreaterThanOrEqual(1);
          const revoked = await call("GET", "/v1/me", { token });
          expect(revoked.statusCode).toBe(401);

          for (let attempt = 1; attempt <= 4; attempt += 1) {
            const wrong = await call("POST", "/v1/auth/login", {
              payload: { username: "patron.test", password: `wrong-password-${attempt}` },
            });
            expect(wrong.statusCode).toBe(401);
          }
          const locked = await call("POST", "/v1/auth/login", {
            payload: { username: "patron.test", password: "wrong-password-5" },
          });
          expect(locked.statusCode).toBe(423);

          await pool.query(
            "update app_user set mfa_enabled = true, mfa_secret = 'SECRETSECRET' where id = $1",
            [boot.ownerId],
          );
          const recovery = await resetPassword(pool, {
            identifier: "patron.test",
            resetMfa: true,
          });
          expect(recovery.mfaReset).toBe(true);
          expect(recovery.password).toMatch(/^[A-Za-z0-9_-]{20,}$/);
          const recovered = await call("POST", "/v1/auth/login", {
            payload: { username: "patron.test", password: recovery.password },
          });
          expect(recovered.statusCode, recovered.body).toBe(200);
          expect(recovered.json().user).toMatchObject({
            username: "patron.test",
            email: null,
            mfaEnabled: false,
          });
          const resetRows = await pool.query(
            "select after from audit_event where action = 'auth.password_reset' order by created_at asc",
          );
          expect(resetRows.rows).toHaveLength(2);
          expect(JSON.stringify(resetRows.rows)).not.toContain(recovery.password);
          expect(JSON.stringify(resetRows.rows)).not.toContain(firstReset.password);

          await expect(resetPassword(pool, { identifier: "missing.person" })).rejects.toThrow(
            /No account found/,
          );
        });
      });
    });
  });

  it("AT-BOOT-02 migration 0018 preserves existing email-only users/invites and keeps email login compatible", async () => {
    const legacy = await createLegacyMigrationsFolder();
    try {
      await withTempDatabase(async ({ pool, url }) => {
        const db = createDb(pool);
        await runMigrations(db, legacy.folder);

        const emailBefore = await pool.query(
          "select is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'app_user' and column_name = 'email'",
        );
        expect(emailBefore.rows[0].is_nullable).toBe("NO");
        const usernameBefore = await pool.query(
          "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'app_user' and column_name = 'username'",
        );
        expect(usernameBefore.rows).toHaveLength(0);

        const password = "Legacy-Password-2026!";
        const hash = await hashPassword(password);
        await pool.query("insert into tenant (id, name) values ('ten_legacy', 'Legacy Tenant')");
        await pool.query(
          "insert into venue (id, tenant_id, name, slug) values ('ven_legacy', 'ten_legacy', 'Legacy Venue', 'legacy-venue')",
        );
        await pool.query(
          `insert into app_user (id, email, name, password_hash, locale) values
             ('usr_legacy_owner', 'legacy.owner@test.vif.example', 'Legacy Owner', $1, 'fr-CA'),
             ('usr_legacy_second', 'legacy.second@test.vif.example', 'Legacy Second', $1, 'en-CA')`,
          [hash],
        );
        await pool.query(
          `insert into membership (id, user_id, tenant_id, venue_id, role)
           values ('mem_legacy_owner', 'usr_legacy_owner', 'ten_legacy', null, 'owner')`,
        );
        const inviteToken = "legacy-invite-token-1234567890";
        const inviteHash = createHash("sha256").update(inviteToken).digest("hex");
        await pool.query(
          `insert into invite (id, tenant_id, venue_id, email, name, role, token_hash, expires_at)
           values ('inv_legacy', 'ten_legacy', 'ven_legacy', 'legacy.invite@test.vif.example',
                   'Legacy Invitee', 'host', $1, now() + interval '1 day')`,
          [inviteHash],
        );

        await runMigrations(db);

        const emailAfter = await pool.query(
          "select is_nullable from information_schema.columns where table_schema = 'public' and table_name = 'app_user' and column_name = 'email'",
        );
        expect(emailAfter.rows[0].is_nullable).toBe("YES");
        const userRows = await pool.query(
          "select id, email, username from app_user where id like 'usr_legacy_%' order by id",
        );
        expect(userRows.rows).toEqual([
          {
            id: "usr_legacy_owner",
            email: "legacy.owner@test.vif.example",
            username: null,
          },
          {
            id: "usr_legacy_second",
            email: "legacy.second@test.vif.example",
            username: null,
          },
        ]);
        const inviteRow = await pool.query(
          "select email, username from invite where id = 'inv_legacy'",
        );
        expect(inviteRow.rows[0]).toEqual({
          email: "legacy.invite@test.vif.example",
          username: null,
        });

        // New optional identity rows: username-only allowed; no identity rejected.
        await pool.query(
          `insert into app_user (id, username, name, password_hash, locale)
           values ('usr_legacy_username', 'legacy.username', 'Legacy Username', $1, 'fr-CA')`,
          [hash],
        );
        await pool.query(
          `insert into membership (id, user_id, tenant_id, venue_id, role)
           values ('mem_legacy_username', 'usr_legacy_username', 'ten_legacy', 'ven_legacy', 'host')`,
        );
        await expect(
          pool.query(
            "insert into app_user (id, name, password_hash) values ('usr_no_identity', 'No Identity', $1)",
            [hash],
          ),
        ).rejects.toThrow(/app_user_identity_present/);

        await withTempApp(url, async (app) => {
          const call = api(app);
          const byEmail = await call("POST", "/v1/auth/login", {
            payload: { email: "Legacy.Owner@Test.Vif.Example", password },
          });
          expect(byEmail.statusCode, byEmail.body).toBe(200);
          expect(byEmail.json().user).toMatchObject({
            email: "legacy.owner@test.vif.example",
            username: null,
          });
          const me = await call("GET", "/v1/me", { token: byEmail.json().token });
          expect(me.statusCode, me.body).toBe(200);
          expect(me.json().user).toMatchObject({
            email: "legacy.owner@test.vif.example",
            username: null,
          });

          const byUsername = await call("POST", "/v1/auth/login", {
            payload: { username: "legacy.username", password },
          });
          expect(byUsername.statusCode, byUsername.body).toBe(200);
          expect(byUsername.json().user).toMatchObject({
            email: null,
            username: "legacy.username",
          });

          const preview = await call("GET", `/v1/auth/invites/${inviteToken}`);
          expect(preview.statusCode, preview.body).toBe(200);
          expect(preview.json()).toMatchObject({
            email: "legacy.invite@test.vif.example",
            username: null,
          });

          const accepted = await call("POST", "/v1/auth/invites/accept", {
            payload: {
              token: inviteToken,
              email: "legacy.invite@test.vif.example",
              name: "Legacy Invitee",
              password: "Legacy-Invitee-Pass-2026!",
              locale: "fr-CA",
            },
          });
          expect(accepted.statusCode, accepted.body).toBe(200);
          expect(accepted.json().user).toMatchObject({
            email: "legacy.invite@test.vif.example",
            username: null,
          });
        });
      });
    } finally {
      await legacy.cleanup();
    }
  });
});
