const crypto = require("node:crypto");
const { promisify } = require("node:util");

const scrypt = promisify(crypto.scrypt);

const options = {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 256 * 1024 * 1024
};

function validatePassword(password) {
    return (
        typeof password === "string" &&
        Array.from(password).length >= 12 &&
        Array.from(password).length <= 72 &&
        Buffer.byteLength(password,"utf8") <= 288
    );
}

async function hashPassword(password) {
    if (!validatePassword(password)) {
        throw new Error("INVALID PASSWORD");
    }

    const salt = crypto.randomBytes(32);

    const hash = await scrypt(
        password,salt,64,options
    );

    return [
        "scrypt-v1",
        salt.toString("hex"),
        hash.toString("hex")
    ].join("$");
}

async function verifyPassword(password,stored) {
    if (!validatePassword(password)) return false;

    if (
        typeof stored !== "string" ||
        !/^scrypt-v1\$[a-f0-9]{64}\$[a-f0-9]{128}$/.test(stored)
    ) {
        return false;
    }

    const [,saltHex,hashHex] = stored.split("$");

    const salt = Buffer.from(saltHex,"hex");
    const expected = Buffer.from(hashHex,"hex");

    const actual = await scrypt(
        password,salt,64,options
    );

    return crypto.timingSafeEqual(actual,expected);
}

module.exports = {
    validatePassword,
    hashPassword,
    verifyPassword
};
