(()=>{
    "use strict";

    const ar=()=>document.documentElement.lang==="ar";

    const eye='<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';

    const eyeOff='<svg viewBox="0 0 24 24"><path d="M3 3l18 18M10 5c7-1 12 7 12 7a19 19 0 0 1-4 4M6 6a20 20 0 0 0-4 6s4 7 10 7c2 0 4-1 5-2"/></svg>';

    const icons={
        contact:'<circle cx="12" cy="7" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3"/>',
        password:'<rect x="4" y="10" width="16" height="12" rx="3"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/>',
        confirmPassword:'<path d="M12 2l9 4v6c0 5-9 10-9 10S3 17 3 12V6Z"/><path d="m8 12 3 3 5-6"/>',
        invitationCode:'<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 12h18M12 8C1 8 5-2 12 8M12 8C23 8 19-2 12 8"/>',
        method:'<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 15h6"/>'
    };

    const buttons=[];

    document.querySelectorAll('input[type="password"]').forEach(input=>{
        const wrap=document.createElement("div");
        wrap.className="vt-password-wrap";

        input.before(wrap);
        wrap.append(input);

        const button=document.createElement("button");
        button.type="button";
        button.className="vt-eye";
        button.innerHTML=eye;

        wrap.append(button);

        function update(){
            const visible=input.type==="text";

            const label=visible
                ? (ar()?"إخفاء كلمة المرور":"Hide password")
                : (ar()?"إظهار كلمة المرور":"Show password");

            button.innerHTML=visible?eyeOff:eye;
            button.setAttribute("aria-label",label);
            button.setAttribute("aria-pressed",String(visible));
            button.title=label;
        }

        button.addEventListener("click",()=>{
            input.type=input.type==="password"?"text":"password";
            update();
        });

        buttons.push(update);
        update();
    });

    function decorate(){
        document.querySelectorAll(".auth-field label").forEach(label=>{
            const icon=icons[label.htmlFor];

            if(!icon||label.querySelector(".vt-field-icon"))return;

            const span=document.createElement("span");
            span.className="vt-field-icon";
            span.setAttribute("aria-hidden","true");
            span.innerHTML='<svg viewBox="0 0 24 24">'+icon+'</svg>';
            label.prepend(span);
        });

        buttons.forEach(update=>update());

        const steps=document.getElementById("vtRegistrationSteps");

        if(steps){
            steps.textContent=ar()
                ?"إنشاء الحساب ← تسجيل الدخول ← توثيق الهوية ← تفعيل العضوية"
                :"Register - Sign in - Verify identity - Activate membership";
        }
    }

    if(document.getElementById("confirmPassword")){
        const steps=document.createElement("div");
        steps.id="vtRegistrationSteps";
        steps.className="vt-steps";
        document.getElementById("authForm").before(steps);
    }

    const documentInput=document.getElementById("document");

    if(documentInput){
        const preview=document.createElement("img");
        preview.className="vt-document-preview";
        preview.alt="Document preview";
        preview.hidden=true;
        documentInput.closest("label").after(preview);

        let url=null;

        function clear(){
            if(url)URL.revokeObjectURL(url);
            url=null;
            preview.removeAttribute("src");
            preview.hidden=true;
        }

        documentInput.addEventListener("change",()=>{
            clear();

            const file=documentInput.files[0];

            if(!file||file.size>2097152||
               !["image/jpeg","image/png","image/webp"].includes(file.type))return;

            url=URL.createObjectURL(file);
            preview.src=url;
            preview.hidden=false;
        });

        documentInput.form?.addEventListener("reset",clear);
        window.addEventListener("pagehide",clear);
    }

    new MutationObserver(decorate).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

    document.getElementById("method")?.addEventListener("change",decorate);

    decorate();
})();