(() => {
    "use strict";

    const translations = {
        title:["Identity Verification","توثيق الهوية"],
        description:[
            "Complete your identity verification to continue.",
            "أكمل توثيق هويتك للمتابعة."
        ],
        choose:[
            "Choose identity document",
            "اختر صورة وثيقة الهوية"
        ],
        upload:["Submit document","إرسال الوثيقة"],
        refresh:["Refresh status","تحديث الحالة"],
        logout:["Sign out","تسجيل الخروج"],
        notice:[
            "Do not upload real personal documents at this stage.",
            "يرجى عدم رفع وثائق شخصية حقيقية في هذه المرحلة."
        ],
        loading:["Loading...","جارٍ التحميل..."],
        required:[
            "Identity document required.",
            "يرجى رفع وثيقة الهوية."
        ],
        pending:[
            "Your document is under review.",
            "وثيقتك قيد المراجعة من الإدارة."
        ],
        rejected:[
            "Document rejected. Please submit another image.",
            "تم رفض الوثيقة. يرجى إرسال صورة أخرى."
        ],
        approved:[
            "Identity approved. Awaiting account activation.",
            "تم قبول الهوية. بانتظار تفعيل الحساب."
        ],
        uploading:[
            "Uploading securely...",
            "جارٍ رفع الوثيقة..."
        ],
        invalid:[
            "Invalid image or file size.",
            "صيغة الصورة أو حجمها غير مقبول."
        ],
        error:[
            "Request failed. Please try again.",
            "تعذر تنفيذ الطلب. حاول مجدداً."
        ],
        limited:[
            "Too many attempts. Try again later.",
            "محاولات كثيرة. حاول لاحقاً."
        ]
    };

    const form = document.getElementById("identityForm");
    const input = document.getElementById("document");
    const status = document.getElementById("identityStatus");
    const upload = document.getElementById("uploadButton");
    const refresh = document.getElementById("refreshButton");
    const logout = document.getElementById("logoutButton");
    const languageButton = document.getElementById("languageButton");

    let language =
        localStorage.getItem("veltoraLanguage") === "ar"
        ? "ar" : "en";

    let currentMessage = "loading";
    let busy = false;

    function text(key) {
        return translations[key][language === "ar" ? 1 : 0];
    }

    function show(key) {
        currentMessage = key;
        status.textContent = text(key);
    }

    function render() {
        document.documentElement.lang = language;
        document.documentElement.dir =
            language === "ar" ? "rtl" : "ltr";

        document.querySelectorAll("[data-t]").forEach(element => {
            element.textContent = text(element.dataset.t);
        });

        languageButton.textContent =
            language === "ar" ? "English" : "العربية";

        show(currentMessage);
    }

    languageButton.addEventListener("click",() => {
        language = language === "ar" ? "en" : "ar";
        localStorage.setItem("veltoraLanguage",language);
        render();
    });

    async function loadStatus() {

        form.hidden = true;

        try {

            const memberResponse = await fetch("/api/auth/me",{
                cache:"no-store"
            });

            if (memberResponse.status === 401) {
                location.replace("/login.html");
                return;
            }

            if (!memberResponse.ok) {
                throw new Error("MEMBER STATUS FAILED");
            }

            const member = await memberResponse.json();

            if (member.user.status === "active") {
                location.replace("/dashboard.html");
                return;
            }

            const response = await fetch("/api/identity/status",{
                cache:"no-store"
            });

            if (response.status === 401) {
                location.replace("/login.html");
                return;
            }

            if (!response.ok) {
                throw new Error("STATUS FAILED");
            }

            const data = await response.json();
            const identity = data.identity;

            if (identity.identity_status === "approved") {
                show("approved");

            } else if (identity.identity_status === "rejected") {
                show("rejected");
                form.hidden = member.user.status !== "pending";

            } else if (identity.document_submitted) {
                show("pending");

            } else {
                show("required");
                form.hidden = member.user.status !== "pending";
            }

        } catch {
            show("error");
        }
    }

    form.addEventListener("submit",async event => {

        event.preventDefault();

        if (busy) return;

        const file = input.files[0];

        if (
            !file ||
            file.size > 2*1024*1024 ||
            !["image/jpeg","image/png","image/webp"].includes(file.type)
        ) {
            show("invalid");
            return;
        }

        busy = true;
        upload.disabled = true;
        refresh.disabled = true;
        logout.disabled = true;

        show("uploading");

        try {

            const data = new FormData();
            data.append("document",file);

            const response = await fetch("/api/identity/upload",{
                method:"POST",
                credentials:"same-origin",
                body:data
            });

            if (response.status === 401) {
                location.replace("/login.html");
                return;
            }

            if (response.status === 429) {
                show("limited");
                return;
            }

            if (!response.ok) {
                show("error");
                return;
            }

            form.reset();

            await loadStatus();

        } catch {
            show("error");

        } finally {
            busy = false;
            upload.disabled = false;
            refresh.disabled = false;
            logout.disabled = false;
        }
    });

    refresh.addEventListener("click",async () => {
        if (busy) return;
        busy = true;
        refresh.disabled = true;

        try {
            await loadStatus();
        } finally {
            busy = false;
            refresh.disabled = false;
        }
    });

    logout.addEventListener("click",async () => {

        if (busy) return;

        try {

            const response = await fetch("/api/auth/logout",{
                method:"POST",
                headers:{"Content-Type":"application/json"},
                body:"{}"
            });

            if (!response.ok) {
                throw new Error("LOGOUT FAILED");
            }

            location.replace("/login.html");

        } catch {
            show("error");
        }
    });

    render();
    loadStatus();

})();
