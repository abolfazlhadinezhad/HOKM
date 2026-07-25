import { create } from 'zustand';

export const useRoomStore = create((set) => ({
  roomState: null,
  gameStarted: false,

  setRoomState: (roomState) =>
    set((s) => ({
      roomState,
      // اگه room قبلی با این یکی فرق داره، gameStarted رو ریست کن
      gameStarted: roomState && s.roomState?.roomId === roomState.roomId ? s.gameStarted : false,
    })),
  setGameStarted: (started) => set({ gameStarted: started }),
  reset: () => set({ roomState: null, gameStarted: false }),
}));
