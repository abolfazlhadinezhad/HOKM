// تست‌های integration برای رویدادهای سوکتِ آموزش داخل‌برنامه‌ای (tutorial:*) —
// فاز ۱۵. برخلاف socketHandler.playCard.test.js، این مسیر اصلاً به
// gameState.repository (Redis) یا roomManager وصل نیست - چون آموزش تک‌نفره و
// کاملاً in-memory‌ست (نگاه کن به tutorialSessionManager.js). با این حال باید
// همون سرویس‌های جانبی (friend/clan/chat/...) mock بشن چون خودِ فایل
// socketHandler.js در سطح ماژول به همه‌شون require می‌زنه.

jest.mock('../services/friend.service', () => ({
  sendFriendRequest: jest.fn(),
  respondToFriendRequest: jest.fn(),
  areFriends: jest.fn(),
}));

jest.mock('../services/clan.service', () => ({
  getClanDetails: jest.fn(),
  getMyClan: jest.fn(),
}));

jest.mock('../services/clanWar.service', () => ({
  awardWinToClans: jest.fn().mockResolvedValue([]),
}));

jest.mock('../services/chat.service', () => ({
  sendDirectMessage: jest.fn(),
  sendClanMessage: jest.fn(),
  sendGameMessage: jest.fn(),
}));

jest.mock('../services/invite.service', () => ({
  inviteFriendToRoom: jest.fn(),
}));

jest.mock('../services/gameState.repository', () => ({
  getRoom: jest.fn(),
  saveRoom: jest.fn(),
  deleteRoom: jest.fn(),
  withRoomLock: jest.fn((roomId, fn) => fn()),
}));

jest.mock('../sockets/botRunner', () => ({
  scheduleBotTurnsIfNeeded: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../services/rank.service', () => ({
  applyRankedMatchResult: jest.fn().mockResolvedValue({ seasonId: null, playerResults: [] }),
}));

jest.mock('../services/matchReward.service', () => ({
  awardMatchRewards: jest.fn().mockResolvedValue([]),
}));

jest.mock('../services/matchmaking.service', () => ({
  tryFormCasualMatch: jest.fn().mockResolvedValue(null),
  tryFormRankedMatch: jest.fn().mockResolvedValue(null),
  joinCasualQueue: jest.fn().mockResolvedValue({}),
  joinRankedQueue: jest.fn().mockResolvedValue({}),
  leaveCasualQueue: jest.fn().mockResolvedValue(undefined),
  leaveRankedQueue: jest.fn().mockResolvedValue(undefined),
  leaveAllQueues: jest.fn().mockResolvedValue(undefined),
  getQueueStatus: jest.fn().mockResolvedValue({}),
}));

const handleSocket = require('../sockets/socketHandler');
const tutorialSessionManager = require('../sockets/tutorialSessionManager');
const { TRICK_PLAN, USER_SEAT, TUTORIAL_HOKM_SUIT } = require('../game/hokm/tutorial/script');

/** یک fake Socket.IO socket که فقط رویدادهای emit شده رو ضبط می‌کنه و on() رو واقعی اجرا می‌کنه. */
function makeFakeSocket(id, userId, username) {
  const handlers = {};
  const emitted = [];
  return {
    id,
    userId,
    username,
    handlers,
    emitted,
    on(event, handler) {
      handlers[event] = handler;
    },
    emit(event, payload) {
      emitted.push({ event, payload });
    },
  };
}

function makeFakeIo() {
  return { sockets: { sockets: new Map() } };
}

