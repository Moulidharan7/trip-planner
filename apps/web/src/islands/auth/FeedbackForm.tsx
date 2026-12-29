/**
 * In-app feedback form (/feedback) – replaces GitHub issue links. Prefills from ?kind=&page=&subject=
 * (see reportUrl() in lib/client.ts); falls back to the referring page on this site.
 * POST /api/feedback; if the API is down the text stays in the box with a friendly message.
 */
import { useEffect, useState } from "preact/hooks";
import { langHref, makeT, postJson, safeNext, type Lang } from "../../lib/account";

export interface FeedbackFormProps {
  lang: Lang;
  strings: Record<string, string>;
}

type Kind = "data" | "bug" | "idea";
const KINDS: Kind[] = ["data", "bug", "idea"];
const MAX = 2000;

export default function FeedbackForm({ lang, strings }: FeedbackFormProps) {
  const t = makeT(strings);
  const [kind, setKind] = useState<Kind>("data");
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [page, setPage] = useState<string>("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const k = q.get("kind");
    if (k === "data" || k === "bug" || k === "idea") setKind(k);
    const subject = q.get("subject");
    if (subject) setMessage(subject.slice(0, 200));
    let p = q.get("page") ?? "";
    if (!p && document.referrer) {
      try {
        const r = new URL(document.referrer);
        if (r.origin === location.origin && !r.pathname.includes("/feedback")) p = r.pathname + r.search;
      } catch {
        /* ignore */
      }
    }
    const safe = safeNext(p, "");
    if (safe) setPage(safe);
  }, []);

  async function submit(e: Event) {
    e.preventDefault();
    setError("");
    if (message.trim().length < 3) return setError(t("auth.feedback.tooShort"));
    setState("sending");
    const r = await postJson("/api/feedback", {
      kind,
      message: message.trim(),
      ...(page ? { page } : {}),
      ...(contact.trim() ? { contact: contact.trim() } : {}),
    });
    if (r.ok) return setState("sent");
    setState("idle");
    setError(
      r.code === "rate_limited"
        ? t("auth.error.rate_limited")
        : r.code === "invalid"
          ? t("auth.error.invalid")
          : t("auth.feedback.down"),
    );
  }

  const pill = "inline-flex min-h-12 items-center justify-center rounded-full px-6 font-semibold";

  if (state === "sent") {
    return (
      <div class="rounded-3xl bg-white p-6 text-center shadow-sm ring-1 ring-stone-200" role="status">
        <div class="mx-auto grid size-14 place-items-center rounded-full bg-green-50 text-2xl text-leaf" aria-hidden="true">
          ✓
        </div>
        <h2 class="mt-3 text-xl font-bold">{t("auth.feedback.thanks.title")}</h2>
        <p class="mt-1 text-sm text-muted">{t("auth.feedback.thanks.body")}</p>
        <div class="mt-5 flex flex-col justify-center gap-3 sm:flex-row">
          <a href={page || langHref("/", lang)} class={`${pill} bg-brand text-white hover:bg-brand-dark`}>
            {t("auth.feedback.back")}
          </a>
          <button
            type="button"
            class={`${pill} ring-1 ring-stone-300 hover:bg-stone-50`}
            onClick={() => {
              setMessage("");
              setState("idle");
            }}
          >
            {t("auth.feedback.another")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} class="space-y-5 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-stone-200 sm:p-6" noValidate>
      <fieldset>
        <legend class="text-sm font-semibold">{t("auth.feedback.kind")}</legend>
        <div class="mt-2 flex flex-wrap gap-2">
          {KINDS.map((k) => (
            <label
              key={k}
              class={`inline-flex min-h-11 cursor-pointer items-center rounded-full px-4 text-sm ring-1 has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-sky ${
                kind === k ? "bg-brand font-semibold text-white ring-brand" : "bg-white ring-stone-300 hover:bg-stone-50"
              }`}
            >
              <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} class="sr-only" />
              {t(`auth.feedback.kind.${k}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <label for="fb-message" class="block text-sm font-semibold">
          {t("auth.feedback.message")}
        </label>
        <textarea
          id="fb-message"
          required
          rows={6}
          maxLength={MAX}
          value={message}
          onInput={(e) => setMessage((e.target as HTMLTextAreaElement).value)}
          aria-describedby="fb-message-hint"
          class="mt-1 w-full rounded-xl p-3 ring-1 ring-stone-300 focus:ring-2 focus:ring-brand"
        />
        <p id="fb-message-hint" class="mt-1 flex justify-between gap-3 text-xs text-muted">
          <span>{t("auth.feedback.messageHint")}</span>
          <span aria-hidden="true">{t("auth.feedback.count", { n: message.length })}</span>
        </p>
      </div>

      <div>
        <label for="fb-contact" class="block text-sm font-semibold">
          {t("auth.feedback.contact")}
        </label>
        <input
          id="fb-contact"
          type="text"
          autocomplete="email"
          maxLength={120}
          value={contact}
          onInput={(e) => setContact((e.target as HTMLInputElement).value)}
          aria-describedby="fb-contact-hint"
          class="mt-1 min-h-12 w-full rounded-xl px-3 ring-1 ring-stone-300 focus:ring-2 focus:ring-brand"
        />
        <p id="fb-contact-hint" class="mt-1 text-xs text-muted">
          {t("auth.feedback.contactHint")}
        </p>
      </div>

      {page && <p class="truncate text-xs text-muted">{t("auth.feedback.page", { page })}</p>}

      {error && (
        <p role="alert" class="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800 ring-1 ring-red-200">
          {error}
        </p>
      )}

      <button type="submit" class={`${pill} w-full bg-brand text-white hover:bg-brand-dark disabled:opacity-60`} disabled={state === "sending"}>
        {state === "sending" ? t("auth.feedback.sending") : t("auth.feedback.send")}
      </button>
    </form>
  );
}
