(()=>{
    "use strict";

    const byId=id=>document.getElementById(id);
    const base="/api/admin/management/projects";

    let busy=false;
    let projects=[];

    const labels={
        draft:"مسودة",
        review:"قيد المراجعة",
        published:"منشور",
        completed:"مكتمل",
        pending:"قيد المراجعة",
        verified:"معتمد",
        rejected:"مرفوض",
        reviewed:"تمت المراجعة",
        cancelled:"ملغى",
        revenue:"إيراد",
        expense:"مصروف"
    };

    function money(value){
        const n=BigInt(value);
        const a=n<0n?-n:n;

        return (n<0n?"-":"")+"$"+
            (a/100n).toString()+"."+
            (a%100n).toString().padStart(2,"0");
    }

    function cents(value){

        const text=String(value);

        if(!/^\d+(\.\d{1,2})?$/.test(text)){
            throw new Error("INVALID AMOUNT");
        }

        const [whole,fraction=""]=text.split(".");

        const n=BigInt(whole)*100n+
            BigInt(fraction.padEnd(2,"0"));

        if(n>1000000000000n){
            throw new Error("AMOUNT TOO LARGE");
        }

        return Number(n);
    }

    async function request(path,data){

        const options={
            cache:"no-store",
            credentials:"same-origin"
        };

        if(data!==undefined){

            options.method="POST";
            options.headers={"Content-Type":"application/json"};
            options.body=JSON.stringify(data);
        }

        const response=await fetch(base+path,options);

        if(response.status===401){
            location.replace("/admin-login.html");
            throw new Error("SESSION EXPIRED");
        }

        if(!response.ok){
            throw new Error("REQUEST FAILED: "+response.status);
        }

        return response.json();
    }

    function element(tag,value){

        const node=document.createElement(tag);
        node.textContent=value??"";
        return node;
    }

    function action(parent,label,handler){

        const button=element("button",label);
        button.type="button";
        button.onclick=handler;

        parent.append(button);
    }

    function setStatus(message){
        byId("projectAdminStatus").textContent=message;
    }

    async function mutate(path,data,form){

        if(busy)return;

        busy=true;

        try{

            await request(path,data);

            if(form)form.reset();

            setStatus("تم حفظ العملية بنجاح");

        }catch(error){

            setStatus("تعذر تنفيذ العملية: "+error.message);

        }finally{

            busy=false;
            await load();
        }
    }

    function renderProjects(){

        const target=byId("adminProjectList");
        const select=byId("financialProjectSelect");

        const previous=select.value;

        target.replaceChildren();
        select.replaceChildren();

        const placeholder=element("option","اختر المشروع");
        placeholder.value="";
        select.append(placeholder);

        for(const project of projects){

            const card=element("article","");
            card.className="vp-card";

            card.append(
                element("h3",project.name_ar),
                element("p",project.location),
                element("p",project.description_ar),
                element("strong",labels[project.status]||project.status)
            );

            if(["draft","review"].includes(project.status)){

                action(card,"توثيق ونشر المشروع",()=>{

                    const reference=prompt("مرجع التحقق من المشروع");

                    if(!reference||reference.trim().length<3)return;

                    if(!confirm("تأكيد نشر المشروع؟"))return;

                    mutate("/publish",{
                        projectId:project.id,
                        reference
                    });
                });
            }

            target.append(card);

            if(["published","completed"].includes(project.status)){

                const option=element("option",project.name_ar);
                option.value=project.id;
                select.append(option);
            }
        }

        if([...select.options].some(o=>o.value===previous)){
            select.value=previous;
        }

        if(!projects.length){
            target.textContent="لا توجد مشاريع مسجلة";
        }
    }

    function renderRecords(records){

        const body=byId("projectRecordRows");
        body.replaceChildren();

        for(const record of records){

            const row=body.insertRow();

            const project=projects.find(
                p=>p.id===record.project_id
            );

            const values=[
                project?.name_ar||record.project_id,
                labels[record.record_type],
                money(record.amount_cents),
                String(record.realized_date).slice(0,10),
                record.document_reference,
                labels[record.status]
            ];

            for(const value of values){
                row.insertCell().textContent=value;
            }

            const cell=row.insertCell();

            if(record.status==="pending"){

                for(const decision of ["verified","rejected"]){

                    action(
                        cell,
                        decision==="verified"?"اعتماد":"رفض",
                        ()=>{

                            if(!confirm("تأكيد قرار المراجعة؟"))return;

                            mutate("/records/review",{
                                recordId:record.id,
                                decision
                            });
                        }
                    );
                }

            }else{
                cell.textContent="تمت المراجعة";
            }
        }
    }

    function renderWeekly(reports){

        const body=byId("weeklyReportRows");
        body.replaceChildren();

        for(const report of reports){

            const row=body.insertRow();

            const values=[
                String(report.period_start).slice(0,10),
                String(report.period_end).slice(0,10),
                money(report.revenue_cents),
                money(report.expense_cents),
                money(report.realized_profit_cents),
                money(report.proposed_distribution_cents),
                labels[report.status]
            ];

            for(const value of values){
                row.insertCell().textContent=value;
            }

            const cell=row.insertCell();

            if(report.status==="draft"){

                action(cell,"اعتماد التقرير",()=>{

                    if(!confirm(
                        "اعتماد التقرير دون تحويل أموال؟"
                    ))return;

                    mutate("/weekly/review",{
                        reportId:report.id
                    });
                });

            }else{
                cell.textContent="تمت المراجعة";
            }
        }
    }

    async function load(){

        if(busy)return;

        busy=true;

        try{

            const [p,r,w]=await Promise.all([
                request(""),
                request("/records"),
                request("/weekly")
            ]);

            projects=p.records;

            renderProjects();
            renderRecords(r.records);
            renderWeekly(w.records);

        }catch{

            setStatus("تعذر تحميل بيانات المشاريع");

        }finally{

            busy=false;
        }
    }

    byId("projectCreateForm").onsubmit=event=>{

        event.preventDefault();

        const form=event.currentTarget;

        mutate(
            "/create",
            Object.fromEntries(new FormData(form)),
            form
        );
    };

    byId("projectRecordForm").onsubmit=event=>{

        event.preventDefault();

        const form=event.currentTarget;
        const d=Object.fromEntries(new FormData(form));

        try{

            mutate("/records/create",{
                projectId:d.projectId,
                operationId:crypto.randomUUID(),
                type:d.type,
                amountCents:cents(d.amount),
                description:d.description,
                reference:d.reference,
                realizedDate:d.realizedDate
            },form);

        }catch{
            setStatus("المبلغ غير صالح");
        }
    };

    byId("weeklyReportForm").onsubmit=event=>{

        event.preventDefault();

        const form=event.currentTarget;
        const d=Object.fromEntries(new FormData(form));

        try{

            mutate("/weekly/create",{
                periodEnd:d.periodEnd,
                proposedDistributionCents:cents(d.distribution),
                reference:d.reference
            },form);

        }catch{
            setStatus("المبلغ غير صالح");
        }
    };

    byId("projectAdminRefresh").onclick=load;

    load();

})();