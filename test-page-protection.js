const assert = require("node:assert/strict");

async function run() {
    const base = "http://127.0.0.1:3200";

    const pages = [
        "dashboard.html",
        "wallet.html",
        "projects.html",
        "market.html",
        "notifications.html",
        "support.html",
        "profile.html",
        "tasks.html",
        "weekly.html"
    ];

    for (const page of pages) {
        const response = await fetch(
            base+"/"+page,
            {redirect:"manual"}
        );

        assert.equal(response.status,302);

        assert.equal(
            response.headers.get("location"),
            "/login.html"
        );

        console.log("PASS: Protected "+page);
    }

    const admin = await fetch(
        base+"/admin.html",
        {redirect:"manual"}
    );

    assert.equal(admin.status,403);

    console.log("PASS: Administration protected");

    for (const page of [
        "index.html",
        "login.html",
        "register.html"
    ]) {
        const response = await fetch(base+"/"+page);

        assert.equal(response.status,200);

        console.log("PASS: Public "+page);
    }

    console.log("TOTAL: 13 CHECKS PASSED");
    console.log("VELTORA BATCH 26 COMPLETED");
}

run().catch(error => {
    console.error("FAILED:",error.message);
    process.exitCode=1;
});
