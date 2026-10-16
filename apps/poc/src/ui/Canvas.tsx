import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  addAnchor,
  addInteraction,
  deleteElements,
  moveInteractionFreeEnds,
  moveNodes,
  setAnchorPosition,
  setEndpoint,
} from '../model/commands';
import {
  anchorPoint,
  groupRect,
  nodeRect,
  pointAt,
  polylineLength,
  PORTS,
  projectOnPolyline,
  relPoint,
  routePoints,
  type Pt,
} from '../model/geometry';
import { rawGraphics, type RawGraphic } from '../model/gpml';
import type { DataNode, GraphId, Interaction, Pathway } from '../model/types';
import { canvasApi, store, useEditor } from '../store';
import { markerId, Markers } from './Markers';

/** 端点をドロップしたときの接続先 */
type Snap =
  | { kind: 'ref'; graphRef: GraphId; relX: number; relY: number }
  | { kind: 'line'; interactionId: GraphId; t: number; x: number; y: number } // ドロップ時に Anchor を作る
  | { kind: 'free' };

type Drag =
  | { kind: 'pan'; sx: number; sy: number; tx: number; ty: number }
  | { kind: 'nodes'; ids: GraphId[]; last: Pt }
  | { kind: 'edge'; id: GraphId; last: Pt }
  | { kind: 'endpoint'; id: GraphId; end: 'start' | 'end'; created: boolean }
  | { kind: 'anchor'; id: GraphId };

const color = (hex: string, fallback: string) => (hex ? `#${hex}` : fallback);

/** Interaction a が b に依存しているか（a の端点が b 上の Anchor を参照している） */
function dependsOn(p: Pathway, a: Interaction, b: GraphId): boolean {
  return a.points.some((pt) => pt.graphRef && p.anchors[pt.graphRef]?.interactionId === b);
}

/** 点 q の近くにある接続先を探す。優先順位: Anchor > ノードの接続点 > 他の Interaction の線上 */
function findSnap(p: Pathway, q: Pt, ownId: GraphId, k: number): Snap {
  // 自分自身や、自分に依存している Interaction には接続しない（Anchor の参照が循環するため）
  const allowed = (it: Interaction | undefined) => !!it && it.graphId !== ownId && !dependsOn(p, it, ownId);

  for (const a of Object.values(p.anchors)) {
    if (!allowed(p.interactions[a.interactionId])) continue;
    const pos = anchorPoint(p, a);
    if (pos && Math.hypot(pos.x - q.x, pos.y - q.y) < 10 / k) {
      return { kind: 'ref', graphRef: a.graphId, relX: 0, relY: 0 };
    }
  }

  let best: Snap | null = null;
  let bestD = Infinity;
  const margin = 18 / k;
  for (const n of Object.values(p.nodes)) {
    const r = nodeRect(n);
    if (q.x < r.x - margin || q.x > r.x + r.width + margin || q.y < r.y - margin || q.y > r.y + r.height + margin) {
      continue;
    }
    for (const port of PORTS) {
      const pp = relPoint(r, port.relX, port.relY);
      const d = Math.hypot(pp.x - q.x, pp.y - q.y);
      if (d < bestD) {
        bestD = d;
        best = { kind: 'ref', graphRef: n.graphId, relX: port.relX, relY: port.relY };
      }
    }
  }
  if (best) return best;

  for (const it of Object.values(p.interactions)) {
    if (!allowed(it)) continue;
    const route = routePoints(it);
    const proj = projectOnPolyline(route, q);
    if (proj.distance < 8 / k) {
      const at = pointAt(route, proj.t);
      return { kind: 'line', interactionId: it.graphId, t: proj.t, x: at.x, y: at.y };
    }
  }
  return { kind: 'free' };
}

