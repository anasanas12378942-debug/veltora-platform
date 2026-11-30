(()=>{
    "use strict";

    const byId=id=>document.getElementById(id);
    const weekly=Boolean(byId("liveWeeklyPanel"));

    const prefix=weekly?"liveWeekly":"liveProjects";

    let records=[];
    let failed=false;
    let busy=false;

    function ar(){
        return document.documentElement.lang==="ar";
    }

    function t(en,arabic){
        return ar()?arabic:en;
    }

    function node(tag,value){

        const e=document.createElement(tag);
        e.textContent=value??"";
        return e;
    }

    function money(value){

        const n=BigInt(value);
        const a=n<0n?-n:n;

        return (n<0n?"-":"")+"$"+
            (a/100n).toString()+"."+
            (a%100n).toString().padStart(2,"0");
    }

    function render(){

        byId(prefix+"Title").textContent=weekly
            ?t("Reviewed weekly reports","التقارير الأسبوعية المعتمدة")
            :t("Verified real estate projects","المشاريع العقارية الموثقة");

        const list=byId(prefix+"List");
        const status=byId(prefix+"Status");

        list.replaceChildren();

        status.textContent=failed
            ?t("Unable to load records","تعذر تحميل البيانات")
            :weekly
                ?t(
                    "Reports only. Financial settlement is disabled.",
                    "تقارير فقط. التسوية المالية معطلة."
                )
                :"";

        if(!records.length){

            list.textContent=t(
                "No published records",
                "لا توجد سجلات منشورة"
            );

            return;
        }

        for(const record of records){

            const card=node("article","");
            card.className="vp-card";

            if(weekly){

                card.append(
                    node("h3",
                        String(record.period_start).slice(0,10)+
                        " — "+
                        String(record.period_end).slice(0,10)
                    ),

                    node("p",
                        t("Recorded profit: ","صافي النتيجة المسجلة: ")+
                        money(record.realized_profit_cents)
                    ),

                    node("strong",
                        t("Proposed distribution: ","التوزيع المقترح: ")+
                        money(record.proposed_distribution_cents)
                    )
                );

            }else{

                card.append(
                    node("h3",ar()?record.name_ar:record.name_en),
                    node("p",record.location),
                    node("p",ar()
                        ?record.description_ar
                        :record.description_en
                    ),
                    node("strong",
                        t("Project reference: ","رمز المشروع: ")+
                        (record.project_code||"—")
                    )
                );
            }

            list.append(card);
        }
    }

    async function load(){

        if(busy)return;

        busy=true;

        try{

            const response=await fetch(
                "/api/projects"+(weekly?"/weekly":""),
                {cache:"no-store",credentials:"same-origin"}
            );

            if(!response.ok)throw new Error();

            const data=await response.json();

            records=weekly?data.reports:data.projects;
            failed=false;

        }catch{

            records=[];
            failed=true;

        }finally{

            busy=false;
            render();
        }
    }

    new MutationObserver(render).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

    load();
    setInterval(load,60000);

})();