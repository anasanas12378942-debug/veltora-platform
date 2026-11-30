const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const {
    generateSecret
} = require("./src/security/totp");

const {
    encryptSecret,
    decryptSecret
} = require("./src/security/totp-encryption");

const userId = crypto.randomUUID();
const methodId = crypto.randomUUID();
const secret = generateSecret();

const encrypted = encryptSecret(
    secret,userId,methodId
);

assert.equal(encrypted.length,61);

console.log("PASS: Encrypted secret format");

assert.equal(
    decryptSecret(encrypted,userId,methodId),
    secret
);

console.log("PASS: Encryption and decryption");

assert.equal(
    encrypted.includes(Buffer.from(secret)),
    false
);

console.log("PASS: Plaintext secret not stored");

const second = encryptSecret(
    secret,userId,methodId
);

assert.notDeepEqual(encrypted,second);

console.log("PASS: Unique encryption nonce");

assert.throws(() => {
    decryptSecret(
        encrypted,
        crypto.randomUUID(),
        methodId
    );
});

console.log("PASS: Cross-account decryption rejected");

assert.throws(() => {
    decryptSecret(
        encrypted,
        userId,
        crypto.randomUUID()
    );
});

console.log("PASS: Cross-method decryption rejected");

const tampered = Buffer.from(encrypted);

tampered[40] ^= 1;

assert.throws(() => {
    decryptSecret(tampered,userId,methodId);
});

console.log("PASS: Modified ciphertext rejected");

const badTag = Buffer.from(encrypted);

badTag[15] ^= 1;

assert.throws(() => {
    decryptSecret(badTag,userId,methodId);
});

console.log("PASS: Modified authentication tag rejected");

assert.throws(() => {
    decryptSecret(
        encrypted.subarray(0,40),
        userId,
        methodId
    );
});

console.log("PASS: Truncated ciphertext rejected");

const badVersion = Buffer.from(encrypted);

badVersion[0] = 2;

assert.throws(() => {
    decryptSecret(badVersion,userId,methodId);
});

console.log("PASS: Unsupported encryption version rejected");

assert.throws(() => {
    encryptSecret("INVALID",userId,methodId);
});

console.log("PASS: Invalid secret rejected");

const originalKey = process.env.TOTP_ENCRYPTION_KEY;

try {

    process.env.TOTP_ENCRYPTION_KEY =
        crypto.randomBytes(32).toString("hex");

    assert.throws(() => {
        decryptSecret(encrypted,userId,methodId);
    });

    console.log("PASS: Incorrect encryption key rejected");

    delete process.env.TOTP_ENCRYPTION_KEY;

    assert.throws(() => {
        encryptSecret(secret,userId,methodId);
    });

    console.log("PASS: Missing encryption key rejected");

    process.env.TOTP_ENCRYPTION_KEY =
        process.env.IDENTITY_ENCRYPTION_KEY;

    assert.throws(() => {
        encryptSecret(secret,userId,methodId);
    });

    console.log("PASS: Encryption key reuse rejected");

} finally {

    process.env.TOTP_ENCRYPTION_KEY = originalKey;
}

console.log("TOTAL: 14 CHECKS PASSED");
console.log("VELTORA TOTP ENCRYPTION VERIFIED");
