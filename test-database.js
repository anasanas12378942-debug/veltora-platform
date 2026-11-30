require("dotenv").config();

const assert = require("node:assert/strict");
const { pool, healthCheck } = require("./src/database/connection");

async function run() {
    try {
        assert.equal(await healthCheck(), true);

        console.log("PASS: Database connection");

        const result = await pool.query(`
            SELECT
                rolsuper,
                rolcreatedb,
                rolcreaterole,
                rolreplication,
                rolbypassrls
            FROM pg_catalog.pg_roles
            WHERE rolname = current_user
        `);

        const role = result.rows[0];

        for (const value of Object.values(role)) {
            assert.equal(value, false);
        }

        console.log("PASS: Restricted database role");

        const permissions = await pool.query(`
            SELECT has_table_privilege(
                current_user,
                (SELECT c.oid FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'identity' AND c.relname = 'users'),
                'SELECT,INSERT,UPDATE,DELETE'
            ) AS allowed
        `);

        assert.equal(permissions.rows[0].allowed,false);

        console.log("PASS: No direct access to member records");
        console.log("VELTORA DATABASE CONNECTION VERIFIED");
    } finally {
        await pool.end();
    }
}

run().catch(error => {
    console.error("FAILED:",error.message);
    process.exitCode = 1;
});
