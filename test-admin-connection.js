const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const {
    adminPool
} = require("./src/database/admin-connection");

const {
    pool
} = require("./src/database/connection");

async function denied(client,sql,params=[]) {

    await assert.rejects(
        () => client.query(sql,params),
        error => error.code === "42501"
    );
}

async function run() {

    const result = await adminPool.query(`
        SELECT
            current_user AS username,
            current_database() AS database
    `);

    assert.equal(
        result.rows[0].username,
        "veltora_admin_auth"
    );

    assert.equal(
        result.rows[0].database,
        "veltora"
    );

    console.log("PASS: Independent administrator connection");

    const context = await adminPool.query(`
        SELECT *
        FROM identity.get_admin_login_context($1)
    `,["nonexistent@example.invalid"]);

    assert.equal(context.rowCount,0);

    console.log("PASS: Administrator login function accessible");

    const id = crypto.randomUUID();

    const admin = await adminPool.query(`
        SELECT *
        FROM identity.get_admin_context($1)
    `,[id]);

    assert.equal(admin.rowCount,0);

    console.log("PASS: Unknown administrator rejected");

    const mfa = await adminPool.query(`
        SELECT *
        FROM identity.get_admin_mfa_context($1)
    `,[id]);

    assert.equal(mfa.rowCount,0);

    console.log("PASS: MFA context function accessible");

    const step = await adminPool.query(`
        SELECT identity.accept_admin_mfa_step(
            $1,$2,$3
        ) AS accepted
    `,[
        id,
        crypto.randomUUID(),
        Math.floor(Date.now()/30000)
    ]);

    assert.equal(step.rows[0].accepted,false);

    console.log("PASS: Invalid MFA verification rejected");

    await denied(
        adminPool,
        "SELECT * FROM identity.users LIMIT 1"
    );

    console.log("PASS: Direct user table access denied");

    await denied(
        adminPool,
        "SELECT * FROM identity.admin_mfa_methods LIMIT 1"
    );

    console.log("PASS: Direct MFA table access denied");

    await denied(
        adminPool,
        "SELECT identity.create_admin_mfa($1,$2,$3)",
        [id,crypto.randomUUID(),Buffer.alloc(61)]
    );

    console.log("PASS: Unauthorized enrollment denied");

    await denied(
        pool,
        "SELECT * FROM identity.get_admin_context($1)",
        [id]
    );

    console.log("PASS: Member application admin access denied");

    await denied(
        pool,
        "SELECT * FROM identity.get_admin_mfa_context($1)",
        [id]
    );

    console.log("PASS: Member application MFA access denied");

    await denied(
        adminPool,
        "SELECT * FROM identity.get_member_context($1)",
        [id]
    );

    console.log("PASS: Admin authentication role member access denied");

    console.log("TOTAL: 11 CHECKS PASSED");
    console.log("VELTORA ADMIN CONNECTION VERIFIED");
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
