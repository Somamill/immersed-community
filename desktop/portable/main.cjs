"use strict";

const { app, BrowserWindow, dialog, shell } = require("electron");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..", "..");
const origin = "http://127.0.0.1:4765";
const { abemaURL } = require("../discovery.js");
const externalHosts = new Set([
  "accounts.google.com", "ankiweb.net", "developers.google.com", "git.sr.ht",
  "github.com", "ko-fi.com", "www.reddit.com", "www.youtube.com",
]);
let child, window, stopping = false;

function openExternal(url) {
  try {
    const target = new URL(url);
    if (target.protocol === "https:" && !target.username && !target.password &&
        !target.port && (externalHosts.has(target.hostname) || abemaURL(target.href) === target.href))
      void shell.openExternal(target.href).catch(() => {});
  } catch {}
}

function startService() {
  const home = app.getPath("userData");
  fs.mkdirSync(home, { recursive: true });
  const log = fs.openSync(path.join(home, "startup.log"), "w");
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: "1",
    IMMERSED_APP_HOME: home,
    IMMERSED_DATA_ROOT: home,
    IMMERSED_INSTALL_CHANNEL: "portable",
    IMMERSED_MAC_PORT: "4765",
    IMMERSED_PARENT_PIPE: "1",
    IMMERSED_BASE_PYTHON: process.platform === "win32" ? "python" : "python3",
    IMMERSED_PYTHON: path.join(home, ".venv", ...(process.platform === "win32" ? ["Scripts", "python.exe"] : ["bin", "python"])),
    IMMERSED_CONTEXT_PYTHON: "",
    PYTHONUTF8: "1",
    PYTHONDONTWRITEBYTECODE: "1",
  };
  // A dedicated stdout pipe proves our own child took the port before displaying it.
  try {
    child = spawn(process.execPath, [path.join(root, "desktop", "server.cjs")], {
      cwd: root, env, stdio: ["pipe", "pipe", log], windowsHide: true,
    });
  } finally {
    fs.closeSync(log);
  }
  child.stdin.on("error", () => {});
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error("Immersed took too long to start its local service.")), 15000);
    const fail = () => {
      clearTimeout(timeout);
      reject(Error("Immersed couldn't start its local service. Close other copies of the app and try again."));
    };
    child.once("error", fail);
    child.once("exit", fail);
    let output = "";
    child.stdout.on("data", chunk => {
      output = (output + chunk.toString()).slice(-2048);
      if (output.includes("immersed. local service ready")) {
        clearTimeout(timeout);
        resolve();
      }
    });
  });
}

async function start() {
  await startService();
  if (stopping) return;
  window = new BrowserWindow({
    title: "immersed.", width: 1352, height: 849, minWidth: 680, minHeight: 540,
    backgroundColor: "#111912", show: false, autoHideMenuBar: true,
    icon: path.join(root, "assets", "icon.png"),
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false },
  });
  window.setMenu(null);
  const contents = window.webContents;
  const fullscreenPermission = (permission, url) => {
    try { return permission === "fullscreen" && new URL(url).origin === origin; } catch { return false; }
  };
  contents.session.setPermissionCheckHandler((_contents, permission, requestingOrigin) => fullscreenPermission(permission, requestingOrigin));
  contents.session.setPermissionRequestHandler((_contents, permission, callback, details) => callback(fullscreenPermission(permission, details.requestingUrl)));
  contents.on("will-navigate", event => {
    const { url } = event;
    if (!url.startsWith(origin + "/")) {
      event.preventDefault();
      if (contents.getURL().startsWith(origin + "/") && event.initiator === contents.mainFrame) openExternal(url);
    }
  });
  contents.on("will-redirect", event => {
    if (event.isMainFrame && !event.url.startsWith(origin + "/")) event.preventDefault();
  });
  contents.setWindowOpenHandler(({ url, referrer }) => {
    if (referrer?.url?.startsWith(origin + "/")) openExternal(url);
    return { action: "deny" };
  });
  window.once("ready-to-show", () => window.show());
  child.once("exit", () => {
    if (stopping) return;
    dialog.showErrorBox("Immersed closed unexpectedly", "Restart Immersed to reconnect to the local study service.");
    app.quit();
  });
  await window.loadURL(origin + "/");
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => {
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", event => {
    if (!child || child.exitCode !== null || child.signalCode !== null || stopping) return;
    event.preventDefault();
    stopping = true;
    child.once("close", () => app.quit());
    child.stdin.end();
    setTimeout(() => { if (child.exitCode === null) child.kill(); }, 2500).unref();
  });
  app.whenReady().then(start).catch(error => {
    dialog.showErrorBox("Could not open Immersed", error.message);
    app.quit();
  });
}
