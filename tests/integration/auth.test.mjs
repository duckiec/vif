import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp, loadRootEnv } from "../../apps/api/dist/index.js";
import {
  createDb,
  createPool,
  resolveDatabaseConfig,
  runMigrations,
} from "../../packages/db/dist/index.js";
import {
  cleanupFixtures,
  currentTotp,
  EMAILS,
  installFixtures,
  MFA_SECRET,
  PASSWORDS,
  TENANT_A,
  USER_IDS,
  VENUE_A1,
} from "./auth-fixtures.mjs";

loadRootEnv();
const pool = createPool(resolveDatabaseConfig());
const appDb = createDb(pool);
let app;

function extractCookie(response) {
  const header = response.headers["set-cookie"];
  const value = Array.isArray(header) ? header[0] : header;
  return typeof value === "string" ? value : undefined;
}

function sessionCookie(response) {
  const raw = extractCookie(response);
  const match = raw ? /vif_session=([^;]+)/.exec(raw) : null;
  return match ? `vif_session=${match[1]}` : undefined;
}

async function call(method, url, options = {}) {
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
}

async function login(email, password) {
  return call("POST", "/v1/auth/login", { payload: { email, password } });
}

async function tokenFor(email, password) {
  const response = await login(email, password);
  expect(response.statusCode, response.body).toBe(200);
  return response.json().token;
}

async function me(token) {
  const response = await call("GET", "/v1/me", { token });
  expect(response.statusCode, response.body).toBe(200);
  return response.json();
}

async function auditRows(tenantId) {
  const result = await pool.query(
    "select action, actor_id, entity, entity_id, before, after from audit_event where tenant_id = $1 order by created_at asc, id asc",
    [tenantId],
  );
  return result.rows;
}

