"use strict";

const {z}=require("zod");
const {adminPool}=require("../database/admin-connection");

module.exports=function(router){

    router.get("/notifications",async(req,res)=>{

        try{

            const result=await adminPool.query(
                "SELECT * FROM communication.admin_notifications($1)",
                [req.admin.id]
            );

            res.json({
                success:true,
                notifications:result.rows
            });

        }catch{

            res.sendStatus(503);
        }
    });

    router.post("/notifications/read",async(req,res)=>{

        if(req.get("origin") !== require("../config/runtime").origin ||
           !req.is("application/json")){

            return res.sendStatus(403);
        }

        const parsed=z.object({
            notificationId:z.string().uuid()
        }).strict().safeParse(req.body);

        if(!parsed.success)return res.sendStatus(400);

        try{

            const result=await adminPool.query(
                "SELECT communication.admin_mark_notification($1,$2) AS marked",
                [req.admin.id,parsed.data.notificationId]
            );

            if(!result.rows[0].marked){
                return res.sendStatus(404);
            }

            res.json({success:true});

        }catch{

            res.sendStatus(503);
        }
    });

    router.get("/membership/pending-count",async(req,res)=>{

        try{

            const result=await adminPool.query(
                "SELECT membership.admin_pending_join_count($1) AS count",
                [req.admin.id]
            );

            res.json({
                success:true,
                count:result.rows[0].count
            });

        }catch{

            res.sendStatus(503);
        }
    });
};