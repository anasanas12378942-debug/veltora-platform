
(()=>{
    "use strict";

    const header=document.querySelector("body > header");
    const menu=document.getElementById("vexMenu");
    const logout=document.getElementById("logout");
    const bell=document.querySelector(".veltora-notification-bell");

    if(!header||!menu||!logout||!bell)return;
    if(document.querySelector(".vrt-brand"))return;

    const paths={
        menu:"M4 5h6v6H4z M14 5h6v6h-6z M4 15h6v6H4z M14 15h6v6h-6z",
        logout:"M10 4H4v16h6 M10 12h11 M17 8l4 4-4 4",
        bell:"M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4 M12 2V1"
    };

    function icon(name){
        const svg=document.createElementNS(
            "http://www.w3.org/2000/svg","svg"
        );

        svg.setAttribute("viewBox","0 0 24 24");
        svg.setAttribute("aria-hidden","true");

        const path=document.createElementNS(
            "http://www.w3.org/2000/svg","path"
        );

        path.setAttribute("d",paths[name]);
        svg.append(path);

        return svg;
    }

    function styleButton(button,name,label){
        const text=document.createElement("span");
        text.textContent=label;

        button.classList.add("vrt-button");
        button.setAttribute("aria-label",label);
        button.title=label;
        button.replaceChildren(icon(name),text);
    }

    styleButton(menu,"menu","الأقسام");
    styleButton(logout,"logout","تسجيل الخروج");

    for(const node of [...bell.childNodes]){
        if(node.nodeType===Node.TEXT_NODE)node.remove();
    }

    const bellIcon=icon("bell");
    bellIcon.setAttribute("class","vrt-bell-icon");
    bell.prepend(bellIcon);

    const brand=document.createElement("div");
    brand.className="vrt-brand";

    brand.innerHTML=`
    <svg viewBox="0 0 100 100" aria-hidden="true">
        <defs>
            <linearGradient id="vrtGold" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stop-color="#fff5ce"/>
                <stop offset=".35" stop-color="#e7c77f"/>
                <stop offset=".7" stop-color="#946523"/>
                <stop offset="1" stop-color="#ffe9ad"/>
            </linearGradient>
        </defs>
        <path d="M50 4 94 27 94 73 50 96 6 73 6 27Z"
              fill="#16181e"
              stroke="url(#vrtGold)"
              stroke-width="2"/>
        <path d="M18 24 36 24 50 63 65 24 82 24 50 83Z"
              fill="url(#vrtGold)"/>
        <path d="M36 24 50 63 50 83 18 24Z"
              fill="#ffffff" opacity=".14"/>
        <path d="M50 10 88 30"
              stroke="#fff2c6" opacity=".6"/>
    </svg>
    <div>
        <strong>VELTORA</strong>
        <small>EXECUTIVE CENTER</small>
    </div>`;

    const right=document.createElement("div");
    right.className="vrt-actions";

    const left=document.createElement("div");
    left.className="vrt-actions";

    right.append(menu);
    left.append(bell,logout);

    header.replaceChildren(right,brand,left);

})();
