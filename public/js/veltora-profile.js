(()=>{
    "use strict";

    const root=document.getElementById("veltoraProfile");
    if(!root)return;

    const $=id=>document.getElementById(id);
    const ar=()=>document.documentElement.lang==="ar";
    const t=(a,e)=>ar()?a:e;

    let user=null;
    let busy=false;

    const dictionary={
        status:["Account status","حالة الحساب"],
        role:["Membership type","نوع العضوية"],
        identity:["Identity status","حالة الهوية"],
        contact:["Contact","بيانات التواصل"],
        refresh:["Refresh","تحديث البيانات"],
        logout:["Sign out","تسجيل الخروج"]
    };

    const labels={
        active:["Active","نشط"],
        approved:["Approved","معتمد"],
        pending:["Pending","قيد المراجعة"],
        suspended:["Suspended","معلق"],
        rejected:["Rejected","مرفوض"],
        closed:["Closed","مغلق"],
        member:["Member","عضو"]
    };

    function label(value){
        return labels[value]?.[ar()?1:0]||"—";
    }

    function render(){

        root.querySelectorAll("[data-p]").forEach(el=>{
            const value=dictionary[el.dataset.p];
            if(value)el.textContent=value[ar()?1:0];
        });

        if(!user)return;

        $("vpMembership").textContent=t(
            "عضوية VELTORA",
            "DIGITAL MEMBERSHIP"
        );

        $("vpNumber").textContent=user.id
            ? "VLT-"+String(user.id).slice(0,8).toUpperCase()
            : "—";

        $("vpAccountStatus").textContent=label(user.status);
        $("vpRole").textContent=label(user.role);
        $("vpIdentity").textContent=label(user.identity_status);
        $("vpContact").textContent=user.email||user.phone||"—";
    }

    async function refresh(){

        if(busy)return;
        busy=true;

        try{

            const response=await fetch("/api/auth/me",{
                cache:"no-store",
                credentials:"same-origin"
            });

            if(response.status===401){
                location.replace("/login.html");
                return;
            }

            if(!response.ok)throw new Error();

            const data=await response.json();

            if(data.success!==true || !data.user){
                throw new Error();
            }

            user=data.user;

            if(user.role!=="member" || user.status!=="active"){
                location.replace("/login.html");
                return;
            }

            render();

            $("vpStatus").textContent=t(
                "تم تحديث بيانات العضوية.",
                "Membership information updated."
            );

        }catch{

            user=null;

            for(const id of [
                "vpMembership","vpNumber","vpAccountStatus",
                "vpRole","vpIdentity","vpContact"
            ]){
                $(id).textContent="—";
            }

            $("vpStatus").textContent=t(
                "تعذر تحميل بيانات العضوية.",
                "Unable to load membership information."
            );

        }finally{
            busy=false;
        }
    }

    $("vpRefresh").onclick=refresh;

    $("vpLogout").onclick=async()=>{

        if(!confirm(t(
            "هل تريد تسجيل الخروج؟",
            "Do you want to sign out?"
        )))return;

        $("vpLogout").disabled=true;

        try{

            const response=await fetch("/api/auth/logout",{
                method:"POST",
                credentials:"same-origin",
                headers:{"Content-Type":"application/json"},
                body:"{}"
            });

            if(!response.ok)throw new Error();

            location.replace("/login.html");

        }catch{

            $("vpStatus").textContent=t(
                "تعذر تسجيل الخروج.",
                "Sign out failed."
            );

        }finally{
            $("vpLogout").disabled=false;
        }
    };

    new MutationObserver(render).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

    render();
    refresh();

})();