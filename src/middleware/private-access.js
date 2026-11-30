"use strict";

const crypto = require("crypto");
const { rateLimit } = require("express-rate-limit");

const failedAccessLimiter = rateLimit({
    windowMs:15*60*1000,
    limit:10,
    standardHeaders:"draft-7",
    legacyHeaders:false
});
const runtime = require("../config/runtime");

const accessKey = process.env.PRIVATE_ACCESS_KEY || "";

if (
    runtime.production &&
    !/^[a-f0-9]{64}$/.test(accessKey)
) {
    throw new Error("INVALID PRIVATE ACCESS KEY");
}

function safeEqual(first, second) {
    const a = crypto.createHash("sha256")
        .update(first).digest();

    const b = crypto.createHash("sha256")
        .update(second).digest();

    return crypto.timingSafeEqual(a, b);
}

module.exports = function privateAccess(req, res, next) {

    if (!runtime.production) {
        return next();
    }

    res.set("Cache-Control", "no-store");

    const authorization = req.get("authorization") || "";

    if (authorization.startsWith("Basic ")) {

        try {
            const decoded = Buffer.from(
                authorization.slice(6),
                "base64"
            ).toString("utf8");

            if (safeEqual(decoded, `veltora:${accessKey}`)) {
                return next();
            }

        } catch {
            // Reject invalid credentials.
        }
    }

    res.set(
        "WWW-Authenticate",
        'Basic realm="VELTORA Private Access", charset="UTF-8"'
    );

    return failedAccessLimiter(req,res,() => {
    res.status(401).send("Private access required.");
});
};