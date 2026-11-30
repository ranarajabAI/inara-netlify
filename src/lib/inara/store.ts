import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

export type Tone = "warm" | "brief" | "tutor";
export type Panel = "chat" | "history" | "saved" | "settings" | "plus" | "about";

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
  attachmentName?: string;
  context?: string;
};

export type Chat = {
  id: string;
  title: string;
  messages: ChatMessage[];
  saved: boolean;
  createdAt: number;
  updatedAt: number;
};

type Persisted = {
  chats: Chat[];
  activeId: string | null;
  panel: Panel;
  name: string;
  tone: Tone;
  theme: "light" | "dark";
  themeChosen: boolean;
};

type InaraState = Persisted & {
  hydrated: boolean;
  setHydrated: () => void;
  setPanel: (panel: Panel) => void;
  setName: (name: string) => void;
  setTone: (tone: Tone) => void;
  setTheme: (theme: "light" | "dark") => void;
  startNew: () => void;
  openChat: (id: string) => void;
  toggleSaved: (id: string) => void;
  deleteChat: (id: string) => void;
  clearChats: () => void;
  ensureChat: (seed: { content: string; attachmentName?: string; context?: string }) => string;
  commitAssistant: (chatId: string, content: string) => void;
};

const MAX_CHATS = 40;

function uid() {
  return crypto.randomUUID();
}

function titleFrom(text: string) {
  const line = text
    .split("\n")
    .map((part) => part.trim())
    .find(Boolean);
  if (!line) return "New chat";
  return line.length > 48 ? `${line.slice(0, 48)}…` : line;
}

function trimChats(chats: Chat[]) {
  if (chats.length <= MAX_CHATS) return chats;
  const saved = chats.filter((chat) => chat.saved);
  const rest = chats.filter((chat) => !chat.saved);
  const room = Math.max(0, MAX_CHATS - saved.length);
  return [...saved, ...rest.slice(0, room)].sort((a, b) => b.updatedAt - a.updatedAt);
}

const memory = new Map<string, string>();

const safeStorage = {
  getItem: (key: string) => {
    try {
      return localStorage.getItem(key);
    } catch {
      return memory.get(key) ?? null;
    }
  },
  setItem: (key: string, value: string) => {
    memory.set(key, value);
    try {
      localStorage.setItem(key, value);
    } catch {
      /* quota — keep the in-memory copy for this session */
    }
  },
  removeItem: (key: string) => {
    memory.delete(key);
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

export const useInara = create<InaraState>()(
  persist(
    (set) => ({
      chats: [],
      activeId: null,
      panel: "chat",
      name: "",
      tone: "warm",
      theme: "light",
      themeChosen: false,
      hydrated: false,
      setHydrated: () => set({ hydrated: true }),
      setPanel: (panel) => set({ panel }),
      setName: (name) => set({ name: name.slice(0, 40) }),
      setTone: (tone) => set({ tone }),
      setTheme: (theme) => set({ theme, themeChosen: true }),
      startNew: () => set({ activeId: null, panel: "chat" }),
      openChat: (id) => set({ activeId: id, panel: "chat" }),
      toggleSaved: (id) =>
        set((state) => ({
          chats: state.chats.map((chat) =>
            chat.id === id ? { ...chat, saved: !chat.saved, updatedAt: Date.now() } : chat,
          ),
        })),
      deleteChat: (id) =>
        set((state) => ({
          chats: state.chats.filter((chat) => chat.id !== id),
          activeId: state.activeId === id ? null : state.activeId,
          panel: "chat",
        })),
      clearChats: () => set({ chats: [], activeId: null, panel: "chat" }),
      ensureChat: (seed) => {
        const now = Date.now();
        const message: ChatMessage = {
          id: uid(),
          role: "user",
          content: seed.content,
          createdAt: now,
          attachmentName: seed.attachmentName,
          context: seed.context,
        };
        let chatId = "";
        set((state) => {
          const existing = state.chats.find((chat) => chat.id === state.activeId);
          if (existing && state.activeId) {
            chatId = state.activeId;
            const chats = state.chats.map((chat) => {
              if (chat.id !== state.activeId) return chat;
              const title = chat.messages.length === 0 ? titleFrom(seed.content) : chat.title;
              return {
                ...chat,
                title,
                messages: [...chat.messages, message],
                updatedAt: now,
              };
            });
            return { chats: trimChats(chats) };
          }
          chatId = uid();
          const chat: Chat = {
            id: chatId,
            title: titleFrom(seed.content),
            messages: [message],
            saved: false,
            createdAt: now,
            updatedAt: now,
          };
          return { activeId: chatId, chats: trimChats([chat, ...state.chats]) };
        });
        return chatId;
      },
      commitAssistant: (chatId, content) =>
        set((state) => ({
          chats: state.chats.map((chat) =>
            chat.id === chatId
              ? {
                  ...chat,
                  updatedAt: Date.now(),
                  messages: [
                    ...chat.messages,
                    {
                      id: uid(),
                      role: "assistant" as const,
                      content,
                      createdAt: Date.now(),
                    },
                  ],
                }
              : chat,
          ),
        })),
    }),
    {
      name: "inara-v1",
      storage: createJSONStorage(() => safeStorage),
      skipHydration: true,
      partialize: (state): Persisted => ({
        chats: state.chats,
        activeId: state.activeId,
        panel: state.panel,
        name: state.name,
        tone: state.tone,
        theme: state.theme,
        themeChosen: state.themeChosen,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHydrated();
      },
    },
  ),
);

export function activeChat(state: Pick<InaraState, "chats" | "activeId">) {
  return state.chats.find((chat) => chat.id === state.activeId) ?? null;
}
