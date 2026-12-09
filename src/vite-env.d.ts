/// <reference types="vite/client" />

export interface ElectronAPI {
  isElectron: boolean;
  platform: string;
  openUserGuide?: () => Promise<boolean>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export {};
