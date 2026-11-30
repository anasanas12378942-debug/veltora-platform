require("dotenv").config();

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { pool } = require("./src/database/connection");

async function run() {
    const sid = crypto.randomUUID();

    try {
        await pool.query(`
            INSERT INTO security.sessions
            (sid,sess,expire)
            VALUES ($1,$2,now()+interval '1 hour')
        `,[sid,JSON.stringify({test:true})]);

        console.log("PASS: Session storage");

        const result = await pool.query(`
            SELECT sess FROM security.sessions
            WHERE sid=$1
        `,[sid]);

        assert.equal(result.rows[0].sess.test,true);

        console.log("PASS: Session retrieval");

        await pool.query(`
            UPDATE security.sessions
            SET sess=$2
            WHERE sid=$1
        `,[sid,JSON.stringify({test:"updated"})]);

        const updated = await pool.query(`
            SELECT sess FROM security.sessions
            WHERE sid=$1
        `,[sid]);

        assert.equal(updated.rows[0].sess.test,"updated");

        console.log("PASS: Session update");

        await pool.query(`
            DELETE FROM security.sessions WHERE sid=$1
        `,[sid]);

        const removed = await pool.query(`
            SELECT sid FROM security.sessions WHERE sid=$1
        `,[sid]);

        assert.equal(removed.rowCount,0);

        console.log("PASS: Session deletion");
        console.log("VELTORA SESSION STORAGE VERIFIED");

    } finally {
        try {
            await pool.query(
                "DELETE FROM security.sessions WHERE sid=$1",
                [sid]
            );
        } finally {
            await pool.end();
        }
    }
}

run().catch(error => {
    console.error("FAILED:",error.message);
    process.exitCode=1;
});
