import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { shopApi, walletApi } from '../api/economy';
import { SHOP_CATEGORIES } from '../utils/domain';
import { Spinner, EmptyState, ErrorBanner } from '../components/ui';
import { Modal } from '../components/Modal';

const CATEGORY_COLORS = {
  CARD_BACK: '#D4A94C',
  TABLE_THEME: '#4ADE80',
  BACKGROUND: '#C084E0',
  AVATAR_FRAME: '#F59E0B',
  AVATAR: '#E4849A',
  USERNAME_COLOR: '#5EC9C9',
  EMOTE: '#F0975A',
  SOUND_EFFECT: '#A78BDD',
  WIN_ANIMATION: '#E0435A',
};

export default function ShopPage() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('STORE');
  const [category, setCategory] = useState(null);
  const [items, setItems] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [isLoadingItems, setIsLoadingItems] = useState(false);
  const [isLoadingInventory, setIsLoadingInventory] = useState(false);
  const [wallet, setWallet] = useState(null);
  const [pendingItemId, setPendingItemId] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  const [insufficientFundsFor, setInsufficientFundsFor] = useState(null);

  useEffect(() => {
    walletApi
      .getMyWallet()
      .then(({ data }) => setWallet(data))
      .catch(() => {});
    loadItems(null);
  }, []);

  function loadItems(cat) {
    setIsLoadingItems(true);
    setErrorMessage(null);
    shopApi
      .listItems(cat)
      .then(({ data }) => setItems(data.items || data || []))
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در دریافت آیتم‌های شاپ'))
      .finally(() => setIsLoadingItems(false));
  }

  function loadInventory() {
    setIsLoadingInventory(true);
    shopApi
      .getInventory()
      .then(({ data }) => setInventory(data.items || data || []))
      .catch((e) => setErrorMessage(e.response?.data?.error || 'خطا در دریافت اقلام شما'))
      .finally(() => setIsLoadingInventory(false));
  }

  function selectCategory(cat) {
    if (cat === category) return;
    setCategory(cat);
    loadItems(cat);
  }

  function selectTab(t) {
    if (t === tab) return;
    setTab(t);
    if (t === 'INVENTORY' && inventory.length === 0) loadInventory();
  }

  async function purchaseItem(item) {
    if (pendingItemId) return;
    setPendingItemId(item.id);
    setErrorMessage(null);
    try {
      const currencyType = item.priceCoin != null ? 'COIN' : 'GEM';
      const { data } = await shopApi.purchase(item.id, currencyType);
      setWallet({ coinBalance: data.coinBalance, gemBalance: data.gemBalance });
      setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, owned: true } : it)));
    } catch (e) {
      const msg = e.response?.data?.error || '';
      if (e.response?.status === 402 || msg.includes('موجودی')) {
        setInsufficientFundsFor(item);
      } else {
        setErrorMessage(msg || 'خطا در خرید آیتم');
      }
    } finally {
      setPendingItemId(null);
    }
  }

  async function activateItem(entry) {
    if (pendingItemId) return;
    setPendingItemId(entry.shopItemId);
    setErrorMessage(null);
    try {
      await shopApi.activate(entry.shopItemId);
      setInventory((prev) =>
        prev.map((it) => {
          if (it.shopItemId === entry.shopItemId) return { ...it, isActive: true };
          if (it.category === entry.category) return { ...it, isActive: false };
          return it;
        }),
      );
    } catch (e) {
      setErrorMessage(e.response?.data?.error || 'خطا در فعال‌سازی آیتم');
    } finally {
      setPendingItemId(null);
    }
  }

  return (
    <div className="min-h-full pb-4">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3">
        <span className="text-gold-gradient px-1 text-lg font-black">شاپ</span>
        <div className="flex-1" />
        {wallet && (
          <button
            onClick={() => navigate('/wallet')}
            className="gold-frame flex items-center gap-2 rounded-xl px-3 py-2"
          >
            <span className="text-gold-300">🪙</span>
            <span className="text-sm text-light-100">{wallet.coinBalance}</span>
            <span className="mr-2 text-suitred">💎</span>
            <span className="text-sm text-light-100">{wallet.gemBalance}</span>
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="mx-5 my-1.5 flex gap-1 rounded-2xl border border-gold-500/10 bg-wine-800/60 p-1">
        <TabChip label="فروشگاه" selected={tab === 'STORE'} onClick={() => selectTab('STORE')} />
        <TabChip label="اقلام من" selected={tab === 'INVENTORY'} onClick={() => selectTab('INVENTORY')} />
      </div>

      {tab === 'STORE' ? (
        <div className="pb-6">
          <div className="flex gap-2 overflow-x-auto px-5 py-2">
            <CategoryChip label="همه" selected={category === null} onClick={() => selectCategory(null)} />
            {Object.entries(SHOP_CATEGORIES).map(([key, label]) => (
              <CategoryChip key={key} label={label} selected={category === key} onClick={() => selectCategory(key)} />
            ))}
          </div>

          {isLoadingItems && items.length === 0 ? (
            <div className="flex justify-center py-16">
              <Spinner size={32} />
            </div>
          ) : items.length === 0 ? (
            <EmptyState icon="🛍️" title="آیتمی در این دسته موجود نیست" />
          ) : (
            <div className="grid grid-cols-2 gap-3 px-5">
              {items.map((item) => (
                <ShopItemCard
                  key={item.id}
                  item={item}
                  isPending={pendingItemId === item.id}
                  onPurchase={() => purchaseItem(item)}
                />
              ))}
            </div>
          )}
          {errorMessage && <ErrorBanner message={errorMessage} className="mx-5 mt-3" />}
        </div>
      ) : (
        <div className="pb-6">
          {isLoadingInventory && inventory.length === 0 ? (
            <div className="flex justify-center py-16">
              <Spinner size={32} />
            </div>
          ) : inventory.length === 0 ? (
            <EmptyState icon="📦" title="هنوز هیچ آیتمی نخریدی" />
          ) : (
            <div className="grid grid-cols-2 gap-3 px-5">
              {inventory.map((entry) => (
                <InventoryItemCard
                  key={entry.inventoryId}
                  entry={entry}
                  isPending={pendingItemId === entry.shopItemId}
                  onActivate={() => activateItem(entry)}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <Modal open={Boolean(insufficientFundsFor)} onClose={() => setInsufficientFundsFor(null)}>
        <div className="text-3xl">💸</div>
        <div className="mt-2 text-lg font-bold text-light-100">موجودی کافی نیست</div>
        <div className="mt-1 text-sm text-light-300">
          برای خرید «{insufficientFundsFor?.name}» موجودی کافی نداری
        </div>
        <div className="mt-5 flex gap-2">
          <button
            onClick={() => setInsufficientFundsFor(null)}
            className="flex-1 rounded-xl bg-white/5 py-2.5 text-light-200"
          >
            بستن
          </button>
          <button
            onClick={() => {
              setInsufficientFundsFor(null);
              navigate('/gem-store');
            }}
            className="flex-1 rounded-xl bg-gold-sheen-soft py-2.5 font-bold text-dark-900"
          >
            خرید الماس
          </button>
        </div>
      </Modal>
    </div>
  );
}

function TabChip({ label, selected, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 rounded-xl py-2.5 text-sm font-semibold transition ${
        selected ? 'bg-gold-sheen-soft text-dark-900' : 'text-light-300'
      }`}
    >
      {label}
    </button>
  );
}

function CategoryChip({ label, selected, onClick }) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 rounded-full px-4 py-2 text-sm transition ${
        selected ? 'bg-gold-sheen-soft text-dark-900 font-semibold' : 'border border-gold-500/10 bg-white/[0.04] text-light-300'
      }`}
    >
      {label}
    </button>
  );
}

function ShopItemCard({ item, isPending, onPurchase }) {
  const color = CATEGORY_COLORS[item.category] || '#D4A94C';
  return (
    <div className="gold-frame relative overflow-hidden rounded-2xl p-3.5">
      <div className="pointer-events-none absolute -right-6 -top-6 h-16 w-16 rounded-full bg-gold-400/10 blur-xl" />
      <div
        className="relative flex aspect-[1.3] items-center justify-center overflow-hidden rounded-xl border border-white/5"
        style={{ background: `linear-gradient(135deg, ${color}4D, ${color}14)` }}
      >
        <span className="text-4xl drop-shadow" style={{ color }}>
          🎨
        </span>
        {item.owned && (
          <div className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-accentgreen-400 text-xs text-white">
            ✓
          </div>
        )}
      </div>
      <div className="mt-2.5 truncate font-semibold text-light-100">{item.name}</div>
      <div className="text-xs text-light-300">{SHOP_CATEGORIES[item.category] || item.category}</div>
      <div className="mt-2.5">
        {item.owned ? (
          <div className="rounded-lg bg-white/5 py-2 text-center text-sm text-light-300">خریداری‌شده</div>
        ) : isPending ? (
          <div className="flex justify-center py-2">
            <Spinner size={18} />
          </div>
        ) : (
          <button
            onClick={onPurchase}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-sm font-bold"
            style={{
              backgroundColor: item.priceCoin != null ? 'rgba(212,169,76,0.18)' : 'rgba(192,67,90,0.18)',
              color: item.priceCoin != null ? '#EBD08C' : '#E4849A',
            }}
          >
            <span>{item.priceCoin != null ? '🪙' : '💎'}</span>
            {item.priceCoin ?? item.priceGem ?? 0}
          </button>
        )}
      </div>
    </div>
  );
}

function InventoryItemCard({ entry, isPending, onActivate }) {
  return (
    <div className={`rounded-2xl p-3.5 ${entry.isActive ? 'border border-accentgreen-400/25 bg-accentgreen-400/10' : 'gold-frame'}`}>
      <div className="flex aspect-[1.3] items-center justify-center rounded-xl bg-white/5">
        <span className="text-4xl">🎨</span>
      </div>
      <div className="mt-2.5 truncate font-semibold text-light-100">{entry.name}</div>
      <div className="text-xs text-light-300">{SHOP_CATEGORIES[entry.category] || entry.category}</div>
      <div className="mt-2.5">
        {entry.isActive ? (
          <div className="rounded-lg bg-accentgreen-400/15 py-2 text-center text-sm text-accentgreen-400">فعال</div>
        ) : isPending ? (
          <div className="flex justify-center py-2">
            <Spinner size={18} />
          </div>
        ) : (
          <button onClick={onActivate} className="w-full rounded-lg bg-gold-500/18 py-2 text-sm font-bold text-gold-300">
            فعال‌سازی
          </button>
        )}
      </div>
    </div>
  );
}