import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Preferences } from '@capacitor/preferences';
import { configureHost } from '../game/src/platform.js';

if (Capacitor.isNativePlatform()) {
  configureHost({
    read: async (key) => (await Preferences.get({ key })).value,
    write: (key, value) => Preferences.set({ key, value }),
    onActive: (callback) =>
      App.addListener('appStateChange', ({ isActive }) => callback(isActive)),
    onBack(callback) {
      if (Capacitor.getPlatform() === 'android') {
        App.addListener('backButton', () => {
          if (!callback()) App.minimizeApp();
        });
      }
    },
  });
}
await import('../game/src/app.js');
