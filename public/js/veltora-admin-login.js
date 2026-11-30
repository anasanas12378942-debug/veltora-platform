(() => {

    const form = document.getElementById("adminLogin");
    const message = document.getElementById("message");
    const button = document.getElementById("submitButton");
    const logout = document.getElementById("logoutButton");
    const password = document.getElementById("password");

    function authenticated(role) {

        if (role === "super_admin") {
            location.replace("/api/admin/management/dashboard");
            return;
        }


        form.hidden = true;
        logout.hidden = false;

        message.textContent =
            role === "super_admin"
            ? "تم تسجيل دخول المدير الأعلى بنجاح"
            : "تم تسجيل دخول المدير بنجاح";
    }

    async function checkSession() {

        try {

            const response = await fetch(
                "/api/admin/auth/me",
                {cache:"no-store"}
            );

            if (response.ok) {

                const data = await response.json();

                authenticated(data.admin.role);
            }

        } catch {
            message.textContent = "تعذر الاتصال بالخادم";
        }
    }

    form.addEventListener("submit",async event => {

        event.preventDefault();

        button.disabled = true;

        message.textContent = "جارٍ التحقق من البيانات...";

        try {

            const response = await fetch(
                "/api/admin/auth/login",
                {
                    method:"POST",
                    headers:{
                        "Content-Type":"application/json"
                    },
                    body:JSON.stringify({
                        contact:document.getElementById("contact").value,
                        password:password.value
                    })
                }
            );

            if (response.status === 429) {

                message.textContent =
                    "محاولات كثيرة، حاول لاحقاً";

                return;
            }

            if (!response.ok) {

                message.textContent =
                    "بيانات الدخول غير صحيحة أو الخدمة غير متاحة";

                return;
            }

            const data = await response.json();

            authenticated(data.role);

        } catch {

            message.textContent = "تعذر الاتصال بالخادم";

        } finally {

            password.value = "";
            button.disabled = false;
        }
    });

    logout.addEventListener("click",async () => {

        try {

            const response = await fetch(
                "/api/admin/auth/logout",
                {
                    method:"POST",
                    headers:{
                        "Content-Type":"application/json"
                    },
                    body:"{}"
                }
            );

            if (!response.ok) {
                throw new Error("LOGOUT FAILED");
            }

            location.reload();

        } catch {

            message.textContent = "تعذر تسجيل الخروج";
        }
    });

    checkSession();

})();
