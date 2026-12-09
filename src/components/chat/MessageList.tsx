import { Sparkles } from 'lucide-react';
import type { ChatMessage, QuickReply } from '../../chat/engine';
import { useChat, useChatState } from '../../context/ChatContext';
import { LogoMark } from '../Logo';
import { ChatListingCards } from './ChatListingCards';

function BotAvatar({ visible }: { visible: boolean }) {
  return visible ? <LogoMark className="h-7 w-7 shrink-0 rounded-lg" /> : <span className="w-7 shrink-0" aria-hidden="true" />;
}

export function MessageList({ replies }: { replies: QuickReply[] }) {
  const { engine } = useChat();
  const state = useChatState();
  const { messages, typing } = state;

  return (
    <>
      {messages.map((m: ChatMessage, i) => {
        if (m.role === 'user') {
          return (
            <div key={m.id} className="flex animate-fade-up justify-end">
              <p className="max-w-[82%] rounded-2xl rounded-br-md bg-navy px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-white">
                <span className="sr-only">You said: </span>
                {m.text}
              </p>
            </div>
          );
        }

        if (m.kind === 'listings') {
          return (
            <div key={m.id} className="animate-fade-up pl-9">
              <ChatListingCards listingIds={m.listingIds} />
            </div>
          );
        }

        return (
          <div key={m.id} className="flex animate-fade-up items-end gap-2">
            {/* Avatar on the last bubble of a run of bot messages */}
            <BotAvatar visible={messages[i + 1]?.role !== 'bot' || typing} />
            <div className="max-w-[82%]">
              <p className="rounded-2xl rounded-bl-md bg-bubble px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-slate-800">
                <span className="sr-only">Triangle Homes said: </span>
                {engine.messageText(m)}
              </p>
              {m.kind === 'text' && (
                <p className="mt-1 flex items-center gap-1 pl-1 text-[11px] text-slate-500">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  {m.engine === 'local' ? 'Instant answer' : 'AI answer'} · from our listings &amp; FAQ
                </p>
              )}
            </div>
          </div>
        );
      })}

      {typing && (
        <div className="flex items-end gap-2" role="status" aria-label="Triangle Homes is typing">
          <LogoMark className="h-7 w-7 shrink-0 rounded-lg" />
          <span className="flex gap-1 rounded-2xl rounded-bl-md bg-bubble px-4 py-3.5">
            <span className="typing-dot" />
            <span className="typing-dot" />
            <span className="typing-dot" />
          </span>
        </div>
      )}

      {replies.length > 0 && (
        <div role="group" aria-label="Quick replies" className="flex animate-fade-up flex-wrap gap-2 pl-9">
          {replies.map((r) => (
            <button
              key={r.value + r.label}
              type="button"
              onClick={() => void engine.choose(r)}
              className={`rounded-full border px-3.5 py-1.5 text-sm font-medium transition ${
                r.value === '__agent__'
                  ? 'border-gold bg-gold-light text-navy hover:bg-gold'
                  : 'border-navy/25 bg-white text-navy hover:border-navy hover:bg-navy hover:text-white'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
