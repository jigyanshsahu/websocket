"use client";

import { use, useEffect } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "../../../components/AppShell";
import { ChatThreadPane } from "../../../components/ChatThreadPane";
import { ConversationsListPane } from "../../../components/ConversationsListPane";
import { useAppStore } from "../../../store/useAppStore";

export default function ChatThreadPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const chatId = decodeURIComponent(id);
  const router = useRouter();
  const setActiveChatId = useAppStore((s) => s.setActiveChatId);

  useEffect(() => {
    setActiveChatId(chatId);
  }, [chatId, setActiveChatId]);

  return (
    <AppShell hideMobileNav={true}>
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Desktop left conversation list */}
        <div className="hidden min-[900px]:block w-[320px] lg:w-[350px] xl:w-[380px] shrink-0 h-full overflow-hidden">
          <ConversationsListPane
            selectedChatId={chatId}
            onSelectChat={(nextId) => {
              setActiveChatId(nextId);
              router.replace(`/chats/${encodeURIComponent(nextId)}`);
            }}
          />
        </div>

        {/* Full-screen thread on mobile / right pane on desktop */}
        <div className="flex-1 min-w-0 h-full overflow-hidden">
          <ChatThreadPane
            chatId={chatId}
            showMobileBack={true}
            onBackMobile={() => router.push("/chats")}
          />
        </div>
      </div>
    </AppShell>
  );
}
