#!/usr/bin/env python3
"""Install-time patch for Open Higgsfield's build copy (components/open-higgsfield stays untouched).

Owner (2026-11-21):
* "Add Assimilis as a provider, and do it for all other agents, Higgsfield and more. If I am in any agent
  I can see all models from all agents."
* "Higgsfield's picker: grouped, with the other agents' models selectable, not greyed out."
* "A text model picked in a picture studio answers in text."

Idempotent: safe to run on a freshly copied $DEST directory before `next build`.
"""
from __future__ import annotations

import sys
from pathlib import Path

MARKER = "/* ASSIMILIS_SHARED_MODELS_PATCH_V1 */"

ASSIMILIS_MODELS_TS = f"""{MARKER}
import type {{ ModelEntry, Surface }} from "./catalog/types";

export type SharedModelType = {{
  id: string;
  label: string;
}};

export type SharedModelItem = {{
  key: string;
  label: string;
  type: string;
  provider: string;
  sources?: string[];
  runs?: Record<string, string>;
  here?: boolean;
}};

export type SharedCatalog = {{
  types: SharedModelType[];
  models: SharedModelItem[];
}};

const dynamicEntries = new Map<string, ModelEntry>();

export function registerSharedCatalog(catalog: SharedCatalog | null | undefined): void {{
  if (!catalog || !Array.isArray(catalog.models)) return;
  for (const item of catalog.models) {{
    const id = sharedRunId(item);
    if (!id) continue;
    const surface: Surface = item.type === "video" ? "video" : "image";
    dynamicEntries.set(id, {{
      id,
      surface,
      label: item.label || id,
      roles: {{}},
      settings: {{}},
    }});
  }}
}}

export function sharedRunId(item: SharedModelItem): string {{
  const runs = item.runs || {{}};
  if (runs.studio) return runs.studio;
  if (runs.assimilis) return runs.assimilis;
  if (runs.hermes) return runs.hermes;
  if (runs.opencode) return "opencode:" + runs.opencode;
  return item.key || "";
}}

export function isAssimilisDynamicId(id: string): boolean {{
  return (
    id.startsWith("@") ||
    id.startsWith("assimilis:") ||
    id.startsWith("ogai:") ||
    id.startsWith("opencode:") ||
    dynamicEntries.has(id)
  );
}}

export function resolveDynamicModel(id: string): ModelEntry | null {{
  const hit = dynamicEntries.get(id);
  if (hit) return hit;
  if (!isAssimilisDynamicId(id)) return null;
  const label = id
    .replace(/^ogai:/, "")
    .replace(/^opencode:/, "")
    .replace(/^assimilis:[^:]+:/, "")
    .replace(/^@[^:]+:/, "");
  const entry: ModelEntry = {{
    id,
    surface: "image",
    label: label || id,
    roles: {{}},
    settings: {{}},
  }};
  dynamicEntries.set(id, entry);
  return entry;
}}
"""

