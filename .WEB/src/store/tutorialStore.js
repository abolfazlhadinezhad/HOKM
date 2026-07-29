import { create } from 'zustand';

export const useTutorialStore = create((set) => ({
  tutorialState: null, // خروجی toTutorialGameState(raw) - شکل مشابه gameState + فیلد tutorial

  setTutorialState: (tutorialState) => set({ tutorialState }),

  applyOptimisticCard: (seat, card) =>
    set((s) => {
      if (!s.tutorialState) return {};
      if (s.tutorialState.currentTrick.some((t) => t.seat === seat)) return {};
      return {
        tutorialState: {
          ...s.tutorialState,
          currentTrick: [...s.tutorialState.currentTrick, { seat, card }],
        },
      };
    }),

  reset: () => set({ tutorialState: null }),
}));
