// A small window of "another program" that asks the system for a file, for scripts/app-check.mjs.
const { app, BrowserWindow, dialog } = require("electron");
const fs = require("node:fs");
app.setPath("userData", process.env.CHOOSER_DATA);
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 520, height: 320, x: 60, y: 60, title: "Chooser stand" });
  await win.loadURL("data:text/html,<title>Chooser stand</title><p>Waiting for a file</p>");
  const saving = process.env.CHOOSER_MODE === "save";
  const got = saving
    ? await dialog.showSaveDialog(win, { title: "Save As" })
    : await dialog.showOpenDialog(win, { title: "Open", properties: ["openFile"] });
  const picked = saving ? (got.filePath ? [got.filePath] : []) : got.filePaths;
  if (saving && picked[0]) fs.writeFileSync(picked[0], "saved by the stand");
  fs.writeFileSync(process.env.CHOOSER_OUT, JSON.stringify(picked));
  app.quit();
});
