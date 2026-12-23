/** Code samples, commands and file names of the Docs page: the same in every language. */
export const PROVIDER_PRESETS = [
  "# Built-in provider presets (choose in Settings)",
  "ollama        http://127.0.0.1:11434                 qwen2.5:7b",
  "lmstudio      http://127.0.0.1:1234/v1               local-model",
  "qvac          http://127.0.0.1:11435/v1              saydone",
  "gemini        generativelanguage.googleapis.com      gemini-3.1-flash-lite   # tested end to end",
  "groq          api.groq.com/openai/v1                 llama-3.3-70b-versatile",
  "openrouter    openrouter.ai/api/v1                   meta-llama/llama-3.3-70b-instruct:free",
  "github        models.inference.ai.azure.com          gpt-4o-mini",
  "openai        api.openai.com/v1                      gpt-4o",
  "anthropic     api.anthropic.com/v1                   claude-sonnet-4-5",
  "xai           api.grok.com/v1                        grok-4.7",
  "custom        any OpenAI-compatible URL",
].join("\n");

export const DOCS_CODE = {
  shortcut: "Alt+Space",
  macShortcut: "Option+Space",
  macSay: "say",
  whisper: "whisper-cli",
  windowsFile: "SayDone-Windows.exe",
  debFile: ".deb",
  debInstall: "sudo apt install ./SayDone-Linux.deb",
  debTools: "sudo apt install xdotool wmctrl xclip espeak-ng",
  appImageChmod: "chmod +x SayDone-Linux.AppImage",
  appImageRun: "./SayDone-Linux.AppImage",
  fusePackage: "libfuse2",
} as const;
