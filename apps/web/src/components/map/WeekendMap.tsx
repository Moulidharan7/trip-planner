/**
 * CONTRACT (owned by the map worker): "Weekend Map" – India outline (SVG, no tiles) with the origin city
 * and destination dots coloured by travel band. Works offline, screenshot-friendly.
 */
export type TravelBand = "4h" | "8h" | "overnight" | "far";
export interface WeekendMapPoint {
  id: string;
  name: string;
  lat: number;
  lng: number;
  band: TravelBand;
  score: number; // 0–100, bigger dot = better match
}
export interface WeekendMapProps {
  lang: "en" | "hi" | "ta";
  origin: { name: string; lat: number; lng: number };
  points: WeekendMapPoint[];
  /** Called when a dot is tapped. */
  onSelect?: (id: string) => void;
}
export default function WeekendMap(props: WeekendMapProps) {
  return <div class="h-80 rounded-xl bg-stone-200 grid place-items-center text-sm">Weekend map from {props.origin.name}: {props.points.length} places</div>;
}
