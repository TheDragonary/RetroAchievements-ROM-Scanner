import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import { APP_DIR } from "./paths.js";
import type { ScanFile } from "./types.js";

const SEVEN_ZIP = path.join(APP_DIR, "bin", process.platform === "win32" ? "7za.exe" : "7za");

if (!fs.existsSync(SEVEN_ZIP)) throw new Error(`7-Zip binary not found at ${SEVEN_ZIP}`);

try {
    fs.chmodSync(SEVEN_ZIP, 0o755);
} catch (e) {}

const ARCHIVE_EXTS = [".zip", ".7z", ".rar"];

function isArchive(file: string): boolean {
    return ARCHIVE_EXTS.some((ext) => file.toLowerCase().endsWith(ext));
}

async function listArchive(input: string): Promise<{ name: string; size: number }[]> {
    return new Promise((resolve, reject) => {
        const proc = spawn(SEVEN_ZIP, ["l", "-slt", input]);

        let output = "";
        proc.stdout.on("data", (d) => (output += d.toString()));
        proc.stderr.on("data", (d) => console.error(d.toString()));

        proc.on("close", (code) => {
            if (code !== 0) return reject(new Error("7z list failed"));

            const files: { name: string; size: number }[] = [];

            const blocks = output.split("\n\n");
            for (const block of blocks) {
                const lines = block.split("\n");
                let name = "";
                let size = 0;

                for (const line of lines) {
                    if (line.startsWith("Path = ")) name = line.slice(7).trim();
                    if (line.startsWith("Size = ")) size = parseInt(line.slice(7).trim(), 10);
                }

                if (name && size > 0) files.push({ name, size });
            }

            resolve(files);
        });
    });
}

function streamFromArchive(archive: string, file: string): NodeJS.ReadableStream {
    const proc = spawn(SEVEN_ZIP, ["e", "-so", archive, file]);
    if (!proc.stdout) throw new Error("Failed to get stdout from 7z");
    return proc.stdout;
}

function streamFromFile(file: string): NodeJS.ReadableStream {
    return fs.createReadStream(file);
}

export async function* scanSource(input: string, root: string = input): AsyncGenerator<ScanFile> {
    const relative = path.relative(root, input).replace(/\\/g, "/");
    const stat = fs.statSync(input);

    if (stat.isDirectory()) {
        for (const file of fs.readdirSync(input)) {
            yield* scanSource(path.join(input, file), root);
        }
        return;
    }

    if (isArchive(input)) {
        const files = await listArchive(input).catch(() => {
            console.warn(`Skipping unreadable archive: ${input}`);
            return [];
        });

        for (const file of files) {
            if (file.name.endsWith("/") || file.name.endsWith("\\")) continue;

            yield {
                path: file.name.replace(/\\/g, "/"),
                size: file.size,
                source: input,
                getStream: () => streamFromArchive(input, file.name),
            };
        }

        return;
    }

    yield {
        path: relative,
        size: stat.size,
        source: root,
        localPath: input,
        getStream: () => streamFromFile(input),
    };
}
