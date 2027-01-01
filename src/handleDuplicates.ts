import fs from "fs";
import type { Game, ScanFile } from "./types.js";

function getDisplayPath(file: ScanFile): string {
    if (file.localPath) return file.path;
    return `${file.source} → ${file.path}`;
}

export function handleDuplicates(
    hashIndex: Map<string, ScanFile[]>,
    supportedGames: Map<string, string>,
    unsupportedGames: Map<string, string>,
    globalHashMap: Map<string, Game>,
): Map<string, string> {
    const duplicateGames = new Map<string, string>();
    const duplicateGroups = [...hashIndex.values()].filter((files) => files.length > 1).length;

    console.log(`Duplicate games: ${duplicateGroups}`);

    for (const [hash, files] of hashIndex) {
        if (files.length <= 1) continue;

        const sortedFiles = [...files].sort(
            (a, b) => Number(!!b.localPath) - Number(!!a.localPath),
        );

        const [original, ...dupes] = sortedFiles;
        if (!original) continue;

        const game = globalHashMap.get(hash);
        console.log(`\n${game?.Title ?? "Unknown Game"}`);
        console.log(`+ Original: ${getDisplayPath(original)}`);

        duplicateGames.set(JSON.stringify([original.source, original.path]), hash);

        for (const file of dupes) {
            console.log(`  - ${getDisplayPath(file)}`);
            const key = JSON.stringify([file.source, file.path]);
            duplicateGames.set(key, hash);
            supportedGames.delete(key);
            unsupportedGames.delete(key);
        }
    }

    if (duplicateGames.size > 0) {
        fs.writeFileSync(
            "duplicate_games.txt",
            [...duplicateGames.keys()]
                .map((key) => (JSON.parse(key) as [string, string])[1])
                .join("\n"),
        );
    } else {
        if (fs.existsSync("duplicate_games.txt")) fs.unlinkSync("duplicate_games.txt");
    }

    return duplicateGames;
}
