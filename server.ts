import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import dotenv from 'dotenv';
import {
  createSessionToken,
  extractBearerToken,
  hashPassword,
  verifyPassword,
  verifySessionToken,
} from './server/auth.ts';
import { db } from './server/db.ts';
import { GameEngine } from './server/gameEngine.ts';
import { ACHIEVEMENTS_CATALOG, SHOP_ITEMS } from './shared/catalog.ts';
import { BUILTIN_WORDS, WORD_CATEGORIES } from './shared/wordBank.ts';
import type {
  CustomWordList,
  DifficultyLevel,
  DirectMessage,
  EquippedCosmetics,
  UserProfile,
  WordEntry,
} from './shared/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.use(express.json({ limit: '1mb' }));

// Active WebSocket connections per userId (supports multiple tabs / devices per user)
const userSockets = new Map<string, Set<WebSocket>>();
const onlineUsers = new Set<string>();

function sendWs(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function sendToUser(userId: string, payload: unknown): void {
  const sockets = userSockets.get(userId);
  if (!sockets) return;
  for (const ws of sockets) {
    sendWs(ws, payload);
  }
}

const engine = new GameEngine(
  (roomCode) => {
    const room = engine.getRoom(roomCode);
    if (!room) return;
    for (const p of room.players) {
      if (p.isLocalSeat) continue;
      const state = engine.getPublicStateFor(roomCode, p.id);
      if (state) {
        sendToUser(p.id, { type: 'room:state', state });
      }
    }
  },
  (userIds, notif) => {
    const fullNotif = {
      id: `n_${crypto.randomUUID().slice(0, 8)}`,
      ...notif,
      createdAt: Date.now(),
    };
    for (const uid of userIds) {
      sendToUser(uid, { type: 'notification', notification: fullNotif });
    }
  },
);

function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
): void {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول أولاً' });
    return;
  }
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'انتهت جلسة الدخول، يرجى إعادة تسجيل الدخول' });
    return;
  }
  const user = db.getUserById(payload.uid);
  if (!user) {
    res.status(401).json({ error: 'الحساب غير موجود' });
    return;
  }
  (req as express.Request & { user: UserProfile }).user = user;
  next();
}

function getAuthedUser(req: express.Request): UserProfile {
  return (req as express.Request & { user: UserProfile }).user;
}

// ==========================================
// AUTH ROUTES
// ==========================================

app.post('/api/auth/register', (req, res) => {
  const { username, displayName, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'يرجى إدخال اسم المستخدم وكلمة المرور' });
    return;
  }
  const cleanUsername = username.trim().toLowerCase();
  if (!/^[a-zA-Z0-9_.-]{3,20}$/.test(cleanUsername)) {
    res.status(400).json({
      error: 'اسم المستخدم يجب أن يكون بالإنجليزية من 3 إلى 20 حرفاً (أحرف وأرقام و _ فقط)',
    });
    return;
  }
  if (password.length < 6 || password.length > 64) {
    res.status(400).json({ error: 'كلمة المرور يجب أن تكون من 6 إلى 64 حرفاً' });
    return;
  }
  if (db.getUserByUsername(cleanUsername)) {
    res.status(409).json({ error: 'اسم المستخدم مستخدم بالفعل' });
    return;
  }

  const finalDisplay =
    typeof displayName === 'string' && displayName.trim().length >= 2
      ? displayName.trim().slice(0, 24)
      : cleanUsername;

  const user = db.createUser({
    username: cleanUsername,
    displayName: finalDisplay,
    passwordHash: hashPassword(password),
    isGuest: false,
  });

  const token = createSessionToken(user.id, false);
  res.json({ token, user });
});

app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'أدخل اسم المستخدم وكلمة المرور' });
    return;
  }
  const user = db.getUserByUsername(username);
  if (!user) {
    res.status(401).json({ error: 'بيانات الدخول غير صحيحة' });
    return;
  }
  const hash = db.getPasswordHash(user.id);
  if (!hash || !verifyPassword(password, hash)) {
    res.status(401).json({ error: 'بيانات الدخول غير صحيحة' });
    return;
  }
  const token = createSessionToken(user.id, false);
  res.json({ token, user });
});

