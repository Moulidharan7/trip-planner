/**
 * CONTRACT (owned by the vote worker): "Add to group vote" toggle. Keeps a shortlist (max 5) in
 * localStorage key "kc.shortlist" and shows a link to /vote/new when ≥2 are selected.
 *
 * Many instances can be on one page (result cards); only the first mounted one renders the
 * floating "Vote with friends (n)" bar.
 */
import { useEffect, useRef, useState } from "preact/hooks";
import { href, useT } from "../../i18n";
import { MAX_SHORTLIST, toggleShortlist, useShortlist } from "./store";

export interface AddToVoteProps {
  lang: "en" | "hi" | "ta";
  destinationId: string;
  name: string;
}

/** Module-level owner so the floating bar is rendered once per page. */
let barOwner: object | null = null;

export default function AddToVote(props: AddToVoteProps) {
  const { lang, destinationId, name } = props;
  const t = useT(lang);
  const list = useShortlist();
  const on = list.includes(destinationId);
  const [full, setFull] = useState(false);
  const [ownsBar, setOwnsBar] = useState(false);
  const me = useRef({});

  useEffect(() => {
    if (!barOwner) {
      barOwner = me.current;
      setOwnsBar(true);
    }
    return () => {
      if (barOwner === me.current) barOwner = null;
    };
  }, []);

  useEffect(() => {
    if (!full) return;
    const timer = setTimeout(() => setFull(false), 4000);
    return () => clearTimeout(timer);
  }, [full]);

  const onClick = () => setFull(!toggleShortlist(destinationId));

  return (
    <>
      <button
        type="button"
        aria-pressed={on}
        aria-label={t("vote.addAria", { name })}
        onClick={onClick}
        class={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium transition-colors ${
          on ? "border-leaf bg-green-50 text-green-800" : "border-stone-300 bg-white text-ink hover:border-brand"
        }`}
      >
        {t(on ? "vote.added" : "vote.add")}
      </button>
      <span role="status" class={full ? "mt-1 block text-xs text-brand-dark" : "sr-only"}>
        {full ? t("vote.full", { max: MAX_SHORTLIST }) : ""}
      </span>
      {ownsBar && list.length > 0 && <VoteBar lang={lang} count={list.length} />}
    </>
  );
}

function VoteBar({ lang, count }: { lang: AddToVoteProps["lang"]; count: number }) {
  const t = useT(lang);
  // keep the footer and last cards reachable above the fixed bar
  useEffect(() => {
    document.body.style.paddingBottom = "5rem";
    return () => {
      document.body.style.paddingBottom = "";
    };
  }, []);
  return (
    <div
      role="region"
      aria-label={t("vote.bar.label")}
      class="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-paper/95 px-4 pt-2 shadow-lg backdrop-blur"
      style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
    >
      <div class="mx-auto flex max-w-3xl items-center justify-center">
        {count >= 2 ? (
          <a
            href={href("/vote/new", lang)}
            class="inline-flex min-h-11 w-full items-center justify-center rounded-full bg-brand-dark px-5 font-semibold text-white hover:bg-orange-800 sm:w-auto"
          >
            🗳️ {t("vote.bar.cta", { n: count })}
          </a>
        ) : (
          <p class="py-3 text-sm text-muted" aria-live="polite">
            {t("vote.bar.needMore")}
          </p>
        )}
      </div>
    </div>
  );
}
