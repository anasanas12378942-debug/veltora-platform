const { adminPool } = require("../database/admin-connection");
const { z } = require("zod");

module.exports = function(router) {

    router.get("/finance/accounting-health", async(req,res) => {
        res.set("Cache-Control","no-store");

        try {
            const r = await adminPool.query(
                "SELECT finance.admin_accounting_health($1) AS health",
                [req.admin.id]
            );

            res.json({
                success:true,
                health:r.rows[0].health
            });

        } catch(e) {
            res.status(503).json({success:false});
        }
    });

    router.post("/finance/requests/settle", async(req,res) => {
        res.set("Cache-Control","no-store");

        if(req.get("origin") !== require("../config/runtime").origin
            || !req.is("application/json")) {
            return res.status(403).json({success:false});
        }

        try {
            const data = z.object({
                requestId:z.string().uuid(),
                reference:z.string().regex(
                    /^TEST-[A-Za-z0-9_-]{6,190}$/
                )
            }).strict().parse(req.body);

            const r = await adminPool.query(
                "SELECT finance.admin_settle_test_payment($1,$2,$3) AS id",
                [
                    req.admin.id,
                    data.requestId,
                    data.reference
                ]
            );

            res.json({
                success:true,
                journalId:r.rows[0].id,
                realPayment:false
            });

        } catch(e) {
            res.status(
                e instanceof z.ZodError ? 400 : 409
            ).json({success:false});
        }
    });
};