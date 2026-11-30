(() => {
  const translations = {
    en: {
      home: "Home",
      welcome: "Welcome Back",
      description: "Sign in to access your account.",
      contact: "Phone Number or Email",
      password: "Password",
      login: "Login",
      forgotPassword: "Forgot your password?",
      noAccount: "Don't have an account?",
      register: "Create an Account",
      terms: "Terms & Conditions",
      privacy: "Privacy Policy",
      faq: "Frequently Asked Questions",
      about: "About Us",
      support: "Contact Us"
    },

    ar: {
      home: "الرئيسية",
      welcome: "أهلاً بعودتك",
      description: "سجّل الدخول للوصول إلى حسابك.",
      contact: "رقم الهاتف أو البريد الإلكتروني",
      password: "كلمة المرور",
      login: "تسجيل الدخول",
      forgotPassword: "نسيت كلمة المرور؟",
      noAccount: "ليس لديك حساب؟",
      register: "إنشاء حساب جديد",
      terms: "الشروط والأحكام",
      privacy: "سياسة الخصوصية",
      faq: "الأسئلة الشائعة",
      about: "من نحن",
      support: "تواصل معنا"
    }
  };

  function setLanguage(language) {
    language = language === "ar" ? "ar" : "en";

    localStorage.setItem("veltoraLanguage", language);

    document.documentElement.lang = language;
    document.documentElement.dir =
      language === "ar" ? "rtl" : "ltr";

    document.title = language === "ar"
      ? "تسجيل الدخول | VELTORA"
      : "Login | VELTORA";

    document.querySelectorAll("[data-i18n]").forEach(element => {
      const key = element.dataset.i18n;

      if (translations[language][key]) {
        element.textContent = translations[language][key];
      }
    });

    const button = document.getElementById("languageButton");

    if (button) {
      button.textContent =
        language === "ar" ? "English" : "العربية";
    }
  }

  const button = document.getElementById("languageButton");

  if (button) {
    button.addEventListener("click", () => {
      setLanguage(
        document.documentElement.lang === "ar" ? "en" : "ar"
      );
    });
  }

  setLanguage(localStorage.getItem("veltoraLanguage") || "en");
})();
