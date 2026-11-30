const session = require("express-session");
const PgStore = require("connect-pg-simple")(session);
const { pool } = require("../database/connection");

if (
    !process.env.SESSION_SECRET ||
    !/^[a-f0-9]{128}$/.test(process.env.SESSION_SECRET)
) {
    throw new Error("INVALID SESSION SECRET");
}

const sessionMiddleware = session({
    name: "veltora.sid",

    store: new PgStore({
        pool,
        schemaName: "security",
        tableName: "sessions",
        createTableIfMissing: false,
        pruneSessionInterval: 900
    }),

    secret: process.env.SESSION_SECRET,

    resave: false,
    saveUninitialized: false,
    rolling: false,

    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "strict",
        maxAge: 8 * 60 * 60 * 1000,
        path: "/"
    }
});

module.exports = sessionMiddleware;
