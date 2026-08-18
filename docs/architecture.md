# Architecture

## Processing pipeline

```text
GFA text
  -> parseGFA                 lossless typed records and warnings
  -> buildBidirectedGraph     canonical segments, oriented nodes, edge pairs
  -> calculateGraphStats      lengths, degrees, depth quartiles, components
  -> layoutGraph              component-aware ELK coarse anchors
  -> buildGraphGeometry       backbone, strand offsets, ports, precomputed edges
  -> renderSVG                semantic, layered, self-contained SVG
```

## Boundaries

- `src/core` contains deterministic parsing and graph rules. It has no DOM, server, or ELK dependency.
- `src/layout` converts canonical SegmentPairs to coarse ELK nodes, lays out connected components, packs them, and estimates stable backbone axes.
- `src/geometry` owns bounded length scaling, vector math, strand offsets, biological ports, node paths, Bézier control points, self-loops, reverse-pair hairpins, and bounds.
- `src/render` only serializes precomputed geometry and applies colour/label/SVG presentation policy.
- `src/export` produces portable SVG, browser PNG, and integration JSON artifacts.
- `src/server` is only an HTTP adapter. Routes call the public library API and do not contain graph logic.
- `public` is a framework-free consumer of the same HTTP/library model.

## Core data contracts

`parseGFA(text)` returns parsed segment and link records while preserving raw fields and unknown tags.

`buildBidirectedGraph(parsed)` returns:

```js
{
  metadata,
  segments,       // one per physical GFA segment
  orientedNodes,  // segment+ and segment-
  links,          // parsed GFA links
  edges,          // unique directed oriented edges used for rendering
  edgePairs,      // one per physical connection
  warnings
}
```

The physical edge key is based on the sorted pair of a directed link identity and its reverse-complement identity. This makes a GFA link and an explicitly repeated reverse-complement link converge on one `EdgePair`.

## Layout contract

ELK lays out a reduced undirected graph whose nodes are canonical segment pairs. It supplies component topology and anchors only. Post-processing estimates a local tangent for each segment from neighbouring anchors, constructs a bounded centreline, and offsets `+` and `-` in opposite normal directions. The renderer therefore never treats ELK rectangles or orthogonal edge sections as final geometry.

Each physical connection enters ELK once; its reverse-complement edge does not double the coarse graph weight. After the initial principal axis is estimated, a deterministic 180-degree direction optimization minimizes biological head-to-tail port distance. This keeps long segment bodies dominant and connectors short without changing graph topology or orientation semantics.

## Scale and safety

- `MAX_INTERACTIVE_NODES` warns before an expensive interactive render.
- Components are laid out separately and packed into non-overlapping rows.
- Node visual length is clamped.
- Parser input and upload size are bounded by the server.
- All public functions avoid DOM globals so the core can be embedded in another Node.js project.
