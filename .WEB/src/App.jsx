import { useEffect } from 'react';
import { Routes, Route, useNavigate } from 'react-router-dom';
import { useAuthStore } from './store/authStore';
import { SocketBridge } from './socket/SocketBridge';
import { FullScreenLoader } from './components/ui';
import { MainTabLayout } from './components/MainTabLayout';

import MenuPage from './pages/MenuPage';
import ShopPage from './pages/ShopPage';
import RankPage from './pages/RankPage';
import SocialPage from './pages/SocialPage';
import ProfilePage from './pages/ProfilePage';
import LinkPhonePage from './pages/LinkPhonePage';
import WalletPage from './pages/WalletPage';
import GemStorePage from './pages/GemStorePage';
import MatchmakingPage from './pages/MatchmakingPage';
import RoomPage from './pages/RoomPage';
import GamePage from './pages/GamePage';
import DirectChatPage from './pages/DirectChatPage';
import ClanChatPage from './pages/ClanChatPage';
import ClanPage from './pages/ClanPage';
import FriendsPage from './pages/FriendsPage';
import DirectMessagesPage from './pages/DirectMessagesPage';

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
        <Route path="/chat/direct/:userId" element={<DirectChatPage />} />
        <Route path="/chat/clan/:clanId" element={<ClanChatPage />} />
        <Route path="/clan" element={<ClanPage />} />
        <Route path="/friends" element={<FriendsPage />} />
        <Route path="/messages" element={<DirectMessagesPage />} />
      </Routes>
    </>
  );
}

export default App;