app.post('/api/auth/guest', (req, res) => {
  const { displayName } = req.body ?? {};
  const cleanName =
    typeof displayName === 'string' && displayName.trim().length >= 2
      ? displayName.trim().slice(0, 24)
      : `ضيف_${crypto.randomInt(100, 999)}`;

  const user = db.createUser({
    username: `guest_${crypto.randomBytes(4).toString('hex')}`,
    displayName: cleanName,
    isGuest: true,
  });
  const token = createSessionToken(user.id, true);
  res.json({ token, user });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  const currentRoomCode = engine.getUserRoomCode(user.id);
  res.json({ user, currentRoomCode });
});

// ==========================================
// PROFILE, SHOP, CHALLENGES & RANKING
// ==========================================

app.patch('/api/profile', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  const { displayName, equipped } = req.body ?? {};

  if (typeof displayName === 'string' && displayName.trim().length >= 2) {
    user.displayName = displayName.trim().slice(0, 24);
  }
  if (equipped && typeof equipped === 'object') {
    const keys: Array<keyof EquippedCosmetics> = [
      'avatarId',
      'frameId',
      'nameColorId',
      'cardSkinId',
      'winEffectId',
      'entranceEffectId',
      'titleId',
    ];
    for (const k of keys) {
      const val = (equipped as Record<string, unknown>)[k];
      if (typeof val === 'string' && user.unlockedItems.includes(val)) {
        user.equipped[k] = val;
      }
    }
  }
  db.scheduleSave();
  res.json({ user });
});

app.post('/api/shop/buy', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  const { itemId } = req.body ?? {};
  if (typeof itemId !== 'string') {
    res.status(400).json({ error: 'عنصر غير صالح' });
    return;
  }
  const item = SHOP_ITEMS.find((i) => i.id === itemId);
  if (!item) {
    res.status(404).json({ error: 'العنصر غير موجود في المتجر' });
    return;
  }
  if (user.unlockedItems.includes(item.id)) {
    user.equipped[item.category] = item.id;
    db.scheduleSave();
    res.json({ user, message: 'تم تجهيز العنصر بنجاح' });
    return;
  }
  if (user.coins < item.price) {
    res.status(400).json({ error: 'رصيد العملات غير كافٍ — العب جولات لكسب المزيد' });
    return;
  }
  user.coins -= item.price;
  user.unlockedItems.push(item.id);
  user.equipped[item.category] = item.id;
  db.scheduleSave();
  res.json({ user, message: `تم شراء وتجهيز «${item.name}» بنجاح!` });
});

app.post('/api/challenges/claim', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  const { challengeId } = req.body ?? {};
  const ch = user.dailyChallenges.find((c) => c.id === challengeId);
  if (!ch) {
    res.status(404).json({ error: 'التحدي غير موجود' });
    return;
  }
  if (ch.claimed) {
    res.status(400).json({ error: 'تم استلام المكافأة مسبقاً' });
    return;
  }
  if (ch.progress < ch.target) {
    res.status(400).json({ error: 'لم يكتمل التحدي بعد' });
    return;
  }
  ch.claimed = true;
  db.addXpAndCoins(user.id, ch.xpReward, ch.coinReward, 0);
  const updated = db.getUserById(user.id);
  res.json({ user: updated });
});

app.get('/api/ranking', requireAuth, (req, res) => {
  const roomLookup = engine.getRoomLookup();
  const users = db.getAllUsers();
  const leaderboard = users
    .sort((a, b) => b.mmr - a.mmr || b.weeklyPoints - a.weeklyPoints)
    .slice(0, 50)
    .map((u, idx) => ({
      rank: idx + 1,
      ...db.toPublicSummary(u, onlineUsers, roomLookup),
      wins: u.stats.wins,
      gamesPlayed: u.stats.gamesPlayed,
    }));

  const weekly = [...users]
    .sort((a, b) => b.weeklyPoints - a.weeklyPoints)
    .slice(0, 20)
    .map((u, idx) => ({
      rank: idx + 1,
      ...db.toPublicSummary(u, onlineUsers, roomLookup),
      wins: u.stats.wins,
      gamesPlayed: u.stats.gamesPlayed,
    }));

  res.json({ leaderboard, weekly });
});

