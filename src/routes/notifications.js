"use strict";

const express=require("express");
const {z}=require("zod");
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
            "SELECT * FROM communication.member_notifications($1)",
            [req.session.userId]
        );

        res.json({
            success:true,
            notifications:result.rows
        });

    }catch{

        res.sendStatus(503);
    }
});

router.post("/read",async(req,res)=>{

    if(req.get("origin") !== require("../config/runtime").origin ||
       !req.is("application/json")){

        return res.sendStatus(403);
    }

    const parsed=z.object({
        notificationId:z.string().uuid()
    }).strict().safeParse(req.body);

    if(!parsed.success)return res.sendStatus(400);

    try{

        const result=await pool.query(
            "SELECT communication.member_mark_notification($1,$2) AS marked",
            [req.session.userId,parsed.data.notificationId]
        );

        if(!result.rows[0].marked){
            return res.sendStatus(404);
        }

        res.json({success:true});

    }catch{

        res.sendStatus(503);
    }
});

module.exports=router;