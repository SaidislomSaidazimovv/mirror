import { devices, expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { correctTone } from "../src/lib/voice";
import { jawOpenAt, syllableTrack, trackDuration } from "../src/lib/pinyinToVisemes";
import { toSyllables } from "../src/lib/pronunciation";

const HERO = "我喜欢学中文";

interface Options {
  /** Browser ASR transcript; "" = no-speech error, null = engine never answers. */
  heard: string | null;
  confidence?: number;
  whisper?: string;
  micDelayMs?: number;
  micDenied?: boolean;
  /** Only the microphone is refused, the camera works. */
  voiceDenied?: boolean;
  /** What the microphone picks up, as base64 WAV. */
  spoken?: string;
  /** The same for later recordings, in order. */
  takes?: string[];
  synth?: Record<string, unknown>;
  /** Not signed in; everyone else is, as Mirror opens only to them. */
  guest?: boolean;
  /** Whether the server copies voices; on unless a test says otherwise. */
  cloning?: boolean;
}

/** What the account server hands out for a learner. */
function sessionOf(sub: string) {
  const part = (x: object) => Buffer.from(JSON.stringify(x)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const access_token = `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub, exp })}.c2ln`;
  const user = { id: sub, email: `${sub}@example.com`, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "" };
  return { access_token, refresh_token: "r", token_type: "bearer", expires_in: 3600, expires_at: exp, user };
}

type Call = { path: string; body: Record<string, unknown> };

async function open(page: Page, o: Options): Promise<Call[]> {
  const calls: Call[] = [];
  if (!o.guest)
    await page.addInitScript((session) => localStorage.setItem("mirror-account", session), JSON.stringify(sessionOf("learner-a")));
  await page.addInitScript((o) => {
    const w = window as unknown as Record<string, unknown>;
    const streams: MediaStream[] = [];
    w.__liveMics = () => streams.filter((s) => s.getTracks()[0].readyState === "live").length;
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      if (o.micDenied || (o.voiceDenied && c?.audio)) throw new DOMException("denied", "NotAllowedError");
      if (o.micDelayMs) await new Promise((r) => setTimeout(r, o.micDelayMs));
      let s = await real(c);
      const spoken = c?.audio ? (streams.length && o.takes?.[streams.length - 1]) || o.spoken : null;
      if (spoken) {
        const ctx = new AudioContext();
        const out = ctx.createMediaStreamDestination();
        const node = ctx.createBufferSource();
        const bytes = await (await fetch(`data:audio/wav;base64,${spoken}`)).arrayBuffer();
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
      health: { ok: true, cloning: o.cloning ?? true },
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
  await page.getByRole("button", { name: "Record my voice" }).click();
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
  await expect(page.getByText(/^Your voice,|copy of your voice$/i)).toHaveCount(0);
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
  expect(calls.filter((c) => c.path !== "health")).toEqual([]);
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
  await page.getByRole("button", { name: "Record my voice" }).click();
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
  await page.getByRole("button", { name: "Record my voice" }).click();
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
    await expect(page.locator("main .clinical-card")).toHaveCount(2); // the sentence, then what to practise
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await overflow()).toBe(0);
    await page.locator("main .clinical-card button").last().click();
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
  // The first hard syllable is shown slowly, with the tongue from the side.
  const drawing = page.getByRole("img", { name: /^Where the tongue is/ });
  await expect(page.getByRole("button", { name: "喜 xǐ" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "x", exact: true }).click();
  await expect(drawing).toHaveAccessibleName(/xǐ, x\. /);
  await page.getByRole("button", { name: "中 zhōng" }).click();
  await expect(drawing).toHaveAccessibleName(/zhōng/);
  await page.getByRole("button", { name: "Whole sentence" }).click();
  await expect(drawing).toHaveCount(0);
  // On a phone both mouths stay side by side, above the fold.
  await page.setViewportSize({ width: 390, height: 664 });
  const [model, you] = await Promise.all([page.locator("canvas").first().boundingBox(), page.locator("video").boundingBox()]);
  expect(Math.abs(model!.y - you!.y)).toBeLessThan(4);
  expect(you!.y + you!.height).toBeLessThan(664);
  await page.getByRole("button", { name: "Close camera" }).click();
  await expect(mic(page)).toBeVisible();
});

test("nothing else is drawn while the 3D model loads", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  await page.route("**/*.glb", async (route) => {
    await held;
    await route.continue();
  });
  await open(page, { heard: HERO });
  await page.getByRole("button", { name: "Practise lips on camera" }).click();
  const loading = page.getByRole("status", { name: "Loading the model" });
  await expect(loading).toBeVisible();
  // The flat face of dots is only for browsers without WebGL.
  await expect(loading.locator("xpath=..").locator("canvas")).toHaveCount(1);
  release();
  await expect(loading).toHaveCount(0);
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

test("the first thing one can do is speak; the voice copy comes after the result", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 }); // iPhone 13 with Safari's bars
  const calls = await open(page, { heard: HERO, synth: modelVoice });
  const box = (await mic(page).boundingBox())!;
  expect(box.y + box.height).toBeLessThan(664);
  await record(page);
  await expect(page.getByText("SYLLABLES MATCH")).toBeVisible();
  await page.getByRole("button", { name: "Hear the model voice" }).click();
  await expect(page.getByText("MODEL VOICE · STOCK SPEAKER")).toBeVisible();

  // From here the copy is made, and the same sentence comes back in it.
  await page.getByRole("button", { name: "Record my voice" }).click();
  await page.getByRole("checkbox").check();
  await page.getByLabel("Start reference capture").click();
  await page.waitForTimeout(600);
  await page.getByText(/Stop & clone/).click();
  await expect(page.getByText("MODEL VOICE · STOCK SPEAKER")).toHaveCount(0);
  await expect.poll(() => calls.filter((c) => c.path === "synth").map((c) => c.body.voiceId).pop()).toBe("LiveVoice0000000");
  await expect(page.getByRole("button", { name: "Record my voice" })).toHaveCount(0);
});

test("a wrong tone is heard set right, and only that syllable is said again", async ({ page }) => {
  const wav = readFileSync(new URL("./voices/learner.wav", import.meta.url));
  const sound = Float32Array.from({ length: (wav.length - 44) >> 1 }, (_, i) => wav.readInt16LE(44 + i * 2) / 32768);
  const span = [1.72, 1.86] as const; // 大, said falling
  /** The syllable alone, with silence round it. */
  const alone = (x: Float32Array) => {
    const cut = Buffer.alloc(44 + 2 * 24_000);
    wav.copy(cut, 0, 0, 44);
    cut.writeUInt32LE(cut.length - 8, 4);
    cut.writeUInt32LE(cut.length - 44, 40);
    x.slice(span[0] * 16_000, span[1] * 16_000).forEach((v, i) => cut.writeInt16LE(Math.round(v * 32000), 44 + 2 * (6000 + i)));
    return cut.toString("base64");
  };
  const rising = correctTone(sound, sound, 16_000, span, 2)!.sound;
  await open(page, { heard: MEANT, spoken: voice("learner"), takes: [alone(sound), alone(rising)], synth: modelVoice });
  await choose(page, MEANT);
  await recordFor(page, 3000);
  const work = page.getByRole("region", { name: "Work on 达" });
  await expect(work.getByRole("button", { name: "Set right" })).toBeEnabled();
  await work.getByRole("button", { name: "Set right" }).click();

  const say = async () => {
    await work.getByRole("button", { name: "Say only 达 again" }).click();
    await page.waitForTimeout(1900);
    await work.getByRole("button", { name: "Finish" }).click();
  };
  await say();
  await expect(work.getByText("Not yet: sounded falling.")).toBeVisible();
  await say();
  await expect(work.getByText("达 came out right.")).toBeVisible();
  await work.getByRole("button", { name: "Before and now" }).click();
  await page.keyboard.press("Enter"); // belongs to the button, not to the next step
  await expect(work).toBeVisible();
  expect(await liveMics(page)).toBe(0);
});

test("a hard syllable is due the next day and can be heard before and now", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 4, 10, 12));
  await open(page, { heard: MEANT, spoken: voice("learner"), synth: modelVoice });
  await choose(page, MEANT);
  await recordFor(page, 3000);
  const consent = page.getByRole("checkbox", { name: /Keep my hard syllables on this device/ });
  await expect(consent).not.toBeChecked(); // nothing is kept unasked
  await consent.check();
  await page.keyboard.press("Escape");

  const menu = page.getByRole("navigation", { name: "Main menu" });
  await menu.getByRole("button", { name: "Change" }).click();
  await expect(page.getByText("Done for today.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Now, / })).toHaveCount(1);

  await page.clock.setFixedTime(new Date(2026, 4, 11, 12));
  await menu.getByRole("button", { name: "Practice" }).click();
  await menu.getByRole("button", { name: "Change" }).click();
  await expect(page.getByText("1 syllable is due")).toBeVisible();
  await page.getByRole("button", { name: "Start" }).click();
  await recordFor(page, 3000); // the sentence with that syllable is already chosen
  await expect(page.getByRole("region", { name: "Work on 达" })).toBeVisible();
  await page.keyboard.press("Escape");
  await menu.getByRole("button", { name: "Change" }).click();
  await expect(page.getByRole("button", { name: /^Before, May 10/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Now, May 11/ })).toBeVisible();

  // Taking consent back deletes the recordings, not the results.
  await consent.uncheck();
  await expect(page.getByRole("button", { name: /^Before, / })).toHaveCount(0);
  await consent.check();
  await page.reload();
  await menu.getByRole("button", { name: "Change" }).click();
  await expect(page.getByText("Before, May 10")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Before, / })).toHaveCount(0);
  await page.getByRole("button", { name: "Delete results and recordings" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByRole("button", { name: "Read a sentence" })).toBeVisible();
  await expect(consent).not.toBeChecked();
});

