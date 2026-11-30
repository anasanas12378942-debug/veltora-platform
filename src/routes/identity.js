const express = require("express");
const multer = require("multer");
const fs = require("node:fs/promises");
const path = require("node:path");
const { rateLimit } = require("express-rate-limit");

const auth = require("../services/auth");
const { pool } = require("../database/connection");
const {
    storeDocument
} = require("../security/identity-storage");

const router = express.Router();

const upload = multer({
    storage:multer.memoryStorage(),

    limits:{
        fileSize:2*1024*1024,
        files:1,
        fields:0,
        parts:1
    }
});

const uploadLimiter = rateLimit({
    windowMs:60*60*1000,
    limit:5,
    standardHeaders:"draft-7",
    legacyHeaders:false
});

router.use((req,res,next) => {
    res.set("Cache-Control","no-store");
    next();
});

async function requireMember(req,res,next) {
    try {

        const session = req.session;

        if (
            !session ||
            !session.userId ||
            !Number.isSafeInteger(session.authenticatedAt) ||
            session.authenticatedAt > Date.now() ||
            Date.now()-session.authenticatedAt >= 8*60*60*1000
        ) {
            return res.status(401).json({
                success:false,
                message:"Authentication required"
            });
        }

        const member = await auth.getMember(
            session.userId
        );

        if (!member) {
            return res.status(401).json({
                success:false
            });
        }

        req.member = member;

        next();

    } catch {
        return res.status(503).json({
            success:false
        });
    }
}

router.get("/status",requireMember,async(req,res) => {
    try {

        const result = await pool.query(`
            SELECT *
            FROM identity.get_identity_status($1)
        `,[req.member.id]);

        if (!result.rows[0]) {
            return res.status(404).json({
                success:false
            });
        }

        return res.json({
            success:true,
            identity:result.rows[0]
        });

    } catch {
        return res.status(503).json({
            success:false
        });
    }
});

function validateUploadRequest(req,res,next) {

    if (require("../config/runtime").production) {
        return res.status(403).json({
            success:false,
            message:"Identity uploads are unavailable during the public preview."
        });
    }

    if (
        req.get("origin") !== require("../config/runtime").origin ||
        !req.is("multipart/form-data")
    ) {
        return res.status(403).json({
            success:false,
            message:"Request rejected"
        });
    }

    if (req.member.status !== "pending") {
        return res.status(403).json({
            success:false,
            message:"Account not eligible"
        });
    }

    next();
}

let activeUploads = 0;

function limitUploadWork(req,res,next) {

    if (activeUploads >= 2) {
        return res.status(503).json({
            success:false,
            message:"Service busy"
        });
    }

    activeUploads++;

    let released = false;

    function release() {
        if (!released) {
            released = true;
            activeUploads--;
        }
    }

    res.once("finish",release);
    res.once("close",release);

    next();
}

router.post(
    "/upload",
    requireMember,
    uploadLimiter,
    validateUploadRequest,
    limitUploadWork,

    (req,res,next) => {

        upload.single("document")(req,res,error => {

            if (error) {
                return res.status(400).json({
                    success:false,
                    message:"Invalid document upload"
                });
            }

            next();
        });
    },

    async(req,res) => {

        let documentId = null;
        let databaseAttempted = false;

        try {

            if (!req.file || !req.file.buffer) {
                return res.status(400).json({
                    success:false,
                    message:"Document required"
                });
            }

            documentId = await storeDocument(
                req.file.buffer,
                req.member.id
            );

            databaseAttempted = true;

            const result = await pool.query(`
                SELECT identity.submit_identity_document(
                    $1,$2
                ) AS submitted
            `,[
                req.member.id,
                documentId
            ]);

            if (result.rows[0].submitted !== true) {
                throw new Error("SUBMISSION FAILED");
            }

            return res.status(201).json({
                success:true,
                status:"pending"
            });

        } catch(error) {

            const knownRejection = [
                "ACCOUNT NOT ELIGIBLE",
                "PROFILE NOT FOUND",
                "IDENTITY ALREADY APPROVED",
                "DOCUMENT ALREADY UNDER REVIEW",
                "INVALID DOCUMENT REQUEST"
            ].includes(error.message) ||
            error.code === "23505";

            if (
                documentId &&
                (!databaseAttempted || knownRejection)
            ) {

                await fs.unlink(
                    path.resolve(
                        require("../config/storage").identity,
                        documentId+".enc"
                    )
                ).catch(() => {
                    console.error(
                        "IDENTITY FILE CLEANUP REQUIRED"
                    );
                });
            }

            if (
                databaseAttempted &&
                !knownRejection
            ) {
                console.error(
                    "IDENTITY SUBMISSION RECONCILIATION REQUIRED"
                );

                return res.status(503).json({
                    success:false,
                    message:"Service unavailable"
                });
            }

            return res.status(400).json({
                success:false,
                message:"Document could not be submitted"
            });

        } finally {

            if (req.file && req.file.buffer) {
                req.file.buffer.fill(0);
            }
        }
    }
);

module.exports = router;
