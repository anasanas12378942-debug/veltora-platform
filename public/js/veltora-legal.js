(()=>{
    "use strict";

    function applyLanguage(language){
        const ar=language==="ar";

        document.documentElement.lang=ar?"ar":"en";
        document.documentElement.dir=ar?"rtl":"ltr";

        document.querySelectorAll("[data-legal-lang]").forEach(el=>{
            el.hidden=el.dataset.legalLang!==(ar?"ar":"en");
        });

        const button=document.getElementById("legalLanguage");

        if(button)button.textContent=ar?"English":"العربية";
    }

    let language="en";

    try{
        language=localStorage.getItem("veltoraLanguage")==="ar"?"ar":"en";
    }catch{}

    applyLanguage(language);

    document.getElementById("legalLanguage")?.addEventListener("click",()=>{
        language=language==="ar"?"en":"ar";

        try{
            localStorage.setItem("veltoraLanguage",language);
        }catch{}

        applyLanguage(language);
    });
})();