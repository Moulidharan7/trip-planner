/**
 * Dev-only demo for /dev/map: WeekendMap for a chosen origin city (bands from a rough distance rule,
 * scores made up from distance) plus the canvas share image from drawWeekendMap.
 */
import { useMemo, useRef, useState } from "preact/hooks";
import WeekendMap, { drawWeekendMap, type TravelBand, type WeekendMapPoint } from "../WeekendMap";

interface Place {
  id: string;
  name: string;
  lat: number;
  lng: number;
}
export interface WeekendMapDemoProps {
  lang: "en" | "hi" | "ta";
  cities: Place[];
  destinations: Place[];
}

function km(a: Place, b: Place) {
  const r = (x: number) => (x * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export default function WeekendMapDemo({ lang, cities, destinations }: WeekendMapDemoProps) {
  const [cityId, setCityId] = useState(cities[0]?.id ?? "");
  const [selected, setSelected] = useState<string>();
  const [img, setImg] = useState<string>();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const origin = cities.find((c) => c.id === cityId) ?? cities[0]!;

  const points = useMemo<WeekendMapPoint[]>(
    () =>
      destinations.map((d) => {
        const h = (km(origin, d) * 1.35) / 50;
        const band: TravelBand = h <= 4 ? "4h" : h <= 8 ? "8h" : h <= 16 ? "overnight" : h <= 40 ? "flight" : "far";
        return { id: d.id, name: d.name, lat: d.lat, lng: d.lng, band, score: Math.max(5, Math.round(100 - h * 3)) };
      }),
    [origin, destinations],
  );

  const draw = async () => {
    const c = canvasRef.current;
    if (!c) return;
    await drawWeekendMap(c.getContext("2d")!, { lang, origin, points }, { footer: location.host });
    setImg(c.toDataURL("image/png"));
  };

  return (
    <div class="space-y-3">
      <label class="block text-sm">
        Origin{" "}
        <select class="min-h-11 rounded border border-stone-300 bg-white px-2" value={cityId} onChange={(e) => setCityId((e.target as HTMLSelectElement).value)}>
          {cities.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <WeekendMap lang={lang} origin={origin} points={points} onSelect={setSelected} />
      <p class="text-sm" aria-live="polite" data-testid="selected">
        Selected: {selected ?? "–"}
      </p>
      <button type="button" class="min-h-11 rounded-lg bg-brand px-4 font-semibold text-white" onClick={draw}>
        Draw share image (1080×1350)
      </button>
      <canvas ref={canvasRef} width={1080} height={1350} class="hidden" />
      {img && <img src={img} alt="Share image preview" class="w-full max-w-sm rounded-lg border border-stone-200" data-testid="share-img" />}
    </div>
  );
}
