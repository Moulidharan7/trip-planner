/**
 * Static SVG mini-map: the official India outline with a dot at one place. No tiles, works offline.
 * Used as the placeholder and the offline / no-WebGL fallback of DestinationMap.
 */
import { fitProjection, INDIA_BBOX, outlinePath, type OutlineGeoJSON } from "./geo";
import { MAP_COLORS, MAP_FONT } from "./weekendScene";

export interface MiniMapProps {
  outline: OutlineGeoJSON | null;
  name: string;
  lat: number;
  lng: number;
  label: string;
}

const W = 300;
const H = 320;

export default function MiniMap({ outline, name, lat, lng, label }: MiniMapProps) {
  const { project } = fitProjection(INDIA_BBOX, W, H, 10);
  const [x, y] = project(lng, lat);
  const right = x < W * 0.6;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} class="h-full w-full" role="img" aria-label={label} style={{ fontFamily: MAP_FONT }}>
      {outline && <path d={outlinePath(outline, project)} fill={MAP_COLORS.land} stroke={MAP_COLORS.border} stroke-width={1} stroke-linejoin="round" />}
      <circle cx={x} cy={y} r={11} fill="#e8590c" opacity={0.25} />
      <circle cx={x} cy={y} r={5} fill="#e8590c" stroke={MAP_COLORS.paper} stroke-width={1.5} />
      <text
        x={right ? x + 10 : x - 10}
        y={y + 4}
        text-anchor={right ? "start" : "end"}
        font-size={13}
        font-weight={700}
        fill={MAP_COLORS.ink}
        stroke={MAP_COLORS.paper}
        stroke-width={3}
        paint-order="stroke"
      >
        {name}
      </text>
    </svg>
  );
}
