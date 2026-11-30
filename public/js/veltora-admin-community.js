(()=>{
    "use strict";

    const form=document.getElementById("powerActivityForm");
    const rows=document.getElementById("powerActivityRows");
    const status=document.getElementById("powerActivityStatus");

    const base="/api/admin/management/community/activity";

    let busy=false;

    const labels={
        participation:"المشاركة",
        consistency:"الاستمرارية",
        verified_service:"خدمة موثقة"
    };

    async function load(){

        try{

            const response=await fetch(base,{
                cache:"no-store",
                credentials:"same-origin"
            });

            if(!response.ok)throw new Error();

            const data=await response.json();

            rows.replaceChildren();

            for(const record of data.records){

                const row=rows.insertRow();

                for(const value of [

                    record.member_id,
                    labels[record.activity_type],
                    record.points,
                    record.reference,
                    new Date(record.created_at).toLocaleString("ar-SY")

                ]){

                    row.insertCell().textContent=value;
                }
            }

        }catch{

            status.textContent="تعذر تحميل سجل النشاط";
        }
    }

    form.onsubmit=async event=>{

        event.preventDefault();

        if(busy)return;

        if(!confirm("تأكيد توثيق النشاط؟"))return;

        busy=true;

        const button=form.querySelector('button[type="submit"]');

        button.disabled=true;

        try{

            const d=Object.fromEntries(new FormData(form));

            const response=await fetch(base,{

                method:"POST",

                credentials:"same-origin",

                headers:{
                    "Content-Type":"application/json"
                },

                body:JSON.stringify({

                    memberId:d.memberId.trim(),
                    type:d.type,
                    points:Number(d.points),
                    reference:d.reference.trim()

                })
            });

            if(!response.ok)throw new Error();

            form.reset();

            status.textContent="تم توثيق النشاط بنجاح";

            await load();

        }catch{

            status.textContent="تعذر توثيق النشاط. تحقق من العضو والمرجع.";

        }finally{

            busy=false;
            button.disabled=false;
        }
    };

    document.getElementById("powerActivityRefresh").onclick=load;

    load();
})();