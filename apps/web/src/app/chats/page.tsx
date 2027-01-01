"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Lock, MessageSquare } from "lucide-react";
import { AppShell } from "../../components/AppShell";
import { ChatThreadPane } from "../../components/ChatThreadPane";
import { ConversationsListPane } from "../../components/ConversationsListPane";
import { useAppStore } from "../../store/useAppStore";

export default function ChatsPage() {
  const router = useRouter();
  const conversations = useAppStore((s) => s.conversations);
  const activeChatId = useAppStore((s) => s.activeChatId);
  const setActiveChatId = useAppStore((s) => s.setActiveChatId);

  // On desktop, automatically select first chat if none selected
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      window.innerWidth >= 900 &&
      !activeChatId &&
      conversations.length > 0
    ) {
      setActiveChatId(conversations[0].id);
    }
  }, [activeChatId, conversations, setActiveChatId]);

  const handleSelectChat = (chatId: string) => {
    setActiveChatId(chatId);
    if (typeof window !== "undefined" && window.innerWidth < 900) {
      router.push(`/chats/${encodeURIComponent(chatId)}`);
    }
  };

  return (
    <AppShell>
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Left pane: always visible on desktop, full screen on mobile */}
        <div className="w-full min-[900px]:w-[320px] lg:w-[350px] xl:w-[380px] shrink-0 h-full overflow-hidden">
          <ConversationsListPane
            selectedChatId={activeChatId}
            onSelectChat={handleSelectChat}
          />
        </div>

        {/* Right pane: desktop workspace thread */}
        <div className="hidden min-[900px]:flex flex-1 min-w-0 h-full overflow-hidden flex-col bg-black/[0.02] dark:bg-white/[0.02]">
          {activeChatId ? (
            <ChatThreadPane chatId={activeChatId} />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <div className="rounded-3xl ink-border ink-shadow-md ink-glass p-8 max-w-md flex flex-col items-center">
                <div
                  className="h-16 w-16 rounded-3xl ink-border ink-shadow-sm flex items-center justify-center text-white mb-4"
                  style={{ background: "var(--grad-primary)" }}
                >
                  <MessageSquare className="h-7 w-7" />
                </div>
                <h2 className="font-display text-2xl font-black">
                  KRYPT Workspace
                </h2>
                <p className="text-sm opacity-75 mt-1.5 max-w-sm">
                  Select a conversation on the left or create an encrypted group
                  to begin messaging with forward secrecy.
                </p>
                <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-bold opacity-70">
                  <Lock className="h-3.5 w-3.5" />
                  <span>X3DH • Double Ratchet • Sender Keys</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
