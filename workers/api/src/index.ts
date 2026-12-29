/**
 * Worker entry. Static assets are served by Cloudflare before this code runs (except /api/*).
 * The vote worker builds the /api routes (polls, votes) on this Hono app.
 */
import { Hono } from "hono";

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  ALLOWED_ORIGINS: string;
  TURNSTILE_SECRET?: string;
}

const app = new Hono<{ Bindings: Env }>();
app.get("/api/health", (c) => c.json({ ok: true, time: new Date().toISOString() }));
// Anything else that reaches the Worker → static assets.
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));
export default app;
