import { expect, test, type Page } from "@playwright/test";

const HERO = "我喜欢学中文";

interface Options {
  /** Browser ASR transcript; "" = no-speech error, null = engine never answers. */
  heard: string | null;
  confidence?: number;
  whisper?: string;
  micDelayMs?: number;
  micDenied?: boolean;
}

type Call = { path: string; body: Record<string, unknown> };

async function open(page: Page, o: Options): Promise<Call[]> {
  const calls: Call[] = [];
  await page.addInitScript((o) => {
    const w = window as unknown as Record<string, unknown>;
    const streams: MediaStream[] = [];
    w.__liveMics = () => streams.filter((s) => s.getTracks()[0].readyState === "live").length;
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      if (o.micDenied) throw new DOMException("denied", "NotAllowedError");
      if (o.micDelayMs) await new Promise((r) => setTimeout(r, o.micDelayMs));
      const s = await real(c);
      if (c?.audio) streams.push(s);
      return s;
    };
    w.SpeechRecognition = w.webkitSpeechRecognition = class {
      onresult?: (e: unknown) => void;
      onerror?: (e: unknown) => void;
      start() {
        if (o.heard === null) return;
        setTimeout(() => {
          if (o.heard === "") this.onerror?.({ error: "no-speech" });
          else this.onresult?.({ results: [[{ transcript: o.heard, confidence: o.confidence ?? 0.92 }]] });
        }, 300);
      }
      stop() {}
      abort() {}
    };
  }, o);
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost") return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const path = url.pathname.slice(5);
    let body = {};
    try {
      body = route.request().postDataJSON();
    } catch {
      /* multipart */
    }
    calls.push({ path, body });
    const reply: Record<string, unknown> = {
      asr: { transcript: o.whisper ?? "", source: "huggingface" },
      clone: { voiceId: "LiveVoice0000000", voiceToken: "TOKEN", source: "elevenlabs" },
      synth: { audioBase64: "", source: "prerendered" },
      explain: { explanation: "Because.", tip: "Do this.", source: "openai" },
      translate: {
        hanzi: "今天天气很好",
        source: "openai",
      },
    };
    return route.fulfill({ json: reply[path] ?? { ok: true } });
  });
  await page.goto("/");
  return calls;
}

const mic = (page: Page) => page.getByLabel("Start recording");
const liveMics = (page: Page) =>
  page.evaluate(() => (window as unknown as { __liveMics: () => number }).__liveMics());

async function useDemoVoice(page: Page) {
  await page.getByLabel("Capture reference first").click();
  await page.getByText("Skip and use a stock voice").click();
  await expect(mic(page)).toBeVisible();
}

async function record(page: Page) {
  await mic(page).click({ force: true }); // it "breathes", so it is never stable
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: /stop/i }).first().click();
}

async function goToReport(page: Page) {
  await page.keyboard.press("Enter");
  await expect(page.getByText("IN MANDARIN.")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Skip mirror")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Practice readout, not an assessment")).toBeVisible();
}

async function pickCustomSentence(page: Page) {
  await page.getByRole("button", { name: /custom|library|your own|sentence/i }).first().click();
  const box = page.locator("textarea");
  if (!(await box.isVisible().catch(() => false))) {
    await page.getByText(/new custom/i).first().click();
  }
  await box.fill("Bugun havo yaxshi");
  await page.getByRole("button", { name: /translate/i }).last().click();
  const accept = page.getByText(/use this sentence/i);
  await accept.click();
  await expect(accept).toBeHidden(); // the backdrop swallows clicks while it fades
}

const row = (page: Page, note: string) =>
  page.getByText(note, { exact: true }).locator("xpath=../..").innerText();

test("a perfect attempt is not given an error", async ({ page }) => {
  const calls = await open(page, { heard: HERO });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("NO MISMATCH")).toBeVisible();
  await expect(page.getByText("AI Tutor", { exact: false })).toHaveCount(0);
  expect(calls.some((c) => c.path === "explain")).toBe(false);
});

