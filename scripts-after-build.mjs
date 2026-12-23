// After the build: the site's own "page not found" page becomes /404.html, and is not a page of its own.
import fs from "node:fs";

const page = "out/page-not-found/index.html";
if (!fs.existsSync(page)) throw new Error("The page-not-found page was not built");
fs.copyFileSync(page, "out/404.html");
fs.rmSync("out/page-not-found", { recursive: true });
fs.rmSync("out/page-not-found.txt", { force: true });
fs.rmSync("out/404", { recursive: true, force: true });
