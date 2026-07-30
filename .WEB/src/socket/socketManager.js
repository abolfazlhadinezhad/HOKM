import { io } from 'socket.io-client';
import { SOCKET_URL } from '../api/client';
import { getAccessToken } from '../utils/tokenStorage';

// نام رویدادها - دقیقاً مطابق SocketEvents.kt سمت اندروید
export const Events = {
  // Client -> Server
  ROOM_CREATE: 'room:create',
  ROOM_JOIN: 'room:join',
  ROOM_LEAVE: 'room:leave',
  ROOM_RECONNECT: 'room:reconnect',
  ROOM_ADD_BOT: 'room:add_bot',
  GAME_START: 'game:start',
  GAME_CHOOSE_HOKM: 'game:choose_hokm',
  GAME_PLAY_CARD: 'game:play_card',
  MATCHMAKING_JOIN_QUEUE: 'matchmaking:join_queue',
  MATCHMAKING_LEAVE_QUEUE: 'matchmaking:leave_queue',
  MATCHMAKING_STATUS: 'matchmaking:status',
  FRIEND_SEND_REQUEST: 'friend:send_request',
  FRIEND_RESPOND_REQUEST: 'friend:respond_request',
  ROOM_INVITE_FRIEND: 'room:invite_friend',
  CHAT_DIRECT_SEND: 'chat:direct_send',
  CHAT_CLAN_SEND: 'chat:clan_send',
  CHAT_GAME_SEND: 'chat:game_send',
  VOICE_JOIN: 'voice:join',
  VOICE_LEAVE: 'voice:leave',
  VOICE_SIGNAL: 'voice:signal',
  VOICE_MUTE: 'voice:mute',
  VOICE_SPEAKING: 'voice:speaking',
  TUTORIAL_START: 'tutorial:start',
  TUTORIAL_NEXT_STEP: 'tutorial:next_step',
  TUTORIAL_CHOOSE_HOKM: 'tutorial:choose_hokm',
  TUTORIAL_PLAY_CARD: 'tutorial:play_card',
  TUTORIAL_EXIT: 'tutorial:exit',

  // Server -> Client
  ROOM_STATE: 'room:state',
  GAME_STARTED: 'game:started',
  GAME_HOKM_CHOSEN: 'game:hokm_chosen',
  GAME_STATE: 'game:state',
  GAME_CARD_PLAYED: 'game:card_played',
  GAME_TRICK_RESULT: 'game:trick_result',
  GAME_ROUND_OVER: 'game:round_over',
  GAME_MATCH_OVER: 'game:match_over',
  ROOM_CLOSED: 'room:closed',
  MATCHMAKING_QUEUED: 'matchmaking:queued',
  MATCHMAKING_LEFT_QUEUE: 'matchmaking:left_queue',
  MATCHMAKING_MATCH_FOUND: 'matchmaking:match_found',
  ERROR: 'error',
  FRIEND_REQUEST_RECEIVED: 'friend:request_received',
  FRIEND_REQUEST_ACCEPTED: 'friend:request_accepted',
  FRIEND_REQUEST_DECLINED: 'friend:request_declined',
  FRIEND_NEW_FRIEND: 'friend:new_friend',
  ROOM_INVITE_RECEIVED: 'room:invite_received',
  CHAT_DIRECT_MESSAGE: 'chat:direct_message',
  CHAT_CLAN_MESSAGE: 'chat:clan_message',
  CHAT_GAME_MESSAGE: 'chat:game_message',
  VOICE_WINDOW_OPEN: 'voice:window_open',
  VOICE_WINDOW_CLOSED: 'voice:window_closed',
  VOICE_PARTICIPANTS: 'voice:participants',
  VOICE_PEER_JOINED: 'voice:peer_joined',
  VOICE_PEER_LEFT: 'voice:peer_left',
  VOICE_SIGNAL_RECEIVED: 'voice:signal',
  VOICE_SPEAKING_RECEIVED: 'voice:speaking',
  TUTORIAL_STATE: 'tutorial:state',
  TUTORIAL_CARD_PLAYED: 'tutorial:card_played',
};

