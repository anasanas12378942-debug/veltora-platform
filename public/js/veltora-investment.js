(() => {
    const root = document.getElementById("veltoraInvestment");
    if(!root) return;

    const base = "/api/admin/management/finance/investment";
    const status = root.querySelector("[data-status]");
    let busy = false;

    function cents(value) {
        if(!/^\d{1,10}(\.\d{1,2})?$/.test(value)) {
            throw new Error("المبلغ غير صحيح");
        }

        const [whole,fraction=""] = value.split(".");

        return (
            BigInt(whole)*100n +
            BigInt(fraction.padEnd(2,"0"))
        ).toString();
    }

    async function send(path,body) {
        const response = await fetch(base+path,{
            method:"POST",
            credentials:"same-origin",
            cache:"no-store",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify(body)
        });

        const data = await response.json();

        if(!response.ok || !data.success) {
            throw new Error("تعذر التنفيذ. تحقق من البيانات والتقرير.");
        }

        return data;
    }

    async function run(action) {
        if(busy) return;

        busy = true;
        root.querySelectorAll("button").forEach(
            b => b.disabled=true
        );

        status.textContent = "جاري التنفيذ...";

        try {
            await action();
        } catch(e) {
            status.textContent = e.message;
        } finally {
            busy = false;
            root.querySelectorAll("button").forEach(
                b => b.disabled=false
            );
        }
    }

    document.getElementById("viContract")
        .addEventListener("submit",event => {
            event.preventDefault();

            run(async() => {
                const f = Object.fromEntries(
                    new FormData(event.target)
                );

                const share = Number(cents(f.share));

                if(share<1 || share>10000) {
                    throw new Error("النسبة غير صحيحة");
                }

                if(!confirm("تأكيد تسجيل الحصة الاختبارية؟")) return;

                const result = await send("/contract",{
                    memberId:f.memberId.trim(),
                    projectId:f.projectId.trim(),
                    reference:f.reference.trim(),
                    capitalCents:cents(f.capital),
                    shareBps:share,
                    start:f.start,
                    end:f.end || null
                });

                status.textContent =
                    "تم تسجيل الحصة: "+result.id;

                event.target.reset();
            });
        });

    document.getElementById("viPreview")
        .addEventListener("submit",event => {
            event.preventDefault();

            run(async() => {
                const f = Object.fromEntries(
                    new FormData(event.target)
                );

                const result = await send("/preview",{
                    reportId:f.reportId.trim(),
                    projectId:f.projectId.trim(),
                    profitCents:cents(f.profit),
                    budgetCents:cents(f.budget),
                    reference:f.reference.trim()
                });

                status.textContent =
                    "تم إعداد المعاينة: "+result.id;

                event.target.reset();

                document.getElementById("vwfRefresh")?.click();
            });
        });
})();