import { useEffect, lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import { SocketBridge } from './socket/SocketBridge';
import { FullScreenLoader } from './components/ui';
import { MainTabLayout } from './components/MainTabLayout';

// فاز ۱۴ - قبلاً همه‌ی ۱۶ صفحه بالای فایل import می‌شدن (نه lazy)، یعنی هر
// کاربر - حتی کسی که فقط منو رو باز می‌کنه - کل JS بازی/کلن/کیف‌پول/چت رو تو
// همون باندل اولیه دانلود می‌کرد. با jsx و 21 اسکرین این بخش قابل‌توجهی از
// حجم اولیه بود. اینجا هیچ کتابخانه‌ی سنگین سوم‌شخصی (چارت، انیمیشن و...) پیدا
// نشد - تنها اهرم واقعی برای حجم باندل همین code-splitting در سطح route بود.
//
// گروه‌بندی lazy() ها بر اساس این‌که کاربر معمولاً کدوم‌ها رو با هم لازم داره:
// صفحات تب اصلی (منو/فروشگاه/رتبه/اجتماعی/پروفایل) با MainTabLayout با هم
// باز می‌شن، پس گروه‌بندی جدا لازم نیست - هرکدوم route جدا و chunk جدا می‌شن.
const MenuPage = lazy(() => import('./pages/MenuPage'));
const ShopPage = lazy(() => import('./pages/ShopPage'));
const RankPage = lazy(() => import('./pages/RankPage'));
const SocialPage = lazy(() => import('./pages/SocialPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const LinkPhonePage = lazy(() => import('./pages/LinkPhonePage'));
const WalletPage = lazy(() => import('./pages/WalletPage'));
const GemStorePage = lazy(() => import('./pages/GemStorePage'));
const MatchmakingPage = lazy(() => import('./pages/MatchmakingPage'));
const RoomPage = lazy(() => import('./pages/RoomPage'));
const GamePage = lazy(() => import('./pages/GamePage'));
const TutorialPage = lazy(() => import('./pages/TutorialPage'));
const DirectChatPage = lazy(() => import('./pages/DirectChatPage'));
const ClanChatPage = lazy(() => import('./pages/ClanChatPage'));
const ClanPage = lazy(() => import('./pages/ClanPage'));
const FriendsPage = lazy(() => import('./pages/FriendsPage'));
const DirectMessagesPage = lazy(() => import('./pages/DirectMessagesPage'));

function App() {
  const { isReady, bootstrap } = useAuthStore();

  useEffect(() => {
    // React StrictMode این effect رو در dev دوبار پشت‌سرهم اجرا می‌کنه. بدون گارد،
    // bootstrap() دوبار صدا زده می‌شد و در حالت مهمان (بدون توکن قبلی) باعث دو بار
    // guestLogin زدن می‌شد - یعنی دو یوزر متفاوت ساخته می‌شد و توکن/یوزرنیم دومی
    // روی اولی می‌نشست (همون چیزی که باعث عوض شدن یوزرنیم بین رفرش‌ها می‌شد).
    if (useAuthStore.getState().isReady || useAuthStore.getState().isLoading) return;
    bootstrap();
  }, [bootstrap]);

  if (!isReady) {
    return <FullScreenLoader />;
  }

  return (
    <>
      <SocketBridge />
      <Suspense fallback={<FullScreenLoader />}>
        <Routes>
          <Route element={<MainTabLayout />}>
            <Route path="/" element={<MenuPage />} />
            <Route path="/shop" element={<ShopPage />} />
            <Route path="/rank" element={<RankPage />} />
            <Route path="/social" element={<SocialPage />} />
            <Route path="/profile" element={<ProfilePage />} />
          </Route>

          <Route path="/link-phone" element={<LinkPhonePage />} />
          <Route path="/wallet" element={<WalletPage />} />
          <Route path="/gem-store" element={<GemStorePage />} />
          <Route path="/matchmaking/:queueType" element={<MatchmakingPage />} />
          <Route path="/room/:roomId" element={<RoomPage />} />
          <Route path="/game/:roomId" element={<GamePage />} />
          <Route path="/tutorial" element={<TutorialPage />} />
          <Route path="/chat/direct/:userId" element={<DirectChatPage />} />
          <Route path="/chat/clan/:clanId" element={<ClanChatPage />} />
          <Route path="/clan" element={<ClanPage />} />
          <Route path="/friends" element={<FriendsPage />} />
          <Route path="/messages" element={<DirectMessagesPage />} />
        </Routes>
      </Suspense>
    </>
  );
}

export default App;