describe('socketHandler - tutorial:* events', () => {
  let originalSetTimeout;
  let socket;
  let io;

  beforeAll(() => {
    // مکث عمدی TUTORIAL_BOT_TURN_DELAY_MS رو برای سرعت تست صفر می‌کنیم.
    originalSetTimeout = global.setTimeout;
    global.setTimeout = (fn, _ms, ...args) => originalSetTimeout(fn, 0, ...args);
  });

  afterAll(() => {
    global.setTimeout = originalSetTimeout;
  });

  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => {});
    io = makeFakeIo();
    socket = makeFakeSocket('socket-tutorial-1', 'human:tutorial-user', 'کاربر آموزش');
    handleSocket(socket, io);
  });

  afterEach(() => {
    console.log.mockRestore();
    tutorialSessionManager.endSession(socket.id);
  });

  test('tutorial:start creates a session and emits tutorial:state with HAKEM_INTRO step', () => {
    socket.handlers['tutorial:start']();

    const stateEvents = socket.emitted.filter((e) => e.event === 'tutorial:state');
    expect(stateEvents).toHaveLength(1);
    expect(stateEvents[0].payload.tutorial.stepName).toBe('HAKEM_INTRO');
    expect(stateEvents[0].payload.hakemSeat).toBe(USER_SEAT);
  });

  test('tutorial:next_step advances from HAKEM_INTRO to CHOOSE_HOKM', () => {
    socket.handlers['tutorial:start']();
    socket.emitted.length = 0;

    socket.handlers['tutorial:next_step']();

    const stateEvents = socket.emitted.filter((e) => e.event === 'tutorial:state');
    expect(stateEvents).toHaveLength(1);
    expect(stateEvents[0].payload.tutorial.stepName).toBe('CHOOSE_HOKM');
  });

  test('tutorial:choose_hokm with the wrong suit emits an error and does not advance the step', () => {
    socket.handlers['tutorial:start']();
    socket.handlers['tutorial:next_step']();
    socket.emitted.length = 0;

    socket.handlers['tutorial:choose_hokm']({ suit: 'HEARTS' });

    const errorEvents = socket.emitted.filter((e) => e.event === 'error');
    expect(errorEvents).toHaveLength(1);
    expect(errorEvents[0].payload.code).toBe('WRONG_SUIT');
  });

  test('tutorial:choose_hokm with SPADES advances to PLAYING_TRICK and deals the scripted hands', () => {
    socket.handlers['tutorial:start']();
    socket.handlers['tutorial:next_step']();
    socket.emitted.length = 0;

    socket.handlers['tutorial:choose_hokm']({ suit: TUTORIAL_HOKM_SUIT });

    const stateEvents = socket.emitted.filter((e) => e.event === 'tutorial:state');
    expect(stateEvents.length).toBeGreaterThanOrEqual(1);
    const finalState = stateEvents[stateEvents.length - 1].payload;
    expect(finalState.tutorial.stepName).toBe('PLAYING_TRICK');
    expect(finalState.hands[USER_SEAT]).toHaveLength(13);
  });

  test('tutorial:play_card rejects a card other than the scripted one', () => {
    socket.handlers['tutorial:start']();
    socket.handlers['tutorial:next_step']();
    socket.handlers['tutorial:choose_hokm']({ suit: TUTORIAL_HOKM_SUIT });
    socket.emitted.length = 0;

    // اولین دست باید A_HEARTS باشه - یک کارت اشتباه می‌فرستیم
    socket.handlers['tutorial:play_card']({ cardId: '2_SPADES' });

    const errorEvents = socket.emitted.filter((e) => e.event === 'error');
    expect(errorEvents).toHaveLength(1);
    expect(errorEvents[0].payload.code).toBe('WRONG_CARD');
  });

  test('tutorial:play_card with the correct scripted card auto-plays the 3 silent bots afterward', async () => {
    socket.handlers['tutorial:start']();
    socket.handlers['tutorial:next_step']();
    socket.handlers['tutorial:choose_hokm']({ suit: TUTORIAL_HOKM_SUIT });
    socket.emitted.length = 0;

    // دست ۱: کاربر A_HEARTS می‌زنه؛ بعدش ۳ ربات باید خودکار بازی کنن (2,3,4 دل)
    await socket.handlers['tutorial:play_card']({ cardId: 'A_HEARTS' });

    const cardPlayedEvents = socket.emitted.filter((e) => e.event === 'tutorial:card_played');
    // ۱ برای کاربر + ۳ برای ربات‌ها = ۴ کارت این دست
    expect(cardPlayedEvents).toHaveLength(4);
    expect(cardPlayedEvents.map((e) => e.payload.card.id)).toEqual(['A_HEARTS', '2_HEARTS', '3_HEARTS', '4_HEARTS']);

    // آخرین رویداد کارت باید کامل‌شدن دست رو نشون بده، با برنده‌ی seat 0
    const lastCardEvent = cardPlayedEvents[cardPlayedEvents.length - 1];
    expect(lastCardEvent.payload.trickComplete).toBe(true);
    expect(lastCardEvent.payload.trickJustCompleted.winningSeat).toBe(0);

    // نوبت باید دوباره برگرده به کاربر (دست ۲، کاربر شروع می‌کنه)
    const stateEvents = socket.emitted.filter((e) => e.event === 'tutorial:state');
    const finalState = stateEvents[stateEvents.length - 1].payload;
    expect(finalState.tutorial.isWaitingForUser).toBe(true);
    expect(finalState.turnSeat).toBe(0);
  });

  test('full tutorial playthrough via socket events reaches ROUND_OVER and emits FINISHED tutorial step', async () => {
    socket.handlers['tutorial:start']();
    socket.handlers['tutorial:next_step']();
    socket.handlers['tutorial:choose_hokm']({ suit: TUTORIAL_HOKM_SUIT });

    const engine = tutorialSessionManager.getSession(socket.id);
    let safety = 0;
    while (!engine.finished && safety < 200) {
      safety += 1;
      if (engine.isWaitingForUser()) {
        const trick = TRICK_PLAN[engine.trickIndex];
        const expectedPlay = trick.plays[engine.playIndex];
        socket.emitted.length = 0;
        // eslint-disable-next-line no-await-in-loop
        await socket.handlers['tutorial:play_card']({ cardId: expectedPlay.cardId });
      } else {
        // نباید پیش بیاد چون handler خودش ربات‌ها رو تا نوبت کاربر جلو می‌بره،
        // ولی به‌عنوان محافظ نگه‌داشته می‌شه.
        break;
      }
    }

    expect(engine.finished).toBe(true);
    expect(engine.roundEngine.roundResult.winningTeam).toBe(0);

    const lastStateEvent = socket.emitted.filter((e) => e.event === 'tutorial:state').slice(-1)[0];
    expect(lastStateEvent.payload.tutorial.finished).toBe(true);
    expect(lastStateEvent.payload.tutorial.stepName).toBe('FINISHED');
  });

  test('tutorial:exit clears the in-memory session', () => {
    socket.handlers['tutorial:start']();
    expect(tutorialSessionManager.getSession(socket.id)).not.toBeNull();

    socket.handlers['tutorial:exit']();
    expect(tutorialSessionManager.getSession(socket.id)).toBeNull();
  });

  test('tutorial actions before tutorial:start emit a TUTORIAL_NOT_STARTED error', () => {
    socket.handlers['tutorial:next_step']();
    const errorEvents = socket.emitted.filter((e) => e.event === 'error');
    expect(errorEvents).toHaveLength(1);
    expect(errorEvents[0].payload.code).toBe('TUTORIAL_NOT_STARTED');
  });

  test('disconnect cleans up any in-memory tutorial session for that socket', () => {
    socket.handlers['tutorial:start']();
    expect(tutorialSessionManager.getSession(socket.id)).not.toBeNull();

    socket.handlers['disconnect']('client namespace disconnect');
    expect(tutorialSessionManager.getSession(socket.id)).toBeNull();
  });
});
