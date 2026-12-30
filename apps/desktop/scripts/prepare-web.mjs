import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(__dirname, "..");
const mobileDir = path.resolve(desktopDir, "../mobile");
const mobileDistDir = path.join(mobileDir, "dist");
const targetWebDist = path.join(desktopDir, "web-dist");
const iconSrc = path.join(mobileDir, "assets", "images", "krypt-logo-dark.png");
const iconDest = path.join(desktopDir, "assets", "icon.png");

if (!fs.existsSync(path.join(mobileDistDir, "index.html"))) {
    console.log("Building Expo web bundle in apps/mobile...");
    execSync("npx expo export --platform web --output-dir dist", {
        cwd: mobileDir,
        stdio: "inherit",
    });
}

fs.rmSync(targetWebDist, { recursive: true, force: true });
fs.cpSync(mobileDistDir, targetWebDist, { recursive: true });
console.log(`Copied web bundle to ${targetWebDist}`);

if (fs.existsSync(iconSrc)) {
    fs.mkdirSync(path.dirname(iconDest), { recursive: true });
    fs.copyFileSync(iconSrc, iconDest);
    console.log(`Copied icon to ${iconDest}`);
}