/**
 * یک pub/sub ساده برای رویدادهایی که چندین کامپوننت ممکنه بخوان بهشون گوش
 * بدن (معادل SharedFlow سمت اندروید). زوستند برای state لحظه‌ای (room/game)
 * استفاده می‌شه، ولی برای رویدادهای یک‌بارمصرف (trickResult, roundOver,
 * matchOver, errors, friend events) یک bus جدا ساده‌تره.
 */
class EventBus {
  constructor() {
    this.listeners = new Map();
  }
  on(event, cb) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(cb);
    return () => this.listeners.get(event)?.delete(cb);
  }
  emit(event, payload) {
    this.listeners.get(event)?.forEach((cb) => cb(payload));
  }
}

export const socketBus = new EventBus();

class SocketManagerClass {
  constructor() {
    this.socket = null;
    this.currentRoomId = null;
    this.currentSeat = -1;
    this.currentRoomState = null; // آخرین room:state خام - برای resolve یوزرنیم seat ها در game:state
  }

  isConnected() {
    return Boolean(this.socket?.connected);
  }

  connect() {
    // قبلاً فقط `this.socket?.connected` چک می‌شد، ولی اتصال async هست - بلافاصله
    // بعد از io(...) هنوز connected=false می‌مونه تا handshake تموم بشه. در نتیجه
    // اگه connect() دوبار پشت سر هم صدا زده بشه (مثلاً به خاطر React StrictMode
    // که effect ها رو در dev دوبار اجرا می‌کنه، یا چندین صفحه که هرکدوم connect()
    // رو در mount خودشون صدا می‌زنن)، این گارد رد می‌شد و یک سوکت قبلی بدون
    // دیسکانکت شدن leak می‌کرد. حالا وجود خود this.socket (فارغ از وضعیت
    // connected بودنش) کافیه که از ساخت سوکت تکراری جلوگیری کنه.
    if (this.socket) return;
    const token = getAccessToken();
    if (!token) {
      console.error('No access token available for socket connection');
      return;
    }

    this.socket = io(SOCKET_URL, {
      auth: { token },
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      transports: ['websocket', 'polling'],
    });

    this._setupListeners();
  }

