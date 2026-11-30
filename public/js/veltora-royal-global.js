
(()=>{
    "use strict";

    document.body.classList.add("vrg");

    const logo="/images/veltora/signature-v.svg";

    const paths={
        dashboard:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
        wallet:"M3 6h17v14H3z M3 6l14-4v4 M15 11h7v5h-7z",
        projects:"M3 21V8h8v13 M11 21V3h10v18 M6 12h2 M6 16h2 M15 7h2 M15 11h2 M15 15h2",
        market:"M3 3v18h18 M6 15l5-6 4 3 6-7",
        notifications:"M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4",
        support:"M4 13v-2a8 8 0 0 1 16 0v2 M4 12h4v7H4z M16 12h4v7h-4z M16 19l-4 3",
        profile:"M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M4 21v-3a8 8 0 0 1 16 0v3",
        index:"M3 11l9-8 9 8 M5 10v11h14V10 M10 21v-7h4v7",
        tasks:"M5 4h14v17H5z M9 2h6v4H9z M8 13l3 3 5-6",
        weekly:"M4 4h16v17H4z M4 9h16 M8 2v4 M16 2v4 M8 16l3 2 5-5"
    };

    const colors={
        dashboard:"#e7c77f",
        wallet:"#65e8b3",
        projects:"#ffbf70",
        market:"#9bbfff",
        notifications:"#ff929d",
        support:"#8bd5ff",
        profile:"#c8afff",
        index:"#e7c77f",
        tasks:"#65d8ce",
        weekly:"#65e8b3"
    };

    function icon(name){
        const svg=document.createElementNS(
            "http://www.w3.org/2000/svg","svg"
        );

        svg.setAttribute("viewBox","0 0 24 24");
        svg.setAttribute("class","vrg-icon");
        svg.setAttribute("aria-hidden","true");

        const path=document.createElementNS(
            "http://www.w3.org/2000/svg","path"
        );

        path.setAttribute("d",paths[name]||paths.dashboard);
        svg.append(path);

        return svg;
    }

    for(const img of document.querySelectorAll("img[src]")){
        const src=img.getAttribute("src");

        if(/(?:^|\/)veltora\/logo\.svg$/i.test(src)){
            img.src=logo;
        }
    }

    const identity=document.querySelector(".identity-top");

    if(identity&&!identity.querySelector("img")){
        const img=document.createElement("img");
        img.src=logo;
        img.alt="VELTORA";
        identity.prepend(img);
    }

    const sidebar=document.querySelector(".member-sidebar");
    const header=document.querySelector(".member-header");

    if(sidebar&&header){

        const current=location.pathname.split("/").pop()
            .replace(".html","");

        for(const link of sidebar.querySelectorAll("a[href]")){

            const name=link.getAttribute("href")
                .split("/").pop().replace(".html","");

            link.style.setProperty(
                "--room-color",colors[name]||colors.dashboard
            );

            const oldIcon=link.querySelector(".member-icon");

            if(oldIcon)oldIcon.replaceChildren(icon(name));

            if(name===current){
                link.setAttribute("aria-current","page");
            }
        }

        const menu=document.createElement("button");

        menu.type="button";
        menu.className="vrg-menu";
        menu.setAttribute("aria-expanded","false");
        menu.append(icon("dashboard"));

        sidebar.id=sidebar.id||"vrgSidebar";

        menu.setAttribute("aria-controls",sidebar.id);

        function setOpen(open){
            document.body.classList.toggle("vrg-menu-open",open);
            menu.setAttribute("aria-expanded",String(open));
        }

        menu.addEventListener("click",()=>{
            setOpen(!document.body.classList.contains("vrg-menu-open"));
        });

        document.addEventListener("keydown",event=>{
            if(event.key==="Escape")setOpen(false);
        });

        sidebar.addEventListener("click",event=>{
            if(event.target.closest("a"))setOpen(false);
        });

        const actions=document.createElement("div");
        actions.className="vrg-header-actions";

        const language=document.getElementById("languageButton");

        if(language)actions.append(language);

        header.prepend(menu);
        header.append(actions);

        function syncLanguage(){
            const ar=document.documentElement.lang==="ar";

            menu.setAttribute(
                "aria-label",ar?"الأقسام":"Sections"
            );

            menu.title=ar?"الأقسام":"Sections";
        }

        new MutationObserver(syncLanguage).observe(
            document.documentElement,{
                attributes:true,
                attributeFilter:["lang"]
            }
        );

        syncLanguage();

        function upgradeBell(){

            const bell=document.querySelector(
                ".veltora-notification-bell"
            );

            if(!bell)return;

            if(!bell.querySelector(".vrg-icon")){
                bell.prepend(icon("notifications"));
            }

            bell.classList.add("vrg-in-header");

            if(bell.parentElement!==actions){
                actions.prepend(bell);
            }
        }

        upgradeBell();

        const observer=new MutationObserver(upgradeBell);

        observer.observe(document.body,{
            childList:true,
            subtree:true
        });

        setTimeout(()=>observer.disconnect(),10000);
    }

    for(const banner of document.querySelectorAll(".member-banner")){
        const img=document.createElement("img");

        img.className="vrg-banner-logo";
        img.src=logo;
        img.alt="";
        img.setAttribute("aria-hidden","true");

        banner.append(img);
    }

    for(const bell of document.querySelectorAll(
        ".veltora-notification-bell"
    )){
        if(!bell.querySelector(".vrg-icon")){
            bell.prepend(icon("notifications"));
        }
    }

    for(const card of document.querySelectorAll(".member-card")){
        const oldIcon=card.querySelector(".member-icon");

        if(oldIcon){
            oldIcon.replaceChildren(icon(
                card.querySelector("#walletTotal")
                ?"wallet":"dashboard"
            ));
        }
    }

})();
