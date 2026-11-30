(() => {
    "use strict";

    const assets = [
        { name: "GOLD / USD", price: 2650, change: 0.84 },
        { name: "SILVER / USD", price: 31.5, change: 0.42 },
        { name: "BTC / USD", price: 95000, change: -0.65 },
        { name: "EUR / USD", price: 1.08, change: 0.12 },
        { name: "OIL / USD", price: 72.4, change: -0.31 }
    ];

    const track = document.getElementById("marketTrack");
    const canvas = document.getElementById("marketChart");

    if (!track || !canvas) return;

    const ctx = canvas.getContext("2d");

    if (!ctx) return;

    const reducedMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
    );

    function renderTicker() {
        const content = assets.map(asset => `
            <div class="market-item">
                <strong>${asset.name}</strong>
                <span>$${asset.price.toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 4
                })}</span>
                <span class="${asset.change >= 0 ?
                    "market-up" : "market-down"}">
                    ${asset.change >= 0 ? "+" : ""}
                    ${asset.change.toFixed(2)}%
                </span>
            </div>
        `).join("");

        track.innerHTML =
            '<div class="market-group">' +
            content +
            '</div><div class="market-group" aria-hidden="true">' +
            content +
            '</div>';
    }

    const candles = [];
    let last = 2650;

    function addCandle() {
        const open = last;
        const close = open + (Math.random() - 0.48) * 12;

        candles.push({
            open,
            close,
            high: Math.max(open, close) + Math.random() * 5,
            low: Math.min(open, close) - Math.random() * 5
        });

        last = close;

        if (candles.length > 42) candles.shift();
    }

    for (let i = 0; i < 42; i++) addCandle();

    function drawChart() {
        const width = canvas.clientWidth;
        const height = canvas.clientHeight;

        if (!width || !height) return;

        const ratio = window.devicePixelRatio || 1;

        canvas.width = width * ratio;
        canvas.height = height * ratio;

        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

        const padding = 15;

        const min = Math.min(...candles.map(c => c.low)) - 3;
        const max = Math.max(...candles.map(c => c.high)) + 3;

        const y = value =>
            height - padding -
            ((value - min) / (max - min)) *
            (height - padding * 2);

        ctx.strokeStyle = "#D4AF371A";
        ctx.lineWidth = 1;

        for (let i = 1; i < 6; i++) {
            ctx.beginPath();
            ctx.moveTo(0, height * i / 6);
            ctx.lineTo(width, height * i / 6);
            ctx.stroke();
        }

        for (let i = 1; i < 10; i++) {
            ctx.beginPath();
            ctx.moveTo(width * i / 10, 0);
            ctx.lineTo(width * i / 10, height);
            ctx.stroke();
        }

        const spacing = (width - padding * 2) / candles.length;
        const bodyWidth = Math.max(2, spacing * 0.6);

        candles.forEach((candle, index) => {
            const x = padding + spacing * (index + 0.5);

            const color = candle.close >= candle.open
                ? "#2ECC91"
                : "#EF6464";

            ctx.strokeStyle = color;
            ctx.fillStyle = color;

            ctx.beginPath();
            ctx.moveTo(x, y(candle.high));
            ctx.lineTo(x, y(candle.low));
            ctx.stroke();

            ctx.fillRect(
                x - bodyWidth / 2,
                Math.min(y(candle.open), y(candle.close)),
                bodyWidth,
                Math.max(2, Math.abs(
                    y(candle.open) - y(candle.close)
                ))
            );
        });
    }

    renderTicker();
    drawChart();

    window.addEventListener("resize", drawChart);

    setInterval(() => {
        if (document.hidden || reducedMotion.matches) return;

        addCandle();

        assets[0].price = last;

        assets[0].change =
            ((last - 2650) / 2650) * 100;

        drawChart();

        const price = document.getElementById("marketGoldPrice");

        if (price) {
            price.textContent = "$" + last.toFixed(2);
        }

        renderTicker();
    }, 3500);

})();
