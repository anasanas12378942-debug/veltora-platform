"use strict";

const {z}=require("zod");
const {rateLimit}=require("express-rate-limit");
const {adminPool}=require("../database/admin-connection");

module.exports=function(router){

    const schema=z.object({

        memberId:z.string().uuid(),

        type:z.enum([
            "participation",
            "consistency",
            "verified_service"
        ]),

        points:z.number().int().min(1).max(100),

        reference:z.string().trim().min(5).max(500)

    }).strict();

    router.get("/community/activity",async(req,res)=>{

        try{

            const result=await adminPool.query(
                "SELECT * FROM community.admin_activity_history($1)",
                [req.admin.id]
            );

            res.json({
                success:true,
                records:result.rows
            });

        }catch{

            res.sendStatus(503);
        }
    });

    router.post(
        "/community/activity",

        rateLimit({
            windowMs:60000,
            limit:20,
            standardHeaders:true,
            legacyHeaders:false
        }),

        async(req,res)=>{

            if(req.get("origin") !== require("../config/runtime").origin||
               !req.is("application/json")){

                return res.sendStatus(403);
            }

            const parsed=schema.safeParse(req.body);

            if(!parsed.success){
                return res.sendStatus(400);
            }

            const d=parsed.data;

            try{

                const result=await adminPool.query(
                    "SELECT community.admin_record_activity($1,$2,$3,$4,$5) AS id",
                    [
                        req.admin.id,
                        d.memberId,
                        d.type,
                        d.points,
                        d.reference
                    ]
                );

                res.json({
                    success:true,
                    activityId:result.rows[0].id,
                    financialSettlementEnabled:false
                });

            }catch{

                res.sendStatus(409);
            }
        }
    );
};