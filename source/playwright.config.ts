import { defineConfig } from '@playwright/test';

// Set SITE_URL to run the same tests against the published site.
const site = process.env.SITE_URL;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  use: { baseURL: site ?? 'http://localhost:4173/single-case-graphs/' },
  webServer: site
    ? undefined
    : {
        command: 'npx vite preview --base /single-case-graphs/ --port 4173 --strictPort',
        url: 'http://localhost:4173/single-case-graphs/',
      },
});
