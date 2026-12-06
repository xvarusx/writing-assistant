# Design → Code Inventory (Phase 0)

Source: Penpot file **“New File 1”**, read via the Penpot MCP (`execute_code`, `export_shape`).
Raw evidence: `design-cache/raw/tree.json`, `design-cache/components.json`, `design-cache/tokens.json`, 46 board PNGs in `design-cache/png/`.

The Penpot “Components” page is a **visual specification board**, not a Penpot component library. Only one real library component exists (`Suggestion`). Everything else is drawn from primitives, so the mapping below is from **visual family → code component**, and every variant is a prop.

---

## 1. Primitives → `src/components/ui`

| Penpot family | Variants / states in Penpot | Measured spec (light) | Code file | Base |
|---|---|---|---|---|
| `Button / primary` `secondary` `outline` `ghost` `destructive` | default, small, disabled (`Off`), loading (`Thinking…`), icon-only (`+`, `⋯`) | h 36 / sm 32; px 12; gap 8; radius 6; text 13/500 (sm 12/500); icon 16 | `ui/button.tsx` | shadcn Button + cva |
| `Button / outline` icon-only | 36×36, icon 16 centred | radius 6; stroke `--border` | `ui/button.tsx` (`size="icon"`) | shadcn |
| `Badge / translation` `improvement` `generation` `destructive` `success` `muted` `outline` | colour variants only | h 20; r 999; px 8 (drawn 9); text 12/500, lh 16; icon 12 | `ui/badge.tsx` | shadcn Badge + cva |
| `Field Badge` | translation, destructive (“2 issues”), generation, success (“Connected”), muted | h 20; r 999; dot 6; text 12/500 | `extension/field-badge.tsx` | Badge + status dot |
| `Input` | default, filled, focused (ring), disabled, select (chevron) | h 36; r 6; px 12; text 13/400 | `ui/input.tsx` | shadcn Input |
| `Textarea` | default | h 68; r 6; px 12; py 9; text 13/400, lh 1.5 | `ui/textarea.tsx` | shadcn Textarea |
| `Input` + `Icon / chevronDown` | select | h 36; r 6; chevron 16 at right 12 | `ui/select.tsx` | Radix Select |
| `Switch / on` `off` `on / disabled` | on, off, disabled | token 32×18; thumb 14; inset 2 (drawn 34–36×20) | `ui/switch.tsx` | Radix Switch |
| `Checkbox` | checked, unchecked | 16×16; r 4; check 12 | `ui/checkbox.tsx` | Radix Checkbox |
| `Radio` | selected, unselected | 16×16; dot 6 | `ui/radio-group.tsx` | Radix RadioGroup |
| `Tabs Track` + `Tabs Trigger` | active, inactive (4 tabs) | track h 32; r 8; item h 26; r 6; text 12/500·400 | `ui/tabs.tsx` | Radix Tabs |
| `ToggleGroup` + `ToggleGroup Item` | active, inactive (3 items) | track h 32; r 8; item h 26; r 6; text 12 | `ui/toggle-group.tsx` | Radix ToggleGroup |
| `Slider Track` `Fill` `Thumb` | 60% value | track 4; thumb 16; r 999 | `ui/slider.tsx` | Radix Slider |
| `Dropdown Menu` + `Menu Item` | hover, default, destructive, separator, shortcut | w 230; r 10; item h 32; r 6; text 13; shortcut 11 | `ui/dropdown-menu.tsx` | Radix DropdownMenu |
| `Card` (Display) | title, description, status dot, action | w 202; r 10; p 16; title 13/600; desc 12/400 | `ui/card.tsx` | shadcn Card |
| `Alert` | destructive (“Can’t reach your model”) | r 8; p 14; icon 16; title 13/600; desc 12/400 | `ui/alert.tsx` | shadcn Alert |
| `Tooltip` | “On your device”, “Regenerate” | h 26; r 6; px 9; text 12/400 inverse | `ui/tooltip.tsx` | Radix Tooltip |
| `Toast` | success + Undo action | w 320; h 64; r 10; p 14; title 13/500; desc 12 | `ui/sonner.tsx` | Sonner |
| `Kbd` | Ctrl, Enter, ⌘K, ⌘,, Esc, ⌘. | h 20; r 4; px 7; text 11/400 mono | `ui/kbd.tsx` | plain element |
| `Skeleton` | 2 line widths | h 10; r 6; `--muted` | `ui/skeleton.tsx` | shadcn Skeleton |
| `Separator` | horizontal | 1px `--border` | `ui/separator.tsx` | Radix Separator |
| `Focus Ring` | focus state | 3px `--ring` at 35% + 1.5px ring | `ui/*` shared `focus-visible` | token |