app.get('/api/history', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  res.json({
    history: db.getMatchHistory(user.id),
    achievements: ACHIEVEMENTS_CATALOG,
  });
});

// ==========================================
// FRIENDS, REQUESTS, BLOCK, INVITE & DM
// ==========================================

app.get('/api/friends', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  const roomLookup = engine.getRoomLookup();

  const friends = user.friends
    .map((fid) => db.getUserById(fid))
    .filter((u): u is UserProfile => Boolean(u))
    .map((u) => db.toPublicSummary(u, onlineUsers, roomLookup));

  const requestsIn = user.friendRequestsIn
    .map((fid) => db.getUserById(fid))
    .filter((u): u is UserProfile => Boolean(u))
    .map((u) => db.toPublicSummary(u, onlineUsers, roomLookup));

  const requestsOut = user.friendRequestsOut
    .map((fid) => db.getUserById(fid))
    .filter((u): u is UserProfile => Boolean(u))
    .map((u) => db.toPublicSummary(u, onlineUsers, roomLookup));

  res.json({ friends, requestsIn, requestsOut, blockedUsers: user.blockedUsers });
});

app.get('/api/users/search', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  const roomLookup = engine.getRoomLookup();
  const matches = db
    .searchUsers(q, user.id)
    .filter((u) => !user.blockedUsers.includes(u.id))
    .map((u) => db.toPublicSummary(u, onlineUsers, roomLookup));
  res.json({ users: matches });
});

app.post('/api/friends/request', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  const { targetId } = req.body ?? {};
  if (typeof targetId !== 'string' || targetId === user.id) {
    res.status(400).json({ error: 'معرف اللاعب غير صالح' });
    return;
  }
  const target = db.getUserById(targetId);
  if (!target) {
    res.status(404).json({ error: 'اللاعب غير موجود' });
    return;
  }
  if (target.blockedUsers.includes(user.id) || user.blockedUsers.includes(target.id)) {
    res.status(403).json({ error: 'لا يمكن إرسال طلب صداقة لهذا المستخدم' });
    return;
  }
  if (user.friends.includes(target.id)) {
    res.status(400).json({ error: 'أنتم أصدقاء بالفعل' });
    return;
  }

  // If target already sent us a request, accept mutually
  if (user.friendRequestsIn.includes(target.id)) {
    user.friendRequestsIn = user.friendRequestsIn.filter((id) => id !== target.id);
    target.friendRequestsOut = target.friendRequestsOut.filter((id) => id !== user.id);
    user.friends.push(target.id);
    target.friends.push(user.id);
    db.scheduleSave();
    res.json({ message: 'تم قبول الصداقة!' });
    return;
  }

  if (!user.friendRequestsOut.includes(target.id)) {
    user.friendRequestsOut.push(target.id);
  }
  if (!target.friendRequestsIn.includes(user.id)) {
    target.friendRequestsIn.push(user.id);
  }
  db.scheduleSave();

  sendToUser(target.id, {
    type: 'notification',
    notification: {
      id: `n_${crypto.randomUUID().slice(0, 8)}`,
      type: 'SYSTEM',
      title: 'طلب صداقة جديد',
      message: `أرسل لك ${user.displayName} طلب صداقة.`,
      createdAt: Date.now(),
    },
  });

  res.json({ message: 'تم إرسال طلب الصداقة' });
});

