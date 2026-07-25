import { create } from 'zustand';

export const useGameStore = create((set) => ({
  gameState: null,
  lastTrickResult: null,
  lastRoundOver: null,
  lastMatchOver: null,

  setGameState: (gameState) =>
    set((s) => {
      if (!gameState) return { gameState: null };
      // خوش‌بینانه: کارتی که با game:card_played رسیده رو تا رسیدن game:state واقعی نگه دار
      return { gameState };
    }),

  applyOptimisticCard: (seat, card) =>
    set((s) => {
      if (!s.gameState) return {};
      if (s.gameState.currentTrick.some((t) => t.seat === seat)) return {};
      return {
        gameState: {
          ...s.gameState,
          currentTrick: [...s.gameState.currentTrick, { seat, card }],
        },
      };
    }),

  setTrickResult: (result) => set({ lastTrickResult: result }),
  setRoundOver: (result) => set({ lastRoundOver: result }),
  setMatchOver: (result) => set({ lastMatchOver: result }),
  clearRoundOver: () => set({ lastRoundOver: null }),
  clearMatchOver: () => set({ lastMatchOver: null }),
  reset: () => set({ gameState: null, lastTrickResult: null, lastRoundOver: null, lastMatchOver: null }),
}));
