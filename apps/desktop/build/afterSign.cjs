const { execFileSync } = require("node:child_process");
const path = require("node:path");

exports.default = async function afterSign(context) {
  if (context.electronPlatformName !== "darwin") return;
  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);

  // Skip ad-hoc re-signing if an Apple Developer identity is configured.
  if (process.env.CSC_LINK || process.env.CSC_NAME) {
    console.log("[afterSign] Developer certificate detected; skipping ad-hoc sign.");
    return;
  }

  console.log(`[afterSign] Ad-hoc signing ${appPath} ...`);
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", appPath], {
    stdio: "inherit",
  });
  execFileSync("codesign", ["--verify", "--deep", "--strict", "--verbose=2", appPath], {
    stdio: "inherit",
  });
  console.log(`[afterSign] Verified ad-hoc signature for ${appPath}`);
};
