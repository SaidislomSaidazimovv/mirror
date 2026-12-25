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
        // One phoneme short on purpose: the LLM does this in production.
        expectedPhonemes: ["tɕ", "tʰ", "tʰ", "tɕʰ", "x"],
        charPhonemeIdx: [0, 1, 2, 3, 4, 5],
        diagnoses: Object.fromEntries(
          ["russian", "uzbek"].map((l) => [l, {
            headline: "SCRIPTED", subhead: "s", detail: "d", triggerPhoneme: "tɕ",
            phonemeShift: { expected: "tɕ", detected: "tʃ" },
            patternNumber: 1, patternTotal: 1, citation: "c",
          }])
        ),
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
  await page.getByText("Skip with demo voice").click();
  await expect(mic(page)).toBeVisible();
}

async function record(page: Page) {
  await mic(page).click({ force: true }); // it "breathes", so it is never stable
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: /stop/i }).first().click();
}

async function goToReport(page: Page) {
  await page.keyboard.press("Enter");
  await expect(page.getByText("PERFECT MANDARIN.")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Skip mirror")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Overall completion")).toBeVisible();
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

test("a perfect attempt is not given a scripted error", async ({ page }) => {
  const calls = await open(page, { heard: HERO });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("NO MISMATCH")).toBeVisible();
  await expect(page.getByText(/L1 DETECTED|Interspeech/i)).toHaveCount(0);
  expect(calls.some((c) => c.path === "explain")).toBe(false);
});

test("the card describes the character that actually differed", async ({ page }) => {
  await open(page, { heard: "他喜欢学中文" });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("MISMATCH AT 我")).toBeVisible();
  await expect(page.getByText("Expected 我 (wǒ), heard 他.")).toBeVisible();
  await expect(page.getByText(/Interspeech|Retroflex/i)).toHaveCount(0);
});

test("the written diagnosis shows when its own phoneme mismatched", async ({ page }) => {
  await open(page, { heard: "我喜欢学东文" });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("RUSSIAN L1 DETECTED")).toBeVisible();
  await expect(page.getByText(/Retroflex/i).first()).toBeVisible();
});

test("a custom sentence is compared with itself", async ({ page }) => {
  await open(page, { heard: "今天天气很好" });
  await useDemoVoice(page);
  await pickCustomSentence(page);
  await record(page);
  await expect(page.getByText("NO MISMATCH")).toBeVisible();
  await goToReport(page);
  await expect(page.getByText("92%")).toHaveCount(3); // speak, coverage, overall
});

test("a custom sentence with broken phoneme indices still gets a card", async ({ page }) => {
  await open(page, { heard: "今天天气很坏" });
  await useDemoVoice(page);
  await pickCustomSentence(page);
  await record(page);
  await expect(page.getByText("MISMATCH AT 好")).toBeVisible();
});

test("Whisper fallback gets real coverage", async ({ page }) => {
  await open(page, { heard: "", whisper: HERO });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("NO MISMATCH")).toBeVisible();
  await goToReport(page);
  await expect(page.getByText("100%")).toBeVisible();
});

test("an engine that reports confidence 0 is treated as unknown", async ({ page }) => {
  await open(page, { heard: HERO, confidence: 0 });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("NO MISMATCH")).toBeVisible();
  await goToReport(page);
  await expect(page.getByText("100%")).toBeVisible();
  await expect(page.getByText("70%")).toBeVisible();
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
  await expect(page.getByText("PHONEME DETECTION")).toBeVisible();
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
  await page.getByLabel("Start reference capture").click();
  await expect(page.getByRole("alert")).toContainText("Microphone access was denied");
  await page.getByText("Skip with demo voice").click();
  await mic(page).click({ force: true });
  await expect(page.getByRole("alert")).toContainText("Microphone access was denied");
});

test("the chosen tutor language is kept for the next attempt", async ({ page }) => {
  const calls = await open(page, { heard: "他喜欢学中文" });
  await useDemoVoice(page);
  await record(page);
  await page.getByRole("tab", { name: "RU" }).click();
  await page.keyboard.press("Escape");
  await record(page);
  await expect(page.getByText("MISMATCH AT 我")).toBeVisible();
  const languages = calls.filter((c) => c.path === "explain").map((c) => c.body.language);
  expect(languages).toEqual(["uz", "ru", "ru"]);
});

test("a cloned voice is used and released with its token", async ({ page }) => {
  const calls = await open(page, { heard: HERO });
  await page.getByLabel("Capture reference first").click();
  await page.getByLabel("Start reference capture").click();
  await page.waitForTimeout(600);
  await page.getByText(/Stop & clone/).click();
  await record(page);
  await expect(page.getByText("NO MISMATCH")).toBeVisible();
  await page.keyboard.press("Enter");
  await expect.poll(() => calls.find((c) => c.path === "synth")?.body).toMatchObject({
    voiceId: "LiveVoice0000000",
    voiceToken: "TOKEN",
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
    await expect(page.getByText("PERFECT MANDARIN.")).toBeVisible();
    expect(await overflow()).toBe(0);
  });
}
