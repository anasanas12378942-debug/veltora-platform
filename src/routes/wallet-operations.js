const { pool } = require("../database/connection");
const { z } = require("zod");

const { rateLimit } = require("express-rate-limit");

const walletWriteLimiter = rateLimit({
    windowMs: 60000,
    limit: 10,
    standardHeaders: "draft-7",
    legacyHeaders: false
});

module.exports = function(router) {

    router.use("/requests/create", walletWriteLimiter);
    router.use("/requests/cancel", walletWriteLimiter);

    router.get("/financial-policy", async(req,res) => {
        try {
            res.set("Cache-Control","no-store");

            const r = await pool.query(
                "SELECT finance.member_financial_policy($1) AS policy",
                [req.member.id]
            );

            res.json({success:true,policy:r.rows[0].policy});
        } catch(e) {
            res.status(403).json({success:false});
        }
    });


    const barcodeMulter = require("multer");

    const barcodeUpload = barcodeMulter({
        storage:barcodeMulter.memoryStorage(),
        limits:{
            fileSize:2097152,
            files:1,
            fields:2,
            parts:4,
            fieldSize:100
        }
    }).single("barcode");

    router.post("/requests/withdrawal",walletWriteLimiter,async(req,res)=>{
        res.set("Cache-Control","no-store");

        if(req.get("origin") !== require("../config/runtime").origin ||
           !req.is("multipart/form-data")){
            return res.sendStatus(403);
        }

        barcodeUpload(req,res,async(error)=>{
            try {
                if(error || !req.file){
                    return res.status(400).json({
                        success:false,
                        code:"BARCODE_REQUIRED"
                    });
                }

                const data = z.object({
                    operationId:z.string().uuid(),
                    amountCents:z.string().regex(/^[1-9][0-9]{0,8}$/)
                }).strict().parse(req.body);

                const amount = BigInt(data.amountCents);

                if(amount<5000n || amount>50000n){
                    return res.status(400).json({
                        success:false,
                        code:"WITHDRAWAL_LIMIT"
                    });
                }

                const image = req.file.buffer;
                const mime = req.file.mimetype;

                const valid =
                    (mime==="image/jpeg" &&
                     image.subarray(0,3).toString("hex")==="ffd8ff")
                    ||
                    (mime==="image/png" &&
                     image.subarray(0,8).toString("hex")==="89504e470d0a1a0a")
                    ||
                    (mime==="image/webp" &&
                     image.subarray(0,4).toString()==="RIFF" &&
                     image.subarray(8,12).toString()==="WEBP");

                if(!valid){
                    return res.status(400).json({
                        success:false,
                        code:"INVALID_BARCODE"
                    });
                }

                const result = await pool.query(
                    "SELECT finance.member_create_barcode_withdrawal($1,$2,$3,$4,$5) AS id",
                    [
                        req.member.id,
                        data.operationId,
                        data.amountCents,
                        mime,
                        image
                    ]
                );

                res.json({
                    success:true,
                    id:result.rows[0].id
                });

            } catch(error){
                res.status(error instanceof z.ZodError ? 400 : 409)
                    .json({success:false});
            }
        });
    });

    router.post("/requests/create", async(req,res) => {
        try {
            res.set("Cache-Control","no-store");

            if(req.get("origin") !== require("../config/runtime").origin
                || !req.is("application/json")) {
                return res.status(403).json({success:false});
            }

            const data = z.object({
                type:z.enum(["deposit","withdrawal"]),
                operationId:z.string().uuid(),
                amountCents:z.string().regex(/^[1-9]\d{0,8}$/)
            }).strict().parse(req.body);

            if (data.type === "withdrawal") {
    const amount = BigInt(data.amountCents);

    if (amount < 5000n || amount > 50000n) {
        return res.status(400).json({
            success: false,
            code: "WITHDRAWAL_LIMIT",
            minimumCents: 5000,
            maximumCents: 50000
        });
    }
}


            if(data.type==="withdrawal"){
                return res.status(400).json({
                    success:false,
                    code:"BARCODE_REQUIRED"
                });
            }

            const sql = data.type === "deposit"
                ? "SELECT finance.member_create_deposit_request($1,$2,$3) AS id"
                : "SELECT finance.member_create_withdrawal_request($1,$2,$3) AS id";

            const r = await pool.query(sql,[
                req.member.id,
                data.operationId,
                data.amountCents
            ]);

            res.json({success:true,id:r.rows[0].id});

        } catch(e) {
            res.status(e instanceof z.ZodError ? 400 : 409)
                .json({success:false});
        }
    });

    router.post("/requests/cancel", async(req,res) => {
        try {
            res.set("Cache-Control","no-store");

            if(req.get("origin") !== require("../config/runtime").origin
                || !req.is("application/json")) {
                return res.status(403).json({success:false});
            }

            const data = z.object({
                type:z.enum(["deposit","withdrawal"]),
                requestId:z.string().uuid()
            }).strict().parse(req.body);



            const sql = data.type === "deposit"
                ? "SELECT finance.member_cancel_deposit_request($1,$2) AS changed"
                : "SELECT finance.member_cancel_withdrawal_request($1,$2) AS changed";

            const r = await pool.query(sql,[
                req.member.id,data.requestId
            ]);

            if(r.rows[0]?.changed !== true) {
                return res.status(409).json({success:false});
            }

            res.json({success:true});

        } catch(e) {
            res.status(409).json({success:false});
        }
    });

};