test("while voices cannot be copied the site says so and asks for none", async ({ page }) => {
  const calls = await open(page, { heard: HERO, synth: modelVoice, cloning: false });
  await expect.poll(() => calls.some((c) => c.path === "health")).toBe(true);
  await expect(page.getByText("Not available yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Record my voice" })).toHaveCount(0);
  await record(page);
  await page.getByRole("button", { name: "Hear the model voice" }).click();
  await expect(page.getByText("MODEL VOICE · STOCK SPEAKER")).toBeVisible();
  await expect(page.getByText("Hear this in your own voice?")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Record my voice" })).toHaveCount(0);
});

test("the profile shows measured results, and its settings are kept", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.addInitScript(() => {
    if (localStorage.getItem("mirror-progress")) return;
    const syllables = { "学 xué 2": { char: "学", pinyin: "xué", tone: 2, list: [{ at: 1, ok: false }] } };
    const state = { tones: { 1: [1, 1], 2: [0, 1], 3: [], 4: [] }, sentences: { 我喜欢学中文: { ok: 3, of: 4, at: 1 } }, syllables, keepVoice: false };
    localStorage.setItem("mirror-progress", JSON.stringify({ state, version: 1 }));
  });
  await open(page, { heard: HERO, guest: true });
  const server: Server = { google: false };
  await accounts(page, server);
  const results = page.getByRole("region", { name: "Your results" });
  // Without signing in there is only the way in: no exercise, no profile, and Space records nothing.
  await expect(page.getByText("Signing in is not open yet.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "See how you sound" })).toBeVisible();
  await expect(mic(page)).toHaveCount(0);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await page.keyboard.press("Space");
  expect(await liveMics(page)).toBe(0);
  await expect(results).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Settings" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Delete results and recordings" })).toHaveCount(0);
  server.google = true;
  await page.reload();
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.getByRole("button", { name: "Profile" }).click();
  await expect(results).toContainText("75%");
  await expect(results).toContainText("of the last 4 measured");
  await expect(results).toContainText("1 due today");
  await expect(page.getByRole("region", { name: "Account" })).toContainText("learner-a@example.com");

  // Choosing the interface language sets the tutor's too; it can then be given another.
  await page.getByRole("main").getByLabel("Interface language").selectOption("uz");
  await page.getByLabel("Ustoz tili").selectOption("ru");
  await expect(page.getByRole("heading", { name: "Sozlamalar" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  await page.reload();
  await page.getByRole("button", { name: "Profil" }).click();
  await expect(page.getByLabel("Sayt tili")).toHaveValue("uz");
  await expect(page.getByLabel("Ustoz tili")).toHaveValue("ru");
  const clips = page.getByRole("switch", { name: "Qiyin bo'g'inlar yozuvi" });
  await clips.click();
  await expect(clips).toHaveAttribute("aria-checked", "true");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mirror-progress")!).state.keepVoice)).toBe(true);

  await page.getByRole("button", { name: "Natija va yozuvlarni o'chirish" }).click();
  await page.getByRole("button", { name: "Hammasini o'chirish" }).click();
  await expect(page.getByText("Hali o'lchov yo'q.")).toBeVisible();
});

interface Server {
  google?: boolean;
  mail?: boolean;
  /** What the account holds, by learner. */
  rows?: Record<string, unknown>;
  /** Who signs in next. */
  who?: string;
  down?: boolean;
  requests?: string[];
}

/** Stands in for Supabase. Call after open(): the later route wins. Starts the page anew. */
async function accounts(page: Page, server: Server) {
  server.rows ??= {};
  server.requests ??= [];
  const rows = server.rows;
  await page.route("https://*.supabase.co/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 200, headers: cors });
    server.requests!.push(`${request.method()} ${url.pathname}`);
    if (server.down) return route.abort();
    const json = (body: unknown, status = 200) => route.fulfill({ status, json: body as object, headers: cors });
    const at = url.pathname.replace(/^\/(auth|rest)\/v1\//, "");
    const bearer = request.headers().authorization?.split(".")[1];
    const who = bearer ? JSON.parse(Buffer.from(bearer, "base64url").toString()).sub : "";
    if (at === "settings") return json({ external: { google: server.google ?? true, email: server.mail ?? false } });
    if (at === "authorize") {
      const back = `${url.searchParams.get("redirect_to")}?code=one-time`;
      return route.fulfill({ contentType: "text/html", body: `<script>location.replace(${JSON.stringify(back)})</script>` });
    }
    if (at === "token") {
      const sub = server.who ?? "learner-a";
      return json(sessionOf(sub));
    }
    if (at === "progress" && request.method() === "GET") return json(who in rows ? [{ data: rows[who] }] : []);
    if (at === "progress") {
      const sent = request.postDataJSON();
      expect(sent.user_id).toBe(who);
      rows[who] = sent.data;
      return json(null, 201);
    }
    if (at === "rpc/delete_account") {
      delete rows[who];
      return json(null);
    }
    return json({});
  });
  await page.reload();
}

const measured = (tones: Record<number, number[]>, at: number, sentence = HERO) => ({
  tones: { 1: [], 2: [], 3: [], 4: [], ...tones },
  when: Object.fromEntries([1, 2, 3, 4].map((t) => [t, (tones[t] ?? []).map(() => at)])),
  sentences: { [sentence]: { ok: 1, of: 2, at } }, syllables: {}, clearedAt: 0,
});

const seed = (page: Page, state: object) =>
  page.addInitScript((state) => {
    if (!localStorage.getItem("mirror-progress")) localStorage.setItem("mirror-progress", JSON.stringify({ state, version: 1 }));
  }, state);

test("signing in joins the results of two devices, and a deletion reaches both", async ({ page, browser }) => {
  const server: Server = { rows: { "learner-a": measured({ 2: [0, 0] }, 1000, "你好") } };
  await seed(page, measured({ 1: [1, 1] }, 2000));
  await open(page, { heard: HERO, guest: true });
  await accounts(page, server);
  // Before signing in the account server is only asked which ways in are open.
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  expect(new Set(server.requests)).toEqual(new Set(["GET /auth/v1/settings"]));
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.getByRole("button", { name: "Profile" }).click();

  const account = page.getByRole("region", { name: "Account" });
  await expect(account).toContainText("learner-a@example.com");
  await expect(account.getByRole("status")).toHaveText("Saved");
  expect(new URL(page.url()).search).toBe("");
  const results = page.getByRole("region", { name: "Your results" });
  await expect(results).toContainText("of the last 4 measured");
  await expect(results).toContainText("50%");
  expect(server.rows!["learner-a"]).toMatchObject({ tones: { 1: [1, 1], 2: [0, 0] } });

  // A second device, with nothing on it yet.
  const other = await (await browser.newContext({ locale: "en-US" })).newPage();
  await open(other, { heard: HERO, guest: true });
  await accounts(other, server);
  await other.getByRole("button", { name: "Continue with Google" }).click();
  await other.getByRole("button", { name: "Profile" }).click();
  await expect(other.getByRole("region", { name: "Your results" })).toContainText("of the last 4 measured");

  // Signed in, results are deleted from the account, so the other device drops them too.
  await other.getByRole("button", { name: "Delete results and recordings" }).click();
  await expect(other.getByText("also deleted from your account")).toBeVisible();
  await other.getByRole("button", { name: "Delete everything" }).click();
  await expect.poll(() => server.rows!["learner-a"]).toMatchObject({ sentences: {}, tones: { 1: [], 2: [] } });
  await page.reload();
  await page.getByRole("button", { name: "Profile" }).click();
  await expect(page.getByText("Nothing measured yet.")).toBeVisible();
  await other.context().close();
});

test("results of one learner never reach another's account on a shared device", async ({ page }) => {
  const server: Server = { who: "learner-a", rows: { "learner-b": measured({ 3: [1] }, 500, "谢谢") } };
  await seed(page, measured({ 1: [1, 1] }, 2000));
  await open(page, { heard: HERO, guest: true });
  await accounts(page, server);
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.getByRole("button", { name: "Profile" }).click();
  await expect(page.getByRole("region", { name: "Account" }).getByRole("status")).toHaveText("Saved");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("region", { name: "Your results" })).toHaveCount(0);

  server.who = "learner-b";
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.getByRole("button", { name: "Profile" }).click();
  await expect(page.getByText("learner-b@example.com")).toBeVisible();
  await expect(page.getByRole("region", { name: "Your results" })).toContainText("of the last 1 measured");
  expect(server.rows!["learner-b"]).toMatchObject({ tones: { 1: [], 3: [1] } });
  expect(server.rows!["learner-a"]).toMatchObject({ tones: { 1: [1, 1] } });

  // The account can be deleted; what is on the device stays.
  await page.getByRole("button", { name: "Delete account" }).click();
  await page.getByRole("button", { name: "Yes, delete the account" }).click();
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  expect(Object.keys(server.rows!)).toEqual(["learner-a"]);
  await expect(page.getByRole("region", { name: "Your results" })).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("mirror-progress")!).state.tones[3])).toEqual([1]);
});

