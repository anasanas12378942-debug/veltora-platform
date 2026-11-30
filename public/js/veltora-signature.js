
(()=>{
    "use strict";

    const source="/images/veltora/signature-v.svg";

    for(const selector of [
        ".vex-logo",
        ".royal-emblem"
    ]){
        const element=document.querySelector(selector);
        if(!element)continue;

        const img=document.createElement("img");
        img.src=source;
        img.alt="VELTORA";
        element.replaceChildren(img);
    }

    const oldLogo=document.querySelector(".vrt-brand svg");

    if(oldLogo){
        const img=document.createElement("img");
        img.src=source;
        img.alt="VELTORA";
        oldLogo.replaceWith(img);
    }

})();
