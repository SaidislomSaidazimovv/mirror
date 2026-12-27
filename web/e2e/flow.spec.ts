import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const HERO = "我喜欢学中文";

interface Options {
  /** Browser ASR transcript; "" = no-speech error, null = engine never answers. */
  heard: string | null;
  confidence?: number;
  whisper?: string;
  micDelayMs?: number;
  micDenied?: boolean;
  /** What the microphone picks up, as base64 WAV. */
  spoken?: string;
  synth?: Record<string, unknown>;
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
      let s = await real(c);
      if (o.spoken && c?.audio) {
        const ctx = new AudioContext();
        const out = ctx.createMediaStreamDestination();
        const node = ctx.createBufferSource();
        const bytes = await (await fetch(`data:audio/wav;base64,${o.spoken}`)).arrayBuffer();
        node.buffer = await ctx.decodeAudioData(bytes);
        node.connect(out);
        node.start(ctx.currentTime + 0.3);
        s.getTracks().forEach((t) => t.stop());
        s = out.stream;
      }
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
      synth: o.synth ?? { audioBase64: "", source: "prerendered" },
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
  await page.getByRole("button", { name: "Sentences" }).click();
  await page.getByRole("button", { name: "Write your own" }).click();
  const box = page.locator("textarea");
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
  await expect(page.getByText("SYLLABLES MATCH")).toBeVisible();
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
  await expect(page.getByText("Tone 2 climbs from the middle to the top.")).toBeVisible();
  expect(calls.some((c) => c.path === "explain")).toBe(false);
});

test("a custom sentence is compared with itself", async ({ page }) => {
  await open(page, { heard: "今天天气很好" });
  await useDemoVoice(page);
  await pickCustomSentence(page);
  await record(page);
  await expect(page.getByText("SYLLABLES MATCH")).toBeVisible();
  await goToReport(page);
  expect(await row(page, "matched")).toContain("100%");
  expect(await row(page, "engine confidence")).toContain("92%");
});

test("server recognition is used when the browser hears nothing", async ({ page }) => {
  await open(page, { heard: "", whisper: HERO });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("SYLLABLES MATCH")).toBeVisible();
  await goToReport(page);
  expect(await row(page, "matched")).toContain("100%");
  expect(await row(page, "engine confidence")).toContain("—");
});

test("an engine that reports confidence 0 shows a dash", async ({ page }) => {
  await open(page, { heard: HERO, confidence: 0 });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("SYLLABLES MATCH")).toBeVisible();
  await goToReport(page);
  expect(await row(page, "engine confidence")).toContain("—");
});

test("the stock voice is never presented as the learner's own", async ({ page }) => {
  await open(page, { heard: HERO });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("SYLLABLES MATCH")).toBeVisible();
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
  await expect(page.getByText("SYLLABLES MATCH")).toBeVisible();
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
  await expect(page.getByText("SYLLABLES MATCH")).toBeVisible();
});