  async ensureConnected() {
    if (this.socket?.connected) return;
    this.connect();
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('اتصال به سرور برقرار نشد')), 10000);
      const off = socketBus.on('connection:changed', (connected) => {
        if (connected) {
          clearTimeout(timeout);
          off();
          resolve();
        }
      });
      if (this.socket?.connected) {
        clearTimeout(timeout);
        off();
        resolve();
      }
    });
  }

  disconnect() {
    this.socket?.disconnect();
    this.socket?.off();
    this.socket = null;
    this.currentRoomId = null;
    this.currentSeat = -1;
    this.currentRoomState = null;
    socketBus.emit('connection:changed', false);
    socketBus.emit('room:state', null);
    socketBus.emit('game:state', null);
    socketBus.emit('voice:window', null);
    socketBus.emit('voice:participants', []);
  }

  // ===================== Client -> Server =====================

  async createRoom(mode = 'CASUAL', botDifficulty = null) {
    await this.ensureConnected();
    const data = { mode };
    if (botDifficulty) data.botDifficulty = botDifficulty;
    return this._emitWithAck(Events.ROOM_CREATE, data);
  }

  async joinRoom({ roomId, inviteCode } = {}) {
    await this.ensureConnected();
    const data = {};
    if (roomId) data.roomId = roomId;
    if (inviteCode) data.inviteCode = inviteCode;
    return this._emitWithAck(Events.ROOM_JOIN, data);
  }

  async leaveRoom() {
    // قبلاً fire-and-forget بود (بدون ack) - چون room:leave سمت سرور async هست
    // (DB/Redis await می‌کنه)، ممکن بود room:create بعدی (مثلاً وقتی کاربر
    // فوراً "بازی با ربات" رو دوباره می‌زنه) قبل از تموم شدن پردازش leave قبلی
    // به سرور برسه و با خطای "You are already in a room" رد بشه. حالا صبر
    // می‌کنیم تا سرور ack بده که واقعاً از room خارج شده، بعد ادامه می‌دیم.
    const socket = this.socket;
    this.currentRoomId = null;
    this.currentSeat = -1;
    this.currentRoomState = null;
    socketBus.emit('room:state', null);
    socketBus.emit('game:state', null);
    socketBus.emit('game:started', false);
    socketBus.emit('voice:window', null);
    socketBus.emit('voice:participants', []);

    if (!socket?.connected) return;
    try {
      await new Promise((resolve) => {
        socket.emit(Events.ROOM_LEAVE, (ack) => resolve(ack));
        // سرور فعلاً روی این ایونت callback نمی‌فرسته؛ اگه در آینده هم اضافه‌ش
        // نکردیم، این timeout جلوی گیر کردن رو می‌گیره.
        setTimeout(resolve, 800);
      });
    } catch {
      // بی‌صدا - در بدترین حالت timeout بالا کار رو تموم می‌کنه
    }
  }

  startGame() {
    this.socket?.emit(Events.GAME_START);
  }

  chooseHokm(suit) {
    this.socket?.emit(Events.GAME_CHOOSE_HOKM, { suit });
  }

  playCard(cardId) {
    this.socket?.emit(Events.GAME_PLAY_CARD, { cardId });
  }

  reconnectToRoom(roomId) {
    this.socket?.emit(Events.ROOM_RECONNECT, { roomId });
  }

  async addBotToSeat(seat, difficulty = null) {
    await this.ensureConnected();
    const data = { seat };
    if (difficulty) data.difficulty = difficulty;
    return this._emitWithAck(Events.ROOM_ADD_BOT, data);
  }

  async joinMatchmakingQueue(queueType) {
    await this.ensureConnected();
    return new Promise((resolve, reject) => {
      this.socket.emit(Events.MATCHMAKING_JOIN_QUEUE, { queueType }, (response) => {
        if (response?.error) {
          reject(new Error(response.error));
        } else {
          resolve(!response?.alreadyQueued);
        }
      });
    });
  }

  leaveMatchmakingQueue(queueType) {
    this.socket?.emit(Events.MATCHMAKING_LEAVE_QUEUE, { queueType });
  }

  async fetchQueueStatus(queueType) {
    return new Promise((resolve) => {
      this.socket?.emit(Events.MATCHMAKING_STATUS, { queueType }, (response) => {
        resolve(response?.status ?? null);
      });
    });
  }

  // ===================== فاز ۱۱ - اجتماعی =====================

  async sendFriendRequest(receiverId) {
    await this.ensureConnected();
    return this._emitAckOrThrow(Events.FRIEND_SEND_REQUEST, { receiverId });
  }

  async respondFriendRequest(requestId, accept) {
    await this.ensureConnected();
    return this._emitAckOrThrow(Events.FRIEND_RESPOND_REQUEST, { requestId, accept });
  }

  async inviteFriendToRoom(friendUserId, roomId) {
    await this.ensureConnected();
    return new Promise((resolve, reject) => {
      this.socket.emit(Events.ROOM_INVITE_FRIEND, { friendUserId, roomId }, (response) => {
        if (response?.error) reject(new Error(response.error));
        else resolve(Boolean(response?.delivered));
      });
    });
  }

  async sendDirectMessage(receiverId, body) {
    await this.ensureConnected();
    return this._emitAckOrThrow(Events.CHAT_DIRECT_SEND, { receiverId, body });
  }

  async sendClanMessage(body) {
    await this.ensureConnected();
    return this._emitAckOrThrow(Events.CHAT_CLAN_SEND, { body });
  }

  async sendGameChatMessage(body) {
    await this.ensureConnected();
    return this._emitAckOrThrow(Events.CHAT_GAME_SEND, { body });
  }

  // ===================== فاز ۱۲ - ویس‌چت =====================

  async voiceJoin() {
    await this.ensureConnected();
    return new Promise((resolve, reject) => {
      this.socket.emit(Events.VOICE_JOIN, {}, (response) => {
        if (response?.error) reject(new Error(response.error));
        else
          resolve({
            iceServers: response?.iceServers ?? [],
            existingParticipants: response?.participants ?? [],
          });
      });
    });
  }

  voiceLeave() {
    this.socket?.emit(Events.VOICE_LEAVE);
  }

  voiceSignal(targetUserId, signal) {
    this.socket?.emit(Events.VOICE_SIGNAL, { targetUserId, signal });
  }

  voiceMute(muted) {
    this.socket?.emit(Events.VOICE_MUTE, { muted });
  }

  voiceSpeaking(speaking) {
    this.socket?.emit(Events.VOICE_SPEAKING, { speaking });
  }

  // ===================== فاز ۱۵ - آموزش داخل‌برنامه‌ای =====================
  // برخلاف بقیه‌ی متدهای بالا، این‌ها به هیچ room/Redis وصل نیستن - یک session
  // in-memory تک‌کاربره روی همون socket connection جاریه. برای همین نیازی به
  // ensureConnected/ack نیست؛ فقط اتصال ساده کافیه (صفحه‌ی آموزش خودش قبل از
  // start، connect() رو صدا می‌زنه).

  tutorialStart() {
    this.socket?.emit(Events.TUTORIAL_START);
  }

  tutorialNextStep() {
    this.socket?.emit(Events.TUTORIAL_NEXT_STEP);
  }

  tutorialChooseHokm(suit) {
    this.socket?.emit(Events.TUTORIAL_CHOOSE_HOKM, { suit });
  }

  tutorialPlayCard(cardId) {
    this.socket?.emit(Events.TUTORIAL_PLAY_CARD, { cardId });
  }

  tutorialExit() {
    this.socket?.emit(Events.TUTORIAL_EXIT);
  }

  // ===================== Internal =====================

  _emitWithAck(event, data) {
    return new Promise((resolve, reject) => {
      if (!this.socket) return reject(new Error('Socket not initialized'));
      this.socket.emit(event, data, (response) => {
        if (response?.error) {
          reject(new Error(response.error));
        } else {
          resolve(response?.roomId ?? response);
        }
      });
    });
  }

  _emitAckOrThrow(event, data) {
    return new Promise((resolve, reject) => {
      if (!this.socket) return reject(new Error('Socket not initialized'));
      this.socket.emit(event, data, (response) => {
        if (response?.error) reject(new Error(response.error));
        else resolve(response);
      });
    });
  }

  _setupListeners() {
    const s = this.socket;

    s.on('connect', () => {
      socketBus.emit('connection:changed', true);
      if (this.currentRoomId) {
        this.reconnectToRoom(this.currentRoomId);
      }
    });

    s.on('disconnect', () => {
      socketBus.emit('connection:changed', false);
      socketBus.emit('voice:window', null);
      socketBus.emit('voice:participants', []);
    });

    s.on('connect_error', (err) => {
      console.error('Socket connect_error:', err.message);
      socketBus.emit('connection:changed', false);
    });

    s.on(Events.ERROR, (data) => {
      socketBus.emit('error', data?.message || 'خطای ناشناخته');
    });

    s.on(Events.ROOM_STATE, (data) => this._parseRoomState(data));

    s.on(Events.MATCHMAKING_QUEUED, (data) => {
      socketBus.emit('matchmaking:queued', data?.queueType);
    });

    s.on(Events.MATCHMAKING_LEFT_QUEUE, () => {
      socketBus.emit('matchmaking:left_queue', true);
    });

    s.on(Events.MATCHMAKING_MATCH_FOUND, () => {
      socketBus.emit('matchmaking:match_found', true);
    });

    s.on(Events.GAME_STARTED, (data) => {
      socketBus.emit('game:started', true);
      socketBus.emit('game:started_payload', data);
    });

    s.on(Events.GAME_HOKM_CHOSEN, (data) => {
      socketBus.emit('game:hokm_chosen', data?.hokmSuit);
    });

    s.on(Events.GAME_STATE, (data) => this._parseGameState(data));

    s.on(Events.GAME_CARD_PLAYED, (data) => {
      socketBus.emit('game:card_played', data);
    });

    s.on(Events.GAME_TRICK_RESULT, (data) => {
      socketBus.emit('game:trick_result', { winningSeat: data?.winningSeat ?? -1 });
    });

    s.on(Events.GAME_ROUND_OVER, (data) => {
      socketBus.emit('game:round_over', {
        winningTeam: data?.winningTeam ?? -1,
        tricksWon: normalizeTeamArray(data?.tricksWon),
      });
    });

    s.on(Events.GAME_MATCH_OVER, (data) => {
      socketBus.emit('game:match_over', {
        winningTeam: data?.winningTeam ?? -1,
        setsWon: normalizeTeamArray(data?.setsWon),
        rankChanges: data?.rankChanges ?? null,
        coinRewards: data?.coinRewards ?? [],
      });
    });

    s.on(Events.ROOM_CLOSED, () => {
      this.currentRoomId = null;
      this.currentSeat = -1;
      socketBus.emit('room:state', null);
      socketBus.emit('game:state', null);
      socketBus.emit('room:closed', true);
    });

    // فاز ۱۱
    s.on(Events.FRIEND_REQUEST_RECEIVED, (data) => socketBus.emit('friend:request_received', data));
    s.on(Events.FRIEND_REQUEST_ACCEPTED, (data) =>
      socketBus.emit('friend:response', { accepted: true, byUserId: data?.byUserId, byUsername: data?.byUsername }),
    );
    s.on(Events.FRIEND_REQUEST_DECLINED, (data) =>
      socketBus.emit('friend:response', { accepted: false, byUserId: data?.byUserId, byUsername: null }),
    );
    s.on(Events.FRIEND_NEW_FRIEND, (data) => socketBus.emit('friend:new_friend', data));
    s.on(Events.ROOM_INVITE_RECEIVED, (data) => socketBus.emit('room:invite_received', data));
    s.on(Events.CHAT_DIRECT_MESSAGE, (data) => socketBus.emit('chat:direct_message', data));
    s.on(Events.CHAT_CLAN_MESSAGE, (data) => socketBus.emit('chat:clan_message', data));
    s.on(Events.CHAT_GAME_MESSAGE, (data) => socketBus.emit('chat:game_message', data));

    // فاز ۱۲
    s.on(Events.VOICE_WINDOW_OPEN, (data) => socketBus.emit('voice:window', data));
    s.on(Events.VOICE_WINDOW_CLOSED, () => {
      socketBus.emit('voice:window', null);
      socketBus.emit('voice:participants', []);
    });
    s.on(Events.VOICE_PARTICIPANTS, (data) => socketBus.emit('voice:participants', data?.participants ?? []));
    s.on(Events.VOICE_PEER_JOINED, (data) => socketBus.emit('voice:peer_joined', data));
    s.on(Events.VOICE_PEER_LEFT, (data) => socketBus.emit('voice:peer_left', data?.userId));
    s.on(Events.VOICE_SIGNAL_RECEIVED, (data) => socketBus.emit('voice:signal', data));
    s.on(Events.VOICE_SPEAKING_RECEIVED, (data) =>
      socketBus.emit('voice:speaking', { userId: data?.userId, speaking: Boolean(data?.speaking) }),
    );

    // فاز ۱۵
    s.on(Events.TUTORIAL_STATE, (data) => this._parseTutorialState(data));
    s.on(Events.TUTORIAL_CARD_PLAYED, (data) => socketBus.emit('tutorial:card_played', data));
  }

  _parseRoomState(data) {
    const room = data?.room;
    if (!room) return;
    const yourSeat = data.yourSeat ?? -1;
    const newRoomId = room.id;

    if (this.currentRoomId && this.currentRoomId !== newRoomId) {
      socketBus.emit('game:started', false);
    }

    this.currentRoomId = newRoomId;
    this.currentSeat = yourSeat;

    const seats = (room.seats || []).map((seatObj, i) => ({
      seat: seatObj.seat ?? i,
      userId: seatObj.userId ?? null,
      username: seatObj.displayName ?? seatObj.username ?? null,
      isBot: Boolean(seatObj.isBot),
      botDifficulty: seatObj.botDifficulty ?? null,
    }));

    const roomState = {
      roomId: this.currentRoomId || '',
      inviteCode: room.inviteCode || '',
      yourSeat,
      seats,
    };
    this.currentRoomState = roomState;
    socketBus.emit('room:state', roomState);
  }

  _parseGameState(data) {
    const usernames = {};
    const botSeats = new Set();
    (this.currentRoomState?.seats || []).forEach((s) => {
      usernames[s.seat] = s.username;
      if (s.isBot) botSeats.add(s.seat);
    });
    const state = toGameState(data, this.currentSeat, usernames, botSeats);
    socketBus.emit('game:state', state);
  }

  // آموزش همیشه از دید seat 0 (کاربر) میاد و room/username واقعی نداره -
  // برای همین toGameState معمولی رو با yourSeat=0 و usernames خالی صدا می‌زنیم؛
  // خودِ toTutorialGameState فیلد tutorial رو روی همون نتیجه اضافه می‌کنه.
  _parseTutorialState(data) {
    socketBus.emit('tutorial:state', toTutorialGameState(data));
  }
}

