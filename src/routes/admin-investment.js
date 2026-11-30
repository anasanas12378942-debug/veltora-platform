const { adminPool } = require("../database/admin-connection");
const { z } = require("zod");

module.exports = function(router) {

    const base = "/finance/investment";

    router.use(base,(req,res,next) => {
        res.set("Cache-Control","no-store");

        if(req.method !== "GET" &&
            (req.get("origin") !== require("../config/runtime").origin ||
             !req.is("application/json"))) {
            return res.status(403).json({success:false});
        }

        next();
    });

    router.post(base+"/contract",async(req,res) => {
        try {
            const data = z.object({
                memberId:z.string().uuid(),
                projectId:z.string().uuid(),
                reference:z.string().regex(/^TEST-[A-Za-z0-9_-]{6,190}$/),
                capitalCents:z.string().regex(/^[1-9]\d{0,11}$/),
                shareBps:z.number().int().min(1).max(10000),
                start:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
                end:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()
            }).strict().parse(req.body);

            const r = await adminPool.query(
                `SELECT finance.admin_create_test_contract(
                    $1,$2,$3,$4,$5,$6,$7,$8
                ) AS id`,
                [
                    req.admin.id,
                    data.memberId,
                    data.projectId,
                    data.reference,
                    data.capitalCents,
                    data.shareBps,
                    data.start,
                    data.end
                ]
            );

            res.json({success:true,id:r.rows[0].id});

        } catch(e) {
            res.status(e instanceof z.ZodError ? 400 : 409)
                .json({success:false});
        }
    });

    router.post(base+"/preview",async(req,res) => {
        try {
            const data = z.object({
                reportId:z.string().uuid(),
                projectId:z.string().uuid(),
                profitCents:z.string().regex(/^[1-9]\d{0,11}$/),
                budgetCents:z.string().regex(/^[1-9]\d{0,11}$/),
                reference:z.string().regex(/^TEST-[A-Za-z0-9_-]{6,190}$/)
            }).strict().parse(req.body);

            if(BigInt(data.budgetCents)>BigInt(data.profitCents)) {
                return res.status(400).json({success:false});
            }

            const r = await adminPool.query(
                `SELECT finance.admin_create_distribution_preview(
                    $1,$2,$3,$4,$5,$6
                ) AS id`,
                [
                    req.admin.id,
                    data.reportId,
                    data.projectId,
                    data.profitCents,
                    data.budgetCents,
                    data.reference
                ]
            );

            res.json({success:true,id:r.rows[0].id});

        } catch(e) {
            res.status(e instanceof z.ZodError ? 400 : 409)
                .json({success:false});
        }
    });
};