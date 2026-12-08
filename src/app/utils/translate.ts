import { Locale } from "../../generated/prisma";
import { sanitizeRichHtml } from "./sanitize";

const GOOGLE_TRANSLATE_URL = "https://translate.googleapis.com/translate_a/single";
const MYMEMORY_URL = "https://api.mymemory.translated.net/get";

async function googleTranslate(
  text: string,
  sl: "en" | "ru",
  tl: "en" | "ru"
): Promise<string> {
  const url = new URL(GOOGLE_TRANSLATE_URL);
  url.searchParams.set("client", "gtx");
  url.searchParams.set("sl", sl);
  url.searchParams.set("tl", tl);
  url.searchParams.set("dt", "t");
  url.searchParams.set("q", text);

  const res = await fetch(url.toString(), {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    throw new Error(`Google Translate HTTP ${res.status}`);
  }

  const data = (await res.json()) as any[];
  if (!Array.isArray(data?.[0])) throw new Error("Unexpected Google Translate payload");
  return data[0].map((seg: any) => seg?.[0] ?? "").join("");
}

async function myMemoryTranslate(
  text: string,
  sl: "en" | "ru",
  tl: "en" | "ru"
): Promise<string> {
  const url = new URL(MYMEMORY_URL);
  url.searchParams.set("q", text.slice(0, 500));
  url.searchParams.set("langpair", `${sl}|${tl}`);

  const res = await fetch(url.toString(), { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
  const data = (await res.json()) as any;
  return data?.responseData?.translatedText || text;
}

async function translatePlainChunk(
  text: string,
  sourceLang: "en" | "ru",
  targetLang: "en" | "ru"
): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) return text;

  try {
    return await googleTranslate(trimmed, sourceLang, targetLang);
  } catch {
    return await myMemoryTranslate(trimmed, sourceLang, targetLang);
  }
}

export async function translateText(
  text: string,
  from: Locale,
  to: Locale
): Promise<string> {
  if (!text || !text.trim() || from === to) return text;
  const sl = from === Locale.RU ? "ru" : "en";
  const tl = to === Locale.RU ? "ru" : "en";

  try {
    if (text.length <= 1500) {
      return await translatePlainChunk(text, sl, tl);
    }
    const parts = text.match(/[\s\S]{1,1400}(?:\s|$)/g) || [text];
    const results: string[] = [];
    for (const part of parts) {
      results.push(await translatePlainChunk(part, sl, tl));
    }
    return results.join(" ");
  } catch (err) {
    console.warn("Translate fallback triggered:", err);
    return text;
  }
}

export async function translateRichHtml(
  html: string,
  from: Locale,
  to: Locale
): Promise<string> {
  if (!html || !html.trim() || from === to) return html;

  try {
    const tags: string[] = [];
    const masked = html.replace(/<[^>]+>/g, (match) => {
      const idx = tags.push(match) - 1;
      return ` [[${idx}]] `;
    });

    const translatedMasked = await translateText(masked, from, to);

    const unmasked = translatedMasked.replace(/\[\[\s*(\d+)\s*\]\]/g, (_m, idxStr) => {
      const idx = Number(idxStr);
      return tags[idx] ?? "";
    });

    return sanitizeRichHtml(unmasked);
  } catch (err) {
    console.warn("Translate HTML fallback triggered:", err);
    return sanitizeRichHtml(html);
  }
}

export async function translateArticleFields(
  fields: {
    headline: string;
    standfirst: string;
    bodyHtml: string;
    sourcesNotes?: string | null;
  },
  from: Locale,
  to: Locale
) {
  const tags: string[] = [];
  const maskedBody = fields.bodyHtml.replace(/<[^>]+>/g, (match) => {
    const idx = tags.push(match) - 1;
    return ` [[${idx}]] `;
  });

  const sep = "\n[[[8888]]]\n";
  const combined = [
    fields.headline,
    fields.standfirst,
    maskedBody,
    fields.sourcesNotes || "",
  ].join(sep);

  const translatedCombined = await translateText(combined, from, to);
  const parts = translatedCombined.split(/\n?\[\[\[8888\]\]\]\n?/);

  if (parts.length >= 3) {
    const unmaskedBody = parts[2].replace(/\[\[\s*(\d+)\s*\]\]/g, (_m, idxStr) => {
      return tags[Number(idxStr)] ?? "";
    });
    return {
      headline: parts[0].trim().slice(0, 220),
      standfirst: parts[1].trim().slice(0, 500),
      bodyHtml: sanitizeRichHtml(unmaskedBody),
      sourcesNotes: parts[3]?.trim() || null,
    };
  }

  // Sequential fallback if separator was altered
  const headline = await translateText(fields.headline, from, to);
  const standfirst = await translateText(fields.standfirst, from, to);
  const bodyHtml = await translateRichHtml(fields.bodyHtml, from, to);
  const sourcesNotes = fields.sourcesNotes
    ? await translateText(fields.sourcesNotes, from, to)
    : null;

  return {
    headline: headline.slice(0, 220),
    standfirst: standfirst.slice(0, 500),
    bodyHtml,
    sourcesNotes,
  };
}
