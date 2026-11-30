const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const sharp = require("sharp");

const base = "http://127.0.0.1:3200";

const contact =
    "identity-test-" +
    crypto.randomBytes(8).toString("hex") +
    "@example.invalid";

const password = crypto.randomBytes(24).toString("hex");

let cookie = "";

async function request(
    endpoint,
    method="GET",
    body,
    multipart=false
) {
    const headers = {
        Origin:base
    };

    if (cookie) {
        headers.Cookie = cookie;
    }

    if (!multipart) {
        headers["Content-Type"] = "application/json";
    }

    const response = await fetch(base+endpoint,{
        method,
        headers,
        body:body === undefined
            ? undefined
            : multipart
                ? body
                : JSON.stringify(body)
    });

    const received = response.headers.get("set-cookie");

    if (received) {
        cookie = received.split(";")[0];
    }

    return {
        status:response.status,
        data:await response.json()
    };
}

function documentForm(buffer) {

    const form = new FormData();

    form.append(
        "document",
        new Blob([buffer],{type:"image/png"}),
        "synthetic-test.png"
    );

    return form;
}

async function run() {

    let result = await request("/api/identity/status");

    assert.equal(result.status,401);

    console.log("PASS: Anonymous identity access rejected");

    const image = await sharp({
        create:{
            width:640,
            height:400,
            channels:3,
            background:"#D4AF37"
        }
    }).png().toBuffer();

    result = await request(
        "/api/identity/upload",
        "POST",
        documentForm(image),
        true
    );

    assert.equal(result.status,401);

    console.log("PASS: Anonymous upload rejected");

    result = await request("/api/auth/register","POST",{
        contact,
        password,
        confirmPassword:password
    });

    assert.equal(result.status,201);

    console.log("PASS: Test member registered");

    result = await request("/api/auth/login","POST",{
        contact,
        password
    });

    assert.equal(result.status,200);

    console.log("PASS: Member authenticated");

    result = await request("/api/identity/status");

    assert.equal(result.status,200);
    assert.equal(
        result.data.identity.document_submitted,
        false
    );

    console.log("PASS: Initial identity status");

    result = await request(
        "/api/identity/upload",
        "POST",
        documentForm(Buffer.from("invalid image")),
        true
    );

    assert.equal(result.status,400);

    console.log("PASS: Invalid document rejected");

    result = await request(
        "/api/identity/upload",
        "POST",
        documentForm(image),
        true
    );

    assert.equal(result.status,201);
    assert.equal(result.data.success,true);

    console.log("PASS: Identity document uploaded");

    result = await request("/api/identity/status");

    assert.equal(result.status,200);

    assert.equal(
        result.data.identity.document_submitted,
        true
    );

    assert.equal(
        result.data.identity.identity_status,
        "pending"
    );

    console.log("PASS: Document pending review");

    assert.equal(
        Object.hasOwn(
            result.data.identity,
            "identity_document_key"
        ),
        false
    );

    console.log("PASS: Private document reference hidden");

    result = await request(
        "/api/identity/upload",
        "POST",
        documentForm(image),
        true
    );

    assert.equal(result.status,400);

    console.log("PASS: Duplicate submission rejected");

    result = await request(
        "/api/auth/logout",
        "POST",
        {}
    );

    assert.equal(result.status,200);

    console.log("PASS: Member logged out");

    result = await request("/api/identity/status");

    assert.equal(result.status,401);

    console.log("PASS: Identity access revoked after logout");

    console.log("TOTAL: 12 CHECKS PASSED");
    console.log("VELTORA IDENTITY UPLOAD VERIFIED");
}

run().catch(error => {
    console.error("FAILED:",error.message);
    process.exitCode=1;
});
