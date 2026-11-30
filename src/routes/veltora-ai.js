"use strict";

const express = require("express");
const {z} = require("zod");
const rateLimit = require("express-rate-limit");
const {pool} = require("../database/connection");
const {getMember} = require("../services/auth");
const ai = require("../services/veltora-ai");

const router = express.Router();

router.use((req,res,next)=>{
    res.set("Cache-Control","no-store");
    next();
});

router.use(rateLimit({
    windowMs:60000,
    limit:30,
    standardHeaders:true,
    legacyHeaders:false
}));

router.post("/ask",async(req,res)=>{

    if(
        req.get("origin") !== require("../config/runtime").origin ||
        !req.is("application/json")
    ){
        return res.sendStatus(403);
    }

    const session=req.session;

    if(
        !session ||
        !session.userId ||
        session.adminId ||
        !Number.isSafeInteger(session.authenticatedAt) ||
        session.authenticatedAt>Date.now() ||
        Date.now()-session.authenticatedAt>=28800000
    ){
        return res.sendStatus(401);
    }

    const parsed=z.object({
        message:z.string().trim().min(1).max(500),
        language:z.enum(["ar","en"]).default("en")
    }).strict().safeParse(req.body);

    if(!parsed.success){
        return res.sendStatus(400);
    }

    try{

        const member=await getMember(session.userId);

        if(
            !member ||
            member.role!=="member" ||
            member.status!=="active"
        ){
            return res.sendStatus(403);
        }

        const result=await ai.answer(
            pool,
            session.userId,
            parsed.data.message,
            parsed.data.language
        );

        res.json(result);

    }catch(error){

        console.error("[VELTORA AI]",{
            name:error.name,
            code:error.code||"NO_CODE"
        });

        res.status(503).json({
            success:false,
            message:"ASSISTANT_UNAVAILABLE"
        });
    }
});

module.exports=router;