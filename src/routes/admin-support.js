"use strict";

const {z}=require("zod");
const {rateLimit}=require("express-rate-limit");
const {adminPool}=require("../database/admin-connection");

module.exports=function(router){

    const uuid=z.string().uuid();

    const offsetSchema=z.string()
        .regex(/^\d{1,7}$/)
        .transform(Number)
        .pipe(z.number().int().min(0).max(1000000));

    const readLimiter=rateLimit({

        windowMs:60000,
        limit:120,
        standardHeaders:true,
        legacyHeaders:false

    });

    const writeLimiter=rateLimit({

        windowMs:60000,
        limit:30,
        standardHeaders:true,
        legacyHeaders:false

    });

    function guard(req,res,next){

        if(req.get("origin") !== require("../config/runtime").origin ||
           !req.is("application/json")){

            return res.sendStatus(403);
        }

        next();
    }

    function fail(res,error){

        if(error.code==="42501"){
            return res.sendStatus(403);
        }

        if(error.code==="P0001"){
            return res.sendStatus(409);
        }

        return res.sendStatus(503);
    }

    router.get(
        "/support/tickets",
        readLimiter,
        async(req,res)=>{

            const offset=offsetSchema.safeParse(
                req.query.offset??"0"
            );

            if(!offset.success){
                return res.sendStatus(400);
            }

            try{

                const result=await adminPool.query(
                    "SELECT * FROM communication.admin_list_tickets($1,$2)",
                    [req.admin.id,offset.data]
                );

                res.json({
                    success:true,
                    tickets:result.rows,
                    offset:offset.data
                });

            }catch(error){

                fail(res,error);
            }
        }
    );

    router.get(
        "/support/tickets/:id/messages",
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

                const result=await adminPool.query(
                    "SELECT * FROM communication.admin_ticket_messages($1,$2,$3)",
                    [
                        req.admin.id,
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
        "/support/tickets/:id/messages",
        writeLimiter,
        guard,
        async(req,res)=>{

            const id=uuid.safeParse(req.params.id);

            const parsed=z.object({

                message:z.string().trim().min(1).max(4000)

            }).strict().safeParse(req.body);

            if(!id.success||!parsed.success){
                return res.sendStatus(400);
            }

            try{

                const result=await adminPool.query(
                    "SELECT communication.admin_reply($1,$2,$3) AS id",
                    [
                        req.admin.id,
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

    router.post(
        "/support/tickets/:id/close",
        writeLimiter,
        guard,
        async(req,res)=>{

            const id=uuid.safeParse(req.params.id);

            const parsed=z.object({})
                .strict()
                .safeParse(req.body);

            if(!id.success||!parsed.success){
                return res.sendStatus(400);
            }

            try{

                const result=await adminPool.query(
                    "SELECT communication.admin_close_ticket($1,$2) AS closed",
                    [req.admin.id,id.data]
                );

                if(!result.rows[0].closed){
                    return res.sendStatus(409);
                }

                res.json({
                    success:true,
                    closed:true
                });

            }catch(error){

                fail(res,error);
            }
        }
    );
};