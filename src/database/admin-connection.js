const { Pool } = require("pg");

if (
    process.env.DB_NAME !== "veltora" ||
    process.env.DB_HOST !== "127.0.0.1"
) {
    throw new Error("INVALID ADMIN DATABASE CONFIGURATION");
}

const encoded = process.env.ADMIN_DB_PASSWORD_BASE64;

if (!encoded) {
    throw new Error("ADMIN DATABASE PASSWORD MISSING");
}

const password = Buffer.from(
    encoded,"base64"
).toString("utf8");

if (!/^[a-f0-9]{64}$/.test(password)) {
    throw new Error("INVALID ADMIN DATABASE PASSWORD");
}

const adminPool = new Pool({
    host:"127.0.0.1",
    port:5432,
    database:"veltora",
    user:"veltora_admin_auth",
    password,
    max:3,
    connectionTimeoutMillis:5000,
    idleTimeoutMillis:30000,
    statement_timeout:5000
});

adminPool.on("error",() => {
    console.error("ADMIN DATABASE CONNECTION ERROR");
});

module.exports = {
    adminPool
};