`Command` has **no Penpot drawing**. It is listed in the requested component set and is needed for the correction/suggestion list keyboard model, so it maps to `ui/command.tsx` (cmdk) and is styled from the `DropdownMenu`/`CorrectionMenu` specs.

## 2. Product components → `src/components/extension`

| Penpot family | Variants / states in Penpot | Measured spec | Code file |
|---|---|---|---|
| `Suggestion Card` + `Suggestion` header | translation (with original), improvement, generated draft | 336×190; r 10; header dot 8 + kind 12/600; body 13/400 lh 1.5; meta 11; footer buttons 28 | `extension/suggestion-card.tsx` |
| `Correction Menu` + `Suggestion Row` | active, default, footer, kbd | w 260; r 10; header 40; item h 32; r 6; text 13/500·400 | `extension/correction-menu.tsx` |
| `Hook Chip` | default | 116×22; r 6; `:::` 11/700 mono + label 12/500 | `extension/hook-chip.tsx` |
| `Hook Card` | default, generating (needs state) | 330×250; r 10; textarea 68; tone chips; hint 11; button 94×28 | `extension/hook-card.tsx` |
| `Status Row` | ok, idle, warn, error; chevron | 260×36; dot 8; label 13; value 12; chevron 16 | `extension/status-row.tsx` |
| `Icon Button` | 24×24 and 28×28, ghost | r 6; icon 16 | `ui/button.tsx` (`size="icon-sm"`) |
| `Tone Chip` (inside Hook Card) | active, inactive | h 20–24; r 999; text 12/500 | `extension/hook-card.tsx` internal |

## 3. Screens → `src/components/screens`

| Penpot board(s) | Composition | Code file |
|---|---|---|
| `Toolbar / Connected · light/dark`, `Toolbar / Disconnected · light/dark` | Logo, status line, settings icon, 4 status rows, feature switches, primary/secondary actions, footer | `screens/toolbar-popup.tsx` |
| `Popover / correction`, `suggestion`, `generation`, `multi` (light/dark) | Popover shell 360 + SuggestionCard ×1–2 + CorrectionMenu | `screens/field-popover.tsx` |
| `In-page / spelling`, `translation`, `improvement`, `hook`, `mixed` (light/dark) | FieldBadge, underline, CorrectionMenu, HookChip, HookCard anchored to a field | `screens/in-page.tsx` |
| `Settings · light/dark`, `Settings / Model`, `Sites`, `Dictionary` | Tabs + ToggleGroup + Switch rows + inputs + lists + footer actions | `screens/settings.tsx` |
| `In-context / Gmail compose`, `Gmail thread`, `GitHub PR`, `Dark Mode` | Host-page frames that embed FieldBadge/SuggestionCard | `screens/in-context.tsx` (Storybook-only) |
| `Foundations / *` | Token + type + spacing documentation | `stories/foundations.mdx` |

## 4. Storybook surface