test("a silent speech engine does not stall the result", async ({ page }) => {
  await open(page, { heard: null, whisper: HERO });
  await useDemoVoice(page);
  await record(page);
  await expect(page.getByText("SYLLABLES MATCH")).toBeVisible({ timeout: 6000 });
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
  expect(languages).toEqual(["en", "ru", "ru"]);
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
  await expect(page.getByText("SYLLABLES MATCH")).toBeVisible();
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

for (const [width, language] of [[320, "uz"], [320, "ru"], [768, "ru"], [1024, "ru"], [1280, "uz"]] as const) {
  test(`no horizontal scroll at ${width}px in ${language}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript((uiLanguage) => {
      const state = { uiLanguage, tutorLanguage: uiLanguage, l1: "uzbek", sentenceId: "我的飞机晚点了两个小时" };
      localStorage.setItem("mirror-session", JSON.stringify({ state, version: 2 }));
      const tones = { 1: [1], 2: [0, 0, 0, 0, 0], 3: [1], 4: [1] };
      localStorage.setItem("mirror-progress", JSON.stringify({ state: { tones, sentences: {} }, version: 1 }));
    }, language);
    await open(page, { heard: "他的飞机晚点了两个小时" });
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await overflow()).toBe(0);
    await page.locator("main button.rounded-full").click();
    expect(await overflow()).toBe(0);
    await page.locator("main button.underline").click();
    await page.keyboard.down("Space");
    await page.waitForTimeout(900);
    await page.keyboard.up("Space");
    await expect(page.locator("h1")).toBeVisible();
    expect(await overflow()).toBe(0);
    await page.keyboard.press("Enter");
    await expect(page.locator("audio, h1").first()).toBeAttached();
    await page.waitForTimeout(500);
    expect(await overflow()).toBe(0);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(500);
    expect(await overflow()).toBe(0);
  });
}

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
  await expect(page.getByText("Your face")).toBeVisible();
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
  await expect(page.getByText("SYLLABLES MATCH")).toBeVisible();
});

/** A real voice that reads 下雨时节大家, and what it is taken to have meant. */
const voice = (name: string) => readFileSync(new URL(`./voices/${name}.wav`, import.meta.url)).toString("base64");
const SAID = "下雨时节大家";
const MEANT = "下雨时节达家"; // dá, but dà is heard
const modelVoice = { audioBase64: voice("model"), source: "elevenlabs" };

/** Puts a sentence in the learner's own list and picks it. */
async function choose(page: Page, hanzi: string) {
  await page.evaluate((hanzi) => {
    const entry = { id: "custom-1", hanzi, pinyin: "", translation: "Test.", syllables: [], sourceL1: "english", createdAt: 1 };
    localStorage.setItem("mirror-custom-sentences", JSON.stringify({ version: 1, entries: [entry] }));
  }, hanzi);
  await page.getByRole("button", { name: "Sentences" }).click();
  await page.getByRole("dialog").getByText(hanzi).click();
  await expect(page.getByRole("dialog")).toBeHidden();
}

async function recordFor(page: Page, ms: number) {
  await mic(page).click({ force: true });
  await page.waitForTimeout(ms);
  await page.getByRole("button", { name: /stop/i }).first().click();
}

test("each tone is judged on its own, and practice follows from it", async ({ page }) => {
  // The words are recognised, but one syllable falls instead of rising.
  const calls = await open(page, { heard: MEANT, spoken: voice("learner"), synth: modelVoice });
  await useDemoVoice(page);
  await choose(page, MEANT);
  await recordFor(page, 3000);
  // One answer: the large card names the tone that the report below marks.
  await expect(page.getByRole("heading", { name: "Mismatch at 达" })).toBeVisible();
  await expect(page.getByText("达 (dá) sounded falling.")).toBeVisible();
  await expect(page.getByText("Right sounds, wrong tone. Tone 2 rises; the one heard falls sharply.")).toBeVisible();
  const report = page.getByRole("region", { name: "Tone by tone" });
  await expect(report.getByText("5 of 6 tones came out right")).toBeVisible();
  await expect(report.getByRole("listitem").nth(4)).toContainText("sounded falling");
  await expect(page.getByText("Tone 2 climbs from the middle to the top.")).toBeVisible();
  await report.getByRole("button").nth(4).click(); // plays without an error

  await goToReport(page);
  expect(await row(page, "came out right")).toContain("5/6");
  expect(calls.filter((c) => c.path === "synth")).toHaveLength(1);

  // A second attempt reuses the model voice, and the results stay.
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.getByText("6 measured")).toBeVisible();
  await recordFor(page, 3000);
  await expect(report.getByText("5 of 6 tones came out right")).toBeVisible();
  expect(calls.filter((c) => c.path === "synth")).toHaveLength(1);
});

test("tones are judged without a model voice, and counted once", async ({ page }) => {
  await open(page, { heard: SAID, spoken: voice("learner") }); // the voice service is down
  await useDemoVoice(page);
  await choose(page, SAID);
  await recordFor(page, 3000);
  const report = page.getByRole("region", { name: "Tone by tone" });
  await expect(report.getByText("6 of 6 tones came out right")).toBeVisible();
  await goToReport(page); // asks for the voice again
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("mirror-progress")!).state.tones);
  expect(Object.values(saved as Record<string, unknown[]>).flat().length).toBe(6);
});

test("an unclear tone still says what it came closest to", async ({ page }) => {
  await open(page, { heard: SAID, spoken: voice("unclear") }); // the last tone drops
  await useDemoVoice(page);
  await choose(page, SAID);
  await recordFor(page, 3000);
  const last = page.getByRole("region", { name: "Tone by tone" }).getByRole("listitem").nth(5);
  await expect(last).toContainText("Unclear");
  await expect(last).toContainText("closer to falling");
  await expect(page.getByRole("heading", { name: "Unclear: 家" })).toBeVisible();
  await expect(page.getByText("This does not mean it was wrong")).toBeVisible();
});

test("the result does not wait for the model voice, and the sound overrules a misheard tone", async ({ page }) => {
  // The recogniser writes 达 (dá) for 大 (dà), which was sung right.
  await open(page, { heard: MEANT, spoken: voice("learner") });
  let answer = () => {};
  const asked = new Promise<void>((r) => (answer = r));
  await page.route("**/api/synth", async (r) => {
    await asked;
    await r.fulfill({ json: modelVoice });
  });
  await useDemoVoice(page);
  await choose(page, SAID);
  await recordFor(page, 3000);
  await expect(page.getByRole("heading", { name: "No mistakes found" })).toBeVisible();
  await expect(page.getByText("6 of 6 tones came out right")).toBeVisible();
  await expect(page.getByText("Tutor")).toHaveCount(0);
  answer();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Your tones against the model" })).toBeVisible();
});

test("a tone check that does not load says so", async ({ page }) => {
  await open(page, { heard: SAID, spoken: voice("learner"), synth: modelVoice });
  await page.route("**/models/ear.bin", (r) => r.abort());
  await useDemoVoice(page);
  await choose(page, SAID);
  await recordFor(page, 2500);
  await expect(page.getByText("could not be loaded")).toBeVisible();
  await goToReport(page);
  expect(await row(page, "came out right")).toContain("—");
});

test("the interface speaks Uzbek and Russian and remembers it", async ({ page }) => {
  await open(page, { heard: "我喜欢雪中文" });
  await useDemoVoice(page);
  const language = page.getByRole("combobox");
  await language.selectOption("uz");
  await expect(page.getByText("Men xitoy tilini o'rganishni yaxshi ko'raman.")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "uz");
  await page.getByLabel("Yozishni boshlash").click({ force: true });
  await page.waitForTimeout(700);
  await page.getByRole("button", { name: "To'xtatish" }).click();
  await expect(page.getByText("Ton mos kelmadi")).toBeVisible();
  await expect(page.getByText("Ikkinchi ton o'rtadan yuqoriga ko'tariladi.")).toBeVisible();
  // The tutor follows a change made while it is on screen.
  await language.selectOption("ru");
  await expect(page.getByText("Второй тон поднимается от середины вверх.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Мне нравится учить китайский.")).toBeVisible();
});

test("a sentence is found by topic and the dialog owns the keyboard", async ({ page }) => {
  await open(page, { heard: HERO });
  await useDemoVoice(page);
  await page.getByRole("button", { name: "Sentences" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.focus();
  await page.keyboard.press("Space"); // must not start a recording behind it
  await page.waitForTimeout(300);
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Food", exact: true }).click();
  await expect(dialog.getByText("我去火车站")).toHaveCount(0);
  await dialog.getByText("我要一杯咖啡").click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("I want a cup of coffee.")).toBeVisible();
  await page.getByRole("button", { name: "Sentences" }).click();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("damaged saved results do not break the app", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("mirror-progress", JSON.stringify({ state: { tones: { 1: "x", 2: [1, 0, 7] }, sentences: { a: null } }, version: 1 }));
    localStorage.setItem("mirror-session", JSON.stringify({ state: { l1: "russian", sentenceId: "gone", tutorLanguage: "uz" }, version: 2 }));
  });
  await open(page, { heard: HERO });
  await expect(page.getByText("2 measured")).toBeVisible();
  await expect(page.getByText("I like learning Chinese.")).toBeVisible();
});
