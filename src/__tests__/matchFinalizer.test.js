// تست‌های matchFinalizer.js - تمرکز روی رفتاری که فاز ۱۴ (بهینه‌سازی عملکرد)
// تغییرش داد: رنک/پاداش‌سکه/امتیازکلن قبلاً پشت‌سرهم (await یکی‌یکی) اجرا
// می‌شدن، الان با Promise.all هم‌زمان اجرا می‌شن. مهم‌ترین ریسک این تغییر
// اینه که ایزوله‌بودن خطاها حفظ بشه: اگه یکی از این سه سرویس خطا بده، نباید
// نه مانع اجرای بقیه بشه و نه مانع رسیدن game:match_over به بازیکنان.

jest.mock('../services/gameState.repository', () => ({
  getRoom: jest.fn(),
  saveRoom: jest.fn(),
  withRoomLock: jest.fn((roomId, fn) => fn()),
}));

jest.mock('../services/rank.service', () => ({
  applyRankedMatchResult: jest.fn(),
}));

jest.mock('../services/matchReward.service', () => ({
  awardMatchRewards: jest.fn(),
}));

jest.mock('../services/clanWar.service', () => ({
  awardWinToClans: jest.fn(),
}));

jest.mock('../services/voice.service', () => ({
  openVoiceWindow: jest.fn(),
}));

const { getRoom, saveRoom } = require('../services/gameState.repository');
const rankService = require('../services/rank.service');
const matchRewardService = require('../services/matchReward.service');
const clanWarService = require('../services/clanWar.service');
const roomManager = require('../sockets/roomManager');
const { finalizeMatchOver } = require('../sockets/matchFinalizer');

function makeFakeIo(roomId, socketIds) {
  const emitted = [];
  const sockets = new Map(
    socketIds.map((sid) => [sid, { emit: (event, payload) => emitted.push({ sid, event, payload }) }]),
  );
  return {
    io: { sockets: { sockets } },
    emitted,
  };
}

