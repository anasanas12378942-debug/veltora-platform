"use strict";

const path = require("node:path");
const runtime = require("./runtime");

const root = runtime.production
    ? process.env.STORAGE_ROOT
    : path.resolve(__dirname, "../../storage");

if (!root || !path.isAbsolute(root)) {
    throw new Error("INVALID STORAGE ROOT");
}

if (runtime.production && root !== "/var/data/veltora") {
    throw new Error("INVALID PRODUCTION STORAGE PATH");
}

module.exports = Object.freeze({
    root,
    identity: path.join(root, "identity")
});