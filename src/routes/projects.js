"use strict";

const express=require("express");
const {rateLimit}=require("express-rate-limit");
const {pool}=require("../database/connection");

const router=express.Router();

router.use((req,res,next)=>{

    res.set("Cache-Control","no-store");

    const s=req.session;

    if(!s?.userId ||
       s.adminId ||
       !Number.isSafeInteger(s.authenticatedAt) ||
       s.authenticatedAt>Date.now() ||
       Date.now()-s.authenticatedAt>28800000){

        return res.sendStatus(401);
    }

    next();
});

router.use(rateLimit({
    windowMs:60000,
    limit:60,
    standardHeaders:true,
    legacyHeaders:false
}));

router.get("/",async(req,res)=>{

    try{

        const result=await pool.query(
            "SELECT * FROM projects.member_published_projects($1)",
            [req.session.userId]
        );

        res.json({
            success:true,
            projects:result.rows
        });

    }catch(error){

        res.sendStatus(error.code==="42501"?403:503);
    }
});

router.get("/weekly",async(req,res)=>{

    try{

        const result=await pool.query(
            "SELECT * FROM finance.member_weekly_profit_reports($1)",
            [req.session.userId]
        );

        res.json({
            success:true,
            reports:result.rows,
            settlementEnabled:false
        });

    }catch(error){

        res.sendStatus(error.code==="42501"?403:503);
    }
});

module.exports=router;