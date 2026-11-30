
(()=>{
    "use strict";

    const sidebar=document.getElementById("vexSidebar");
    const hero=document.querySelector(".vex-hero");
    const stats=document.querySelector("main > .statistics");

    if(!sidebar||!hero||!stats)return;

    const colors=[
        "#e7c77f","#65e8b3","#ffbf70",
        "#65d8ce","#9bbfff","#d7ba88",
        "#65e8b3","#c8afff","#ffc86b",
        "#8bd5ff","#c8afff","#ff929d"
    ];

    const nav=[...sidebar.querySelectorAll("button")];

    nav.forEach((button,index)=>{
        const color=colors[index%colors.length];
        button.style.setProperty("--room-color",color);

        button.addEventListener("click",()=>{
            document.body.style.setProperty("--accent",color);
        });
    });

    const logo=document.querySelector(".vex-logo");

    if(logo){
        const img=document.createElement("img");
        img.src="/images/veltora/logo.svg";
        img.alt="VELTORA";
        logo.replaceChildren(img);
    }

    const emblem=document.createElement("div");
    emblem.className="royal-emblem";
    emblem.setAttribute("aria-hidden","true");

    const img=document.createElement("img");
    img.src="/images/veltora/logo.svg";
    img.alt="";
    emblem.append(img);
    hero.append(emblem);

    const dashboard=document.createElement("section");
    dashboard.className="royal-dashboard vex-room";

    const chart=document.createElement("article");
    chart.className="royal-card";

    const title=document.createElement("h2");
    title.textContent="مؤشرات العضوية";
    chart.append(title);

    const metrics=[
        ["active","الأعضاء النشطون","#65e8b3"],
        ["pending","قيد الانتظار","#ffbf70"],
        ["approved","الحسابات المقبولة","#c8afff"],
        ["suspended","الحسابات المعلقة","#ff929d"]
    ];

    const bars=[];

    for(const [id,label,color] of metrics){

        const row=document.createElement("div");
        row.className="royal-metric";

        const heading=document.createElement("div");
        heading.className="royal-metric-label";

        const name=document.createElement("span");
        name.textContent=label;

        const value=document.createElement("strong");
        value.textContent="—";

        heading.append(name,value);

        const track=document.createElement("div");
        track.className="royal-track";

        const fill=document.createElement("div");
        fill.className="royal-fill";
        fill.style.setProperty("--bar-color",color);

        track.append(fill);
        row.append(heading,track);
        chart.append(row);

        bars.push({id,value,fill});
    }

    function readNumber(id){
        const el=document.getElementById(id);
        const text=el?.textContent.trim().replace(/,/g,"");

        if(!text||!/^\d+$/.test(text))return null;

        const number=Number(text);
        return Number.isSafeInteger(number)?number:null;
    }

    function update(){
        const total=readNumber("total");

        for(const bar of bars){
            const value=readNumber(bar.id);

            bar.value.textContent=value===null?"—":String(value);

            bar.fill.style.width=(
                total!==null&&total>0&&value!==null
                ?Math.min(100,value/total*100)
                :0
            )+"%";
        }
    }

    for(const id of ["total",...metrics.map(m=>m[0])]){
        const el=document.getElementById(id);

        if(el){
            new MutationObserver(update).observe(el,{
                childList:true,
                characterData:true,
                subtree:true
            });
        }
    }

    const shortcuts=document.createElement("article");
    shortcuts.className="royal-card";

    const shortcutTitle=document.createElement("h2");
    shortcutTitle.textContent="الوصول السريع";

    const grid=document.createElement("div");
    grid.className="royal-shortcuts";

    for(const index of [1,2,3,4,5,6]){
        const source=nav[index];

        if(!source)continue;

        const button=document.createElement("button");
        button.type="button";

        const icon=source.querySelector("svg");

        if(icon)button.append(icon.cloneNode(true));

        button.append(document.createTextNode(
            source.textContent.trim()
        ));

        button.addEventListener("click",()=>source.click());
        grid.append(button);
    }

    shortcuts.append(shortcutTitle,grid);
    dashboard.append(chart,shortcuts);
    stats.after(dashboard);

    function sync(){
        dashboard.hidden=stats.hidden;
    }

    new MutationObserver(sync).observe(stats,{
        attributes:true,
        attributeFilter:["hidden"]
    });

    sync();
    update();

})();
