import WebSocket from "ws";
import { HttpsProxyAgent } from "https-proxy-agent";

type GroundingChunk = { web?: { uri?: string } };
type LiveMessage = {
  setupComplete?: object;
  serverContent?: {
    outputTranscription?: { text?: string };
    groundingMetadata?: { groundingChunks?: GroundingChunk[] };
    turnComplete?: boolean;
  };
};

export class LiveSearchError extends Error {
  constructor(message: string, public readonly status = 0) {
    super(message);
  }
}

export async function searchWithLive(prompt: string): Promise<{ text: string; chunks: GroundingChunk[] }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new LiveSearchError("Gemini API key is missing", 401);

  const endpoint = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${encodeURIComponent(key)}`;
  const proxy = process.env.HTTPS_PROXY;
  const socket = new WebSocket(endpoint, {
    ...(proxy ? { agent: new HttpsProxyAgent(proxy) } : {}),
    handshakeTimeout: 15000,
    maxPayload: 4 * 1024 * 1024,
  });

  return new Promise((resolve, reject) => {
    let settled = false;
    let transcript = "";
    const chunks: GroundingChunk[] = [];
    const timer = setTimeout(() => fail(new LiveSearchError("Live search timed out")), 55000);

    function finish(result: { text: string; chunks: GroundingChunk[] }) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.close();
      resolve(result);
    }

    function fail(error: LiveSearchError) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.terminate();
      reject(error);
    }

    socket.on("open", () => {
      socket.send(JSON.stringify({
        setup: {
          model: `models/${process.env.GEMINI_SEARCH_MODEL || "gemini-4-live"}`,
          generationConfig: { responseModalities: ["AUDIO"] },
          outputAudioTranscription: {},
          tools: [{ googleSearch: {} }],
        },
      }));
    });

    socket.on("message", raw => {
      let message: LiveMessage;
      try { message = JSON.parse(raw.toString()) as LiveMessage; }
      catch { fail(new LiveSearchError("Invalid Live API response")); return; }

      if (message.setupComplete) {
        socket.send(JSON.stringify({
          clientContent: { turns: [{ role: "user", parts: [{ text: prompt }] }], turnComplete: true },
        }));
      }
      const content = message.serverContent;
      if (!content) return;
      if (content.outputTranscription?.text) transcript += content.outputTranscription.text;
      if (content.groundingMetadata?.groundingChunks) chunks.push(...content.groundingMetadata.groundingChunks);
      if (content.turnComplete) finish({ text: transcript, chunks });
    });

    socket.on("error", error => {
      const status = /429/.test(error.message) ? 429 : 0;
      fail(new LiveSearchError("Live search connection failed", status));
    });
    socket.on("close", (code, reason) => {
      const detail = reason.toString();
      const status = /quota|exceed|resource exhausted|rate limit/i.test(detail) ? 429 : 0;
      fail(new LiveSearchError(`Live search closed (${code})`, status));
    });
  });
}
