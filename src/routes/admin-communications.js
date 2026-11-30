"use strict";

const {z}=require("zod");
const {rateLimit}=require("express-rate-limit");
const {adminPool}=require("../database/admin-connection");

module.exports=function(router){

    const readLimiter=rateLimit({
        windowMs:60000,
        limit:120,
        standardHeaders:true,
        legacyHeaders:false
    });

    const writeLimiter=rateLimit({
        windowMs:60000,
        limit:20,
        standardHeaders:true,
        legacyHeaders:false
    });

    function guard(req,res,next){

        if(req.get("origin") !== require("../config/runtime").origin||
           !req.is("application/json")){

            return res.sendStatus(403);
        }

        next();
    }

    function fail(res,error){

        if(error.code==="42501"){
            return res.sendStatus(403);
        }

        if(error.code==="P0001"||
           error.code==="23514"){
            return res.sendStatus(409);
        }

        return res.sendStatus(503);
    }

    router.get(
        "/communications/announcements",
        readLimiter,
        async(req,res)=>{

            try{

                const result=await adminPool.query(
                    "SELECT * FROM communication.admin_announcements($1)",
                    [req.admin.id]
                );

                res.json({
                    success:true,
                    announcements:result.rows
                });

            }catch(error){

                fail(res,error);
            }
        }
    );

    router.post(
        "/communications/announcements",
        writeLimiter,
        guard,
        async(req,res)=>{

            const parsed=z.object({

                title:z.string().trim().min(3).max(150),

                message:z.string().trim().min(3).max(10000),

                pinned:z.boolean()

            }).strict().safeParse(req.body);

            if(!parsed.success){
                return res.sendStatus(400);
            }

            const d=parsed.data;

            try{

                const result=await adminPool.query(
                    "SELECT communication.admin_publish_announcement($1,$2,$3,$4) AS id",
                    [
                        req.admin.id,
                        d.title,
                        d.message,
                        d.pinned
                    ]
                );

                res.status(201).json({
                    success:true,
                    announcementId:result.rows[0].id
                });

            }catch(error){

                fail(res,error);
            }
        }
    );

    router.post(
        "/communications/announcements/update",
        writeLimiter,
        guard,
        async(req,res)=>{

            const parsed=z.object({

                announcementId:z.string().uuid(),

                pinned:z.boolean(),

                published:z.boolean()

            }).strict().safeParse(req.body);

            if(!parsed.success){
                return res.sendStatus(400);
            }

            const d=parsed.data;

            try{

                const result=await adminPool.query(
                    "SELECT communication.admin_update_announcement($1,$2,$3,$4) AS updated",
                    [
                        req.admin.id,
                        d.announcementId,
                        d.pinned,
                        d.published
                    ]
                );

                if(!result.rows[0].updated){
                    return res.sendStatus(409);
                }

                res.json({success:true});

            }catch(error){

                fail(res,error);
            }
        }
    );

    router.get(
        "/communications/messages",
        readLimiter,
        async(req,res)=>{

            try{

                const result=await adminPool.query(
                    "SELECT * FROM communication.admin_public_messages($1)",
                    [req.admin.id]
                );

                res.json({
                    success:true,
                    messages:result.rows
                });

            }catch(error){

                fail(res,error);
            }
        }
    );

    router.post(
        "/communications/messages/hide",
        writeLimiter,
        guard,
        async(req,res)=>{

            const parsed=z.object({

                messageId:z.string().uuid(),

                reason:z.string().trim().min(3).max(500)

            }).strict().safeParse(req.body);

            if(!parsed.success){
                return res.sendStatus(400);
            }

            try{

                const result=await adminPool.query(
                    "SELECT communication.admin_hide_public_message($1,$2,$3) AS hidden",
                    [
                        req.admin.id,
                        parsed.data.messageId,
                        parsed.data.reason
                    ]
                );

                if(!result.rows[0].hidden){
                    return res.sendStatus(409);
                }

                res.json({success:true});

            }catch(error){

                fail(res,error);
            }
        }
    );
};