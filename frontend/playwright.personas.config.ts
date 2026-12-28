import { defineConfig } from '@playwright/test';
import e2e from './playwright.config.ts';

// Set where the browser is provided by the machine rather than by `playwright install`.
const executablePath = process.env.CHROMIUM_PATH;

export default defineConfig({
  testDir: './personas',
  testMatch: '*.shots.ts',
  fullyParallel: true,
  workers: 3,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:5174', launchOptions: { executablePath }, deviceScaleFactor: 2 },
  projects: [
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: 'computer', use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: e2e.webServer,
});