app.post('/api/friends/respond', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  const { targetId, accept } = req.body ?? {};
  const target = typeof targetId === 'string' ? db.getUserById(targetId) : null;
  if (!target) {
    res.status(404).json({ error: 'اللاعب غير موجود' });
    return;
  }
  user.friendRequestsIn = user.friendRequestsIn.filter((id) => id !== target.id);
  target.friendRequestsOut = target.friendRequestsOut.filter((id) => id !== user.id);
  if (accept) {
    if (!user.friends.includes(target.id)) user.friends.push(target.id);
    if (!target.friends.includes(user.id)) target.friends.push(user.id);
  }
  db.scheduleSave();
  res.json({ message: accept ? 'تمت إضافة الصديق' : 'تم رفض الطلب' });
});

app.post('/api/friends/block', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  const { targetId, unblock } = req.body ?? {};
  if (typeof targetId !== 'string' || targetId === user.id) {
    res.status(400).json({ error: 'هدف غير صالح' });
    return;
  }
  if (unblock) {
    user.blockedUsers = user.blockedUsers.filter((id) => id !== targetId);
  } else {
    if (!user.blockedUsers.includes(targetId)) user.blockedUsers.push(targetId);
    user.friends = user.friends.filter((id) => id !== targetId);
    user.friendRequestsIn = user.friendRequestsIn.filter((id) => id !== targetId);
    user.friendRequestsOut = user.friendRequestsOut.filter((id) => id !== targetId);
    const target = db.getUserById(targetId);
    if (target) {
      target.friends = target.friends.filter((id) => id !== user.id);
    }
  }
  db.scheduleSave();
  res.json({ blockedUsers: user.blockedUsers });
});

app.post('/api/friends/invite', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  const { friendId, roomCode } = req.body ?? {};
  if (typeof friendId !== 'string' || typeof roomCode !== 'string') {
    res.status(400).json({ error: 'بيانات غير مكتملة' });
    return;
  }
  const room = engine.getRoom(roomCode);
  if (!room) {
    res.status(404).json({ error: 'الغرفة غير موجودة' });
    return;
  }
  sendToUser(friendId, {
    type: 'notification',
    notification: {
      id: `n_${crypto.randomUUID().slice(0, 8)}`,
      type: 'INVITE',
      title: 'دعوة إلى غرفة لعب!',
      message: `يدعوك ${user.displayName} للانضمام إلى الغرفة ${room.code}`,
      roomCode: room.code,
      createdAt: Date.now(),
    },
  });
  res.json({ message: 'تم إرسال الدعوة' });
});

app.get('/api/friends/messages/:friendId', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  const friendId = req.params.friendId;
  res.json({ messages: db.getDirectMessagesBetween(user.id, friendId) });
});

app.post('/api/friends/messages', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  const { toId, text } = req.body ?? {};
  if (typeof toId !== 'string' || typeof text !== 'string' || !text.trim()) {
    res.status(400).json({ error: 'نص الرسالة مطلوب' });
    return;
  }
  const target = db.getUserById(toId);
  if (!target) {
    res.status(404).json({ error: 'المستلم غير موجود' });
    return;
  }
  if (target.blockedUsers.includes(user.id) || user.blockedUsers.includes(target.id)) {
    res.status(403).json({ error: 'لا يمكن مراسلة هذا المستخدم' });
    return;
  }
  const msg: DirectMessage = {
    id: `dm_${crypto.randomUUID().slice(0, 10)}`,
    fromId: user.id,
    fromName: user.displayName,
    toId: target.id,
    text: text.trim().slice(0, 400),
    createdAt: Date.now(),
  };
  db.addDirectMessage(msg);
  sendToUser(target.id, { type: 'dm:new', message: msg });
  sendToUser(user.id, { type: 'dm:new', message: msg });
  res.json({ message: msg });
});

