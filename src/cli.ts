#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { scanHtml, type ScanResult } from "./detect.js";
import { loadInput, fetchTextOrNull, isUrl } from "./fetch.js";
import {
  buildBaseline,
  compareBaseline,
  isRegression,
  type Baseline,
} from "./baseline.js";
import { explain, EXPLAIN_TOPICS, type ExplainTopic } from "./explain.js";
import { CHECKED_DATE } from "./data.js";

const VERSION = "0.1.0";
const NAME = "gitlabctx";

function usage(): string {
  return [
    `${NAME} ${VERSION} - audit the hidden AI-context block GitLab serves on work-item pages`,
    "",
    "Usage:",
    "  gitlabctx init [--dir <path>] [--target <url|file>]",
    "  gitlabctx scan <url|file> [--json] [--save-baseline <file>]",
    "  gitlabctx check <url|file> [--json]",
    "  gitlabctx diff --baseline <file> [--target <url|file>] [--json]",
    "  gitlabctx explain [block|optout|glab|drift]",
    "",
    "Exit codes: 0 CLEAN, 1 EXPOSED (or drift regression), 2 UNKNOWN",
    "",
    "Notes:",
    "  - Point scan at a work-item URL (/- /work_items/<id>) or a saved HTML file.",
    "    The classic /-/issues/<id> page does not carry the block in the HTML",
    "    served to an anonymous fetch (observed 2026-12-11).",
    "  - For a private instance, save the page HTML to a file first and scan",
    "    the file. This tool never logs in and never sends credentials.",
    "  - Facts checked " +
      CHECKED_DATE +
      ". Run 'gitlabctx explain <topic>' for sources.",
  ].join("\n");
}

function parseFlags(args: string[]): {
  positional: string[];
  flags: Map<string, string | true>;
} {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === undefined) continue;
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      if (eq >= 0) {
        flags.set(arg.slice(2, eq), arg.slice(eq + 1));
      } else {
        const next = args[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
          flags.set(arg.slice(2), next);
          i += 1;
        } else {
          flags.set(arg.slice(2), true);
        }
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(2);
}

// Display normalization for human-readable output only: GitLab's own
// block text uses an em dash, which Rule 7 forbids in public content.
// JSON output, baselines and hashes always keep the raw text.
function display(line: string): string {
  return line.replace(
    new RegExp("[" + String.fromCharCode(0x2013, 0x2014) + "]", "g"),
    "-",
  );
}

function printScan(scan: ScanResult, asJson: boolean): void {
  if (asJson) {
    console.log(JSON.stringify(scan, null, 2));
    return;
  }
  console.log(`source: ${scan.source}`);
  console.log(`verdict: [${scan.verdict}]`);
  for (const reason of scan.reasons) console.log(`- ${display(reason)}`);
  for (const block of scan.blocks) {
    console.log(
      `block #${block.index}: hidden=${block.hidden ? "yes" : "no"} (${block.hiddenSignals.join(", ") || "no hidden signal in tag"})`,
    );
    for (const line of block.instructions)
      console.log(`  instruction: ${display(line)}`);
    for (const target of block.targets) {
      console.log(
        `  target: ${target.url} [${target.kind}] vendor-controlled=${target.vendorControlled ? "yes" : "no"}`,
      );
    }
  }
  console.log(`exit: ${scan.exitCode}`);
}

async function fetchTargetContents(
  scan: ScanResult,
): Promise<Map<string, string | null>> {
  const contents = new Map<string, string | null>();
  const urls = new Set<string>();
  for (const block of scan.blocks) {
    for (const t of block.targets) urls.add(t.url);
  }
  for (const url of urls) {
    if (isUrl(url)) {
      contents.set(url, await fetchTextOrNull(url));
    } else {
      contents.set(url, null);
    }
  }
  return contents;
}

async function cmdScan(
  target: string,
  flags: Map<string, string | true>,
  compact = false,
): Promise<number> {
  const asJson = flags.has("json");
  let loaded;
  try {
    loaded = await loadInput(target);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (asJson) {
      console.log(
        JSON.stringify(
          {
            source: target,
            verdict: "UNKNOWN",
            reasons: [message],
            exitCode: 2,
          },
          null,
          2,
        ),
      );
    } else {
      console.log(`source: ${target}`);
      console.log("verdict: [UNKNOWN]");
      console.log(`- ${message}`);
      console.log("exit: 2");
    }
    return 2;
  }
  const scan = scanHtml(loaded.html, target);
  const baselinePath = flags.get("save-baseline");
  if (typeof baselinePath === "string") {
    const contents = await fetchTargetContents(scan);
    const baseline = buildBaseline(scan, contents);
    const full = resolve(baselinePath);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, `${JSON.stringify(baseline, null, 2)}\n`, "utf8");
    if (!asJson) console.log(`baseline saved: ${baselinePath}`);
  }
  if (compact && !asJson) {
    console.log(`${scan.verdict} ${target} (exit ${scan.exitCode})`);
  } else {
    printScan(scan, asJson);
  }
  return scan.exitCode;
}

