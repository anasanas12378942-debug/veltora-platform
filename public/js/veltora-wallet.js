(() => {

    "use strict";

    const id=name=>document.getElementById(name);

    if(!id("walletTotal")) return;

    const ar=()=>document.documentElement.lang==="ar";

    const dictionary={
        withdrawalRequest:["Request withdrawal","طلب سحب"],
        withdrawalNote:["This is the only balance available for withdrawal, subject to the platform's terms.","هذا هو الرصيد الوحيد المتاح للسحب وفقاً لشروط المنصة."],
        total:["My Balance","رصيدي"],
balanceDetails:["Withdrawal details","تفاصيل السحب"],
        available:["Available Balance","الرصيد المتاح"],
        reserved:["Reserved Balance","الرصيد المحجوز"],
        operations:["Financial Operations","العمليات المالية"],
        deposit:["Deposit","الإيداع"],
        withdraw:["Withdrawal","السحب"],
        refresh:["Refresh","تحديث"],
        history:["Transaction History","سجل الحركات المالية"],
        operation:["Operation","العملية"],
        account:["Account","الحساب"],
        amount:["Amount","المبلغ"],
        date:["Date","التاريخ"],
        disabled:[
            "Payment processing is currently disabled.",
            "تنفيذ المدفوعات غير متاح حالياً."
        ]
    };

    const operations={
        deposit:["Deposit","إيداع"],
        withdrawal:["Withdrawal","سحب"],
        reserve:["Reserve","حجز"],
        release:["Release","تحرير رصيد"],
        membership:["Membership","عضوية"],
        distribution:["Distribution","توزيع"],
        reversal:["Reversal","قيد عكسي"],
        member_available:["Available","متاح"],
        member_reserved:["Reserved","محجوز"]
    };

    let data=null;
        if(id("walletWithdrawalNote")){
            id("walletWithdrawalNote").hidden=true;
        }
    let busy=false;

    function money(value){

        const cents=BigInt(value);
        const negative=cents<0n;
        const absolute=negative?-cents:cents;

        return (negative?"-":"")+"$"+
            (absolute/100n).toLocaleString("en-US")+
            "."+
            (absolute%100n).toString().padStart(2,"0");
    }

    function translate(){

        document.querySelectorAll("[data-w]").forEach(el=>{

            const value=dictionary[el.dataset.w];

            if(value) el.textContent=value[ar()?1:0];
        });
    }

    function label(value){

        return operations[value]?.[ar()?1:0]||value;
    }

    function render(){

        translate();

        if(!data) return;

        const balance=data.balance;

        const withdrawalNote=id("walletWithdrawalNote");
        if(withdrawalNote){
            withdrawalNote.hidden=data.realPaymentsEnabled!==true;
        }

        id("walletTotal").textContent=
            money(balance.total_cents);

        if(id("walletAvailable")){
            id("walletAvailable").textContent=
                money(Math.max(0,Number(balance.available_cents)-50000));
        }

        if(id("walletReserved")){
            id("walletReserved").textContent=
                money(Number(balance.reserved_cents)+Math.min(50000,Math.max(0,Number(balance.available_cents))));
        }

        const history=id("walletHistory");

        if(!history) return;

        history.replaceChildren();

        if(!data.history.length){

            const cell=history.insertRow().insertCell();

            cell.colSpan=4;

            cell.textContent=ar()
                ?"لا توجد عمليات مالية حتى الآن."
                :"No transactions recorded.";

            return;
        }

        for(const entry of data.history){

            const row=history.insertRow();

            row.insertCell().textContent=
                label(entry.operation_type);

            row.insertCell().textContent=
                label(entry.account_type);

            const amount=row.insertCell();

            amount.textContent=money(entry.amount_cents);

            amount.className=
                BigInt(entry.amount_cents)>0n
                    ?"wallet-credit":"wallet-debit";

            row.insertCell().textContent=
                new Date(entry.posted_at).toLocaleString(
                    ar()?"ar-SY":"en-GB",
                    {timeZone:"Asia/Damascus"}
                );
        }
    }

    async function refresh(){

        if(busy) return;

        busy=true;

        try {

            const response=await fetch(
                "/api/wallet/overview",
                {cache:"no-store"}
            );

            if(!response.ok) throw new Error();

            const result=await response.json();

            if(result.success!==true) throw new Error();

            data=result;

            render();

            if(id("walletStatus")){

                id("walletStatus").textContent=ar()
                    ?"تم تحديث الأرصدة."
                    :"Balances updated.";
            }

        } catch {

            data=null;
        if(id("walletWithdrawalNote")){
            id("walletWithdrawalNote").hidden=true;
        }

            for(const name of [
                "walletTotal",
                "walletAvailable",
                "walletReserved"
            ]){

                if(id(name)) id(name).textContent="—";
            }

            if(id("walletHistory")){
                id("walletHistory").replaceChildren();
            }

            if(id("walletStatus")){

                id("walletStatus").textContent=ar()
                    ?"تعذر تحميل البيانات المالية."
                    :"Financial data unavailable.";
            }

        } finally {
            busy=false;
        }
    }

    if(id("walletRefresh")){
        id("walletRefresh").onclick=refresh;
    }

    new MutationObserver(render).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

    translate();
    refresh();

    setInterval(()=>{
        if(!document.hidden) refresh();
    },30000);

})();
