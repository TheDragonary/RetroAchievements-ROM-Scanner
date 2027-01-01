import { execFile } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import { pipeline } from "stream/promises";
import { promisify } from "util";
import { APP_DIR } from "./paths.js";
import type { ScanFile } from "./types.js";

const execFileAsync = promisify(execFile);

const HASHER = path.join(
    APP_DIR,
    "bin",
    process.platform === "win32" ? "RAHasher.exe" : "RAHasher",
);

const DOLPHIN_TOOL = path.join(
    APP_DIR,
    "bin",
    process.platform === "win32" ? "DolphinTool.exe" : "dolphin-tool",
);

if (!fs.existsSync(HASHER)) throw new Error(`RAHasher binary not found at ${HASHER}`);

if (!fs.existsSync(DOLPHIN_TOOL))
    throw new Error(`DolphinTool binary not found at ${DOLPHIN_TOOL}`);

export async function raHash(consoleId: number, file: string): Promise<string> {
    const { stdout } = await execFileAsync(HASHER, [consoleId.toString(), file]);
    if (stdout) return stdout.trim().toLowerCase();
    else throw new Error("Failed to hash file");
}

export async function hashRvz(file: string): Promise<string> {
    const { stdout } = await execFileAsync(DOLPHIN_TOOL, ["verify", "-a", "rchash", "-i", file]);
    if (stdout) return stdout.trim().toLowerCase();
    else throw new Error("Failed to hash RVZ file");
}

export async function raHashInput(
    consoleId: number,
    input: string | NodeJS.ReadableStream,
    filename: string,
    associatedFiles: ScanFile[] = [],
): Promise<string> {
    const ext = path.extname(filename).toLowerCase();

    if (typeof input === "string") {
        if (ext === ".rvz") return hashRvz(input);
        return raHash(consoleId, input);
    }

    const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), "rom-"));

    try {
        const writeStream = async (stream: NodeJS.ReadableStream, relativePath: string) => {
            const normalised = path.posix.normalize(relativePath.replace(/\\/g, "/"));

            if (
                !normalised ||
                normalised === "." ||
                path.posix.isAbsolute(normalised) ||
                /^[a-zA-Z]:/.test(normalised) ||
                normalised === ".." ||
                normalised.startsWith("../")
            ) {
                throw new Error(`Invalid temporary file path: ${relativePath}`);
            }

            const output = path.join(tempDir, ...normalised.split("/"));

            await fs.promises.mkdir(path.dirname(output), { recursive: true });
            await pipeline(stream, fs.createWriteStream(output));

            return output;
        };

        const tempPath = await writeStream(input, filename);

        if (ext === ".cue") {
            for (const file of associatedFiles) {
                await writeStream(file.getStream(), file.path);
            }
        }

        if (ext === ".rvz") return await hashRvz(tempPath);

        return await raHash(consoleId, tempPath);
    } finally {
        await fs.promises.rm(tempDir, { recursive: true, force: true });
    }
}
