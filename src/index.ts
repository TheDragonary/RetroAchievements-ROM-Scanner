import fs from "fs";
import path from "path";
import { buildAllHashDatabases, globalHashMap } from "./api.js";
import { buildCache, cleanCache, cleanHashIndex } from "./cache.js";
import { getCueBinFiles } from "./cueParser.js";
import { detectConsole, getSystem } from "./detectSystems.js";
import { isRomFile } from "./filterRoms.js";
import { handleDuplicates } from "./handleDuplicates.js";
import { raHashInput } from "./hasher.js";
import { hashHistoryPath, hashIndexPath, supportedPath, unsupportedPath } from "./paths.js";
import { scanSource } from "./scanSource.js";
import { systems } from "./systemsMap.js";
import type { ScanFile } from "./types.js";

export async function runScanner(romFolder: string, apiKey?: string) {
    if (apiKey) await buildAllHashDatabases(apiKey);

    const { supportedGames, unsupportedGames, hashIndex, hashHistory } = buildCache();

    cleanCache(supportedGames, romFolder);
    cleanCache(unsupportedGames, romFolder);
    cleanHashIndex(hashIndex, romFolder);

    const files: ScanFile[] = [];

    for await (const file of scanSource(romFolder)) {
        if (isRomFile(file.path)) files.push(file);
    }

    const cueMap = await getCueBinFiles(files);
    const associatedFiles = new Set([...cueMap.values()].flat());
    const scanFiles = files.filter((file) => !associatedFiles.has(file));

    let i = 0;
    let errors = 0;
    const total = scanFiles.length;

    for await (const file of scanFiles) {
        if (!isRomFile(file.path)) continue;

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

        const historyKey = `${file.path}:${size}:${file.source}`;
        const cached = hashHistory.get(historyKey);
        const supportedHash = supportedGames.get(file.path);
        const unsupportedHash = unsupportedGames.get(file.path);
        let hash = supportedHash ?? unsupportedHash ?? null;
        if (!hash && cached && cached.size === size) hash = cached.hash;
        if (supportedHash && !globalHashMap.has(supportedHash)) hash = null;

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

        const game = globalHashMap.get(hash);

        if (!hashIndex.has(hash)) hashIndex.set(hash, []);
        const list = hashIndex.get(hash)!;
        const set = new Set(list);
        set.add(file.path);
        hashIndex.set(hash, [...set]);

        if (game) supportedGames.set(file.path, hash);
        else unsupportedGames.set(file.path, hash);
        hashHistory.set(historyKey, { hash, size });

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

    fs.writeFileSync(supportedPath, JSON.stringify(Object.fromEntries(supportedGames), null, 2));
    fs.writeFileSync(
        unsupportedPath,
        JSON.stringify(Object.fromEntries(unsupportedGames), null, 2),
    );
    fs.writeFileSync(hashIndexPath, JSON.stringify(Object.fromEntries(hashIndex), null, 2));
    fs.writeFileSync(hashHistoryPath, JSON.stringify(Object.fromEntries(hashHistory), null, 2));
    fs.writeFileSync(
        path.join(process.cwd(), "supported_games.txt"),
        Array.from(supportedGames.keys()).join("\n"),
    );
    fs.writeFileSync(
        path.join(process.cwd(), "unsupported_games.txt"),
        Array.from(unsupportedGames.keys()).join("\n"),
    );
}
