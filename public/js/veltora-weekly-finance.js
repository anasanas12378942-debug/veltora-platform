(() => {
    const root = document.getElementById("veltoraWeeklyFinance");
    if(!root) return;

    const base = "/api/admin/management/finance/weekly-distribution";
    const status = document.getElementById("vwfStatus");
    const rows = document.getElementById("vwfRows");
    let busy = false;

    async function api(path,body) {
        const options = {
            credentials:"same-origin",
            cache:"no-store"
        };

        if(body !== undefined) {
            options.method = "POST";
            options.headers = {"Content-Type":"application/json"};
            options.body = JSON.stringify(body);
        }

        const response = await fetch(base+path,options);
        const data = await response.json();

        if(!response.ok || !data.success) {
            throw new Error("تعذر تنفيذ العملية. تحقق من التقرير والصلاحيات.");
        }

        return data;
    }

    function money(value) {
        const n = BigInt(value || "0");
        const a = n < 0n ? -n : n;
        return (n < 0n ? "-" : "") +
            "$" + (a/100n) + "." +
            String(a%100n).padStart(2,"0");
    }

    function cents(value) {
        if(!/^\d{1,10}(\.\d{1,2})?$/.test(value)) {
            throw new Error("أدخل مبلغاً صحيحاً");
        }
        const [whole,fraction=""] = value.split(".");
        return (BigInt(whole)*100n +
            BigInt(fraction.padEnd(2,"0"))).toString();
    }

    function line(card,text) {
        const p = document.createElement("p");
        p.textContent = text;
        card.appendChild(p);
    }

    async function refresh() {
        const [history,preview] = await Promise.all([
            api("/history"),
            api("/previews")
        ]);

        rows.replaceChildren();

        for(const item of history.history) {
            const card = document.createElement("div");
            card.className = "vwf-card";

            line(card,"الأسبوع: "+item.period_end);
            line(card,"الربح المسجل: "+money(item.profit_cents));
            line(card,"مبلغ التوزيع: "+money(item.proposed_cents));
            line(card,"الموزع: "+money(item.distributed_cents));

            const allocations = preview.previews.filter(
                p => p.report_id === item.report_id
            );

            for(const p of allocations) {
                line(card,"الحصص المحتسبة: "+money(p.allocated_cents));
            }

            if(item.settlement_status === "settled") {
                line(card,"تم الاعتماد الاختباري");
            } else if(
                item.report_status === "reviewed" &&
                allocations.some(p => BigInt(p.allocated_cents)>0n)
            ) {
                const button = document.createElement("button");
                button.textContent = "اعتماد التوزيع الاختباري";

                button.onclick = () => run(async() => {
                    if(!confirm("تأكيد اعتماد التوزيع الاختباري؟")) return;

                    await api("/settle",{
                        reportId:item.report_id
                    });

                    await refresh();
                });

                card.appendChild(button);
            } else {
                line(card,"بانتظار إعداد الحصص الاستثمارية");
            }

            rows.appendChild(card);
        }

        if(!history.history.length) {
            rows.textContent = "لا توجد توزيعات أسبوعية بعد.";
        }
    }

    async function run(action) {
        if(busy) return;
        busy = true;
        status.textContent = "جاري التنفيذ...";

        try {
            await action();
            status.textContent = "تم تحديث البيانات";
        } catch(e) {
            status.textContent = e.message;
        } finally {
            busy = false;
        }
    }

    document.getElementById("vwfForm")
        .addEventListener("submit",event => {
            event.preventDefault();

            run(async() => {
                await api("/prepare",{
                    periodEnd:document.getElementById("vwfDate").value,
                    amountCents:cents(
                        document.getElementById("vwfAmount").value
                    ),
                    reference:document.getElementById("vwfReference").value
                });

                event.target.reset();
                await refresh();
            });
        });

    document.getElementById("vwfRefresh")
        .onclick = () => run(refresh);

    run(refresh);
})();