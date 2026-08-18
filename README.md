# GFA ELK SVG Studio

一个纯 JavaScript / Node.js / HTML / CSS 的 GFA1 双向 assembly graph SVG 工具。它把 canonical segment 与 oriented node 分开建模，用 ELKJS 计算 segment pair 的粗略中心位置，再自行生成可切换的 single/double 几何、正负链偏移、Bézier 边、自环和语义化 SVG。

本项目参考 Bandage 的可观察行为与 assembly graph 语义，但不复制、翻译或调用 Bandage 源码/可执行程序，不依赖 Qt、OGDF、Graphviz 或 Cytoscape。

## 功能

- 解析 GFA1 `H`、`S`、`L`，安全忽略 `P/W/C/J`，对未知记录给出 warning
- 保留全部原始 tag，同时解析 `LN/DP/KC/RC/FC/LB/L2/CL/C2`
- 为每个 segment 建立 `id+` 和 `id-` oriented nodes
- 严格按 `B(invert(o2)) -> A(invert(o1))` 生成 reverse-complement edge
- 对显式重复的互补 link 建立唯一 physical `EdgePair`
- `DP > KC > RC > FC > 1` depth 规则和 Q1–Q3 自动色阶
- `CL/C2` 自定义颜色、`LB/L2` 自定义标签优先
- ELK `bandage`、`compact`、`cycle`、`linear` 四种 preset
- disconnected component 分别布局后打包
- bounded log/sqrt/linear 节点视觉长度，默认 depth 不改变宽度
- `Single strand`：使用 Bandage-like junction graph；确定性弹簧 solver 聚类中心 junction，长 segment 向外展开为平滑 cubic Bézier，黑色 physical connection 仅在 junction 附近短距离连接
- 对中小图运行多个确定性初始环序，按路径交叉数和长宽比选择最佳候选；短/长 segment 使用图内相对 sqrt(length) 层级
- `Double strand`：每个 segment 的 `+/-` 相邻双链及 reverse-complement 双边
- Single 默认使用稳定的 segment 分类色板并隐藏标签，可在工具栏重新开启 ID/长度/depth 标签
- `Style` 面板可用滑杆或 `−/+` 即时调节彩色 segment 宽度；支持 Bandage/Vivid/Pastel/Cool 色板、逐色自定义、单色和 depth 渐变
- biological head/tail 端点连接、cubic Bézier、自环与正负互连绕行
- 上传、节点/边详情、选择高亮、wheel zoom、drag pan、fit/reset
- 节点自由拖动（标签与相连端点同步）、边拖动重塑 Bézier、手工调整一键复位
- 自包含 SVG、1×/2×/4× PNG 和 integration JSON 导出；三种导出均保留当前手工调整
- Express API 和可直接导入的 Node.js library API

## 环境与安装

需要 Node.js 20 或更高版本。

```bash
cd D:\Desktop\codex-project\bandage\gfa-elk-svg-studio
npm install
```

## 启动

开发模式（修改代码时自动重启）：

```bash
npm run dev
```

普通模式：

```bash
npm start
```

浏览器访问：

