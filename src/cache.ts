import fs from "fs";
import path from "path";
import { hashCachePath } from "./paths.js";

export type HashCache = Map<string, { hash: string; size: number }>;

export function buildCache(): HashCache {
    if (!fs.existsSync(hashCachePath)) return new Map();
    return new Map(Object.entries(JSON.parse(fs.readFileSync(hashCachePath, "utf8"))));
}

export function cleanCache(cache: HashCache) {
    for (const [key] of cache) {
        const [source, filePath] = JSON.parse(key) as [string, string];

        if (!fs.existsSync(source)) {
            cache.delete(key);
            continue;
        }

        if (fs.statSync(source).isDirectory() && !fs.existsSync(path.join(source, filePath))) {
            cache.delete(key);
        }
    }
}
