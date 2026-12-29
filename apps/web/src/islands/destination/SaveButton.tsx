/** "Save offline" toggle for a destination page (kc.saved + SW page cache). */
import { useEffect, useState } from "preact/hooks";
import { langHref, makeT, originText, querySummary, type Dict, type Lang } from "../../lib/format";
import { readQuery } from "../../lib/query";
import { isSaved, removeTrip, saveTrip } from "../../lib/saved";

export interface SaveButtonProps {
  lang: Lang;
  strings: Dict;
  id: string;
  name: string;
  state: string;
  photo?: string;
  /** city id → name, for the saved-trip summary line */
  cityNames: Record<string, string>;
}

export default function SaveButton({ lang, strings, id, name, state, photo, cityNames }: SaveButtonProps) {
  const t = makeT(strings);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  useEffect(() => setStatus(isSaved(id) ? "saved" : "idle"), [id]);

  async function onClick() {
    if (status === "saved") {
      removeTrip(id);
      return setStatus("idle");
    }
    setStatus("saving");
    const { query, hasCity, place } = readQuery(location.search, Object.keys(cityNames));
    await saveTrip(
      {
        id,
        name,
        state,
        url: location.pathname + location.search,
        // "📍 Near Whitefield, Bengaluru · 3 days · Jan · Family" for a GPS start, the town or city name otherwise
        summary: hasCity ? querySummary(t, query, originText(t, cityNames[query.originId]!, place, "dest.near")) : undefined,
        photo,
        savedAt: Date.now(),
      },
      [langHref("/saved", lang)],
    );
    setStatus("saved");
  }

  const saved = status === "saved";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={status === "saving"}
      aria-pressed={saved}
      class={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-medium ${
        saved ? "border-leaf bg-leaf/10 text-leaf" : "border-stone-300 bg-white"
      }`}
      title={saved ? t("dest.unsave") : undefined}
    >
      <span aria-hidden="true">{saved ? "✓" : "⬇"}</span>
      {status === "saving" ? t("dest.saving") : saved ? t("dest.saved") : t("dest.save")}
    </button>
  );
}
