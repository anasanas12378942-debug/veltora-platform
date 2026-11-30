"use strict";

const environment = process.env.NODE_ENV || "development";

if (!["development", "production"].includes(environment)) {
    throw new Error("INVALID RUNTIME ENVIRONMENT");
}

const production = environment === "production";

const port = Number(process.env.PORT || 3200);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("INVALID SERVER PORT");
}

const host = production ? "0.0.0.0" : "127.0.0.1";

const origin = production
    ? process.env.APP_ORIGIN
    : `http://127.0.0.1:${port}`;

if (!origin) {
    throw new Error("APP ORIGIN MISSING");
}

const parsedOrigin = new URL(origin);

if (
    parsedOrigin.origin !== origin ||
    parsedOrigin.username ||
    parsedOrigin.password ||
    (production && parsedOrigin.protocol !== "https:")
) {
    throw new Error("INVALID APP ORIGIN");
}

const databaseHost = process.env.DB_HOST;

const databasePort = Number(process.env.DB_PORT || 5432);

if (
    !Number.isInteger(databasePort) ||
    databasePort < 1 ||
    databasePort > 65535
) {
    throw new Error("INVALID DATABASE PORT");
}

if (production) {
    if (
        databaseHost !==
        "dpg-dc6kgo0u01pc73cm91jg-a.oregon-postgres.render.com"
    ) {
        throw new Error("INVALID PRODUCTION DATABASE HOST");
    }
} else if (databaseHost !== "127.0.0.1") {
    throw new Error("INVALID LOCAL DATABASE HOST");
}

if (
    process.env.DB_NAME !== "veltora" ||
    process.env.DB_USER !== "veltora_app"
) {
    throw new Error("INVALID DATABASE CONFIGURATION");
}

module.exports = Object.freeze({
    environment,
    production,
    port,
    host,
    origin,
    databaseHost,
    databasePort,
    databaseName: "veltora",
    databaseUser: "veltora_app",
    adminDatabaseUser: "veltora_admin_auth"
});