const assert=require("node:assert/strict");

const {
    analyze,
    emaSeries,
    rsi
}=require("./src/services/technical-analysis");

const {
    assets,
    timeframes,
    generateCandles
}=require("./src/services/market-simulation");

assert.equal(
    emaSeries(Array(250).fill(100),20).at(-1),
    100
);

assert.equal(rsi(Array(250).fill(100)),50);

assert.equal(
    rsi(Array.from({length:250},(_,i)=>i+1)),
    100
);

assert.equal(
    rsi(Array.from({length:250},(_,i)=>300-i)),
    0
);

let checks=4;

for(const symbol of Object.keys(assets)){

    for(const timeframe of Object.keys(timeframes)){

        const candles=generateCandles(
            symbol,timeframe,1800000000000
        );

        assert.equal(candles.length,320);

        const result=analyze(candles);

        assert.ok(
            ["BUY","SELL","NEUTRAL"].includes(result.direction)
        );

        assert.ok(
            result.confidenceScore>=0 &&
            result.confidenceScore<=100
        );

        assert.ok(
            Object.values(result.indicators).every(Number.isFinite)
        );

        assert.deepEqual(
            candles,
            generateCandles(
                symbol,timeframe,1800000000000
            )
        );

        checks+=5;
    }
}

console.log("PASS: "+checks+" TECHNICAL ENGINE CHECKS");
