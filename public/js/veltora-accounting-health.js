(() => {
    const root = document.getElementById("veltoraAccountingHealth");
    if(!root) return;

    const output = root.querySelector("pre");
    const button = root.querySelector("button");

    button.onclick = async() => {
        button.disabled = true;
        output.textContent = "جاري الفحص...";

        try {
            const response = await fetch(
                "/api/admin/management/finance/accounting-health",
                {
                    credentials:"same-origin",
                    cache:"no-store"
                }
            );

            const data = await response.json();

            if(!response.ok || !data.success) {
                throw new Error("تعذر إجراء الفحص");
            }

            output.textContent = JSON.stringify(
                data.health,null,2
            );

        } catch(e) {
            output.textContent = e.message;
        } finally {
            button.disabled = false;
        }
    };
})();