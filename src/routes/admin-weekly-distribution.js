const { adminPool } = require("../database/admin-connection");
const { z } = require("zod");

module.exports = function(router) {

    router.use("/finance/weekly-distribution", (req,res,next) => {
        res.set("Cache-Control","no-store");

        if(req.method !== "GET") {
            if(req.get("origin") !== require("../config/runtime").origin
                || !req.is("application/json")) {
                return res.status(403).json({success:false});
            }
        }

        next();
    });

    router.get("/finance/weekly-distribution/history", async(req,res) => {
        try {
            const r = await adminPool.query(
                "SELECT finance.admin_weekly_distribution_history($1) AS history",
                [req.admin.id]
            );

            res.json({success:true,history:r.rows[0].history});
        } catch(e) {
            res.status(503).json({success:false});
        }
    });



    router.get("/finance/weekly-distribution/task-history",
        async(req,res)=>{
        try{
            const r = await adminPool.query(
                "SELECT finance.admin_task_distribution_history($1) AS history",
                [req.admin.id]
            );

            res.json({
                success:true,
                history:r.rows[0].history
            });

        }catch(error){
            res.status(503).json({success:false});
        }
    });

    router.post("/finance/weekly-distribution/task-approve",
        async(req,res)=>{
        try{

            const data = z.object({
                friday:z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/),

                pointValueCents:z.string()
                    .regex(/^(0|[1-9][0-9]{0,8})$/),

                budgetCents:z.string()
                    .regex(/^(0|[1-9][0-9]{0,14})$/),

                reference:z.string()
                    .trim().min(3).max(500),

                expectedPoints:z.string()
                    .regex(/^(0|[1-9][0-9]{0,14})$/),

                confirmed:z.literal(true)

            }).strict().parse(req.body);

            const r = await adminPool.query(
                "SELECT finance.admin_approve_task_distribution($1,$2,$3,$4,$5,$6) AS id",
                [
                    req.admin.id,
                    data.friday,
                    data.pointValueCents,
                    data.budgetCents,
                    data.reference,
                    data.expectedPoints
                ]
            );

            res.json({
                success:true,
                id:r.rows[0].id,
                realPayment:false
            });

        }catch(error){

            const allowed = [
                "WEEK ALREADY DISTRIBUTED",
                "BUDGET EXCEEDS VERIFIED PROFIT",
                "DISTRIBUTION EXCEEDS BUDGET",
                "PREVIEW CHANGED",
                "NO COMPLETED TASKS",
                "PENDING FINANCIAL RECORDS",
                "OVERLAPPING DISTRIBUTION"
            ];

            res.status(409).json({
                success:false,
                code:allowed.includes(error.message)
                    ? error.message
                    : "DISTRIBUTION_FAILED"
            });
        }
    });

    router.post("/finance/weekly-distribution/task-preview",
        async(req,res)=>{
        try{

            const data = z.object({
                friday:z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/),
                pointValueCents:z.string().regex(/^(0|[1-9][0-9]{0,8})$/)
            }).strict().parse(req.body);

            const result = await adminPool.query(
                "SELECT finance.admin_named_task_preview($1,$2,$3) AS preview",
                [
                    req.admin.id,
                    data.friday,
                    data.pointValueCents
                ]
            );

            res.json({
                success:true,
                preview:result.rows[0].preview
            });

        }catch(error){
            res.status(409).json({success:false});
        }
    });

    router.post("/finance/weekly-distribution/prepare", async(req,res) => {
        try {
            const data = z.object({
                periodEnd:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
                amountCents:z.string().regex(/^[1-9]\d{0,11}$/),
                reference:z.string().trim().min(3).max(500)
            }).strict().parse(req.body);

            const r = await adminPool.query(
                "SELECT finance.admin_prepare_weekly_distribution($1,$2,$3,$4) AS id",
                [
                    req.admin.id,
                    data.periodEnd,
                    data.amountCents,
                    data.reference
                ]
            );

            res.json({success:true,id:r.rows[0].id});
        } catch(e) {
            res.status(e instanceof z.ZodError ? 400 : 409)
                .json({success:false});
        }
    });

    router.get("/finance/weekly-distribution/previews", async(req,res) => {
        try {
            const r = await adminPool.query(
                "SELECT * FROM finance.admin_distribution_previews($1)",
                [req.admin.id]
            );

            res.json({success:true,previews:r.rows});
        } catch(e) {
            res.status(503).json({success:false});
        }
    });

    router.post("/finance/weekly-distribution/settle", async(req,res) => {
        try {
            const data = z.object({
                reportId:z.string().uuid()
            }).strict().parse(req.body);

            const r = await adminPool.query(
                "SELECT finance.admin_settle_test_weekly_report($1,$2) AS id",
                [req.admin.id,data.reportId]
            );

            res.json({success:true,id:r.rows[0].id});
        } catch(e) {
            res.status(e instanceof z.ZodError ? 400 : 409)
                .json({success:false});
        }
    });

};