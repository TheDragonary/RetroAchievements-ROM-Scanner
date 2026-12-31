import path from "path";
import { systems } from "./systemsMap.js";
import type { SystemDetection } from "./types.js";

function normalise(str: string) {
    return str
        .toLowerCase()
        .replace(/[^a-z0-9 ]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function normaliseExt(ext: string) {
    return ext.startsWith(".") ? ext.toLowerCase() : "." + ext.toLowerCase();
}

const extensionLookup = new Map<string, number[]>();
const folderLookup = new Map<string, number>();
const idMap = new Map<number, SystemDetection>();

for (const system of systems) {
    idMap.set(system.id, system);

    for (const name of system.names) {
        folderLookup.set(normalise(name), system.id);
    }

    for (const ext of system.extensions) {
        const e = normaliseExt(ext);

        if (!extensionLookup.has(e)) {
            extensionLookup.set(e, []);
        }

        extensionLookup.get(e)!.push(system.id);
    }
}

const folderAliasesSorted = [...folderLookup.entries()].sort(([a], [b]) => b.length - a.length);

function detectSystemFromFolder(folder: string): number | null {
    const name = normalise(folder);

    for (const [alias, id] of folderAliasesSorted) {
        if (name.includes(alias)) return id;
    }

    return null;
}

function detectSystemFromExtension(ext: string): number[] {
    return extensionLookup.get(normaliseExt(ext)) ?? [];
}

export function detectConsole(file: string): number | number[] | null {
    const parts = file.split("/");

    for (const part of parts.slice(0, -1).reverse()) {
        const system = detectSystemFromFolder(part);
        if (system) return system;
    }

    const ext = path.extname(file);
    const possible = detectSystemFromExtension(ext);
    if (possible.length >= 1) return possible ?? null;

    return null;
}

export function getSystem(id: number): SystemDetection | null {
    return idMap.get(id) ?? null;
}
