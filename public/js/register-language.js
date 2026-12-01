(() => {
  const translations = {
    en: {
      fullName: "Full Name",
      home: "Home",
      title: "Create a New Account",
      description: "Enter your details to create your VELTORA account.",
      method: "Registration Method",
      phone: "Phone Number",
      email: "Email Address",
      identity: "Identity Document Image",
      identityHelp: "Upload a clear identity document image in JPG, PNG or WEBP format, up to 2 MB.",
      inviteCode: "Invitation Code",
      password: "Password",
      confirmPassword: "Confirm Password",
      agree: "I agree to the",
      terms: "Terms & Conditions",
      privacy: "Privacy Policy",
      submit: "Create Account",
      hasAccount: "Already have an account?",
      login: "Login",
      faq: "Frequently Asked Questions",
      about: "About Us",
      support: "Contact Us",
      phonePlaceholder: "00963912345678",
      emailPlaceholder: "Enter your email address"
    },

    ar: {
      fullName: "الاسم الكامل",
      home: "الرئيسية",
      title: "إنشاء حساب جديد",
      description: "أدخل بياناتك لإنشاء حسابك في منصة VELTORA",
      method: "طريقة التسجيل",
      phone: "رقم الهاتف",
      email: "البريد الإلكتروني",
      identity: "صورة الهوية الشخصية",
      identityHelp: "أرفق صورة واضحة للهوية بصيغة JPG أو PNG أو WEBP، وبحجم لا يتجاوز 2 ميغابايت.",
      inviteCode: "رمز الدعوة",
      password: "كلمة المرور",
      confirmPassword: "تأكيد كلمة المرور",
      agree: "أوافق على",
      terms: "الشروط والأحكام",
      privacy: "سياسة الخصوصية",
      submit: "إنشاء الحساب",
      hasAccount: "لديك حساب بالفعل؟",
      login: "تسجيل الدخول",
      faq: "الأسئلة الشائعة",
      about: "من نحن",
      support: "تواصل معنا",
      phonePlaceholder: "00963912345678",
      emailPlaceholder: "أدخل بريدك الإلكتروني"
    }
  };

  function updateContactLanguage() {
    const language = document.documentElement.lang === "ar" ? "ar" : "en";
    const t = translations[language];

    const method = document.getElementById("method");
    const contact = document.getElementById("contact");
    const label = document.getElementById("contactLabel");

    if (!method || !contact || !label) return;

    const isPhone = method.value === "phone";

    label.textContent = isPhone ? t.phone : t.email;
    contact.placeholder = isPhone
      ? t.phonePlaceholder
      : t.emailPlaceholder;
  }

  function setLanguage(language) {
    language = language === "ar" ? "ar" : "en";

    localStorage.setItem("veltoraLanguage", language);

    document.documentElement.lang = language;
    document.documentElement.dir =
      language === "ar" ? "rtl" : "ltr";

    document.title = language === "ar"
      ? "إنشاء حساب | VELTORA"
      : "Create Account | VELTORA";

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

    const captcha = document.getElementById("captchaQuestion");

    if (captcha && !/\d/.test(captcha.textContent)) {
      captcha.textContent = language === "ar"
        ? "سؤال التحقق"
        : "Verification Question";
    }

    updateContactLanguage();
  }

  const button = document.getElementById("languageButton");

  if (button) {
    button.addEventListener("click", () => {
      setLanguage(
        document.documentElement.lang === "ar" ? "en" : "ar"
      );
    });
  }

  document.getElementById("method")?.addEventListener(
    "change", updateContactLanguage
  );

  setLanguage(localStorage.getItem("veltoraLanguage") || "en");
})();
