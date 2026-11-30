"use strict";

const crypto=require("node:crypto");

const assets={
    XAUUSD:2650,
    XAGUSD:31.5,
    BTCUSD:95000,
    ETHUSD:3400,
    EURUSD:1.08,
    GBPUSD:1.27,
    USOIL:72.4
};

const timeframes={
    M15:900000,
    H1:3600000,
    H4:14400000,
    D1:86400000
};

function generateCandles(symbol,timeframe,now=Date.now()) {

    if (
        !Object.hasOwn(assets,symbol) ||
        !Object.hasOwn(timeframes,timeframe)
    ) {
        throw new Error("INVALID MARKET");
    }

    const interval=timeframes[timeframe];

    const end=Math.floor(now/interval)*interval;

    const candles=[];

    const base=assets[symbol];

    function random(index,channel) {

        const hash=crypto.createHash("sha256")
            .update(symbol+":"+timeframe+":"+index+":"+channel)
            .digest();

        return hash.readUInt32BE(0)/4294967296;
    }

    function closeAt(index) {

        return base*Math.exp(
            0.045*Math.sin(index/31)+
            0.025*Math.sin(index/11)+
            0.009*Math.sin(index/3)+
            (random(index,"close")-.5)*.004
        );
    }

    for (let i=320;i>=1;i--) {

        const time=end-i*interval;
        const index=Math.floor(time/interval);

        const open=closeAt(index-1);
        const close=closeAt(index);

        candles.push({
            time,
            open,
            close,
            high:Math.max(open,close)*
                (1+random(index,"high")*.004),
            low:Math.min(open,close)*
                (1-random(index,"low")*.004)
        });
    }

    return candles;
}

module.exports={
    assets,
    timeframes,
    generateCandles
};
