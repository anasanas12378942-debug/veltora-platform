const { adminPool } = require("../database/admin-connection");
const { z } = require("zod");

module.exports = function(router) {

    router.post("/finance/requests/review", async(req,res) => {
        try {
            res.set("Cache-Control","no-store");

            if(req.get("origin") !== require("../config/runtime").origin
                || !req.is("application/json")) {
                return res.status(403).json({success:false});
            }

            const data = z.object({
                type:z.enum(["deposit","withdrawal"]),
                requestId:z.string().uuid(),
                decision:z.enum(["approved","rejected"]),
                reference:z.string().trim().max(200).optional(),
                note:z.string().trim().min(3).max(500)
            }).strict().parse(req.body);

            let r;

            if(data.type === "deposit") {
                if(data.decision === "approved" &&
                    !/^TEST-[A-Za-z0-9_-]{6,190}$/.test(data.reference || "")) {
                    return res.status(400).json({success:false});
                }

                r = await adminPool.query(
                    "SELECT finance.admin_review_deposit_request($1,$2,$3,$4,$5) AS changed",
                    [
                        req.admin.id,
                        data.requestId,
                        data.decision,
                        data.reference || null,
                        data.note
                    ]
                );
            } else {
                r = await adminPool.query(
                    "SELECT finance.admin_review_withdrawal_request($1,$2,$3,$4) AS changed",
                    [
                        req.admin.id,
                        data.requestId,
                        data.decision,
                        data.note
                    ]
                );
            }

            if(r.rows[0]?.changed !== true) {
                return res.status(409).json({success:false});
            }

            res.json({success:true});

        } catch(e) {
            res.status(e instanceof z.ZodError ? 400 : 409)
                .json({success:false});
        }
    });

};