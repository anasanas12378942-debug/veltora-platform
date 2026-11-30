(()=>{
    "use strict";

    const root=document.getElementById("veltoraAI");
    if(!root)return;

    const $=id=>document.getElementById(id);
    const ar=()=>document.documentElement.lang==="ar";
    const t=(a,e)=>ar()?a:e;

    let busy=false;

    const pages=new Set([
        "/dashboard.html",
        "/wallet.html",
        "/tasks.html",
        "/weekly.html",
        "/projects.html",
        "/support.html",
        "/profile.html",
        "/market.html"
    ]);

    function message(value,user=false,page=null){

        const box=document.createElement("div");

        box.className="vai-message"+
            (user?" vai-user":"");

        box.textContent=value;

        if(page&&pages.has(page)){
            const link=document.createElement("a");
            link.href=page;
            link.textContent=t("فتح الصفحة","Open page");
            box.appendChild(link);
        }

        $("vaiMessages").appendChild(box);
        $("vaiMessages").scrollTop=
            $("vaiMessages").scrollHeight;

        return box;
    }

    async function ask(value){

        value=String(value||"").trim();

        if(!value||value.length>500||busy)return;

        busy=true;
        $("vaiSend").disabled=true;
        $("vaiInput").value="";

        message(value,true);

        const pending=message(
            t("جارٍ معالجة طلبك...","Processing your request...")
        );

        try{

            const response=await fetch("/api/ai/ask",{
                method:"POST",
                credentials:"same-origin",
                headers:{
                    "Content-Type":"application/json"
                },
                body:JSON.stringify({
                    message:value,
                    language:ar()?"ar":"en"
                })
            });

            if(!response.ok)throw new Error();

            const data=await response.json();

            if(data.success!==true ||
               typeof data.reply!=="string"){
                throw new Error();
            }

            pending.remove();

            message(data.reply,false,data.page);

        }catch{

            pending.textContent=t(
                "تعذر جلب البيانات حالياً. حاول مجدداً.",
                "Unable to retrieve data. Please try again."
            );

        }finally{

            busy=false;
            $("vaiSend").disabled=false;
        }
    }

    function translate(){

        root.dir=ar()?"rtl":"ltr";

        $("vaiSubtitle").textContent=t(
            "مساعدك الشخصي داخل المنصة",
            "Your personal platform assistant"
        );

        $("vaiInput").placeholder=t(
            "اسألني عن حسابك...",
            "Ask about your account..."
        );

        $("vaiSend").textContent=t("إرسال","Send");

        $("vaiSuggestions").replaceChildren();

        const suggestions=[
            ["قديش رصيدي؟","My balance"],
            ["شو مهماتي؟","My tasks"],
            ["كم قوتي؟","My POWER"],
            ["شو وضع فريقي؟","My team"],
            ["حالة طلب السحب","Withdrawal status"],
            ["شو أرباحي؟","My profits"]
        ];

        for(const [a,e] of suggestions){

            const button=document.createElement("button");

            button.type="button";
            button.textContent=t(a,e);

            button.addEventListener("click",()=>{
                ask(button.textContent);
            });

            $("vaiSuggestions").appendChild(button);
        }
    }

    $("vaiToggle").addEventListener("click",()=>{

        $("vaiPanel").hidden=!$("vaiPanel").hidden;

        $("vaiToggle").setAttribute(
            "aria-expanded",
            String(!$("vaiPanel").hidden)
        );

        if(!$("vaiPanel").hidden){

            if(!$("vaiMessages").children.length){

                message(t(
                    "أهلاً بك! أنا مساعد VELTORA الذكي. كيف يمكنني مساعدتك اليوم؟",
                    "Welcome! I am VELTORA AI. How can I help you today?"
                ));
            }

            $("vaiInput").focus();
        }
    });

    $("vaiClose").addEventListener("click",()=>{
        $("vaiPanel").hidden=true;
        $("vaiToggle").setAttribute("aria-expanded","false");
        $("vaiToggle").focus();
    });

    $("vaiForm").addEventListener("submit",event=>{
        event.preventDefault();
        ask($("vaiInput").value);
    });

    new MutationObserver(translate).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

    translate();

})();