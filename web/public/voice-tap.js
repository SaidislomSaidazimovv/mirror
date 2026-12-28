// Hands the microphone's samples to the page in pieces of about 20 ms. Nothing
// is recorded: see src/hooks/useVoiceCheck.ts for what becomes of them.
registerProcessor(
  "voice-tap",
  class extends AudioWorkletProcessor {
    piece = new Float32Array(1024);
    filled = 0;
    process([[channel]]) {
      if (!channel) return true;
      for (const v of channel) {
        this.piece[this.filled++] = v;
        if (this.filled === this.piece.length) {
          this.port.postMessage(this.piece);
          this.filled = 0;
        }
      }
      return true;
    }
  }
);
