import { createServerFn } from "@tanstack/react-start";

const MAX_CHARS = 12_000;

export const extractDocument = createServerFn({ method: "POST" })
  .validator((input: { base64: string; name: string }) => {
    if (!input || typeof input.base64 !== "string" || typeof input.name !== "string") {
      throw new Error("That file could not be read.");
    }
    if (input.base64.length > 1_800_000) {
      throw new Error("That PDF is too large. Try one under 1 MB.");
    }
    return { base64: input.base64, name: input.name.slice(0, 120) };
  })
  .handler(async ({ data }) => {
    try {
      const bytes = new Uint8Array(Buffer.from(data.base64, "base64"));
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await getDocumentProxy(bytes);
      const result = await extractText(pdf, { mergePages: true });
      const raw = result.text
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
      if (!raw) {
        return {
          ok: false as const,
          error: "This PDF has no readable text. If it is a scan, paste the words instead.",
        };
      }
      const trimmed = raw.length > MAX_CHARS;
      return {
        ok: true as const,
        text: trimmed ? raw.slice(0, MAX_CHARS) : raw,
        trimmed,
        pages: result.totalPages,
      };
    } catch {
      return {
        ok: false as const,
        error: "Inara couldn’t read that PDF. Try another file, or paste the text.",
      };
    }
  });
