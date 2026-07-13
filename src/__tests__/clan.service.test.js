// تست‌های unit برای clan.service.js (فاز ۱۱ - اجتماعی و کلن)

jest.mock('../config/prisma', () => ({
  clan: {
    create: jest.fn(),
    findMany: jest.fn(),
    findUnique: jest.fn(),
    delete: jest.fn(),
  },
  clanMember: {
    findUnique: jest.fn(),
    create: jest.fn(),
    delete: jest.fn(),
    update: jest.fn(),
    count: jest.fn(),
  },
  $transaction: jest.fn(),
}));

const prisma = require('../config/prisma');
const clanService = require('../services/clan.service');

beforeEach(() => {
  jest.clearAllMocks();
});

describe('clan.service — createClan', () => {
  test('نام کوتاه‌تر از حداقل رد می‌شه', async () => {
    await expect(
      clanService.createClan({ creatorUserId: 'u1', name: 'اب', tag: 'ABC' }),
    ).rejects.toThrow(/نام کلن/);
  });

  test('تگ خارج از محدوده رد می‌شه', async () => {
    await expect(
      clanService.createClan({ creatorUserId: 'u1', name: 'کلن تست', tag: 'A' }),
    ).rejects.toThrow(/مخفف کلن/);
  });

  test('کاربری که از قبل عضو یک کلنه نمی‌تونه کلن جدید بسازه', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ userId: 'u1', clanId: 'clan_old' });

    await expect(
      clanService.createClan({ creatorUserId: 'u1', name: 'کلن تست', tag: 'ABC' }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  test('ساخت موفق: کلن ساخته می‌شه و سازنده LEADER می‌شه (تگ بزرگ می‌شه)', async () => {
    prisma.clanMember.findUnique.mockResolvedValue(null);
    prisma.$transaction.mockImplementation(async (fn) => {
      const tx = {
        clan: { create: jest.fn().mockResolvedValue({ id: 'clan1', name: 'کلن تست', tag: 'ABC' }) },
        clanMember: { create: jest.fn().mockResolvedValue({ userId: 'u1', role: 'LEADER' }) },
      };
      const result = await fn(tx);
      expect(tx.clanMember.create).toHaveBeenCalledWith({
        data: { clanId: 'clan1', userId: 'u1', role: 'LEADER' },
      });
      return result;
    });

    const clan = await clanService.createClan({ creatorUserId: 'u1', name: 'کلن تست', tag: 'abc' });
    expect(clan.tag).toBe('ABC');
  });

  test('نقض یکتایی نام/تگ به خطای ۴۰۹ ترجمه می‌شه', async () => {
    prisma.clanMember.findUnique.mockResolvedValue(null);
    const uniqueError = Object.assign(new Error('Unique constraint'), { code: 'P2002' });
    prisma.$transaction.mockRejectedValue(uniqueError);

    await expect(
      clanService.createClan({ creatorUserId: 'u1', name: 'کلن تست', tag: 'ABC' }),
    ).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('clan.service — joinClan', () => {
  test('کاربری که از قبل عضو یک کلنه نمی‌تونه دوباره بپیونده', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ userId: 'u1', clanId: 'clan_old' });
    await expect(clanService.joinClan({ userId: 'u1', clanId: 'clan2' })).rejects.toMatchObject({ statusCode: 409 });
  });

  test('کلن ناموجود: خطای ۴۰۴', async () => {
    prisma.clanMember.findUnique.mockResolvedValue(null);
    prisma.clan.findUnique.mockResolvedValue(null);
    await expect(clanService.joinClan({ userId: 'u1', clanId: 'ghost' })).rejects.toMatchObject({ statusCode: 404 });
  });

  test('کلن پر: خطای ۴۰۹', async () => {
    prisma.clanMember.findUnique.mockResolvedValue(null);
    prisma.clan.findUnique.mockResolvedValue({ id: 'clan1', capacity: 20, _count: { members: 20 } });
    await expect(clanService.joinClan({ userId: 'u1', clanId: 'clan1' })).rejects.toMatchObject({ statusCode: 409 });
  });

  test('پیوستن موفق', async () => {
    prisma.clanMember.findUnique.mockResolvedValue(null);
    prisma.clan.findUnique.mockResolvedValue({ id: 'clan1', capacity: 20, _count: { members: 5 } });
    prisma.clanMember.create.mockResolvedValue({ userId: 'u1', clanId: 'clan1', role: 'MEMBER' });

    const result = await clanService.joinClan({ userId: 'u1', clanId: 'clan1' });
    expect(result.role).toBe('MEMBER');
  });
});

describe('clan.service — leaveClan', () => {
  test('کاربری که عضو هیچ کلنی نیست: خطای ۴۰۴', async () => {
    prisma.clanMember.findUnique.mockResolvedValue(null);
    await expect(clanService.leaveClan({ userId: 'u1' })).rejects.toMatchObject({ statusCode: 404 });
  });

  test('عضو عادی (غیر رهبر): فقط خودش حذف می‌شه', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ userId: 'u1', clanId: 'clan1', role: 'MEMBER' });
    prisma.clanMember.delete.mockResolvedValue({});

    const result = await clanService.leaveClan({ userId: 'u1' });
    expect(prisma.clanMember.delete).toHaveBeenCalledWith({ where: { userId: 'u1' } });
    expect(result.disbanded).toBe(false);
  });

  test('رهبر با اعضای دیگه: باید قبلش رهبری رو منتقل کنه (خطای ۴۰۹)', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ userId: 'u1', clanId: 'clan1', role: 'LEADER' });
    prisma.clanMember.count.mockResolvedValue(2); // دو عضو دیگه هست

    await expect(clanService.leaveClan({ userId: 'u1' })).rejects.toMatchObject({ statusCode: 409 });
    expect(prisma.clan.delete).not.toHaveBeenCalled();
  });

  test('رهبر تنها عضو باقی‌مانده: کل کلن منحل می‌شه', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ userId: 'u1', clanId: 'clan1', role: 'LEADER' });
    prisma.clanMember.count.mockResolvedValue(0);
    prisma.clan.delete.mockResolvedValue({ id: 'clan1' });

    const result = await clanService.leaveClan({ userId: 'u1' });
    expect(prisma.clan.delete).toHaveBeenCalledWith({ where: { id: 'clan1' } });
    expect(result.disbanded).toBe(true);
  });
});

