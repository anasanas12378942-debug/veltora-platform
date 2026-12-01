const express = require("express");
const router = express.Router();

let cached = null;
let expires = 0;
let pending = null;

const source =
    "https://lirascope.syria-cloud.sy/api/v1/rates/latest?currencies=USD&lang=en";

function readRate(rows) {

    const item = rows?.find(x => x.currency === "USD");

    if (!item) throw new Error("MISSING USD RATE");

    const buy = Number(item.buy);
    const sell = Number(item.sell);

    if (
        !Number.isFinite(buy) ||
        !Number.isFinite(sell) ||
        buy <= 0 ||
        sell < buy ||
        !Number.isFinite(Date.parse(item.timestampUtc))
    ) {
        throw new Error("INVALID RATE");
    }

    return {
        buy,
        sell,
        timestamp: item.timestampUtc
    };
}

async function refreshRates() {

    const response = await fetch(source, {
        signal: AbortSignal.timeout(10000),
        redirect: "error",
        headers: {
            Accept: "application/json"
        }
    });

    if (!response.ok) {
        throw new Error("MARKET SOURCE ERROR");
    }

    const data = await response.json();

    return {
        success: true,
        source: "LiraScope",
        official: readRate(data.cbsRates),
        market: readRate(data.marketRates),
        fetchedAt: new Date().toISOString(),
        stale: false
    };
}

router.get("/", async (req, res) => {

    res.set("Cache-Control", "no-store");

    if (Date.now() >= expires && !pending) {

        pending = refreshRates()
            .then(data => {
                cached = data;
                expires = Date.now() + 60000;
            })
            .catch(() => {
                expires = Date.now() + 30000;

                if (cached) {
                    cached = { ...cached, stale: true };
                }
            })
            .finally(() => {
                pending = null;
            });
    }

    if (pending) await pending;

    if (!cached) {
        return res.status(503).json({
            success: false,
            message: "MARKET DATA UNAVAILABLE"
        });
    }

    return res.json(cached);
});

module.exports = router;
