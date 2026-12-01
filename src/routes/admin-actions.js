const { z } = require("zod");
const { adminPool } = require("../database/admin-connection");
const { readDocument } = require("../security/identity-reader");

module.exports = function(router) {

    const uuid = z.string().uuid();

    function validateWrite(req,res,next) {

        if (
            req.get("origin") !== require("../config/runtime").origin ||
            !req.is("application/json")
        ) {
            return res.sendStatus(403);
        }

        next();
    }

    router.get("/identity/:id",async(req,res) => {

        const member = uuid.safeParse(req.params.id);

        if (!member.success) {
            return res.sendStatus(400);
        }

        try {

            const result = await adminPool.query(
                "SELECT * FROM identity.admin_identity_context($1,$2)",
                [req.admin.id,member.data]
            );

            const record = result.rows[0];

            if (!record) {
                return res.sendStatus(404);
            }

            const image = await readDocument(
                record.member_id,
                record.document_id
            );

            res.set({
                "Cache-Control":"no-store, private",
                "Content-Type":"image/webp",
                "X-Content-Type-Options":"nosniff",
                "Content-Disposition":"inline",
                "X-Document-Id":record.document_id
            });

            res.once("finish",()=>image.fill(0));
            res.once("close",()=>image.fill(0));

            res.end(image);

        } catch {
            res.sendStatus(503);
        }
    });

    router.post("/identity/review",validateWrite,async(req,res) => {

        const parsed = z.object({
            memberId:uuid,
            documentId:uuid,
            decision:z.enum(["approved","rejected"]),
            paymentConfirmed:z.boolean().optional()
        }).strict().safeParse(req.body);

        if (!parsed.success) {
            return res.sendStatus(400);
        }

        const data = parsed.data;

        try {


            if(data.decision==="approved" &&
               data.paymentConfirmed!==true){
                return res.status(400).json({
                    success:false,
                    code:"PAYMENT_CONFIRMATION_REQUIRED"
                });
            }

            const result=await adminPool.query(
                "SELECT membership.admin_review_registration($1,$2,$3,$4) AS changed",
                [
                    req.admin.id,
                    data.memberId,
                    data.documentId,
                    data.decision
                ]
            );

            if(result.rows[0]?.changed!==true){
                return res.status(409).json({
                    success:false
                });
            }

            res.json({success:true});

        } catch(error) {
            console.error("[VELTORA ADMIN ACTION]", {
                route:req.path,
                name:error.name,
                code:error.code || "NO_CODE"
            });
            res.status(409).json({success:false});
        }
    });

    router.post("/members/status",validateWrite,async(req,res) => {

        const parsed = z.object({
            memberId:uuid,
            expectedStatus:z.enum([
                "pending","approved","active","suspended"
            ]),
            newStatus:z.enum([
                "approved","active","suspended"
            ]),
            reason:z.string().trim().min(3).max(500)
        }).strict().safeParse(req.body);

        if (!parsed.success) {
            return res.sendStatus(400);
        }

        const data = parsed.data;

        try {

            const result=await adminPool.query(
                "SELECT identity.admin_change_member_status($1,$2,$3,$4,$5) AS changed",
                [
                    req.admin.id,
                    data.memberId,
                    data.expectedStatus,
                    data.newStatus,
                    data.reason
                ]
            );

            if(result.rows[0]?.changed!==true){
                return res.status(409).json({
                    success:false
                });
            }

            res.json({success:true});

        } catch(error) {
            console.error("[VELTORA ADMIN ACTION]", {
                route:req.path,
                name:error.name,
                code:error.code || "NO_CODE"
            });
            res.status(409).json({success:false});
        }
    });
};
