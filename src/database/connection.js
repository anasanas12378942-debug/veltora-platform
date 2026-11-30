const { Pool } = require("pg");

if (
    process.env.DB_NAME !== "veltora" ||
    process.env.DB_USER !== "veltora_app" ||
    process.env.DB_HOST !== "127.0.0.1"
) {
    throw new Error("INVALID VELTORA DATABASE CONFIGURATION");
}

const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: Buffer.from(
        process.env.DB_PASSWORD_BASE64,
        "base64"
    ).toString("utf8"),
    max: 10,
    connectionTimeoutMillis: 5000,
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
        result.rows[0].database === "veltora" &&
        result.rows[0].username === "veltora_app"
    );
}

module.exports = {
    pool,
    healthCheck
};
