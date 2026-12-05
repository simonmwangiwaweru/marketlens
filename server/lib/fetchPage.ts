import dns from "node:dns/promises";
import net from "node:net";
import zlib from "node:zlib";
import { logger } from "./logger.ts";

export type FetchFailureReason =
  | "blocked"
  | "timeout"
  | "not found"
  | "paywall"
  | "unreadable";

export type FetchPageResult =
  | {
      ok: true;
      finalUrl: string;
      text: string;
      status: number;
    }
  | {
      ok: false;
      error: string;
      reason: FetchFailureReason;
      status?: number;
    };

export type PageCache = Map<string, Promise<FetchPageResult>>;

const FETCH_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB
const MAX_EXTRACTED_CHARS = 120_000;
const MAX_REDIRECTS = 5;

export function createPageCache(): PageCache {
  return new Map<string, Promise<FetchPageResult>>();
}

function isBlockedIpv4(ip: string): boolean {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
  if (a >= 224) return true; // Multicast & reserved
  return false;
}

function isBlockedIpv6(rawIp: string): boolean {
  const ip = rawIp.toLowerCase().split("%")[0];
  if (ip === "::" || ip === "::1" || ip === "0:0:0:0:0:0:0:1" || ip === "0:0:0:0:0:0:0:0") {
    return true;
  }
  if (ip.startsWith("::ffff:")) {
    const mappedV4 = ip.slice(7);
    if (net.isIPv4(mappedV4)) {
      return isBlockedIpv4(mappedV4);
    }
    return true;
  }
  // Unique local addresses fc00::/7 (fc.. or fd..)
  if (ip.startsWith("fc") || ip.startsWith("fd")) return true;
  // Link-local fe80::/10 (fe80..febf)
  if (/^fe[89ab]/.test(ip)) return true;
  // Multicast ff00::/8
  if (ip.startsWith("ff")) return true;
  return false;
}

function isBlockedIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, "");
  const version = net.isIP(clean);
  if (version === 4) return isBlockedIpv4(clean);
  if (version === 6) return isBlockedIpv6(clean);
  return true;
}

function isBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.+$/, "");
  if (!lower) return true;
  if (
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower === "metadata.google.internal" ||
    lower === "ip6-localhost" ||
    lower === "ip6-loopback"
  ) {
    return true;
  }

  const clean = lower.replace(/^\[|\]$/g, "");
  if (net.isIP(clean) !== 0) {
    return isBlockedIp(clean);
  }
  return false;
}

