import type { ReaderMapV1 } from "../generated/authoring.js";
export type { ReaderMapV1 } from "../generated/authoring.js";

export interface ReaderMapLabels {
  readonly options: ReadonlyMap<string, string>;
  readonly units: ReadonlyMap<string, string>;
}

/** The optional display labels come from the host's current reading language. */
export function RevealedReaderMap({ map, labels }: { readonly map: ReaderMapV1; readonly labels?: ReaderMapLabels }) {
  const nodes = new Map(map.nodes.map(node => [node.node, node]));
  const height = map.nodes.reduce((height, node) => Math.max(height, (node.y + 1) * 80), 100);
  const chosen = [...new Set(map.edges.flatMap(edge => edge.option ? [edge.option] : []))];
  return <section aria-label="Revealed story map" data-testid="reader-map" style={{ marginTop: 24, maxWidth: "100%" }}>
    <h2>Your revealed map</h2>
    <p>{map.sources.every(source => source.complete) ? "This map follows your saved journey." : "Some history is unavailable. This map shows only verified visits."}</p>
    <div role="region" aria-label="Scrollable revealed map" tabIndex={0} style={{ overflow: "auto", maxWidth: "100%", maxHeight: 400 }}>
    <svg width={640} height={height} viewBox={`0 0 640 ${height}`} role="img" aria-label="Visited story connections" style={{ display: "block", width: 640, minWidth: 640, height }}>
      {map.edges.map((edge, index) => {
        const a = nodes.get(edge.source), b = nodes.get(edge.target);
        if (!a || !b) return null;
        const label = edge.option ? labels?.options.get(edge.option) : undefined;
        return <line key={index} x1={a.x * 76 + 36} y1={a.y * 80 + 40} x2={b.x * 76 + 36} y2={b.y * 80 + 40}
          stroke={edge.option ? "#39736a" : "currentColor"} strokeWidth={edge.option ? 2 : 1}>{label && <title>{label}</title>}</line>;
      })}
      {map.nodes.map((node, index) => {
        const label = node.unit_id ? labels?.units.get(node.unit_id) : undefined;
        return <g key={node.node} data-map-node={index + 1}>
          <title>{label ?? `Visited point ${index + 1}`}</title>
          <circle cx={node.x * 76 + 36} cy={node.y * 80 + 40} r={18} fill="#e7eadb" stroke="#3c5246" />
          <text x={node.x * 76 + 36} y={node.y * 80 + 45} textAnchor="middle" fontSize={16}>{index + 1}</text>
        </g>;
      })}
    </svg>
    </div>
    <p>{map.units.length} revealed units · {map.endings.length} reached endings</p>
    {labels && chosen.length > 0 && <ol aria-label="Choices taken">{chosen.map((id, index) =>
      <li key={id}>{labels.options.get(id) ?? `Choice ${index + 1}`}</li>)}</ol>}
    <ul aria-label="Visible options">{map.sources.flatMap(source => source.frontier).map((option, index) =>
      <li key={`${option.option}:${index}`}>{labels?.options.get(option.option) ?? `Visible option ${index + 1}`}{option.enabled ? "" : " (unavailable)"}</li>)}</ul>
  </section>;
}

