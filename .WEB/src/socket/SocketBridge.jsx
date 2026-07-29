import { useEffect } from 'react';
import { socketBus } from './socketManager';
import { useRoomStore } from '../store/roomStore';
import { useGameStore } from '../store/gameStore';
import { useTutorialStore } from '../store/tutorialStore';

/**
 * کامپوننتی بدون UI که رویدادهای خام سوکت رو به state مرکزی (zustand) وصل
 * می‌کنه. یک‌بار در ریشه‌ی اپ mount می‌شه؛ معادل نقشی که خودِ SocketManager
 * (با StateFlow های داخلی‌ش) سمت اندروید بازی می‌کنه.
 */
export function SocketBridge() {
  useEffect(() => {
    const offRoom = socketBus.on('room:state', (state) => useRoomStore.getState().setRoomState(state));
    const offGameStarted = socketBus.on('game:started', (started) => useRoomStore.getState().setGameStarted(started));
    const offGameState = socketBus.on('game:state', (state) => useGameStore.getState().setGameState(state));
    const offCardPlayed = socketBus.on('game:card_played', (data) => {
      if (data?.seat >= 0 && data?.card) {
        useGameStore.getState().applyOptimisticCard(data.seat, data.card);
      }
    });
    const offTrickResult = socketBus.on('game:trick_result', (r) => useGameStore.getState().setTrickResult(r));
    const offRoundOver = socketBus.on('game:round_over', (r) => useGameStore.getState().setRoundOver(r));
    const offMatchOver = socketBus.on('game:match_over', (r) => useGameStore.getState().setMatchOver(r));
    const offRoomClosed = socketBus.on('room:closed', () => {
      useRoomStore.getState().reset();
      useGameStore.getState().reset();
    });

    // فاز ۱۵ - آموزش. یک session جدا و ساده‌ست، پس فقط دو رویداد لازمه.
    const offTutorialState = socketBus.on('tutorial:state', (state) =>
      useTutorialStore.getState().setTutorialState(state),
    );
    const offTutorialCardPlayed = socketBus.on('tutorial:card_played', (data) => {
      if (data?.seat >= 0 && data?.card) {
        useTutorialStore.getState().applyOptimisticCard(data.seat, data.card);
      }
    });

    return () => {
      offRoom();
      offGameStarted();
      offGameState();
      offCardPlayed();
      offTrickResult();
      offRoundOver();
      offMatchOver();
      offRoomClosed();
      offTutorialState();
      offTutorialCardPlayed();
    };
  }, []);

  return null;
}
