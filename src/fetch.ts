import { readFileSync } from "node:fs";

export interface LoadedInput {
  html: string;
  source: string;
  fetchedAt: string;
}

const USER_AGENT = "gitlabctx/0.1.0 (+https://github.com/techdevfun/gitlabctx)";
const TIMEOUT_MS = 15000;

export function isUrl(source: string): boolean {
  return source.startsWith("http://") || source.startsWith("https://");
}

export async function loadInput(source: string): Promise<LoadedInput> {
  const fetchedAt = new Date().toISOString();
  if (isUrl(source)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(source, {
        signal: controller.signal,
        headers: { "user-agent": USER_AGENT, accept: "text/html,*/*" },
        redirect: "follow",
      });
    } catch (err) {
      clearTimeout(timer);
      throw new Error(
        `fetch failed for ${source}: ${err instanceof Error ? err.message : String(err)}`,
        { cause: err },
      );
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      throw new Error(`fetch failed for ${source}: HTTP ${res.status}`);
    }
    const html = await res.text();
    return { html, source, fetchedAt };
  }
  try {
    const html = readFileSync(source, "utf8");
    return { html, source, fetchedAt };
  } catch (err) {
    throw new Error(
      `cannot read file ${source}: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err },
    );
  }
}

export async function fetchTextOrNull(url: string): Promise<string | null> {
  try {
    const loaded = await loadInput(url);
    return loaded.html;
  } catch {
    return null;
  }
}
