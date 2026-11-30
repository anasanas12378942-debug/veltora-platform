"use strict";

const { Pool } = require("pg");
const runtime = require("../config/runtime");

const encoded = process.env.DB_PASSWORD_BASE64;

if (!encoded) {
    throw new Error("DATABASE PASSWORD MISSING");
}

const password = Buffer.from(encoded, "base64").toString("utf8");

if (!password) {
    throw new Error("INVALID DATABASE PASSWORD");
}

const pool = new Pool({
    host: runtime.databaseHost,
    port: runtime.databasePort,
    database: runtime.databaseName,
    user: runtime.databaseUser,
    password,
    ssl: runtime.production
        ? { rejectUnauthorized: true }
        : false,
    max: runtime.production ? 5 : 10,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000
});

pool.on("error", () => {
    console.error("VELTORA DATABASE CONNECTION ERROR");
});

async function healthCheck() {
    const result = await pool.query(`
        SELECT
            current_database() AS database,
            current_user AS username
    `);

    return (
        result.rows[0].database === runtime.databaseName &&
        result.rows[0].username === runtime.databaseUser
    );
}

module.exports = {
    pool,
    healthCheck
};