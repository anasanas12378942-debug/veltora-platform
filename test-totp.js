const assert = require("node:assert/strict");

const {
    generateSecret,
    getTimeStep,
    generateCode,
    verifyCode,
    createProvisioningUri
} = require("./src/security/totp");

const secret = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

const vectors = [
    "755224",
    "287082",
    "359152",
    "969429",
    "338314",
    "254676",
    "287922",
    "162583",
    "399871",
    "520489"
];

for (let i = 0; i < vectors.length; i++) {

    assert.equal(
        generateCode(secret,BigInt(i)),
        vectors[i]
    );
}

console.log("PASS: 10 RFC 4226 reference vectors");

const timeVectors = [
    [59,"287082"],
    [1111111109,"081804"],
    [1111111111,"050471"],
    [1234567890,"005924"],
    [2000000000,"279037"],
    [20000000000,"353130"]
];

for (const [seconds,expected] of timeVectors) {

    assert.equal(
        generateCode(secret,getTimeStep(seconds*1000)),
        expected
    );
}

console.log("PASS: 6 RFC 6238 reference vectors");

const timestamp = 300000;
const step = getTimeStep(timestamp);
const code = generateCode(secret,step);

assert.equal(
    verifyCode(secret,code,timestamp),
    step
);

console.log("PASS: Valid authentication code");

assert.equal(
    verifyCode(secret,code,timestamp,step),
    null
);

console.log("PASS: Previously accepted code rejected");

assert.equal(
    verifyCode(secret,"ABCDEF",timestamp),
    null
);

assert.equal(
    verifyCode(secret,"12345",timestamp),
    null
);

assert.equal(
    verifyCode(secret,123456,timestamp),
    null
);

console.log("PASS: Invalid code formats rejected");

assert.throws(
    () => generateCode("INVALID",step)
);

console.log("PASS: Invalid secret rejected");

assert.equal(
    verifyCode(
        secret,
        generateCode(secret,step-1n),
        timestamp
    ),
    step-1n
);

assert.equal(
    verifyCode(
        secret,
        generateCode(secret,step+1n),
        timestamp
    ),
    step+1n
);

console.log("PASS: Clock tolerance verified");

assert.equal(
    verifyCode(
        secret,
        generateCode(secret,step-3n),
        timestamp
    ),
    null
);

console.log("PASS: Expired code rejected");

const secrets = new Set();

for (let i=0;i<100;i++) {

    const generated = generateSecret();

    assert.match(generated,/^[A-Z2-7]{32}$/);

    secrets.add(generated);
}

assert.equal(secrets.size,100);

console.log("PASS: Random secret generation");

const uri = new URL(
    createProvisioningUri(
        secret,
        "admin@example.invalid"
    )
);

assert.equal(uri.protocol,"otpauth:");
assert.equal(uri.searchParams.get("issuer"),"VELTORA");
assert.equal(uri.searchParams.get("secret"),secret);
assert.equal(uri.searchParams.get("digits"),"6");
assert.equal(uri.searchParams.get("period"),"30");

console.log("PASS: Authenticator provisioning format");

console.log("VELTORA TOTP ENGINE VERIFIED");
