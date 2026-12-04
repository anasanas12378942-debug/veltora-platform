(() => {
    "use strict";

    const dictionary = {
        tasks:["Daily Tasks","المهمات اليومية"],
        weekly:["Weekly Distribution","التوزيع الأسبوعي"],
        morning:["Morning Task","المهمة الصباحية"],
        afternoon:["Afternoon Task","مهمة بعد الظهر"],
        evening:["Evening Task","المهمة المسائية"],
        completed:["Completed Today","إنجازات اليوم"],
        nextTask:["Next Task Countdown","العداد التنازلي للمهمة القادمة"],
        damascus:["Damascus Time","توقيت دمشق"],
        taskDemo:["Daily activities award non-financial participation points.","تمنح المهمات اليومية نقاط مشاركة غير مالية."],
        friday:["Friday Distribution Review","مراجعة التوزيع يوم الجمعة"],
        nextFriday:["Next Friday","الجمعة القادمة"],
        realized:["Verified Realized Profits","الأرباح المحققة والموثقة"],
        distributed:["Recorded Distributions","التوزيعات المسجلة"],
        history:["Distribution History","سجل التوزيعات"],
        noDistribution:["No distributions yet.","لا توجد توزيعات حتى الآن."],
        weeklyNote:["Distributions depend on verified realized project profits and administrative review. No guaranteed returns.","التوزيعات تعتمد على أرباح المشاريع المحققة والموثقة ومراجعة الإدارة ولا توجد عوائد مضمونة."],
        home:["Home","الرئيسية"],
        dashboard:["Dashboard","لوحة العضو"],
        wallet:["Wallet","المحفظة"],
        projects:["Real Estate Projects","المشاريع العقارية"],
        markets:["Markets","الأسواق"],
        notifications:["Notifications","الإشعارات"],
        support:["Support","الدعم"],
        profile:["My Profile","ملفي الشخصي"],
        welcome:["Welcome to VELTORA","مرحبا بك في VELTORA"],
        subtitle:["Your digital experience in one place.","تجربتك الرقمية في مكان واحد."],
        balance:["Account Balance","رصيد الحساب"],
        assets:["Assets","الأصول"],
        activity:["Account Activity","نشاط الحساب"],
        membership:["VELTORA Membership","عضوية VELTORA"],
        preview:["Platform Access","الدخول إلى المنصة"],
        marketCenter:["Market Intelligence","مركز الأسواق"],
        portfolio:["Portfolio","المحفظة"],
        noProjects:["No verified projects published yet.","لا توجد مشاريع موثقة منشورة حاليا."],
        projectNote:["Illustrative architectural photography.","صور معمارية توضيحية."],
        noNotifications:["No notifications available.","لا توجد إشعارات حاليا."],
        noActivity:["No transactions yet.","لا توجد عمليات مالية حتى الآن."],
        supportNote:["Welcome to the VELTORA Support Center.","أهلاً بك في مركز دعم VELTORA."],
        profileNote:["Manage your account information.","إدارة معلومات حسابك."],
        assistant:["VELTORA Digital Assistant","مساعد VELTORA الرقمي"],
        assistantNote:["Your personal VELTORA assistant.","مساعدك الشخصي في منصة VELTORA."],
        simulation:["Illustrative market data. Not live prices.","بيانات سوق توضيحية وليست أسعارا مباشرة."],
        demoNotice:["Balances are non-cash and not redeemable for money.","الأرصدة غير نقدية ولا يمكن صرفها كأموال فعلية."]
    };

    let language = "en";

    try {
        language = localStorage.getItem("veltoraLanguage") === "ar"
            ? "ar" : "en";
    } catch {}

    function apply() {
        document.documentElement.lang = language;
        document.documentElement.dir =
            language === "ar" ? "rtl" : "ltr";

        document.querySelectorAll("[data-t]").forEach(el => {
            const value = dictionary[el.dataset.t];

            if (value) {
                el.textContent = value[language === "ar" ? 1 : 0];
            }
        });

        const button = document.getElementById("languageButton");

        button.textContent = language === "ar"
            ? "English" : "العربية";

        try {
            localStorage.setItem("veltoraLanguage",language);
        } catch {}
    }

    document.getElementById("languageButton")
        .addEventListener("click",() => {
            language = language === "ar" ? "en" : "ar";
            apply();
        });

    apply();

    const current = location.pathname.split("/").pop();

    document.querySelectorAll(".member-sidebar a")
        .forEach(link => {
            if (link.getAttribute("href") === current) {
                link.classList.add("active");
            }
        });

    const canvas = document.getElementById("memberChart");

    if (!canvas) return;

    const ctx = canvas.getContext("2d");

    let values = Array.from({length:50},(_,i) =>
        100 + i * .3 + Math.sin(i * .6) * 8
    );

    function draw() {
        const w = canvas.clientWidth;
        const h = canvas.clientHeight;

        if (!w || !h) return;

        canvas.width = w;
        canvas.height = h;

        ctx.clearRect(0,0,w,h);

        ctx.strokeStyle = "#D4AF3720";

        for (let i=1;i<6;i++) {
            ctx.beginPath();
            ctx.moveTo(0,h*i/6);
            ctx.lineTo(w,h*i/6);
            ctx.stroke();
        }

        ctx.beginPath();
        ctx.strokeStyle = "#D4AF37";
        ctx.lineWidth = 2.5;
        ctx.shadowColor = "#D4AF37";
        ctx.shadowBlur = 12;

        values.forEach((value,i) => {
            const x = i*w/(values.length-1);
            const y = h-20-(value-75)*h/70;

            if(i===0) ctx.moveTo(x,y);
            else ctx.lineTo(x,y);
        });

        ctx.stroke();
        ctx.shadowBlur = 0;
    }

    draw();
    window.addEventListener("resize",draw);

    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setInterval(() => {
            if(document.hidden) return;

            const last = values[values.length-1];

            values.push(
                Math.max(85,Math.min(135,last+(Math.random()-.5)*5))
            );

            values.shift();
            draw();
        },1800);
    }
})();



;(() => {
    if(!location.pathname.endsWith("/dashboard.html")) return;

    async function loadMemberName(){
        try{
            const response = await fetch("/api/auth/me",{
                cache:"no-store",
                credentials:"same-origin"
            });

            if(!response.ok) return;

            const data = await response.json();
            const name = data.user?.full_name;

            if(!name) return;

            const banner = document.querySelector(".member-banner");

            if(!banner) return;

            const title = document.createElement("h2");

            title.id = "memberPersonalWelcome";
            title.style.color = "#D4AF37";
            title.style.fontSize = "26px";
            title.style.marginTop = "12px";

            function render(){
                title.textContent =
                    (document.documentElement.lang === "ar"
                    ? "\u0645\u0631\u062d\u0628\u0627\u064b\u060c "
                    : "Welcome, ") + name;
            }

            banner.appendChild(title);

            new MutationObserver(render).observe(
                document.documentElement,
                {attributes:true,attributeFilter:["lang"]}
            );

            render();

        }catch(error){}
    }

    loadMemberName();
})();

(() => {
    const el = document.getElementById("investmentSlogan");
    if (!el) return;

    function update() {
        el.textContent = document.documentElement.lang === "ar"
            ? "الاستثمار العقاري والتمويل الإسلامي"
            : "Real Estate & Islamic Finance";
    }

    update();

    new MutationObserver(update).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );
})();