MODEL_PICKER_TSX = f"""{MARKER}
"use client";

import {{ useEffect, useMemo, useRef, useState }} from "react";
import type {{ CSSProperties }} from "react";

import {{ getSharedModels }} from "@/generation/actions";
import {{
  registerSharedCatalog,
  sharedRunId,
  type SharedCatalog,
  type SharedModelItem,
}} from "@/generation/assimilis-models";
import {{ MODELS }} from "@/generation/catalog";
import type {{ ModelEntry, Surface }} from "@/generation/catalog";

import {{ swatchFor }} from "./artwork";
import {{ SURFACE_LABELS, describeModel }} from "./data";
import {{ CheckIcon, CloseIcon, SearchIcon }} from "./icons";
import {{ ModelIcon, modelIconSrc }} from "./model-icon";

let cachedCatalog: SharedCatalog | null = null;
let pendingCatalog: Promise<SharedCatalog | null> | null = null;

function loadCatalogOnce(): Promise<SharedCatalog | null> {{
  if (cachedCatalog) return Promise.resolve(cachedCatalog);
  if (!pendingCatalog) {{
    pendingCatalog = getSharedModels()
      .then((data) => {{
        if (data && Array.isArray(data.models)) {{
          cachedCatalog = data;
          registerSharedCatalog(data);
        }}
        return cachedCatalog;
      }})
      .catch(() => null)
      .finally(() => {{
        pendingCatalog = null;
      }});
  }}
  return pendingCatalog;
}}

type PickerRow = {{
  id: string;
  label: string;
  desc: string;
  type: string;
  typeLabel: string;
  entry: ModelEntry;
  searchText: string;
}};

const TYPE_FALLBACK_LABELS: Record<string, string> = {{
  image: "Image",
  video: "Video",
  text: "Text",
  code: "Code",
  audio: "Audio and voice",
  embedding: "Embedding",
}};

export function ModelPicker({{
  selectedId,
  surface,
  onPick,
  onClose,
}}: {{
  selectedId: string;
  surface: Surface;
  onPick: (model: ModelEntry) => void;
  onClose: () => void;
}}) {{
  const [search, setSearch] = useState("");
  const [shared, setShared] = useState<SharedCatalog | null>(cachedCatalog);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {{
    inputRef.current?.focus();
    let alive = true;
    void loadCatalogOnce().then((cat) => {{
      if (alive && cat) setShared(cat);
    }});
    return () => {{
      alive = false;
    }};
  }}, []);

  const nativeById = useMemo(() => new Map(MODELS.map((m) => [m.id, m])), []);

  const groups = useMemo(() => {{
    const query = search.trim().toLowerCase();
    const words = query ? query.split(/\\s+/).filter(Boolean) : [];
    const typesOrder = shared?.types?.length
      ? shared.types.map((t) => t.id)
      : ["image", "video", "text", "code", "audio", "embedding"];
    const typeLabels = new Map<string, string>(Object.entries(TYPE_FALLBACK_LABELS));
    for (const t of shared?.types ?? []) typeLabels.set(t.id, t.label);

    const rows: PickerRow[] = [];
    const seen = new Set<string>();

    // Native Open Higgsfield models first (keeps rich descriptions and model icons).
    for (const m of MODELS) {{
      seen.add(m.id);
      const desc = describeModel(m);
      const tLabel = typeLabels.get(m.surface) ?? SURFACE_LABELS[m.surface];
      rows.push({{
        id: m.id,
        label: m.label,
        desc,
        type: m.surface,
        typeLabel: tLabel,
        entry: m,
        searchText: `${{m.label}} ${{m.id}} ${{desc}} ${{m.surface}} ${{tLabel}} higgsfield`.toLowerCase(),
      }});
    }}

    // Every other model from Assimilis (Text, Code, Audio, Embedding, OpenCode, Open Generative AI) — all selectable.
    for (const item of shared?.models ?? []) {{
      const id = sharedRunId(item);
      if (!id || seen.has(id) || nativeById.has(id)) continue;
      seen.add(id);
      const t = item.type || "text";
      const tLabel = typeLabels.get(t) ?? t;
      const src = (item.sources ?? []).join(", ");
      const via = t === "image" || t === "video" ? item.provider : `${{item.provider}} · via Assimilis (answers in text)`;
      const desc = src ? `${{via}} · ${{src}}` : via;
      const entry: ModelEntry = {{
        id,
        surface: t === "video" ? "video" : "image",
        label: item.label || id,
        roles: {{}},
        settings: {{}},
      }};
      rows.push({{
        id,
        label: item.label || id,
        desc,
        type: t,
        typeLabel: tLabel,
        entry,
        searchText: `${{item.label}} ${{id}} ${{item.provider}} ${{t}} ${{tLabel}} ${{src}}`.toLowerCase(),
      }});
    }}

    const matched = words.length
      ? rows.filter((r) => words.every((w) => r.searchText.includes(w)))
      : rows;

    const rankOf = (t: string): number => {{
      if (t === surface) return 0;
      if (t === "image" || t === "video") return 1;
      const idx = typesOrder.indexOf(t);
      return idx < 0 ? 50 : 10 + idx;
    }};

    const byType = new Map<string, {{ type: string; label: string; rows: PickerRow[] }}>();
    for (const r of matched) {{
      let g = byType.get(r.type);
      if (!g) {{
        g = {{ type: r.type, label: r.typeLabel, rows: [] }};
        byType.set(r.type, g);
      }}
      g.rows.push(r);
    }}

    const ordered = [...byType.values()].sort(
      (a, b) => rankOf(a.type) - rankOf(b.type) || a.label.localeCompare(b.label),
    );
    return {{ total: rows.length, matchedCount: matched.length, ordered }};
  }}, [nativeById, search, shared, surface]);

  return (
    <div
      className="ohf-popover ohf-popover--picker"
      role="dialog"
      aria-label="Models"
      style={{{{ "--ohf-picker-rows": Math.min(18, Math.max(8, groups.total)) }} as CSSProperties}}
    >
      <div className="ohf-picker-head">
        <span className="ohf-picker-search-ic" aria-hidden>
          <SearchIcon size={{16}} />
        </span>
        <input
          ref={{inputRef}}
          className="ohf-picker-input"
          value={{search}}
          placeholder="Search all models (image, video, text, code, audio…)"
          aria-label="Search models"
          onChange={{(event) => {{
            setSearch(event.target.value);
            if (listRef.current) listRef.current.scrollTop = 0;
          }}}}
        />
        <button
          type="button"
          className="ohf-icon-btn ohf-icon-btn--ghost ohf-picker-close"
          aria-label="Close"
          title="Close"
          onClick={{onClose}}
        >
          <CloseIcon size={{13}} />
        </button>
      </div>

      <div className="ohf-picker-list ohf-scroll" ref={{listRef}}>
        {{groups.matchedCount === 0 && (
          <div className="ohf-picker-empty">
            <span className="ohf-picker-empty-ic">
              <SearchIcon size={{15}} />
            </span>
            <span className="ohf-picker-empty-title">No model matches “{{search.trim()}}”</span>
            <span className="ohf-picker-empty-hint">
              The shared catalog holds {{groups.total}} models across all agents.
            </span>
            <button
              type="button"
              className="ohf-btn-solid"
              onClick={{() => {{
                setSearch("");
                inputRef.current?.focus();
              }}}}
            >
              Clear search
            </button>
          </div>
        )}}

        {{groups.ordered.map((group) => (
          <div key={{group.type}} data-model-group={{group.type}}>
            <div className="ohf-pop-head ohf-picker-group">
              {{group.label}} models ({{group.rows.length}})
            </div>
            {{group.rows.map((row) => {{
              const selected = row.id === selectedId;
              return (
                <button
                  key={{row.id}}
                  type="button"
                  className="ohf-model-row"
                  aria-current={{selected || undefined}}
                  onClick={{() => onPick(row.entry)}}
                >
                  {{modelIconSrc(row.id) ? (
                    <span className="ohf-model-row-swatch ohf-model-row-swatch--icon">
                      <ModelIcon modelId={{row.id}} size={{18}} />
                    </span>
                  ) : (
                    <span
                      className="ohf-model-row-swatch"
                      style={{{{ background: swatchFor(row.entry.surface, row.id) }}}}
                    >
                      <span className="ohf-grain" style={{{{ opacity: 0.22 }}}} />
                    </span>
                  )}}
                  <span className="ohf-model-row-text">
                    <span className="ohf-model-row-name">{{row.label}}</span>
                    <span className="ohf-model-row-desc">{{row.desc}}</span>
                  </span>
                  <span className="ohf-model-row-check" aria-hidden>
                    {{selected && <CheckIcon />}}
                  </span>
                </button>
              );
            }})}}
          </div>
        ))}}
      </div>
    </div>
  );
}}
"""


