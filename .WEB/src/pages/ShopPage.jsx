import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { shopApi, walletApi } from '../api/economy';
import { SHOP_CATEGORIES } from '../utils/domain';
import { Spinner, EmptyState, ErrorBanner } from '../components/ui';
import { Modal } from '../components/Modal';

const CATEGORY_COLORS = {
  CARD_BACK: '#3B82F6',
  TABLE_THEME: '#22C55E',
  BACKGROUND: '#A855F7',
  AVATAR_FRAME: '#F59E0B',
  AVATAR: '#EC4899',
  USERNAME_COLOR: '#06B6D4',
  EMOTE: '#F97316',
  SOUND_EFFECT: '#8B5CF6',
  WIN_ANIMATION: '#EF4444',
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
    <div className="min-h-full bg-gradient-to-b from-dark-900 to-dark-800">
      {/* Header */}
      <div className="flex items-center gap-2 px-2 py-2">
        <span className="px-2 text-lg font-bold text-light-100">شاپ</span>
        <div className="flex-1" />
        {wallet && (
          <button
            onClick={() => navigate('/wallet')}
            className="flex items-center gap-2 rounded-xl bg-white/[0.06] px-3 py-2"
          >
            <span className="text-accentyellow-400">🪙</span>
            <span className="text-sm text-light-100">{wallet.coinBalance}</span>
            <span className="mr-2 text-blue-500">💎</span>
            <span className="text-sm text-light-100">{wallet.gemBalance}</span>
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="mx-5 my-1.5 flex gap-1 rounded-2xl bg-white/[0.04] p-1">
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
            className="flex-1 rounded-xl bg-blue-600 py-2.5 text-white"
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
      className={`flex-1 rounded-xl py-2.5 text-sm font-semibold ${
        selected ? 'bg-blue-500 text-white' : 'text-light-300'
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
      className={`shrink-0 rounded-full px-4 py-2 text-sm ${
        selected ? 'bg-blue-500 text-white' : 'bg-white/[0.06] text-light-300'
      }`}
    >
      {label}
    </button>
  );
}

function ShopItemCard({ item, isPending, onPurchase }) {
  const color = CATEGORY_COLORS[item.category] || '#3B82F6';
  return (
    <div className="rounded-2xl bg-white/[0.04] p-3.5">
      <div
        className="relative flex aspect-[1.3] items-center justify-center rounded-xl"
        style={{ background: `linear-gradient(135deg, ${color}59, ${color}1F)` }}
      >
        <span className="text-4xl" style={{ color }}>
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
              backgroundColor: item.priceCoin != null ? 'rgba(250,204,21,0.18)' : 'rgba(59,130,246,0.18)',
              color: item.priceCoin != null ? '#FACC15' : '#3B82F6',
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
    <div className={`rounded-2xl p-3.5 ${entry.isActive ? 'bg-accentgreen-400/10' : 'bg-white/[0.04]'}`}>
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
          <button onClick={onActivate} className="w-full rounded-lg bg-blue-500/18 py-2 text-sm font-bold text-blue-400">
            فعال‌سازی
          </button>
        )}
      </div>
    </div>
  );
}
