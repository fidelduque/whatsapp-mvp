const { Client, LocalAuth, MessageMedia } = require("whatsapp-web.js");
const qrcode = require("qrcode-terminal");
const Anthropic = require("@anthropic-ai/sdk").default;
const Groq = require("groq-sdk").default;
const fs = require("fs");
const path = require("path");
require("dotenv").config();

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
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

async function transcribeAudio(media) {
  const tmpFile = path.join(__dirname, `tmp_audio_${Date.now()}.ogg`);
  fs.writeFileSync(tmpFile, Buffer.from(media.data, "base64"));
  try {
    const transcription = await groq.audio.transcriptions.create({
      file: fs.createReadStream(tmpFile),
      model: "whisper-large-v3",
    });
    return transcription.text;
  } finally {
    fs.unlinkSync(tmpFile);
  }
}

async function getAIResponse(chatId, userMessage) {
  const history = getHistory(chatId);
  history.push({ role: "user", content: userMessage });

  if (history.length > MAX_HISTORY) {
    history.splice(0, history.length - MAX_HISTORY);
  }

  const response = await anthropic.messages.create({
    model: "claude-sonnet-4-20250514",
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
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  },
});

client.on("qr", (qr) => {
  console.log("Scan this QR code with your WhatsApp:");
  qrcode.generateTerminal(qr, { small: true });
});

client.on("ready", () => {
  console.log("WhatsApp bot is ready!");
});

client.on("message", async (msg) => {
  if (msg.fromMe || msg.isStatus) return;

  const chatId = msg.from;
  let userMessage = msg.body;

  if (userMessage && userMessage.toLowerCase() === "!reset") {
    conversationHistory.delete(chatId);
    await msg.reply("Conversation reset. Start fresh!");
    return;
  }

  const isVoiceNote = msg.hasMedia && (msg.type === "ptt" || msg.type === "audio");

  if (isVoiceNote) {
    try {
      const media = await msg.downloadMedia();
      if (!media) {
        await msg.reply("No pude descargar el audio. Intenta de nuevo.");
        return;
      }
      const transcription = await transcribeAudio(media);
      if (!transcription || transcription.trim() === "") {
        await msg.reply("No pude entender el audio. Intenta de nuevo.");
        return;
      }
      userMessage = transcription;
    } catch (error) {
      console.error("Transcription error:", error.message);
      await msg.reply("Error al procesar la nota de voz. Intenta de nuevo.");
      return;
    }
  }

  if (!userMessage || userMessage.trim() === "") return;

  try {
    const chat = await msg.getChat();
    await chat.sendStateTyping();

    const response = await getAIResponse(chatId, userMessage);
    const prefix = isVoiceNote ? `🎤 _"${userMessage}"_\n\n` : "";
    await msg.reply(prefix + response);
  } catch (error) {
    console.error("Error:", error.message);
    await msg.reply("Sorry, something went wrong. Try again.");
  }
});

client.initialize();
