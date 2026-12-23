// The window that the screen stand works in. The stand asks it over HTTP what really happened.
const { app, BrowserWindow } = require("electron");
const http = require("node:http");
const path = require("node:path");

app.commandLine.appendSwitch("force-renderer-accessibility");
app.setName("SayDone Stand");
app.setPath("userData", process.env.STAND_DATA);
app.whenReady().then(async () => {
  app.setAccessibilitySupportEnabled(true);
  const win = new BrowserWindow({ x: 60, y: 40, width: 1000, height: 760, autoHideMenuBar: true, title: "SayDone Stand" });
  win.setMenu(null);
  await win.loadFile(path.join(__dirname, process.env.STAND_PAGE || "window.html"));
  http.createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    let out = {};
    if (url.pathname === "/show") {
      out = await win.webContents.executeJavaScript(`show(${JSON.stringify(url.searchParams.get("scene"))})`);
      win.focus();
    } else if (url.pathname === "/state") out = await win.webContents.executeJavaScript("state()");
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify(out));
  }).listen(Number(process.env.STAND_PORT), "127.0.0.1");
});
app.on("window-all-closed", () => app.quit());