function normalizeTeamArray(raw) {
  if (Array.isArray(raw)) return raw;
  if (raw && typeof raw === 'object') {
    const keys = Object.keys(raw)
      .map((k) => parseInt(k, 10))
      .filter((n) => !Number.isNaN(n));
    const maxIndex = keys.length ? Math.max(...keys) : -1;
    return Array.from({ length: maxIndex + 1 }, (_, i) => raw[String(i)] ?? 0);
  }
  return [];
}

// ترتیب نمایش خال‌ها توی دست بازیکن: دل، پیک، خشت، گشنیز
const HAND_SUIT_ORDER = ['HEARTS', 'SPADES', 'DIAMONDS', 'CLUBS'];
const RANK_ORDER = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

function cardPower(rank) {
  return RANK_ORDER.indexOf(rank);
}

/**
 * تبدیل payload خام سرور (خروجی getPlayerView) به یک GameState ساختاریافته -
 * دقیقاً معادل تابع Map<*,*>.toGameState() سمت اندروید (GameState.kt).
 */
export function toGameState(raw, yourSeat, usernames = {}, botSeats = new Set()) {
  const phase = raw?.phase || '';
  const hands = raw?.hands || {};

  const rawHand = hands[String(yourSeat)];
  const handList = Array.isArray(rawHand)
    ? [...rawHand]
        .map((c) => ({ id: c.id, suit: c.suit, rank: c.rank }))
        .sort((a, b) => {
          const suitDiff = HAND_SUIT_ORDER.indexOf(a.suit) - HAND_SUIT_ORDER.indexOf(b.suit);
          if (suitDiff !== 0) return suitDiff;
          return cardPower(a.rank) - cardPower(b.rank);
        })
    : [];

  function cardCountFor(seat) {
    const entry = hands[String(seat)];
    if (Array.isArray(entry)) return entry.length;
    if (entry && typeof entry === 'object') return entry.cardCount || 0;
    return 0;
  }

  const currentTrick = Array.isArray(raw?.currentTrick)
    ? raw.currentTrick
        .map((item) => (item?.card ? { seat: item.seat, card: item.card } : null))
        .filter(Boolean)
    : [];

  const scoreMap = raw?.scoreState;
  const scoreState = scoreMap
    ? {
        tricksWon: normalizeTeamArray(scoreMap.tricksWon),
        tricksPlayed: scoreMap.tricksPlayed || 0,
      }
    : null;

  const roundResultMap = raw?.roundResult;
  const roundResult = roundResultMap
    ? {
        winningTeam: roundResultMap.winningTeam ?? -1,
        reason: roundResultMap.reason ?? null,
        tricksWon: normalizeTeamArray(roundResultMap.tricksWon),
        hakemSeat: roundResultMap.hakemSeat ?? -1,
        hokmSuit: roundResultMap.hokmSuit ?? null,
      }
    : null;

  const hokmSuit = raw?.hokmSuit ?? null;
  const ledSuit = raw?.ledSuit ?? null;
  const hakemSeat = raw?.hakemSeat ?? -1;
  const turnSeat = raw?.turnSeat ?? -1;
  const yourTeam = raw?.yourTeam ?? (yourSeat >= 0 ? yourSeat % 2 : -1);
  const setsWon = normalizeTeamArray(raw?.setsWon);
  const roundNumber = raw?.roundNumber ?? 1;
  const matchPhase = raw?.matchPhase ?? 'IN_PROGRESS';

  const seats = [0, 1, 2, 3].map((i) => ({
    seat: i,
    username: usernames[i] ?? null,
    isHakem: i === hakemSeat,
    cardCount: i === yourSeat ? handList.length : cardCountFor(i),
    isBot: botSeats.has(i),
  }));

  return {
    phase,
    yourSeat,
    yourTeam,
    hand: handList,
    hokmSuit,
    ledSuit,
    hakemSeat,
    turnSeat,
    currentTrick,
    scoreState,
    seats,
    roundResult,
    isMyTurn: turnSeat === yourSeat && phase === 'PLAYING',
    isHakem: yourSeat === hakemSeat,
    setsWon,
    roundNumber,
    matchPhase,
  };
}

