const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { z } = require("zod");

const {
    loginAdmin,
    getAdmin
} = require("../services/admin-auth");

const router = express.Router();
const runtime = require("../config/runtime");
const { verifyAdminMfa } = require("../services/admin-mfa");

const lifetime = 30 * 60 * 1000;

const loginLimiter = rateLimit({
    windowMs:15*60*1000,
    limit:5,
    standardHeaders:"draft-7",
    legacyHeaders:false
});

router.use((req,res,next) => {

    res.set("Cache-Control","no-store");

    if (
        (runtime.production
    ? (!req.secure || req.get("host") !== new URL(runtime.origin).host)
    : (req.socket.remoteAddress !== "127.0.0.1" ||
       req.get("host") !== new URL(runtime.origin).host))
    ) {
        return res.status(403).json({
            success:false
        });
    }

    if (
        req.method !== "GET" &&
        (
            req.get("origin") !== require("../config/runtime").origin ||
            !req.is("application/json")
        )
    ) {
        return res.status(403).json({
            success:false
        });
    }

    next();
});

const loginSchema = z.object({
    contact:z.string().min(7).max(254),
    password:z.string().min(16).max(144),
    code:z.string().regex(/^[0-9]{6}$/).optional()
}).strict();

async function requireAdmin(req,res,next) {

    try {

        const session = req.session;

        if (
            !session ||
            !session.adminId ||
            (runtime.production && process.env.ADMIN_MFA_REQUIRED !== "false" && session.adminMfaVerified !== true) ||
            session.userId ||
            !Number.isSafeInteger(session.adminAuthenticatedAt) ||
            session.adminAuthenticatedAt > Date.now() ||
            Date.now()-session.adminAuthenticatedAt >= lifetime
        ) {
            return res.status(401).json({
                success:false
            });
        }

        const admin = await getAdmin(session.adminId);

        if (!admin || admin.status !== "active" || admin.role !== "super_admin") {
            return res.status(403).json({
                success:false
            });
        }

        req.admin = admin;

        next();

    } catch {
        return res.status(503).json({
            success:false
        });
    }
}

router.post("/login",loginLimiter,async(req,res) => {

    const parsed = loginSchema.safeParse(req.body);

    if (!parsed.success) {
        return res.status(400).json({
            success:false
        });
    }

    try {

        const admin = await loginAdmin(
            parsed.data.contact,
            parsed.data.password
        );

        if (!admin || admin.status !== "active" || admin.role !== "super_admin") {
            return res.status(401).json({
                success:false
            });
        }

        let mfaVerified = false;

        if ((runtime.production && process.env.ADMIN_MFA_REQUIRED !== "false") || parsed.data.code) {

            mfaVerified = await verifyAdminMfa(
                admin.id,
                parsed.data.code
            );

            if (!mfaVerified) {
                return res.status(401).json({
                    success:false
                });
            }
        }

        await new Promise((resolve,reject) => {
            req.session.regenerate(error => {
                if (error) reject(error);
                else resolve();
            });
        });

        req.session.adminId = admin.id;
        req.session.adminAuthenticatedAt = Date.now();
        req.session.adminMfaVerified = mfaVerified;
        req.session.cookie.maxAge = lifetime;

        await new Promise((resolve,reject) => {
            req.session.save(error => {
                if (error) reject(error);
                else resolve();
            });
        });

        return res.json({
            success:true,
            role:admin.role,
            developmentOnly:!runtime.production
        });

    } catch {
        return res.status(401).json({
            success:false
        });
    }
});

router.get("/me",requireAdmin,(req,res) => {

    res.json({
        success:true,
        admin:{
            id:req.admin.id,
            role:req.admin.role,
            status:req.admin.status
        },
        developmentOnly:!runtime.production
    });
});

router.post("/logout",requireAdmin,(req,res) => {

    req.session.destroy(error => {

        if (error) {
            return res.status(503).json({
                success:false
            });
        }

        res.clearCookie("veltora.sid",{
            path:"/",
            httpOnly:true,
            sameSite:"strict"
        });

        return res.json({
            success:true
        });
    });
});

module.exports = router;
