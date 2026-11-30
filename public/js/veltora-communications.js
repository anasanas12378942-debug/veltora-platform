(()=>{
    "use strict";

    const byId=id=>document.getElementById(id);
    const panel=byId("veltoraCommunications");

    if(!panel)return;

    const admin=panel.dataset.admin==="true";

    const base=admin
        ?"/api/admin/management/communications"
        :"/api/communications";

    let announcements=[];
    let messages=[];
    let loading=false;
    let writing=false;

    function ar(){
        return admin||document.documentElement.lang==="ar";
    }

    function t(en,arabic){
        return ar()?arabic:en;
    }

    function put(id,value){
        byId(id).textContent=value;
    }

    function node(tag,value){
        const e=document.createElement(tag);
        e.textContent=value??"";
        return e;
    }

    function date(value){
        return new Date(value).toLocaleString(
            ar()?"ar-SY":"en-US"
        );
    }

    async function request(path,data){

        const options={
            cache:"no-store",
            credentials:"same-origin"
        };

        if(data!==undefined){

            options.method="POST";
            options.headers={
                "Content-Type":"application/json"
            };

            options.body=JSON.stringify(data);
        }

        const response=await fetch(base+path,options);

        if(!response.ok){

            const error=new Error("REQUEST FAILED");
            error.status=response.status;
            throw error;
        }

        return response.json();
    }

    function button(text,handler){

        const b=node("button",text);
        b.type="button";
        b.onclick=handler;
        b.disabled=writing;

        return b;
    }

    function render(){

        put("vcTitle",t(
            "Community Center",
            "مركز مجتمع VELTORA"
        ));

        put("vcAnnouncementsTitle",t(
            "Official announcements",
            "الإعلانات الرسمية"
        ));

        put("vcChatTitle",t(
            "Community chat",
            "غرفة المحادثات العامة"
        ));

        put("vcChatNotice",t(
            "Respect other members. Never share passwords, payment information or identity documents.",
            "احترم الأعضاء ولا تشارك كلمات المرور أو بيانات الدفع أو الوثائق الشخصية."
        ));

        put("vcSendButton",t("Send","إرسال"));
        put("vcRefresh",t("Refresh","تحديث"));

        byId("vcMessage").placeholder=t(
            "Write your message...",
            "اكتب رسالتك..."
        );

        byId("vcPublish").hidden=!admin;
        byId("vcSend").hidden=admin;

        const list=byId("vcAnnouncementList");

        list.replaceChildren();

        for(const a of announcements){

            const card=node("article","");

            card.className="vc-announcement"+
                (a.pinned?" pinned":"");

            card.append(
                node("h3",a.title),
                node("p",a.message),
                node("small",date(a.created_at))
            );

            if(a.pinned){

                card.append(node("p",t(
                    "Pinned announcement",
                    "إعلان مثبت"
                )));
            }

            if(admin){

                card.append(

                    node("p",a.published
                        ?"منشور"
                        :"غير منشور"
                    ),

                    button(
                        a.pinned?"إلغاء التثبيت":"تثبيت",
                        ()=>mutate(
                            "/announcements/update",
                            {
                                announcementId:a.id,
                                pinned:!a.pinned,
                                published:a.published
                            }
                        )
                    ),

                    button(
                        a.published?"إلغاء النشر":"إعادة النشر",
                        ()=>{

                            if(!confirm("تأكيد تغيير حالة الإعلان؟")){
                                return;
                            }

                            mutate(
                                "/announcements/update",
                                {
                                    announcementId:a.id,
                                    pinned:a.pinned,
                                    published:!a.published
                                }
                            );
                        }
                    )
                );
            }

            list.append(card);
        }

        if(!announcements.length){

            list.textContent=t(
                "No announcements yet.",
                "لا توجد إعلانات حالياً."
            );
        }

        const chat=byId("vcMessages");

        const nearBottom=
            chat.scrollHeight-chat.scrollTop-chat.clientHeight<80;

        const oldTop=chat.scrollTop;

        chat.replaceChildren();

        for(const m of [...messages].reverse()){

            const card=node("article","");

            card.className="vc-message"+
                (m.own_message?" own":"")+
                (m.hidden?" moderated":"");

            const sender=admin
                ?m.user_id
                :m.own_message
                    ?t("You","أنت")
                    :m.sender_label;

            card.append(
                node("strong",sender),
                node("p",m.message),
                node("small",date(m.created_at))
            );

            if(admin&&!m.hidden){

                card.append(button(
                    "إخفاء الرسالة",
                    ()=>{

                        const reason=prompt(
                            "أدخل سبب إخفاء الرسالة"
                        );

                        if(!reason||
                           reason.trim().length<3||
                           reason.trim().length>500){
                            return;
                        }

                        mutate(
                            "/messages/hide",
                            {
                                messageId:m.id,
                                reason:reason.trim()
                            }
                        );
                    }
                ));

            }else if(admin&&m.hidden){

                card.append(
                    node("p","رسالة مخفية"),
                    node("small",m.moderation_reason)
                );
            }

            chat.append(card);
        }

        if(!messages.length){

            chat.textContent=t(
                "No messages yet.",
                "لا توجد رسائل حالياً."
            );
        }

        chat.scrollTop=nearBottom
            ?chat.scrollHeight
            :oldTop;
    }

    async function load(){

        if(loading||writing)return;

        loading=true;

        try{

            const [a,m]=await Promise.all([
                request("/announcements"),
                request("/messages")
            ]);

            announcements=a.announcements;
            messages=m.messages;

            render();

        }catch(error){

            announcements=[];
            messages=[];

            render();

            put("vcStatus",t(
                "Unable to load community data.",
                "تعذر تحميل بيانات المجتمع."
            ));

        }finally{

            loading=false;
        }
    }

    async function mutate(path,data,onSuccess){

        if(writing||loading)return;

        writing=true;

        const buttons=panel.querySelectorAll("button");

        buttons.forEach(b=>b.disabled=true);

        try{

            await request(path,data);

            onSuccess?.();

            put("vcStatus",t(
                "Operation completed.",
                "تم تنفيذ العملية بنجاح."
            ));

        }catch(error){

            put("vcStatus",error.status===409
                ?t(
                    "Operation rejected. Check the message limits.",
                    "تعذر التنفيذ. تحقق من حدود الإرسال."
                )
                :t(
                    "Unable to complete operation.",
                    "تعذر تنفيذ العملية."
                )
            );

        }finally{

            writing=false;

            buttons.forEach(b=>b.disabled=false);

            await load();
        }
    }

    byId("vcSend").onsubmit=event=>{

        event.preventDefault();

        if(admin)return;

        mutate("/messages",{

            message:byId("vcMessage").value.trim()

        },()=>{

            byId("vcMessage").value="";
        });
    };

    byId("vcPublish").onsubmit=event=>{

        event.preventDefault();

        if(!admin)return;

        if(!confirm("نشر الإعلان لجميع الأعضاء النشطين؟")){
            return;
        }

        mutate("/announcements",{

            title:byId("vcAnnouncementTitle").value.trim(),

            message:byId("vcAnnouncementMessage").value.trim(),

            pinned:byId("vcPinned").checked

        },()=>event.target.reset());
    };

    byId("vcRefresh").onclick=load;

    new MutationObserver(render).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

    render();
    load();

    setInterval(()=>{

        if(!document.hidden){
            load();
        }

    },10000);

})();