/**
 * تبدیل payload خام tutorial:state به همون شکل GameState که toGameState
 * برای بازی واقعی می‌سازه (تا کامپوننت‌های میز - PlayerHandArc/TrickArea/
 * OpponentPod/HokmBadge - عیناً قابل‌استفاده‌ی مجدد باشن)، به‌علاوه‌ی خودِ
 * فیلد tutorial که مخصوص این حالته. طبق قرارداد راهنمای فاز ۱۵، کاربر همیشه
 * seat 0 هست و room واقعی/username در کار نیست.
 */
export function toTutorialGameState(raw) {
  const base = toGameState(raw, 0, {}, new Set());
  return {
    ...base,
    tutorial: {
      stepName: raw?.tutorial?.stepName ?? null,
      message: raw?.tutorial?.message ?? '',
      isWaitingForUser: Boolean(raw?.tutorial?.isWaitingForUser),
      finished: Boolean(raw?.tutorial?.finished),
    },
  };
}

export function playableCardIds(gameState) {
  if (!gameState) return new Set();
  // در فاز HOKM_SELECTION، کاربر ۵ کارت اولش رو می‌بینه ولی هنوز بازی
  // (PLAYING) شروع نشده - این کارت‌ها فقط باید نمایش داده بشن، نه قابل‌کلیک/
  // روشن باشن؛ وگرنه چون ledSuit هم هنوز null هست، تابع پایین‌تر همه‌شون رو
  // اشتباهاً «قابل‌بازی» علامت می‌زد.
  if (gameState.phase !== 'PLAYING') return new Set();
  const { hand, ledSuit } = gameState;
  if (!ledSuit) return new Set(hand.map((c) => c.id));
  const followable = hand.filter((c) => c.suit === ledSuit);
  return new Set((followable.length ? followable : hand).map((c) => c.id));
}

export const socketManager = new SocketManagerClass();