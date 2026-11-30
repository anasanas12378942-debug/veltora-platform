"use strict";

const express=require("express");
const {z}=require("zod");
const {rateLimit}=require("express-rate-limit");
const {pool}=require("../database/connection");

const router=express.Router();

const uuid=z.string().uuid();

const message=z.string().trim().min(1).max(4000);

const offsetSchema=z.string()
    .regex(/^\d{1,7}$/)
    .transform(Number)
    .pipe(z.number().int().min(0).max(1000000));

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

    if(req.method!=="GET"){

        if(req.get("origin") !== require("../config/runtime").origin ||
           !req.is("application/json")){

            return res.sendStatus(403);
        }
    }

    next();
});

const readLimiter=rateLimit({

    windowMs:60000,
    limit:60,
    standardHeaders:true,
    legacyHeaders:false

});

const writeLimiter=rateLimit({

    windowMs:60000,
    limit:10,
    standardHeaders:true,
    legacyHeaders:false

});

const createLimiter=rateLimit({

    windowMs:3600000,
    limit:5,
    standardHeaders:true,
    legacyHeaders:false

});

function fail(res,error){

    if(error.code==="42501"){
        return res.sendStatus(403);
    }

    if(error.code==="P0001"){
        return res.sendStatus(409);
    }

    return res.sendStatus(503);
}

router.get("/tickets",readLimiter,async(req,res)=>{

    try{

        const result=await pool.query(
            "SELECT * FROM communication.member_list_tickets($1)",
            [req.session.userId]
        );

        res.json({
            success:true,
            tickets:result.rows
        });

    }catch(error){

        fail(res,error);
    }
});

router.post(
    "/tickets",
    writeLimiter,
    createLimiter,
    async(req,res)=>{

        const parsed=z.object({

            subject:z.string().trim().min(3).max(150),

            message:z.string().trim().min(3).max(4000)

        }).strict().safeParse(req.body);

        if(!parsed.success){
            return res.sendStatus(400);
        }

        try{

            const result=await pool.query(
                "SELECT communication.member_create_ticket($1,$2,$3) AS id",
                [
                    req.session.userId,
                    parsed.data.subject,
                    parsed.data.message
                ]
            );

            res.status(201).json({
                success:true,
                ticketId:result.rows[0].id
            });

        }catch(error){

            fail(res,error);
        }
    }
);

router.get(
    "/tickets/:id/messages",
    readLimiter,
    async(req,res)=>{

        const id=uuid.safeParse(req.params.id);

        const offset=offsetSchema.safeParse(
            req.query.offset??"0"
        );

        if(!id.success||!offset.success){
            return res.sendStatus(400);
        }

        try{

            const result=await pool.query(
                "SELECT * FROM communication.member_ticket_messages($1,$2,$3)",
                [
                    req.session.userId,
                    id.data,
                    offset.data
                ]
            );

            res.json({
                success:true,
                messages:result.rows,
                offset:offset.data
            });

        }catch(error){

            fail(res,error);
        }
    }
);

router.post(
    "/tickets/:id/messages",
    writeLimiter,
    async(req,res)=>{

        const id=uuid.safeParse(req.params.id);

        const parsed=z.object({
            message
        }).strict().safeParse(req.body);

        if(!id.success||!parsed.success){
            return res.sendStatus(400);
        }

        try{

            const result=await pool.query(
                "SELECT communication.member_reply($1,$2,$3) AS id",
                [
                    req.session.userId,
                    id.data,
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
    }
);

module.exports=router;