test("the account says when the server is out of reach, and a link can come by e-mail", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const server: Server = { down: true, google: false, mail: true };
  await open(page, { heard: HERO, guest: true });
  await accounts(page, server);
  await expect(page.getByText("The server did not answer.")).toBeVisible();
  server.down = false;
  await page.getByRole("button", { name: "Try again" }).click();
  await page.getByLabel("Sign in by e-mail").fill("me@example.com");
  for (const language of ["ru", "uz", "en"]) {
    await page.getByRole("combobox").selectOption(language);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), language).toBe(0);
  }
  await page.getByRole("button", { name: "Send a link" }).click();
  await expect(page.getByText("We sent a link to me@example.com.")).toBeVisible();
  // A refusal comes back in the address; it is said plainly and leaves the address.
  await page.goto("/?error=access_denied&error_description=no");
  await expect(page.getByText("Signing in did not work.")).toBeVisible();
  expect(new URL(page.url()).search).toBe("");
});

/** One stretch of learner.wav said `times` times, with silence round it. */
function cutVoice(from: number, to: number, times = 1): string {
  const wav = readFileSync(new URL("./voices/learner.wav", import.meta.url));
  const every = 2 * 21_000;
  const out = Buffer.alloc(44 + every * times);
  wav.copy(out, 0, 0, 44);
  out.writeUInt32LE(out.length - 8, 4);
  out.writeUInt32LE(out.length - 44, 40);
  for (let i = 0; i < times; i++) wav.copy(out, 44 + every * i + 2 * 6000, 44 + 2 * Math.round(from * 16_000), 44 + 2 * Math.round(to * 16_000));
  return out.toString("base64");
}

