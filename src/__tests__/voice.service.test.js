// تست‌های unit برای voice.service.js (فاز ۱۲ - ویس‌چت)
// این سرویس کاملاً in-memory هست (بدون Prisma/Redis)، پس نیازی به mock
// وابستگی خارجی نیست - فقط باید مطمئن بشیم state بین تست‌ها درست ری‌ست می‌شه.

const voiceService = require('../services/voice.service');

// چون voiceRooms در سطح ماژول نگه‌داری می‌شه (نه یک instance قابل‌ساخت)، بین
// تست‌ها با leaveVoice دستی هر چیزی که join شده رو پاک می‌کنیم تا تست‌ها از
// هم مستقل بمونن.
afterEach(() => {
  voiceService.clearVoiceRoom('room-1');
  voiceService.clearVoiceRoom('room-2');
});

describe('voice.service — joinVoice', () => {
  test('بازیکن اول رو به کانال خالی اضافه می‌کنه', () => {
    const participants = voiceService.joinVoice({ roomId: 'room-1', userId: 'u1', seat: 0 });
    expect(participants).toEqual([{ userId: 'u1', seat: 0, muted: false, speaking: false }]);
  });

  test('چند بازیکن می‌تونن به یک کانال join کنن', () => {
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u1', seat: 0 });
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u2', seat: 1 });
    const participants = voiceService.listParticipants('room-1');

    expect(participants).toHaveLength(2);
    expect(participants.map((p) => p.userId).sort()).toEqual(['u1', 'u2']);
  });

  test('join دوباره‌ی همون کاربر، seat رو به‌روز می‌کنه ولی وضعیت muted قبلی رو حفظ می‌کنه', () => {
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u1', seat: 0 });
    voiceService.setMuted({ roomId: 'room-1', userId: 'u1', muted: true });

    // بازیکن reconnect می‌کنه و دوباره voice:join می‌زنه (مثلاً با seat جدید بعد از rotate)
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u1', seat: 2 });
    const participants = voiceService.listParticipants('room-1');

    expect(participants).toEqual([{ userId: 'u1', seat: 2, muted: true, speaking: false }]);
  });

  test('کانال‌های room های مختلف از هم مستقلن', () => {
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u1', seat: 0 });
    voiceService.joinVoice({ roomId: 'room-2', userId: 'u2', seat: 0 });

    expect(voiceService.listParticipants('room-1').map((p) => p.userId)).toEqual(['u1']);
    expect(voiceService.listParticipants('room-2').map((p) => p.userId)).toEqual(['u2']);
  });
});

describe('voice.service — leaveVoice', () => {
  test('بازیکن موجود رو حذف می‌کنه و true برمی‌گردونه', () => {
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u1', seat: 0 });
    const result = voiceService.leaveVoice({ roomId: 'room-1', userId: 'u1' });

    expect(result).toBe(true);
    expect(voiceService.listParticipants('room-1')).toEqual([]);
  });

  test('برای بازیکنی که اصلاً عضو نبوده false برمی‌گردونه', () => {
    const result = voiceService.leaveVoice({ roomId: 'room-1', userId: 'ghost' });
    expect(result).toBe(false);
  });

  test('برای room ای که اصلاً وجود نداره false برمی‌گردونه', () => {
    const result = voiceService.leaveVoice({ roomId: 'nonexistent-room', userId: 'u1' });
    expect(result).toBe(false);
  });

  test('وقتی آخرین عضو خارج می‌شه، کانال کلاً پاک می‌شه (نه فقط خالی می‌مونه)', () => {
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u1', seat: 0 });
    voiceService.leaveVoice({ roomId: 'room-1', userId: 'u1' });

    expect(voiceService.isInVoice({ roomId: 'room-1', userId: 'u1' })).toBe(false);
    // یک join جدید بعد از خالی‌شدن کامل باید بدون خطا و با state تازه کار کنه
    const participants = voiceService.joinVoice({ roomId: 'room-1', userId: 'u2', seat: 1 });
    expect(participants).toEqual([{ userId: 'u2', seat: 1, muted: false, speaking: false }]);
  });
});

describe('voice.service — clearVoiceRoom', () => {
  test('همه‌ی اعضای یک room رو یک‌جا پاک می‌کنه', () => {
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u1', seat: 0 });
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u2', seat: 1 });

    voiceService.clearVoiceRoom('room-1');

    expect(voiceService.listParticipants('room-1')).toEqual([]);
  });

  test('روی room ای که وجود نداره خطا نمی‌ده', () => {
    expect(() => voiceService.clearVoiceRoom('does-not-exist')).not.toThrow();
  });
});

describe('voice.service — isInVoice', () => {
  test('برای عضو فعلی true برمی‌گردونه', () => {
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u1', seat: 0 });
    expect(voiceService.isInVoice({ roomId: 'room-1', userId: 'u1' })).toBe(true);
  });

  test('برای غیرعضو یا room ناموجود false برمی‌گردونه', () => {
    expect(voiceService.isInVoice({ roomId: 'room-1', userId: 'u1' })).toBe(false);
    expect(voiceService.isInVoice({ roomId: 'nonexistent-room', userId: 'u1' })).toBe(false);
  });
});