test("a wrong tone is reported as a tone", async ({ page }) => {
  const calls = await open(page, { heard: "我喜欢雪中文" });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("Tone mismatch")).toBeVisible();
  await expect(page.getByText("Expected 学 (xué), heard 雪 (xuě).")).toBeVisible();
  // Tone advice is written, not generated.
  await expect(page.getByText("Ikkinchi ton o'rtadan yuqoriga ko'tariladi.")).toBeVisible();
  expect(calls.some((c) => c.path === "explain")).toBe(false);
});

test("a custom sentence is compared with itself", async ({ page }) => {
  await open(page, { heard: "今天天气很好" });
  await useDemoVoice(page);
  await pickCustomSentence(page);
  await record(page);
  await expect(page.getByText("NO MISMATCH")).toBeVisible();
  await goToReport(page);
  expect(await row(page, "matched")).toContain("100%");
  expect(await row(page, "engine confidence")).toContain("92%");
});

test("server recognition is used when the browser hears nothing", async ({ page }) => {
  await open(page, { heard: "", whisper: HERO });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("NO MISMATCH")).toBeVisible();
  await goToReport(page);
  expect(await row(page, "matched")).toContain("100%");
  expect(await row(page, "engine confidence")).toContain("—");
});

test("an engine that reports confidence 0 shows a dash", async ({ page }) => {
  await open(page, { heard: HERO, confidence: 0 });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("NO MISMATCH")).toBeVisible();
  await goToReport(page);
  expect(await row(page, "engine confidence")).toContain("—");
});

test("the stock voice is never presented as the learner's own", async ({ page }) => {
  await open(page, { heard: HERO });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("NO MISMATCH")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByText("MODEL VOICE · STOCK SPEAKER")).toBeVisible();
  await expect(page.getByText(/YOUR VOICE|clone of your/i)).toHaveCount(0);
});

test("the content policy blocks nothing the app loads", async ({ page }) => {
  const blocked: string[] = [];
  page.on("console", (m) => {
    if (/Content Security Policy/i.test(m.text())) blocked.push(m.text());
  });
  // The avatar's texture decoder runs in a worker and reports as a page error.
  page.on("pageerror", (e) => {
    if (/Content Security Policy/i.test(e.message)) blocked.push(e.message);
  });
  const decoder = page.waitForResponse(/basis_transcoder\.wasm/);
  await open(page, { heard: HERO });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("NO MISMATCH")).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Skip mirror")).toBeVisible();
  await decoder;
  await page.waitForTimeout(3000);
  expect(blocked).toEqual([]);
});

test("Escape while recording releases the mic for good", async ({ page }) => {
  const calls = await open(page, { heard: null });
  await useDemoVoice(page);
  await mic(page).click({ force: true });
  await expect.poll(() => liveMics(page)).toBe(1);
  await page.keyboard.press("Escape");
  await expect(mic(page)).toBeVisible();
  expect(await liveMics(page)).toBe(0);
  await page.waitForTimeout(9000); // past the 8 s auto-stop
  await expect(mic(page)).toBeVisible();
  expect(calls).toEqual([]);
});

test("Escape while analyzing does not jump to a diagnosis later", async ({ page }) => {
  await open(page, { heard: HERO });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("CHECKING SYLLABLES")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(2500);
  await expect(mic(page)).toBeVisible();
});

test("Space released before the mic opens cancels the recording", async ({ page }) => {
  await open(page, { heard: HERO, micDelayMs: 400 });
  await useDemoVoice(page);
  await page.keyboard.down("Space");
  await page.waitForTimeout(100);
  await page.keyboard.up("Space");
  await page.waitForTimeout(1200);
  await expect(mic(page)).toBeVisible();
  expect(await liveMics(page)).toBe(0);
  // Holding it properly still works afterwards.
  await page.keyboard.down("Space");
  await page.waitForTimeout(1500);
  await page.keyboard.up("Space");
  await expect(page.getByText("NO MISMATCH")).toBeVisible();
});