/** A face in front of the camera whose mouth follows 下 as the model shows it. */
async function followingFace(page: Page) {
  const track = syllableTrack(toSyllables(SAID)[0], 1.8);
  const loop = trackDuration(track);
  const jaw = Array.from({ length: Math.round(loop * 100) }, (_, i) => jawOpenAt(track, i / 100));
  await page.route(/vision_bundle.*\.js$/, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `const jaw = ${JSON.stringify(jaw)};
        export const FilesetResolver = { forVisionTasks: async () => ({}) };
        export const FaceLandmarker = { createFromOptions: async () => ({ detectForVideo(_, now) {
          const lm = Array.from({ length: 478 }, (_, i) => ({ x: 0.3 + (i % 20) / 50, y: 0.3 + i / 1200, z: 0 }));
          lm[10].y = 0.1; lm[152].y = 0.9; lm[13].y = 0.6;
          lm[14].y = 0.6 + 0.1 * (window.stillMouth ? 0 : jaw[Math.floor(now / 10) % jaw.length]);
          return { faceLandmarks: [lm] };
        } }) };`,
    })
  );
}

test("in the mirror a mouth without a voice is not a match, and the voice stays on the device", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { recorders: number };
    w.recorders = 0;
    window.MediaRecorder = new Proxy(MediaRecorder, { construct: (T, a) => (w.recorders++, new T(...(a as [MediaStream]))) });
  });
  // 时 where 下 was asked for, then 下 itself, a few times over.
  await open(page, { heard: SAID, spoken: cutVoice(0.7, 0.95), takes: [cutVoice(0.33, 0.55, 4)] });
  await followingFace(page);
  await choose(page, SAID);
  await page.getByRole("button", { name: "Practise lips on camera" }).click();
  const bar = page.getByRole("region", { name: "Now out loud" });
  const status = bar.getByRole("status");
  const matched = page.getByRole("button", { name: "Matched · continue" });

  // The microphone is asked for only by its own button, and says what for.
  await expect(bar.getByText(/not stored and not sent anywhere/)).toBeVisible();
  await expect(status).toHaveText(/The mouth matches\. Now say it out loud/, { timeout: 15_000 });
  await expect(matched).toHaveCount(0);
  expect(await liveMics(page)).toBe(0);

  const sent: string[] = [];
  page.on("request", (r) => sent.push(`${r.method()} ${new URL(r.url()).pathname}`));
  const kept = () => page.evaluate(async () => [JSON.stringify(localStorage), (await indexedDB.databases()).length, (await caches.keys()).length]);
  const before = await kept();
  await bar.getByRole("button", { name: "Turn the microphone on" }).click();
  await expect(status).toHaveText("Another syllable was heard.", { timeout: 15_000 });
  await expect(matched).toHaveCount(0);
  // The mouth goes on, the voice does not.
  await expect(status).toHaveText(/no voice was heard/, { timeout: 15_000 });
  await expect(matched).toHaveCount(0);

  await bar.getByRole("button", { name: "Turn the microphone off" }).click();
  expect(await liveMics(page)).toBe(0);
  await bar.getByRole("button", { name: "Turn the microphone on" }).click();
  await expect(status).toHaveText("xià was right.", { timeout: 15_000 });
  const height = async () => (await bar.boundingBox())!.height;
  const settled = await height();
  await expect(bar.getByText(/not told apart for certain/)).toBeVisible();
  await expect(matched).toBeVisible();

  expect(await height()).toBe(settled);

  expect(await liveMics(page)).toBe(1);
  await page.getByRole("button", { name: "Close camera" }).click();
  await expect.poll(() => liveMics(page)).toBe(0);
  expect(sent.filter((r) => !/^GET \/(voice-tap\.js|models\/(ear|words)\.bin|assets\/|avatars\/|basis\/)/.test(r))).toEqual([]);
  expect(await page.evaluate(() => (window as unknown as { recorders: number }).recorders)).toBe(0);
  expect(await kept()).toEqual(before);
});

