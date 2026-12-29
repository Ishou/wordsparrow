import { defineConfig } from '@playwright/test';
import personas from './playwright.personas.config.ts';

export default defineConfig({ ...personas, testDir: './og', projects: undefined });
