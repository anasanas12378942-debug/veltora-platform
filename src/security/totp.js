const crypto = require("node:crypto");

const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function encodeBase32(buffer) {

    let bits = 0;
    let value = 0;
    let output = "";

    for (const byte of buffer) {

        value = (value << 8) | byte;
        bits += 8;

        while (bits >= 5) {
            output += alphabet[(value >>> (bits - 5)) & 31];
            bits -= 5;
        }
    }

    if (bits > 0) {
        output += alphabet[(value << (5 - bits)) & 31];
    }

    return output;
}

function decodeBase32(secret) {

    if (
        typeof secret !== "string" ||
        !/^[A-Z2-7]{32}$/.test(secret)
    ) {
        throw new Error("INVALID TOTP SECRET");
    }

    let bits = 0;
    let value = 0;
    const output = [];

    for (const character of secret) {

        value = (value << 5) | alphabet.indexOf(character);
        bits += 5;

        if (bits >= 8) {
            output.push((value >>> (bits - 8)) & 255);
            bits -= 8;
        }
    }

    return Buffer.from(output);
}

function generateSecret() {

    const bytes = crypto.randomBytes(20);

    try {
        return encodeBase32(bytes);
    } finally {
        bytes.fill(0);
    }
}

function getTimeStep(timestamp = Date.now()) {

    if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
        throw new Error("INVALID TIMESTAMP");
    }

    return BigInt(Math.floor(timestamp / 30000));
}

function generateCode(secret,step = getTimeStep()) {

    if (
        typeof step !== "bigint" ||
        step < 0n ||
        step > 18446744073709551615n
    ) {
        throw new Error("INVALID TOTP STEP");
    }

    const key = decodeBase32(secret);
    const counter = Buffer.alloc(8);

    counter.writeBigUInt64BE(step);

    try {

        const digest = crypto
            .createHmac("sha1",key)
            .update(counter)
            .digest();

        const offset = digest[digest.length - 1] & 15;

        const number =
            digest.readUInt32BE(offset) & 0x7fffffff;

        return String(number % 1000000).padStart(6,"0");

    } finally {
        key.fill(0);
    }
}

function verifyCode(
    secret,
    code,
    timestamp = Date.now(),
    lastAcceptedStep = null
) {

    if (
        typeof code !== "string" ||
        !/^[0-9]{6}$/.test(code)
    ) {
        return null;
    }

    if (
        lastAcceptedStep !== null &&
        (
            typeof lastAcceptedStep !== "bigint" ||
            lastAcceptedStep < 0n
        )
    ) {
        throw new Error("INVALID PREVIOUS STEP");
    }

    const currentStep = getTimeStep(timestamp);

    let accepted = null;

    for (const difference of [-1n,0n,1n]) {

        const step = currentStep + difference;

        if (step < 0n) continue;

        const expected = generateCode(secret,step);

        const matches = crypto.timingSafeEqual(
            Buffer.from(expected),
            Buffer.from(code)
        );

        if (
            matches &&
            (lastAcceptedStep === null || step > lastAcceptedStep)
        ) {
            accepted = step;
        }
    }

    return accepted;
}

function createProvisioningUri(secret,account) {

    const key = decodeBase32(secret);
    key.fill(0);

    if (
        typeof account !== "string" ||
        account.length < 1 ||
        account.length > 254 ||
        /[:\x00-\x1f\x7f]/.test(account)
    ) {
        throw new Error("INVALID ACCOUNT LABEL");
    }

    return "otpauth://totp/VELTORA:" +
        encodeURIComponent(account) +
        "?secret=" + secret +
        "&issuer=VELTORA" +
        "&algorithm=SHA1" +
        "&digits=6" +
        "&period=30";
}

module.exports = {
    generateSecret,
    getTimeStep,
    generateCode,
    verifyCode,
    createProvisioningUri
};