beforeAll(async () => {
  await runMigrations(appDb);
  app = await createApp();
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

beforeEach(async () => {
  await installFixtures(pool);
});

afterAll(async () => {
  if (app) {
    await app.close();
  }
  await cleanupFixtures(pool);
  await pool.end();
});

describe("auth, tenancy, and RBAC (STEP-005, requires `pnpm dev:infra`)", () => {
  it("AT-AUTH-01 valid owner credentials issue a session, set an HttpOnly cookie, and audit auth.login", async () => {
    const response = await login(EMAILS.ownerA, PASSWORDS.ownerA);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.headers["content-type"]).toContain("application/json");

    const body = response.json();
    expect(body.mfaRequired).toBe(false);
    expect(body.token).toEqual(expect.any(String));
    expect(body.user).toMatchObject({ email: EMAILS.ownerA, name: "Owner A", locale: "fr-CA" });
    expect(body.tenant).toMatchObject({ id: TENANT_A, name: "Test Tenant A" });
    expect(body.roles).toEqual(["owner"]);
    expect(body.venues.map((venue) => venue.id).sort()).toEqual([
      "tst_ven_a1",
      "tst_ven_a2",
      "tst_ven_a3",
    ]);
    expect(body.permissions).toContain("invite_edit_staff");
    expect(body.permissions).toContain("grant_revoke_owner");

    const cookie = extractCookie(response);
    expect(cookie).toContain("vif_session=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");

    const viaBearer = await call("GET", "/v1/me", { token: body.token });
    expect(viaBearer.statusCode).toBe(200);
    expect(viaBearer.json().user.email).toBe(EMAILS.ownerA);

    const viaCookie = await call("GET", "/v1/me", { cookie: sessionCookie(response) });
    expect(viaCookie.statusCode).toBe(200);
    expect(viaCookie.json().user.email).toBe(EMAILS.ownerA);

    const rows = await auditRows(TENANT_A);
    const loginEvent = rows.find(
      (row) => row.action === "auth.login" && row.actor_id === USER_IDS.ownerA,
    );
    expect(loginEvent).toBeTruthy();
    expect(loginEvent.after).toMatchObject({ method: "password", tenantId: TENANT_A });

    const auditResponse = await call("GET", `/v1/venues/${VENUE_A1}/audit`, { token: body.token });
    expect(auditResponse.statusCode).toBe(200);
    expect(auditResponse.json().map((event) => event.action)).toContain("auth.login");

    const invalid = await call("POST", "/v1/auth/login", { payload: { email: "not-an-email" } });
    expect(invalid.statusCode).toBe(422);
    expect(invalid.json().code).toBe("validation");
    expect(invalid.json().errors.length).toBeGreaterThan(0);
  });

  it("AT-AUTH-02 MFA-enabled users get a challenge only; no session exists before a valid TOTP", async () => {
    const response = await login(EMAILS.mfaA, PASSWORDS.mfaA);
    expect(response.statusCode, response.body).toBe(200);
    const challenge = response.json();
    expect(challenge).toMatchObject({ mfaRequired: true });
    expect(challenge.challengeToken).toEqual(expect.any(String));
    expect(extractCookie(response)).toBeUndefined();

    const tokenAsSession = await call("GET", "/v1/me", { token: challenge.challengeToken });
    expect(tokenAsSession.statusCode).toBe(401);

    const sessionsBefore = await pool.query(
      "select count(*)::int as count from auth_session where user_id = $1",
      [USER_IDS.mfaA],
    );
    expect(sessionsBefore.rows[0].count).toBe(0);
    expect((await auditRows(TENANT_A)).filter((row) => row.action === "auth.login")).toHaveLength(
      0,
    );

    const wrongCode = currentTotp() === "000000" ? "111111" : "000000";
    const wrong = await call("POST", "/v1/auth/mfa/verify", {
      payload: { challengeToken: challenge.challengeToken, code: wrongCode },
    });
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json().code).toBe("unauthorized");

    const verified = await call("POST", "/v1/auth/mfa/verify", {
      payload: { challengeToken: challenge.challengeToken, code: currentTotp() },
    });
    expect(verified.statusCode, verified.body).toBe(200);
    const session = verified.json();
    expect(session.mfaRequired).toBe(false);
    expect(session.token).toEqual(expect.any(String));
    expect(session.user).toMatchObject({ email: EMAILS.mfaA, mfaEnabled: true });
    expect(extractCookie(verified)).toContain("HttpOnly");

    const replay = await call("POST", "/v1/auth/mfa/verify", {
      payload: { challengeToken: challenge.challengeToken, code: currentTotp() },
    });
    expect(replay.statusCode).toBe(401);

    const rows = await auditRows(TENANT_A);
    const loginEvent = rows.find((row) => row.action === "auth.login");
    expect(loginEvent.after).toMatchObject({ method: "mfa" });
  });

  it("AT-AUTH-03 five wrong passwords lock the account with 423 and generic errors (no enumeration)", async () => {
    const unknownFirst = await login("ghost@test.vif.example", "wrong-password-1");
    expect(unknownFirst.statusCode).toBe(401);
    const unknownSecond = await login("ghost@test.vif.example", "wrong-password-2");
    expect(unknownSecond.statusCode).toBe(401);

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await login(EMAILS.hostA, `wrong-${attempt}-password`);
      expect(response.statusCode).toBe(401);
      expect(response.json().detail).toBe("Invalid credentials.");
      expect(response.json().detail).toBe(unknownFirst.json().detail);
    }

    const fifth = await login(EMAILS.hostA, "wrong-5-password");
    expect(fifth.statusCode).toBe(423);
    expect(fifth.json().code).toBe("account_locked");
    expect(Number(fifth.headers["retry-after"])).toBeGreaterThan(0);

    const locked = await login(EMAILS.hostA, PASSWORDS.hostA);
    expect(locked.statusCode).toBe(423);
    expect(locked.json().detail).toBe("Too many sign-in attempts. Try again later.");

    const lockRow = await pool.query(
      "select failed_login_attempts, locked_until from app_user where id = $1",
      [USER_IDS.hostA],
    );
    expect(lockRow.rows[0].failed_login_attempts).toBe(5);
    expect(new Date(lockRow.rows[0].locked_until).getTime()).toBeGreaterThan(
      Date.now() + 14 * 60 * 1000,
    );

    // Unknown emails lock identically after five failures, so 423 cannot be used to enumerate accounts.
    for (let attempt = 3; attempt <= 4; attempt += 1) {
      const response = await login("ghost@test.vif.example", `wrong-${attempt}`);
      expect(response.statusCode).toBe(401);
    }
    const unknownFifth = await login("ghost@test.vif.example", "wrong-5");
    expect(unknownFifth.statusCode).toBe(423);
    expect(unknownFifth.json().detail).toBe(locked.json().detail);

    // Once the 15-minute lock expires the correct password works again.
    await pool.query(
      "update app_user set locked_until = now() - interval '1 minute' where id = $1",
      [USER_IDS.hostA],
    );
    const recovered = await login(EMAILS.hostA, PASSWORDS.hostA);
    expect(recovered.statusCode).toBe(200);
    const reset = await pool.query(
      "select failed_login_attempts, locked_until from app_user where id = $1",
      [USER_IDS.hostA],
    );
    expect(reset.rows[0].failed_login_attempts).toBe(0);
    expect(reset.rows[0].locked_until).toBeNull();
  });

  it("AT-AUTH-04 invalid, tampered, and expired sessions return 401 RFC 7807 problems without data leakage", async () => {
    const garbage = await call("GET", "/v1/me", { token: "not.a.jwt" });
    expect(garbage.statusCode).toBe(401);
    expect(garbage.headers["content-type"]).toContain("application/problem+json");
    const problem = garbage.json();
    expect(problem).toMatchObject({
      type: "https://vif.app/errors/unauthorized",
      title: "Unauthorized",
      status: 401,
      code: "unauthorized",
      instance: "/v1/me",
    });
    expect(problem.traceId).toEqual(expect.any(String));
    expect(JSON.stringify(problem)).not.toContain("@test.vif.example");

    const loginResponse = await login(EMAILS.ownerA, PASSWORDS.ownerA);
    const token = loginResponse.json().token;
    const tampered = `${token.slice(0, -2)}${token.slice(-2) === "aa" ? "bb" : "aa"}`;
    const tamperedResponse = await call("GET", "/v1/me", { token: tampered });
    expect(tamperedResponse.statusCode).toBe(401);

    const sessionId = /"sid":"([^"]+)"/.exec(
      Buffer.from(token.split(".")[1], "base64url").toString("utf8"),
    )?.[1];
    expect(sessionId).toBeTruthy();
    await pool.query(
      "update auth_session set expires_at = now() - interval '1 minute' where id = $1",
      [sessionId],
    );
    const expired = await call("GET", "/v1/me", { token });
    expect(expired.statusCode).toBe(401);
    expect(expired.json().code).toBe("unauthorized");
  });

  it("AT-AUTH-05 a server session calling a manager endpoint is forbidden and changes nothing", async () => {
    const token = await tokenFor(EMAILS.serverA, PASSWORDS.serverA);
    const before = await pool.query("select name, timezone from venue where id = $1", [VENUE_A1]);

    const response = await call("PATCH", `/v1/venues/${VENUE_A1}`, {
      token,
      payload: { name: "Hacked by server" },
    });
    expect(response.statusCode).toBe(403);
    expect(response.headers["content-type"]).toContain("application/problem+json");
    expect(response.json()).toMatchObject({
      code: "forbidden",
      status: 403,
      type: "https://vif.app/errors/forbidden",
    });

    const after = await pool.query("select name, timezone from venue where id = $1", [VENUE_A1]);
    expect(after.rows).toEqual(before.rows);

    const denied = (await auditRows(TENANT_A)).filter((row) => row.action === "rbac.denied");
    expect(denied.length).toBeGreaterThan(0);
    expect(denied.at(-1).actor_id).toBe(USER_IDS.serverA);
    expect(denied.at(-1).after).toMatchObject({ action: "edit_venue_settings" });
  });

  it("AT-AUTH-07 a user with venues A1/A2 cannot request venue A3 in the same tenant", async () => {
    const token = await tokenFor(EMAILS.multiA, PASSWORDS.multiA);
    const meResponse = await me(token);
    expect(meResponse.venues.map((venue) => venue.id).sort()).toEqual(["tst_ven_a1", "tst_ven_a2"]);
    expect(meResponse.roles.sort()).toEqual(["bartender", "server"]);

    const denied = await call("GET", `/v1/venues/tst_ven_a3`, { token });
    expect(denied.statusCode).toBe(403);
    expect(denied.json().code).toBe("forbidden");

    const patchDenied = await call("PATCH", `/v1/venues/tst_ven_a3`, {
      token,
      payload: { name: "Not allowed" },
    });
    expect(patchDenied.statusCode).toBe(403);

    const allowed = await call("GET", `/v1/venues/${VENUE_A1}`, { token });
    expect(allowed.statusCode).toBe(200);
    expect(allowed.json().name).toBe("Test Venue A1");
  });

  it("AT-AUTH-08 tenant_id in a request body is ignored; the server derives tenant from session and path", async () => {
    const token = await tokenFor(EMAILS.ownerA, PASSWORDS.ownerA);
    const response = await call("POST", `/v1/tenants/${TENANT_A}/invites`, {
      token,
      payload: {
        email: "bodytenant@test.vif.example",
        name: "Body Tenant",
        role: "host",
        venueId: VENUE_A1,
        tenantId: "tst_ten_b",
      },
    });
    expect(response.statusCode, response.body).toBe(201);
    const inviteId = response.json().id;

    const row = await pool.query("select tenant_id from invite where id = $1", [inviteId]);
    expect(row.rows[0].tenant_id).toBe(TENANT_A);

    const audit = await pool.query(
      "select tenant_id, actor_id from audit_event where action = 'staff.invited' and entity_id = $1",
      [inviteId],
    );
    expect(audit.rows[0]).toMatchObject({ tenant_id: TENANT_A, actor_id: USER_IDS.ownerA });

    const crossTenantPath = await call("POST", "/v1/tenants/tst_ten_b/invites", {
      token,
      payload: { email: "cross@test.vif.example", name: "Cross", role: "host" },
    });
    expect(crossTenantPath.statusCode).toBe(403);
  });

  it("AT-AUTH-09 owner invites staff, invite acceptance applies the role, and the invite is single-use", async () => {
    const ownerToken = await tokenFor(EMAILS.ownerA, PASSWORDS.ownerA);
    const inviteResponse = await call("POST", `/v1/tenants/${TENANT_A}/invites`, {
      token: ownerToken,
      payload: {
        email: "New.Host@Test.Vif.Example",
        name: "Nouvelle Hôtesse",
        role: "host",
        venueId: VENUE_A1,
      },
    });
    expect(inviteResponse.statusCode, inviteResponse.body).toBe(201);
    const invite = inviteResponse.json();
    expect(invite).toMatchObject({
      email: "new.host@test.vif.example",
      role: "host",
      venueId: VENUE_A1,
    });
    expect(invite.invitePath).toBe(`/invite/${invite.token}`);

    const tokenRow = await pool.query("select token_hash from invite where id = $1", [invite.id]);
    expect(tokenRow.rows[0].token_hash).not.toBe(invite.token);
    expect(tokenRow.rows[0].token_hash).toHaveLength(64);

    const preview = await call("GET", `/v1/auth/invites/${invite.token}`);
    expect(preview.statusCode, preview.body).toBe(200);
    expect(preview.json()).toMatchObject({
      email: "new.host@test.vif.example",
      role: "host",
      venueName: "Test Venue A1",
      tenantName: "Test Tenant A",
    });

    const mismatch = await call("POST", "/v1/auth/invites/accept", {
      payload: {
        token: invite.token,
        email: "someone-else@test.vif.example",
        name: "Mismatch",
        password: "New-Host-Pass-2026!",
        locale: "fr-CA",
      },
    });
    expect(mismatch.statusCode).toBe(403);

    const weak = await call("POST", "/v1/auth/invites/accept", {
      payload: {
        token: invite.token,
        email: "new.host@test.vif.example",
        name: "Nouvelle Hôtesse",
        password: "short",
        locale: "fr-CA",
      },
    });
    expect(weak.statusCode).toBe(422);
    const stillOpen = await pool.query("select accepted_at from invite where id = $1", [invite.id]);
    expect(stillOpen.rows[0].accepted_at).toBeNull();

    const accepted = await call("POST", "/v1/auth/invites/accept", {
      payload: {
        token: invite.token,
        email: "new.host@test.vif.example",
        name: "Nouvelle Hôtesse",
        password: "New-Host-Pass-2026!",
        locale: "en-CA",
      },
    });
    expect(accepted.statusCode, accepted.body).toBe(200);
    const session = accepted.json();
    expect(session.user).toMatchObject({
      email: "new.host@test.vif.example",
      name: "Nouvelle Hôtesse",
      locale: "en-CA",
    });
    expect(session.roles).toEqual(["host"]);
    expect(session.venues.map((venue) => venue.id)).toEqual([VENUE_A1]);
    expect(extractCookie(accepted)).toContain("HttpOnly");

    const created = await pool.query(
      `select u.password_hash, u.locale, m.role, m.venue_id, m.tenant_id
       from app_user u join membership m on m.user_id = u.id
       where u.email = $1`,
      ["new.host@test.vif.example"],
    );
    expect(created.rows).toHaveLength(1);
    expect(created.rows[0].password_hash.startsWith("$argon2id$")).toBe(true);
    expect(created.rows[0].password_hash).not.toContain("New-Host-Pass-2026!");
    expect(created.rows[0]).toMatchObject({
      locale: "en-CA",
      role: "host",
      venue_id: VENUE_A1,
      tenant_id: TENANT_A,
    });

    const replay = await call("POST", "/v1/auth/invites/accept", {
      payload: {
        token: invite.token,
        email: "new.host@test.vif.example",
        name: "Nouvelle Hôtesse",
        password: "Another-Password-2026!",
        locale: "fr-CA",
      },
    });
    expect(replay.statusCode).toBe(410);
    expect(replay.json().code).toBe("invite_used");

    const previewAfter = await call("GET", `/v1/auth/invites/${invite.token}`);
    expect(previewAfter.statusCode).toBe(410);
    expect(previewAfter.json().code).toBe("invite_used");

    const actions = (await auditRows(TENANT_A)).map((row) => row.action);
    expect(actions).toContain("staff.invited");
    expect(actions).toContain("staff.invite_accepted");
    expect(actions).toContain("auth.login");

    const newUserLogin = await login("new.host@test.vif.example", "New-Host-Pass-2026!");
    expect(newUserLogin.statusCode).toBe(200);
    expect(newUserLogin.json().roles).toEqual(["host"]);
  });

  it("AT-AUTH-09b expired invites are rejected at preview and acceptance without creating an account", async () => {
    const ownerToken = await tokenFor(EMAILS.ownerA, PASSWORDS.ownerA);
    const inviteResponse = await call("POST", `/v1/tenants/${TENANT_A}/invites`, {
      token: ownerToken,
      payload: {
        email: "late@test.vif.example",
        name: "Late Guest",
        role: "server",
        venueId: VENUE_A1,
      },
    });
    const invite = inviteResponse.json();
    await pool.query("update invite set expires_at = now() - interval '1 minute' where id = $1", [
      invite.id,
    ]);

    const preview = await call("GET", `/v1/auth/invites/${invite.token}`);
    expect(preview.statusCode).toBe(410);
    expect(preview.json().code).toBe("invite_expired");

    const accept = await call("POST", "/v1/auth/invites/accept", {
      payload: {
        token: invite.token,
        email: "late@test.vif.example",
        name: "Late Guest",
        password: "Late-Password-2026!",
        locale: "fr-CA",
      },
    });
    expect(accept.statusCode).toBe(410);
    expect(accept.json().code).toBe("invite_expired");

    const user = await pool.query("select id from app_user where email = $1", [
      "late@test.vif.example",
    ]);
    expect(user.rows).toHaveLength(0);
  });

  it("AT-AUTH-09c username-only copyable invites work without email and username-first login works", async () => {
    const ownerToken = await tokenFor(EMAILS.ownerA, PASSWORDS.ownerA);
    const missingIdentity = await call("POST", `/v1/tenants/${TENANT_A}/invites`, {
      token: ownerToken,
      payload: { name: "Sans Identifiant", role: "host" },
    });
    expect(missingIdentity.statusCode).toBe(422);

    const inviteResponse = await call("POST", `/v1/tenants/${TENANT_A}/invites`, {
      token: ownerToken,
      payload: {
        username: "Test.Username.Host",
        name: "Hôte Sans Courriel",
        role: "server",
        venueId: VENUE_A1,
      },
    });
    expect(inviteResponse.statusCode, inviteResponse.body).toBe(201);
    const invite = inviteResponse.json();
    expect(invite).toMatchObject({
      email: null,
      username: "test.username.host",
      role: "server",
    });
    expect(invite.invitePath).toBe(`/invite/${invite.token}`);

    const preview = await call("GET", `/v1/auth/invites/${invite.token}`);
    expect(preview.statusCode, preview.body).toBe(200);
    expect(preview.json()).toMatchObject({
      email: null,
      username: "test.username.host",
      role: "server",
      tenantName: "Test Tenant A",
    });

    const missing = await call("POST", "/v1/auth/invites/accept", {
      payload: {
        token: invite.token,
        name: "Hôte Sans Courriel",
        password: "Username-Host-2026!",
        locale: "fr-CA",
      },
    });
    expect(missing.statusCode).toBe(422);

    const mismatch = await call("POST", "/v1/auth/invites/accept", {
      payload: {
        token: invite.token,
        username: "test.wrong.host",
        name: "Hôte Sans Courriel",
        password: "Username-Host-2026!",
        locale: "fr-CA",
      },
    });
    expect(mismatch.statusCode).toBe(403);

    const accepted = await call("POST", "/v1/auth/invites/accept", {
      payload: {
        token: invite.token,
        username: "Test.Username.Host",
        name: "Hôte Sans Courriel",
        password: "Username-Host-2026!",
        locale: "fr-CA",
      },
    });
    expect(accepted.statusCode, accepted.body).toBe(200);
    const session = accepted.json();
    expect(session.user).toMatchObject({
      email: null,
      username: "test.username.host",
      name: "Hôte Sans Courriel",
    });
    expect(session.roles).toEqual(["server"]);
    expect(session.venues.map((venue) => venue.id)).toEqual([VENUE_A1]);
    expect(extractCookie(accepted)).toContain("HttpOnly");

    const loginResponse = await call("POST", "/v1/auth/login", {
      payload: { username: "Test.Username.Host", password: "Username-Host-2026!" },
    });
    expect(loginResponse.statusCode, loginResponse.body).toBe(200);
    expect(loginResponse.json().user).toMatchObject({
      email: null,
      username: "test.username.host",
    });
    const meResponse = await call("GET", "/v1/me", {
      token: loginResponse.json().token,
    });
    expect(meResponse.statusCode, meResponse.body).toBe(200);
    expect(meResponse.json().user).toMatchObject({
      email: null,
      username: "test.username.host",
    });
  });

  it("AT-AUTH-01b existing email accounts can also sign in by an assigned username", async () => {
    await pool.query("update app_user set username = 'test.owner.a' where id = $1", [
      USER_IDS.ownerA,
    ]);
    const byUsername = await call("POST", "/v1/auth/login", {
      payload: { username: "Test.Owner.A", password: PASSWORDS.ownerA },
    });
    expect(byUsername.statusCode, byUsername.body).toBe(200);
    expect(byUsername.json().user).toMatchObject({
      email: EMAILS.ownerA,
      username: "test.owner.a",
    });
    const byEmail = await login(EMAILS.ownerA, PASSWORDS.ownerA);
    expect(byEmail.statusCode, byEmail.body).toBe(200);
    expect(byEmail.json().user).toMatchObject({
      email: EMAILS.ownerA,
      username: "test.owner.a",
    });
  });

  it("AT-AUTH-10 managers cannot grant owner or modify owners; denials are audited and role changes take effect next request", async () => {
    const managerToken = await tokenFor(EMAILS.managerA, PASSWORDS.managerA);
    const staffResponse = await call("GET", `/v1/tenants/${TENANT_A}/staff`, {
      token: managerToken,
    });
    expect(staffResponse.statusCode, staffResponse.body).toBe(200);
    const staff = staffResponse.json();
    const hostMembership = staff.find((member) => member.email === EMAILS.hostA);
    const ownerMembership = staff.find((member) => member.email === EMAILS.ownerA);
    const serverMembership = staff.find((member) => member.email === EMAILS.serverA);
    expect(hostMembership.membershipId).toBe("mem_t_host_a");

    const escalate = await call(
      "PATCH",
      `/v1/tenants/${TENANT_A}/memberships/${hostMembership.membershipId}`,
      {
        token: managerToken,
        payload: { role: "owner" },
      },
    );
    expect(escalate.statusCode).toBe(403);
    expect(escalate.json().code).toBe("forbidden");

    const ownerRow = await pool.query("select role from membership where id = $1", [
      hostMembership.membershipId,
    ]);
    expect(ownerRow.rows[0].role).toBe("host");

    const inviteOwner = await call("POST", `/v1/tenants/${TENANT_A}/invites`, {
      token: managerToken,
      payload: { email: "new-owner@test.vif.example", name: "New Owner", role: "owner" },
    });
    expect(inviteOwner.statusCode).toBe(403);

    const touchOwner = await call(
      "PATCH",
      `/v1/tenants/${TENANT_A}/memberships/${ownerMembership.membershipId}`,
      { token: managerToken, payload: { role: "manager" } },
    );
    expect(touchOwner.statusCode).toBe(403);

    const denied = (await auditRows(TENANT_A)).filter((row) => row.action === "rbac.denied");
    expect(denied.length).toBeGreaterThanOrEqual(3);
    expect(
      denied.some(
        (row) =>
          row.actor_id === USER_IDS.managerA &&
          row.after?.action === "staff.role.assign" &&
          row.after?.targetRole === "owner",
      ),
    ).toBe(true);

    // Manager can still assign non-owner roles.
    const manageHost = await call(
      "PATCH",
      `/v1/tenants/${TENANT_A}/memberships/${hostMembership.membershipId}`,
      { token: managerToken, payload: { role: "server" } },
    );
    expect(manageHost.statusCode, manageHost.body).toBe(200);
    expect(manageHost.json().role).toBe("server");

    // Role changes apply on the very next request, even with an already-issued token.
    const serverToken = await tokenFor(EMAILS.serverA, PASSWORDS.serverA);
    const beforePromotion = await call("GET", `/v1/tenants/${TENANT_A}/staff`, {
      token: serverToken,
    });
    expect(beforePromotion.statusCode).toBe(403);

    const ownerToken = await tokenFor(EMAILS.ownerA, PASSWORDS.ownerA);
    const promote = await call(
      "PATCH",
      `/v1/tenants/${TENANT_A}/memberships/${serverMembership.membershipId}`,
      { token: ownerToken, payload: { role: "manager" } },
    );
    expect(promote.statusCode).toBe(200);
    expect(promote.json().role).toBe("manager");

    const afterPromotion = await call("GET", `/v1/tenants/${TENANT_A}/staff`, {
      token: serverToken,
    });
    expect(afterPromotion.statusCode).toBe(200);
    expect(afterPromotion.json().length).toBe(staff.length);

    const roleEvents = (await auditRows(TENANT_A)).filter(
      (row) => row.action === "staff.role_changed",
    );
    expect(roleEvents.length).toBe(2);
    const hostChange = roleEvents.find((row) => row.entity_id === hostMembership.membershipId);
    const serverChange = roleEvents.find((row) => row.entity_id === serverMembership.membershipId);
    expect(hostChange.before).toEqual({ role: "host" });
    expect(hostChange.after).toEqual({ role: "server" });
    expect(serverChange.before).toEqual({ role: "server" });
    expect(serverChange.after).toEqual({ role: "manager" });

    // The last owner cannot be demoted.
    const demoteLastOwner = await call(
      "PATCH",
      `/v1/tenants/${TENANT_A}/memberships/${ownerMembership.membershipId}`,
      { token: ownerToken, payload: { role: "manager" } },
    );
    expect(demoteLastOwner.statusCode).toBe(409);
    const ownerStill = await pool.query("select role from membership where id = $1", [
      ownerMembership.membershipId,
    ]);
    expect(ownerStill.rows[0].role).toBe("owner");
  });

  it("AT-AUTH-11 logout revokes the server-side session and clears the cookie", async () => {
    const loginResponse = await login(EMAILS.ownerA, PASSWORDS.ownerA);
    const token = loginResponse.json().token;
    expect((await call("GET", "/v1/me", { token })).statusCode).toBe(200);

    const logout = await call("POST", "/v1/auth/logout", { token });
    expect(logout.statusCode).toBe(200);
    expect(logout.json()).toEqual({ ok: true });
    const cleared = extractCookie(logout);
    expect(cleared).toContain("Max-Age=0");

    const afterLogout = await call("GET", "/v1/me", { token });
    expect(afterLogout.statusCode).toBe(401);
    expect(afterLogout.json().code).toBe("unauthorized");

    const rows = await auditRows(TENANT_A);
    expect(
      rows.some((row) => row.action === "auth.logout" && row.actor_id === USER_IDS.ownerA),
    ).toBe(true);
  });

  it("AT-AUTH-14 passwords are stored as Argon2id hashes and never appear in responses, audit rows, or logs", async () => {
    const plaintext = PASSWORDS.ownerA;
    const response = await login(EMAILS.ownerA, plaintext);
    const bodyText = response.body;
    expect(bodyText).not.toContain(plaintext);

    const stored = await pool.query(
      "select password_hash, mfa_secret from app_user where id = $1",
      [USER_IDS.ownerA],
    );
    expect(stored.rows[0].password_hash.startsWith("$argon2id$")).toBe(true);
    expect(stored.rows[0].password_hash).not.toContain(plaintext);

    const audit = await pool.query("select before, after, action, entity from audit_event");
    expect(JSON.stringify(audit.rows)).not.toContain(plaintext);
    expect(JSON.stringify(audit.rows)).not.toContain(MFA_SECRET);

    const meResponse = await call("GET", "/v1/me", { token: response.json().token });
    expect(meResponse.body).not.toContain("passwordHash");
    expect(meResponse.body).not.toContain("password_hash");
    expect(meResponse.body).not.toContain("mfaSecret");
    expect(meResponse.body).not.toContain("mfa_secret");
    expect(meResponse.body).not.toContain(plaintext);
  });

  it("MFA enrollment: setup returns a TOTP secret, enable verifies a code, and login then requires MFA", async () => {
    const token = await tokenFor(EMAILS.hostA, PASSWORDS.hostA);
    const setup = await call("POST", "/v1/auth/mfa/setup", { token });
    expect(setup.statusCode, setup.body).toBe(200);
    const { secret, uri } = setup.json();
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(uri).toContain("otpauth://totp/Vif%3Ahost-a%40test.vif.example");

    const wrongCode = await call("POST", "/v1/auth/mfa/enable", {
      token,
      payload: { code: "000000" === currentTotp(secret) ? "111111" : "000000" },
    });
    expect(wrongCode.statusCode).toBe(401);

    const enabled = await call("POST", "/v1/auth/mfa/enable", {
      token,
      payload: { code: currentTotp(secret) },
    });
    expect(enabled.statusCode, enabled.body).toBe(200);
    expect(enabled.json()).toEqual({ mfaEnabled: true });

    const secondSetup = await call("POST", "/v1/auth/mfa/setup", { token });
    expect(secondSetup.statusCode).toBe(409);

    const nextLogin = await login(EMAILS.hostA, PASSWORDS.hostA);
    expect(nextLogin.statusCode).toBe(200);
    expect(nextLogin.json().mfaRequired).toBe(true);
    expect(extractCookie(nextLogin)).toBeUndefined();

    const rows = await auditRows(TENANT_A);
    expect(rows.some((row) => row.action === "auth.mfa_enabled")).toBe(true);
  });

  it("enforces the RBAC matrix on venue settings, audit reads, and staff management", async () => {
    const hostToken = await tokenFor(EMAILS.hostA, PASSWORDS.hostA);
    const serverToken = await tokenFor(EMAILS.serverA, PASSWORDS.serverA);
    const accountantToken = await tokenFor(EMAILS.accountantA, PASSWORDS.accountantA);
    const ownerToken = await tokenFor(EMAILS.ownerA, PASSWORDS.ownerA);

    expect(
      (await call("PATCH", `/v1/venues/${VENUE_A1}`, { token: hostToken, payload: { name: "x" } }))
        .statusCode,
    ).toBe(403);
    expect(
      (
        await call("POST", `/v1/tenants/${TENANT_A}/invites`, {
          token: accountantToken,
          payload: { email: "x@test.vif.example", name: "X", role: "host" },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/audit`, { token: serverToken })).statusCode,
    ).toBe(403);
    expect(
      (await call("GET", `/v1/venues/${VENUE_A1}/audit`, { token: hostToken })).statusCode,
    ).toBe(403);

    const accountantAudit = await call("GET", `/v1/venues/${VENUE_A1}/audit`, {
      token: accountantToken,
    });
    expect(accountantAudit.statusCode).toBe(200);

    const accountantPatch = await call("PATCH", `/v1/venues/${VENUE_A1}`, {
      token: accountantToken,
      payload: { name: "Accountant edit" },
    });
    expect(accountantPatch.statusCode).toBe(403);

    const update = await call("PATCH", `/v1/venues/${VENUE_A1}`, {
      token: ownerToken,
      payload: {
        name: "Test Venue A1 Renamed",
        timezone: "America/Montreal",
        taxProfile: { gstRate: 5, qstRate: 9.975, tipsPreTax: true },
        tenantId: "tst_ten_b",
      },
    });
    expect(update.statusCode, update.body).toBe(200);
    expect(update.json()).toMatchObject({
      id: VENUE_A1,
      tenantId: TENANT_A,
      name: "Test Venue A1 Renamed",
      timezone: "America/Montreal",
      taxProfile: { gstRate: 5, qstRate: 9.975, tipsPreTax: true },
    });

    const venues = await call("GET", `/v1/tenants/${TENANT_A}/venues`, { token: ownerToken });
    expect(venues.statusCode).toBe(200);
    expect(venues.json().map((venue) => venue.id)).toEqual([
      "tst_ven_a1",
      "tst_ven_a2",
      "tst_ven_a3",
    ]);

    const auditResponse = await call("GET", `/v1/venues/${VENUE_A1}/audit?limit=50`, {
      token: ownerToken,
    });
    expect(auditResponse.statusCode).toBe(200);
    const venueEvent = auditResponse.json().find((event) => event.action === "venue.updated");
    expect(venueEvent.before.name).toBe("Test Venue A1");
    expect(venueEvent.after.name).toBe("Test Venue A1 Renamed");
    expect(venueEvent.actorId).toBe(USER_IDS.ownerA);
    expect(venueEvent.traceId).toEqual(expect.any(String));
  });
});
