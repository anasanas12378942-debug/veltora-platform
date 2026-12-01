(() => {
    const root = document.getElementById("veltoraWeeklyFinance");
    if(!root) return;

    const base = "/api/admin/management/finance/weekly-distribution";
    const form = document.getElementById("vwfForm");
    const status = document.getElementById("vwfStatus");
    const rows = document.getElementById("vwfRows");
    const refreshButton = document.getElementById("vwfRefresh");

    let busy = false;
    let current = null;

    const errors = {
        "WEEK ALREADY DISTRIBUTED":"تم توزيع هذا الأسبوع سابقاً",
        "BUDGET EXCEEDS VERIFIED PROFIT":"المبلغ يتجاوز الأرباح الموثقة",
        "DISTRIBUTION EXCEEDS BUDGET":"المبلغ يتجاوز الميزانية",
        "PREVIEW CHANGED":"تغيرت النقاط، أعد المعاينة",
        "NO COMPLETED TASKS":"لا توجد مهمات منجزة",
        "PENDING FINANCIAL RECORDS":"توجد سجلات مالية بانتظار الاعتماد",
        "OVERLAPPING DISTRIBUTION":"يوجد توزيع سابق للفترة نفسها"
    };

    async function api(path,body){
        const options = {
            credentials:"same-origin",
            cache:"no-store"
        };

        if(body !== undefined){
            options.method = "POST";
            options.headers = {"Content-Type":"application/json"};
            options.body = JSON.stringify(body);
        }

        const response = await fetch(base+path,options);
        const data = await response.json();

        if(!response.ok || !data.success){
            throw new Error(
                errors[data.code] || "تعذر تنفيذ العملية"
            );
        }

        return data;
    }

    function money(value){
        const n = BigInt(value || "0");
        return "$"+(n/100n)+"."+
            String(n%100n).padStart(2,"0");
    }

    function cents(value){
        if(!/^\d{1,7}(\.\d{1,2})?$/.test(value)){
            throw new Error("أدخل قيمة صحيحة للنقطة");
        }

        const [whole,fraction=""] = value.split(".");
        return (
            BigInt(whole)*100n +
            BigInt(fraction.padEnd(2,"0"))
        ).toString();
    }

    function element(tag,text){
        const el = document.createElement(tag);
        if(text !== undefined) el.textContent = text;
        return el;
    }

    function friday(){
        const parts = new Intl.DateTimeFormat("en-GB",{
            timeZone:"Asia/Damascus",
            year:"numeric",
            month:"2-digit",
            day:"2-digit"
        }).formatToParts(new Date());

        const get = type => parts.find(p=>p.type===type).value;

        const date = new Date(
            get("year")+"-"+get("month")+"-"+get("day")+"T00:00:00Z"
        );

        date.setUTCDate(
            date.getUTCDate() -
            ((date.getUTCDay()+2)%7)
        );

        return date.toISOString().slice(0,10);
    }

    form.replaceChildren();

    const date = element("input");
    date.type = "date";
    date.required = true;
    date.value = friday();
    date.max = friday();

    const rate = element("input");
    rate.type = "number";
    rate.min = "0";
    rate.max = "1000000";
    rate.step = "0.01";
    rate.required = true;
    rate.placeholder = "قيمة النقطة بالدولار";

    const previewButton = element("button","معاينة التوزيع");
    previewButton.type = "submit";

    const approveButton = element("button","اعتماد التوزيع الأسبوعي");
    approveButton.type = "button";
    approveButton.disabled = true;

    const previewBox = element("div");
    previewBox.className = "vwf-card";
    previewBox.hidden = true;

    const notice = element("p",
        "التوزيع الأسبوعي الاختباري حسب النقاط والأرباح الموثقة."
    );

    form.append(
        notice,
        element("label","تاريخ جمعة التوزيع"),
        date,
        element("label","قيمة النقطة بالدولار"),
        rate,
        previewButton,
        approveButton,
        previewBox
    );

    function invalidate(){
        current = null;
        approveButton.disabled = true;
        previewBox.hidden = true;
        previewBox.replaceChildren();
    }

    date.addEventListener("input",invalidate);
    rate.addEventListener("input",invalidate);

    async function refresh(){
        const data = await api("/task-history");

        rows.replaceChildren();

        if(!data.history.length){
            rows.textContent = "لا توجد توزيعات أسبوعية بعد";
            return;
        }

        for(const item of data.history){
            const card = element("div");
            card.className = "vwf-card";

            card.append(
                element("h3","توزيع "+item.distribution_date),
                element("p","قيمة النقطة: "+money(item.point_value_cents)),
                element("p","إجمالي النقاط: "+item.total_points),
                element("p","المبلغ الموزع: "+money(item.total_amount_cents)),
                element("p","تم الاعتماد الاختباري")
            );

            rows.appendChild(card);
        }
    }

    async function run(action){
        if(busy) return;

        busy = true;
        previewButton.disabled = true;
        approveButton.disabled = true;
        rate.disabled = true;
        date.disabled = true;
        status.textContent = "جاري التنفيذ...";

        try{
            await action();
            status.textContent = "تم تحديث البيانات بنجاح";
        }catch(error){
            status.textContent = error.message;
        }finally{
            busy = false;
            previewButton.disabled = false;
            rate.disabled = false;
            date.disabled = false;

            approveButton.disabled =
                !current || BigInt(current.totalPoints)<=0n;
        }
    }

    form.addEventListener("submit",event=>{
        event.preventDefault();

        run(async()=>{
            invalidate();

            const selectedDate = date.value;
            const selectedRate = cents(rate.value);

            const data = await api("/task-preview",{
                friday:selectedDate,
                pointValueCents:selectedRate
            });

            const p = data.preview;

            current = {
                ...p,
                friday:selectedDate
            };

            previewBox.hidden = false;

            previewBox.append(
                element("h3","معاينة التوزيع الأسبوعي"),
                element("p","من "+p.periodStart+" إلى "+p.periodEnd),
                element("p","قيمة النقطة: "+money(p.pointValueCents)),
                element("p","مجموع النقاط: "+p.totalPoints),
                element("h3","إجمالي التوزيع: "+money(p.totalDistributionCents))
            );

            for(const member of p.members){
                const card = element("div");
                card.className = "vwf-card";

                card.append(
                    element("p",member.fullName || "اسم غير مسجل"),
                    element("p","النقاط: "+member.points),
                    element("strong",money(member.amountCents))
                );

                previewBox.appendChild(card);
            }
        });
    });

    approveButton.onclick = ()=>run(async()=>{
        if(!current) return;

        if(!confirm(
            "تأكيد إضافة "+money(current.totalDistributionCents)+
            " إلى أرصدة الأعضاء الاختبارية؟"
        )) return;

        await api("/task-approve",{
            friday:current.friday,
            pointValueCents:current.pointValueCents,
            budgetCents:current.totalDistributionCents,
            expectedPoints:current.totalPoints,
            reference:"TASK-WEEK-"+current.friday,
            confirmed:true
        });

        invalidate();
        rate.value = "";

        await refresh();
    });

    refreshButton.onclick = ()=>run(refresh);

    run(refresh);
})();