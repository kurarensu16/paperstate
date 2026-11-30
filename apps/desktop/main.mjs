import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { BrowserWindow, app, dialog, ipcMain, nativeImage, shell } from "electron";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "../..");

let mainWindow = null;
let serverHandle = null;

function createPaperstateIcon() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32">
    <rect width="32" height="32" rx="7" fill="#111827"/>
    <path d="M10.5 7.5H17.5L22 12V23.25C22 23.94 21.44 24.5 20.75 24.5H10.5C9.81 24.5 9.25 23.94 9.25 23.25V8.75C9.25 8.06 9.81 7.5 10.5 7.5Z" fill="none" stroke="#ffffff" stroke-width="1.9" stroke-linejoin="round"/>
    <path d="M17.25 7.75V12.25H21.75" fill="none" stroke="#ffffff" stroke-width="1.9" stroke-linejoin="round"/>
    <path d="M12.5 16.5H18.75M12.5 20H16.5" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round"/>
  </svg>`;
  return nativeImage.createFromDataURL(
    `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`,
  );
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

async function bootEmbeddedServer() {
  const isPackaged = app.isPackaged;
  const dataDir = isPackaged
    ? path.join(app.getPath("userData"), "data")
    : path.join(REPO_ROOT, "app-data");
  const webDistDir = isPackaged
    ? path.join(process.resourcesPath, "web", "dist")
    : path.join(REPO_ROOT, "apps", "web", "dist");
  const serverEntry = isPackaged
    ? path.join(process.resourcesPath, "server", "dist", "index.js")
    : path.join(REPO_ROOT, "apps", "server", "dist", "index.js");

  process.env.NODE_ENV = "production";
  process.env.PAPERSTATE_EMBEDDED = "1";
  process.env.PAPERSTATE_LOCAL_DESKTOP = "1";
  process.env.HOST = "127.0.0.1";
  process.env.PORT = "0";
  process.env.APP_DATA_DIR = dataDir;
  process.env.WEB_DIST_DIR = webDistDir;

  const { startServer } = await import(pathToFileURL(serverEntry).href);
  return startServer({ port: 0, host: "127.0.0.1" });
}

function createWindow(port) {
  const localOrigin = `http://127.0.0.1:${port}`;
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 960,
    minHeight: 640,
    title: "Paperstate",
    icon: createPaperstateIcon(),
    autoHideMenuBar: true,
    backgroundColor: "#0c0d10",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!url.startsWith(localOrigin)) {
      void shell.openExternal(url);
      return { action: "deny" };
    }
    return { action: "allow" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith(localOrigin)) {
      event.preventDefault();
      void shell.openExternal(url);
    }
  });

  void mainWindow.loadURL(localOrigin);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

ipcMain.handle("paperstate:pick-folder", async () => {
  const result = await dialog.showOpenDialog(mainWindow ?? undefined, {
    title: "Select local docs/ folder",
    properties: ["openDirectory", "createDirectory"],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle("paperstate:open-data-folder", async () => {
  const dataDir = process.env.APP_DATA_DIR;
  if (!dataDir) return false;
  await shell.openPath(dataDir);
  return true;
});

app.whenReady().then(async () => {
  try {
    serverHandle = await bootEmbeddedServer();
    createWindow(serverHandle.port);
  } catch (err) {
    dialog.showErrorBox(
      "Paperstate failed to start",
      err instanceof Error ? err.message : String(err),
    );
    app.quit();
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0 && serverHandle) {
    createWindow(serverHandle.port);
  }
});

app.on("before-quit", async () => {
  if (serverHandle) {
    try {
      await serverHandle.close();
    } catch {
      // ignore close errors on shutdown
    }
    serverHandle = null;
  }
});
