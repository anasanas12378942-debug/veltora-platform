(() => {

    "use strict";

    const id=name=>document.getElementById(name);

    const fields={
        financeCash:"cashCents",
        financeAvailable:"availableCents",
        financeReserved:"reservedCents",
        financeRevenue:"membershipRevenueCents",
        financeDistribution:"distributionExpenseCents"
    };

    function money(value){

        const cents=BigInt(value);
        const absolute=cents<0n?-cents:cents;

        return (cents<0n?"-":"")+"$"+
            (absolute/100n).toLocaleString("en-US")+
            "."+
            (absolute%100n).toString().padStart(2,"0");
    }

    let busy=false;

    async function refresh(){

        if(busy) return;

        busy=true;

        try {

            const response=await fetch(
                "/api/admin/management/finance/summary",
                {cache:"no-store"}
            );

            if(!response.ok) throw new Error();

            const result=await response.json();

            if(result.success!==true) throw new Error();

            for(const [element,key] of Object.entries(fields)){

                id(element).textContent=
                    money(result.summary[key]);
            }

            id("financeJournals").textContent=
                result.summary.postedJournals;

            id("financeStatus").textContent=
                "تم تحديث التقرير المحاسبي.";

        } catch {

            for(const element of Object.keys(fields)){
                id(element).textContent="—";
            }

            id("financeJournals").textContent="—";

            id("financeStatus").textContent=
                "تعذر تحميل التقرير المحاسبي.";

        } finally {
            busy=false;
        }
    }

    id("financeRefresh").onclick=refresh;

    refresh();

})();
