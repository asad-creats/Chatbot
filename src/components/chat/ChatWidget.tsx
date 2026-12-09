import { MessageCircle, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useChat, useChatState } from '../../context/ChatContext';
import { renderTemplate } from '../../chat/templates';
import { timeOfDay } from '../../chat/handoff';
import { ChatPanel } from './ChatPanel';

const AUTO_OPEN_MS = 5_000;
const AUTO_OPEN_KEY = 'th_autopened';

/**
 * Floating launcher + chat panel.
 * After 5 s the chat opens itself once per session (desktop). On phones the
 * panel is full-screen, so we show a small greeting bubble instead of
 * covering the page uninvited.
 */
export function ChatWidget() {
  const { engine, open, autoOpened, openChat, closeChat } = useChat();
  const { voice } = useChatState();
  const [teaser, setTeaser] = useState(false);
  const launcherRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (sessionStorage.getItem(AUTO_OPEN_KEY)) return;
    const timer = setTimeout(() => {
      sessionStorage.setItem(AUTO_OPEN_KEY, '1');
      if (engine.getState().started) return; // already chatting
      if (window.matchMedia('(min-width: 640px)').matches) openChat({ auto: true });
      else setTeaser(true);
    }, AUTO_OPEN_MS);
    return () => clearTimeout(timer);
  }, [engine, openChat]);

  useEffect(() => {
    if (!open) return;
    setTeaser(false);
    void engine.start();
  }, [open, engine]);

  const close = () => {
    closeChat();
    launcherRef.current?.focus();
  };

  return (
    <>
      {open && <ChatPanel onClose={close} autoFocus={!autoOpened} />}

      {teaser && !open && (
        <div className="fixed right-5 bottom-24 z-40 flex max-w-[260px] animate-pop items-start gap-2 rounded-2xl rounded-br-md bg-white p-4 text-sm text-slate-800 shadow-float ring-1 ring-slate-200">
          <button type="button" className="text-left" onClick={() => openChat()}>
            {renderTemplate({ key: 'teaser', vars: { timeOfDay: timeOfDay() } }, voice)}
          </button>
          <button
            type="button"
            onClick={() => setTeaser(false)}
            className="-m-1 rounded p-1 text-slate-400 hover:text-slate-700"
            aria-label="Dismiss message"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <button
        ref={launcherRef}
        type="button"
        onClick={() => (open ? close() : openChat())}
        aria-label={open ? 'Close chat' : 'Chat with Triangle Homes'}
        aria-expanded={open}
        className={`${open ? 'hidden sm:flex' : 'flex'} fixed right-5 bottom-5 z-50 h-16 w-16 items-center justify-center rounded-full bg-navy text-white shadow-float ring-4 ring-white transition hover:scale-105 hover:bg-navy-700 sm:right-6`}
      >
        {open ? <X className="h-6 w-6" aria-hidden="true" /> : <MessageCircle className="h-7 w-7" aria-hidden="true" />}
        {teaser && !open && (
          <span className="absolute top-1 right-1 h-3.5 w-3.5 rounded-full bg-gold ring-2 ring-white" aria-hidden="true" />
        )}
      </button>
    </>
  );
}
