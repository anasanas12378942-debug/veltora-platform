const {
    hashPassword,
    validatePassword
} = require("../src/security/password");

async function run() {

    const password = process.env.ADMIN_SETUP_PASSWORD;

    if (!validatePassword(password) ||
        Array.from(password).length < 16) {

        throw new Error(
            "ADMIN PASSWORD MUST HAVE 16 TO 72 CHARACTERS"
        );
    }

    const hash = await hashPassword(password);

    process.stdout.write(hash);
}

run().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
