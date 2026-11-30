"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const runtime = require("./runtime");
const storage = require("./storage");
const { pool } = require("../database/connection");
const { adminPool } = require("../database/admin-connection");

async function verifyCloudStartup() {

    if (!runtime.production) return;

    if (storage.root !== "/var/data/veltora") {
        throw new Error("INVALID CLOUD STORAGE ROOT");
    }

    const mounts = await fs.readFile(
        "/proc/self/mountinfo","utf8"
    );

    const mounted = mounts.split("\n").some(line =>
        line.split(" ")[4] === storage.root
    );

    if (!mounted) {
        throw new Error("PERSISTENT DISK NOT MOUNTED");
    }

    await fs.mkdir(storage.identity,{
        recursive:true,
        mode:0o700
    });

    const testFile = path.join(
        storage.root,
        ".startup-" + crypto.randomUUID()
    );

    const sample = crypto.randomBytes(32);

    try {

        await fs.writeFile(testFile,sample,{
            flag:"wx",
            mode:0o600
        });

        const saved = await fs.readFile(testFile);

        if (!sample.equals(saved)) {
            throw new Error("STORAGE VERIFICATION FAILED");
        }

    } finally {
        await fs.unlink(testFile).catch(()=>{});
    }

    console.log("PERSISTENT STORAGE: PASS");

    for (const [db,expected] of [
        [pool,"veltora_app"],
        [adminPool,"veltora_admin_auth"]
    ]) {

        const result = await db.query(`
            SELECT current_user AS username,
                   current_database() AS database,
                   ssl
            FROM pg_stat_ssl
            WHERE pid=pg_backend_pid()
        `);

        const row = result.rows[0];

        if (
            !row ||
            row.username !== expected ||
            row.database !== "veltora" ||
            row.ssl !== true
        ) {
            throw new Error("DATABASE VERIFICATION FAILED");
        }

        console.log(expected + ": PASS");
    }

    console.log("CLOUD STARTUP VERIFICATION: PASS");
}

module.exports = verifyCloudStartup;