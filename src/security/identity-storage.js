const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");

const storage = path.resolve(
    require("../config/storage").identity
);

const maximumSize = 2*1024*1024;

function getKey() {
    const value = process.env.IDENTITY_ENCRYPTION_KEY;

    if (!/^[a-f0-9]{64}$/.test(value || "")) {
        throw new Error("INVALID IDENTITY ENCRYPTION KEY");
    }

    return Buffer.from(value,"hex");
}

async function normalizeImage(buffer) {
    if (
        !Buffer.isBuffer(buffer) ||
        buffer.length === 0 ||
        buffer.length > maximumSize
    ) {
        throw new Error("INVALID IMAGE SIZE");
    }

    const image = sharp(buffer,{
        limitInputPixels:16000000,
        failOn:"error"
    });

    const metadata = await image.metadata();

    if (!["jpeg","png","webp"].includes(metadata.format)) {
        throw new Error("UNSUPPORTED IMAGE FORMAT");
    }

    if ((metadata.pages || 1) !== 1) {
        throw new Error("MULTI-PAGE IMAGE REJECTED");
    }

    const output = await image
        .rotate()
        .resize({
            width:2000,
            height:2000,
            fit:"inside",
            withoutEnlargement:true
        })
        .webp({quality:90})
        .toBuffer();

    if (output.length > maximumSize) {
        throw new Error("NORMALIZED IMAGE TOO LARGE");
    }

    return output;
}

async function storeDocument(buffer,userId) {
    if (!/^[a-f0-9-]{36}$/i.test(userId || "")) {
        throw new Error("INVALID USER ID");
    }

    const image = await normalizeImage(buffer);

    const documentId = crypto.randomUUID();

    const nonce = crypto.randomBytes(12);
    const key = getKey();

    try {
        const cipher = crypto.createCipheriv(
            "aes-256-gcm",key,nonce
        );

        cipher.setAAD(Buffer.from(
            userId+":"+documentId,"utf8"
        ));

        const encrypted = Buffer.concat([
            cipher.update(image),
            cipher.final()
        ]);

        const data = Buffer.concat([
            Buffer.from([1]),
            nonce,
            cipher.getAuthTag(),
            encrypted
        ]);

        await fs.mkdir(storage,{recursive:true});

        await fs.writeFile(
            path.join(storage,documentId+".enc"),
            data,
            {flag:"wx",mode:0o600}
        );

        return documentId;

    } finally {
        key.fill(0);
        image.fill(0);
    }
}

module.exports = {
    normalizeImage,
    storeDocument
};
