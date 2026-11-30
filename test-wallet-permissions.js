require("dotenv").config();

const assert=require("node:assert/strict");
const {pool}=require("./src/database/connection");
const {adminPool}=require("./src/database/admin-connection");

async function denied(connection,sql){

    await assert.rejects(
        connection.query(sql),
        error=>error.code==="42501"
    );
}

async function main(){

    await denied(pool,"SELECT * FROM finance.accounts");

    await denied(pool,"SELECT * FROM finance.journal_lines");

    await denied(pool,"SELECT * FROM finance.payment_requests");

    await denied(
        pool,
        "SELECT finance.admin_financial_summary(gen_random_uuid())"
    );

    await denied(
        pool,
        "SELECT * FROM finance.member_wallet(gen_random_uuid())"
    );

    await denied(
        pool,
        "SELECT * FROM finance.member_wallet_history(gen_random_uuid())"
    );

    await denied(
        adminPool,
        "SELECT finance.admin_financial_summary(gen_random_uuid())"
    );

    await denied(
        adminPool,
        "SELECT * FROM finance.journal_entries"
    );

    console.log("PASS: 8 FINANCIAL PERMISSION CHECKS");
}

main().catch(error=>{

    console.error(error.message);
    process.exitCode=1;

}).finally(async()=>{

    await Promise.all([
        pool.end(),
        adminPool.end()
    ]);
});
