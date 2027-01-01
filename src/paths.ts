import envPaths from "env-paths";
import path from "path";

const paths = envPaths("ra-scan");

export const APP_DIR = getAppDir();
export const CACHE_DIR = paths.cache;
export const API_DIR = path.join(CACHE_DIR, "api");
export const HASH_DIR = path.join(CACHE_DIR, "hash");

export const consolesPath = path.join(API_DIR, "consoles.json");
export const hashCachePath = path.join(HASH_DIR, "hash_cache.json");

function getAppDir(): string {
    if (process.execPath.endsWith("ra-scan") || process.execPath.endsWith("ra-scan.exe")) {
        return path.dirname(process.execPath);
    }
    return path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
}

export function getRelative(romFolder: string, file: string) {
    return path.relative(romFolder, file).replace(/\\/g, "/");
}
