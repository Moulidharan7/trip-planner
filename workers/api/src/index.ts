/** API Worker entry – the vote worker replaces this with the Hono app (polls/votes). */
import { Hono } from "hono";

export interface Env {
  DB: D1Database;
  ALLOWED_ORIGINS: string;
  TURNSTILE_SECRET?: string;
}

const app = new Hono<{ Bindings: Env }>();
app.get("/health", (c) => c.json({ ok: true }));
export default app;
