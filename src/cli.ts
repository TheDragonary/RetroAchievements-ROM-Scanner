#!/usr/bin/env node

import { Command } from "commander";
import envPaths from "env-paths";
import fs from "fs";
import { runScanner } from "./index.js";
import { API_DIR, HASH_DIR } from "./paths.js";

const program = new Command();
const paths = envPaths("ra-scan");

function createDirs() {
    fs.mkdirSync(API_DIR, { recursive: true });
    fs.mkdirSync(HASH_DIR, { recursive: true });
}

function removeDir(dir: string) {
    if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

program
    .name("ra-scan")
    .description("Scan ROM folders for RetroAchievements compatibility")
    .version("0.2.5")
    .argument("<roms>", "ROM folder to scan")
    .option("-k, --api-key <key>", "RetroAchievements API key")
    .option("-A, --clear-api", "clear API cache")
    .option("-C, --clear-hashes", "clear stored ROM hashes")
    .action(async (roms, options) => {
        if (options.clearApi) {
            console.log("Clearing API:", paths.cache);
            removeDir(API_DIR);
        }

        if (options.clearHashes) {
            console.log("Clearing hashes:", HASH_DIR);
            removeDir(HASH_DIR);
        }

        createDirs();
        await runScanner(roms, options.apiKey);
    })
    .showHelpAfterError()
    .parseAsync();
