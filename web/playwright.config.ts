import { defineConfig } from "@playwright/test";

// Runs against the production build with a fake mic/camera and a mocked API.
export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  fullyParallel: true,
  workers: 3,
  use: {
    baseURL: "http://localhost:4199",
    viewport: { width: 1280, height: 900 },
    permissions: ["microphone", "camera"],
    serviceWorkers: "block",
    launchOptions: {
      args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream", "--enable-unsafe-swiftshader"],
    },
  },
  webServer: {
    env: { VITE_MAIL_LOGIN: "on" },
    command: "npm run build && npx vite preview --port 4199 --strictPort",
    url: "http://localhost:4199",
    timeout: 90_000,
  },
});
