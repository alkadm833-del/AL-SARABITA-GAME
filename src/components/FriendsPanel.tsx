import React, { useEffect, useState } from 'react';
import { Ban, Check, Flag, MessageCircle, Search, Send, UserPlus, X } from 'lucide-react';
import type { DirectMessage, PublicPlayerSummary } from '../../shared/types.ts';
import { api } from '../services/api.ts';
import { PlayerAvatar } from './PlayerAvatar.tsx';

interface FriendsPanelProps {
  currentUserId: string;
  currentRoomCode: string | null;
  incomingDm: DirectMessage | null;
  onNotify: (title: string, msg: string) => void;
}

export const FriendsPanel: React.FC<FriendsPanelProps> = ({
  currentUserId,
  currentRoomCode,
  incomingDm,
  onNotify,
}) => {
  const [friends, setFriends] = useState<PublicPlayerSummary[]>([]);
  const [requestsIn, setRequestsIn] = useState<PublicPlayerSummary[]>([]);
  const [requestsOut, setRequestsOut] = useState<PublicPlayerSummary[]>([]);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<PublicPlayerSummary[]>([]);
  const [activeFriend, setActiveFriend] = useState<PublicPlayerSummary | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [msgText, setMsgText] = useState('');

  const loadFriends = async () => {
    try {
      const data = await api.getFriends();
      setFriends(data.friends);
      setRequestsIn(data.requestsIn);
      setRequestsOut(data.requestsOut);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadFriends();
  }, []);

  useEffect(() => {
    if (!activeFriend) return;
    api
      .getDirectMessages(activeFriend.id)
      .then((res) => setMessages(res.messages))
      .catch(() => {});
  }, [activeFriend]);

  useEffect(() => {
    if (!incomingDm || !activeFriend) return;
    if (
      (incomingDm.fromId === activeFriend.id && incomingDm.toId === currentUserId) ||
      (incomingDm.fromId === currentUserId && incomingDm.toId === activeFriend.id)
    ) {
      setMessages((prev) =>
        prev.some((m) => m.id === incomingDm.id) ? prev : [...prev, incomingDm],
      );
    }
  }, [incomingDm, activeFriend, currentUserId]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.searchUsers(searchQ);
      setSearchResults(res.users);
    } catch (err) {
      onNotify('تنبيه', err instanceof Error ? err.message : 'تعذر البحث');
    }
  };

  const handleSendDm = async (e: React.FormEvent, textOverride?: string) => {
    e.preventDefault();
    if (!activeFriend) return;
    const text = (textOverride ?? msgText).trim();
    if (!text) return;
    try {
      const res = await api.sendDirectMessage(activeFriend.id, text);
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
      );
      if (!textOverride) setMsgText('');
    } catch (err) {
      onNotify('خطأ', err instanceof Error ? err.message : 'تعذر الإرسال');
    }
  };

  return (
    <div className="grid lg:grid-cols-12 gap-6">
      <div className="lg:col-span-7 space-y-6">
        {/* Search Players */}
        <div className="p-5 rounded-3xl bg-[#100E18] border border-white/10 space-y-4">
          <h3 className="text-lg font-extrabold text-white">البحث عن لاعبين وإضافة أصدقاء</h3>
          <form onSubmit={handleSearch} className="flex gap-2">
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="ابحث بالاسم أو اسم المستخدم..."
              className="flex-1 px-4 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-violet-700 hover:bg-violet-600 text-white text-sm font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Search className="w-4 h-4" />
              <span>بحث</span>
            </button>
          </form>

          {searchResults.length > 0 && (
            <div className="space-y-2">
              {searchResults.map((u) => {
                const alreadyFriend = friends.some((f) => f.id === u.id);
                const pendingOut = requestsOut.some((r) => r.id === u.id);
                return (
                  <div
                    key={u.id}
                    className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between"
                  >
                    <div className="flex items-center gap-2.5">
                      <PlayerAvatar displayName={u.displayName} equipped={u.equipped} size="sm" />
                      <div>
                        <p className="text-sm font-bold text-white">{u.displayName}</p>
                        <p className="text-xs text-zinc-400">
                          @{u.username} · {u.rankTier}
                        </p>
                      </div>
                    </div>
                    {alreadyFriend ? (
                      <span className="text-xs text-emerald-400 font-bold">صديق</span>
                    ) : pendingOut ? (
                      <span className="text-xs text-zinc-400">تم الإرسال</span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await api.sendFriendRequest(u.id);
                            onNotify('الأصدقاء', res.message);
                            await loadFriends();
                          } catch (err) {
                            onNotify('خطأ', err instanceof Error ? err.message : 'فشل الطلب');
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-violet-700 hover:bg-violet-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>إضافة</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Incoming Requests */}
        {requestsIn.length > 0 && (
          <div className="p-5 rounded-3xl bg-[#100E18] border border-violet-500/30 space-y-3">
            <h3 className="text-base font-bold text-white">طلبات الصداقة الواردة</h3>
            {requestsIn.map((reqUser) => (
              <div
                key={reqUser.id}
                className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between"
              >
                <div className="flex items-center gap-2.5">
                  <PlayerAvatar
                    displayName={reqUser.displayName}
                    equipped={reqUser.equipped}
                    size="sm"
                  />
                  <div>
                    <p className="text-sm font-bold text-white">{reqUser.displayName}</p>
                    <p className="text-xs text-zinc-400">@{reqUser.username}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await api.respondFriendRequest(reqUser.id, true);
                      await loadFriends();
                    }}
                    className="p-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white cursor-pointer"
                    title="قبول"
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.respondFriendRequest(reqUser.id, false);
                      await loadFriends();
                    }}
                    className="p-2 rounded-lg bg-rose-900 hover:bg-rose-800 text-white cursor-pointer"
                    title="رفض"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Friends List */}
        <div className="p-5 rounded-3xl bg-[#100E18] border border-white/10 space-y-3">
          <h3 className="text-lg font-extrabold text-white">قائمة الأصدقاء ({friends.length})</h3>
          {friends.length === 0 ? (
            <p className="text-sm text-zinc-400">
              ابحث عن أسماء أصدقائك المسجلين بالأعلى لإرسال طلبات صداقة ودعوتهم للغرف الخاصة.
            </p>
          ) : (
            <div className="space-y-2.5">
              {friends.map((fr) => (
                <div
                  key={fr.id}
                  className="p-3 rounded-xl bg-black/40 border border-white/10 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <PlayerAvatar displayName={fr.displayName} equipped={fr.equipped} size="md" />
                    <div>
                      <p className="font-bold text-sm text-white">{fr.displayName}</p>
                      <p className="text-xs text-zinc-400">
                        {fr.online ? 'متصل الآن' : 'غير متصل'} · {fr.rankTier}
                        {fr.currentRoomCode ? ` · في الغرفة ${fr.currentRoomCode}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setActiveFriend(fr)}
                      className="px-3 py-1.5 rounded-lg bg-violet-700 hover:bg-violet-600 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>مراسلة</span>
                    </button>
                    {currentRoomCode && (
                      <button
                        type="button"
                        onClick={async () => {
                          await api.inviteFriend(fr.id, currentRoomCode);
                          onNotify('دعوة', `تمت دعوة ${fr.displayName} للغرفة ${currentRoomCode}`);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold cursor-pointer"
                      >
                        دعوة للغرفة
                      </button>
                    )}
                    <button
                      type="button"
                      title="حظر اللاعب"
                      onClick={async () => {
                        await api.blockUser(fr.id);
                        if (activeFriend?.id === fr.id) setActiveFriend(null);
                        await loadFriends();
                        onNotify('الحظر', `تم حظر ${fr.displayName}`);
                      }}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-950 text-zinc-400 hover:text-rose-300 cursor-pointer"
                    >
                      <Ban className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      title="إبلاغ"
                      onClick={async () => {
                        await api.reportPlayer(fr.id, 'سلوك غير لائق في الدردشة');
                        onNotify('بلاغ', 'تم تسجيل البلاغ للمراجعة.');
                      }}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-amber-950 text-zinc-400 hover:text-amber-300 cursor-pointer"
                    >
                      <Flag className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Direct Chat Panel */}
      <div className="lg:col-span-5 p-5 rounded-3xl bg-[#100E18] border border-white/10 flex flex-col h-[520px]">
        <h3 className="text-base font-extrabold text-white mb-3">
          {activeFriend ? `محادثة مع ${activeFriend.displayName}` : 'الدردشة الفورية مع الأصدقاء'}
        </h3>

        {!activeFriend ? (
          <div className="m-auto text-center text-sm text-zinc-400">
            اختر صديقاً من القائمة لبدء المحادثة الفورية.
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto space-y-2 mb-3 pr-1">
              {messages.length === 0 ? (
                <p className="text-xs text-zinc-500 text-center my-8">ابدأ المحادثة الآن...</p>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-2.5 rounded-xl text-xs max-w-[85%] ${
                      m.fromId === currentUserId
                        ? 'mr-auto bg-violet-900/60 border border-violet-500/30 text-white'
                        : 'ml-auto bg-black/50 border border-white/10 text-zinc-200'
                    }`}
                  >
                    <p>{m.text}</p>
                  </div>
                ))
              )}
            </div>

            <div className="flex gap-1.5 pb-2 overflow-x-auto">
              {['هيا نلعب!', 'أرسل رمز الغرفة', '🕵️', '🔥', '😂'].map((quick) => (
                <button
                  key={quick}
                  type="button"
                  onClick={(e) => handleSendDm(e, quick)}
                  className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-xs text-zinc-200 cursor-pointer whitespace-nowrap"
                >
                  {quick}
                </button>
              ))}
            </div>

            <form onSubmit={(e) => handleSendDm(e)} className="flex gap-2">
              <input
                type="text"
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
                placeholder="اكتب رسالة..."
                className="flex-1 px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-xs text-white"
              />
              <button
                type="submit"
                className="p-2.5 rounded-xl bg-violet-700 hover:bg-violet-600 text-white cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
