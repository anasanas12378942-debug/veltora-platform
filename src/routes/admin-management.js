const express = require("express");
const path = require("path");
const { adminPool } = require("../database/admin-connection");
const { getAdmin } = require("../services/admin-auth");

const router = express.Router();
const runtime = require("../config/runtime");

router.use(async (req,res,next) => {

    res.set("Cache-Control","no-store");

    if (
        (runtime.production
    ? (!req.secure || req.get("host") !== new URL(runtime.origin).host)
    : (req.socket.remoteAddress !== "127.0.0.1" ||
       req.get("host") !== new URL(runtime.origin).host))
    ) {
        return res.sendStatus(403);
    }

    const session = req.session;

    if (
        !session ||
        !session.adminId ||
        (runtime.production && process.env.ADMIN_MFA_REQUIRED !== "false" && session.adminMfaVerified !== true) ||
        session.userId ||
        !Number.isSafeInteger(session.adminAuthenticatedAt) ||
        session.adminAuthenticatedAt > Date.now() ||
        Date.now() - session.adminAuthenticatedAt >= 1800000
    ) {
        return res.sendStatus(401);
    }

    try {

        const admin = await getAdmin(session.adminId);

        if (
            !admin ||
            admin.role !== "super_admin" ||
            admin.status !== "active"
        ) {
            return res.sendStatus(403);
        }

        req.admin = admin;
        next();

    } catch {
        return res.sendStatus(503);
    }
});

router.get("/dashboard",(req,res) => {

    res.sendFile(
        path.join(__dirname,"..","..","public","admin.html")
    );
});

router.get("/overview",async(req,res) => {

    try {

        const result = await adminPool.query(
            "SELECT identity.admin_member_statistics($1) AS statistics",
            [req.admin.id]
        );

        res.json({
            success:true,
            statistics:result.rows[0].statistics
        });

    } catch {
        res.status(503).json({success:false});
    }
});

router.get("/members",async(req,res) => {

    const offset = Number(req.query.offset || 0);

    if (
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        offset > 1000000
    ) {
        return res.status(400).json({success:false});
    }

    try {

        const result = await adminPool.query(
            "SELECT m.*, identity.admin_member_full_name($1,m.id) AS full_name FROM identity.admin_list_members($1,100,$2) m",
            [req.admin.id,offset]
        );

        res.json({
            success:true,
            members:result.rows
        });

    } catch {
        res.status(503).json({success:false});
    }
});

router.get("/events",async(req,res) => {

    try {

        const result = await adminPool.query(
            "SELECT * FROM identity.admin_recent_events($1)",
            [req.admin.id]
        );

        res.json({
            success:true,
            events:result.rows
        });

    } catch {
        res.status(503).json({success:false});
    }
});

require("./admin-actions")(router);
require("./admin-finance")(router);
require("./admin-membership")(router);
require("./admin-notifications")(router);
require("./admin-projects")(router);
require("./admin-community")(router);
require("./admin-support")(router);
require("./admin-communications")(router);
require("./admin-weekly-distribution")(router); require("./admin-wallet-operations")(router); require("./admin-investment")(router); require("./admin-settlements")(router); module.exports = router;
