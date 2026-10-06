// ArrowHead の SVG マーカー。どれも右向きに描き、先端（refX）を端点に合わせる。
// orient="auto-start-reverse" にしているので、始点の矢印にも同じマーカーを使える。

const SHAPES: Record<string, { path: string; fill: boolean; refX: number; w?: number; strokeWidth?: number }> = {
  Arrow: { path: 'M0,1 L10,5 L0,9 z', fill: true, refX: 10 },
  'mim-conversion': { path: 'M0,1.5 L10,5 L0,8.5 z', fill: true, refX: 10 },
  'mim-modification': { path: 'M0,1.5 L10,5 L0,8.5 z', fill: true, refX: 10 },
  'mim-catalysis': { path: 'M1,5 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0', fill: false, refX: 9 },
  'mim-stimulation': { path: 'M0,1 L10,5 L0,9 z', fill: false, refX: 10 },
  'mim-necessary-stimulation': { path: 'M4,1 L13,5 L4,9 z M1,0 L1,10', fill: false, refX: 13, w: 14 },
  'mim-inhibition': { path: 'M9,0 L9,10', fill: false, refX: 9, strokeWidth: 2 },
  TBar: { path: 'M9,0 L9,10', fill: false, refX: 9, strokeWidth: 2 },
  'mim-binding': { path: 'M0,1 L10,5 L0,9', fill: false, refX: 10 },
  'mim-cleavage': { path: 'M0,1 L10,5 L0,9 z', fill: true, refX: 10 },
  'mim-transcription-translation': { path: 'M0,1 L10,5 L0,9 z', fill: false, refX: 10 },
};

export function markerId(arrowHead: string): string | undefined {
  if (!arrowHead) return undefined;
  return `ah-${SHAPES[arrowHead] ? arrowHead : 'Arrow'}`;
}

export function Markers() {
  return (
    <defs>
      {Object.entries(SHAPES).map(([name, s]) => (
        <marker
          key={name}
          id={`ah-${name}`}
          viewBox={`-1 -1 ${(s.w ?? 10) + 2} 12`}
          refX={s.refX}
          refY={5}
          markerWidth={(s.w ?? 10) + 2}
          markerHeight={12}
          orient="auto-start-reverse"
          markerUnits="userSpaceOnUse"
        >
          <path
            d={s.path}
            fill={s.fill ? '#111' : '#fff'}
            stroke="#111"
            strokeWidth={s.strokeWidth ?? 1}
            strokeLinejoin="round"
          />
        </marker>
      ))}
    </defs>
  );
}