describe('voice.service — setMuted', () => {
  test('وضعیت میوت رو تغییر می‌ده و true برمی‌گردونه', () => {
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u1', seat: 0 });
    const ok = voiceService.setMuted({ roomId: 'room-1', userId: 'u1', muted: true });

    expect(ok).toBe(true);
    expect(voiceService.listParticipants('room-1')[0].muted).toBe(true);
  });

  test('برای بازیکنی که عضو کانال نیست false برمی‌گردونه', () => {
    const ok = voiceService.setMuted({ roomId: 'room-1', userId: 'ghost', muted: true });
    expect(ok).toBe(false);
  });

  test('میوت‌کردن، نشانگر speaking رو هم خاموش می‌کنه', () => {
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u1', seat: 0 });
    voiceService.setSpeaking({ roomId: 'room-1', userId: 'u1', speaking: true });
    expect(voiceService.listParticipants('room-1')[0].speaking).toBe(true);

    voiceService.setMuted({ roomId: 'room-1', userId: 'u1', muted: true });
    expect(voiceService.listParticipants('room-1')[0].speaking).toBe(false);
  });

  test('مقدار غیر boolean رو به boolean تبدیل می‌کنه', () => {
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u1', seat: 0 });
    voiceService.setMuted({ roomId: 'room-1', userId: 'u1', muted: 'yes' });
    expect(voiceService.listParticipants('room-1')[0].muted).toBe(true);
  });
});

describe('voice.service — setSpeaking', () => {
  test('نشانگر صحبت‌کردن رو روشن/خاموش می‌کنه', () => {
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u1', seat: 0 });

    voiceService.setSpeaking({ roomId: 'room-1', userId: 'u1', speaking: true });
    expect(voiceService.listParticipants('room-1')[0].speaking).toBe(true);

    voiceService.setSpeaking({ roomId: 'room-1', userId: 'u1', speaking: false });
    expect(voiceService.listParticipants('room-1')[0].speaking).toBe(false);
  });

  test('بازیکن میوت‌شده نمی‌تونه speaking=true بشه', () => {
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u1', seat: 0 });
    voiceService.setMuted({ roomId: 'room-1', userId: 'u1', muted: true });

    const ok = voiceService.setSpeaking({ roomId: 'room-1', userId: 'u1', speaking: true });

    expect(ok).toBe(true); // خودِ عملیات موفقه، فقط نتیجه‌ی نهایی همیشه false می‌مونه
    expect(voiceService.listParticipants('room-1')[0].speaking).toBe(false);
  });

  test('برای بازیکنی که عضو کانال نیست false برمی‌گردونه', () => {
    const ok = voiceService.setSpeaking({ roomId: 'room-1', userId: 'ghost', speaking: true });
    expect(ok).toBe(false);
  });
});

describe('voice.service — listParticipants', () => {
  test('برای room ای بدون هیچ عضوی آرایه‌ی خالی برمی‌گردونه', () => {
    expect(voiceService.listParticipants('nonexistent-room')).toEqual([]);
  });

  test('shape خروجی شامل دقیقاً userId/seat/muted/speaking هست', () => {
    voiceService.joinVoice({ roomId: 'room-1', userId: 'u1', seat: 3 });
    expect(voiceService.listParticipants('room-1')).toEqual([
      { userId: 'u1', seat: 3, muted: false, speaking: false },
    ]);
  });
});

describe('voice.service — getIceServers', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  test('همیشه شامل STUN عمومی گوگل هست، حتی بدون تنظیم TURN', () => {
    delete process.env.TURN_SERVER_URL;
    const servers = voiceService.getIceServers();

    expect(servers).toHaveLength(1);
    expect(servers[0].urls).toContain('stun:stun.l.google.com:19302');
  });

  test('وقتی TURN_SERVER_URL تنظیم شده باشه، به لیست اضافه می‌شه', () => {
    process.env.TURN_SERVER_URL = 'turn:turn.example.com:3478';
    process.env.TURN_SERVER_USERNAME = 'user1';
    process.env.TURN_SERVER_CREDENTIAL = 'secret1';

    const servers = voiceService.getIceServers();

    expect(servers).toHaveLength(2);
    expect(servers[1]).toEqual({
      urls: ['turn:turn.example.com:3478'],
      username: 'user1',
      credential: 'secret1',
    });
  });

  test('چند آدرس TURN جدا شده با کاما رو به آرایه تبدیل می‌کنه', () => {
    process.env.TURN_SERVER_URL = 'turn:a.example.com:3478, turns:a.example.com:5349';

    const servers = voiceService.getIceServers();

    expect(servers[1].urls).toEqual(['turn:a.example.com:3478', 'turns:a.example.com:5349']);
  });
});
