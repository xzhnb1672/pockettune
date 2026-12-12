import { cp, mkdir, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";

const currentFile = fileURLToPath(import.meta.url);
const rootDir = path.resolve(path.dirname(currentFile), "..");

const pluginRoot = await realpath(path.join(rootDir, "node_modules", "nodejs-mobile-cordova"));
const androidRoot = path.join(rootDir, "android");
const generatedPluginRoot = path.join(androidRoot, "capacitor-cordova-android-plugins");
const generatedBridgeRoot = path.join(
  generatedPluginRoot,
  "src",
  "main",
  "libs",
  "cdvnodejsmobile",
);
const pluginLibnodeRoot = path.join(pluginRoot, "libs", "android", "libnode");
const pluginAssetsRoot = path.join(pluginRoot, "install", "nodejs-mobile-cordova-assets");
const embeddedNodeProjectRoot = path.join(rootDir, "dist", "capacitor", "nodejs-project");
const appAssetsRoot = path.join(androidRoot, "app", "src", "main", "assets");
const appAssetProjectRoot = path.join(appAssetsRoot, "www", "nodejs-project");
const embeddedVendorRoot = path.join(embeddedNodeProjectRoot, "vendor");
const appAssetVendorRoot = path.join(appAssetProjectRoot, "vendor");
const embeddedVendorNodeModulesRoot = path.join(embeddedVendorRoot, "node_modules");
const appAssetVendorNodeModulesRoot = path.join(appAssetVendorRoot, "node_modules");
const appPluginAssetsRoot = path.join(appAssetsRoot, "nodejs-mobile-cordova-assets");
const generatedNodeJsFile = path.join(
  generatedPluginRoot,
  "src",
  "main",
  "java",
  "com",
  "janeasystems",
  "cdvnodejsmobile",
  "NodeJS.java",
);

const targetRoots = [
  path.join(androidRoot, "app", "libs", "cdvnodejsmobile"),
  path.join(generatedPluginRoot, "libs", "cdvnodejsmobile"),
];

const ensureNodeJsPatched = async () => {
  const original = await readFile(generatedNodeJsFile, "utf8");
  let patched = original.replace(
    "if (BuildConfig.DEBUG) {",
    "if (Log.isLoggable(LOGTAG, Log.DEBUG)) {",
  );
  // 把 App 私有可写目录（filesDir）通过环境变量传给 Node，用于 QQ/酷狗会话持久化。
  // 必须在 cap sync 覆盖生成文件后重新注入，故放在这里做幂等补齐。
  if (!patched.includes('Os.setenv("SP_DATA_DIR"')) {
    patched = patched.replace(
      "    filesDir = context.getFilesDir().getAbsolutePath();\n",
      '    filesDir = context.getFilesDir().getAbsolutePath();\n' +
        "    try {\n" +
        '      Os.setenv("SP_DATA_DIR", filesDir, true);\n' +
        "    } catch (ErrnoException e) {\n" +
        "      e.printStackTrace();\n" +
        "    }\n",
    );
  }
  if (patched !== original) {
    await writeFile(generatedNodeJsFile, patched, "utf8");
  }
};

const inflateLibnodeBinaries = async (targetRoot: string) => {
  const abiDirs = await realpath(path.join(targetRoot, "libnode", "bin")).catch(() => "");
  if (!abiDirs) return;

  for (const abi of ["arm64-v8a", "armeabi-v7a", "x86", "x86_64"]) {
    const gzPath = path.join(targetRoot, "libnode", "bin", abi, "libnode.so.gz");
    const soPath = path.join(targetRoot, "libnode", "bin", abi, "libnode.so");
    const gzBuffer = await readFile(gzPath);
    await writeFile(soPath, gunzipSync(gzBuffer));
  }
};

const syncDirectoryContents = async (sourceRoot: string, targetRoot: string) => {
  await mkdir(targetRoot, { recursive: true });
  const entries = await readdir(sourceRoot, { withFileTypes: true });

  for (const entry of entries) {
    const sourcePath = path.join(sourceRoot, entry.name);
    const targetPath = path.join(targetRoot, entry.name);
    await rm(targetPath, { recursive: true, force: true });
    await cp(sourcePath, targetPath, {
      recursive: true,
      dereference: false,
      verbatimSymlinks: true,
    });
  }
};

const syncEmbeddedNodeAssets = async () => {
  await mkdir(path.join(appAssetsRoot, "www"), { recursive: true });
  await rm(appAssetProjectRoot, { recursive: true, force: true });
  await mkdir(appAssetProjectRoot, { recursive: true });
  await cp(
    path.join(embeddedNodeProjectRoot, "main.js"),
    path.join(appAssetProjectRoot, "main.js"),
  );
  await cp(
    path.join(embeddedNodeProjectRoot, "package.json"),
    path.join(appAssetProjectRoot, "package.json"),
  );
  await rm(appAssetVendorRoot, { recursive: true, force: true });
  await syncDirectoryContents(embeddedVendorRoot, appAssetVendorRoot);
  await syncDirectoryContents(embeddedVendorNodeModulesRoot, appAssetVendorNodeModulesRoot);

  await rm(appPluginAssetsRoot, { recursive: true, force: true });
  await cp(pluginAssetsRoot, appPluginAssetsRoot, {
    recursive: true,
    dereference: false,
    verbatimSymlinks: true,
  });
};

for (const targetRoot of targetRoots) {
  await mkdir(path.dirname(targetRoot), { recursive: true });
  await rm(targetRoot, { recursive: true, force: true });
  await cp(generatedBridgeRoot, targetRoot, {
    recursive: true,
    dereference: false,
    verbatimSymlinks: true,
  });
  await rm(path.join(targetRoot, "libnode"), { recursive: true, force: true });
  await cp(pluginLibnodeRoot, path.join(targetRoot, "libnode"), {
    recursive: true,
    dereference: false,
    verbatimSymlinks: true,
  });
  await inflateLibnodeBinaries(targetRoot);
}

await ensureNodeJsPatched();
await syncEmbeddedNodeAssets();

console.log("Prepared Android embedded nodejs-mobile assets.");
