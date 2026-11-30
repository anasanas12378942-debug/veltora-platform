require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const path = require("path");

const runtime = require("./config/runtime");
const privateAccess = require("./middleware/private-access");
const { healthCheck } = require("./database/connection");

const app = express();

app.disable("x-powered-by");

if (runtime.production) {
    app.set("trust proxy", 1);
}

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", "data:", "blob:"],
            connectSrc: ["'self'"],
            objectSrc: ["'none'"],
            upgradeInsecureRequests: runtime.production ? [] : null
        }
    },
    strictTransportSecurity: runtime.production
        ? { maxAge: 31536000 }
        : false
}));

app.get("/api/health", async (req, res) => {

    res.set("Cache-Control", "no-store");

    try {
        const connected = await healthCheck();

        return res.status(connected ? 200 : 503).json({
            success: connected,
            databaseConnected: connected,
            financialServicesEnabled: false
        });

    } catch {
        return res.status(503).json({
            success: false,
            databaseConnected: false,
            financialServicesEnabled: false
        });
    }
});

app.use((req, res, next) => {

    if (runtime.production) {

        if (!req.secure) {
            return res.sendStatus(403);
        }

        if (req.get("host") !== new URL(runtime.origin).host) {
            return res.sendStatus(403);
        }
    }

    next();
});

const publicPages = new Set([
    "/",
    "/index.html",
    "/login.html",
    "/register.html",
    "/forgot-password.html",
    "/terms.html",
    "/privacy.html",
    "/financial-policy.html",
    "/investment-policy.html",
    "/aml-policy.html",
    "/account-closure.html",
    "/about.html",
    "/faq.html",
    "/contact.html"
]);

app.use((req,res,next) => {

    const publicAsset =
        /^\/(?:css|js|images|assets|fonts)\//i.test(req.path) &&
        /\.(?:css|js|png|jpg|jpeg|webp|svg|ico|woff2?|gif)$/i.test(req.path);

    if (
        ["GET","HEAD"].includes(req.method) &&
        (publicPages.has(req.path) || publicAsset)
    ) {
        return next();
    }

    return privateAccess(req,res,next);
});

app.use(express.json({limit:"32kb"}));

const sessionMiddleware = require("./security/session");

app.use(sessionMiddleware);

app.use("/api/ai", require("./routes/veltora-ai"));
app.use("/api/auth", require("./routes/auth"));
app.use("/api/admin/auth", require("./routes/admin-auth"));
app.use("/api/admin/management", require("./routes/admin-management"));
app.use("/api/identity", require("./routes/identity"));
app.use("/api/tasks", require("./routes/tasks"));
app.use("/api/market", require("./routes/market"));
app.use("/api/wallet", require("./routes/wallet"));
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api/community", require("./routes/community"));
app.use("/api/support", require("./routes/support"));
app.use("/api/communications", require("./routes/public-communications"));
app.use("/api/membership", require("./routes/membership"));
app.use("/api/projects", require("./routes/projects"));

app.use(require("./middleware/protect-pages"));

app.use(express.static(
    path.join(__dirname, "..", "public"),
    {dotfiles:"deny"}
));

app.use((req,res) => {
    res.status(404).json({
        success:false,
        message:"Not Found"
    });
});

const verifyCloudStartup = require("./config/cloud-startup");

async function startServer() {

    await verifyCloudStartup();

    app.listen(runtime.port, runtime.host, () => {
    console.log("VELTORA SERVER ONLINE");
    console.log("ENVIRONMENT:", runtime.environment);
    console.log("PORT:", runtime.port);
    console.log("PRIVATE ACCESS:", runtime.production ? "ENABLED" : "LOCAL");
});
}

startServer().catch(error => {
    console.error("STARTUP FAILED:",error.code || error.message);
    process.exit(1);
});