async function assertSafePublicUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL format.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported protocol "${parsed.protocol}". Only http and https are allowed.`);
  }

  if (parsed.username || parsed.password) {
    throw new Error("URLs containing embedded credentials are blocked.");
  }

  if (isBlockedHostname(parsed.hostname)) {
    throw new Error(`Blocked internal or localhost host "${parsed.hostname}".`);
  }

  const cleanHost = parsed.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(cleanHost) === 0) {
    const records = await dns.lookup(cleanHost, { all: true });
    if (!records || records.length === 0) {
      throw new Error(`DNS resolution returned no addresses for "${cleanHost}".`);
    }
    for (const rec of records) {
      if (isBlockedIp(rec.address)) {
        throw new Error(`Host "${cleanHost}" resolved to blocked private/internal IP.`);
      }
    }
  }

  return parsed;
}

function decodeHtmlEntities(text: string): string {
  const named: Record<string, string> = {
    "&nbsp;": " ",
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
    "&apos;": "'",
    "&ndash;": "-",
    "&mdash;": "-",
    "&rsquo;": "'",
    "&lsquo;": "'",
    "&rdquo;": '"',
    "&ldquo;": '"',
    "&hellip;": "...",
    "&bull;": " ",
    "&copy;": "",
    "&reg;": "",
  };

  return text
    .replace(/&(?:nbsp|amp|lt|gt|quot|#39|apos|ndash|mdash|rsquo|lsquo|rdquo|ldquo|hellip|bull|copy|reg);/gi, (m) => named[m.toLowerCase()] ?? m)
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : " ";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : " ";
    });
}

export function extractReadableTextFromHtml(html: string): string {
  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|nav|iframe|template|head)\b[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|li|tr|td|th|h[1-6]|section|article|blockquote|br|hr)\s*>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  return decodeHtmlEntities(stripped)
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_EXTRACTED_CHARS);
}

function unescapePdfString(raw: string): string {
  return raw
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, " ")
    .replace(/\\t/g, " ")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\\\\/g, "\\")
    .replace(/\\[0-7]{1,3}/g, " ");
}

function extractTextFromPdfBuffer(buffer: Buffer): string {
  const latin = buffer.toString("latin1");
  const chunks: string[] = [];

  // Extract from FlateDecode and uncompressed streams
  const streamRegex = /<<([\s\S]*?)>>\s*stream\r?\n([\s\S]*?)\r?\n?endstream/g;
  let match: RegExpExecArray | null;
  let foundStream = false;

  const parseContentStream = (content: string) => {
    // Match (text) Tj or [(text) -10 (more)] TJ inside text blocks
    const tjSingle = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj/g;
    let m: RegExpExecArray | null;
    while ((m = tjSingle.exec(content)) !== null) {
      chunks.push(unescapePdfString(m[1]));
    }

    const tjArray = /\[((?:[^[\]]|\n)*?)\]\s*TJ/g;
    while ((m = tjArray.exec(content)) !== null) {
      const inner = m[1];
      const strParts = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
      let p: RegExpExecArray | null;
      const line: string[] = [];
      while ((p = strParts.exec(inner)) !== null) {
        line.push(unescapePdfString(p[1]));
      }
      if (line.length > 0) chunks.push(line.join(""));
    }
  };

  while ((match = streamRegex.exec(latin)) !== null) {
    foundStream = true;
    const dict = match[1];
    const streamBody = match[2];
    const streamBytes = Buffer.from(streamBody, "latin1");

    let decoded = "";
    if (/\/FlateDecode\b/.test(dict)) {
      try {
        decoded = zlib.inflateSync(streamBytes).toString("latin1");
      } catch {
        try {
          decoded = zlib.inflateRawSync(streamBytes).toString("latin1");
        } catch {
          continue;
        }
      }
    } else {
      decoded = streamBody;
    }

    if (decoded.includes("Tj") || decoded.includes("TJ")) {
      parseContentStream(decoded);
    }
  }

  if (!foundStream && (latin.includes("Tj") || latin.includes("TJ"))) {
    parseContentStream(latin);
  }

  return chunks
    .join(" ")
    .replace(/[^\x20-\x7E\n\r\t\u00A0-\u024F]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_EXTRACTED_CHARS);
}

function detectPaywall(status: number, text: string): boolean {
  if (status === 402) return true;
  const lower = text.toLowerCase();
  const hasPaywallPhrase =
    lower.includes("subscribe to continue reading") ||
    lower.includes("subscription required") ||
    lower.includes("create a free account to read") ||
    lower.includes("already a subscriber? sign in") ||
    lower.includes("this article is for subscribers only") ||
    lower.includes("unlock this article");
  return hasPaywallPhrase && text.length < 3500;
}

async function readResponseWithLimit(
  response: Response,
  maxBytes: number
): Promise<Buffer> {
  if (!response.body) {
    return Buffer.alloc(0);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;

    if (totalBytes + value.byteLength > maxBytes) {
      const remaining = maxBytes - totalBytes;
      if (remaining > 0) {
        chunks.push(value.subarray(0, remaining));
        totalBytes += remaining;
      }
      await reader.cancel().catch(() => {});
      break;
    }

    chunks.push(value);
    totalBytes += value.byteLength;
  }

  return Buffer.concat(chunks, totalBytes);
}

async function performFetch(rawUrl: string): Promise<FetchPageResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    let currentUrl = (await assertSafePublicUrl(rawUrl)).toString();
    let finalResponse: Response | null = null;

    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await assertSafePublicUrl(currentUrl);

      const response = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (compatible; MarketLensVerifier/1.0; +https://marketlens.local)",
          Accept:
            "text/html,application/xhtml+xml,application/pdf,text/plain;q=0.9,*/*;q=0.5",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });

      if (
        response.status >= 300 &&
        response.status < 400 &&
        response.headers.get("location")
      ) {
        const location = response.headers.get("location")!;
        await response.body?.cancel().catch(() => {});
        if (hop === MAX_REDIRECTS) {
          return {
            ok: false,
            error: `Exceeded maximum redirects (${MAX_REDIRECTS}).`,
            reason: "unreadable",
            status: response.status,
          };
        }
        currentUrl = new URL(location, currentUrl).toString();
        continue;
      }

      finalResponse = response;
      break;
    }

    if (!finalResponse) {
      return {
        ok: false,
        error: "No response received from target URL.",
        reason: "unreadable",
      };
    }

    const status = finalResponse.status;
    if (status === 404 || status === 410) {
      await finalResponse.body?.cancel().catch(() => {});
      return {
        ok: false,
        error: `Page returned HTTP ${status}.`,
        reason: "not found",
        status,
      };
    }
    if (status === 401 || status === 402) {
      await finalResponse.body?.cancel().catch(() => {});
      return {
        ok: false,
        error: `Access requires authentication or subscription (HTTP ${status}).`,
        reason: "paywall",
        status,
      };
    }
    if (status === 403) {
      await finalResponse.body?.cancel().catch(() => {});
      return {
        ok: false,
        error: "Access denied by target server (HTTP 403).",
        reason: "blocked",
        status,
      };
    }
    if (status >= 400) {
      await finalResponse.body?.cancel().catch(() => {});
      return {
        ok: false,
        error: `Source page returned HTTP ${status}.`,
        reason: "unreadable",
        status,
      };
    }

    const contentLengthHeader = finalResponse.headers.get("content-length");
    if (contentLengthHeader) {
      const declared = Number(contentLengthHeader);
      if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES * 4) {
        // Still allow streaming up to MAX_RESPONSE_BYTES unless absurdly huge; readResponseWithLimit caps at 2 MB
      }
    }

    const buffer = await readResponseWithLimit(finalResponse, MAX_RESPONSE_BYTES);
    const contentType = (finalResponse.headers.get("content-type") ?? "").toLowerCase();
    const isPdf =
      contentType.includes("application/pdf") ||
      currentUrl.toLowerCase().split("?")[0].endsWith(".pdf");

    let text = "";
    if (isPdf) {
      text = extractTextFromPdfBuffer(buffer);
    } else if (
      contentType.includes("text/html") ||
      contentType.includes("application/xhtml+xml") ||
      contentType === ""
    ) {
      text = extractReadableTextFromHtml(buffer.toString("utf8"));
    } else if (contentType.includes("application/json")) {
      const rawJsonText = buffer.toString("utf8");
      try {
        const parsed = JSON.parse(rawJsonText) as {
          title?: unknown;
          abstract?: unknown;
          body?: unknown;
          description?: unknown;
        };
        const parts: string[] = [];
        if (typeof parsed.title === "string" && parsed.title.trim()) {
          parts.push(parsed.title.trim());
        }
        if (typeof parsed.abstract === "string" && parsed.abstract.trim()) {
          parts.push(parsed.abstract.trim());
        } else if (typeof parsed.description === "string" && parsed.description.trim()) {
          parts.push(parsed.description.trim());
        }
        if (typeof parsed.body === "string" && parsed.body.trim()) {
          parts.push(extractReadableTextFromHtml(parsed.body));
        }
        text =
          parts.length >= 2
            ? parts.join("\n\n").slice(0, MAX_EXTRACTED_CHARS)
            : rawJsonText.replace(/[ \t]+/g, " ").trim().slice(0, MAX_EXTRACTED_CHARS);
      } catch {
        text = rawJsonText.replace(/[ \t]+/g, " ").trim().slice(0, MAX_EXTRACTED_CHARS);
      }
    } else if (contentType.includes("text/")) {
      text = buffer
        .toString("utf8")
        .replace(/[ \t]+/g, " ")
        .trim()
        .slice(0, MAX_EXTRACTED_CHARS);
    } else {
      return {
        ok: false,
        error: `Unsupported content type "${contentType || "unknown"}".`,
        reason: "unreadable",
        status,
      };
    }

    if (detectPaywall(status, text)) {
      return {
        ok: false,
        error: "Source page appears to be behind a subscription paywall.",
        reason: "paywall",
        status,
      };
    }

    if (text.length < 40) {
      return {
        ok: false,
        error: "Extracted page text was empty or too short to verify claims.",
        reason: "unreadable",
        status,
      };
    }

    return {
      ok: true,
      finalUrl: currentUrl,
      text,
      status,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const lower = message.toLowerCase();

    if (
      (err instanceof Error && err.name === "AbortError") ||
      lower.includes("timeout") ||
      lower.includes("aborted")
    ) {
      return {
        ok: false,
        error: `Fetching source page timed out after ${FETCH_TIMEOUT_MS / 1000}s.`,
        reason: "timeout",
      };
    }

    if (
      lower.includes("blocked") ||
      lower.includes("protocol") ||
      lower.includes("credentials") ||
      lower.includes("private") ||
      lower.includes("localhost")
    ) {
      return {
        ok: false,
        error: message,
        reason: "blocked",
      };
    }

    logger.warn("fetchPage", "Failed to fetch source URL", {
      url: rawUrl,
      error: message,
    });

    return {
      ok: false,
      error: message,
      reason: "unreadable",
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function fetchPage(
  rawUrl: string,
  cache?: PageCache
): Promise<FetchPageResult> {
  const key = rawUrl.trim();
  if (cache) {
    const existing = cache.get(key);
    if (existing) {
      return existing;
    }
    const pending = performFetch(key);
    cache.set(key, pending);
    return pending;
  }
  return performFetch(key);
}
