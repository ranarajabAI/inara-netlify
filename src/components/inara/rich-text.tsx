import { useState } from "react";
import { Check, Copy } from "lucide-react";

type Block =
  | { type: "p"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "code"; lang: string; code: string };

function parseBlocks(source: string): Block[] {
  const blocks: Block[] = [];
  const re = /```([\w-]*)\n?([\s\S]*?)```/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    pushProse(blocks, source.slice(last, match.index));
    blocks.push({
      type: "code",
      lang: match[1] ?? "",
      code: (match[2] ?? "").replace(/\n$/, ""),
    });
    last = match.index + match[0].length;
  }
  pushProse(blocks, source.slice(last));
  return blocks;
}

function pushProse(blocks: Block[], raw: string) {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  let para: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flushPara = () => {
    const text = para.join(" ").trim();
    if (text) blocks.push({ type: "p", text });
    para = [];
  };
  const flushList = () => {
    if (list && list.items.length) blocks.push({ type: "list", ...list });
    list = null;
  };

  for (const line of lines) {
    const bullet = /^[-*]\s+(.+)/.exec(line.trim());
    const numbered = /^\d+[.)]\s+(.+)/.exec(line.trim());
    if (bullet || numbered) {
      flushPara();
      const ordered = Boolean(numbered);
      const item = (bullet ?? numbered)?.[1] ?? "";
      if (!list || list.ordered !== ordered) {
        flushList();
        list = { ordered, items: [] };
      }
      list.items.push(item);
      continue;
    }
    if (!line.trim()) {
      flushPara();
      flushList();
      continue;
    }
    flushList();
    const heading = /^#{1,3}\s+(.+)/.exec(line.trim());
    para.push(heading ? heading[1] : line.trim());
  }
  flushPara();
  flushList();
}

function Inline({ text }: { text: string }) {
  const tokens = text.split(/(`[^`]+`|\*\*[^*]+\*\*|https?:\/\/[^\s]+)/g);
  return (
    <>
      {tokens.map((token, index) => {
        if (token.startsWith("`") && token.endsWith("`") && token.length > 1) {
          return (
            <code key={index} className="rounded-md bg-gold-soft px-1 py-0.5 font-mono text-xs">
              {token.slice(1, -1)}
            </code>
          );
        }
        if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
          return (
            <strong key={index} className="font-semibold">
              {token.slice(2, -2)}
            </strong>
          );
        }
        if (/^https?:\/\//.test(token)) {
          return (
            <a
              key={index}
              href={token}
              target="_blank"
              rel="noreferrer noopener"
              className="underline decoration-gold underline-offset-2"
            >
              {token}
            </a>
          );
        }
        return <span key={index}>{token}</span>;
      })}
    </>
  );
}

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-bg">
      <div className="flex items-center justify-between px-3 py-1.5 text-xs text-muted">
        <span>{lang || "code"}</span>
        <button
          type="button"
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 hover:text-ink"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1200);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto px-3 pb-3 font-mono text-xs leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function RichText({ text }: { text: string }) {
  const blocks = parseBlocks(text);
  if (!blocks.length) return null;
  return (
    <div className="space-y-2 break-words">
      {blocks.map((block, index) => {
        if (block.type === "code") return <CodeBlock key={index} code={block.code} lang={block.lang} />;
        if (block.type === "list") {
          const ListTag = block.ordered ? "ol" : "ul";
          return (
            <ListTag
              key={index}
              className={block.ordered ? "list-decimal space-y-1 pl-5" : "list-disc space-y-1 pl-5"}
            >
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>
                  <Inline text={item} />
                </li>
              ))}
            </ListTag>
          );
        }
        return (
          <p key={index} className="text-pretty">
            <Inline text={block.text} />
          </p>
        );
      })}
    </div>
  );
}
