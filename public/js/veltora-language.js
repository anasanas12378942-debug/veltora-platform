(() => {
    "use strict";

    const translations = {"Login":"تسجيل الدخول","Create Account":"إنشاء حساب",
        "Home": "الرئيسية",
        "About": "من نحن",
        "Projects": "المشاريع",
        "Contact": "تواصل معنا",
        "Markets": "الأسواق",
        "Platform Access": "الدخول إلى المنصة",
        "ARCHITECTURE · VISION · VALUE": "العمارة · الرؤية · القيمة",
        "Building Value.": "نبني القيمة.",
        "Shaping Tomorrow.": "ونصنع المستقبل.",
        "Explore a new digital experience for real estate projects, architectural vision and transparent project information.": "اكتشف تجربة رقمية جديدة للمشاريع العقارية والرؤية المعمارية ومعلومات المشاريع بشفافية.",
        "Explore Projects": "استكشف المشاريع",
        "Discover VELTORA": "اكتشف VELTORA",
        "GLOBAL MARKET EXPERIENCE": "تجربة الأسواق العالمية",
        "Market Intelligence": "مركز الأسواق المالية",
        "MARKET SIMULATION": "محاكاة الأسواق",
        "Illustrative market data for demonstration. Not live prices or actual trading activity.": "بيانات سوق توضيحية للمحاكاة وليست أسعارا مباشرة أو عمليات تداول فعلية.",
        "THE VELTORA VISION": "رؤية VELTORA",
        "Designed for the Future": "مصممة للمستقبل",
        "Real Estate": "العقارات",
        "Discover architectural concepts and project information.": "اكتشف المفاهيم المعمارية ومعلومات المشاريع.",
        "Digital Experience": "التجربة الرقمية",
        "A modern interface designed for clarity and accessibility.": "واجهة عصرية مصممة للوضوح وسهولة الاستخدام.",
        "Transparency": "الشفافية",
        "Clear project documentation and development updates.": "توثيق واضح للمشاريع ومستجدات التطوير.",
        "REAL ESTATE PORTFOLIO": "المحفظة العقارية",
        "Our Projects": "مشاريعنا",
        "Project Showcase": "معرض المشاريع",
        "Verified project information will appear here when available.": "ستظهر هنا معلومات المشاريع الموثقة عند توفرها.",
        "Coming Soon": "قريبا",
        "Building Value. Shaping Tomorrow.": "نبني القيمة ونصنع المستقبل.",
        "Real financial services are currently unavailable.": "الخدمات المالية الحقيقية غير متاحة حالياً.",
        "Illustrative architectural photography.": "صور معمارية توضيحية."
    };

    const reverse = Object.fromEntries(
        Object.entries(translations).map(
            ([en, ar]) => [ar, en]
        )
    );

    const button = document.getElementById("languageButton");

    function setLanguage(language) {
        language = language === "ar" ? "ar" : "en";

        try {
            localStorage.setItem("veltoraLanguage", language);
        } catch {}

        document.documentElement.lang = language;
        document.documentElement.dir =
            language === "ar" ? "rtl" : "ltr";

        document.title = language === "ar"
            ? "VELTORA | نبني القيمة"
            : "VELTORA | Building Value";

        const dictionary =
            language === "ar" ? translations : reverse;

        const walker = document.createTreeWalker(
            document.body,
            NodeFilter.SHOW_TEXT
        );

        let node;

        while ((node = walker.nextNode())) {
            const parent = node.parentElement;

            if (!parent || parent.closest(
                "script,style,input,textarea,#languageButton"
            )) continue;

            const original = node.nodeValue;

            const normalized =
                original.trim().replace(/\s+/g, " ");

            if (Object.prototype.hasOwnProperty.call(
                dictionary, normalized
            )) {
                node.nodeValue = original.replace(
                    original.trim(),
                    dictionary[normalized]
                );
            }
        }

        if (button) {
            button.textContent =
                language === "ar" ? "English" : "العربية";

            button.setAttribute(
                "aria-label",
                language === "ar"
                    ? "Switch to English"
                    : "التبديل إلى العربية"
            );
        }
    }

    if (button) {
        button.addEventListener("click", () => {
            setLanguage(
                document.documentElement.lang === "ar"
                    ? "en"
                    : "ar"
            );
        });
    }

    let saved = "en";

    try {
        saved = localStorage.getItem("veltoraLanguage") || "en";
    } catch {}

    setLanguage(saved);
})();

