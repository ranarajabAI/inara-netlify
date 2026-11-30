import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  Bookmark,
  BookOpen,
  Check,
  Clock3,
  Code2,
  Crown,
  FileText,
  GraduationCap,
  Hand,
  Info,
  Menu,
  MessageCircle,
  Paperclip,
  Search,
  Send,
  Settings,
  Square,
  Sun,
  Moon,
  Trash2,
  User,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { extractDocument } from "@/lib/inara/extract";
import { activeChat, useInara, type Chat, type ChatMessage, type Panel, type Tone } from "@/lib/inara/store";
import { InaraMark, NightWaves, Ornament } from "@/components/inara/mark";
import { RichText } from "@/components/inara/rich-text";

const NAV: { id: Panel; label: string; icon: typeof Clock3 }[] = [
  { id: "history", label: "Chat History", icon: Clock3 },
  { id: "saved", label: "Saved Chats", icon: Bookmark },
  { id: "settings", label: "Settings", icon: Settings },
  { id: "plus", label: "Upgrade Pro", icon: Crown },
  { id: "about", label: "About Inara", icon: Info },
];

const ACTIONS: {
  label: string;
  icon: typeof GraduationCap;
  draft: string;
  pdf?: boolean;
}[] = [
  {
    label: "Explain a topic",
    icon: GraduationCap,
    draft: "Explain this so I could teach it back:\n",
  },
  {
    label: "Summarize a PDF",
    icon: FileText,
    draft: "Summarize this document. Lead with the point, then the details that matter.",
    pdf: true,
  },
  {
    label: "Write code",
    icon: Code2,
    draft: "Write clean code for:\n",
  },
  {
    label: "Study help",
    icon: BookOpen,
    draft: "Help me study this. Explain it briefly, then ask me three questions:\n",
  },
];