async function cmdDiff(flags: Map<string, string | true>): Promise<number> {
  const asJson = flags.has("json");
  const baselinePath = flags.get("baseline");
  if (typeof baselinePath !== "string") {
    fail("diff needs --baseline <file>");
  }
  let baseline: Baseline;
  try {
    baseline = JSON.parse(
      readFileSync(resolve(baselinePath), "utf8"),
    ) as Baseline;
  } catch (err) {
    fail(
      `cannot read baseline ${baselinePath}: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  const target = flags.get("target");
  const targetStr = typeof target === "string" ? target : baseline.target;
  let loaded;
  try {
    loaded = await loadInput(targetStr);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (asJson) {
      console.log(
        JSON.stringify(
          {
            baseline: baselinePath,
            target: targetStr,
            verdict: "UNKNOWN",
            items: [{ type: "LINK-UNREACHABLE", detail: message }],
            exitCode: 2,
          },
          null,
          2,
        ),
      );
    } else {
      console.log(`target: ${targetStr}`);
      console.log("verdict: [UNKNOWN]");
      console.log(`- ${message}`);
      console.log("exit: 2");
    }
    return 2;
  }
  const scan = scanHtml(loaded.html, targetStr);
  const contents = await fetchTargetContents(scan);
  const items = compareBaseline(baseline, scan, contents);
  const regression = isRegression(items);
  const exit = scan.verdict === "UNKNOWN" ? 2 : regression ? 1 : 0;
  if (asJson) {
    console.log(
      JSON.stringify(
        {
          baseline: baselinePath,
          target: targetStr,
          verdict: scan.verdict,
          items,
          exitCode: exit,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(`target: ${targetStr}`);
    console.log(`verdict: [${scan.verdict}]`);
    for (const item of items) console.log(`${item.type}: ${item.detail}`);
    console.log(`exit: ${exit}`);
  }
  return exit;
}

function cmdInit(flags: Map<string, string | true>): number {
  const dir = flags.get("dir");
  const dirStr = typeof dir === "string" ? dir : ".";
  const target = flags.get("target");
  const configPath = join(dirStr, ".gitlabctx.json");
  if (existsSync(configPath) && !flags.has("force")) {
    fail(`${configPath} already exists (use --force to overwrite)`);
  }
  const config = {
    version: 1,
    tool: NAME,
    targets: typeof target === "string" ? [target] : [],
    baseline: ".gitlabctx-baseline.json",
    notes: [
      "Point targets at work-item URLs (/-/work_items/<id>) or saved HTML files.",
      "Run: gitlabctx scan <target> --save-baseline .gitlabctx-baseline.json",
      "Then: gitlabctx diff --baseline .gitlabctx-baseline.json",
    ],
  };
  mkdirSync(dirStr, { recursive: true });
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, "utf8");
  console.log(`created ${configPath}`);
  if (typeof target === "string") console.log(`target: ${target}`);
  console.log(
    "next: gitlabctx scan <target> --save-baseline .gitlabctx-baseline.json",
  );
  return 0;
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  if (args.length === 0 || args[0] === "--help" || args[0] === "-h") {
    console.log(usage());
    return 0;
  }
  if (args[0] === "--version" || args[0] === "-v") {
    console.log(`${NAME} ${VERSION}`);
    return 0;
  }
  const [command, ...rest] = args;
  const { positional, flags } = parseFlags(rest);
  if (command === "init") return cmdInit(flags);
  if (command === "scan") {
    const target = positional[0];
    if (target === undefined) fail("scan needs <url|file>");
    return cmdScan(target, flags);
  }
  if (command === "check") {
    const target = positional[0];
    if (target === undefined) fail("check needs <url|file>");
    return cmdScan(target, flags, true);
  }
  if (command === "diff") return cmdDiff(flags);
  if (command === "explain") {
    const topic = positional[0] as ExplainTopic | undefined;
    if (topic === undefined) {
      console.log(`topics: ${EXPLAIN_TOPICS.join(", ")}`);
      console.log("");
      for (const t of EXPLAIN_TOPICS) {
        console.log(explain(t));
        console.log("");
      }
      return 0;
    }
    if (!EXPLAIN_TOPICS.includes(topic)) {
      fail(
        `unknown explain topic: ${topic} (topics: ${EXPLAIN_TOPICS.join(", ")})`,
      );
    }
    console.log(explain(topic));
    return 0;
  }
  console.error(`unknown command: ${command}`);
  console.log(usage());
  return 2;
}

main()
  .then((code) => {
    process.exit(code);
  })
  .catch((err: unknown) => {
    console.error(`error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(2);
  });
