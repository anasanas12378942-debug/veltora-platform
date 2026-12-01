"use strict";

const {adminPool}=require("../database/admin-connection");

module.exports=function(router){
    router.get("/finance/requests",async(req,res)=>{

        const offset=Number(req.query.offset||0);

        if(!Number.isSafeInteger(offset)||
           offset<0||offset>1000000){

            return res.sendStatus(400);
        }

        try {

            const result=await adminPool.query(
                "SELECT r.*, identity.admin_member_full_name($1,r.member_id) AS full_name FROM finance.admin_payment_details($1,$2) r",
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


    router.get("/finance/summary",async(req,res)=>{

        try {

            const result=await adminPool.query(
                "SELECT finance.admin_financial_summary($1) AS summary",
                [req.admin.id]
            );

            res.json({
                success:true,
                summary:result.rows[0].summary
            });

        } catch {

            res.status(503).json({success:false});
        }
    });
};