function clock(ts: number) {
  return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function dayLabel(ts: number) {
  return new Date(ts).toLocaleDateString([], { month: "short", day: "numeric" });
}

function toApi(messages: ChatMessage[]) {
  return messages.slice(-12).map((message, index, all) => {
    const keepFull = index === all.length - 1 || all.length < 4;
    const context = message.context
      ? keepFull
        ? message.context
        : `${message.context.slice(0, 1200)}…`
      : "";
    const content = context
      ? `${message.content}\n\n[Attached document: ${message.attachmentName ?? "file"}]\n${context}`
      : message.content;
    return { role: message.role, content };
  });
}

export function InaraApp() {
  const hydrated = useInara((s) => s.hydrated);
  const chats = useInara((s) => s.chats);
  const activeId = useInara((s) => s.activeId);
  const panel = useInara((s) => s.panel);
  const name = useInara((s) => s.name);
  const tone = useInara((s) => s.tone);
  const theme = useInara((s) => s.theme);
  const themeChosen = useInara((s) => s.themeChosen);
  const setPanel = useInara((s) => s.setPanel);
  const setName = useInara((s) => s.setName);
  const setTone = useInara((s) => s.setTone);
  const setTheme = useInara((s) => s.setTheme);
  const startNew = useInara((s) => s.startNew);
  const openChat = useInara((s) => s.openChat);
  const toggleSaved = useInara((s) => s.toggleSaved);
  const deleteChat = useInara((s) => s.deleteChat);
  const clearChats = useInara((s) => s.clearChats);
  const ensureChat = useInara((s) => s.ensureChat);
  const commitAssistant = useInara((s) => s.commitAssistant);

  const extract = useServerFn(extractDocument);
  const chat = activeChat({ chats, activeId });

  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<{ name: string; text: string; trimmed?: boolean } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [stream, setStream] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const [query, setQuery] = useState("");
  const [confirmClear, setConfirmClear] = useState(false);
  const [dark, setDark] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const pdfOnly = useRef(false);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    void useInara.persist.rehydrate();
  }, []);

  useEffect(() => {
    if (!hydrated) {
      setDark(document.documentElement.classList.contains("dark"));
      return;
    }
    if (!themeChosen) {
      setDark(document.documentElement.classList.contains("dark"));
      return;
    }
    const root = document.documentElement;
    if (theme === "dark") root.classList.add("dark");
    else root.classList.remove("dark");
    localStorage.setItem("inara-theme", theme);
    setDark(theme === "dark");
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute("content", theme === "dark" ? "#070b16" : "#f7f1e6");
  }, [hydrated, theme, themeChosen]);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [chat?.messages.length, stream, panel]);

  function applyTheme(next: "light" | "dark") {
    const root = document.documentElement;
    if (next === "dark") root.classList.add("dark");
    else root.classList.remove("dark");
    localStorage.setItem("inara-theme", next);
    const meta = document.querySelector('meta[name="theme-color"]');
    meta?.setAttribute("content", next === "dark" ? "#070b16" : "#f7f1e6");
    setDark(next === "dark");
    setTheme(next);
  }

  function focusDraft(next: string) {
    setDraft(next);
    setPanel("chat");
    setMenu(false);
    requestAnimationFrame(() => {
      const el = boxRef.current;
      if (!el) return;
      el.focus();
      autosize(el);
    });
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.size > 1_200_000) {
      setError("That file is too large. Keep it under 1 MB.");
      return;
    }
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (isPdf) {
      setReading(true);
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = "";
        const chunk = 0x8000;
        for (let i = 0; i < bytes.length; i += chunk) {
          binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
        }
        const result = await extract({ data: { base64: btoa(binary), name: file.name } });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        setAttachment({ name: file.name, text: result.text, trimmed: result.trimmed });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Inara couldn’t read that PDF.");
      } finally {
        setReading(false);
      }
      return;
    }
    const text = (await file.text()).trim();
    if (!text) {
      setError("That file is empty.");
      return;
    }
    const trimmed = text.length > 12_000;
    setAttachment({ name: file.name, text: trimmed ? text.slice(0, 12_000) : text, trimmed });
  }

  async function runTurn(chatId: string, history: { role: "user" | "assistant"; content: string }[]) {
    setBusy(true);
    setStream("");
    setError(null);
    const controller = new AbortController();
    abortRef.current = controller;
    let full = "";
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({ tone: useInara.getState().tone, messages: history }),
      });
      if (!response.ok || !response.body) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(payload?.error ?? "Inara couldn’t answer just now. Try again.");
        return;
      }
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const step = await reader.read();
        if (step.done) break;
        buffer += decoder.decode(step.value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const data = trimmed.slice(5).trim();
          if (!data || data === "[DONE]") continue;
          try {
            const json = JSON.parse(data) as {
              choices?: { delta?: { content?: string } }[];
            };
            const delta = json.choices?.[0]?.delta?.content;
            if (typeof delta === "string" && delta) {
              full += delta;
              setStream(full);
            }
          } catch {
            /* ignore partial frames */
          }
        }
      }
      const answer = full.trim();
      if (!answer) {
        setError("Inara went quiet. Try sending that again.");
        return;
      }
      commitAssistant(chatId, answer);
      setStream("");
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        if (full.trim()) commitAssistant(chatId, full.trim());
        setStream("");
        return;
      }
      setError("Inara couldn’t answer just now. Try again.");
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  async function send() {
    const content = draft.trim();
    if (busy || reading) return;
    if (!content && !attachment) return;
    const visible = content || `Please read ${attachment?.name ?? "this file"}.`;
    setDraft("");
    if (boxRef.current) boxRef.current.style.height = "";
    const context = attachment?.text;
    const attachmentName = attachment?.name;
    setAttachment(null);
    const chatId = ensureChat({ content: visible, attachmentName, context });
    const history = toApi(useInara.getState().chats.find((item) => item.id === chatId)?.messages ?? []);
    await runTurn(chatId, history);
  }

  async function retry() {
    if (busy) return;
    const state = useInara.getState();
    const found = state.chats.find((item) => item.id === state.activeId);
    if (!found || found.messages.length === 0) return;
    await runTurn(found.id, toApi(found.messages));
  }

  function stop() {
    abortRef.current?.abort();
  }

  const initial = name.trim().charAt(0).toUpperCase();
  const messages = chat?.messages ?? [];
  const showWelcome = panel === "chat" && messages.length === 0 && !stream;

  return (
    <div className="relative flex h-dvh overflow-hidden bg-bg text-ink">
      {menu ? (
        <button
          type="button"
          aria-label="Close menu"
          className="fixed inset-0 z-40 bg-ink/40 md:hidden"
          onClick={() => setMenu(false)}
        />
      ) : null}
      <aside
        className={cn(
          "z-50 w-72 shrink-0 flex-col border-r border-line bg-raised",
          menu
            ? "fixed inset-y-0 left-0 flex shadow-xl"
            : "hidden md:static md:flex",
        )}
      >
        <div className="flex items-center justify-between px-4 pt-4 md:hidden">
          <p className="font-display text-xl text-gold">Menu</p>
          <button
            type="button"
            className="grid size-10 place-items-center rounded-full border border-line"
            aria-label="Close menu"
            onClick={() => setMenu(false)}
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="flex flex-col items-center px-6 pt-4 text-center md:pt-8">
          <InaraMark className="mark-glow size-20" />
          <p className="wordmark mt-3 font-display text-5xl leading-none">Inara</p>
          <p className="mt-2 text-sm text-muted">Your AI Companion</p>
          <div className="mt-4 w-full">
            <Ornament />
          </div>
        </div>
        <div className="px-4 pt-4">
          <button
            type="button"
            className="btn-gold flex h-12 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold transition-transform duration-150 active:scale-[0.96]"
            onClick={() => {
              if (busy) stop();
              startNew();
              setAttachment(null);
              setError(null);
              setMenu(false);
            }}
          >
            <MessageCircle className="size-4" />
            New Chat
          </button>
        </div>
        <nav className="scroll mt-3 flex-1 space-y-1 overflow-y-auto px-3" aria-label="Inara">
          {NAV.map((item) => {
            const Icon = item.icon;
            const on = panel === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={on ? "page" : undefined}
                className={cn(
                  "flex min-h-11 w-full items-center gap-3 rounded-2xl px-3 text-left text-sm transition-colors",
                  on ? "bg-gold-soft text-ink" : "text-ink hover:bg-gold-soft",
                )}
                onClick={() => {
                  setPanel(item.id);
                  setMenu(false);
                  setQuery("");
                }}
              >
                <Icon className="size-4 text-gold" />
                {item.label}
              </button>
            );
          })}
        </nav>
        <div className="px-6 pb-6 pt-4 text-center">
          <p className="font-display text-lg italic leading-snug text-gold">
            Always here…
            <br />
            to light your way
          </p>
          <div className="mt-3">
            <Ornament />
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-3 border-b border-line px-3 py-3 sm:px-5">
          <button
            type="button"
            className="grid size-11 place-items-center rounded-full border border-line md:hidden"
            aria-label="Open menu"
            aria-expanded={menu}
            onClick={() => setMenu((open) => !open)}
          >
            <Menu className="size-5" />
          </button>
          <InaraMark className="size-9 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="font-display text-2xl leading-none">Inara</p>
            <p className="mt-1 hidden items-center gap-1.5 text-xs text-muted sm:flex">
              <span className="size-1.5 rounded-full bg-online" aria-hidden />
              Online · Ready to help
            </p>
          </div>
          <div className="flex items-center rounded-full border border-line bg-raised p-1">
            <button
              type="button"
              aria-label="Light theme"
              aria-pressed={!dark}
              className={cn(
                "grid size-9 place-items-center rounded-full transition-colors",
                !dark ? "bg-gold-soft text-gold-deep" : "text-muted",
              )}
              onClick={() => applyTheme("light")}
            >
              <Sun className="size-4" />
            </button>
            <button
              type="button"
              aria-label="Dark theme"
              aria-pressed={dark}
              className={cn(
                "grid size-9 place-items-center rounded-full transition-colors",
                dark ? "bg-gold-soft text-gold" : "text-muted",
              )}
              onClick={() => applyTheme("dark")}
            >
              <Moon className="size-4" />
            </button>
          </div>
          <button
            type="button"
            aria-label="Settings"
            className="btn-gold grid size-10 place-items-center rounded-full text-sm font-semibold"
            onClick={() => {
              setPanel("settings");
              setMenu(false);
            }}
          >
            {initial ? initial : <User className="size-4" />}
          </button>
        </header>

        <div ref={scroller} className="scroll relative min-h-0 flex-1 overflow-y-auto">
          {panel === "chat" ? (
            showWelcome ? (
              <Welcome
                onAction={(action) => {
                  if (action.pdf) {
                    pdfOnly.current = true;
                    fileRef.current?.click();
                  }
                  focusDraft(action.draft);
                }}
              />
            ) : (
              <Thread
                chat={chat}
                messages={messages}
                stream={stream}
                busy={busy}
                onSave={() => chat && toggleSaved(chat.id)}
                onDelete={() => chat && deleteChat(chat.id)}
              />
            )
          ) : null}
          {panel === "history" || panel === "saved" ? (
            <ChatList
              title={panel === "saved" ? "Saved chats" : "Chat history"}
              empty={
                panel === "saved"
                  ? "Bookmark a conversation and it will wait here."
                  : "Your conversations on this device will gather here."
              }
              query={query}
              onQuery={setQuery}
              chats={chats.filter((item) => (panel === "saved" ? item.saved : true))}
              onOpen={(id) => {
                openChat(id);
                setMenu(false);
              }}
              onToggle={toggleSaved}
              onDelete={deleteChat}
            />
          ) : null}
          {panel === "settings" ? (
            <SettingsView
              name={name}
              tone={tone}
              dark={dark}
              confirmClear={confirmClear}
              onName={setName}
              onTone={setTone}
              onTheme={applyTheme}
              onAskClear={() => setConfirmClear(true)}
              onCancelClear={() => setConfirmClear(false)}
              onClear={() => {
                clearChats();
                setConfirmClear(false);
                setAttachment(null);
              }}
            />
          ) : null}
          {panel === "plus" ? <PlusView /> : null}
          {panel === "about" ? <AboutView /> : null}
        </div>

        {panel === "chat" ? (
          <form
            className="safe-bottom border-t border-line bg-bg px-3 pt-3 sm:px-5"
            onSubmit={(event) => {
              event.preventDefault();
              if (busy) stop();
              else void send();
            }}
          >
            {error ? (
              <p className="mb-2 flex flex-wrap items-center gap-2 text-sm text-danger" role="alert">
                {error}
                <button
                  type="button"
                  className="font-medium text-ink underline decoration-gold underline-offset-2"
                  onClick={() => {
                    setError(null);
                    void retry();
                  }}
                >
                  Try again
                </button>
              </p>
            ) : null}
            {attachment ? (
              <div className="mb-2 flex items-center gap-2 text-sm">
                <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-line bg-gold-soft px-3 py-1.5">
                  <FileText className="size-3.5 shrink-0 text-gold-deep" />
                  <span className="truncate">{attachment.name}</span>
                  {attachment.trimmed ? <span className="text-muted">trimmed</span> : null}
                </span>
                <button
                  type="button"
                  aria-label="Remove attachment"
                  className="grid size-8 place-items-center rounded-full text-muted hover:text-ink"
                  onClick={() => setAttachment(null)}
                >
                  <X className="size-4" />
                </button>
              </div>
            ) : null}
            <div className="composer-shell flex items-end gap-2 rounded-full border border-line bg-raised py-1.5 pr-1.5 pl-2">
              <button
                type="button"
                aria-label="Attach a file"
                disabled={reading || busy}
                className="grid size-11 shrink-0 place-items-center rounded-full text-gold-deep disabled:opacity-50"
                onClick={() => {
                  pdfOnly.current = false;
                  fileRef.current?.click();
                }}
              >
                <Paperclip className="size-5" />
              </button>
              <label className="sr-only" htmlFor="inara-message">
                Message
              </label>
              <textarea
                id="inara-message"
                ref={boxRef}
                rows={1}
                value={draft}
                placeholder={reading ? "Reading your file…" : "Type your message…"}
                disabled={reading}
                className="max-h-36 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-base outline-none placeholder:text-muted"
                onChange={(event) => {
                  setDraft(event.target.value);
                  autosize(event.target);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    if (!busy) void send();
                  }
                }}
              />
              <button
                type="submit"
                aria-label={busy ? "Stop" : "Send"}
                disabled={!busy && !draft.trim() && !attachment}
                className="btn-gold grid size-11 shrink-0 place-items-center rounded-full transition-transform duration-150 active:scale-[0.96] disabled:opacity-50"
              >
                {busy ? <Square className="size-4" /> : <Send className="size-4" />}
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              accept=".pdf,.txt,.md,.markdown,.csv,.json,text/plain,application/pdf"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (pdfOnly.current && file && !file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
                  setError("Choose a PDF to summarize.");
                  return;
                }
                void onFile(file);
              }}
            />
          </form>
        ) : null}
      </div>
    </div>
  );
}

