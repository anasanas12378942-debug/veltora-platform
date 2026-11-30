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

router.get("/power",async(req,res)=>{

    try{

        const result=await pool.query(
            "SELECT community.member_power($1) AS power",
            [req.session.userId]
        );

        res.json({
            success:true,
            power:result.rows[0].power
        });

    }catch(error){

        res.sendStatus(error.code==="42501"?403:503);
    }
});

router.get("/team",async(req,res)=>{

    const raw=req.query.offset??"0";

    if(typeof raw!=="string" ||
       !/^\d{1,7}$/.test(raw)){

        return res.sendStatus(400);
    }

    const offset=Number(raw);

    if(offset>1000000){
        return res.sendStatus(400);
    }

    try{

        const result=await pool.query(
            "SELECT * FROM community.member_team($1,$2)",
            [req.session.userId,offset]
        );

        res.json({
            success:true,
            members:result.rows,
            offset
        });

    }catch(error){

        res.sendStatus(error.code==="42501"?403:503);
    }
});

module.exports=router;