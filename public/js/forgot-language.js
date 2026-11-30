(() => {
    const translations = {
        en: {
            home: "Home",
            title: "Reset Password",
            description: "Enter your phone number or email address.",
            contact: "Phone Number or Email",
            submit: "Reset Password",
            login: "Back to Login"
        },
        ar: {
            home: "الرئيسية",
            title: "استعادة كلمة المرور",
            description: "أدخل رقم هاتفك أو بريدك الإلكتروني.",
            contact: "رقم الهاتف أو البريد الإلكتروني",
            submit: "استعادة كلمة المرور",
            login: "العودة لتسجيل الدخول"
        }
    };

    function apply(language) {
        language = language === "ar" ? "ar" : "en";

        try {
            localStorage.setItem("veltoraLanguage", language);
        } catch {}

        document.documentElement.lang = language;
        document.documentElement.dir =
            language === "ar" ? "rtl" : "ltr";

        document.querySelectorAll("[data-i18n]").forEach(el => {
            const value = translations[language][el.dataset.i18n];
            if (value) el.textContent = value;
        });

        document.title = translations[language].title + " | VELTORA";

        document.getElementById("languageButton").textContent =
            language === "ar" ? "English" : "العربية";
    }

    document.getElementById("languageButton").addEventListener(
        "click", () => apply(
            document.documentElement.lang === "ar" ? "en" : "ar"
        )
    );

    let saved = "en";

    try {
        saved = localStorage.getItem("veltoraLanguage") || "en";
    } catch {}

    apply(saved);
})();