test("a voice over a still mouth is noticed", async ({ page }) => {
  await open(page, { heard: SAID, spoken: cutVoice(0.33, 0.55) });
  await page.evaluate(() => ((window as unknown as { stillMouth: boolean }).stillMouth = true));
  await followingFace(page);
  await choose(page, SAID);
  await page.getByRole("button", { name: "Practise lips on camera" }).click();
  await expect(page.getByText("Your face")).toBeVisible();
  await page.waitForTimeout(1000);
  await page.getByRole("button", { name: "Turn the microphone on" }).click();
  await expect(page.getByText("There is a voice, but the mouth did not move.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Matched · continue" })).toHaveCount(0);
});

test("the camera goes on without the microphone, and a whole sentence can be said", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page, { heard: SAID, voiceDenied: true });
  await choose(page, SAID);
  await page.getByRole("button", { name: "Practise lips on camera" }).click();
  await page.getByRole("button", { name: "Turn the microphone on" }).click();
  await expect(page.getByRole("alert")).toContainText("Microphone access was denied");
  await expect.poll(() => page.locator("video").evaluate((v: HTMLVideoElement) => !v.paused && v.videoWidth > 0)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
});

test("a whole sentence said before the camera names the syllables to repeat", async ({ page }) => {
  await open(page, { heard: MEANT, spoken: voice("learner") });
  await choose(page, MEANT);
  await page.getByRole("button", { name: "Practise lips on camera" }).click();
  await page.getByRole("button", { name: "Whole sentence" }).click();
  await page.getByRole("button", { name: "Turn the microphone on" }).click();
  await expect(page.getByText("Say these again: 达")).toBeVisible({ timeout: 15_000 });
});

test("the privacy page opens at its own address, before signing in", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await open(page, { heard: HERO, guest: true });
  await accounts(page, { google: true });
  const link = page.getByRole("link", { name: "privacy policy", exact: true });
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(page).toHaveTitle("Privacy policy · Mirror");
  await expect(page.getByRole("heading", { name: "What we collect" })).toBeVisible();
  for (const [language, title] of [["ru", "Политика конфиденциальности"], ["uz", "Maxfiylik siyosati"]]) {
    await page.getByRole("combobox").selectOption(language);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBe(0);
  }
  await page.getByRole("link", { name: "Mirror'ga qaytish" }).click();
  await expect(page).toHaveURL(/\/$/);
});

