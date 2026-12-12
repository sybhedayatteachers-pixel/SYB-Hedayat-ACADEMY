import "dotenv/config";
import { loadConfig } from "./config.js";
import { createBotState } from "./bot-state.js";
import { startWebServer } from "./web-server.js";
import { startWhatsAppBot } from "./whatsapp-bot.js";

async function main() {
  const config = loadConfig();
  const botState = createBotState();

  if (config.aiProvider === "zenmux") {
    const primary = config.zenmuxModels[0];
    const fallbacks = Math.max(0, config.zenmuxModels.length - 1);
    botState.addLog(
      "info",
      `Starting "${config.botName}" using zenmux (primary: ${primary}, fallbacks: ${fallbacks})...`
    );
  } else {
    const activeModel =
      config.aiProvider === "groq" ? config.groqModel : config.geminiModel;
    botState.addLog(
      "info",
      `Starting "${config.botName}" using ${config.aiProvider} (${activeModel})...`
    );
  }

  // Start the web dashboard first so it's available even during WhatsApp connect.
  await startWebServer({
    port: config.port,
    botState,
    config,
    onLogout: async () => {
      if (!botHandle) throw new Error("Bot not started");
      await botHandle.logout();
    },
    onSend: async ({ number, message }) => {
      if (!botHandle) throw new Error("Bot not started");
      return botHandle.sendMessage(number, message);
    }
  });

  let botHandle = null;
  botHandle = await startWhatsAppBot(config, botState);
}

main().catch((err) => {
  console.error(`Startup failed: ${err.message}`);
  process.exit(1);
});
