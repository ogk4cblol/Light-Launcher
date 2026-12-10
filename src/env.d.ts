/// <reference types="vite/client" />
import type { LightLauncherApi } from '../electron/preload';

declare global {
  interface Window {
    lightLauncher: LightLauncherApi;
  }
}
