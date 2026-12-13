import { create } from 'zustand';
import { persist } from 'zustand/middleware';


const STORAGE_KEY = 'app-module-autosearch';

export type AutoSearchMode = 'off' | 'auto' | 'always';

interface AutoSearchStore {
  autoSearchMode: AutoSearchMode;
  setAutoSearchMode: (mode: AutoSearchMode) => void;
}

export const useAutoSearchStore = create<AutoSearchStore>()(
  persist(
    (set) => ({
      autoSearchMode: 'off',
      setAutoSearchMode: (autoSearchMode) => set({ autoSearchMode }),
    }),
    { name: STORAGE_KEY },
  ),
);


// The old store also held a provider credential. Discard it even if the preference is malformed.
function migrateAutoSearchMode() {
  try {
    const legacyKey = 'app-module-jina';
    const previous = window.localStorage.getItem(legacyKey);
    if (previous === null) return;
    window.localStorage.removeItem(legacyKey);
    if (window.localStorage.getItem(STORAGE_KEY) !== null) return;

    const { state, version } = JSON.parse(previous);
    const mode = version === 0 ? (state?.autoSearchEnabled === true ? 'always' : 'off') : state?.autoSearchMode;
    if (mode === 'auto' || mode === 'always')
      useAutoSearchStore.getState().setAutoSearchMode(mode);
  } catch {
    // Storage may be blocked or the old record unreadable. Keep the current mode.
  }
}

if (typeof window !== 'undefined')
  migrateAutoSearchMode();
