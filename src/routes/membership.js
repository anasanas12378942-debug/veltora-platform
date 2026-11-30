"use strict";

const express=require("express");
const {rateLimit}=require("express-rate-limit");
const {pool}=require("../database/connection");

const router=express.Router();

router.use((req,res,next)=>{

    res.set("Cache-Control","no-store");

    const session=req.session;

    if(!session?.userId ||
       session.adminId ||
       !Number.isSafeInteger(session.authenticatedAt) ||
       session.authenticatedAt>Date.now() ||
       Date.now()-session.authenticatedAt>28800000){

        return res.sendStatus(401);
    }

    next();
});

router.get("/status",async(req,res)=>{

    try {

        const result=await pool.query(
            "SELECT * FROM membership.member_join_status($1)",
            [req.session.userId]
        );

        res.json({
            success:true,
            request:result.rows[0]||null,
            realPaymentsEnabled:false
        });

    } catch {

        res.status(403).json({success:false});
    }
});

router.post(
    "/submit",

    rateLimit({
        windowMs:60000,
        limit:5,
        standardHeaders:true,
        legacyHeaders:false
    }),

    async(req,res)=>{

        if(req.get("origin") !== require("../config/runtime").origin ||
           !req.is("application/json")){

            return res.sendStatus(403);
        }

        try {

            const result=await pool.query(
                "SELECT membership.submit_join_request($1) AS id",
                [req.session.userId]
            );

            res.json({
                success:true,
                requestId:result.rows[0].id,
                realPaymentsEnabled:false
            });

        } catch {

            res.status(409).json({success:false});
        }
    }
);

module.exports=router;