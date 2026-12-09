/**
 * Holds the single ChatEngine instance and the widget's open/closed state,
 * so the website (e.g. "Book a viewing" on a listing card) can drive the chat.
 */
import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ChatEngine } from '../chat/engine';
import { loadVoice } from '../lib/storage';

interface ChatContextValue {
  engine: ChatEngine;
  open: boolean;
  /** true when the panel was opened by the 5-second auto-open (don't steal focus). */
  autoOpened: boolean;
  openChat: (opts?: { auto?: boolean }) => void;
  closeChat: () => void;
  bookViewing: (listingId: string) => void;
  ask: (question: string) => void;
}

const ChatContext = createContext<ChatContextValue | null>(null);

export function ChatProvider({ children }: { children: ReactNode }) {
  const [engine] = useState(() => new ChatEngine(loadVoice()));
  const [open, setOpen] = useState(false);
  const [autoOpened, setAutoOpened] = useState(false);

  const openChat = useCallback((opts?: { auto?: boolean }) => {
    setAutoOpened(Boolean(opts?.auto));
    setOpen(true);
  }, []);
  const closeChat = useCallback(() => setOpen(false), []);

  const bookViewing = useCallback(
    (listingId: string) => {
      void engine.bookViewing(listingId);
      openChat();
    },
    [engine, openChat],
  );

  const ask = useCallback(
    (question: string) => {
      if (!engine.getState().started) void engine.start();
      void engine.send(question);
      openChat();
    },
    [engine, openChat],
  );

  const value = useMemo(
    () => ({ engine, open, autoOpened, openChat, closeChat, bookViewing, ask }),
    [engine, open, autoOpened, openChat, closeChat, bookViewing, ask],
  );
  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat() {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside <ChatProvider>');
  return ctx;
}

/** Subscribes a component to the engine's state. */
export function useChatState() {
  const { engine } = useChat();
  return useSyncExternalStore(engine.subscribe, engine.getState);
}
