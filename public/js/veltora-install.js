
(() => {
    "use strict";

    let installPrompt = null;

    window.addEventListener("beforeinstallprompt", event => {
        event.preventDefault();
        installPrompt = event;
    });

    function init() {

        if (
            window.matchMedia("(display-mode: standalone)").matches ||
            navigator.standalone === true
        ) return;

        const box = document.createElement("section");
        box.id = "veltoraInstall";

        const button = document.createElement("button");
        button.type = "button";
        button.id = "veltoraInstallButton";

        const icon = document.createElement("img");
        icon.src = "/images/veltora/app/icon-192.png";
        icon.alt = "";

        const label = document.createElement("span");

        const help = document.createElement("p");
        help.hidden = true;
        help.setAttribute("role", "status");

        button.append(icon, label);
        box.append(button, help);
        document.body.append(box);

        const ar = () =>
            document.documentElement.lang === "ar";

        function translate() {
            label.textContent = ar()
                ? "تثبيت تطبيق VELTORA"
                : "Install VELTORA App";
        }

        translate();

        new MutationObserver(translate).observe(
            document.documentElement,
            {attributes:true, attributeFilter:["lang"]}
        );

        button.addEventListener("click", async () => {

            if (installPrompt) {

                try {
                    const prompt = installPrompt;
                    installPrompt = null;

                    await prompt.prompt();

                    const result = await prompt.userChoice;

                    if (result.outcome === "accepted") {
                        box.remove();
                    }

                    return;
                } catch {}
            }

            const ios =
                /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
                (navigator.platform === "MacIntel" &&
                 navigator.maxTouchPoints > 1);

            help.hidden = !help.hidden;

            help.textContent = ios
                ? (ar()
                    ? "افتح الموقع في Safari، واضغط مشاركة ثم إضافة إلى الشاشة الرئيسية."
                    : "Open in Safari, tap Share, then Add to Home Screen.")
                : (ar()
                    ? "افتح قائمة المتصفح واختر تثبيت التطبيق أو إضافة إلى الشاشة الرئيسية."
                    : "Open your browser menu and select Install App or Add to Home Screen.");
        });

        window.addEventListener("appinstalled", () => {
            box.remove();
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();
