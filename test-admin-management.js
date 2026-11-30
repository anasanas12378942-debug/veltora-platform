const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const {
    adminPool
} = require("./src/database/admin-connection");

const {
    pool
} = require("./src/database/connection");

async function run() {

    const id = crypto.randomUUID();

    const functions = [
        "SELECT * FROM identity.admin_list_members($1,100,0)",
        "SELECT identity.admin_member_statistics($1)",
        "SELECT * FROM identity.admin_recent_events($1)"
    ];

    for (const sql of functions) {

        await assert.rejects(
            () => pool.query(sql,[id]),
            error => error.code === "42501"
        );

        await assert.rejects(
            () => adminPool.query(sql,[id]),
            error => error.code === "42501"
        );
    }

    console.log("PASS: Member application access denied");
    console.log("PASS: Unauthorized administrator rejected");

    await assert.rejects(
        () => adminPool.query(
            "SELECT * FROM identity.users LIMIT 1"
        ),
        error => error.code === "42501"
    );

    console.log("PASS: Direct member table access denied");
    console.log("TOTAL: 7 CHECKS PASSED");
    console.log("VELTORA ADMIN MANAGEMENT FOUNDATION VERIFIED");
}

run()
.catch(error => {
    console.error("FAILED:",error.message);
    process.exitCode = 1;
})
.finally(async () => {
    await Promise.all([
        adminPool.end(),
        pool.end()
    ]);
});
