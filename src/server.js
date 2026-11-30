require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const path = require("path");

const app = express();

app.disable("x-powered-by");

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", "data:", "blob:"],
            connectSrc: ["'self'"],
            objectSrc: ["'none'"],
            upgradeInsecureRequests: null
        }
    }
}));

app.use(express.json({limit:"32kb"}));

const sessionMiddleware = require("./security/session");

app.use(sessionMiddleware);

app.use("/api/ai", require("./routes/veltora-ai"));
app.use("/api/auth",require("./routes/auth"));
app.use("/api/admin/auth",require("./routes/admin-auth"));
app.use("/api/admin/management",require("./routes/admin-management"));
app.use("/api/identity",require("./routes/identity"));
app.use("/api/tasks",require("./routes/tasks"));
app.use("/api/market",require("./routes/market"));
app.use("/api/wallet",require("./routes/wallet"));
app.use("/api/notifications",require("./routes/notifications"));
app.use("/api/community",require("./routes/community"));
app.use("/api/support",require("./routes/support"));
app.use("/api/communications",require("./routes/public-communications"));
app.use("/api/membership",require("./routes/membership"));
app.use("/api/projects",require("./routes/projects"));


app.get("/api/health", (req,res) => {
    res.set("Cache-Control","no-store");

    res.json({
        success:true,
        platform:"VELTORA",
        version:"0.1.0",
        environment:"development",
        databaseConnected:false,
        financialServicesEnabled:false
    });
});

app.use(require("./middleware/protect-pages"));

app.use(express.static(
    path.join(__dirname,"..","public"),
    {dotfiles:"deny"}
));

app.use((req,res) => {
    res.status(404).json({
        success:false,
        message:"Not Found"
    });
});

const port = Number(process.env.PORT || 3200);

app.listen(port,"127.0.0.1",() => {
    console.log("VELTORA SERVER ONLINE");
    console.log("http://127.0.0.1:" + port);
});
