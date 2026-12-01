(() => {
    const id = name => document.getElementById(name);

    if(!id("weeklyPointsCard")) return;

    let data = null;

    function money(value){
        const n = BigInt(value || "0");

        return "$"+(n/100n)+"."+
            String(n%100n).padStart(2,"0");
    }

    function render(){

        const ar = document.documentElement.lang === "ar";

        id("weeklyPointsTitle").textContent =
            ar ? "نقاطي الأسبوعية" : "My Weekly Points";

        id("weeklyPointsNote").textContent =
            ar
            ? "تحدد الإدارة قيمة النقطة عند اعتماد التوزيع الأسبوعي الاختباري."
            : "Point value is determined at approval of the weekly test distribution.";

        if(!data){

            id("weeklyPointsValue").textContent = "--";

            id("weeklyPointsPeriod").textContent =
                ar ? "بيانات النقاط غير متاحة" : "Points unavailable";

            id("weeklyPointsLast").textContent = "";

            return;
        }

        id("weeklyPointsValue").textContent =
            data.weeklyPoints;

        id("weeklyPointsPeriod").textContent =
            (ar ? "موعد التوزيع الأسبوعي: " : "Weekly distribution: ") +
            data.nextDistribution;

        const last = data.lastDistribution;

        id("weeklyPointsLast").textContent = last
            ? (ar ? "آخر توزيع اختباري: " : "Last test distribution: ") +
                money(last.amountCents)+" | "+last.date
            : (ar ? "لا يوجد توزيع سابق" : "No previous distribution");

    }

    let busy = false;

    async function refresh(){

        if(busy) return;

        busy = true;

        try{

            const response = await fetch(
                "/api/tasks/weekly-points",
                {cache:"no-store"}
            );

            if(!response.ok) throw new Error();

            const result = await response.json();

            if(!result.success) throw new Error();

            data = result.points;

        }catch(error){

            data = null;

        }finally{

            busy = false;
            render();

        }
    }

    new MutationObserver(render).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

    refresh();

    setInterval(()=>{
        if(!document.hidden) refresh();
    },5000);

})();