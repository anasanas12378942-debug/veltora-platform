(()=>{
    "use strict";

    const main=document.querySelector("body > main");
    const header=document.querySelector("body > header");

    if(!main||!header)return;

    const icons={
        home:"M3 10 12 3l9 7v11H3z M9 21v-8h6v8",
        users:"M16 21v-3a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v3 M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 4a4 4 0 0 1 0 8 M20 21v-3a4 4 0 0 0-3-4",
        wallet:"M3 5h18v15H3z M21 10h-7v5h7 M16 12.5h1",
        building:"M3 21h18 M5 21V8l7-5v18 M12 9h7v12 M8 10v2 M8 15v2 M16 12v2",
        chart:"M3 3v18h18 M6 16l5-6 4 3 6-8",
        shield:"M12 3 3 7v6c0 5 9 9 9 9s9-4 9-9V7z M8 12l3 3 5-6",
        chat:"M3 4h18v13H9l-6 4z M7 9h10 M7 13h7",
        power:"M13 2 4 14h7l-1 8 10-13h-8z",
        file:"M5 3h10l4 4v14H5z M14 3v6h5 M8 13h8 M8 17h8",
        support:"M3 13v-2a9 9 0 0 1 18 0v5 M3 11h4v7H3z M17 11h4v7h-4z M21 18c0 3-4 3-7 3"
    };

    function icon(name){
        const svg=document.createElementNS(
            "http://www.w3.org/2000/svg","svg"
        );
        svg.setAttribute("viewBox","0 0 24 24");
        svg.setAttribute("class","vex-icon");
        svg.setAttribute("aria-hidden","true");

        const path=document.createElementNS(
            "http://www.w3.org/2000/svg","path"
        );
        path.setAttribute("d",icons[name]||icons.file);
        svg.append(path);
        return svg;
    }

    const find=id=>document.getElementById(id);
    const panel=id=>find(id)?.closest("section.panel");

    const stats=main.querySelector(":scope > .statistics");

    const rooms=[
        ["overview","القيادة المركزية","home",[stats]],
        ["members","إدارة الأعضاء","users",[panel("members")]],
        ["membership","طلبات العضوية","file",[panel("joinAdminRows")]],
        ["treasury","الخزينة المركزية","wallet",[panel("financeCash")]],
        ["payments","الإيداعات والسحوبات","wallet",[find("veltoraFinanceOperations")]],
        ["projects","المشاريع العقارية","building",[panel("projectCreateForm"),panel("projectRecordForm")]],
        ["profits","الأرباح الأسبوعية","chart",[panel("weeklyReportForm"),find("veltoraWeeklyFinance")]],
        ["investment","الحصص الاستثمارية","file",[find("veltoraInvestment")]],
        ["power","مركز POWER","power",[panel("powerActivityForm")]],
        ["community","مركز التواصل","chat",[find("veltoraCommunications")]],
        ["support","الدعم الفني","support",[find("veltoraSupport")]],
        ["security","الرقابة والأمان","shield",[panel("events"),find("veltoraAccountingHealth")]]
    ];

    if(rooms.some(room=>room[3].some(el=>!el))){
        console.error("VELTORA: Executive layout markers missing");
        return;
    }

    const sections=rooms.flatMap(room=>room[3]);

    if(new Set(sections).size!==sections.length){
        console.error("VELTORA: Duplicate room markers");
        return;
    }

    document.body.classList.add("vex");

    const sidebar=document.createElement("aside");
    sidebar.id="vexSidebar";
    sidebar.setAttribute("aria-label","أقسام الإدارة");

    const brand=document.createElement("div");
    brand.className="vex-nav-brand";

    const logo=document.createElement("div");
    logo.className="vex-logo";
    logo.append(icon("shield"));
    logo.firstChild.style.width="72px";
    logo.firstChild.style.height="72px";

    const brandName=document.createElement("strong");
    brandName.textContent="VELTORA";

    const subtitle=document.createElement("small");
    subtitle.textContent="EXECUTIVE CENTER";

    brand.append(logo,brandName,subtitle);
    sidebar.append(brand);

    const hero=document.createElement("div");
    hero.className="vex-hero";

    const eyebrow=document.createElement("small");
    eyebrow.textContent="VELTORA / EXECUTIVE CENTER";

    const title=document.createElement("h1");
    title.textContent="القيادة المركزية";

    const description=document.createElement("p");
    description.textContent="مركز إدارة ومتابعة عمليات المنصة";

    const mode=document.createElement("span");
    mode.className="vex-mode";
    mode.textContent="بيئة اختبارية — المدفوعات الحقيقية غير مفعلة";

    hero.append(eyebrow,title,description,mode);

    const oldTitle=main.querySelector(":scope > h1");
    const oldNote=main.querySelector(":scope > p.muted");

    if(oldTitle)oldTitle.hidden=true;
    if(oldNote)oldNote.hidden=true;

    main.prepend(hero);

    const menu=document.createElement("button");
    menu.id="vexMenu";
    menu.type="button";
    menu.textContent="الأقسام";
    menu.setAttribute("aria-controls","vexSidebar");
    menu.setAttribute("aria-expanded","false");

    header.prepend(menu);
    document.body.append(sidebar);

    menu.addEventListener("click",()=>{
        const open=sidebar.classList.toggle("vex-open");
        menu.setAttribute("aria-expanded",String(open));
    });

    const buttons=new Map();

    function activate(key){
        const room=rooms.find(item=>item[0]===key)||rooms[0];

        for(const item of rooms){
            for(const section of item[3]){
                section.hidden=item!==room;
            }
            const button=buttons.get(item[0]);
            if(item===room)button.setAttribute("aria-current","page");
            else button.removeAttribute("aria-current");
        }

        title.textContent=room[1];
        sidebar.classList.remove("vex-open");
        menu.setAttribute("aria-expanded","false");
        window.scrollTo(0,0);
    }

    for(const [key,label,symbol,elements] of rooms){
        const button=document.createElement("button");
        button.type="button";
        button.append(icon(symbol),document.createTextNode(label));
        button.addEventListener("click",()=>activate(key));
        buttons.set(key,button);
        sidebar.append(button);

        for(const element of elements){
            element.classList.add("vex-room");
            main.insertBefore(
                element,
                main.querySelector(":scope > footer")
            );
        }
    }

    const symbols=["users","shield","file","shield","users","users"];

    document.querySelectorAll(".statistics").forEach(group=>{
        group.querySelectorAll("article").forEach((card,index)=>{
            card.prepend(icon(
                group===stats
                ? symbols[index%6]
                : ["wallet","wallet","shield","chart","chart","file"][index%6]
            ));
        });
    });

    activate("overview");

})();