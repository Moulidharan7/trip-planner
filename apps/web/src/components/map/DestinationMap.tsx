/**
 * CONTRACT (owned by the map worker): interactive map for one destination.
 * MapLibre + OpenFreeMap tiles, country borders hidden, official India outline overlaid.
 * Must lazy-load maplibre-gl (dynamic import) so it is not in the first-load JS.
 */
export interface DestinationMapProps {
  name: string;
  lat: number;
  lng: number;
  zoom?: number;
}
export default function DestinationMap(props: DestinationMapProps) {
  return <div class="h-64 rounded-xl bg-stone-200 grid place-items-center text-sm">Map: {props.name}</div>;
}