app.post('/api/report', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  const { targetId, reason, roomCode } = req.body ?? {};
  if (typeof targetId !== 'string' || typeof reason !== 'string' || !reason.trim()) {
    res.status(400).json({ error: 'يرجى تحديد السبب' });
    return;
  }
  db.addReport({
    id: `rep_${crypto.randomUUID().slice(0, 10)}`,
    reporterId: user.id,
    targetId,
    reason: reason.trim().slice(0, 300),
    roomCode: typeof roomCode === 'string' ? roomCode : undefined,
    createdAt: Date.now(),
  });
  res.json({ message: 'تم استلام البلاغ وسيتم مراجعته للحفاظ على بيئة لعب آمنة.' });
});

// ==========================================
// WORD LIBRARY & CUSTOM WORD LISTS
// ==========================================

app.get('/api/words', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  res.json({
    categories: WORD_CATEGORIES,
    builtinCount: BUILTIN_WORDS.length,
    builtinWords: BUILTIN_WORDS,
    customLists: db.getCustomWordListsForUser(user.id),
  });
});

app.post('/api/words/lists', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  const { id, name, words } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim()) {
    res.status(400).json({ error: 'اسم القائمة مطلوب' });
    return;
  }
  const existing = typeof id === 'string' ? db.getCustomWordListById(id) : null;
  if (existing && existing.ownerId !== user.id) {
    res.status(403).json({ error: 'غير مصرح' });
    return;
  }

  const sanitizedWords: WordEntry[] = Array.isArray(words)
    ? words
        .filter((w) => w && typeof w.word === 'string' && w.word.trim().length > 0)
        .slice(0, 200)
        .map((w, idx) => ({
          id: typeof w.id === 'string' ? w.id : `cw_${Date.now()}_${idx}`,
          word: String(w.word).trim().slice(0, 50),
          similarWord:
            typeof w.similarWord === 'string' && w.similarWord.trim()
              ? w.similarWord.trim().slice(0, 50)
              : undefined,
          category: typeof w.category === 'string' && w.category.trim() ? w.category.trim() : 'مخصص',
          difficulty: (['EASY', 'MEDIUM', 'HARD', 'EXPERT'].includes(w.difficulty)
            ? w.difficulty
            : 'MEDIUM') as DifficultyLevel,
          hint: typeof w.hint === 'string' ? w.hint.trim().slice(0, 100) : undefined,
          isCustom: true,
        }))
    : [];

  const list: CustomWordList = {
    id: existing?.id ?? `cl_${crypto.randomUUID().slice(0, 10)}`,
    ownerId: user.id,
    name: name.trim().slice(0, 40),
    words: sanitizedWords,
    createdAt: existing?.createdAt ?? Date.now(),
  };

  db.saveCustomWordList(list);
  res.json({ list });
});

app.delete('/api/words/lists/:listId', requireAuth, (req, res) => {
  const user = getAuthedUser(req);
  const ok = db.deleteCustomWordList(req.params.listId, user.id);
  if (!ok) {
    res.status(404).json({ error: 'القائمة غير موجودة' });
    return;
  }
  res.json({ ok: true });
});

// ==========================================
// ROOMS REST ROUTES + RTC ICE CONFIG
// ==========================================

app.get('/api/rooms/public', requireAuth, (_req, res) => {
  res.json({ rooms: engine.listPublicRooms() });
});

app.post('/api/rooms/create', requireAuth, (req, res) => {
  try {
    const user = getAuthedUser(req);
    const room = engine.createRoom(user.id, req.body?.settings);
    const state = engine.getPublicStateFor(room.code, user.id);
    res.json({ code: room.code, state });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر إنشاء الغرفة' });
  }
});

app.post('/api/rooms/play-now', requireAuth, (req, res) => {
  try {
    const user = getAuthedUser(req);
    const ranked = Boolean(req.body?.ranked);
    const room = engine.playNow(user.id, ranked);
    const state = engine.getPublicStateFor(room.code, user.id);
    res.json({ code: room.code, state });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر بدء اللعب السريع' });
  }
});

