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
       Date.now()-s.authenticatedAt>=28800000){

        return res.sendStatus(401);
    }

    if(req.method!=="GET"&&(
        req.get("origin") !== require("../config/runtime").origin||
        !req.is("application/json")
    )){
        return res.sendStatus(403);
    }

    next();
});

router.use(rateLimit({
    windowMs:60000,
    limit:60,
    standardHeaders:true,
    legacyHeaders:false
}));

function fail(res,error){

    if(error.code==="42501"){
        return res.sendStatus(403);
    }

    if(error.code==="P0001"){
        return res.sendStatus(409);
    }

    return res.sendStatus(503);
}

router.get("/announcements",async(req,res)=>{

    try{

        const result=await pool.query(
            "SELECT * FROM communication.member_announcements($1)",
            [req.session.userId]
        );

        res.json({
            success:true,
            announcements:result.rows
        });

    }catch(error){

        fail(res,error);
    }
});

router.get("/messages",async(req,res)=>{

    try{

        const result=await pool.query(
            "SELECT * FROM communication.member_public_messages($1)",
            [req.session.userId]
        );

        res.json({
            success:true,
            messages:result.rows
        });

    }catch(error){

        fail(res,error);
    }
});

router.post("/messages",async(req,res)=>{

    const parsed=z.object({

        message:z.string().trim().min(1).max(1000)

    }).strict().safeParse(req.body);

    if(!parsed.success){
        return res.sendStatus(400);
    }

    try{

        const result=await pool.query(
            "SELECT communication.member_send_public_message($1,$2) AS id",
            [
                req.session.userId,
                parsed.data.message
            ]
        );

        res.status(201).json({
            success:true,
            messageId:result.rows[0].id
        });

    }catch(error){

        fail(res,error);
    }
});

module.exports=router;