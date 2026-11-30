const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const { pool } = require("./src/database/connection");
const { adminPool } = require("./src/database/admin-connection");

async function run() {

    const admin = randomUUID();
    const member = randomUUID();
    const document = randomUUID();

    const checks = [
        [
            "SELECT identity.admin_review_identity($1,$2,$3,$4)",
            [admin,member,document,"approved"]
        ],
        [
            "SELECT identity.admin_change_member_status($1,$2,$3,$4,$5)",
            [admin,member,"pending","approved","Local test"]
        ],
        [
            "SELECT * FROM identity.admin_identity_context($1,$2)",
            [admin,member]
        ]
    ];

    let passed = 0;

    for (const [sql,params] of checks) {

        await assert.rejects(
            () => pool.query(sql,params),
            error => error.code === "42501"
        );

        passed++;

        await assert.rejects(
            () => adminPool.query(sql,params),
            error => error.code === "42501"
        );

        passed++;
    }

    console.log("PASS: Member application cannot review identities");
    console.log("PASS: Unauthorized status changes rejected");
    console.log("PASS: Unauthorized document access rejected");
    console.log("TOTAL: "+passed+" CHECKS PASSED");
}

run()
.catch(error => {
    console.error("FAILED:",error.message);
    process.exitCode = 1;
})
.finally(async () => {
    await Promise.all([
        pool.end(),
        adminPool.end()
    ]);
});
