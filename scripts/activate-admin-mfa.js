const crypto = require("node:crypto");
const readline = require("node:readline/promises");

const {
    generateSecret,
    verifyCode
} = require("../src/security/totp");

const {
    encryptSecret
} = require("../src/security/totp-encryption");

const {
    adminPool
} = require("../src/database/admin-connection");

const {
    verifyPassword
} = require("../src/security/password");

async function run() {

    const rl = readline.createInterface({
        input:process.stdin,
        output:process.stdout
    });

    try {

        const email = process.env.ADMIN_SETUP_EMAIL;
        const password = process.env.ADMIN_SETUP_PASSWORD;

        const result = await adminPool.query(`
            SELECT *
            FROM identity.get_admin_login_context($1)
        `,[email]);

        const admin = result.rows[0];

        if (
            !admin ||
            admin.role !== "super_admin" ||
            !(await verifyPassword(
                password,
                admin.password_hash
            ))
        ) {
            throw new Error("ADMIN AUTHENTICATION FAILED");
        }

        delete process.env.ADMIN_SETUP_PASSWORD;

        const existing = await adminPool.query(`
            SELECT *
            FROM identity.get_admin_mfa_context($1)
        `,[admin.id]);

        if (existing.rowCount !== 0) {
            throw new Error("MFA ALREADY CONFIGURED");
        }

        const methodId = crypto.randomUUID();
        const secret = generateSecret();

        console.log("");
        console.log("Account: VELTORA");
        console.log("Type: Time based");
        console.log("Setup key: " + secret);
        console.log("");
        console.log("Add this key manually to your Authenticator.");
        console.log("Never share this key.");

        let accepted = null;

        for (let attempt=0;attempt<3;attempt++) {

            const code = (
                await rl.question("Enter Authenticator code: ")
            ).trim();

            accepted = verifyCode(secret,code);

            if (accepted !== null) break;

            console.log("Invalid code. Try again.");
        }

        if (accepted === null) {
            throw new Error("MFA VERIFICATION FAILED");
        }

        const encrypted = encryptSecret(
            secret,
            admin.id,
            methodId
        );

        const sql = `
BEGIN;

DO $$
BEGIN

    IF identity.create_admin_mfa(
        '${admin.id}'::uuid,
        '${methodId}'::uuid,
        decode('${encrypted.toString("hex")}','hex')
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'MFA ENROLLMENT FAILED';
    END IF;

    IF identity.accept_admin_mfa_step(
        '${admin.id}'::uuid,
        '${methodId}'::uuid,
        ${accepted.toString()}::bigint
    ) IS DISTINCT FROM TRUE THEN
        RAISE EXCEPTION 'MFA ACTIVATION FAILED';
    END IF;

END;
$$;

COMMIT;
`;

        const fs = require("node:fs");

        fs.writeFileSync(
            ".backups/admin-mfa-activation.sql",
            sql,
            {flag:"wx",mode:0o600}
        );

        console.log("PASS: Authenticator code verified");
        console.log("PASS: Encrypted enrollment prepared");

    } finally {

        rl.close();
        await adminPool.end();
    }
}

run().catch(error => {
    console.error("FAILED:",error.message);
    process.exitCode = 1;
});
