require("dotenv").config();

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");

const {
    normalizeImage,
    storeDocument
} = require("./src/security/identity-storage");

async function run() {

    const userId = crypto.randomUUID();

    const image = await sharp({
        create:{
            width:640,
            height:400,
            channels:3,
            background:"#D4AF37"
        }
    }).png().toBuffer();

    const normalized = await normalizeImage(image);

    const metadata = await sharp(normalized).metadata();

    assert.equal(metadata.format,"webp");

    console.log("PASS: Valid image accepted");

    await assert.rejects(
        () => normalizeImage(
            Buffer.from("fake image")
        )
    );

    console.log("PASS: Fake image rejected");

    await assert.rejects(
        () => normalizeImage(
            Buffer.alloc(2*1024*1024+1)
        )
    );

    console.log("PASS: Oversized image rejected");

    await assert.rejects(
        () => normalizeImage(Buffer.alloc(0))
    );

    console.log("PASS: Empty image rejected");

    await assert.rejects(
        () => storeDocument(image,"invalid-user")
    );

    console.log("PASS: Invalid user rejected");

    const documentId = await storeDocument(
        image,userId
    );

    const file = path.join(
        __dirname,
        "storage",
        "identity",
        documentId+".enc"
    );

    const key = Buffer.from(
        process.env.IDENTITY_ENCRYPTION_KEY,
        "hex"
    );

    try {

        const encrypted = await fs.readFile(file);

        assert.equal(encrypted[0],1);

        assert.notDeepEqual(
            encrypted.subarray(29),
            normalized
        );

        console.log("PASS: Encrypted storage");

        function decrypt(data,owner,secret) {

            const decipher = crypto.createDecipheriv(
                "aes-256-gcm",
                secret,
                data.subarray(1,13)
            );

            decipher.setAAD(Buffer.from(
                owner+":"+documentId,
                "utf8"
            ));

            decipher.setAuthTag(
                data.subarray(13,29)
            );

            return Buffer.concat([
                decipher.update(data.subarray(29)),
                decipher.final()
            ]);
        }

        const decrypted = decrypt(
            encrypted,userId,key
        );

        assert.deepEqual(decrypted,normalized);

        console.log("PASS: Correct decryption");

        assert.throws(() =>
            decrypt(
                encrypted,
                crypto.randomUUID(),
                key
            )
        );

        console.log("PASS: Wrong document owner rejected");

        const wrongKey = crypto.randomBytes(32);

        try {
            assert.throws(() =>
                decrypt(encrypted,userId,wrongKey)
            );
        } finally {
            wrongKey.fill(0);
        }

        console.log("PASS: Wrong encryption key rejected");

        const modified = Buffer.from(encrypted);

        modified[modified.length-1] ^= 1;

        assert.throws(() =>
            decrypt(modified,userId,key)
        );

        console.log("PASS: Modified document rejected");

        const response = await fetch(
            "http://127.0.0.1:3200/storage/identity/"+
            documentId+".enc"
        );

        assert.equal(response.status,404);

        console.log("PASS: Public document access rejected");

        decrypted.fill(0);

    } finally {

        key.fill(0);

        await fs.unlink(file);
    }

    console.log("PASS: Test document removed");
    console.log("TOTAL: 12 CHECKS PASSED");
    console.log("VELTORA IDENTITY STORAGE VERIFIED");
}

run().catch(error => {
    console.error("FAILED:",error.message);
    process.exitCode=1;
});
