(()=>{
    "use strict";

    const admin=document.body.dataset.notificationRole==="admin";

    const base=admin
        ?"/api/admin/management/notifications"
        :"/api/notifications";

    const bell=document.createElement("button");
    const count=document.createElement("span");
    const panel=document.createElement("section");
    const title=document.createElement("h2");
    const list=document.createElement("div");

    let records=[];
    let busy=false;
    let failed=false;

    function ar(){
        return admin||document.documentElement.lang==="ar";
    }

    function t(en,arabic){
        return ar()?arabic:en;
    }

    bell.type="button";
    bell.className="veltora-notification-bell";
    bell.textContent="\uD83D\uDD14";
    bell.setAttribute("aria-expanded","false");

    count.className="veltora-notification-count";
    count.textContent="0";

    bell.append(count);

    panel.className="veltora-notification-panel";
    panel.hidden=true;
    panel.append(title,list);

    document.body.append(bell,panel);

    async function request(url,options={}){

        const response=await fetch(url,{
            ...options,
            cache:"no-store",
            credentials:"same-origin"
        });

        if(!response.ok)throw new Error("REQUEST FAILED");

        return response.json();
    }

    async function mark(id){

        try{

            await request(base+"/read",{
                method:"POST",
                headers:{"Content-Type":"application/json"},
                body:JSON.stringify({notificationId:id})
            });

            await load();

        }catch{

            alert(t(
                "Unable to update notification.",
                "تعذر تحديث الإشعار."
            ));
        }
    }

    function render(){

        title.textContent=t("Notifications","الإشعارات");

        bell.setAttribute(
            "aria-label",
            t("Notifications","الإشعارات")
        );

        count.textContent=failed?"!":
            String(records.filter(r=>!r.read_at).length);

        list.replaceChildren();

        if(failed){

            list.textContent=t(
                "Unable to load notifications.",
                "تعذر تحميل الإشعارات."
            );

            return;
        }

        if(!records.length){

            list.textContent=t(
                "No notifications.",
                "لا توجد إشعارات."
            );

            return;
        }

        for(const record of records){

            const item=document.createElement("article");
            const heading=document.createElement("strong");
            const message=document.createElement("p");
            const date=document.createElement("small");

            item.className="veltora-notification-item"+
                (record.read_at?"":" unread");

            heading.textContent=record.title;
            message.textContent=record.message;

            date.textContent=new Date(
                record.created_at
            ).toLocaleString(ar()?"ar-SY":"en-US");

            item.append(heading,message,date);

            if(!record.read_at){

                const button=document.createElement("button");

                button.type="button";
                button.textContent=t("Mark as read","تحديد كمقروء");

                button.onclick=async()=>{

                    button.disabled=true;

                    try{
                        await mark(record.notification_id);
                    }finally{
                        button.disabled=false;
                    }
                };

                item.append(button);
            }

            list.append(item);
        }
    }

    async function load(){

        if(busy)return;

        busy=true;

        try{

            const data=await request(base);

            records=data.notifications||[];
            failed=false;

        }catch{

            records=[];
            failed=true;

        }finally{

            busy=false;
            render();
        }
    }

    bell.onclick=()=>{

        panel.hidden=!panel.hidden;

        bell.setAttribute(
            "aria-expanded",
            String(!panel.hidden)
        );

        if(!panel.hidden)load();
    };

    document.addEventListener("keydown",event=>{

        if(event.key==="Escape"){

            panel.hidden=true;
            bell.setAttribute("aria-expanded","false");
        }
    });

    new MutationObserver(render).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

    load();
    setInterval(load,15000);

})();