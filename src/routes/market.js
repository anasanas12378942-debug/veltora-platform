const express=require("express");
const {rateLimit}=require("express-rate-limit");
const {pool}=require("../database/connection");
const auth=require("../services/auth");
const {analyze}=require("../services/technical-analysis");

const {
    assets,
    timeframes,
    generateCandles
}=require("../services/market-simulation");

const router=express.Router();

router.use(async(req,res,next)=>{

    res.set("Cache-Control","no-store");

    const session=req.session;

    if (
        !session?.userId ||
        !Number.isSafeInteger(session.authenticatedAt) ||
        session.authenticatedAt>Date.now() ||
        Date.now()-session.authenticatedAt>=28800000
    ) {
        return res.sendStatus(401);
    }

    try {

        const member=await auth.getMember(session.userId);

        if (!member || member.status!=="active") {
            return res.sendStatus(403);
        }

        next();

    } catch {
        res.sendStatus(503);
    }
});

router.use(rateLimit({
    windowMs:60000,
    limit:60,
    standardHeaders:"draft-7",
    legacyHeaders:false
}));

router.get("/analysis",async(req,res)=>{

    const symbol=req.query.symbol||"XAUUSD";
    const timeframe=req.query.timeframe||"H1";

    if (
        typeof symbol!=="string" ||
        typeof timeframe!=="string" ||
        !Object.hasOwn(assets,symbol) ||
        !Object.hasOwn(timeframes,timeframe)
    ) {
        return res.sendStatus(400);
    }

    try {

        const candles=generateCandles(symbol,timeframe);

        const analysis=analyze(candles);

        const closedAt=new Date(
            candles.at(-1).time+timeframes[timeframe]
        );

        await pool.query(
            `SELECT market.record_demo_signal(
                $1,$2,$3,$4,$5,$6,$7,$8
            )`,
            [
                symbol,
                timeframe,
                analysis.direction,
                analysis.referencePrice,
                analysis.confidenceScore,
                JSON.stringify(analysis.indicators),
                JSON.stringify(analysis.reasons),
                closedAt
            ]
        );

        const history=await pool.query(
            "SELECT * FROM market.demo_signal_history($1,$2)",
            [symbol,timeframe]
        );

        res.json({
            success:true,
            simulation:true,
            symbol,
            timeframe,
            closedAt,
            analysis,
            candles:candles.slice(-80),
            history:history.rows
        });

    } catch {
        res.status(503).json({success:false});
    }
});

module.exports=router;
