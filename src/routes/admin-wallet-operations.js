const { adminPool } = require("../database/admin-connection");
const { z } = require("zod");

module.exports = function(router) {


    router.get("/finance/requests/:requestId/barcode",async(req,res)=>{
        res.set("Cache-Control","private, no-store");
        res.set("X-Content-Type-Options","nosniff");
        res.set("Cross-Origin-Resource-Policy","same-origin");

        try {
            const requestId = z.string().uuid()
                .parse(req.params.requestId);

            const result = await adminPool.query(
                "SELECT * FROM finance.admin_withdrawal_barcode($1,$2)",
                [req.admin.id,requestId]
            );

            const image = result.rows[0];

            if(!image){
                return res.sendStatus(404);
            }

            res.set("Content-Type",image.mime_type);
            res.send(image.image_bytes);

        } catch(error){
            res.sendStatus(403);
        }
    });


    router.post("/finance/requests/withdrawal/complete",async(req,res)=>{
        res.set("Cache-Control","no-store");

        if(req.get("origin") !== require("../config/runtime").origin ||
           !req.is("application/json")){
            return res.sendStatus(403);
        }

        try{
            const data = z.object({
                requestId:z.string().uuid(),
                confirmed:z.literal(true)
            }).strict().parse(req.body);

            const result = await adminPool.query(
                "SELECT finance.admin_complete_withdrawal($1,$2) AS id",
                [req.admin.id,data.requestId]
            );

            res.json({
                success:true,
                journalId:result.rows[0].id,
                realPayment:false
            });

        }catch(error){
            res.status(409).json({success:false});
        }
    });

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