test("an earlier sign-in still opens Mirror without a connection", async ({ page }) => {
  await open(page, { heard: HERO, guest: true });
  const old = { ...sessionOf("learner-a"), expires_at: 1000 };
  await page.evaluate((s) => localStorage.setItem("mirror-account", s), JSON.stringify(old));
  await page.reload();
  await expect(mic(page)).toBeVisible();
  await page.waitForTimeout(3000);
  await expect(mic(page)).toBeVisible();
});

test("the first page tells its story in films, and its voices can be heard", async ({ page }) => {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    const heard: string[] = ((window as unknown as { heard: string[] }).heard = []);
    HTMLMediaElement.prototype.play = function () {
      if (!this.muted) heard.push(new URL(this.currentSrc || this.src).pathname.replace(/\.(mp4|webm)$/, ""));
      return play.call(this);
    };
  });
  await open(page, { heard: HERO, guest: true });
  await accounts(page, { google: true });
  // The head speaks without sound by itself, and aloud when asked.
  const head = page.locator("video").first();
  const time = (v: typeof head) => v.evaluate((el: HTMLVideoElement) => el.currentTime);
  await expect.poll(() => time(head)).toBeGreaterThan(0.3);
  await page.getByRole("button", { name: "Listen" }).first().click();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
  // Each chapter plays its own part of the film and rests at its end.
  for (const language of ["uz", "en"]) await page.getByRole("combobox").selectOption(language); // and does so in any language
  const story = page.getByRole("region", { name: "You speak" });
  const film = story.locator("video");
  for (const [title, end] of [["You speak", 2.04], ["The wrong tone shows", 3.96], ["Set right in your own voice", 5.92], ["You speak", 2.04]] as const) {
    await story.getByRole("heading", { name: title }).evaluate((el) => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await expect.poll(() => film.evaluate((el: HTMLVideoElement, end) => el.paused && Math.abs(el.currentTime - end) < 0.2, end), title).toBe(true);
  }
  await story.getByRole("button", { name: "Listen" }).first().click();
  await expect(story.getByRole("button", { name: "Stop" })).toBeVisible();
  await page.getByRole("button", { name: "dǎ to hit" }).click();
  expect(await page.evaluate(() => (window as unknown as { heard: string[] }).heard)).toEqual(["/film/voice-wide", "/demo/tone/wrong.wav", "/demo/tone/da3.wav"]);
  // The last button is a way in as well.
  await page.getByRole("button", { name: "Start", exact: true }).click();
  await expect(mic(page)).toBeVisible();
});

/** A word of the first page, as the visitor would say it. */
const word = (tone: number) => readFileSync(new URL(`../public/demo/tone/da${tone}.wav`, import.meta.url)).toString("base64");

test("one word can be said before signing in, and the voice stays on the device", async ({ page }) => {
  await open(page, { heard: HERO, guest: true, spoken: word(2), takes: [cutVoice(0.7, 0.95), word(4)] });
  await accounts(page, { google: true });
  const box = page.getByRole("region", { name: "Say one word" });
  const status = box.getByRole("status");
  const say = box.getByRole("button", { name: "Press and say: dà" });
  const go = box.getByRole("button", { name: "Now say a whole sentence" });
  const picture = () => box.getByRole("img").evaluate((c: HTMLCanvasElement) => c.toDataURL());
  // The networks are large; nobody pays for them who does not try.
  const sent: string[] = [];
  page.on("request", (r) => sent.push(`${r.method()} ${new URL(r.url()).pathname}`));
  await page.getByRole("link", { name: "Say one word" }).click();
  await expect(box.getByRole("heading")).toBeInViewport();
  await page.waitForTimeout(800);
  expect(sent.filter((r) => r.includes("/models/"))).toEqual([]);
  expect(await liveMics(page)).toBe(0);
  await expect(go).toHaveCount(0);
  const kept = () => page.evaluate(async () => [JSON.stringify(localStorage), (await indexedDB.databases()).length]);
  const before = await kept();
  const empty = await picture();
  sent.length = 0;

  for (const answer of ["Right syllable, but the tone sounded rising.", "Another syllable was heard.", "The tone was right."]) {
    await say.click();
    await expect(status).toHaveText(answer, { timeout: 15_000 });
    expect(await liveMics(page)).toBe(0); // closed after the one word
    await page.waitForTimeout(800);
    if (answer.includes("tone")) expect(await picture(), answer).not.toBe(empty); // the other one has too little voice for a line
  }
  expect(sent.filter((r) => !/^GET \/(voice-tap\.js|models\/(ear|words)\.bin|assets\/|demo\/tone\/|film\/)/.test(r))).toEqual([]);
  expect(await kept()).toEqual(before);

  // The page's own voice closes the microphone, so it is never judged.
  await say.click();
  await expect.poll(() => liveMics(page)).toBe(1);
  await box.getByRole("button", { name: "Listen" }).click();
  await expect.poll(() => liveMics(page)).toBe(0);
  await expect(go).toHaveCount(0);
  await say.click();
  await expect(go).toBeVisible({ timeout: 15_000 });
  await go.click();
  await expect(mic(page)).toBeVisible();
});

