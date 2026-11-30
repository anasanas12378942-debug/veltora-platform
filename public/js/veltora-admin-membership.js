(()=>{
    "use strict";

    const byId=id=>document.getElementById(id);
    const base="/api/admin/management/membership";

    let offset=0;
    let busy=false;

    const labels={
        pending:"قيد المراجعة",
        approved:"مقبول إدارياً",
        rejected:"مرفوض"
    };

    function money(value){

        const cents=BigInt(value);

        return "$"+(cents/100n).toString()+"."+
            (cents%100n).toString().padStart(2,"0");
    }

    async function request(url,options={}){

        const response=await fetch(url,{
            ...options,
            cache:"no-store",
            credentials:"same-origin"
        });

        if(response.status===401){
            location.replace("/admin-login.html");
            throw new Error("SESSION EXPIRED");
        }

        if(!response.ok){
            throw new Error("REQUEST FAILED");
        }

        return response.json();
    }

    async function review(item,decision){

        if(busy)return;

        let reference="";

        if(decision==="approved"){

            reference=prompt(
                "أدخل مرجع دفعة اختبارية يبدأ بـ TEST-",
                "TEST-"
            );

            if(!reference)return;

            if(!reference.startsWith("TEST-")){
                alert("المرجع التجريبي غير صالح");
                return;
            }
        }

        const note=prompt(
            "أدخل ملاحظة المراجعة",
            decision==="approved"?
                "مراجعة اشتراك تجريبي":"رفض الطلب"
        );

        if(!note||note.trim().length<3)return;

        if(!confirm("تأكيد قرار المراجعة؟"))return;

        busy=true;

        try{

            await request(base+"/review",{
                method:"POST",
                headers:{"Content-Type":"application/json"},
                body:JSON.stringify({
                    requestId:item.request_id,
                    decision,
                    reference,
                    note
                })
            });

            byId("joinAdminStatus").textContent=
                "تم تسجيل قرار المراجعة";

        }catch{

            alert("تعذر اعتماد القرار");

        }finally{

            busy=false;
            await load();
        }
    }

    function action(cell,label,item,decision){

        const button=document.createElement("button");

        button.type="button";
        button.textContent=label;

        button.onclick=()=>review(item,decision);

        cell.append(button);
    }

    async function load(){

        if(busy)return;

        busy=true;

        try{

            const data=await request(
                base+"/requests?offset="+offset
            );

            const rows=data.requests;
            const body=byId("joinAdminRows");

            body.replaceChildren();

            const pending=await request(base+"/pending-count");

            byId("joinPendingCount").textContent=
                pending.count;

            for(const item of rows){

                const row=body.insertRow();

                const values=[
                    item.email||item.phone||"—",
                    money(item.amount_cents),
                    money(item.fee_cents),
                    money(item.net_cents),
                    labels[item.status]||item.status,
                    new Date(item.created_at).toLocaleString("ar-SY")
                ];

                for(const value of values){
                    row.insertCell().textContent=value;
                }

                const cell=row.insertCell();

                if(item.status==="pending"){

                    action(cell,"موافقة تجريبية",item,"approved");
                    action(cell,"رفض",item,"rejected");

                }else{

                    cell.textContent="تمت المراجعة";
                }
            }

            if(!rows.length){

                const cell=body.insertRow().insertCell();

                cell.colSpan=7;
                cell.textContent="لا توجد طلبات انضمام";
            }

            byId("joinPage").textContent=String(offset/100+1);

            byId("joinPrevious").disabled=offset===0;
            byId("joinNext").disabled=rows.length<100;

            byId("joinAdminStatus").textContent=
                "تم تحديث طلبات الانضمام";

        }catch{

            byId("joinAdminStatus").textContent=
                "تعذر تحميل الطلبات";

        }finally{

            busy=false;
        }
    }

    byId("joinAdminRefresh").onclick=load;

    byId("joinPrevious").onclick=()=>{

        if(busy)return;

        offset=Math.max(0,offset-100);
        load();
    };

    byId("joinNext").onclick=()=>{

        if(busy)return;

        offset+=100;
        load();
    };

    load();
    setInterval(load,15000);

})();