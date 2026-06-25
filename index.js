const { Client, LocalAuth } = require("whatsapp-web.js");
const qrcode = require("qrcode-terminal");
const QRCode = require("qrcode");
const path = require("path");
const Anthropic = require("@anthropic-ai/sdk").default;
require("dotenv").config();

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const SYSTEM_PROMPT =
  process.env.BOT_SYSTEM_PROMPT ||
  "You are a helpful assistant. Reply concisely in the same language the user writes to you.";

const conversationHistory = new Map();
const MAX_HISTORY = 20;

function getHistory(chatId) {
  if (!conversationHistory.has(chatId)) {
    conversationHistory.set(chatId, []);
  }
  return conversationHistory.get(chatId);
}

async function getAIResponse(chatId, content) {
  const history = getHistory(chatId);
  history.push({ role: "user", content });

  if (history.length > MAX_HISTORY) {
    history.splice(0, history.length - MAX_HISTORY);
  }

  const response = await anthropic.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    messages: history,
  });

  const assistantMessage = response.content[0].text;
  history.push({ role: "assistant", content: assistantMessage });

  return assistantMessage;
}

const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: {
    headless: true,
    executablePath: "/Users/fidel/.cache/puppeteer/chrome/mac_arm-150.0.7871.24/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  },
});

client.on("qr", async (qr) => {
  console.log("Scan this QR code with your WhatsApp:\n");
  qrcode.generate(qr, { small: true });
  const qrPath = path.join(__dirname, "qr.png");
  await QRCode.toFile(qrPath, qr);
  console.log(`\nQR also saved as image: ${qrPath}`);
  console.log("If you can't see the QR above, open qr.png in Finder.");
});

client.on("ready", () => {
  console.log("WhatsApp bot is ready!");
});

client.on("message", async (msg) => {
  if (msg.fromMe || msg.isStatus) return;

  const chatId = msg.from;

  if (msg.body && msg.body.toLowerCase() === "!reset") {
    conversationHistory.delete(chatId);
    await msg.reply("Conversation reset. Start fresh!");
    return;
  }

  const isVoiceNote = msg.hasMedia && (msg.type === "ptt" || msg.type === "audio");
  let content;

  if (isVoiceNote) {
    try {
      const media = await msg.downloadMedia();
      if (!media) {
        await msg.reply("No pude descargar el audio. Intenta de nuevo.");
        return;
      }
      content = [
        {
          type: "input_audio",
          source: {
            type: "base64",
            media_type: media.mimetype || "audio/ogg",
            data: media.data,
          },
        },
      ];
    } catch (error) {
      console.error("Audio download error:", error.message);
      await msg.reply("Error al procesar la nota de voz. Intenta de nuevo.");
      return;
    }
  } else {
    if (!msg.body || msg.body.trim() === "") return;
    content = msg.body;
  }

  try {
    const chat = await msg.getChat();
    await chat.sendStateTyping();

    const response = await getAIResponse(chatId, content);
    await msg.reply(response);
  } catch (error) {
    console.error("Error:", error.message);
    await msg.reply("Sorry, something went wrong. Try again.");
  }
});

client.initialize();