describe('clan.service — kickMember', () => {
  test('فقط رهبر می‌تونه اخراج کنه', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ userId: 'u1', clanId: 'clan1', role: 'MEMBER' });
    await expect(
      clanService.kickMember({ leaderId: 'u1', targetUserId: 'u2' }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('رهبر نمی‌تونه خودش رو اخراج کنه', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ userId: 'u1', clanId: 'clan1', role: 'LEADER' });
    await expect(clanService.kickMember({ leaderId: 'u1', targetUserId: 'u1' })).rejects.toThrow(/نمی‌تونی خودت/);
  });

  test('هدف عضو کلن دیگه‌ای هست: خطای ۴۰۴', async () => {
    prisma.clanMember.findUnique
      .mockResolvedValueOnce({ userId: 'u1', clanId: 'clan1', role: 'LEADER' }) // leaderMembership
      .mockResolvedValueOnce({ userId: 'u2', clanId: 'clan2', role: 'MEMBER' }); // targetMembership - کلن متفاوت

    await expect(
      clanService.kickMember({ leaderId: 'u1', targetUserId: 'u2' }),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  test('اخراج موفق', async () => {
    prisma.clanMember.findUnique
      .mockResolvedValueOnce({ userId: 'u1', clanId: 'clan1', role: 'LEADER' })
      .mockResolvedValueOnce({ userId: 'u2', clanId: 'clan1', role: 'MEMBER' });
    prisma.clanMember.delete.mockResolvedValue({});

    await clanService.kickMember({ leaderId: 'u1', targetUserId: 'u2' });
    expect(prisma.clanMember.delete).toHaveBeenCalledWith({ where: { userId: 'u2' } });
  });
});

describe('clan.service — setMemberRole', () => {
  test('نقش نامعتبر (مثلاً LEADER) رد می‌شه', async () => {
    await expect(
      clanService.setMemberRole({ leaderId: 'u1', targetUserId: 'u2', role: 'LEADER' }),
    ).rejects.toThrow(/نقش نامعتبره/);
  });

  test('فقط رهبر می‌تونه نقش تغییر بده', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ userId: 'u1', clanId: 'clan1', role: 'MEMBER' });
    await expect(
      clanService.setMemberRole({ leaderId: 'u1', targetUserId: 'u2', role: 'DEPUTY' }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('تغییر نقش موفق', async () => {
    prisma.clanMember.findUnique
      .mockResolvedValueOnce({ userId: 'u1', clanId: 'clan1', role: 'LEADER' })
      .mockResolvedValueOnce({ userId: 'u2', clanId: 'clan1', role: 'MEMBER' });
    prisma.clanMember.update.mockResolvedValue({ userId: 'u2', role: 'DEPUTY' });

    const result = await clanService.setMemberRole({ leaderId: 'u1', targetUserId: 'u2', role: 'DEPUTY' });
    expect(result.role).toBe('DEPUTY');
  });
});

describe('clan.service — transferLeadership', () => {
  test('فقط رهبر فعلی می‌تونه منتقل کنه', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ userId: 'u1', clanId: 'clan1', role: 'DEPUTY' });
    await expect(
      clanService.transferLeadership({ leaderId: 'u1', newLeaderUserId: 'u2' }),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('انتقال به خود رهبر بی‌معنیه', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({ userId: 'u1', clanId: 'clan1', role: 'LEADER' });
    await expect(
      clanService.transferLeadership({ leaderId: 'u1', newLeaderUserId: 'u1' }),
    ).rejects.toThrow(/از قبل رهبر/);
  });

  test('انتقال موفق: هر دو عضو در یک $transaction آپدیت می‌شن', async () => {
    prisma.clanMember.findUnique
      .mockResolvedValueOnce({ userId: 'u1', clanId: 'clan1', role: 'LEADER' })
      .mockResolvedValueOnce({ userId: 'u2', clanId: 'clan1', role: 'MEMBER' });
    prisma.$transaction.mockResolvedValue([
      { userId: 'u2', role: 'LEADER' },
      { userId: 'u1', role: 'MEMBER' },
    ]);

    await clanService.transferLeadership({ leaderId: 'u1', newLeaderUserId: 'u2' });
    expect(prisma.$transaction).toHaveBeenCalled();
  });
});

describe('clan.service — getMyClan', () => {
  test('عضو هیچ کلنی نیست: null برمی‌گردونه', async () => {
    prisma.clanMember.findUnique.mockResolvedValue(null);
    const result = await clanService.getMyClan({ userId: 'u1' });
    expect(result).toBeNull();
  });

  test('کلن فعلی همراه با نقش کاربر برمی‌گرده', async () => {
    prisma.clanMember.findUnique.mockResolvedValue({
      userId: 'u1',
      role: 'DEPUTY',
      clan: { id: 'clan1', name: 'کلن تست' },
    });
    const result = await clanService.getMyClan({ userId: 'u1' });
    expect(result).toEqual({ id: 'clan1', name: 'کلن تست', myRole: 'DEPUTY' });
  });
});