test("the first page does not wait for ever for a word, and explains a closed microphone", async ({ page, browser }) => {
  const box = (p: Page) => p.getByRole("region", { name: "Say one word" });
  const quiet = Buffer.from(word(4), "base64").fill(0, 44).toString("base64");
  await open(page, { heard: HERO, guest: true, spoken: quiet });
  await accounts(page, { google: true });
  await box(page).getByRole("button", { name: "Press and say: dà" }).click();
  await expect(box(page).getByRole("status")).toHaveText("No clear voice was heard.", { timeout: 12_000 });
  expect(await liveMics(page)).toBe(0);

  const other = await browser.newPage({ baseURL: "http://localhost:4199" });
  await open(other, { heard: HERO, guest: true, micDenied: true });
  await accounts(other, { google: true });
  await box(other).getByRole("button", { name: "Press and say: dà" }).click();
  await expect(box(other).getByRole("alert")).toContainText("Microphone access was denied");
  await other.close();
});

test("without motion the first page shows the finished pictures", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, { heard: HERO, guest: true });
  await accounts(page, { google: true });
  const head = page.locator("video").first();
  await expect(head).toHaveAttribute("poster", /-end\.webp$/);
  expect(await head.evaluate((el: HTMLVideoElement) => el.paused)).toBe(true);
});

test("the profile shows who is signed in, with a letter where there is no picture", async ({ page }) => {
  await open(page, { heard: HERO, guest: true });
  await accounts(page, {});
  const session = sessionOf("learner-a");
  const as = async (user_metadata: object) => {
    await page.evaluate((s) => localStorage.setItem("mirror-account", s), JSON.stringify({ ...session, user: { ...session.user, user_metadata } }));
    await page.reload();
    await page.getByRole("button", { name: "Profile" }).click();
  };
  const card = page.getByRole("region", { name: "Account" });
  const dot = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><circle cx="4" cy="4" r="4"/></svg>';
  await page.route("https://lh3.googleusercontent.com/**", (r) => (r.request().url().endsWith("ok") ? r.fulfill({ contentType: "image/svg+xml", body: dot }) : r.abort()));
  await as({ full_name: "Zarina Karimova", avatar_url: "https://lh3.googleusercontent.com/ok" });
  await expect(card.getByRole("heading", { name: "Zarina Karimova" })).toBeVisible();
  await expect(card.locator("img")).toBeVisible();
  await as({ full_name: "Zarina Karimova", avatar_url: "https://lh3.googleusercontent.com/gone" });
  await expect(card.getByText("Z", { exact: true })).toBeVisible();
  await as({ avatar_url: "https://elsewhere.example/x.png" });
  await expect(card.locator("img")).toHaveCount(0);
  await expect(card.getByText("learner-a@example.com")).toBeVisible();
});

// Sizes of real screens, with touch. The engine is Chromium for all of them.
const DEVICES = [
  "iPhone SE", "iPhone 17", "iPhone 17 Pro Max", "iPhone 17 landscape", "Galaxy S24", "Galaxy A55", "Galaxy A55 landscape",
  "Galaxy Z Fold 7 Cover", "Galaxy Z Fold 7", "iPad Mini", "iPad (gen 11) landscape", "Galaxy Tab S9",
];

/** What is wrong with the page as it stands: cut off, spilling over, too small for a finger. */
const faults = (page: Page) =>
  page.evaluate(() => {
    const wide = document.documentElement.clientWidth;
    const found = document.documentElement.scrollWidth > wide ? [`page ${document.documentElement.scrollWidth} > ${wide}`] : [];
    const box = [...document.querySelectorAll("[role=dialog]")].pop() ?? document;
    for (const el of box.querySelectorAll<HTMLElement>("button, select, input, textarea, a[href], h1, h2, p")) {
      const r = el.getBoundingClientRect();
      if (!r.width || r.width === 1 || getComputedStyle(el).visibility === "hidden") continue;
      if (getComputedStyle(el, "::after").position === "absolute") continue; // its tap area is drawn round it
      // What lies in a strip that is scrolled sideways on purpose may be out of sight.
      let up = el.parentElement;
      while (up && !/auto|scroll/.test(getComputedStyle(up).overflowX)) up = up.parentElement;
      const strip = up && up.scrollWidth > up.clientWidth;
      const what = `${el.tagName} "${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 30)}"`;
      if (!strip && (r.left < -0.5 || r.right > wide + 0.5)) found.push(`${what} is cut off`);
      if (el.clientWidth && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).textOverflow !== "ellipsis") found.push(`${what} spills over`);
      if (el.matches("button, select") && (r.height < 39.5 || r.width < 39.5)) found.push(`${what} is ${Math.round(r.width)}x${Math.round(r.height)}`);
      if (el.matches("select, textarea, input:not([type=checkbox])") && parseFloat(getComputedStyle(el).fontSize) < 16) found.push(`${what} makes iOS zoom`);
    }
    return found;
  });