describe('matchFinalizer — finalizeMatchOver', () => {
  const roomId = 'room-finalize-1';
  const baseRoom = {
    id: roomId,
    mode: 'RANKED',
    seats: [
      { seat: 0, userId: 'u0', isBot: false },
      { seat: 1, userId: 'u1', isBot: false },
      { seat: 2, userId: 'u2', isBot: false },
      { seat: 3, userId: 'u3', isBot: false },
    ],
    game: { startedAt: new Date(Date.now() - 60_000).toISOString() },
  };
  const result = { matchWinningTeam: 0, setsWon: { 0: 7, 1: 3 } };

  beforeEach(() => {
    jest.clearAllMocks();
    getRoom.mockResolvedValue({ ...baseRoom });
    saveRoom.mockResolvedValue(undefined);
    jest.spyOn(roomManager, 'getRoomSockets').mockReturnValue(['sid-0']);
  });

  test('هر سه سرویس با موفقیت اجرا می‌شن و match_over شامل هر سه نتیجه‌ست', async () => {
    rankService.applyRankedMatchResult.mockResolvedValue({ playerResults: [{ userId: 'u0' }] });
    matchRewardService.awardMatchRewards.mockResolvedValue([{ userId: 'u0', coinAwarded: 10 }]);
    clanWarService.awardWinToClans.mockResolvedValue([{ clanId: 'c0' }]);

    const { io, emitted } = makeFakeIo(roomId, ['sid-0']);
    await finalizeMatchOver(io, roomId, baseRoom.game, result);

    const matchOver = emitted.find((e) => e.event === 'game:match_over');
    expect(matchOver).toBeTruthy();
    expect(matchOver.payload.rankChanges).toEqual([{ userId: 'u0' }]);
    expect(matchOver.payload.coinRewards).toEqual([{ userId: 'u0', coinAwarded: 10 }]);
    expect(matchOver.payload.clanRewards).toEqual([{ clanId: 'c0' }]);
  });

  test('اگه rankService خطا بده، matchReward و clanWar هرکدوم مستقل کامل اجرا می‌شن و match_over هنوز emit می‌شه', async () => {
    rankService.applyRankedMatchResult.mockRejectedValue(new Error('rank service down'));
    matchRewardService.awardMatchRewards.mockResolvedValue([{ userId: 'u0', coinAwarded: 10 }]);
    clanWarService.awardWinToClans.mockResolvedValue([{ clanId: 'c0' }]);

    const { io, emitted } = makeFakeIo(roomId, ['sid-0']);
    await finalizeMatchOver(io, roomId, baseRoom.game, result);

    expect(matchRewardService.awardMatchRewards).toHaveBeenCalled();
    expect(clanWarService.awardWinToClans).toHaveBeenCalled();

    const matchOver = emitted.find((e) => e.event === 'game:match_over');
    expect(matchOver).toBeTruthy();
    expect(matchOver.payload.rankChanges).toBeNull(); // ثبت رتبه خطا داد - نتیجه null، نه crash
    expect(matchOver.payload.coinRewards).toEqual([{ userId: 'u0', coinAwarded: 10 }]);
    expect(matchOver.payload.clanRewards).toEqual([{ clanId: 'c0' }]);
  });

  test('اگه matchReward خطا بده، rank و clanWar تحت‌تاثیر قرار نمی‌گیرن و match_over هنوز emit می‌شه', async () => {
    rankService.applyRankedMatchResult.mockResolvedValue({ playerResults: [{ userId: 'u0' }] });
    matchRewardService.awardMatchRewards.mockRejectedValue(new Error('wallet service down'));
    clanWarService.awardWinToClans.mockResolvedValue([{ clanId: 'c0' }]);

    const { io, emitted } = makeFakeIo(roomId, ['sid-0']);
    await finalizeMatchOver(io, roomId, baseRoom.game, result);

    const matchOver = emitted.find((e) => e.event === 'game:match_over');
    expect(matchOver).toBeTruthy();
    expect(matchOver.payload.rankChanges).toEqual([{ userId: 'u0' }]);
    expect(matchOver.payload.coinRewards).toBeNull();
    expect(matchOver.payload.clanRewards).toEqual([{ clanId: 'c0' }]);
  });

  test('برای mode غیر RANKED، رنک اصلاً صدا زده نمی‌شه ولی پاداش سکه و کلن هنوز اجرا می‌شن', async () => {
    getRoom.mockResolvedValue({ ...baseRoom, mode: 'CASUAL' });
    matchRewardService.awardMatchRewards.mockResolvedValue([{ userId: 'u0', coinAwarded: 5 }]);
    clanWarService.awardWinToClans.mockResolvedValue([]);

    const { io, emitted } = makeFakeIo(roomId, ['sid-0']);
    await finalizeMatchOver(io, roomId, baseRoom.game, result);

    expect(rankService.applyRankedMatchResult).not.toHaveBeenCalled();
    const matchOver = emitted.find((e) => e.event === 'game:match_over');
    expect(matchOver.payload.rankChanges).toBeNull();
    expect(matchOver.payload.coinRewards).toEqual([{ userId: 'u0', coinAwarded: 5 }]);
  });

  test('تلاش تکراری برای پایان همان room هیچ side effect یا match_over دومی ایجاد نمی‌کند', async () => {
    rankService.applyRankedMatchResult.mockResolvedValue({ playerResults: [{ userId: 'u0' }] });
    matchRewardService.awardMatchRewards.mockResolvedValue([{ userId: 'u0', coinAwarded: 10 }]);
    clanWarService.awardWinToClans.mockResolvedValue([]);

    const { io, emitted } = makeFakeIo(roomId, ['sid-0']);
    await finalizeMatchOver(io, roomId, baseRoom.game, result);

    getRoom.mockResolvedValue({ ...baseRoom, status: 'FINISHED' });
    await finalizeMatchOver(io, roomId, baseRoom.game, result);

    expect(rankService.applyRankedMatchResult).toHaveBeenCalledTimes(1);
    expect(matchRewardService.awardMatchRewards).toHaveBeenCalledTimes(1);
    expect(clanWarService.awardWinToClans).toHaveBeenCalledTimes(1);
    expect(emitted.filter((event) => event.event === 'game:match_over')).toHaveLength(1);
  });
});