export function Canvas() {
  const { pathway: p, selection } = useEditor();
  const svgRef = useRef<SVGSVGElement>(null);
  const [view, setView] = useState({ tx: 40, ty: 40, k: 1 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const dragRef = useRef<Drag | null>(null);
  const snapRef = useRef<Snap | null>(null);
  const [dragKind, setDragKind] = useState<Drag['kind'] | null>(null);
  const [snap, setSnap] = useState<Snap | null>(null);
  const [hoverNode, setHoverNode] = useState<GraphId | null>(null);
  const [cursor, setCursor] = useState<Pt | null>(null);

  const toWorld = (e: { clientX: number; clientY: number }): Pt => {
    const r = svgRef.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (e.clientX - r.left - v.tx) / v.k, y: (e.clientY - r.top - v.ty) / v.k };
  };

  const fit = () => {
    const svg = svgRef.current;
    const pw = store.getState().pathway;
    if (!svg) return;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const add = (x: number, y: number) => {
      x1 = Math.min(x1, x);
      y1 = Math.min(y1, y);
      x2 = Math.max(x2, x);
      y2 = Math.max(y2, y);
    };
    for (const n of Object.values(pw.nodes)) {
      const r = nodeRect(n);
      add(r.x, r.y);
      add(r.x + r.width, r.y + r.height);
    }
    for (const it of Object.values(pw.interactions)) for (const pt of it.points) add(pt.x, pt.y);
    if (!Number.isFinite(x1)) return;
    const box = svg.getBoundingClientRect();
    const k = Math.min((box.width - 60) / Math.max(x2 - x1, 1), (box.height - 60) / Math.max(y2 - y1, 1), 1.5);
    setView({ k, tx: box.width / 2 - ((x1 + x2) / 2) * k, ty: box.height / 2 - ((y1 + y2) / 2) * k });
  };

  useEffect(() => {
    canvasApi.center = () => {
      const r = svgRef.current!.getBoundingClientRect();
      const v = viewRef.current;
      return { x: (r.width / 2 - v.tx) / v.k, y: (r.height / 2 - v.ty) / v.k };
    };
    canvasApi.fit = fit;
  });

  useEffect(() => {
    requestAnimationFrame(fit);
    const el = svgRef.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      setView((v) => {
        const k = Math.min(Math.max(v.k * Math.exp(-e.deltaY * 0.0015), 0.1), 8);
        return { k, tx: mx - ((mx - v.tx) * k) / v.k, ty: my - ((my - v.ty) * k) / v.k };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // ---- ドラッグ ----

  const onMove = (ev: PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const q = toWorld(ev);
    setCursor(q);
    switch (d.kind) {
      case 'pan':
        setView((v) => ({ ...v, tx: d.tx + ev.clientX - d.sx, ty: d.ty + ev.clientY - d.sy }));
        break;
      case 'nodes': {
        const dx = q.x - d.last.x, dy = q.y - d.last.y;
        store.apply((pw) => moveNodes(pw, d.ids, dx, dy));
        d.last = q;
        break;
      }
      case 'edge': {
        const dx = q.x - d.last.x, dy = q.y - d.last.y;
        store.apply((pw) => moveInteractionFreeEnds(pw, d.id, dx, dy));
        d.last = q;
        break;
      }
      case 'endpoint': {
        const s = findSnap(store.getState().pathway, q, d.id, viewRef.current.k);
        snapRef.current = s;
        setSnap(s);
        store.apply((pw) =>
          setEndpoint(pw, d.id, d.end, s.kind === 'ref' ? s : { kind: 'free', x: q.x, y: q.y }),
        );
        break;
      }
      case 'anchor': {
        const pw = store.getState().pathway;
        const it = pw.interactions[pw.anchors[d.id]?.interactionId];
        if (it) {
          const t = projectOnPolyline(routePoints(it), q).t;
          store.apply((x) => setAnchorPosition(x, d.id, t));
        }
        break;
      }
    }
  };

  const onUp = () => {
    const d = dragRef.current;
    if (d?.kind === 'endpoint') {
      const s = snapRef.current;
      if (s?.kind === 'line') {
        store.apply((pw) => {
          const anchorId = addAnchor(pw, s.interactionId, s.t);
          setEndpoint(pw, d.id, d.end, { kind: 'ref', graphRef: anchorId, relX: 0, relY: 0 });
        });
      }
      // 接続点をクリックしただけ（ほとんど動かしていない）なら、作りかけのエッジを消す
      const it = store.getState().pathway.interactions[d.id];
      if (d.created && it && polylineLength(it.points) < 5) {
        store.apply((pw) => deleteElements(pw, [d.id]));
      }
    }
    if (d && d.kind !== 'pan') store.endGesture();
    dragRef.current = null;
    snapRef.current = null;
    setDragKind(null);
    setSnap(null);
  };

  const startDrag = (e: ReactPointerEvent, drag: Drag) => {
    e.stopPropagation();
    // テーブルで編集中のセルを確定させる
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (drag.kind !== 'pan') store.beginGesture();
    dragRef.current = drag;
    setDragKind(drag.kind);
    const move = (ev: PointerEvent) => onMove(ev);
    const up = () => {
      onUp();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  // ---- 要素ごとのイベント ----

  const onNodeDown = (e: ReactPointerEvent, n: DataNode) => {
    if (e.button !== 0) return;
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      e.stopPropagation();
      const sel = selection.includes(n.graphId)
        ? selection.filter((x) => x !== n.graphId)
        : [...selection, n.graphId];
      store.select(sel);
      return;
    }
    let ids = selection.filter((id) => p.nodes[id]);
    if (!selection.includes(n.graphId)) {
      ids = [n.graphId];
      store.select(ids);
    }
    startDrag(e, { kind: 'nodes', ids, last: toWorld(e) });
  };

  const onPortDown = (e: ReactPointerEvent, n: DataNode, relX: number, relY: number) => {
    if (e.button !== 0) return;
    startDrag(e, { kind: 'endpoint', id: '', end: 'end', created: true });
    const at = relPoint(nodeRect(n), relX, relY);
    const id = store.apply((pw) => {
      const iid = addInteraction(pw, store.getState().edgeType, at, at);
      setEndpoint(pw, iid, 'start', { kind: 'ref', graphRef: n.graphId, relX, relY });
      return iid;
    });
    (dragRef.current as Extract<Drag, { kind: 'endpoint' }>).id = id;
    store.select([id]);
  };

  const onInteractionDown = (e: ReactPointerEvent, it: Interaction) => {
    if (e.button !== 0) return;
    store.select([it.graphId]);
    startDrag(e, { kind: 'edge', id: it.graphId, last: toWorld(e) });
  };

  const onEndpointDown = (e: ReactPointerEvent, it: Interaction, end: 'start' | 'end') => {
    if (e.button !== 0) return;
    startDrag(e, { kind: 'endpoint', id: it.graphId, end, created: false });
  };

  const onAnchorDown = (e: ReactPointerEvent, id: GraphId) => {
    if (e.button !== 0) return;
    store.select([id]);
    startDrag(e, { kind: 'anchor', id });
  };

  const onBackgroundDown = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    store.select([]);
    const v = viewRef.current;
    startDrag(e, { kind: 'pan', sx: e.clientX, sy: e.clientY, tx: v.tx, ty: v.ty });
  };

  const openDialog = (e: React.MouseEvent, id: GraphId) => {
    e.stopPropagation();
    store.openDialog(id);
  };

  // ---- 描画 ----

  const raws = useMemo(() => rawGraphics(p.rawXml), [p.rawXml]);
  const k = view.k;
  const selected = new Set(selection);
  const snapNode = snap?.kind === 'ref' && p.nodes[snap.graphRef] ? snap.graphRef : null;
  const showPortsFor = (id: GraphId) =>
    dragKind === 'endpoint' ? id === snapNode : dragKind === null && (id === hoverNode || selected.has(id));
  const selectedInteractions = selection.map((id) => p.interactions[id]).filter(Boolean);
  const selectedAnchorHosts = new Set(selection.map((id) => p.anchors[id]?.interactionId).filter(Boolean));

  return (
    <div className="canvas-wrap">
      <svg ref={svgRef} className={`canvas drag-${dragKind ?? 'none'}`} onPointerDown={onBackgroundDown}>
        <Markers />
        <defs>
          <pattern id="grid" width={20} height={20} patternUnits="userSpaceOnUse">
            <path d="M20,0 L0,0 L0,20" fill="none" stroke="#eef0f3" strokeWidth={1} />
          </pattern>
        </defs>
        <g transform={`translate(${view.tx},${view.ty}) scale(${k})`}>
          <rect
            x={0}
            y={0}
            width={p.boardWidth}
            height={p.boardHeight}
            fill="url(#grid)"
            stroke="#d9dde3"
            strokeWidth={1 / k}
            pointerEvents="none"
          />

          {Object.values(p.groups).map((g) => {
            const r = groupRect(p, g);
            if (!r) return null;
            return (
              <rect
                key={g.groupId}
                className="group-box"
                {...r}
                fill={g.style === 'Complex' ? '#f4f4f4' : 'none'}
                strokeWidth={1 / k}
              />
            );
          })}

          {raws.map((g, i) => (
            <RawGraphicView key={g.graphId || i} g={g} />
          ))}

          {Object.values(p.interactions).map((it) => {
            const d = 'M' + routePoints(it).map((pt) => `${pt.x},${pt.y}`).join(' L');
            const sel = selected.has(it.graphId) || selectedAnchorHosts.has(it.graphId);
            const unresolved = it.points.every((pt) => !pt.graphRef);
            return (
              <g key={it.graphId} data-id={it.graphId}>
                {sel && <path d={d} className="edge-selected" strokeWidth={it.lineThickness + 6} />}
                <path
                  d={d}
                  fill="none"
                  stroke={color(it.color, '#111')}
                  strokeWidth={it.lineThickness}
                  strokeDasharray={it.lineStyle === 'Broken' ? '6 4' : undefined}
                  opacity={unresolved ? 0.6 : 1}
                  markerEnd={it.arrowHead ? `url(#${markerId(it.arrowHead)})` : undefined}
                  markerStart={it.startArrowHead ? `url(#${markerId(it.startArrowHead)})` : undefined}
                />
                <path
                  d={d}
                  className="edge-hit"
                  strokeWidth={10 / k}
                  onPointerDown={(e) => onInteractionDown(e, it)}
                  onDoubleClick={(e) => openDialog(e, it.graphId)}
                />
              </g>
            );
          })}

          {Object.values(p.anchors).map((a) => {
            const pos = anchorPoint(p, a);
            if (!pos) return null;
            const sel = selected.has(a.graphId);
            return (
              <circle
                key={a.graphId}
                data-id={a.graphId}
                className={`anchor ${sel ? 'selected' : ''} ${a.shape === 'Circle' ? 'circle' : ''}`}
                cx={pos.x}
                cy={pos.y}
                r={(sel ? 5 : 3.5) / Math.max(k, 0.6)}
                strokeWidth={1 / k}
                onPointerDown={(e) => onAnchorDown(e, a.graphId)}
                onDoubleClick={(e) => openDialog(e, a.graphId)}
              />
            );
          })}

          {Object.values(p.nodes).map((n) => (
            <NodeView
              key={n.graphId}
              n={n}
              k={k}
              selected={selected.has(n.graphId)}
              showPorts={showPortsFor(n.graphId)}
              activePort={snapNode === n.graphId && snap?.kind === 'ref' ? `${snap.relX},${snap.relY}` : null}
              onDown={(e) => onNodeDown(e, n)}
              onPortDown={(e, rx, ry) => onPortDown(e, n, rx, ry)}
              onDoubleClick={(e) => openDialog(e, n.graphId)}
              onHover={(h) => setHoverNode(h ? n.graphId : null)}
            />
          ))}

          {selectedInteractions.map((it) =>
            (['start', 'end'] as const).map((end) => {
              const pt = end === 'start' ? it.points[0] : it.points[it.points.length - 1];
              return (
                <circle
                  key={`${it.graphId}-${end}`}
                  className={`handle ${pt.graphRef ? 'connected' : ''}`}
                  cx={pt.x}
                  cy={pt.y}
                  r={5 / k}
                  strokeWidth={1.5 / k}
                  onPointerDown={(e) => onEndpointDown(e, it, end)}
                />
              );
            }),
          )}

          {snap?.kind === 'line' && (
            <circle className="snap-line" cx={snap.x} cy={snap.y} r={6 / k} strokeWidth={2 / k} />
          )}
        </g>
      </svg>
      <div className="canvas-status">
        <span>
          {dragKind === 'endpoint'
            ? 'Drop on a port, an anchor, or an edge to connect (dropping on an edge creates an anchor)'
            : 'Drag from a node port (○) to create an edge / Double-click to edit attributes / Scroll to zoom'}
        </span>
        <span>
          {cursor ? `${Math.round(cursor.x)}, ${Math.round(cursor.y)}  ` : ''}
          {Math.round(k * 100)}%
        </span>
      </div>
    </div>
  );
}

/** 読み込んだ Label / Shape（PoC では表示のみ） */
function RawGraphicView({ g }: { g: RawGraphic }) {
  const x = g.centerX - g.width / 2, y = g.centerY - g.height / 2;
  const stroke = color(g.color, g.tag === 'Label' ? 'none' : '#555');
  const lines = g.textLabel.split('\n');
  const lineH = g.fontSize * 1.2;
  return (
    <g className="raw-graphic">
      {g.shapeType === 'Oval' || g.shapeType === 'mim-degradation' ? (
        <ellipse cx={g.centerX} cy={g.centerY} rx={g.width / 2} ry={g.height / 2} fill="none" stroke={stroke} />
      ) : g.shapeType !== 'None' ? (
        <rect x={x} y={y} width={g.width} height={g.height} fill="none" stroke={stroke} />
      ) : null}
      {g.shapeType === 'mim-degradation' && (
        <line x1={x + g.width} y1={y} x2={x} y2={y + g.height} stroke={stroke} />
      )}
      {g.textLabel && (
        <text
          x={g.centerX}
          y={g.centerY - ((lines.length - 1) * lineH) / 2}
          fontSize={g.fontSize}
          fontWeight={g.fontWeight === 'Bold' ? 'bold' : 'normal'}
          fill={g.color ? `#${g.color}` : '#333'}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {lines.map((line, i) => (
            <tspan key={i} x={g.centerX} dy={i === 0 ? 0 : lineH}>
              {line}
            </tspan>
          ))}
        </text>
      )}
    </g>
  );
}

interface NodeViewProps {
  n: DataNode;
  k: number;
  selected: boolean;
  showPorts: boolean;
  activePort: string | null;
  onDown: (e: ReactPointerEvent) => void;
  onPortDown: (e: ReactPointerEvent, relX: number, relY: number) => void;
  onDoubleClick: (e: React.MouseEvent) => void;
  onHover: (hover: boolean) => void;
}

function NodeView({ n, k, selected, showPorts, activePort, onDown, onPortDown, onDoubleClick, onHover }: NodeViewProps) {
  const r = nodeRect(n);
  const stroke = color(n.color, '#000');
  const fill = color(n.fillColor, '#fff');
  const lines = n.textLabel.split('\n');
  const lineH = n.fontSize * 1.2;
  const shape =
    n.shapeType === 'Oval' ? (
      <ellipse cx={n.centerX} cy={n.centerY} rx={n.width / 2} ry={n.height / 2} fill={fill} stroke={stroke} />
    ) : (
      <rect
        {...r}
        rx={n.shapeType === 'RoundedRectangle' ? 6 : 0}
        fill={n.shapeType === 'None' ? 'transparent' : fill}
        stroke={n.shapeType === 'None' ? 'none' : stroke}
      />
    );
  return (
    <g
      className="node"
      data-id={n.graphId}
      onPointerDown={onDown}
      onDoubleClick={onDoubleClick}
      onPointerEnter={() => onHover(true)}
      onPointerLeave={() => onHover(false)}
    >
      {selected && (
        <rect
          className="node-selected"
          x={r.x - 3 / k}
          y={r.y - 3 / k}
          width={r.width + 6 / k}
          height={r.height + 6 / k}
          strokeWidth={1.5 / k}
        />
      )}
      {shape}
      <text
        x={n.centerX}
        y={n.centerY - ((lines.length - 1) * lineH) / 2}
        fontSize={n.fontSize}
        fontWeight={n.fontWeight === 'Bold' ? 'bold' : 'normal'}
        fill={stroke}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {lines.map((line, i) => (
          <tspan key={i} x={n.centerX} dy={i === 0 ? 0 : lineH}>
            {line}
          </tspan>
        ))}
      </text>
      {showPorts &&
        PORTS.map((port) => {
          const pp = relPoint(r, port.relX, port.relY);
          const active = activePort === `${port.relX},${port.relY}`;
          return (
            <circle
              key={port.name}
              className={`port ${active ? 'active' : ''}`}
              cx={pp.x}
              cy={pp.y}
              r={(active ? 5 : 3.5) / k}
              strokeWidth={1 / k}
              onPointerDown={(e) => onPortDown(e, port.relX, port.relY)}
            >
              <title>{`Create an edge from ${port.name} (RelX=${port.relX}, RelY=${port.relY})`}</title>
            </circle>
          );
        })}
    </g>
  );
}
