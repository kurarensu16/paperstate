/// <reference types="vite/client" />

interface PaperstateDesktopBridge {
  isDesktop: boolean;
  pickFolder: () => Promise<string | null>;
  openDataFolder?: () => Promise<boolean>;
}

interface Window {
  paperstateDesktop?: PaperstateDesktopBridge;
}
