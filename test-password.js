const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const {
    validatePassword,
    hashPassword,
    verifyPassword
} = require("./src/security/password");

async function run() {
    const password = crypto.randomBytes(24).toString("hex");

    assert.equal(validatePassword(password),true);
    assert.equal(validatePassword("short"),false);
    assert.equal(validatePassword("a".repeat(73)),false);
    assert.equal(validatePassword(null),false);

    console.log("PASS: Password validation");

    const first = await hashPassword(password);
    const second = await hashPassword(password);

    assert.notEqual(first,second);
    assert.notEqual(first,password);

    console.log("PASS: Random password salts");

    assert.equal(
        await verifyPassword(password,first),true
    );

    console.log("PASS: Correct password verification");

    assert.equal(
        await verifyPassword(password+"wrong",first),false
    );

    console.log("PASS: Incorrect password rejected");

    assert.equal(
        await verifyPassword(password,"invalid"),false
    );

    console.log("PASS: Invalid hash rejected");

    await assert.rejects(
        () => hashPassword("short")
    );

    console.log("PASS: Weak password rejected");
    console.log("VELTORA PASSWORD ENGINE VERIFIED");
}

run().catch(error => {
    console.error("FAILED:",error.message);
    process.exitCode = 1;
});
