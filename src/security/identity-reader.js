const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

async function readDocument(userId,documentId) {

    if (!uuid.test(userId) || !uuid.test(documentId)) {
        throw new Error("INVALID DOCUMENT");
    }

    const value = process.env.IDENTITY_ENCRYPTION_KEY;

    if (!/^[a-f0-9]{64}$/.test(value || "")) {
        throw new Error("INVALID KEY");
    }

    const file = path.resolve(
        __dirname,
        "../../storage/identity",
        documentId+".enc"
    );

    const stat = await fs.stat(file);

    if (
        !stat.isFile() ||
        stat.size < 30 ||
        stat.size > 2*1024*1024+29
    ) {
        throw new Error("INVALID DOCUMENT SIZE");
    }

    const data = await fs.readFile(file);

    if (data[0] !== 1) {
        throw new Error("INVALID VERSION");
    }

    const key = Buffer.from(value,"hex");

    try {

        const decipher = crypto.createDecipheriv(
            "aes-256-gcm",
            key,
            data.subarray(1,13)
        );

        decipher.setAuthTag(data.subarray(13,29));

        decipher.setAAD(Buffer.from(
            userId+":"+documentId,
            "utf8"
        ));

        const first = decipher.update(data.subarray(29));

        try {
            return Buffer.concat([first,decipher.final()]);
        } finally {
            first.fill(0);
        }

    } finally {
        key.fill(0);
    }
}

module.exports = {readDocument};
