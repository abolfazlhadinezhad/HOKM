# Current Web and Android feature parity

“Same features” means the Android app exposes the same current product workflows while keeping native navigation. It does not require Android to copy the browser URL scheme. This inventory compares the 17 routed Web pages in `.WEB/src/App.jsx` with Android navigation and screens. Screen/source presence is not proof of runtime acceptance; the Android SDK is not configured in this checkout, so the app could not be compiled or exercised.

| Web workflow | Android entry point | Status |
|---|---|---|
| Home, casual/ranked/private/bot Hokm, invitation-code join | Game tab → `MenuScreen` | Source counterpart exists; live socket match unverified |
| Shop and inventory | Shop tab → `ShopScreen` | Source counterpart exists; live purchase/activation unverified |
| Rank and leaderboards | Rank tab → `RankScreen` | Source counterpart exists; live API unverified |
| Friends, clan, direct messages, direct chat, clan chat | Social tab → `SocialScreen`, `FriendsScreen`, `ClanScreen`, chat screens | Source workflows exist; native Back and correct direct-chat return history fixed in this change |
| Profile and logout | Profile tab → `ProfileScreen` | Source counterpart exists; live session renewal unverified |
| Phone linking and OTP | Profile → link phone → OTP | Source counterpart exists; SMS provider is not configured |
| Wallet, transaction history, daily reward | Profile/Shop → `WalletScreen` | Source counterpart exists; live API unverified |
| Gem store and payment | Wallet → gem store → payment WebView | Source counterpart exists; sandbox payment unverified |
| Matchmaking, room, game table, tutorial | Game tab → native matchmaking, room, game, tutorial screens | Source counterparts exist; complete-match and reconnect behavior unverified |
| Voice chat | Private room/game → `VoiceChatBar` | Source counterpart exists; real-device audio unverified |

The Web API wrappers and Android Retrofit interfaces cover the same auth, chat, clan, economy, friend, and rank endpoint groups. Android previously attached an access token but had no automatic 401 refresh path, unlike `.WEB/src/api/client.js`. This change adds an OkHttp authenticator that serializes refreshes, retries the original request once, and clears a rejected session; focused unit tests cover refresh, concurrent retries, unauthenticated requests, refresh-endpoint loops, and refresh failure. Social navigation now saves its current destination and system Back returns to the same source page as browser history; unit tests cover that return path. Android tests are authored but cannot run until a valid SDK is installed and `android/local.properties` is corrected locally.

The current Web app contains only four-player Hokm. No additional game appears in Web navigation, so those titles are not counted as Web/Android parity gaps; they remain unimplemented on both clients as tracked in `audit-2026-11-28.md`.

## Remaining parity verification

- Build Android debug and release, and run the added authenticator tests.
- Run the same auth renewal, social/chat navigation, payment sandbox, and full Hokm lifecycle scenarios against the same staging backend from both clients.
- Compare representative Web and Android screens for behavior/content while retaining platform-native layout and navigation.
