# RocketRide Extension — UI/UX Refresh

A summary of the design changes made during this session. Everything ships as pure UI/theming work plus one architectural consolidation of the sidebar.

---

## 1. Pipeline canvas — toolbar

**Edge snapping** (`FloatingToolbar.tsx`)

- Toolbar can now dock to any edge (top / bottom / left / right). Drop within 30 px of an edge to snap; pull away to float freely again.
- When snapped to a side edge the toolbar rotates to a **vertical** layout with the drag-handle dots pivoted 90° to the top.
- A thin accent-coloured indicator lights up along the nearest edge during the drag as a preview of where it will snap.
- Snap state is persisted alongside the existing anchor/offset position.

**Tooltip placement** (`FlowCanvas.tsx`)

- When the toolbar is snapped to a side, tooltips flip to the outward side (left-dock → tooltips on the right, right-dock → tooltips on the left) so they no longer cover the stacked buttons.

**Icon set — Boxicons** (`assets/icons/boxicons.tsx`, `FlowCanvas.tsx`)

- All toolbar icons switched from MUI/custom SVGs to Boxicons: plus-square (filled + primary-coloured), note, lock/lock-open, fullscreen, brush (tidy), zoom-in, zoom-out, undo, redo, move, selection.
- `BxTrash` replaces the edge-delete `DeleteForever` icon; delete button background is now solid white.
- All Bx\* icons live in `packages/shared-ui/src/assets/icons/boxicons.tsx` and are re-exported from the `shared` package.

---

## 2. Node appearance — contrast + interaction

**Light-theme contrast pass** (`themes/rocketride-vscode.css`, `themes/rocketride-web.css`)

Introduced a `body.vscode-light` override block with explicit hex values for the node component so a white-background canvas gets readable nodes:

| Element                                      | Token                                     | Value                          |
| -------------------------------------------- | ----------------------------------------- | ------------------------------ |
| Name / icon                                  | `--rr-fg-titleBar-inactive`               | `#181818`                      |
| Category / labels / handle border / ellipsis | `--rr-text-secondary`                     | `#6f6f6f`                      |
| Node outer border                            | `--rr-border`                             | `#989898`                      |
| Internal divider                             | `--rr-border-divider` (new)               | `#e3e3e3`                      |
| Header background                            | `--rr-bg-titleBar-inactive`               | `#f1f1f1`                      |
| Hover border                                 | `--rr-border-hover` + `--rr-shadow-hover` | `#4494d1` (lighter focus blue) |

Also introduced the new `--rr-border-divider` token to separate the outer border from the internal lane divider (previously both used `--rr-border`). Dark theme and custom VS Code themes keep inheriting from `--vscode-*` tokens automatically.

**Cog removal + click-to-open** (`NodeHeader.tsx`, `FlowCanvas.tsx`)

- The gear icon is gone — clicking anywhere on a node now opens its config panel.
- The `onNodeClick` handler skips multi-select (Cmd / Ctrl / Shift) and annotation nodes; React Flow suppresses the click during drags.

**Overflow menu only on demand** (`NodeHeader.tsx`)

- The `…` menu is hidden at rest (`opacity: 0`) and fades in on hover **or** when the node is selected.
- A `:has(button[aria-expanded="true"])` rule keeps it visible while its popover is open so the pointer can move onto the menu without it collapsing.

**Panel slide-in** (`reactflow-overrides.css`, `CreateNodePanel.tsx`, `NodeConfigPanel.tsx`)

- Added a shared `@keyframes rr-slide-in-from-right` and applied it to both the create-node panel and the node-config panel (220 ms ease-out).

---

## 3. Unified RocketRide sidebar

Consolidated the extension into a single sidebar panel under the RocketRide activity-bar icon, replacing the old _Connection Manager_ webview **and** the _Pipelines_ tree view that lived in the Explorer.

**New**

