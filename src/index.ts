import fs from "fs";
import path from "path";
import { buildAllHashDatabases, globalHashMap } from "./api.js";
import { buildCache, cleanCache } from "./cache.js";
import { getCueBinFiles } from "./cueParser.js";
import { detectConsole, getSystem } from "./detectSystems.js";
import { isRomFile } from "./filterRoms.js";
import { handleDuplicates } from "./handleDuplicates.js";
import { raHashInput } from "./hasher.js";
import { hashCachePath } from "./paths.js";
import { scanSource } from "./scanSource.js";
import { systems } from "./systemsMap.js";
import type { ScanFile } from "./types.js";

export async function runScanner(romFolder: string, apiKey?: string) {
    if (apiKey) await buildAllHashDatabases(apiKey);

    const hashCache = buildCache();
    cleanCache(hashCache);

    const files: ScanFile[] = [];

    for await (const file of scanSource(romFolder)) {
        if (isRomFile(file.path)) files.push(file);
    }

    const cueMap = await getCueBinFiles(files);
    const associatedFiles = new Set([...cueMap.values()].flat());
    const scanFiles = files.filter((file) => !associatedFiles.has(file));

    const hashIndex = new Map<string, ScanFile[]>();
    const supportedGames = new Map<string, string>();
    const unsupportedGames = new Map<string, string>();

    let i = 0;
    let errors = 0;
    const total = scanFiles.length;

    for (const file of scanFiles) {
        i++;

        const progress = `[${i}/${total}]`;
        const name = path.basename(file.path);
        const size = file.size;
        const consoleId = detectConsole(file.path);

        if (!consoleId) {
            errors++;
            console.log(`${progress} ❌ Unknown console: ${file.path}`);
            continue;
        }

        let consoleName =
            (typeof consoleId == "number" ? getSystem(consoleId)?.shortName : null) ?? "UNKNOWN";

        const cacheKey = JSON.stringify([file.source, file.path]);
        const cached = hashCache.get(cacheKey);
        let hash = cached?.size === size ? cached.hash : null;

        if (!hash) {
            try {
                process.stdout.write(
                    `${progress} 🔄 ${consoleName.padEnd(8)} ${name} -> Hashing...`,
                );

                const associated = cueMap.get(file) ?? [];

                if (typeof consoleId == "number") {
                    hash = await raHashInput(
                        consoleId,
                        file.localPath ?? file.getStream(),
                        file.path,
                        associated,
                    );
                } else {
                    for (const id of consoleId) {
                        try {
                            const h = await raHashInput(
                                id,
                                file.localPath ?? file.getStream(),
                                file.path,
                                associated,
                            );

                            if (globalHashMap.has(h)) {
                                hash = h;
                                break;
                            }
                        } catch {
                            continue;
                        }
                    }
                }
            } catch (err) {
                if (err instanceof Error) {
                    errors++;
                    process.stdout.clearLine(0);
                    process.stdout.cursorTo(0);
                    console.log(
                        `${progress} ❌ ${consoleName.padEnd(8)} ${name} -> ${err.message}`,
                    );
                }
            }
        }

        if (!hash) continue;

        hashCache.set(cacheKey, { hash, size });

        const game = globalHashMap.get(hash);

        if (game) supportedGames.set(cacheKey, hash);
        else unsupportedGames.set(cacheKey, hash);

        if (!hashIndex.has(hash)) hashIndex.set(hash, []);
        hashIndex.get(hash)!.push(file);

        const normalisedName = game?.ConsoleName.toLowerCase();

        const matches = systems
            .flatMap((system) =>
                system.names.map((n) => ({
                    system,
                    name: n.toLowerCase(),
                })),
            )
            .filter(({ name }) => normalisedName?.includes(name))
            .sort((a, b) => b.name.length - a.name.length);

        consoleName = matches[0]?.system.shortName ?? consoleName;

        process.stdout.clearLine(0);
        process.stdout.cursorTo(0);
        console.log(
            `${progress} ${game ? "✅" : "❌"} ${consoleName.padEnd(8)} ${name} -> ${game?.Title ?? "Not supported"} ${game ? `[${game.NumAchievements} Achievements]` : ""}`,
        );
    }

    console.log("\nScan complete");
    console.log(`\nSupported games: ${supportedGames.size}`);
    console.log(`Unsupported games: ${unsupportedGames.size}`);
    if (errors > 0) console.log(`Errors: ${errors}`);

    handleDuplicates(hashIndex, supportedGames, unsupportedGames, globalHashMap);

    const getReadablePaths = (games: Map<string, string>) =>
        [...games.keys()].map((key) => (JSON.parse(key) as [string, string])[1]);

    fs.writeFileSync(hashCachePath, JSON.stringify(Object.fromEntries(hashCache), null, 2));

    fs.writeFileSync(
        path.join(process.cwd(), "supported_games.txt"),
        getReadablePaths(supportedGames).join("\n"),
    );

    fs.writeFileSync(
        path.join(process.cwd(), "unsupported_games.txt"),
        getReadablePaths(unsupportedGames).join("\n"),
    );
}
