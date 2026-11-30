"use strict";

const {z}=require("zod");
const {rateLimit}=require("express-rate-limit");
const {adminPool}=require("../database/admin-connection");

module.exports=function(router){

    const uuid=z.string().uuid();

    const date=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

    const reference=z.string().trim().min(3).max(500);

    const amount=z.number().int().min(1).max(1000000000000);

    const limiter=rateLimit({
        windowMs:60000,
        limit:30,
        standardHeaders:true,
        legacyHeaders:false
    });

    function writeGuard(req,res,next){

        if(req.get("origin") !== require("../config/runtime").origin ||
           !req.is("application/json")){

            return res.sendStatus(403);
        }

        next();
    }

    function read(path,sql){

        router.get(path,async(req,res)=>{

            try{

                const result=await adminPool.query(
                    sql,[req.admin.id]
                );

                res.json({
                    success:true,
                    records:result.rows,
                    settlementEnabled:false
                });

            }catch(error){

                res.sendStatus(error.code==="42501"?403:503);
            }
        });
    }

    function write(path,schema,sql,parameters){

        router.post(
            path,
            limiter,
            writeGuard,
            async(req,res)=>{

                const parsed=schema.strict().safeParse(req.body);

                if(!parsed.success){
                    return res.sendStatus(400);
                }

                try{

                    const result=await adminPool.query(
                        sql,
                        [req.admin.id,...parameters(parsed.data)]
                    );

                    const value=result.rows[0]?.result;

                    if(value===false || value==null){
                        return res.sendStatus(409);
                    }

                    res.json({
                        success:true,
                        result:value,
                        settlementEnabled:false
                    });

                }catch(error){

                    res.sendStatus(error.code==="42501"?403:409);
                }
            }
        );
    }

    read(
        "/projects",
        "SELECT * FROM projects.admin_list_projects($1)"
    );

    read(
        "/projects/records",
        "SELECT * FROM projects.admin_list_financial_records($1)"
    );

    read(
        "/projects/weekly",
        "SELECT * FROM finance.admin_list_weekly_reports($1)"
    );

    write(
        "/projects/create",

        z.object({
            code:z.string().regex(/^[A-Z0-9-]{3,30}$/),
            nameEn:z.string().trim().min(3).max(150),
            nameAr:z.string().trim().min(3).max(150),
            descriptionEn:z.string().trim().min(3).max(5000),
            descriptionAr:z.string().trim().min(3).max(5000),
            location:z.string().trim().min(3).max(300)
        }),

        "SELECT projects.admin_create_project($1,$2,$3,$4,$5,$6,$7) AS result",

        d=>[
            d.code,d.nameEn,d.nameAr,
            d.descriptionEn,d.descriptionAr,d.location
        ]
    );

    write(
        "/projects/publish",

        z.object({
            projectId:uuid,
            reference
        }),

        "SELECT projects.admin_publish_project($1,$2,$3) AS result",

        d=>[d.projectId,d.reference]
    );

    write(
        "/projects/records/create",

        z.object({
            projectId:uuid,
            operationId:uuid,
            type:z.enum(["revenue","expense"]),
            amountCents:amount,
            description:z.string().trim().min(3).max(1000),
            reference,
            realizedDate:date
        }),

        "SELECT projects.admin_record_financial_event($1,$2,$3,$4,$5,$6,$7,$8) AS result",

        d=>[
            d.projectId,d.operationId,d.type,
            d.amountCents,d.description,
            d.reference,d.realizedDate
        ]
    );

    write(
        "/projects/records/review",

        z.object({
            recordId:uuid,
            decision:z.enum(["verified","rejected"])
        }),

        "SELECT projects.admin_review_financial_event($1,$2,$3) AS result",

        d=>[d.recordId,d.decision]
    );

    write(
        "/projects/weekly/create",

        z.object({
            periodEnd:date,
            proposedDistributionCents:z.number()
                .int().min(0).max(1000000000000),
            reference
        }),

        "SELECT finance.admin_create_weekly_report($1,$2,$3,$4) AS result",

        d=>[
            d.periodEnd,
            d.proposedDistributionCents,
            d.reference
        ]
    );

    write(
        "/projects/weekly/review",

        z.object({
            reportId:uuid
        }),

        "SELECT finance.admin_review_weekly_report($1,$2) AS result",

        d=>[d.reportId]
    );
};