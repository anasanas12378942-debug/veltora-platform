"use strict";

const {z}=require("zod");
const {adminPool}=require("../database/admin-connection");

module.exports=function(router){

    router.get("/membership/requests",async(req,res)=>{

        const offset=Number(req.query.offset||0);

        if(!Number.isSafeInteger(offset)||
           offset<0||offset>1000000){

            return res.sendStatus(400);
        }

        try {

            const result=await adminPool.query(
                "SELECT r.*, identity.admin_member_full_name($1,r.member_id) AS full_name FROM membership.admin_join_requests($1,$2) r",
                [req.admin.id,offset]
            );

            res.json({
                success:true,
                requests:result.rows,
                realPaymentsEnabled:false
            });

        } catch {

            res.status(503).json({success:false});
        }
    });

    router.post("/membership/review",async(req,res)=>{

        if(req.get("origin") !== require("../config/runtime").origin ||
           !req.is("application/json")){

            return res.sendStatus(403);
        }

        const parsed=z.object({
            requestId:z.string().uuid(),
            decision:z.enum(["approved","rejected"]),
            reference:z.string().trim().max(200),
            note:z.string().trim().min(3).max(500)
        }).strict().safeParse(req.body);

        if(!parsed.success){
            return res.sendStatus(400);
        }

        const data=parsed.data;

        if(data.decision==="approved" &&
           !data.reference.startsWith("TEST-")){

            return res.status(400).json({
                success:false,
                message:"TEST REFERENCE REQUIRED"
            });
        }

        try {

            const result=await adminPool.query(
                "SELECT membership.review_and_activate($1,$2,$3,$4,$5) AS reviewed",
                [
                    req.admin.id,
                    data.requestId,
                    data.decision,
                    data.reference,
                    data.note
                ]
            );

            if(result.rows[0].reviewed!==true){
                return res.status(409).json({success:false});
            }

            res.json({
                success:true,
                realPaymentsEnabled:false
            });

        } catch {

            res.status(409).json({success:false});
        }
    });
};