| Story file | Stories |
|---|---|
| `ui/button.stories.tsx` | Primary, Secondary, Outline, Ghost, Destructive, Icon, Small, Disabled, Loading, LongLabel |
| `ui/badge.stories.tsx` | Translation, Improvement, Generation, Destructive, Success, Muted, Outline, LongLabel |
| `ui/input.stories.tsx` | Default, Filled, Focused, Disabled, Select, Error |
| `ui/textarea.stories.tsx` | Default, Focused, LongText |
| `ui/switch.stories.tsx` | On, Off, Disabled |
| `ui/checkbox.stories.tsx` / `ui/radio-group.stories.tsx` | Checked, Unchecked / Selected, Unselected |
| `ui/tabs.stories.tsx` / `ui/toggle-group.stories.tsx` | Active, Inactive, Keyboard |
| `ui/slider.stories.tsx` | Default, Disabled |
| `ui/dropdown-menu.stories.tsx` | Open, Hover, Destructive, Shortcut |
| `ui/card.stories.tsx` | Default, WithStatus, LongText |
| `ui/alert.stories.tsx` | Destructive, Info, WithAction |
| `ui/tooltip.stories.tsx` | Default |
| `ui/sonner.stories.tsx` | Success, Error, WithAction |
| `ui/kbd.stories.tsx` | Single, Combo, Long |
| `ui/skeleton.stories.tsx` | Line, Block |
| `ui/command.stories.tsx` | Empty, Filtering, Keyboard |
| `extension/field-badge.stories.tsx` | Translation, Issues, Generate, Connected, Muted, Disabled |
| `extension/suggestion-card.stories.tsx` | Translation, Improvement, Generated, Loading, Streaming, Error, LongText |
| `extension/suggestion-popover.stories.tsx` | Single, Multi, Empty |
| `extension/correction-menu.stories.tsx` | Default, Focused, Keyboard, LongList |
| `extension/hook-chip.stories.tsx` / `hook-card.stories.tsx` | Default / Idle, Generating, Error, LongPrompt |
| `extension/status-row.stories.tsx` | Ok, Idle, Warn, Error, Chevron, LongValue |
| `screens/toolbar-popup.stories.tsx` | Connected, Disconnected, Loading, Error, Dark |
| `screens/field-popover.stories.tsx` | Correction, Suggestion, Generation, Multi, Empty, Error |
| `screens/in-page.stories.tsx` | Spelling, Translation, Improvement, Hook, Mixed |
| `screens/settings.stories.tsx` | General, Model, Sites, Dictionary, Dark |
| `screens/in-context.stories.tsx` | GmailCompose, GmailThread, GitHubPR, DarkMode |

---

## 5. Design problems found while extracting (do not copy into code)

1. **Switch rows overlap their labels.** On `Components / Primitives`, `Toolbar` and `Settings`, the 34–36×20 track is drawn underneath the “On/Off/Disabled/Spelling/…” label. Code must use `label · spacer · Switch(32×18)`.
2. **FieldBadge dot and label share x+8**, so the dot sits on the first glyph. Code uses dot 6 + 4px gap + label.
3. **Badge horizontal padding is 9px on the board**, but the written rule and token say 8px. Code uses 8px.
4. **HookCard tone chips are misaligned**: chip rectangles and labels are offset (Warm label is white outside the dark chip; Neutral label sits above its outline). Code uses a single chip component with text centred.
5. **StatusRow value box is 52px**, so “12 paused” wraps in a 36px row. Code gives the value `min-width: max-content` and truncates with ellipsis.
6. **Ghost buttons carry a border** (`#E5E5E5`) although shadcn ghost is borderless. Code follows shadcn (no border) and records the deviation.
7. **Toolbar “Connected” board shows red “Disconnected”** in the header. Code drives it from the `connected` prop.
8. **`--accient-foreground` typo** in the dark CSS export. Code fixes it to `--accent-foreground`.
9. **No dark badge tint values** exist; dark tints must be derived with `color-mix()` from the semantic feature colours.
10. **Missing states in the design**: hover/focus for most primitives, Button loading spinner animation, SuggestionCard streaming/error, HookCard generating/error, Switch focus ring, disabled Badge. These will be authored from the existing tokens and flagged in the final report.
11. **Layer names are generic in places** (`svg-path`, `base-background`, `Label`, `Suggestion`), so code names are taken from the family, not the layer.

## 6. Counts

- Boards exported: **46** (PNG).
- Component families mapped: **25** (21 primitives + 4 product-only).
- Code components to write: **22 shadcn/ui + 7 extension + 5 screens**.
- Design tokens: **24 light + 24 dark + radius/space/type scales**.
