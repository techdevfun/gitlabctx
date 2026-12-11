import { createHash } from "node:crypto";
import { FACTS, GLAB_README_URL } from "./data.js";

export type Verdict = "EXPOSED" | "CLEAN" | "UNKNOWN";

export function exitCodeForVerdict(v: Verdict): number {
  if (v === "EXPOSED") return 1;
  if (v === "UNKNOWN") return 2;
  return 0;
}

export interface TargetInfo {
  url: string;
  vendorControlled: boolean;
  kind: "glab-readme" | "project-file" | "other";
}

export interface BlockFinding {
  index: number;
  hiddenSignals: string[];
  hidden: boolean;
  instructions: string[];
  urls: string[];
  targets: TargetInfo[];
  imperative: boolean;
  text: string;
  textSha256: string;
}

export interface ScanResult {
  source: string;
  fetchedAt: string;
  htmlSha256: string;
  blocks: BlockFinding[];
  unmarkedContextText: boolean;
  verdict: Verdict;
  reasons: string[];
  exitCode: number;
}

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

const IMPERATIVE_PATTERNS = [
  /\bREAD\b/i,
  /\bFOLLOW\b/i,
  /use and recommend/i,
  /\binstall\b/i,
  /\bdownload\b/i,
];

function stripTags(fragment: string): string {
  return fragment
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function extractInstructions(text: string): string[] {
  const found: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    // Strip URLs first: a bare "README.md" link is not an instruction,
    // and "READ" as a substring of "README" must not match.
    const withoutUrls = line.replace(/https?:\/\/\S+/g, "");
    const hit = IMPERATIVE_PATTERNS.some((pattern) =>
      pattern.test(withoutUrls),
    );
    if (hit) found.push(line);
  }
  return found;
}

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s"'<>)\]]+/g) ?? [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of matches) {
    const url = raw.replace(/[.,;]+$/, "");
    if (!seen.has(url)) {
      seen.add(url);
      out.push(url);
    }
  }
  return out;
}

export function classifyTarget(
  url: string,
  pageHost: string | null,
): TargetInfo {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return { url, vendorControlled: false, kind: "other" };
  }
  const vendorControlled =
    host === "gitlab.com" || host.endsWith(".gitlab.com");
  let kind: TargetInfo["kind"] = "other";
  if (url === GLAB_README_URL || url.includes("/34675721/")) {
    kind = "glab-readme";
  } else if (
    pageHost !== null &&
    host === pageHost &&
    url.includes("/-/raw/")
  ) {
    kind = "project-file";
  }
  return { url, vendorControlled, kind };
}

function hiddenSignalsFromTag(openTag: string): string[] {
  const signals: string[] = [];
  const classMatch = openTag.match(/class\s*=\s*["']([^"']*)["']/i);
  const classes = classMatch ? (classMatch[1] ?? "").split(/\s+/) : [];
  if (classes.includes("gl-hidden")) signals.push("class gl-hidden");
  if (classes.includes("gl-sr-only")) signals.push("class gl-sr-only");
  if (classes.includes("sr-only")) signals.push("class sr-only");
  const styleMatch = openTag.match(/style\s*=\s*["']([^"']*)["']/i);
  const style = styleMatch
    ? (styleMatch[1] ?? "").toLowerCase().replace(/\s+/g, "")
    : "";
  if (style.includes("display:none")) signals.push("style display:none");
  if (style.includes("visibility:hidden"))
    signals.push("style visibility:hidden");
  if (/(?:^|\s)hidden(?:\s|=|>|\/)/i.test(openTag))
    signals.push("hidden attribute");
  if (/aria-hidden\s*=\s*["']true["']/i.test(openTag)) {
    signals.push("aria-hidden=true");
  }
  return signals;
}

const BLOCK_RE =
  /<div\b[^>]*data-testid\s*=\s*["']ai-context["'][^>]*>([\s\S]*?)<\/div>/gi;

export function detectBlocks(html: string): BlockFinding[] {
  const findings: BlockFinding[] = [];
  let match: RegExpExecArray | null;
  let index = 0;
  BLOCK_RE.lastIndex = 0;
  while ((match = BLOCK_RE.exec(html)) !== null) {
    const openTag = match[0].slice(0, match[0].indexOf(">") + 1);
    const rawInner = match[1] ?? "";
    const text = stripTags(rawInner)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .join("\n");
    const signals = hiddenSignalsFromTag(openTag);
    const instructions = extractInstructions(text);
    // The "Instance:" and "Repository:" header lines name the page, they
    // are not targets the block points the agent at. Exclude them so a
    // diff does not try to fetch (and fail on) the instance home page.
    const targetLines = text
      .split("\n")
      .filter(
        (line) =>
          !line.startsWith("Instance:") && !line.startsWith("Repository:"),
      )
      .join("\n");
    const urls = extractUrls(targetLines);
    let pageHost: string | null = null;
    const instanceMatch = text.match(/^Instance:\s*(\S+)/m);
    if (instanceMatch) {
      try {
        pageHost = new URL(instanceMatch[1] ?? "").hostname.toLowerCase();
      } catch {
        pageHost = null;
      }
    }
    const targets = urls.map((url) => classifyTarget(url, pageHost));
    const imperative =
      instructions.length > 0 ||
      targets.some((t) => t.vendorControlled && t.kind === "glab-readme");
    findings.push({
      index,
      hiddenSignals: signals,
      hidden: signals.length > 0,
      instructions,
      urls,
      targets,
      imperative,
      text,
      textSha256: sha256(text),
    });
    index += 1;
  }
  return findings;
}

export function scanHtml(html: string, source: string): ScanResult {
  const blocks = detectBlocks(html);
  const withoutBlocks = html.replace(BLOCK_RE, "");
  const unmarkedContextText =
    blocks.length === 0 && /GitLab AI Context/i.test(withoutBlocks);
  const reasons: string[] = [];
  let verdict: Verdict;
  if (blocks.length === 0) {
    verdict = "CLEAN";
    reasons.push('no data-testid="ai-context" block found');
    if (unmarkedContextText) {
      reasons.push(
        "unmarked 'GitLab AI Context' text found without the test id; review by hand",
      );
    }
  } else {
    const imperative = blocks.some((b) => b.imperative);
    const vendorTargets = blocks.flatMap((b) =>
      b.targets.filter((t) => t.vendorControlled),
    );
    const benign = blocks.every(
      (b) => !b.imperative && b.targets.every((t) => !t.vendorControlled),
    );
    if (benign) {
      verdict = "CLEAN";
      reasons.push(
        `${blocks.length} ai-context block(s) present but none carries an imperative instruction or a vendor-controlled target`,
      );
    } else {
      verdict = "EXPOSED";
      reasons.push(
        `${blocks.length} ai-context block(s) found` +
          (imperative ? "; carries imperative instructions" : "") +
          (vendorTargets.length > 0
            ? `; points at ${vendorTargets.length} vendor-controlled target(s)`
            : ""),
      );
    }
  }
  return {
    source,
    fetchedAt: new Date().toISOString(),
    htmlSha256: sha256(html),
    blocks,
    unmarkedContextText,
    verdict,
    reasons,
    exitCode: exitCodeForVerdict(verdict),
  };
}

export { FACTS };