test("a silent speech engine does not stall the result", async ({ page }) => {
  await open(page, { heard: null, whisper: HERO });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("NO MISMATCH")).toBeVisible({ timeout: 6000 });
});

test("a denied microphone is explained", async ({ page }) => {
  await open(page, { heard: HERO, micDenied: true });
  await page.getByLabel("Capture reference first").click();
  await expect(page.getByLabel("Start reference capture")).toBeDisabled();
  await page.getByRole("checkbox").check();
  await page.getByLabel("Start reference capture").click();
  await expect(page.getByRole("alert")).toContainText("Microphone access was denied");
  await page.getByText("Skip and use a stock voice").click();
  await mic(page).click({ force: true });
  await expect(page.getByRole("alert")).toContainText("Microphone access was denied");
});

test("the chosen tutor language is kept for the next attempt", async ({ page }) => {
  const calls = await open(page, { heard: "我喜欢削中文" });
  await useDemoVoice(page);
  await record(page);
  await page.getByRole("tab", { name: "RU" }).click();
  await page.keyboard.press("Escape");
  await record(page);
  await expect(page.getByText("MISMATCH AT 学")).toBeVisible();
  const languages = calls.filter((c) => c.path === "explain").map((c) => c.body.language);
  expect(languages).toEqual(["uz", "ru", "ru"]);
});

test("a cloned voice is used and released with its token", async ({ page }) => {
  const calls = await open(page, { heard: HERO });
  await page.getByLabel("Capture reference first").click();
  await expect(page.getByLabel("Start reference capture")).toBeDisabled();
  await page.getByRole("checkbox").check();
  await page.getByLabel("Start reference capture").click();
  await page.waitForTimeout(600);
  await page.getByText(/Stop & clone/).click();
  await record(page);
  await expect(page.getByText("NO MISMATCH")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect.poll(() => calls.find((c) => c.path === "synth")?.body).toMatchObject({
    voiceId: "LiveVoice0000000",
    voiceToken: "TOKEN",
    text: HERO,
  });
  await page.keyboard.press("Control+Shift+D");
  await expect.poll(() => calls.find((c) => c.path === "clone_delete")?.body).toMatchObject({
    voiceToken: "TOKEN",
  });
});

for (const width of [320, 375, 768, 900, 1024]) {
  test(`no horizontal scroll at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, { heard: "他喜欢学中文" });
    const overflow = () =>
      page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await overflow()).toBe(0);
    await useDemoVoice(page);
    await record(page);
    await expect(page.getByText("MISMATCH AT 我")).toBeVisible();
    expect(await overflow()).toBe(0);
    await page.keyboard.press("Enter");
    await expect(page.getByText("IN MANDARIN.")).toBeVisible();
    expect(await overflow()).toBe(0);
  });
}

test("the camera opens straight from the first screen and closes back to it", async ({ page }) => {
  await open(page, { heard: HERO });
  await page.getByRole("button", { name: "Practise lips on camera" }).click();
  await expect(page.getByText("Your face · live camera")).toBeVisible();
  const playing = () => page.locator("video").evaluate((v: HTMLVideoElement) => !v.paused && v.videoWidth > 0);
  await expect.poll(playing).toBe(true);
  await page.getByRole("button", { name: "Close camera" }).click();
  await expect(page.getByLabel("Capture reference first")).toBeVisible();
});

test("without browser recognition the server gets a WAV of the recording", async ({ page }) => {
  await open(page, { heard: "", whisper: "我喜歡學中文。" });
  await useDemoVoice(page);
  const sent = page.waitForRequest("**/api/asr");
  await record(page);
  const body = (await sent).postDataBuffer()!;
  expect(body.includes('filename="target.wav"')).toBe(true);
  expect(body.subarray(body.indexOf("RIFF")).length).toBeGreaterThan(8000);
  await expect(page.getByText("NO MISMATCH")).toBeVisible();
});