app.post('/api/rooms/join', requireAuth, (req, res) => {
  try {
    const user = getAuthedUser(req);
    const { code } = req.body ?? {};
    if (typeof code !== 'string' || !code.trim()) {
      res.status(400).json({ error: 'أدخل رمز الغرفة' });
      return;
    }
    const room = engine.joinRoom(code, user.id);
    const state = engine.getPublicStateFor(room.code, user.id);
    res.json({ code: room.code, state });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'تعذر الانضمام للغرفة' });
  }
});

app.get('/api/rtc/config', requireAuth, (_req, res) => {
  let iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }> = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ];
  if (process.env.ICE_SERVERS_JSON) {
    try {
      const parsed = JSON.parse(process.env.ICE_SERVERS_JSON);
      if (Array.isArray(parsed) && parsed.length > 0) {
        iceServers = parsed;
      }
    } catch {
      // Fallback to default STUN servers
    }
  }
  res.json({
    iceServers,
    livekitConfigured: Boolean(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY),
    agoraConfigured: Boolean(process.env.AGORA_APP_ID),
  });
});

// ==========================================
// HTTP + WEBSOCKET SERVER
// ==========================================

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  let authedUserId: string | null = null;

  ws.on('message', (raw) => {
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(String(raw)) as Record<string, unknown>;
    } catch {
      return;
    }

    const type = typeof msg.type === 'string' ? msg.type : '';

    if (type === 'auth') {
      const token = typeof msg.token === 'string' ? msg.token : '';
      const payload = verifySessionToken(token);
      if (!payload) {
        sendWs(ws, { type: 'auth:error', error: 'جلسة غير صالحة' });
        return;
      }
      const user = db.getUserById(payload.uid);
      if (!user) {
        sendWs(ws, { type: 'auth:error', error: 'المستخدم غير موجود' });
        return;
      }

      authedUserId = user.id;
      if (!userSockets.has(user.id)) {
        userSockets.set(user.id, new Set());
      }
      userSockets.get(user.id)!.add(ws);
      onlineUsers.add(user.id);
      engine.markConnectionState(user.id, true);

      const roomCode = engine.getUserRoomCode(user.id);
      const roomState = roomCode ? engine.getPublicStateFor(roomCode, user.id) : null;
      sendWs(ws, { type: 'auth:ok', userId: user.id, roomState });
      return;
    }

    if (!authedUserId) {
      sendWs(ws, { type: 'error', error: 'يجب توثيق الاتصال أولاً' });
      return;
    }

    const code =
      typeof msg.code === 'string'
        ? msg.code.trim().toUpperCase()
        : engine.getUserRoomCode(authedUserId) ?? '';

    try {
      switch (type) {
        case 'room:sync': {
          if (!code) return;
          const state = engine.getPublicStateFor(code, authedUserId);
          if (state) sendWs(ws, { type: 'room:state', state });
          break;
        }
        case 'room:leave': {
          if (code) engine.leaveRoom(code, authedUserId);
          sendWs(ws, { type: 'room:left' });
          break;
        }
        case 'room:kick': {
          if (code && typeof msg.targetId === 'string') {
            engine.kickPlayer(code, authedUserId, msg.targetId);
          }
          break;
        }
        case 'room:settings': {
          if (code && msg.settings && typeof msg.settings === 'object') {
            engine.updateSettings(code, authedUserId, msg.settings as Record<string, unknown>);
          }
          break;
        }
        case 'room:add_local_seat': {
          if (code && typeof msg.name === 'string') {
            engine.addLocalPlayerSeat(code, authedUserId, msg.name);
          }
          break;
        }
        case 'room:remove_local_seat': {
          if (code && typeof msg.seatId === 'string') {
            engine.removeLocalPlayerSeat(code, authedUserId, msg.seatId);
          }
          break;
        }
        case 'game:start': {
          if (code) engine.startGame(code, authedUserId);
          break;
        }
        case 'card:view': {
          if (!code) return;
          const secret = engine.viewSecretCard(code, authedUserId);
          if (!secret) {
            sendWs(ws, {
              type: 'error',
              error: 'لا يمكن إعادة فتح البطاقة بعد إغلاقها لحماية سرية الجولة',
            });
          } else {
            sendWs(ws, { type: 'card:secret', secret });
          }
          break;
        }
        case 'card:confirm': {
          if (code) engine.confirmCardRead(code, authedUserId);
          break;
        }
        case 'game:advance_turn': {
          if (code) engine.advanceTurnSpeaker(code, authedUserId);
          break;
        }
        case 'game:use_ability': {
          if (code && typeof msg.targetId === 'string') {
            const result = engine.useSpecialAbility(code, authedUserId, msg.targetId);
            sendWs(ws, { type: 'ability:result', result });
          }
          break;
        }
        case 'game:start_voting': {
          if (code) engine.startVotingNow(code, authedUserId);
          break;
        }
        case 'game:vote': {
          if (code && typeof msg.targetId === 'string') {
            engine.castVote(code, authedUserId, msg.targetId);
          }
          break;
        }
        case 'game:vote_single_phone': {
          if (code && msg.votes && typeof msg.votes === 'object') {
            engine.castSinglePhoneVotes(
              code,
              authedUserId,
              msg.votes as Record<string, string>,
            );
          }
          break;
        }
        case 'game:guess_word': {
          if (code && typeof msg.guess === 'string') {
            engine.submitImposterGuess(code, authedUserId, msg.guess);
          }
          break;
        }
        case 'game:next_round_lobby': {
          if (code) engine.resetToLobby(code, authedUserId);
          break;
        }
        case 'chat:send': {
          if (code && typeof msg.text === 'string') {
            const channel =
              msg.channel === 'IMPOSTER_SECRET' || msg.channel === 'SPECTATOR'
                ? msg.channel
                : 'ROOM';
            engine.addChatMessage(
              code,
              authedUserId,
              msg.text,
              channel,
              typeof msg.emoji === 'string' ? msg.emoji : undefined,
            );
          }
          break;
        }
        case 'voice:state': {
          if (code) {
            engine.setVoiceState(code, authedUserId, {
              micEnabled: typeof msg.micEnabled === 'boolean' ? msg.micEnabled : undefined,
              camEnabled: typeof msg.camEnabled === 'boolean' ? msg.camEnabled : undefined,
              isSpeaking: typeof msg.isSpeaking === 'boolean' ? msg.isSpeaking : undefined,
            });
          }
          break;
        }
        case 'rtc:signal': {
          // Relay WebRTC SDP/ICE between players in the same room!
          const targetId = typeof msg.targetId === 'string' ? msg.targetId : '';
          const channelScope = msg.channelScope === 'SECRET_MEETING' ? 'SECRET_MEETING' : 'ROOM';
          if (!code || !targetId) return;
          const room = engine.getRoom(code);
          if (!room) return;
          const senderInRoom = room.players.some((p) => p.id === authedUserId);
          const targetInRoom = room.players.some((p) => p.id === targetId);
          if (!senderInRoom || !targetInRoom) return;

          if (channelScope === 'SECRET_MEETING') {
            if (
              !engine.canAccessSecretVoice(code, authedUserId) ||
              !engine.canAccessSecretVoice(code, targetId)
            ) {
              return;
            }
          }

          sendToUser(targetId, {
            type: 'rtc:signal',
            fromId: authedUserId,
            channelScope,
            signal: msg.signal,
          });
          break;
        }
        default:
          break;
      }
    } catch (err) {
      sendWs(ws, {
        type: 'error',
        error: err instanceof Error ? err.message : 'حدث خطأ أثناء تنفيذ الأمر',
      });
    }
  });

  ws.on('close', () => {
    if (!authedUserId) return;
    const set = userSockets.get(authedUserId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) {
        userSockets.delete(authedUserId);
        onlineUsers.delete(authedUserId);
        engine.markConnectionState(authedUserId, false);
      }
    }
  });
});

// ==========================================
// VITE / STATIC SERVING
// ==========================================

async function bootstrap() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AL-SARABITA server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Server failed to start:', err);
  process.exit(1);
});