/** Goes through every screen and stops at each; `free` is false where a window covers the header. */
async function walk(page: Page, at: (where: string, free?: boolean) => Promise<void>) {
  await open(page, { heard: MEANT, spoken: voice("learner"), synth: modelVoice, guest: true });
  await accounts(page, { google: true, mail: true });
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await at("first page");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(mic(page)).toBeVisible();
  await at("practice");
  await page.getByRole("button", { name: "Profile" }).click();
  await at("profile");
  await page.getByRole("navigation").getByRole("button").last().click();
  await at("change");
  await page.getByRole("navigation").getByRole("button").first().click();

  await page.getByRole("button", { name: "Sentences" }).click();
  await at("sentences", false);
  await page.getByRole("button", { name: "Write your own" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(1); // the list has faded out
  await at("own sentence", false);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await choose(page, MEANT);

  await mic(page).click({ force: true });
  await page.waitForTimeout(2800);
  await at("recording");
  await page.getByRole("button", { name: /stop/i }).first().click();
  await expect(page.getByRole("heading", { name: "Mismatch at 达" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Tone by tone" })).toBeVisible();
  await at("result");
  await page.keyboard.press("Enter");
  await expect(page.getByText("IN MANDARIN.")).toBeVisible();
  await at("model voice");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Skip mirror")).toBeVisible();
  await page.waitForTimeout(500);
  await at("mirror");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Practice readout, not an assessment")).toBeVisible();
  await at("summary");
}

for (const name of DEVICES) {
  test(`everything fits and can be tapped on ${name}`, async ({ browser }) => {
    test.setTimeout(75_000);
    const { defaultBrowserType: _, ...device } = devices[name];
    const context = await browser.newContext({ ...device, baseURL: "http://localhost:4199", serviceWorkers: "block", permissions: ["microphone", "camera"] });
    const page = await context.newPage();
    await walk(page, async (where, free = true) => {
      for (const language of free ? ["ru", "uz", "en"] : ["en"]) {
        if (free) await page.getByRole("combobox").first().selectOption(language);
        expect.soft(await faults(page), `${where}, ${language}`).toEqual([]);
      }
    });
    await context.close();
  });
}

test("the theme is chosen in the settings and is there before the page is drawn", async ({ page }) => {
  const scheme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
  const theme = page.getByRole("main").getByLabel("Appearance");
  await open(page, { heard: HERO });
  await accounts(page, {});
  await page.getByRole("button", { name: "Profile" }).click();
  await expect(theme).toHaveValue("light");
  expect(await scheme()).toBe("light");
  await theme.selectOption("dark");
  expect(await scheme()).toBe("dark");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#121211");

  // Kept, and set by a script that runs before the app: no white flash.
  await page.route("**/assets/*.js", (r) => r.abort());
  await page.reload();
  expect(await scheme()).toBe("dark");
  await page.unroute("**/assets/*.js");
  await page.goto("/privacy");
  expect(await scheme()).toBe("dark");
  expect(await glare(page)).toEqual([]);

  await page.goto("/");
  await page.getByRole("button", { name: "Profile" }).click();
  await theme.selectOption("system");
  expect(await scheme()).toBe("light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect.poll(scheme).toBe("dark");
  await theme.selectOption("light");
  expect(await scheme()).toBe("light");
});

/** Words too faint against what is behind them, and bright patches left on a dark page. */
const glare = (page: Page) =>
  page.evaluate(() => {
    const pen = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })!;
    const rgba = (color: string) => {
      pen.clearRect(0, 0, 1, 1);
      pen.fillStyle = color;
      pen.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (top: number[], under: number[]) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));
    const light = (c: number[]) => {
      const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const behind = (el: Element | null): number[] => {
      if (!el) return rgba(getComputedStyle(document.documentElement).backgroundColor).slice(0, 3);
      const own = rgba(getComputedStyle(el).backgroundColor);
      return own[3] > 0.995 ? own.slice(0, 3) : over(own, behind(el.parentElement));
    };
    const faded = (el: Element | null): number => (el ? Number(getComputedStyle(el).opacity) * faded(el.parentElement) : 1);
    const found = new Set<string>();
    const box = [...document.querySelectorAll("[role=dialog]")].pop() ?? document.body;
    for (const el of box.querySelectorAll<HTMLElement>("*")) {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (r.width < 2 || r.height < 2 || style.visibility === "hidden" || faded(el) < 0.9) continue;
      const back = behind(el);
      if (r.width * r.height > 40_000 && light(back) > 0.3) found.add(`${el.tagName}.${el.className} is bright`);
      const words = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent!.trim()).map((n) => n.textContent!.trim()).join(" ");
      if (!words || el.closest("svg, option") || style.color === "rgba(0, 0, 0, 0)") continue;
      const [a, b] = [light(over(rgba(style.color), back)), light(back)].sort((x, y) => y - x);
      const size = parseFloat(style.fontSize);
      const big = size >= 24 || (size >= 18.6 && Number(style.fontWeight) >= 700);
      const ratio = (a + 0.05) / (b + 0.05);
      if (ratio < (big ? 3 : 4.5)) found.add(`"${words.slice(0, 30)}" ${ratio.toFixed(1)}`);
    }
    return [...found];
  });

for (const name of ["iPhone 17", "Desktop Chrome"]) {
  test(`the night theme fits every screen on ${name}`, async ({ browser }) => {
    test.setTimeout(75_000);
    const { defaultBrowserType: _, ...device } = devices[name];
    const context = await browser.newContext({ ...device, baseURL: "http://localhost:4199", serviceWorkers: "block", permissions: ["microphone", "camera"] });
    const page = await context.newPage();
    await page.addInitScript(() => {
      if (!localStorage.getItem("mirror-session")) localStorage.setItem("mirror-session", JSON.stringify({ state: { theme: "dark" }, version: 2 }));
    });
    const shots = process.env.NIGHT_SHOTS;
    await walk(page, async (where) => {
      await page.waitForTimeout(700); // what fades in has arrived
      if (shots) await page.screenshot({ path: `${shots}/night-${name}-${where}.png`.replaceAll(" ", "_"), fullPage: true });
      const night = await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
      // The first page is white in either theme.
      expect.soft(night, where).toBe(where === "first page" ? "light" : "dark");
      if (night === "dark") expect.soft(await glare(page), where).toEqual([]);
    });
    await context.close();
  });
}
