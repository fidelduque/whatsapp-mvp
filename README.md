# WhatsApp AI Chatbot MVP

A WhatsApp chatbot powered by Claude AI using `whatsapp-web.js`.

## Setup

1. Install dependencies:
```bash
npm install
```

2. Create your `.env` file:
```bash
cp .env.example .env
```

3. Add your Anthropic API key to `.env`

4. Run the bot:
```bash
npm start
```

5. Scan the QR code with your WhatsApp (Settings > Linked Devices > Link a Device)

## Commands

- Send any message → AI responds conversationally
- `!reset` → Clear conversation history and start fresh

## Configuration

Edit `.env` to customize:
- `ANTHROPIC_API_KEY` — Your Claude API key
- `BOT_SYSTEM_PROMPT` — The bot's personality/instructions
