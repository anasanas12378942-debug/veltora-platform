(() => {
    "use strict";

    const panel = document.querySelector("[data-syrian-market]");
    if (!panel) return;

    const dictionary = {
        title: ["Syrian Dollar Market","سوق الدولار السوري"],
        market: ["Parallel Market","السوق الموازي"],
        official: ["Official Exchange Rate","السعر الرسمي"],
        buy: ["Buy - New SYP","شراء - ليرة جديدة"],
        sell: ["Sell - New SYP","مبيع - ليرة جديدة"],
        refresh: ["Refresh","تحديث الأسعار"],
        source: [
            "Source: LiraScope. Indicative rates, not guaranteed execution prices.",
            "المصدر: LiraScope. الأسعار استرشادية وقد تختلف عن أسعار الصرافين."
        ]
    };

    let data = null;
    let busy = false;
    let failed = false;
    let change = null;

    const arabic = () =>
        document.documentElement.lang === "ar";

    const tr = (en, ar) => arabic() ? ar : en;

    const number = value =>
        Number(value).toLocaleString("en-US", {
            maximumFractionDigits: 2
        });

    function render() {

        panel.querySelectorAll("[data-fx]").forEach(el => {
            const value = dictionary[el.dataset.fx];
            if (value) el.textContent = value[arabic() ? 1 : 0];
        });

        const status = panel.querySelector("[data-fx-status]");

        if (!data) {
            panel.dataset.stale = String(failed);

            status.textContent = failed
                ? tr("Prices unavailable","الأسعار غير متاحة حالياً")
                : tr("Loading prices...","جارٍ تحميل الأسعار...");

            return;
        }

        panel.querySelectorAll("[data-rate]").forEach(el => {
            const [group,key] = el.dataset.rate.split(".");
            el.textContent = number(data[group][key]);
        });

        panel.querySelectorAll("[data-old]").forEach(el => {
            const [group,key] = el.dataset.old.split(".");

            el.textContent =
                number(data[group][key] * 100) +
                tr(" old SYP equivalent"," ليرة قديمة - ما يعادل");
        });

        panel.querySelectorAll("[data-time]").forEach(el => {
            const timestamp = data[el.dataset.time].timestamp;

            el.textContent = tr("Updated: ","آخر تحديث: ") +
                new Date(timestamp).toLocaleString(
                    arabic() ? "ar-SY" : "en-GB",
                    { timeZone:"Asia/Damascus" }
                );
        });

        const oldMarket =
            Date.now() - Date.parse(data.market.timestamp) > 7200000;

        const stale = failed || data.stale || oldMarket;

        panel.dataset.stale = String(stale);

        if (stale) {
            status.textContent = tr(
                "Showing last reported prices",
                "عرض آخر أسعار متوفرة - قد تكون قديمة"
            );
        } else if (change !== null && change !== 0) {
            status.textContent =
                (change > 0 ? "↑ +" : "↓ ") +
                number(change) +
                tr(" SYP since previous update",
                   " ليرة مقارنة بالتحديث السابق");
        } else {
            status.textContent = tr(
                "Latest reported prices",
                "آخر الأسعار الواردة من المصدر"
            );
        }
    }

    async function refresh() {

        if (busy) return;

        busy = true;

        try {

            const response = await fetch("/api/syrian-market", {
                cache: "no-store",
                signal: AbortSignal.timeout(15000)
            });

            if (!response.ok) throw new Error("MARKET");

            const next = await response.json();

            if (!next.success) throw new Error("MARKET");

            for (const group of ["market","official"]) {
                const rate = next[group];

                if (!rate ||
                    !Number.isFinite(rate.buy) ||
                    !Number.isFinite(rate.sell) ||
                    !Number.isFinite(Date.parse(rate.timestamp))) {
                    throw new Error("INVALID RATE");
                }
            }

            if (data &&
                !next.stale &&
                Date.parse(next.market.timestamp) >
                    Date.parse(data.market.timestamp)) {

                change = next.market.sell - data.market.sell;
            }

            data = next;
            failed = false;

        } catch {
            failed = true;
        } finally {
            busy = false;
            render();
        }
    }

    panel.querySelector("[data-fx-refresh]")
        .addEventListener("click",refresh);

    new MutationObserver(render).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

    render();
    refresh();

    setInterval(() => {
        if (!document.hidden) refresh();
    },60000);

})();
