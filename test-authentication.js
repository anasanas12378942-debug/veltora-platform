const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const base = "http://127.0.0.1:3200";

const contact =
    "test-" + crypto.randomBytes(8).toString("hex") +
    "@example.invalid";

const password = crypto.randomBytes(24).toString("hex");

let cookie = "";

async function request(path,method="GET",body) {
    const headers = {
        "Origin":base,
        "Content-Type":"application/json"
    };

    if (cookie) headers.Cookie = cookie;

    const response = await fetch(base+path,{
        method,
        headers,
        body:body === undefined
            ? undefined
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

async function run() {

    let result = await request("/api/health");

    assert.equal(result.status,200);
    assert.equal(result.data.platform,"VELTORA");

    console.log("PASS: Server online");

    result = await request("/api/auth/me");

    assert.equal(result.status,401);

    console.log("PASS: Anonymous access rejected");

    result = await request("/api/auth/register","POST",{
        contact,
        password,
        confirmPassword:password+"wrong"
    });

    assert.equal(result.status,400);

    console.log("PASS: Password confirmation");

    result = await request("/api/auth/register","POST",{
        contact,
        password,
        confirmPassword:password
    });

    assert.equal(result.status,201);
    assert.equal(result.data.success,true);
    assert.equal(result.data.status,"pending");

    console.log("PASS: Member registration");

    result = await request("/api/auth/register","POST",{
        contact,
        password,
        confirmPassword:password
    });

    assert.equal(result.status,400);

    console.log("PASS: Duplicate account rejected");

    result = await request("/api/auth/login","POST",{
        contact,
        password:password+"wrong"
    });

    assert.equal(result.status,401);

    console.log("PASS: Invalid credentials rejected");

    result = await request("/api/auth/login","POST",{
        contact,
        password
    });

    assert.equal(result.status,200);
    assert.equal(result.data.success,true);
    assert.ok(cookie.startsWith("veltora.sid="));

    console.log("PASS: Successful login");
    console.log("PASS: Session cookie issued");

    result = await request("/api/auth/me");

    assert.equal(result.status,200);
    assert.equal(result.data.user.role,"member");
    assert.equal(result.data.user.status,"pending");

    assert.equal(
        Object.hasOwn(result.data.user,"password_hash"),
        false
    );

    console.log("PASS: Authenticated member context");
    console.log("PASS: Password hash not exposed");

    const oldCookie = cookie;

    result = await request("/api/auth/logout","POST",{});

    assert.equal(result.status,200);

    console.log("PASS: Logout");

    cookie = oldCookie;

    result = await request("/api/auth/me");

    assert.equal(result.status,401);

    console.log("PASS: Old session invalidated");

    console.log("TOTAL: 12 CHECKS PASSED");
    console.log("VELTORA AUTHENTICATION VERIFIED");
}

run().catch(error => {
    console.error("FAILED:",error.message);
    process.exitCode = 1;
});
