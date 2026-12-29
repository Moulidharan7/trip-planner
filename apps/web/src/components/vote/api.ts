/**
 * Tiny client for the group-vote API (workers/api). Never throws: network failures, timeouts and
 * non-JSON responses become {ok: false, code: "network"} so the UI can show a friendly message.
 */
import type { DataBundle } from "@kc/schema";

/**
 * Same values as API_URL / loadBundle() in lib/data.ts, re-declared here on purpose: importing
 * lib/data.ts from an island pulls the whole build-time bundle.json (~22 KB gz) into client JS.
 */
const API_URL: string = import.meta.env.PUBLIC_API_URL ?? "";
let bundleCache: Promise<DataBundle> | undefined;
export function loadBundle(): Promise<DataBundle> {
  bundleCache ??= fetch("/data/bundle.json").then((r) => {
    if (!r.ok) throw new Error(`bundle ${r.status}`);
    return r.json() as Promise<DataBundle>;
  });
  bundleCache.catch(() => (bundleCache = undefined));
  return bundleCache;
}

export interface Tally {
  up: number;
  down: number;
}
export interface PollView {
  poll: {
    id: string;
    title: string;
    creatorName: string;
    options: string[];
    originId?: string;
    days?: number;
    month?: number;
    createdAt: string;
    expiresAt: string;
  };
  tallies: Record<string, Tally>;
  /** null = no votes yet, nobody positive, or a tie. */
  winner: string | null;
  voters: { name: string; note?: string; votes: Record<string, 1 | -1>; time: string }[];
  maxVoters: number;
}
export interface CreatePollInput {
  title: string;
  creatorName: string;
  options: string[];
  originId?: string;
  days?: number;
  month?: number;
  turnstileToken?: string;
}
export interface VoteInput {
  voterName: string;
  votes: Record<string, 1 | -1>;
  note?: string;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; status: number; code: string; message: string };

/** Same rule as the API: 10 chars, no look-alike characters. */
export const POLL_ID_RE = /^[23456789a-km-zA-HJ-NP-Z]{10}$/;

async function call<T>(path: string, init: RequestInit = {}): Promise<ApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
      signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(12_000) : undefined,
    });
  } catch {
    return { ok: false, status: 0, code: "network", message: "API unreachable" };
  }
  if (res.status === 204) return { ok: true, data: undefined as T };
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return { ok: false, status: res.status, code: "network", message: "Unexpected response" };
  }
  if (res.ok) return { ok: true, data: body as T };
  const err = (body as { error?: { code?: string; message?: string } }).error;
  return { ok: false, status: res.status, code: err?.code ?? "network", message: err?.message ?? "" };
}

export const createPoll = (input: CreatePollInput) =>
  call<{ id: string; adminToken: string; expiresAt: string }>("/api/polls", {
    method: "POST",
    body: JSON.stringify(input),
  });

export const getPoll = (id: string) => call<PollView>(`/api/polls/${encodeURIComponent(id)}`);

export const sendVote = (id: string, input: VoteInput) =>
  call<PollView>(`/api/polls/${encodeURIComponent(id)}/votes`, { method: "POST", body: JSON.stringify(input) });

export const deletePoll = (id: string, adminToken: string) =>
  call<undefined>(`/api/polls/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${adminToken}` },
  });

/** Error code → i18n key in vote.json (falls back to a generic message). */
export function errorKey(code: string): string {
  const known = ["network", "rate_limited", "poll_full", "not_found", "invalid", "captcha"];
  return known.includes(code) ? `vote.error.${code}` : "vote.error.generic";
}
