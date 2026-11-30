"use strict";

const express=require("express");
const {rateLimit}=require("express-rate-limit");
const {pool}=require("../database/connection");
const auth=require("../services/auth");

const router=express.Router();

router.use(async(req,res,next)=>{

    res.set("Cache-Control","no-store");

    const session=req.session;

    if (
        !session?.userId ||
        session.adminId ||
        !Number.isSafeInteger(session.authenticatedAt) ||
        session.authenticatedAt>Date.now() ||
        Date.now()-session.authenticatedAt>=28800000
    ) {
        return res.sendStatus(401);
    }

    try {

        const member=await auth.getMember(session.userId);

        if (
            !member ||
            member.role!=="member" ||
            member.status!=="active"
        ) {
            return res.sendStatus(403);
        }

        req.member=member;

        next();

    } catch {
        res.sendStatus(503);
    }
});

router.use(rateLimit({
    windowMs:60000,
    limit:60,
    standardHeaders:"draft-7",
    legacyHeaders:false
}));

router.get("/overview",async(req,res)=>{

    let client;

    try {

        client=await pool.connect();

        await client.query(
            "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY"
        );

        const balance=await client.query(
            "SELECT * FROM finance.member_wallet($1)",
            [req.member.id]
        );

        const history=await client.query(
            "SELECT * FROM finance.member_wallet_history($1)",
            [req.member.id]
        );

        await client.query("COMMIT");

        res.json({
            success:true,
            currency:"USD",
            realPaymentsEnabled:false,
            balance:balance.rows[0],
            history:history.rows
        });

    } catch {

        if(client){
            await client.query("ROLLBACK").catch(()=>{});
        }

        res.status(503).json({success:false});

    } finally {

        if(client) client.release();
    }
});

router.get("/requests",async(req,res)=>{

    try {

        const result=await pool.query(
            "SELECT * FROM finance.member_payment_requests($1)",
            [req.member.id]
        );

        res.json({
            success:true,
            requests:result.rows,
            realPaymentsEnabled:false
        });

    } catch {

        res.status(503).json({success:false});

    }
});

require("./wallet-operations")(router); module.exports = router;
