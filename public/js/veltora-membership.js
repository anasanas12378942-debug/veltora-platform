(()=>{
    "use strict";

    const byId=id=>document.getElementById(id);
    const panel=byId("joinPanel");
    const button=byId("joinSubmit");

    let record=null;
    let busy=false;
    let eligible=false;
    let failed=false;

    const words={
        title:["Membership request","طلب الانضمام"],
        fee:["Membership fee (10%)","رسوم الاشتراك (10%)"],
        net:["Net membership amount","صافي مبلغ الاشتراك"],
        submit:["Submit membership request","إرسال طلب الانضمام"],
        empty:["Ready to submit your request.","يمكنك إرسال طلب الانضمام."],
        pending:["Request awaiting administrative review.","طلبك بانتظار مراجعة الإدارة."],
        approved:["Membership request approved. Real payment services remain unavailable.","تم قبول طلب العضوية. خدمات الدفع الحقيقي غير متاحة حالياً."],
        rejected:["Request rejected. You may submit another request.","تم رفض الطلب. يمكنك تقديم طلب جديد."],
        error:["Unable to load request.","تعذر تحميل الطلب."],
        notice:["Real payments are unavailable. Do not transfer money.","المدفوعات الحقيقية غير متاحة. يرجى عدم تحويل الأموال."]
    };

    function t(key){
        return words[key][document.documentElement.lang==="ar"?1:0];
    }

    function render(){

        panel.hidden=!eligible;

        byId("joinTitle").textContent=t("title");
        byId("joinFeeLabel").textContent=t("fee");
        byId("joinNetLabel").textContent=t("net");
        byId("joinNotice").textContent=t("notice");

        const state=failed?"error":record?.status||"empty";

        byId("joinStatus").textContent=t(state);

        button.textContent=t("submit");
        button.hidden=failed||!eligible||
            ["pending","approved"].includes(record?.status);

        button.disabled=busy;
    }

    async function request(url,options={}){

        const response=await fetch(url,{
            ...options,
            cache:"no-store",
            credentials:"same-origin"
        });

        if(response.status===401){
            location.replace("/login.html");
            throw new Error("SESSION EXPIRED");
        }

        if(!response.ok){
            throw new Error("REQUEST FAILED");
        }

        return response.json();
    }

    async function load(){

        if(busy)return;

        busy=true;

        try{

            const identity=await request("/api/identity/status");

            eligible=identity.identity?.identity_status==="approved";

            if(eligible){

                const result=await request("/api/membership/status");

                record=result.request;
            }

            failed=false;

        }catch{

            failed=true;

        }finally{

            busy=false;
            render();
        }
    }

    button.addEventListener("click",async()=>{

        if(busy||!eligible)return;

        busy=true;
        render();

        try{

            await request("/api/membership/submit",{
                method:"POST",
                headers:{"Content-Type":"application/json"},
                body:"{}"
            });

        }catch{

            failed=true;

        }finally{

            busy=false;
            await load();
        }
    });

    new MutationObserver(render).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

    byId("refreshButton").addEventListener("click",load);

    load();
    setInterval(load,15000);

})();