def _replace_once(path: Path, old: str, new: str, label: str) -> None:
    text = path.read_text(encoding="utf-8")
    if new in text:
        return
    if old not in text:
        raise ValueError(f"{path}: anchor not found for {label}")
    path.write_text(text.replace(old, new, 1), encoding="utf-8")


def apply(dest: str | Path) -> str:
    root = Path(dest)
    if not (root / "package.json").is_file():
        raise ValueError(f"Not an Open Higgsfield checkout: {root}")

    # 1. Helper module for dynamic Assimilis shared models
    (root / "src/generation/assimilis-models.ts").write_text(ASSIMILIS_MODELS_TS, encoding="utf-8")

    # 2. catalog/index.ts: resolve dynamic models without throwing Unknown model
    _replace_once(
        root / "src/generation/catalog/index.ts",
        'export function getModel(id: string): ModelEntry {\n'
        '  const model = MODELS.find((entry) => entry.id === id);\n'
        '  if (!model) throw new Error(`Unknown model: ${id}`);\n'
        '  return model;\n'
        '}',
        'import { resolveDynamicModel } from "../assimilis-models";\n\n'
        'export function getModel(id: string): ModelEntry {\n'
        '  const model = MODELS.find((entry) => entry.id === id) ?? resolveDynamicModel(id);\n'
        '  if (!model) throw new Error(`Unknown model: ${id}`);\n'
        '  return model;\n'
        '}',
        "catalog/index.ts getModel",
    )

    # 3. platform.ts: add text field on GenerationStatus + models() + submitAssimilis()
    _replace_once(
        root / "src/generation/platform.ts",
        '  images?: Array<{ url: string }>;\n  video?: { url: string };\n  error?: unknown;\n};',
        '  images?: Array<{ url: string }>;\n  video?: { url: string };\n  text?: string;\n  error?: unknown;\n};',
        "platform.ts GenerationStatus.text",
    )
    _replace_once(
        root / "src/generation/platform.ts",
        '    async status(requestId: string): Promise<GenerationStatus> {\n'
        '      if (!requestId) throw new PlatformError(400, { detail: "Missing request id" });\n'
        '      return mapStatus(await send("GET", `/requests/${encodeURIComponent(requestId)}/status`));\n'
        '    },\n'
        '  };',
        '    async status(requestId: string): Promise<GenerationStatus> {\n'
        '      if (!requestId) throw new PlatformError(400, { detail: "Missing request id" });\n'
        '      return mapStatus(await send("GET", `/requests/${encodeURIComponent(requestId)}/status`));\n'
        '    },\n'
        '    async models(): Promise<unknown> {\n'
        '      return send("GET", "/models");\n'
        '    },\n'
        '    async submitAssimilis(input: Record<string, unknown>): Promise<QueuedGeneration> {\n'
        '      return mapQueued(await send("POST", "/assimilis/run", input));\n'
        '    },\n'
        '  };',
        "platform.ts models & submitAssimilis",
    )
    _replace_once(
        root / "src/generation/platform.ts",
        '    ...(typeof videoUrl === "string" ? { video: { url: videoUrl } } : {}),\n'
        '    ...(data.error !== undefined ? { error: data.error } : {}),\n'
        '  };',
        '    ...(typeof videoUrl === "string" ? { video: { url: videoUrl } } : {}),\n'
        '    ...(typeof data.text === "string" ? { text: data.text } : {}),\n'
        '    ...(data.error !== undefined ? { error: data.error } : {}),\n'
        '  };',
        "platform.ts mapStatus text",
    )

    # 4. actions.ts: add getSharedModels() + route non-native models via submitAssimilis
    _replace_once(
        root / "src/generation/actions.ts",
        'import { getModel, parseSettings } from "./catalog";',
        'import { MODELS, getModel, parseSettings } from "./catalog";\n'
        'import type { SharedCatalog } from "./assimilis-models";',
        "actions.ts imports",
    )
    _replace_once(
        root / "src/generation/actions.ts",
        'export async function submitGeneration(plane: GenerationPlane) {\n'
        '  const model = getModel(plane.model);\n'
        '  const parsed: GenerationPlane = {\n'
        '    ...plane,\n'
        '    settings: parseSettings(model, plane.settings),\n'
        '  };\n'
        '  const { path, body } = toPlatform(parsed);\n'
        '  return createPlatformClient(await readCredentials()).submit(path, body);\n'
        '}',
        'export async function getSharedModels(): Promise<SharedCatalog | null> {\n'
        '  try {\n'
        '    const data = await createPlatformClient(await readCredentials()).models();\n'
        '    if (data && typeof data === "object" && Array.isArray((data as SharedCatalog).models)) {\n'
        '      return data as SharedCatalog;\n'
        '    }\n'
        '    return null;\n'
        '  } catch {\n'
        '    return null;\n'
        '  }\n'
        '}\n\n'
        'export async function submitGeneration(plane: GenerationPlane) {\n'
        '  const client = createPlatformClient(await readCredentials());\n'
        '  const native = MODELS.find((entry) => entry.id === plane.model);\n'
        '  if (!native) {\n'
        '    return client.submitAssimilis({ model: plane.model, prompt: plane.prompt.text });\n'
        '  }\n'
        '  const model = getModel(plane.model);\n'
        '  const parsed: GenerationPlane = {\n'
        '    ...plane,\n'
        '    settings: parseSettings(model, plane.settings),\n'
        '  };\n'
        '  const { path, body } = toPlatform(parsed);\n'
        '  return client.submit(path, body);\n'
        '}',
        "actions.ts getSharedModels & submitGeneration",
    )

    # 5. model-picker.tsx: grouped by type, every agent's models selectable (not greyed out)
    (root / "src/openhiggsfield/model-picker.tsx").write_text(MODEL_PICKER_TSX, encoding="utf-8")

    # 6. history.ts: add optional text answer field on RunRecord
    _replace_once(
        root / "src/openhiggsfield/history.ts",
        '  error?: string;\n  /** Layered-gradient fallback',
        '  error?: string;\n  /** Text answer when a text/code/audio model is picked in the studio. */\n  text?: string;\n  /** Layered-gradient fallback',
        "history.ts RunRecord.text",
    )

    # 7. openhiggsfield-app.tsx: treat status.text as completed
    _replace_once(
        root / "src/openhiggsfield/openhiggsfield-app.tsx",
        '  const completed = status.status === "completed" && urls.length > 0;\n'
        '  const base = status.requestId || requestId;\n'
        '  const failure = completed ? undefined : failureText(status);\n'
        '  const delivered: Array<string | null> = completed ? urls : [null];',
        '  const textReply = typeof status.text === "string" && status.text.trim() ? status.text : undefined;\n'
        '  const completed = status.status === "completed" && (urls.length > 0 || Boolean(textReply));\n'
        '  const base = status.requestId || requestId;\n'
        '  const failure = completed ? undefined : failureText(status);\n'
        '  const delivered: Array<string | null> = completed && urls.length > 0 ? urls : [null];',
        "openhiggsfield-app.tsx terminalRows completed",
    )
    _replace_once(
        root / "src/openhiggsfield/openhiggsfield-app.tsx",
        '      status: completed ? "completed" : "failed",\n'
        '      error: failure,\n'
        '      art: artFor(draft.surface, hueOf(id), id),',
        '      status: completed ? "completed" : "failed",\n'
        '      error: failure,\n'
        '      text: textReply,\n'
        '      art: artFor(draft.surface, hueOf(id), id),',
        "openhiggsfield-app.tsx terminalRows text",
    )

    # 8. gallery.tsx: render text answers cleanly inside gallery tiles
    _replace_once(
        root / "src/openhiggsfield/gallery.tsx",
        '      {poster &&\n'
        '        (item.kind === "video" ? (',
        '      {!poster && item.text && (\n'
        '        <div className="ohf-text-answer" aria-label="Text answer">\n'
        '          <div className="ohf-text-answer-head">{item.modelLabel}</div>\n'
        '          <div className="ohf-text-answer-body">{item.text}</div>\n'
        '        </div>\n'
        '      )}\n'
        '      {poster &&\n'
        '        (item.kind === "video" ? (',
        "gallery.tsx text tile",
    )

    # 9. viewer.tsx: render text answers cleanly inside lightbox viewer
    _replace_once(
        root / "src/openhiggsfield/viewer.tsx",
        '            ) : (\n'
        '              <span className="ohf-grain" />\n'
        '            )}',
        '            ) : item.text ? (\n'
        '              <div className="ohf-text-answer ohf-text-answer--viewer">\n'
        '                <div className="ohf-text-answer-head">{item.modelLabel}</div>\n'
        '                <div className="ohf-text-answer-body">{item.text}</div>\n'
        '              </div>\n'
        '            ) : (\n'
        '              <span className="ohf-grain" />\n'
        '            )}',
        "viewer.tsx text viewer",
    )

    # 10. openhiggsfield.css: readable styling for text answers inside tiles & viewer
    css_path = root / "src/openhiggsfield/openhiggsfield.css"
    css = css_path.read_text(encoding="utf-8")
    if MARKER not in css:
        css += f"""
{MARKER}
.ohf-text-answer {{
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  background: linear-gradient(160deg, #161b26 0%, #10141d 100%);
  color: #edf2f7;
  overflow: auto;
  text-align: left;
}}
.ohf-text-answer-head {{
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #7ee2b8;
}}
.ohf-text-answer-body {{
  font-size: 13px;
  line-height: 1.5;
  white-space: pre-wrap;
  word-break: break-word;
}}
.ohf-text-answer--viewer {{
  padding: 28px;
}}
.ohf-text-answer--viewer .ohf-text-answer-body {{
  font-size: 15px;
}}
"""
        css_path.write_text(css, encoding="utf-8")

    return "patched Open Higgsfield shared grouped model picker and text answers"


if __name__ == "__main__":
    print(apply(sys.argv[1] if len(sys.argv) > 1 else "/opt/assimilis-open-higgsfield"))
