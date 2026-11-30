"use strict";

const mean = values =>
    values.reduce((a,b)=>a+b,0)/values.length;

function emaSeries(values,period) {

    if (values.length<period) {
        throw new Error("INSUFFICIENT DATA");
    }

    const result = Array(period-1).fill(null);

    let current = mean(values.slice(0,period));

    result.push(current);

    const multiplier = 2/(period+1);

    for (let i=period;i<values.length;i++) {

        current =
            values[i]*multiplier+
            current*(1-multiplier);

        result.push(current);
    }

    return result;
}

function rsi(values,period=14) {

    let gain=0;
    let loss=0;

    for (let i=1;i<=period;i++) {

        const change=values[i]-values[i-1];

        gain+=Math.max(change,0);
        loss+=Math.max(-change,0);
    }

    gain/=period;
    loss/=period;

    for (let i=period+1;i<values.length;i++) {

        const change=values[i]-values[i-1];

        gain=(gain*(period-1)+Math.max(change,0))/period;
        loss=(loss*(period-1)+Math.max(-change,0))/period;
    }

    if (gain===0 && loss===0) return 50;
    if (loss===0) return 100;

    return 100-100/(1+gain/loss);
}

function atr(candles,period=14) {

    const ranges=[];

    for (let i=1;i<candles.length;i++) {

        const candle=candles[i];
        const previous=candles[i-1].close;

        ranges.push(Math.max(
            candle.high-candle.low,
            Math.abs(candle.high-previous),
            Math.abs(candle.low-previous)
        ));
    }

    let result=mean(ranges.slice(0,period));

    for (let i=period;i<ranges.length;i++) {
        result=(result*(period-1)+ranges[i])/period;
    }

    return result;
}

function analyze(candles) {

    if (!Array.isArray(candles) || candles.length<250) {
        throw new Error("INSUFFICIENT CANDLES");
    }

    for (const c of candles) {

        if (
            ![c.open,c.high,c.low,c.close].every(
                v=>Number.isFinite(v)&&v>0
            ) ||
            c.high<Math.max(c.open,c.close) ||
            c.low>Math.min(c.open,c.close)
        ) {
            throw new Error("INVALID CANDLE");
        }
    }

    const closes=candles.map(c=>c.close);
    const price=closes.at(-1);

    const ema20=emaSeries(closes,20).at(-1);
    const ema50=emaSeries(closes,50).at(-1);
    const ema200=emaSeries(closes,200).at(-1);

    const ema12=emaSeries(closes,12);
    const ema26=emaSeries(closes,26);

    const macdValues=closes
        .map((_,i)=>ema26[i]===null
            ?null
            :ema12[i]-ema26[i])
        .filter(v=>v!==null);

    const macd=macdValues.at(-1);
    const macdSignal=emaSeries(macdValues,9).at(-1);
    const histogram=macd-macdSignal;

    const rsi14=rsi(closes);
    const atr14=atr(candles);

    const recent=closes.slice(-20);
    const middle=mean(recent);

    const deviation=Math.sqrt(mean(
        recent.map(v=>(v-middle)**2)
    ));

    const upper=middle+2*deviation;
    const lower=middle-2*deviation;

    const previous=candles.slice(-51,-1);

    const support=Math.min(...previous.map(c=>c.low));
    const resistance=Math.max(...previous.map(c=>c.high));

    let score=0;

    const reasons=[];

    function vote(condition,weight,en,ar) {

        if (condition===0) return;

        score+=condition*weight;

        reasons.push({
            direction:condition>0?"BUY":"SELL",
            weight,
            en,
            ar
        });
    }

    vote(
        Math.sign(ema20-ema50),
        20,
        "EMA 20 / 50 trend",
        "اتجاه المتوسطين 20 و50"
    );

    vote(
        Math.sign(price-ema200),
        20,
        "Price relative to EMA 200",
        "السعر مقارنة بالمتوسط 200"
    );

    vote(
        Math.sign(histogram),
        20,
        "MACD momentum",
        "زخم مؤشر MACD"
    );

    vote(
        rsi14>=55 && rsi14<=70?1:
        rsi14<=45 && rsi14>=30?-1:0,
        15,
        "RSI momentum zone",
        "منطقة الزخم في RSI"
    );

    vote(
        Math.sign(price-middle),
        10,
        "Bollinger middle band",
        "المتوسط المركزي لبولينجر"
    );

    vote(
        price>resistance?1:
        price<support?-1:0,
        15,
        "Support or resistance breakout",
        "اختراق الدعم أو المقاومة"
    );

    let direction =
        score>=45?"BUY":
        score<=-45?"SELL":"NEUTRAL";

    if (
        (direction==="BUY" && rsi14>75) ||
        (direction==="SELL" && rsi14<25)
    ) {
        direction="NEUTRAL";
    }

    return {
        direction,
        score,
        confidenceScore:Math.abs(score),
        referencePrice:price,
        reasons,
        indicators:{
            ema20,
            ema50,
            ema200,
            rsi14,
            macd,
            macdSignal,
            histogram,
            atr14,
            bollingerUpper:upper,
            bollingerMiddle:middle,
            bollingerLower:lower,
            support,
            resistance,
            volatilityPercent:atr14/price*100
        }
    };
}

module.exports={
    analyze,
    emaSeries,
    rsi,
    atr
};