- 主页面：[http://localhost:4173](http://localhost:4173)
- fixture 视觉测试页：[http://localhost:4173/dev-test.html](http://localhost:4173/dev-test.html)

可通过 `PORT` 环境变量改变端口。

## 测试

```bash
npm test
```

测试覆盖 parser、`* + LN`、depth 优先级、四种方向组合、physical edge 去重、SegmentPair、biological ports、component layout、strand pairing、cycle、junction 拓扑、弹簧路由、短连接约束、SVG 语义层、自环和 reverse-pair hairpin。

生成 Phase 2 SVG 快照和 debug geometry：

```bash
npm run snapshot:svg
npm run debug:geometry
```

输出位于 `test/output/*.svg` 和 `debug/bubble.geometry.json`。

### Fixtures

- `linear.gfa`：线性拓扑、sequence length、`KC/RC` depth
- `bubble.gfa`：一分二再汇合的 bubble
- `cycle.gfa`：四节点 circular graph
- `orientation.gfa`：`++ / +- / -+ / --` 四种 link orientation
- `self-loop.gfa`：同向自环、`A+ -> A-` 自互补连接、普通 link
- `depth.gfa`：`DP/KC/RC/FC/default/zero-length` depth 分支

启动服务后，在 `/dev-test.html` 点击 fixture 名即可逐个比较。

## Library API

核心 API 均与 Express 和 DOM 解耦：

```js
import {
  parseGFA,
  buildBidirectedGraph,
  buildSegmentPairs,
  calculateGraphStats,
  layoutGraph,
  buildGraphGeometry,
  renderSVG,
  exportGraphJSON
} from 'gfa-elk-svg-studio';

const parsed = parseGFA(gfaText);
const graph = buildBidirectedGraph(parsed);
const pairs = buildSegmentPairs(graph);
const statistics = calculateGraphStats(graph);
const layout = await layoutGraph(graph, {
  preset: 'bandage',
  statistics,
  strandSeparation: 18,
  nodeLengthMode: 'log'
});
// layoutGraph 已依次完成 ELK coarse layout 和 buildGraphGeometry。
const svg = renderSVG(graph, layout, {
  displayMode: 'single', // 或 'double'
  labelMode: 'id-depth',
  depthColorMode: 'auto'
});
const integrationJson = exportGraphJSON(graph, layout);
```

若从未来的 `gfa-3d-studio` 源码目录引用本地 checkout，可使用 package dependency：

```json
{
  "dependencies": {
    "gfa-elk-svg-studio": "file:../gfa-elk-svg-studio"
  }
}
```

然后使用上面的 bare import。也可以在同一机器直接用相对路径导入：

```js
import {
  parseGFA,
  buildBidirectedGraph,
  layoutGraph,
  renderSVG
} from '../gfa-elk-svg-studio/src/index.js';
```

`exportGraphJSON` 的结果包含 `metadata`、`segments`、`orientedNodes`、`links`、`edges`、`edgePairs`、`statistics` 和 `layout`，可作为 3D viewer 的稳定中间格式。

## HTTP API

### `POST /api/parse`

接受 multipart 字段 `gfa`、`text/plain` body，或 JSON `{ "gfa": "..." }`，返回 graph model 和 statistics。

### `POST /api/layout`

接受相同输入并返回：

```json
{
  "graph": {},
  "statistics": {},
  "layout": {},
  "svg": "<svg>...</svg>",
  "json": "{...}"
}
```

查询参数：`preset=bandage|compact|cycle|linear`、`labelMode=none|id|id-length|id-depth|custom`、`displayMode=single|double`。HTTP API 默认 `single + none`；Library API 的 `renderSVG` 为兼容旧调用默认 `double`。

## 目录结构

```text
gfa-elk-svg-studio/
├─ docs/
│  ├─ architecture.md
│  └─ bandage-behavior-notes.md
├─ public/
│  ├─ app.js
│  ├─ dev-test.html
│  ├─ index.html
│  ├─ interaction-geometry.js
│  └─ style.css
├─ src/
│  ├─ core/
│  │  ├─ bidirected-graph.js
│  │  ├─ depth.js
│  │  ├─ gfa-parser.js
│  │  ├─ graph-model.js
│  │  ├─ reverse-complement.js
│  │  └─ statistics.js
│  ├─ export/
│  │  ├─ export-json.js
│  │  ├─ export-png.js
│  │  └─ export-svg.js
│  ├─ geometry/
│  │  ├─ bounding-box.js
│  │  ├─ edge-geometry.js
│  │  ├─ geometry-options.js
│  │  ├─ graph-geometry.js
│  │  ├─ node-geometry.js
│  │  ├─ node-path.js
│  │  ├─ node-scale.js
│  │  ├─ ports.js
│  │  ├─ reverse-pair-edge.js
│  │  ├─ self-loop.js
│  │  └─ vector.js
│  ├─ layout/
│  │  ├─ build-elk-graph.js
│  │  ├─ connected-components.js
│  │  ├─ elk-layout.js
│  │  ├─ elk-presets.js
│  │  ├─ geometry-postprocess.js
│  │  ├─ index.js
│  │  ├─ segment-angle.js
│  │  ├─ segment-pair.js
│  │  └─ segment-pair-layout.js
│  ├─ render/
│  │  ├─ colors.js
│  │  ├─ edge-geometry.js
│  │  ├─ labels.js
│  │  ├─ node-geometry.js
│  │  ├─ svg-renderer.js
│  │  └─ svg-utils.js
│  ├─ server/server.js
│  └─ index.js
├─ test/
│  ├─ fixtures/*.gfa
│  ├─ depth.test.js
│  ├─ layout.test.js
│  ├─ geometry.test.js
│  ├─ orientation.test.js
│  ├─ parser.test.js
│  ├─ render.test.js
│  └─ vector.test.js
├─ package.json
└─ README.md
```

## 与 Bandage 的客观差异

已经接近的部分：GFA orientation 语义、single/double 切换、junction 周围的短黑色连接、彩色弯曲 segment、成对 reverse-complement nodes/edges、相邻双链、长度差异、平滑边、特殊自连边和交互式局部几何调整。

仍然不同的部分：

- Bandage 使用 OGDF/FMMM；本项目 Single 使用独立的确定性 junction-spring solver 和多候选 crossing reduction，因此不会保证节点坐标像素级一致。
- 精细 junction solver 默认用于 160 个 segment 以内的图，超过限制时回退到原有 ELK geometry，避免大图交互失去响应。
- 本项目目前不实现 Bandage 的 BLAST、path/query、图编辑、序列合并、更多 graph format 和全部设置。
- 极大图虽然会给 warning，但仍建议在上游做 component/subgraph 筛选或服务器端预计算。

后续可在不改变数据模型的前提下加入更多 centreline 控制点、局部 crossing reduction、worker-thread layout、渐进式渲染和更大规模的真实截图视觉回归。项目不会宣称像素级完全复现 Bandage。
