import type { ChiimusikAPI } from '../../preload/preload';

declare global {
  interface Window {
    chiimusik: ChiimusikAPI;
  }
}

export {};
