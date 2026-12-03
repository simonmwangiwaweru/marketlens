import type { Claim } from "../schemas/index.ts";

/**
 * Sanitizes untrusted text extracted from external web pages or user input:
 * removes control characters, zero-width glyphs, and residual HTML tags,
 * while collapsing excess whitespace.
 */
export function sanitizePlainText(raw: string, maxLength = 4000): string {
  if (typeof raw !== "string") return "";

  const cleaned = raw
    // Remove ASCII control characters except tab/newline
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    // Remove zero-width / directional override characters
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, "")
    // Strip any residual HTML/script tags from fetched excerpts
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/[ \t\r\f\v]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxLength - 3)).trimEnd()}...`;
}

export function sanitizeHttpUrl(rawUrl: string): string {
  if (typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    // invalid url
  }
  return "";
}

export function sanitizeClaimForOutput(claim: Claim): Claim {
  const safeUrl = sanitizeHttpUrl(claim.sourceUrl) || claim.sourceUrl;
  return {
    ...claim,
    text: sanitizePlainText(claim.text, 800),
    sourceUrl: safeUrl,
    sourceTitle: sanitizePlainText(claim.sourceTitle, 240) || safeUrl,
    sourceQuote: sanitizePlainText(claim.sourceQuote, 1200),
    supportingPassage: claim.supportingPassage
      ? sanitizePlainText(claim.supportingPassage, 1500)
      : undefined,
    verifierReason: claim.verifierReason
      ? sanitizePlainText(claim.verifierReason, 600)
      : undefined,
    rejectionReason: claim.rejectionReason
      ? sanitizePlainText(claim.rejectionReason, 600)
      : undefined,
  };
}
