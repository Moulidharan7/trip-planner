/** Saved trips list (reads localStorage only, so it works offline). Used by the /saved page. */
import { useEffect, useState } from "preact/hooks";
import { langHref, makeT, type Dict, type Lang } from "../../lib/format";
import { listSaved, removeTrip, type SavedTrip } from "../../lib/saved";

export interface SavedListProps {
  lang: Lang;
  strings: Dict;
}

export default function SavedList({ lang, strings }: SavedListProps) {
  const t = makeT(strings);
  const [items, setItems] = useState<SavedTrip[] | null>(null);
  useEffect(() => {
    // re-read whenever lib/saved.ts or the account sync fires "kc:saved"
    const refresh = () => setItems(listSaved());
    refresh();
    window.addEventListener("kc:saved", refresh);
    return () => window.removeEventListener("kc:saved", refresh);
  }, []);

  if (!items) return <div class="min-h-24" />;
  if (items.length === 0)
    return (
      <div class="rounded-2xl bg-white p-5 text-center ring-1 ring-stone-200">
        <p>{t("saved.empty")}</p>
        <a href={langHref("/", lang)} class="mt-3 inline-flex min-h-11 items-center rounded-full bg-brand px-5 font-semibold text-white">
          {t("saved.find")}
        </a>
      </div>
    );

  const date = (ms: number) => new Date(ms).toLocaleDateString(lang === "en" ? "en-IN" : `${lang}-IN`, { day: "numeric", month: "short" });
  return (
    <ul class="space-y-3">
      {items.map((s) => (
        <li key={s.id} class="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-stone-200">
          {s.photo ? (
            <img src={s.photo} alt="" width="64" height="64" loading="lazy" class="size-16 shrink-0 rounded-xl bg-stone-200 object-cover" />
          ) : (
            <div class="grid size-16 shrink-0 place-items-center rounded-xl bg-orange-50 text-2xl" aria-hidden="true">
              🏞️
            </div>
          )}
          <div class="min-w-0 flex-1">
            <a href={s.url} class="font-bold hover:underline">
              {s.name}
            </a>
            <p class="truncate text-xs text-muted">{s.summary ?? s.state}</p>
            <p class="text-xs text-muted">{t("saved.savedOn", { date: date(s.savedAt) })}</p>
          </div>
          <button
            type="button"
            class="min-h-11 shrink-0 rounded-full px-3 text-sm text-red-700 hover:bg-red-50"
            aria-label={`${t("saved.remove")}: ${s.name}`}
            onClick={() => {
              removeTrip(s.id);
              setItems(listSaved());
            }}
          >
            {t("saved.remove")}
          </button>
        </li>
      ))}
    </ul>
  );
}
