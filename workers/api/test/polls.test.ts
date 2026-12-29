import { describe, expect, it } from "vitest";
import { AUTH, DAY_MS } from "../src/auth/core";
import { createSession } from "../src/auth/store";
import { client, makeEnv } from "./helpers/worker";

const SESSION = "__Host-tp_session"; // test origin is https
const poll = { title: "Jan trip", creatorName: "Asha", options: ["coorg", "ooty"] };

/** A client with a real session for user `id`, created at `createdAt` (default now). */
async function signedInClient(env: ReturnType<typeof makeEnv>, id = "u1", createdAt = Date.now()) {
  env.DB.rows(`INSERT INTO users (id, created_at, last_seen_at) VALUES ('${id}', 0, 0)`);
  const { token } = await createSession(env.DB, id, "test", createdAt);
  const c = client(env);
  c.jar.set(SESSION, token);
  return c;
}

const userIdOf = (env: ReturnType<typeof makeEnv>, id: string) =>
  env.DB.rows<{ user_id: string | null }>(`SELECT user_id FROM polls WHERE id = '${id}'`)[0]?.user_id;

describe("POST /api/polls – account link", () => {
  it("sets polls.user_id when a signed-in user creates a poll", async () => {
    const env = makeEnv();
    const a = await signedInClient(env, "u1");
    const res = await a.post("/api/polls", poll);
    expect(res.status).toBe(201);
    expect(userIdOf(env, res.body.id)).toBe("u1");
    // it is listed under the account straight away, without a claim
    expect((await a.get("/api/me/polls")).body.polls).toEqual([expect.objectContaining({ id: res.body.id, title: "Jan trip" })]);
  });

  it("leaves user_id empty for signed-out visitors", async () => {
    const env = makeEnv();
    const res = await client(env).post("/api/polls", poll);
    expect(res.status).toBe(201);
    expect(userIdOf(env, res.body.id)).toBeNull();
  });

  it("ignores expired, unknown or malformed session cookies", async () => {
    const env = makeEnv();
    const expired = await signedInClient(env, "u-old", Date.now() - (AUTH.sessionDays + 1) * DAY_MS);
    const r1 = await expired.post("/api/polls", poll);
    expect(r1.status).toBe(201);
    expect(userIdOf(env, r1.body.id)).toBeNull();

    const forged = client(env);
    forged.jar.set(SESSION, "x".repeat(43));
    const r2 = await forged.post("/api/polls", poll);
    expect(userIdOf(env, r2.body.id)).toBeNull();

    const junk = client(env);
    junk.jar.set(SESSION, "not a token!");
    const r3 = await junk.post("/api/polls", poll);
    expect(r3.status).toBe(201);
    expect(userIdOf(env, r3.body.id)).toBeNull();
  });

  it("does not refresh the session while creating a poll", async () => {
    const env = makeEnv();
    const a = await signedInClient(env, "u1");
    const before = env.DB.rows<{ expires_at: number }>("SELECT expires_at FROM sessions");
    const res = await a.post("/api/polls", poll);
    expect(res.headers.get("Set-Cookie")).toBeNull();
    expect(env.DB.rows("SELECT expires_at FROM sessions")).toEqual(before);
  });
});
