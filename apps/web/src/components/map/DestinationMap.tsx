/**
 * CONTRACT (owned by the map worker): interactive map for one destination.
 * MapLibre + OpenFreeMap tiles, country borders hidden, official India outline overlaid.
 * Must lazy-load maplibre-gl (dynamic import) so it is not in the first-load JS.
 *
 * Shows the SVG mini-map first; when the box scrolls into view (and we are online with WebGL) it loads
 * maplibre-gl + the OpenFreeMap style, makes the style India-compliant (see mapStyle.ts) and swaps in
 * the interactive map. Any failure leaves the SVG mini-map in place.
 */
import { useEffect, useRef, useState } from "preact/hooks";
import { langFromParam, t, type Lang } from "../../i18n";
import { loadDetailedOutline, loadOutline, type OutlineGeoJSON } from "./geo";
import { ATTRIBUTION, prepareStyle, STYLE_URL, type TileJSON } from "./mapStyle";
import MiniMap from "./MiniMap";
// URL only – the stylesheet is added when the map loads, so it never blocks page rendering
import maplibreCssUrl from "maplibre-gl/dist/maplibre-gl.css?url";

export interface DestinationMapProps {
  name: string;
  lat: number;
  lng: number;
  zoom?: number;
}

type Status = "idle" | "loading" | "ready" | "fallback";

/** Style + TileJSON are fetched once per page and shared by all maps on it. */
let styleCache: Promise<[unknown, TileJSON | undefined]> | undefined;
function loadStyle() {
  styleCache ??= fetch(STYLE_URL)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`style: HTTP ${r.status}`))))
    .then(async (style: { sources: Record<string, { type: string; url?: string }> }) => {
      const url = Object.values(style.sources).find((s) => s.type === "vector" && s.url)?.url;
      const tj = url ? await fetch(url).then((r) => (r.ok ? (r.json() as Promise<TileJSON>) : undefined)) : undefined;
      return [style, tj] as [unknown, TileJSON | undefined];
    })
    .catch((e: unknown) => {
      styleCache = undefined;
      throw e;
    });
  return styleCache;
}

let cssPromise: Promise<void> | undefined;
function loadMaplibreCss(): Promise<void> {
  cssPromise ??= new Promise((resolve) => {
    const link = Object.assign(document.createElement("link"), { rel: "stylesheet", href: maplibreCssUrl });
    link.onload = link.onerror = () => resolve();
    document.head.append(link);
  });
  return cssPromise;
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export default function DestinationMap({ name, lat, lng, zoom = 9 }: DestinationMapProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<HTMLDivElement>(null);
  const [outline, setOutline] = useState<OutlineGeoJSON | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [lang, setLang] = useState<Lang>("en");

  useEffect(() => {
    setLang(langFromParam(document.documentElement.lang));
    loadOutline().then(setOutline, () => {});
  }, []);

  useEffect(() => {
    const box = boxRef.current;
    const container = mapRef.current;
    if (!box || !container) return;
    let cancelled = false;
    let map: import("maplibre-gl").Map | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const fail = () => {
      if (cancelled) return;
      map?.remove();
      map = undefined;
      setStatus("fallback");
    };

    const start = async () => {
      if (!navigator.onLine || !hasWebGL()) return setStatus("fallback");
      setStatus("loading");
      try {
        const [maplibre, , [style, tileJson], india] = await Promise.all([
          import("maplibre-gl"),
          loadMaplibreCss(),
          loadStyle(),
          loadDetailedOutline(),
        ]);
        if (cancelled) return;
        map = new maplibre.Map({
          container,
          style: prepareStyle(style as import("maplibre-gl").StyleSpecification, india, tileJson),
          center: [lng, lat],
          zoom,
          attributionControl: false,
          cooperativeGestures: true, // one-finger scroll keeps scrolling the page on phones
        });
        map.addControl(new maplibre.AttributionControl({ compact: false, customAttribution: ATTRIBUTION }));
        map.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
        new maplibre.Marker({ color: "#e8590c" }).setLngLat([lng, lat]).addTo(map);
        timer = setTimeout(fail, 15000); // tiles never arrived (flaky network)
        map.once("load", () => {
          clearTimeout(timer);
          if (!cancelled) setStatus("ready");
        });
        map.on("error", (e) => {
          // a missing tile later on is harmless; only give up if the map never loaded
          if (!map?.loaded()) {
            console.warn("DestinationMap:", e.error);
            if (!map?.isStyleLoaded()) fail();
          }
        });
        if (import.meta.env.DEV) ((window as unknown as { __kcMaps?: unknown[] }).__kcMaps ??= []).push(map);
      } catch (e) {
        console.warn("DestinationMap: falling back to the SVG map", e);
        fail();
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((en) => en.isIntersecting)) {
          io.disconnect();
          void start();
        }
      },
      { rootMargin: "200px" },
    );
    io.observe(box);
    return () => {
      cancelled = true;
      io.disconnect();
      clearTimeout(timer);
      map?.remove();
    };
  }, [lat, lng, zoom]);

  const ready = status === "ready";
  return (
    <div ref={boxRef} class="relative h-64 overflow-hidden rounded-xl border border-stone-200 bg-paper" aria-label={t(lang, "map.dest.aria", { name })} role="region">
      <div class={`absolute inset-0 p-2 transition-opacity ${ready ? "opacity-0" : "opacity-100"}`} aria-hidden={ready}>
        <MiniMap outline={outline} name={name} lat={lat} lng={lng} label={t(lang, "map.dest.aria", { name })} />
      </div>
      {/* maplibre's CSS sets position:relative on the map container, so it gets its own wrapper */}
      <div class={`absolute inset-0 transition-opacity ${ready ? "opacity-100" : "pointer-events-none opacity-0"}`}>
        <div ref={mapRef} class="h-full w-full" />
      </div>
      {(status === "loading" || status === "fallback") && (
        <p class="absolute bottom-2 left-2 rounded bg-paper/90 px-2 py-0.5 text-xs text-muted" aria-live="polite">
          {t(lang, status === "loading" ? "map.dest.loading" : "map.dest.offline")}
        </p>
      )}
    </div>
  );
}