- `apps/vscode/src/providers/PageMainProvider.ts` — unified `WebviewViewProvider` that orchestrates tree + connection state + action commands.
- `apps/vscode/src/providers/views/PageMain/{PageMain.tsx, index.tsx, styles.css}` — React UI.
- `apps/vscode/src/shared/types/pageMain.ts` — typed message contract between host and webview.

**Modified**

- `SidebarFilesProvider.ts` — new `getSerializedTree()` method emits the full nested tree (file → source → errors/warnings folders → individual lines, plus unknown tasks) as a flat `PipelineTreeNode[]` with `parentId` links. The provider is still instantiated for file-watching and DAP event handling; it is no longer registered as a native TreeView.
- `extension.ts` — swaps `PageConnectionProvider` for `PageMainProvider`; no `registerTreeDataProvider` for Explorer.
- `package.json` — removes the Explorer `rocketride.provider.files` view and its `view/title` + `view/item/context` menu contributions. The sidebar view is renamed from _Connection Manager_ to _RocketRide_.
- `rsbuild.config.mjs` — adds the `page-main` entry bundle.
- `shared-ui/src/index.tsx` — re-exports all `Bx*` icon components.

**Layout**

```
ROCKETRIDE               ← title
  ⊕  New pipeline         ← top actions (calls existing commands)
  ▭  Monitor
  🎁 Deployments

Pipelines    🔍 🔄 ≡      ← search expands inline; sort popover;
                            refresh fires the existing command
  ▸ file.pipe.json        ← full nested tree (same hierarchy as the
    ▸ source_1              old native TreeView) with inline Run/Stop
      ▸ Errors (2)          icons that appear on hover
  …

──────────────────────
  ⚙  Settings
  📄 Documentation
  ● Connected     ⏻  ⓘ   ← power toggle (connect/disconnect) +
                            info popup (server URL, mode, engine)
```

Search expands in place replacing the section header and collapses on blur/ESC. Sort supports Name (A–Z), Date modified, and Running first. The footer is pinned to the bottom via `margin-top: auto` on a flexed container. The Monitor button uses a custom `BxBrowserActivity` icon (browser window + chart); the sort button uses a custom `BxMenuFilter` icon (3 descending bars).

The VS Code status-bar item (`RocketRide: Connected`) is untouched. All existing `rocketride.*` commands still work — the new webview invokes them via `postMessage`.

---

## 4. New dependencies

- `boxicons` (in `packages/shared-ui`) — used only for SVG path extraction; no runtime/CSS is loaded.

---

## Files touched

```
apps/vscode/package.json
apps/vscode/rsbuild.config.mjs
apps/vscode/src/extension.ts
apps/vscode/src/providers/SidebarFilesProvider.ts
apps/vscode/src/providers/PageMainProvider.ts                              (new)
apps/vscode/src/providers/views/PageMain/PageMain.tsx                      (new)
apps/vscode/src/providers/views/PageMain/index.tsx                         (new)
apps/vscode/src/providers/views/PageMain/styles.css                        (new)
apps/vscode/src/shared/types/pageMain.ts                                   (new)
packages/shared-ui/package.json
packages/shared-ui/src/index.tsx
packages/shared-ui/src/assets/icons/boxicons.tsx                           (new)
packages/shared-ui/src/modules/flow/components/FlowCanvas.tsx
packages/shared-ui/src/modules/flow/components/edge/FlowEdge.tsx
packages/shared-ui/src/modules/flow/components/node/node-component/header/NodeHeader.tsx
packages/shared-ui/src/modules/flow/components/node/node-component/lanes/NodeLanes.tsx
packages/shared-ui/src/modules/flow/components/node/node-component/lanes/index.style.ts
packages/shared-ui/src/modules/flow/components/panels/create-node/CreateNodePanel.tsx
packages/shared-ui/src/modules/flow/components/panels/node-config/NodeConfigPanel.tsx
packages/shared-ui/src/modules/flow/components/reactflow-overrides.css
packages/shared-ui/src/modules/flow/components/toolbar/FloatingToolbar.tsx
packages/shared-ui/src/themes/rocketride-vscode.css
packages/shared-ui/src/themes/rocketride-web.css
```
