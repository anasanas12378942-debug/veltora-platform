(()=>{
    "use strict";

    const byId=id=>document.getElementById(id);

    if(!byId("veltoraPowerPanel"))return;

    let power=null;
    let members=[];
    let offset=0;
    let busy=false;
    let failed=false;

    function ar(){
        return document.documentElement.lang==="ar";
    }

    function t(en,arabic){
        return ar()?arabic:en;
    }

    function put(id,value){
        byId(id).textContent=value;
    }

    function node(tag,text){

        const e=document.createElement(tag);
        e.textContent=text;
        return e;
    }

    function render(){

        put("powerSubtitle",t(
            "Your activity and community progress",
            "مؤشر نشاطك وتقدم فريقك"
        ));

        put("powerBaseLabel",t("Base POWER","القوة الأساسية"));
        put("powerTeamLabel",t("Team members","أعضاء الفريق"));
        put("powerTeamPointsLabel",t("Team points","نقاط الفريق"));
        put("powerTasksLabel",t("Daily activity","المهام اليومية"));
        put("powerActivityLabel",t("Activity points","نقاط النشاط"));
        put("powerServiceLabel",t("Verified services","الخدمات الموثقة"));
        put("powerInviteTitle",t("Invitation code","كود الدعوة"));
        put("powerCopy",t("Copy invitation link","نسخ رابط الدعوة"));
        put("powerTeamTitle",t("My team","فريقي"));
        put("powerRoot",t("YOU","أنت"));
        put("powerPrevious",t("Previous","السابق"));
        put("powerNext",t("Next","التالي"));

        put("powerNotice",t(
            "POWER measures community and activity progress. Investment returns are calculated independently.",
            "يقيس POWER تقدم النشاط والفريق، وتُحسب عوائد الاستثمار بصورة مستقلة."
        ));

        put("powerInviteNotice",t(
            "Share your optional invitation link.",
            "شارك رابط الدعوة الاختياري الخاص بك."
        ));

        put("powerStatus",failed?t(
            "Unable to load POWER data.",
            "تعذر تحميل بيانات POWER."
        ):"");

        if(power){

            const value=Math.min(
                100,Math.max(0,Number(power.powerPercent))
            );

            byId("powerRing").style.setProperty(
                "--power",value+"%"
            );

            byId("powerRing").setAttribute(
                "aria-valuenow",String(value)
            );

            put("powerPercent",value+"%");
            put("powerLevel",power.level);
            put("powerBadge",power.level+" MEMBER");
            put("powerBase",power.basePower+"%");
            put("powerTeam",power.teamMembers);
            put("powerTeamPoints",power.teamPoints);
            put("powerTasks",power.taskPoints);
            put("powerActivity",power.activityPoints);
            put("powerService",power.verifiedServicePoints);
            put("powerInviteCode",power.invitationCode);

        }else{

            byId("powerRing").style.setProperty("--power","0%");
            byId("powerRing").removeAttribute("aria-valuenow");

            for(const id of [
                "powerPercent","powerLevel","powerBadge",
                "powerBase","powerTeam","powerTeamPoints",
                "powerTasks","powerActivity","powerService",
                "powerInviteCode"
            ]){
                put(id,"---");
            }
        }

        byId("powerCopy").disabled=!power;

        const grid=byId("powerTeamGrid");

        grid.replaceChildren();

        const statuses={
            active:t("Active","نشط"),
            pending:t("Pending","قيد المراجعة"),
            approved:t("Approved","مقبول"),
            suspended:t("Suspended","موقوف"),
            closed:t("Closed","مغلق")
        };

        for(const member of members){

            const card=node("article","");

            card.className="vpwr-member"+
                (member.member_status==="active"?" active":"");

            card.append(
                node("span","\u25C7"),
                node("strong",
                    t("Member ","عضو ")+member.member_number
                ),
                node("small",
                    statuses[member.member_status]||"---"
                )
            );

            grid.append(card);
        }

        if(!members.length){

            grid.textContent=failed
                ?t("Data unavailable","البيانات غير متاحة")
                :t("No team members yet","لا يوجد أعضاء في الفريق بعد");
        }

        put("powerPage",String(offset/100+1));

        byId("powerPrevious").disabled=busy||offset===0;
        byId("powerNext").disabled=busy||members.length<100;
    }

    async function request(path){

        const response=await fetch(
            "/api/community"+path,
            {
                cache:"no-store",
                credentials:"same-origin"
            }
        );

        if(!response.ok)throw new Error();

        return response.json();
    }

    async function load(){

        if(busy)return;

        busy=true;

        try{

            const [p,m]=await Promise.all([
                request("/power"),
                request("/team?offset="+offset)
            ]);

            power=p.power;
            members=m.members;
            failed=false;

        }catch{

            power=null;
            members=[];
            failed=true;

        }finally{

            busy=false;
            render();
        }
    }

    byId("powerCopy").onclick=async()=>{

        if(!power)return;

        try{

            await navigator.clipboard.writeText(
                location.origin+"/register.html?invite="+encodeURIComponent(power.invitationCode)
            );

            put("powerStatus",t(
                "Invitation link copied.",
                "تم نسخ رابط الدعوة."
            ));

        }catch{

            put("powerStatus",t(
                "Copy the code manually.",
                "انسخ الكود يدوياً."
            ));
        }
    };

    byId("powerPrevious").onclick=()=>{

        if(busy)return;

        offset=Math.max(0,offset-100);
        load();
    };

    byId("powerNext").onclick=()=>{

        if(busy||members.length<100)return;

        offset+=100;
        load();
    };

    new MutationObserver(render).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

    render();
    load();

    setInterval(load,30000);

})();