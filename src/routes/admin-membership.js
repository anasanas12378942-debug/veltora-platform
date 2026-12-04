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

    router.post("/membership/receipt/record",async(req,res)=>{

        res.set("Cache-Control","no-store");

        if(req.get("origin") !== require("../config/runtime").origin ||
           !req.is("application/json")){
            return res.sendStatus(403);
        }

        const parsed=z.object({
            requestId:z.string().uuid(),
            channel:z.string().trim().min(2).max(100),
            reference:z.string().trim().min(3).max(200),
            evidence:z.string().trim().min(3).max(500),
            receivedAt:z.string().datetime({offset:true})
        }).strict().safeParse(req.body);

        if(!parsed.success){
            return res.sendStatus(400);
        }

        let client;

        try{
            client=await adminPool.connect();

            const env=await client.query(
                "SELECT current_database() AS name"
            );

            if(!/^veltora_staging_[0-9]{14}$/.test(
                env.rows[0].name
            )){
                return res.sendStatus(403);
            }

            const d=parsed.data;

            const result=await client.query(
                "SELECT finance.record_membership_receipt($1,$2,$3,$4,$5,$6) AS id",
                [
                    req.admin.id,
                    d.requestId,
                    d.channel,
                    d.reference,
                    d.evidence,
                    d.receivedAt
                ]
            );

            res.json({
                success:true,
                receiptId:result.rows[0].id,
                financialPosting:false,
                realPaymentsEnabled:false
            });

        }catch{
            res.status(409).json({success:false});
        }finally{
            if(client) client.release();
        }
    });

    router.post("/membership/receipt/verify",async(req,res)=>{

        res.set("Cache-Control","no-store");

        if(req.get("origin") !== require("../config/runtime").origin ||
           !req.is("application/json")){
            return res.sendStatus(403);
        }

        const parsed=z.object({
            requestId:z.string().uuid()
        }).strict().safeParse(req.body);

        if(!parsed.success){
            return res.sendStatus(400);
        }

        let client;

        try {
            client=await adminPool.connect();

            const environment=await client.query(
                "SELECT current_database() AS name"
            );

            if(!/^veltora_staging_[0-9]{14}$/.test(
                environment.rows[0].name
            )){
                return res.sendStatus(403);
            }

            const result=await client.query(
                "SELECT finance.verify_membership_receipt($1,$2) AS receipt",
                [req.admin.id,parsed.data.requestId]
            );

            res.json({
                success:true,
                receipt:result.rows[0].receipt,
                financialPosting:false,
                realPaymentsEnabled:false
            });

        } catch {
            res.status(409).json({success:false});
        } finally {
            if(client) client.release();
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