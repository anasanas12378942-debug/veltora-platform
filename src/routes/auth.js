const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { z } = require("zod");
const auth = require("../services/auth");

const router = express.Router();

router.use((req,res,next) => {
    res.set("Cache-Control","no-store");

    if (req.method !== "GET") {
        if (
            req.get("origin") !== require("../config/runtime").origin ||
            !req.is("application/json")
        ) {
            return res.status(403).json({
                success:false,
                message:"Request rejected"
            });
        }
    }

    next();
});

const loginLimiter = rateLimit({
    windowMs:15*60*1000,
    limit:10,
    standardHeaders:"draft-7",
    legacyHeaders:false
});

const registerLimiter = rateLimit({
    windowMs:60*60*1000,
    limit:5,
    standardHeaders:"draft-7",
    legacyHeaders:false
});

const loginSchema = z.object({
    contact:z.string().min(7).max(254),
    password:z.string().min(12).max(144)
}).strict();

const registerSchema = loginSchema.extend({
    fullName:z.string().trim().min(2).max(100)
        .regex(/\p{L}/u)
        .refine(v=>!/[\u0000-\u001f\u007f]/.test(v)),
    acceptTerms:z.literal(true),
    acceptPrivacy:z.literal(true),
    confirmPassword:z.string().min(12).max(144),
    invitationCode:z.string().trim().max(32).regex(/^(?:[A-Fa-f0-9]{32})?$/).optional()
}).strict();

router.post("/register",registerLimiter,async(req,res) => {
    try {
        const input = registerSchema.parse(req.body);

        if (input.password !== input.confirmPassword) {
            return res.status(400).json({
                success:false,
                message:"Passwords do not match"
            });
        }

        const result = await auth.register(
            input.contact,input.password,input.invitationCode,input.fullName
        );

        return res.status(201).json({
            success:true,
            status:result.status
        });

    } catch(error) {
        console.error("[VELTORA REGISTER]", {
            name: error.name,
            code: error.code || "NO_CODE"
        });
        if (error.message === "AUTHENTICATION BUSY") {
            return res.status(503).json({
                success:false,
                message:"Try again later"
            });
        }

        return res.status(400).json({
            success:false,
            message:"Registration could not be completed"
        });
    }
});

router.post("/login",loginLimiter,async(req,res) => {
    try {
        const input = loginSchema.parse(req.body);

        const user = await auth.login(
            input.contact,input.password
        );

        if (!user || user.role !== "member") {

            return res.status(401).json({
                success:false,
                message:"Invalid credentials"
            });
        }

        if (["suspended","closed"].includes(user.status)) {
            return res.status(403).json({
                success:false,
                message:"Account unavailable"
            });
        }

        await new Promise((resolve,reject) => {
            req.session.regenerate(error =>
                error ? reject(error) : resolve()
            );
        });

        req.session.userId = user.id;
        req.session.authenticatedAt = Date.now();

        await new Promise((resolve,reject) => {
            req.session.save(error =>
                error ? reject(error) : resolve()
            );
        });

        return res.json({
            success:true,
            status:user.status
        });

    } catch(error) {
        return res.status(
            error.message === "AUTHENTICATION BUSY"
                ? 503 : 401
        ).json({
            success:false,
            message:"Login could not be completed"
        });
    }
});

router.get("/me",async(req,res) => {
    try {
        if (
            !req.session?.userId ||
            req.session.adminId ||
            !Number.isSafeInteger(req.session.authenticatedAt) ||
            req.session.authenticatedAt>Date.now() ||
            Date.now()-req.session.authenticatedAt>=28800000
        ) {
            return res.status(401).json({
                success:false
            });
        }

        const user = await auth.getMember(
            req.session.userId
        );

        if (!user) {
            return res.status(401).json({
                success:false
            });
        }

        return res.json({
            success:true,
            user
        });

    } catch {
        return res.status(503).json({
            success:false
        });
    }
});

router.post("/logout",(req,res) => {
    req.session.destroy(error => {
        if (error) {
            return res.status(503).json({
                success:false
            });
        }

        res.clearCookie("veltora.sid",{
            path:"/",
            httpOnly:true,
            sameSite:"strict",
            secure:process.env.NODE_ENV==="production"
        });

        return res.json({
            success:true
        });
    });
});

module.exports = router;
