import parser from "cue-parser";
import fs from "fs";
import os from "os";
import path from "path";
import type { ScanFile } from "./types.js";

function cueParser(file: string): string[] | null {
    const cuesheet = parser.parse(file);
    return cuesheet.files?.flatMap((f) => (f.name ? [f.name] : [])) ?? null;
}

async function cueParserContent(content: string): Promise<string[] | null> {
    const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "ra-scan"));
    const tempFile = path.join(tempDir, "input.cue");
    try {
        await fs.promises.writeFile(tempFile, content, "utf8");
        return cueParser(tempFile);
    } finally {
        await fs.promises.rm(tempDir, { recursive: true, force: true });
    }
}

async function streamToString(stream: NodeJS.ReadableStream): Promise<string> {
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    return Buffer.concat(chunks).toString("utf8");
}

export async function getCueBinFiles(files: ScanFile[]): Promise<Set<ScanFile>> {
    const associatedFiles = new Set<ScanFile>();

    const fileMap = new Map(
        files.map((file) => [`${file.source}\0${path.posix.normalize(file.path)}`, file]),
    );

    for (const file of files) {
        if (!file.path.toLowerCase().endsWith(".cue")) continue;

        try {
            const content = await streamToString(file.getStream());
            const binFiles = await cueParserContent(content);

            if (!binFiles) continue;

            for (const bin of binFiles) {
                const binPath = path.posix.normalize(
                    path.posix.join(path.posix.dirname(file.path), bin.replace(/\\/g, "/")),
                );
                const associated = fileMap.get(`${file.source}\0${binPath}`);
                if (associated) associatedFiles.add(associated);
            }
        } catch (err) {
            console.warn(`Could not parse CUE file: ${file.path}`, err);
        }
    }

    return associatedFiles;
}
