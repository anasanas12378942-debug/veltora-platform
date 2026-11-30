(()=>{
    "use strict";

    const byId=id=>document.getElementById(id);
    const panel=byId("veltoraSupport");

    if(!panel)return;

    const admin=panel.dataset.admin==="true";

    const base=admin
        ?"/api/admin/management/support"
        :"/api/support";

    let tickets=[];
    let messages=[];
    let selected=null;
    let ticketOffset=0;
    let messageOffset=0;
    let hasOlder=false;
    let loading=false;
    let writing=false;
    let failed=false;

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

        const element=document.createElement(tag);
        element.textContent=value??"";
        return element;
    }

    function status(value){

        const labels={
            open:t("Open","مفتوحة"),
            pending:t("Awaiting member","بانتظار العضو"),
            closed:t("Closed","مغلقة")
        };

        return labels[value]||"---";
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

        if(response.status===401){

            location.replace(
                admin?"/admin-login.html":"/login.html"
            );

            throw new Error("SESSION EXPIRED");
        }

        if(!response.ok){

            throw new Error(
                "REQUEST FAILED: "+response.status
            );
        }

        return response.json();
    }

    function renderLabels(){

        put("vsTitle",t(
            "Support Center",
            "مركز الدعم الفني"
        ));

        put("vsSubtitle",t(
            "Private conversations with VELTORA administration",
            "محادثات خاصة بين العضو وإدارة VELTORA"
        ));

        put("vsCreateTitle",t(
            "New conversation",
            "محادثة جديدة"
        ));

        put("vsCreateButton",t(
            "Create ticket",
            "فتح تذكرة دعم"
        ));

        put("vsTicketsTitle",t(
            "Conversations",
            "المحادثات"
        ));

        put("vsRefresh",t("Refresh","تحديث"));
        put("vsSend",t("Send","إرسال"));
        put("vsClose",t("Close ticket","إغلاق المحادثة"));

        put("vsOlder",t(
            "Older messages",
            "الرسائل الأقدم"
        ));

        put("vsPreviousTickets",t("Previous","السابق"));
        put("vsNextTickets",t("Next","التالي"));

        byId("vsSubject").placeholder=t(
            "Conversation subject",
            "عنوان المحادثة"
        );

        byId("vsInitialMessage").placeholder=t(
            "How can we help you?",
            "كيف يمكننا مساعدتك؟"
        );

        byId("vsReplyMessage").placeholder=t(
            "Write your message...",
            "اكتب رسالتك..."
        );

        byId("vsCreate").hidden=admin;
        byId("vsTicketPagination").hidden=!admin;
    }

    function renderTickets(){

        const target=byId("vsTickets");

        target.replaceChildren();

        for(const ticket of tickets){

            const button=node("button","");

            button.type="button";

            button.className="vs-ticket"+
                (ticket.id===selected?" selected":"");

            button.append(
                node("strong",ticket.subject),
                node("small",status(ticket.status)),
                node("small",date(ticket.updated_at))
            );

            button.onclick=()=>{

                if(loading||writing)return;

                selected=ticket.id;
                messages=[];
                messageOffset=0;
                hasOlder=false;

                byId("vsReplyMessage").value="";

                render();
                load();
            };

            target.append(button);
        }

        if(!tickets.length){

            target.textContent=t(
                "No conversations",
                "لا توجد محادثات"
            );
        }

        byId("vsPreviousTickets").disabled=
            loading||writing||ticketOffset===0;

        byId("vsNextTickets").disabled=
            loading||writing||tickets.length<100;
    }

    function renderMessages(){

        const target=byId("vsMessages");

        const nearBottom=
            target.scrollHeight-
            target.scrollTop-
            target.clientHeight<70;

        const previousTop=target.scrollTop;
        const previousHeight=target.scrollHeight;

        target.replaceChildren();

        const ticket=tickets.find(
            item=>item.id===selected
        );

        put("vsConversationTitle",ticket
            ?ticket.subject
            :t("Select a conversation","اختر محادثة")
        );

        put("vsConversationStatus",ticket
            ?status(ticket.status)
            :""
        );

        const available=Boolean(
            ticket&&ticket.status!=="closed"&&!failed
        );

        byId("vsReply").hidden=!available;
        byId("vsClose").hidden=!admin||!available;

        byId("vsOlder").hidden=
            !selected||!hasOlder||failed;

        byId("vsOlder").disabled=loading||writing;
        byId("vsSend").disabled=writing;
        byId("vsClose").disabled=writing;

        for(const message of messages){

            const own=admin
                ?message.sender_role==="administration"
                :message.sender_role==="member";

            const item=node("article","");

            item.className="vs-message"+
                (own?" own":"");

            item.append(

                node("strong",own
                    ?t("You","أنت")
                    :admin
                        ?t("Member","العضو")
                        :t("VELTORA Support","دعم VELTORA")
                ),

                node("p",message.message),

                node("small",date(message.created_at))
            );

            target.append(item);
        }

        if(!selected){

            target.textContent=t(
                "Choose a conversation to view messages.",
                "اختر محادثة لعرض الرسائل."
            );

        }else if(!messages.length){

            target.textContent=t(
                "No messages available.",
                "لا توجد رسائل متاحة."
            );
        }

        if(messageOffset>0&&previousHeight){

            target.scrollTop=
                previousTop+
                target.scrollHeight-
                previousHeight;

        }else if(nearBottom||previousHeight===0){

            target.scrollTop=target.scrollHeight;

        }else{

            target.scrollTop=previousTop;
        }
    }

    function render(){

        renderLabels();
        renderTickets();
        renderMessages();
    }

    async function load(){

        if(loading||writing)return;

        loading=true;

        try{

            const data=await request(
                "/tickets"+
                (admin?"?offset="+ticketOffset:"")
            );

            tickets=data.tickets;

            if(!tickets.some(item=>item.id===selected)){

                selected=tickets[0]?.id||null;
                messages=[];
                messageOffset=0;
                hasOlder=false;
            }

            if(selected&&messageOffset===0){

                const result=await request(
                    "/tickets/"+selected+"/messages?offset=0"
                );

                messages=[...result.messages].reverse();
                hasOlder=result.messages.length===100;
            }

            failed=false;

        }catch{

            failed=true;
            messages=[];
            tickets=[];
            selected=null;
            messageOffset=0;
            hasOlder=false;

            put("vsStatus",t(
                "Unable to load conversations.",
                "تعذر تحميل المحادثات."
            ));

        }finally{

            loading=false;
            render();
        }
    }

    async function mutate(path,data,onSuccess){

        if(writing||loading)return;

        writing=true;

        byId("vsCreateButton").disabled=true;
        byId("vsSend").disabled=true;
        byId("vsClose").disabled=true;

        try{

            const result=await request(path,data);

            onSuccess?.(result);

            messageOffset=0;

            put("vsStatus",t(
                "Operation completed.",
                "تم تنفيذ العملية بنجاح."
            ));

        }catch{

            put("vsStatus",t(
                "Unable to complete operation.",
                "تعذر تنفيذ العملية."
            ));

        }finally{

            writing=false;
            byId("vsCreateButton").disabled=false;
            byId("vsSend").disabled=false;
            byId("vsClose").disabled=false;

            await load();
        }
    }

    byId("vsCreate").onsubmit=event=>{

        event.preventDefault();

        if(admin)return;

        mutate("/tickets",{

            subject:byId("vsSubject").value.trim(),

            message:byId("vsInitialMessage").value.trim()

        },result=>{

            selected=result.ticketId;
            messages=[];
            event.target.reset();
        });
    };

    byId("vsReply").onsubmit=event=>{

        event.preventDefault();

        if(!selected)return;

        mutate("/tickets/"+selected+"/messages",{

            message:byId("vsReplyMessage").value.trim()

        },()=>{

            byId("vsReplyMessage").value="";
        });
    };

    byId("vsClose").onclick=()=>{

        if(!admin||!selected)return;

        if(!confirm(t(
            "Close this conversation?",
            "هل تريد إغلاق المحادثة؟"
        )))return;

        mutate("/tickets/"+selected+"/close",{});
    };

    byId("vsOlder").onclick=async()=>{

        if(!selected||loading||writing||!hasOlder)return;

        loading=true;

        try{

            const result=await request(
                "/tickets/"+selected+
                "/messages?offset="+(messageOffset+100)
            );

            messageOffset+=100;

            const combined=[
                ...result.messages.slice().reverse(),
                ...messages
            ];

            messages=[...new Map(
                combined.map(item=>[item.message_id,item])
            ).values()];

            hasOlder=result.messages.length===100;

        }catch{

            put("vsStatus",t(
                "Unable to load older messages.",
                "تعذر تحميل الرسائل القديمة."
            ));

        }finally{

            loading=false;
            render();
        }
    };

    byId("vsPreviousTickets").onclick=()=>{

        if(loading||writing)return;

        ticketOffset=Math.max(0,ticketOffset-100);
        selected=null;
        load();
    };

    byId("vsNextTickets").onclick=()=>{

        if(loading||writing||tickets.length<100)return;

        ticketOffset+=100;
        selected=null;
        load();
    };

    byId("vsRefresh").onclick=()=>{

        if(loading||writing)return;

        messageOffset=0;
        load();
    };

    new MutationObserver(render).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

    render();
    load();

    setInterval(()=>{

        if(!document.hidden&&messageOffset===0){
            load();
        }

    },10000);

})();