function autosize(el: HTMLTextAreaElement) {
  el.style.height = "0px";
  el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
}

function Welcome({
  onAction,
}: {
  onAction: (action: (typeof ACTIONS)[number]) => void;
}) {
  return (
    <div className="relative flex min-h-full flex-col items-center justify-center px-4 py-10 text-center">
      <div className="sky-stars pointer-events-none absolute inset-0 opacity-80" />
      <NightWaves />
      <InaraMark className="mark-glow relative size-28" />
      <h1 className="wordmark relative mt-4 font-display text-6xl leading-none sm:text-7xl">Inara</h1>
      <p className="relative mt-2 text-sm tracking-wide text-muted">Your AI Companion</p>
      <div className="relative mt-4 w-40">
        <Ornament />
      </div>
      <p className="relative mt-5 flex items-center gap-2 font-display text-4xl">
        Hello
        <Hand className="size-7 text-gold" />
      </p>
      <p className="relative mt-3 max-w-md text-pretty text-base leading-relaxed">
        I’m Inara, your AI assistant.
        <br />
        How can I help you today?
      </p>
      <div className="relative mt-8 grid w-full max-w-3xl grid-cols-2 gap-3 sm:grid-cols-4">
        {ACTIONS.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.label}
              type="button"
              className="flex min-h-12 items-center justify-center gap-2 rounded-full border border-line bg-chip px-3 text-sm transition-transform duration-150 active:scale-[0.96]"
              onClick={() => onAction(action)}
            >
              <Icon className="size-4 shrink-0 text-gold" />
              <span className="truncate">{action.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Thread({
  chat,
  messages,
  stream,
  busy,
  onSave,
  onDelete,
}: {
  chat: Chat | null;
  messages: ChatMessage[];
  stream: string;
  busy: boolean;
  onSave: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-3 py-4 sm:px-0 sm:py-6">
      {chat ? (
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-sm text-muted">{chat.title}</p>
          <button
            type="button"
            aria-label={chat.saved ? "Unsave chat" : "Save chat"}
            aria-pressed={chat.saved}
            className="grid size-11 place-items-center rounded-full border border-line"
            onClick={onSave}
          >
            <Bookmark className={cn("size-4", chat.saved ? "fill-gold text-gold" : "text-gold")} />
          </button>
          <button
            type="button"
            aria-label="Delete chat"
            className="grid size-11 place-items-center rounded-full border border-line text-muted hover:text-danger"
            onClick={onDelete}
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      ) : null}
      <div className="flex flex-col gap-4" aria-live="polite">
        {messages.map((message) => (
          <Bubble key={message.id} message={message} />
        ))}
        {busy && !stream ? (
          <div className="flex items-center gap-3 text-sm text-muted">
            <InaraMark className="size-8" />
            <span className="inline-flex gap-1">
              <Dot />
              <Dot delay />
              <Dot later />
            </span>
          </div>
        ) : null}
        {stream ? (
          <Bubble
            message={{
              id: "stream",
              role: "assistant",
              content: stream,
              createdAt: Date.now(),
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

function Dot({ delay, later }: { delay?: boolean; later?: boolean }) {
  return (
    <span
      className={cn(
        "size-1.5 rounded-full bg-gold dot",
        delay && "dot-b",
        later && "dot-c",
      )}
    />
  );
}

function Bubble({ message }: { message: ChatMessage }) {
  const mine = message.role === "user";
  const [copied, setCopied] = useState(false);
  return (
    <div className={cn("flex items-end gap-2", mine ? "justify-end" : "justify-start")}>
      {mine ? null : <InaraMark className="mb-1 size-8 shrink-0" />}
      <div
        className={cn(
          "max-w-[min(100%,40rem)] rounded-3xl px-4 py-3 text-sm leading-relaxed",
          mine ? "rounded-br-lg bg-user text-user-ink" : "rounded-bl-lg border border-line bg-assist",
        )}
      >
        {message.attachmentName ? (
          <p className={cn("mb-2 inline-flex items-center gap-1.5 text-xs", mine ? "text-user-ink" : "text-muted")}>
            <FileText className="size-3.5" />
            {message.attachmentName}
          </p>
        ) : null}
        <RichText text={message.content} />
        <div className={cn("mt-2 flex items-center justify-end gap-2 text-xs", mine ? "text-user-ink/80" : "text-muted")}>
          {mine ? null : (
            <button
              type="button"
              className="inline-flex items-center gap-1 hover:text-ink"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(message.content);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1200);
                } catch {
                  setCopied(false);
                }
              }}
            >
              {copied ? <Check className="size-3.5" /> : null}
              {copied ? "Copied" : "Copy"}
            </button>
          )}
          <time className="tabular-nums" dateTime={new Date(message.createdAt).toISOString()}>
            {clock(message.createdAt)}
          </time>
        </div>
      </div>
    </div>
  );
}

function ChatList({
  title,
  empty,
  query,
  onQuery,
  chats,
  onOpen,
  onToggle,
  onDelete,
}: {
  title: string;
  empty: string;
  query: string;
  onQuery: (value: string) => void;
  chats: Chat[];
  onOpen: (id: string) => void;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const sorted = [...chats].sort((a, b) => b.updatedAt - a.updatedAt);
    if (!q) return sorted;
    return sorted.filter((chat) => {
      if (chat.title.toLowerCase().includes(q)) return true;
      return chat.messages.some((message) => message.content.toLowerCase().includes(q));
    });
  }, [chats, query]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6">
      <h2 className="font-display text-4xl">{title}</h2>
      <p className="mt-1 text-sm text-muted">Kept on this device only.</p>
      <label className="mt-5 flex h-12 items-center gap-2 rounded-full border border-line bg-raised px-4">
        <Search className="size-4 text-gold" />
        <span className="sr-only">Search chats</span>
        <input
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Search chats"
          className="h-full w-full bg-transparent text-base outline-none placeholder:text-muted"
        />
      </label>
      {filtered.length === 0 ? (
        <p className="mt-10 text-center text-muted">{empty}</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {filtered.map((chat) => (
            <li key={chat.id} className="flex items-stretch gap-2">
              <button
                type="button"
                className="min-h-16 min-w-0 flex-1 rounded-2xl border border-line bg-raised px-4 py-3 text-left"
                onClick={() => onOpen(chat.id)}
              >
                <span className="block truncate font-medium">{chat.title}</span>
                <span className="mt-1 block text-xs text-muted tabular-nums">
                  {dayLabel(chat.updatedAt)} · {clock(chat.updatedAt)} · {chat.messages.length} messages
                </span>
              </button>
              <button
                type="button"
                aria-label={chat.saved ? "Unsave" : "Save"}
                className="grid w-12 place-items-center rounded-2xl border border-line"
                onClick={() => onToggle(chat.id)}
              >
                <Bookmark className={cn("size-4", chat.saved ? "fill-gold text-gold" : "text-gold")} />
              </button>
              <button
                type="button"
                aria-label="Delete"
                className="grid w-12 place-items-center rounded-2xl border border-line text-muted hover:text-danger"
                onClick={() => onDelete(chat.id)}
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SettingsView({
  name,
  tone,
  dark,
  confirmClear,
  onName,
  onTone,
  onTheme,
  onAskClear,
  onCancelClear,
  onClear,
}: {
  name: string;
  tone: Tone;
  dark: boolean;
  confirmClear: boolean;
  onName: (value: string) => void;
  onTone: (tone: Tone) => void;
  onTheme: (theme: "light" | "dark") => void;
  onAskClear: () => void;
  onCancelClear: () => void;
  onClear: () => void;
}) {
  const tones: { id: Tone; label: string; hint: string }[] = [
    { id: "warm", label: "Warm", hint: "A calm companion" },
    { id: "brief", label: "Brief", hint: "The point, first" },
    { id: "tutor", label: "Tutor", hint: "Explain, then quiz" },
  ];
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-6">
      <h2 className="font-display text-4xl">Settings</h2>
      <label className="mt-6 block text-sm text-muted" htmlFor="inara-name">
        Your name
        <input
          id="inara-name"
          value={name}
          maxLength={40}
          placeholder="Shown as the letter on your avatar"
          onChange={(event) => onName(event.target.value)}
          className="mt-2 h-12 w-full rounded-2xl border border-line bg-raised px-4 text-base text-ink outline-none"
        />
      </label>
      <p className="mt-6 text-sm text-muted">Appearance</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button
          type="button"
          aria-pressed={!dark}
          className={cn(
            "min-h-12 rounded-2xl border px-3 text-sm",
            !dark ? "border-gold bg-gold-soft" : "border-line bg-raised",
          )}
          onClick={() => onTheme("light")}
        >
          <Sun className="mr-2 inline size-4 text-gold" />
          Light
        </button>
        <button
          type="button"
          aria-pressed={dark}
          className={cn(
            "min-h-12 rounded-2xl border px-3 text-sm",
            dark ? "border-gold bg-gold-soft" : "border-line bg-raised",
          )}
          onClick={() => onTheme("dark")}
        >
          <Moon className="mr-2 inline size-4 text-gold" />
          Dark
        </button>
      </div>
      <p className="mt-6 text-sm text-muted">How Inara replies</p>
      <div className="mt-2 space-y-2">
        {tones.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={tone === item.id}
            className={cn(
              "flex min-h-14 w-full items-center justify-between rounded-2xl border px-4 text-left",
              tone === item.id ? "border-gold bg-gold-soft" : "border-line bg-raised",
            )}
            onClick={() => onTone(item.id)}
          >
            <span>
              <span className="block font-medium">{item.label}</span>
              <span className="text-sm text-muted">{item.hint}</span>
            </span>
            {tone === item.id ? <Check className="size-4 text-gold" /> : null}
          </button>
        ))}
      </div>
      <div className="mt-8 rounded-2xl border border-line p-4">
        <p className="font-medium">Clear chats on this device</p>
        <p className="mt-1 text-sm text-muted">This removes history and saved conversations. It cannot be undone.</p>
        {confirmClear ? (
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className="min-h-11 rounded-full bg-danger px-4 text-sm text-raised"
              onClick={onClear}
            >
              Delete everything
            </button>
            <button
              type="button"
              className="min-h-11 rounded-full border border-line px-4 text-sm"
              onClick={onCancelClear}
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="mt-3 min-h-11 rounded-full border border-line px-4 text-sm text-danger"
            onClick={onAskClear}
          >
            Clear all chats
          </button>
        )}
      </div>
    </div>
  );
}

function PlusView() {
  const items = [
    "Light and dark, remembered on this device",
    "Searchable chat history",
    "Saved conversations",
    "Notes, text files, and PDFs",
    "Warm, brief, or tutor replies",
  ];
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-8 text-center">
      <Crown className="mx-auto size-8 text-gold" />
      <h2 className="mt-3 font-display text-5xl">Inara Plus</h2>
      <p className="mx-auto mt-3 max-w-md text-pretty text-muted">
        Every light in this companion is already on. There is nothing to buy, and no account to open.
      </p>
      <ul className="mx-auto mt-6 max-w-md space-y-2 text-left">
        {items.map((item) => (
          <li key={item} className="flex items-center gap-3 rounded-2xl border border-line bg-raised px-4 py-3 text-sm">
            <Check className="size-4 shrink-0 text-gold" />
            {item}
          </li>
        ))}
      </ul>
      <p className="mt-8 font-display text-xl italic text-gold">Always here, to light your way.</p>
    </div>
  );
}

function AboutView() {
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-8">
      <InaraMark className="mark-glow size-16" />
      <h2 className="wordmark mt-4 font-display text-6xl leading-none">Inara</h2>
      <p className="mt-3 text-pretty leading-relaxed">
        Inara is Arabic for a ray of light — <span lang="ur">روشنی کی کرن</span>. A companion for explaining a
        topic, summarizing a document, writing code, and studying.
      </p>
      <p className="mt-4 text-sm leading-relaxed text-muted">
        Conversations stay in this browser, on this device. Switching phones, or clearing site data, starts
        fresh. Inara answers when you send a message — nothing is sent until then.
      </p>
      <p className="mt-6 font-display text-2xl italic text-gold">Always here… to light your way</p>
    </div>
  );
}
