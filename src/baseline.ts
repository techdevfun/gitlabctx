import { sha256, type ScanResult } from "./detect.js";

export interface BaselineTarget {
  url: string;
  vendorControlled: boolean;
  kind: string;
  sha256: string | null;
}

export interface Baseline {
  version: 1;
  tool: "gitlabctx";
  target: string;
  createdAt: string;
  blockPresent: boolean;
  blockSha256: string | null;
  blockText: string | null;
  targets: BaselineTarget[];
  htmlSha256: string;
}

export function buildBaseline(
  scan: ScanResult,
  targetContents: Map<string, string | null>,
): Baseline {
  const first = scan.blocks[0];
  const targets: BaselineTarget[] = [];
  const seen = new Set<string>();
  for (const block of scan.blocks) {
    for (const t of block.targets) {
      if (seen.has(t.url)) continue;
      seen.add(t.url);
      const content = targetContents.get(t.url);
      targets.push({
        url: t.url,
        vendorControlled: t.vendorControlled,
        kind: t.kind,
        sha256: content == null ? null : sha256(content),
      });
    }
  }
  return {
    version: 1,
    tool: "gitlabctx",
    target: scan.source,
    createdAt: scan.fetchedAt,
    blockPresent: scan.blocks.length > 0,
    blockSha256: first ? first.textSha256 : null,
    blockText: first ? first.text : null,
    targets,
    htmlSha256: scan.htmlSha256,
  };
}

export type DriftType =
  | "BLOCK-APPEARED"
  | "BLOCK-REMOVED"
  | "WORDING-CHANGED"
  | "LINK-CONTENT-CHANGED"
  | "LINK-UNREACHABLE"
  | "UNCHANGED";

export interface DriftItem {
  type: DriftType;
  detail: string;
}

export function compareBaseline(
  baseline: Baseline,
  current: ScanResult,
  currentTargetContents: Map<string, string | null>,
): DriftItem[] {
  const items: DriftItem[] = [];
  const currentFirst = current.blocks[0];
  const currentSha = currentFirst ? currentFirst.textSha256 : null;
  if (!baseline.blockPresent && current.blocks.length > 0) {
    items.push({
      type: "BLOCK-APPEARED",
      detail: "ai-context block appeared where the baseline had none",
    });
  } else if (baseline.blockPresent && current.blocks.length === 0) {
    items.push({
      type: "BLOCK-REMOVED",
      detail: "ai-context block in the baseline is no longer served",
    });
  } else if (
    baseline.blockPresent &&
    currentSha !== null &&
    baseline.blockSha256 !== null &&
    baseline.blockSha256 !== currentSha
  ) {
    items.push({
      type: "WORDING-CHANGED",
      detail: `block text sha changed: ${baseline.blockSha256.slice(0, 12)} -> ${currentSha.slice(0, 12)}`,
    });
  }
  for (const target of baseline.targets) {
    if (!currentTargetContents.has(target.url)) continue;
    const content = currentTargetContents.get(target.url);
    if (content == null) {
      items.push({
        type: "LINK-UNREACHABLE",
        detail: `linked file no longer fetchable: ${target.url}`,
      });
      continue;
    }
    if (target.sha256 !== null && sha256(content) !== target.sha256) {
      items.push({
        type: "LINK-CONTENT-CHANGED",
        detail:
          `linked file changed: ${target.url} ` +
          `(${target.sha256.slice(0, 12)} -> ${sha256(content).slice(0, 12)})`,
      });
    }
  }
  if (items.length === 0) {
    items.push({
      type: "UNCHANGED",
      detail: "block and linked files match baseline",
    });
  }
  return items;
}

export function isRegression(items: DriftItem[]): boolean {
  return items.some(
    (i) =>
      i.type === "BLOCK-APPEARED" ||
      i.type === "WORDING-CHANGED" ||
      i.type === "LINK-CONTENT-CHANGED",
  );
}
