const auth = require("../services/auth");

const memberPages = new Set([
    "dashboard.html",
    "wallet.html",
    "projects.html",
    "market.html",
    "notifications.html",
    "support.html",
    "profile.html",
    "tasks.html",
    "weekly.html"
]);

async function protectPages(req,res,next) {
    let pathname;

    try {
        pathname = decodeURIComponent(req.path)
            .replace(/\\/g,"/");

        pathname = require("node:path")
            .posix.normalize(pathname)
            .toLowerCase();

    } catch {
        return res.sendStatus(400);
    }

    const page = pathname.split("/").pop()
        .replace(/[. ]+$/g,"");

    if (page === "admin.html") {
        res.set("Cache-Control","no-store");
        return res.status(403).send(
            "Administration access is not enabled yet."
        );
    }

    if (!memberPages.has(page)) {
        return next();
    }

    res.set("Cache-Control","no-store");

    try {
        if (!req.session || !req.session.userId) {
            return res.redirect("/login.html");
        }

        const authenticatedAt =
            req.session.authenticatedAt;

        if (
            !Number.isSafeInteger(authenticatedAt) ||
            authenticatedAt > Date.now() ||
            Date.now() - authenticatedAt >= 8*60*60*1000
        ) {
            return res.redirect("/login.html");
        }

        const member = await auth.getMember(
            req.session.userId
        );

        if (!member || member.status !== "active") {
            return res.redirect("/login.html");
        }

        return next();

    } catch {
        return res.status(503).send(
            "Service temporarily unavailable."
        );
    }
}

module.exports = protectPages;
