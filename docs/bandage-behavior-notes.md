# Bandage behavior notes

This document records observable graph behaviors used as design input. The implementation in this project is an independent JavaScript design; no Bandage source is copied, translated, linked, or executed.

## Files reviewed

- `graph/assemblygraph.cpp` and `.h`
- `graph/debruijnnode.cpp` and `.h`
- `graph/debruijnedge.cpp` and `.h`
- `graph/graphicsitemnode.cpp` and `.h`
- `graph/graphicsitemedge.cpp` and `.h`
- relevant defaults in `program/settings.cpp` and `.h`

## Observed behavior and rules reimplemented here

1. **GFA records.** Header (`H`) records carry metadata. Segment (`S`) records supply an identifier, sequence, and typed optional tags. Link (`L`) records supply source and target identifiers, an orientation for each endpoint, and a CIGAR overlap. Segments and links can occur in either order, so links should be resolved after parsing. Unsupported records should not stop a useful load.
2. **Oriented segment model.** A physical segment is represented by two oriented logical nodes, named with `+` and `-` suffixes. The two nodes share sequence length and depth but may carry orientation-specific label and colour metadata.
3. **Reverse-complement nodes.** The two logical nodes are paired. The negative sequence, when needed, is the reverse complement of the positive sequence. Direction is explicit in the node identity rather than inferred from layout.
4. **Reverse-complement edges.** A directed connection `A(o1) -> B(o2)` is paired with `B(invert(o2)) -> A(invert(o1))`. Some connections, such as `A+ -> A-`, are their own reverse complement and must not be duplicated.
5. **Lengths.** A present sequence determines length. For `*`, the `LN` tag is the fallback; absent length becomes zero. Drawing length is scaled and bounded rather than allowed to dominate the entire canvas.
6. **Depth.** Direct depth (`DP`) is preferred. Count-like `KC`, `RC`, and `FC` tags are divided by segment length, in that order. Missing or unusable values fall back to depth 1. Graph summaries use length-weighted mean depth and quartile-like ranges for useful colour scaling.
7. **Node visuals.** A node is a stroked or filled path with visible direction at its final endpoint. Its internal representation is a centreline/polyline rather than a fixed rectangle, allowing later curved-segment work. Width can optionally respond to depth.
8. **Edge attachment.** Edges leave the last point of the source-oriented node and arrive at the first point of the target-oriented node. If only the opposite oriented node is displayed, its endpoints are interpreted in reverse.
9. **Smooth edges.** Ordinary links are cubic Bézier paths. Control points extend source and target tangents so curves leave and enter nodes smoothly rather than following layout-engine orthogonal routing.
10. **Special connections.** A same-node loop needs an outward path so it is not hidden under the node. A connection to the reverse-complement orientation also needs an outward detour instead of crossing the node body.
11. **Double-strand mode.** The two orientations share one underlying segment path. One is traversed forward and the other backward. When both are visible, their path points are offset on opposite sides of the local normal, keeping the pair adjacent rather than allowing the layout engine to scatter them.

## Rules chosen for this project

- Canonical `Segment`, `OrientedNode`, and `EdgePair` data are separate layers.
- ELK receives one coarse node per canonical segment, not one per orientation.
- Both strand geometries are derived after layout from a shared centreline.
- Physical links are deduplicated by the unordered pair of their forward and reverse-complement directed identities.
- Node length uses a bounded logarithmic mapping by default.
- Edges are rendered in both oriented forms in double-strand mode, except self-complementary connections, which render once.
- GFA custom colours (`CL`, `C2`) override the depth gradient; custom labels (`LB`, `L2`) override generated labels.

These rules target similar assembly-graph readability, not pixel-level reproduction of Bandage.
