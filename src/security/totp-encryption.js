const crypto = require("node:crypto");

function getKey() {

    const value = process.env.TOTP_ENCRYPTION_KEY;

    if (!/^[a-f0-9]{64}$/.test(value || "")) {
        throw new Error("INVALID TOTP ENCRYPTION KEY");
    }

    if (value === process.env.IDENTITY_ENCRYPTION_KEY) {
        throw new Error("ENCRYPTION KEY REUSE REJECTED");
    }

    return Buffer.from(value,"hex");
}

function context(userId,methodId) {

    const uuid =
        /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

    if (
        typeof userId !== "string" ||
        typeof methodId !== "string" ||
        !uuid.test(userId) ||
        !uuid.test(methodId)
    ) {
        throw new Error("INVALID ENCRYPTION CONTEXT");
    }

    return Buffer.from(JSON.stringify([
        "VELTORA",
        "ADMIN-TOTP",
        1,
        userId.toLowerCase(),
        methodId.toLowerCase()
    ]),"utf8");
}

function encryptSecret(secret,userId,methodId) {

    if (
        typeof secret !== "string" ||
        !/^[A-Z2-7]{32}$/.test(secret)
    ) {
        throw new Error("INVALID TOTP SECRET");
    }

    const aad = context(userId,methodId);
    const nonce = crypto.randomBytes(12);
    const key = getKey();
    const plaintext = Buffer.from(secret,"ascii");

    try {

        const cipher = crypto.createCipheriv(
            "aes-256-gcm",
            key,
            nonce
        );

        cipher.setAAD(aad);

        const encrypted = Buffer.concat([
            cipher.update(plaintext),
            cipher.final()
        ]);

        return Buffer.concat([
            Buffer.from([1]),
            nonce,
            cipher.getAuthTag(),
            encrypted
        ]);

    } finally {

        key.fill(0);
        plaintext.fill(0);
    }
}

function decryptSecret(data,userId,methodId) {

    if (
        !Buffer.isBuffer(data) ||
        data.length !== 61 ||
        data[0] !== 1
    ) {
        throw new Error("INVALID ENCRYPTED SECRET");
    }

    const aad = context(userId,methodId);
    const key = getKey();

    let plaintext;

    try {

        const decipher = crypto.createDecipheriv(
            "aes-256-gcm",
            key,
            data.subarray(1,13)
        );

        decipher.setAAD(aad);
        decipher.setAuthTag(data.subarray(13,29));

        plaintext = Buffer.concat([
            decipher.update(data.subarray(29)),
            decipher.final()
        ]);

        const secret = plaintext.toString("ascii");

        if (!/^[A-Z2-7]{32}$/.test(secret)) {
            throw new Error("INVALID DECRYPTED SECRET");
        }

        return secret;

    } finally {

        key.fill(0);

        if (plaintext) {
            plaintext.fill(0);
        }
    }
}

module.exports = {
    encryptSecret,
    decryptSecret
};
