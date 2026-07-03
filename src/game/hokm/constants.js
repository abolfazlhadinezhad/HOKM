// ثابت‌های بازی حکم - خال‌ها، درجه‌ها، ترتیب قدرت کارت‌ها

const SUITS = ['SPADES', 'HEARTS', 'DIAMONDS', 'CLUBS']; // پیک، دل، خشت، گشنیز

const SUIT_LABELS_FA = {
  SPADES: 'پیک',
  HEARTS: 'دل',
  DIAMONDS: 'خشت',
  CLUBS: 'گشنیز',
};

// ترتیب از کم‌قدرت به پرقدرت - index بزرگ‌تر یعنی کارت قوی‌تر
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

const RANK_LABELS_FA = {
  '2': '۲',
  '3': '۳',
  '4': '۴',
  '5': '۵',
  '6': '۶',
  '7': '۷',
  '8': '۸',
  '9': '۹',
  '10': '۱۰',
  J: 'سرباز',
  Q: 'بی‌بی',
  K: 'شاه',
  A: 'آس',
};

const RANK_POWER = RANKS.reduce((map, rank, index) => {
  map[rank] = index;
  return map;
}, {});

const PLAYERS_COUNT = 4;
const CARDS_PER_PLAYER = 13;
const TRICKS_PER_ROUND = 13;
const TRICKS_TO_WIN_ROUND = 7; // در حکم استاندارد، اولین تیمی که ۷ دست ببره اون دور رو می‌بره

// موقعیت روی میز: seat 0 و 2 یک تیم، seat 1 و 3 تیم دیگه (نشستن روبه‌رو)
const TEAM_OF_SEAT = { 0: 0, 1: 1, 2: 0, 3: 1 };

module.exports = {
  SUITS,
  SUIT_LABELS_FA,
  RANKS,
  RANK_LABELS_FA,
  RANK_POWER,
  PLAYERS_COUNT,
  CARDS_PER_PLAYER,
  TRICKS_PER_ROUND,
  TRICKS_TO_WIN_ROUND,
  TEAM_OF_SEAT,
};