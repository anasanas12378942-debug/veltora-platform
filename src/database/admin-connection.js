"use strict";

const { Pool } = require("pg");
const runtime = require("../config/runtime");

const encoded = process.env.ADMIN_DB_PASSWORD_BASE64;

if (!encoded) {
    throw new Error("ADMIN DATABASE PASSWORD MISSING");
}

const password = Buffer.from(encoded, "base64").toString("utf8");

if (!/^[a-f0-9]{64}$/.test(password)) {
    throw new Error("INVALID ADMIN DATABASE PASSWORD");
}

const adminPool = new Pool({
    host: runtime.databaseHost,
    port: runtime.databasePort,
    database: runtime.databaseName,
    user: runtime.adminDatabaseUser,
    password,
    ssl: runtime.production
        ? { rejectUnauthorized: true }
        : false,
    max: runtime.production ? 2 : 3,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000,
    statement_timeout: 5000
});

adminPool.on("error", () => {
    console.error("ADMIN DATABASE CONNECTION ERROR");
});

module.exports = {
    adminPool
};