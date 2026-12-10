import { useEffect, useRef, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { useLanguage } from "../i18n/LanguageContext";
import { supabase } from "../lib/supabaseClient";
import { IconButton } from "../design-system/components/core/IconButton";
import { Icon } from "../design-system/components/core/Icon";
import ReportModal from "./ReportModal";
import { pseudonym } from "../lib/displayName";
import { languageName, translateText } from "../lib/translate";

const LINK_STYLE = { background: "none", border: "none", padding: 0, cursor: "pointer", color: "var(--brand)", textDecoration: "underline", fontSize: "inherit" };

export default function ChatModal({ initialConversationId, onClose }) {
  const { t, locale } = useLanguage();
  const { user } = useAuth();
  const [conversations, setConversations] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeId, setActiveId] = useState(initialConversationId ?? null);
  const [mobileView, setMobileView] = useState(
    initialConversationId ? "thread" : "list",
  );
  const [messages, setMessages] = useState([]);
  const [messageText, setMessageText] = useState("");
  const [sending, setSending] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [sendError, setSendError] = useState("");
  // "listingId:guestId" pairs with an accepted booking: only these chats show
  // real names and accept new messages.
  const [unlockedPairs, setUnlockedPairs] = useState(new Set());

  useEffect(() => {
    supabase
      .from("bookings")
      .select("listing_id, guest_id")
      .or(`host_id.eq.${user.id},guest_id.eq.${user.id}`)
      .in("status", ["accepted", "completed"])
      .then(({ data }) => {
        setUnlockedPairs(new Set((data ?? []).map((b) => `${b.listing_id}:${b.guest_id}`)));
      });
  }, [user.id]);
  const messagesEndRef = useRef(null);
  // Per-message translation state, keyed by message id and language:
  // { status: "loading" | "done" | "same" | "failed", text, source, showOriginal }.
  const [translations, setTranslations] = useState({});

  const translateMessage = async (m) => {
    const key = `${m.id}:${locale}`;
    setTranslations((prev) => ({ ...prev, [key]: { status: "loading" } }));
    const r = await translateText(m.body, locale);
    const status = !r.source ? "failed" : r.source === locale || r.text === m.body ? "same" : "done";
    setTranslations((prev) => ({ ...prev, [key]: { status, text: r.text, source: r.source, showOriginal: false } }));
  };

  const toggleOriginal = (m) => {
    const key = `${m.id}:${locale}`;
    setTranslations((prev) => ({ ...prev, [key]: { ...prev[key], showOriginal: !prev[key].showOriginal } }));
  };

  useEffect(() => {
    supabase
      .from("conversations")
      .select("*")
      .or(`host_id.eq.${user.id},guest_id.eq.${user.id}`)
      .order("created_at", { ascending: false })
      .then(({ data }) => {
        setConversations(data ?? []);
        setLoadingList(false);
        if (!activeId && data?.length) setActiveId(data[0].id);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id]);

  useEffect(() => {
    if (!activeId) return;

    let cancelled = false;
    supabase
      .from("messages")
      .select("*")
      .eq("conversation_id", activeId)
      .order("created_at", { ascending: true })
      .then(({ data }) => {
        if (!cancelled) setMessages(data ?? []);
      });

    const channel = supabase
      .channel(`messages-${activeId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `conversation_id=eq.${activeId}`,
        },
        (payload) => {
          setMessages((prev) => [...prev, payload.new]);
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [activeId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const activeConversation = conversations.find((c) => c.id === activeId);

  const isUnlocked = (conversation) =>
    unlockedPairs.has(`${conversation.listing_id}:${conversation.guest_id}`);

  // Real names only once a booking is accepted; before that, each side sees
  // the other's random display name.
  const otherPartyName = (conversation) => {
    const isHost = conversation.host_id === user.id;
    if (isUnlocked(conversation)) return isHost ? conversation.guest_name : conversation.host_name;
    return pseudonym(isHost ? conversation.guest_id : conversation.host_id);
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const body = messageText.trim();
    if (!body || !activeId) return;
    setSending(true);
    setSendError("");
    const { error } = await supabase
      .from("messages")
      .insert({ conversation_id: activeId, sender_id: user.id, body });
    setSending(false);
    if (error) setSendError(t("chat.lockedNote"));
    else setMessageText("");
  };

  return (
    <div className="sw-modal__scrim" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="sw-modal sw-modal--lg"
        style={{ height: "80vh", display: "flex", flexDirection: "row" }}
      >
        <div
          className={`w-full flex-col sm:flex sm:w-56 sm:shrink-0 ${mobileView === "list" ? "flex" : "hidden"}`}
          style={{ borderRight: "var(--border-width-hairline) solid var(--border-subtle)" }}
        >
          <div
            className="flex items-center justify-between px-4 py-3"
            style={{ borderBottom: "var(--border-width-hairline) solid var(--border-subtle)", background: "var(--surface-sunken)" }}
          >
            <h2 className="m-0" style={{ fontSize: "var(--text-lg)", fontWeight: "var(--weight-bold)", color: "var(--text-strong)" }}>
              {t("chat.title")}
            </h2>
            <span className="sm:hidden">
              <IconButton icon="x-lg" size="sm" label={t("modal.close")} onClick={onClose} />
            </span>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loadingList ? (
              <p className="p-4" style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>…</p>
            ) : conversations.length === 0 ? (
              <p className="p-4" style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
                {t("chat.noConversations")}
              </p>
            ) : (
              conversations.map((conversation) => (
                <button
                  key={conversation.id}
                  type="button"
                  onClick={() => {
                    setActiveId(conversation.id);
                    setMobileView("thread");
                  }}
                  className="block w-full px-4 py-3 text-left"
                  style={{
                    fontSize: "var(--text-sm)",
                    borderBottom: "var(--border-width-hairline) solid var(--border-subtle)",
                    background: conversation.id === activeId ? "var(--surface-hover)" : "transparent",
                  }}
                >
                  <div style={{ fontWeight: "var(--weight-semibold)", color: "var(--text-strong)" }}>
                    {otherPartyName(conversation)}
                  </div>
                  {conversation.listing_title && (
                    <div className="truncate" style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                      {conversation.listing_title}
                    </div>
                  )}
                </button>
              ))
            )}
          </div>
        </div>

        <div className={`flex-1 flex-col sm:flex ${mobileView === "thread" ? "flex" : "hidden"}`}>
          <div
            className="flex items-center gap-2 px-4 py-3"
            style={{ borderBottom: "var(--border-width-hairline) solid var(--border-subtle)", background: "var(--surface-sunken)" }}
          >
            <span className="sm:hidden">
              <IconButton icon="chevron-left" size="sm" label={t("modal.back")} onClick={() => setMobileView("list")} />
            </span>
            <span className="flex-1" style={{ fontWeight: "var(--weight-semibold)", color: "var(--text-strong)" }}>
              {activeConversation ? otherPartyName(activeConversation) : ""}
            </span>
            {activeConversation && (
              <IconButton
                icon="flag"
                size="sm"
                label={t("report.titleConversation")}
                onClick={() => setShowReport(true)}
              />
            )}
            <IconButton icon="x-lg" size="sm" label={t("modal.close")} onClick={onClose} />
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3">
            {!activeConversation ? (
              <p style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)" }}>
                {t("chat.selectConversation")}
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {messages.map((m) => {
                  const mine = m.sender_id === user.id;
                  const tr = translations[`${m.id}:${locale}`];
                  const showTranslated = tr?.status === "done" && !tr.showOriginal;
                  return (
                    <div
                      key={m.id}
                      className="flex max-w-[75%] flex-col gap-1"
                      style={{ alignSelf: mine ? "flex-end" : "flex-start" }}
                    >
                      <div
                        className="rounded-md px-3 py-2"
                        style={{
                          fontSize: "var(--text-sm)",
                          background: mine ? "var(--brand)" : "var(--surface-sunken)",
                          color: mine ? "var(--text-inverse)" : "var(--text-strong)",
                        }}
                      >
                        {showTranslated ? tr.text : m.body}
                      </div>
                      {!mine && (
                        <div className="flex flex-wrap items-center gap-1" style={{ fontSize: "var(--text-xs)", color: "var(--text-muted)" }}>
                          {!tr && (
                            <button type="button" style={LINK_STYLE} onClick={() => translateMessage(m)}>
                              {t("translation.translate")}
                            </button>
                          )}
                          {tr?.status === "loading" && <span>{t("translation.translating")}</span>}
                          {tr?.status === "same" && <span>{t("translation.sameLanguage")}</span>}
                          {tr?.status === "failed" && (
                            <>
                              <span>{t("translation.unavailable")} · </span>
                              <button type="button" style={LINK_STYLE} onClick={() => translateMessage(m)}>
                                {t("translation.translate")}
                              </button>
                            </>
                          )}
                          {tr?.status === "done" && (
                            <>
                              <span>
                                {tr.showOriginal
                                  ? t("translation.showingOriginal")
                                  : t("translation.translatedFrom", { language: languageName(tr.source, locale) })}
                                {" · "}
                              </span>
                              <button type="button" style={LINK_STYLE} onClick={() => toggleOriginal(m)}>
                                {tr.showOriginal ? t("translation.showTranslation") : t("translation.showOriginal")}
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
            )}
          </div>

          {activeConversation && !isUnlocked(activeConversation) && (
            <p
              className="m-0 flex items-center gap-2 p-3"
              style={{ fontSize: "var(--text-sm)", color: "var(--text-muted)", borderTop: "var(--border-width-hairline) solid var(--border-subtle)" }}
            >
              <Icon name="lock" /> {t("chat.lockedNote")}
            </p>
          )}

          {activeConversation && isUnlocked(activeConversation) && (
            <form
              onSubmit={handleSend}
              className="flex gap-2 p-3"
              style={{ borderTop: "var(--border-width-hairline) solid var(--border-subtle)" }}
            >
              <input
                type="text"
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                placeholder={t("chat.placeholder")}
                className="sw-input flex-1"
              />
              <button type="submit" disabled={sending || !messageText.trim()} className="sw-btn sw-btn--primary">
                {t("chat.send")}
              </button>
            </form>
          )}
          {sendError && (
            <p className="m-0 px-3 pb-3" style={{ fontSize: "var(--text-xs)", color: "var(--status-danger)" }}>{sendError}</p>
          )}
        </div>
      </div>

      {showReport && activeConversation && (
        <ReportModal
          targetType="conversation"
          targetId={activeConversation.id}
          onClose={() => setShowReport(false)}
        />
      )}
    </div>
  );
}
