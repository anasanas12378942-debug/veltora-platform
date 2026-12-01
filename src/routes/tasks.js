const express = require("express");
const { z } = require("zod");
const { rateLimit } = require("express-rate-limit");
const { pool } = require("../database/connection");
const auth = require("../services/auth");

const router = express.Router();

const questions = {
    1:{
        en:"What is 12 + 8?",
        ar:"كم ناتج 12 + 8؟",
        answer:"20"
    },
    2:{
        en:"What is 9 x 3?",
        ar:"كم ناتج 9 × 3؟",
        answer:"27"
    },
    3:{
        en:"What is 50 - 15?",
        ar:"كم ناتج 50 - 15؟",
        answer:"35"
    }
};

router.use(async(req,res,next)=>{

    res.set("Cache-Control","no-store");

    const session = req.session;

    if (
        !session?.userId ||
        !Number.isSafeInteger(session.authenticatedAt) ||
        session.authenticatedAt>Date.now() ||
        Date.now()-session.authenticatedAt>=28800000
    ) {
        return res.sendStatus(401);
    }

    try {

        const member = await auth.getMember(session.userId);

        if (!member || member.status!=="active") {
            return res.sendStatus(403);
        }

        req.member = member;
        next();

    } catch {
        res.sendStatus(503);
    }
});


router.get("/weekly-points",async(req,res)=>{
    try{
        const r = await pool.query(
            "SELECT tasks.member_weekly_points($1) AS points",
            [req.member.id]
        );

        res.json({
            success:true,
            points:r.rows[0].points
        });

    }catch(error){
        res.status(503).json({success:false});
    }
});

router.get("/status",async(req,res)=>{

    try {

        const result = await pool.query(
            "SELECT * FROM tasks.member_daily_status($1)",
            [req.member.id]
        );

        res.json({
            success:true,
            slots:result.rows.map(row=>({
                ...row,
                question:row.available && !row.completed
                    ? {
                        en:questions[row.slot_id]?.en,
                        ar:questions[row.slot_id]?.ar
                    }
                    : null
            }))
        });

    } catch {
        res.sendStatus(503);
    }
});

router.post("/complete",rateLimit({
    windowMs:60000,
    limit:10,
    standardHeaders:"draft-7",
    legacyHeaders:false
}),async(req,res)=>{

    if (
        req.get("origin") !== require("../config/runtime").origin ||
        !req.is("application/json")
    ) {
        return res.sendStatus(403);
    }

    const parsed = z.object({
        slotId:z.number().int().min(1).max(3),
        answer:z.string().trim().min(1).max(30)
    }).strict().safeParse(req.body);

    if (!parsed.success) {
        return res.sendStatus(400);
    }

    const {slotId,answer} = parsed.data;

    if (questions[slotId].answer!==answer) {
        return res.status(400).json({
            success:false,
            code:"INCORRECT_ANSWER"
        });
    }

    try {

        const result = await pool.query(
            "SELECT tasks.complete_daily_task($1,$2) AS completed",
            [req.member.id,slotId]
        );

        if (!result.rows[0].completed) {
            return res.status(409).json({success:false});
        }

        res.json({
            success:true,
            demoPoints:1
        });

    } catch {
        res.sendStatus(503);
    }
});

module.exports = router;
