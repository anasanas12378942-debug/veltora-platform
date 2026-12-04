(() => {
    const root = document.getElementById("veltoraFinanceOperations");
    if(!root) return;

    const admin = root.dataset.admin === "true";
    const base = admin
        ? "/api/admin/management/finance"
        : "/api/wallet";

    const status = root.querySelector("[data-status]");
    const rows = root.querySelector("[data-rows]");
    const form = root.querySelector("form");

    let busy = false;
    let feeBps = null;
    let pendingOperation = null;
    let pendingWithdrawal = false;
    let withdrawableCents = 0n;
    let walletLoaded = false;
    let agePolicy = null;
    let syncForm = () => {};

    const ageStatus = root.ownerDocument.getElementById("withdrawalAgeStatus");
    const arabic = () => document.documentElement.lang === "ar";
    function ageMessage() {
        if(!agePolicy || typeof agePolicy.withdrawalAgeEligible !== "boolean") {
            return arabic() ? "تعذر التحقق من أهلية السحب أو ما زال التحقق جارياً." : "Checking withdrawal eligibility or temporarily unavailable.";
        }
        if(agePolicy.withdrawalAgeEligible) {
            return arabic() ? "اكتملت مدة التسجيل (25 يوماً). يخضع الطلب للرصيد والشروط الأخرى." : "25-day registration period completed. Balance and other conditions still apply.";
        }
        const date = new Date(agePolicy.withdrawalAvailableAt);
        const when = Number.isNaN(date.getTime()) ? "" : date.toLocaleString(arabic()?"ar-SY":"en-GB",{timeZone:"Asia/Damascus"});
        return arabic() ? "يمكن تقديم طلب السحب بعد 25 يوماً من التسجيل. الموعد: " + when : "Withdrawal requests open 25 days after registration: " + when;
    }
    function showAge() { if(ageStatus) ageStatus.textContent = ageMessage(); }


    async function refreshWithdrawalBalance() {
        if(admin) return;

        walletLoaded = false;

        agePolicy = null;
        const [data, eligibility] = await Promise.all([api("/overview"),api("/financial-policy")]);
        agePolicy = eligibility.policy;
        showAge();

        const available = BigInt(data.balance.available_cents);

        withdrawableCents = available > 50000n
            ? available - 50000n
            : 0n;

        walletLoaded = true;
    }

    function money(value) {
        const n = BigInt(value || "0");
        const a = n < 0n ? -n : n;
        return (n < 0n ? "-" : "") +
            "$"+(a/100n)+"."+
            String(a%100n).padStart(2,"0");
    }

    function cents(value) {
        if(!/^\d{1,7}(\.\d{1,2})?$/.test(value)) {
            throw new Error("Invalid amount");
        }

        const [whole,fraction=""] = value.split(".");
        return BigInt(whole)*100n +
            BigInt(fraction.padEnd(2,"0"));
    }

    async function api(path,body) {
        const options = {
            credentials:"same-origin",
            cache:"no-store"
        };

        if(body !== undefined) {
            options.method = "POST";
            options.headers = {"Content-Type":"application/json"};
            options.body = JSON.stringify(body);
        }

        const response = await fetch(base+path,options);
        const data = await response.json();

        if(!response.ok || data.success === false) {
            throw new Error("Request failed / تعذر تنفيذ الطلب");
        }

        return data;
    }

    function line(card,text) {
        const p = document.createElement("p");
        p.textContent = text;
        card.appendChild(p);
    }

    function button(card,title,action) {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = title;
        b.onclick = () => run(action);
        card.appendChild(b);
    }

    async function refresh() {
        const data = await api("/requests");

        const items = Array.isArray(data)
            ? data
            : data.requests || data.rows;

        if(!Array.isArray(items)) {
            throw new Error("Unsupported requests response");
        }

        pendingWithdrawal = items.some(item =>
            (item.request_type || item.type) === "withdrawal" &&
            ["pending","approved"].includes(item.status)
        );

        await refreshWithdrawalBalance();

        rows.replaceChildren();

        for(const item of items) {
            const id = item.request_id || item.id;
            const type = item.request_type || item.type;

            const card = document.createElement("div");
            card.className = "vfo-card";

            line(card,
                type === "deposit"
                    ? "Deposit / إيداع"
                    : "Withdrawal / سحب"
            );

            line(card,money(item.amount_cents));

            if(admin && type==="withdrawal"){
                line(card,"مبلغ السحب: "+money(item.amount_cents));
                line(card,"عمولة السحب: "+money(item.fee_cents));

                const net = document.createElement("h3");
                net.textContent =
                    "صافي المبلغ: "+money(item.net_cents);

                net.style.color = "#22c55e";
                net.style.fontWeight = "bold";

                card.appendChild(net);

                line(card,item.has_barcode
                    ? "باركود شام كاش مرفق"
                    : "الباركود غير مرفق"
                );
            }

            line(card,"Status / الحالة: "+item.status);
            line(card,String(item.created_at || ""));

            if(admin) {
                line(card,"اسم العضو: "+String(item.full_name || "اسم غير مسجل"));
            }


            if(admin && type==="withdrawal" &&
               ["pending","approved"].includes(item.status)){

                button(card,"عرض باركود شام كاش",async()=>{

                    const response = await fetch(
                        base+"/requests/"+encodeURIComponent(id)+"/barcode",
                        {
                            credentials:"same-origin",
                            cache:"no-store"
                        }
                    );

                    if(!response.ok){
                        throw new Error("تعذر تحميل الباركود");
                    }

                    const blob = await response.blob();

                    if(!["image/jpeg","image/png","image/webp"]
                        .includes(blob.type)){
                        throw new Error("Invalid image");
                    }

                    const url = URL.createObjectURL(blob);

                    const dialog = document.createElement("dialog");

                    dialog.style.width = "90%";
                    dialog.style.maxWidth = "600px";
                    dialog.style.borderRadius = "20px";
                    dialog.style.padding = "20px";
                    dialog.style.textAlign = "center";

                    const title = document.createElement("h3");
                    title.textContent = "باركود شام كاش";

                    const image = document.createElement("img");
                    image.src = url;
                    image.style.width = "100%";
                    image.style.maxHeight = "65vh";
                    image.style.objectFit = "contain";

                    const close = document.createElement("button");
                    close.textContent = "إغلاق";
                    close.type = "button";
                    close.onclick = ()=>dialog.close();

                    dialog.append(title,image,close);

                    dialog.addEventListener("close",()=>{
                        URL.revokeObjectURL(url);
                        dialog.remove();
                    },{once:true});

                    document.body.appendChild(dialog);
                    dialog.showModal();
                });
            }


            if(admin && type==="withdrawal" &&
               item.has_barcode &&
               ["pending","approved"].includes(item.status)){

                button(card,"تأكيد تسوية السحب",async()=>{

                    if(!confirm(
                        "تأكيد التسوية الاختبارية بقيمة "+
                        money(item.net_cents)+"؟"
                    )) return;

                    await api("/requests/withdrawal/complete",{
                        requestId:id,
                        confirmed:true
                    });

                    await refresh();
                });
            }

            if(item.status === "pending") {

                if(admin) {
                    for(const decision of (type==="withdrawal" ? ["rejected"] : ["approved","rejected"])) {

                        button(card,
                            decision === "approved"
                                ? "موافقة اختبارية"
                                : "رفض الطلب",
                            async() => {

                                const note = prompt("ملاحظة المراجعة");
                                if(!note || note.trim().length<3) return;

                                let reference;

                                if(type === "deposit" &&
                                    decision === "approved") {
                                    reference = prompt("مرجع اختباري يبدأ بـ TEST-");
                                    if(!reference) return;
                                }

                                if(!confirm("تأكيد مراجعة الطلب؟")) return;

                                await api("/requests/review",{
                                    type,
                                    requestId:id,
                                    decision,
                                    note,
                                    reference
                                });

                                await refresh();
                            }
                        );
                    }
                } else {
                    button(card,"Cancel / إلغاء",async() => {
                        if(!confirm("Cancel request / إلغاء الطلب؟")) return;

                        await api("/requests/cancel",{
                            type,requestId:id
                        });

                        await refresh();
                    });
                }
            }

            if(admin && type!=="withdrawal" && item.status === "approved") {
                button(card,"تنفيذ التسوية الاختبارية",async() => {

                    const reference = prompt(
                        "أدخل مرجع التسوية الاختباري TEST-"
                    );

                    if(!reference) return;

                    if(!/^TEST-[A-Za-z0-9_-]{6,190}$/.test(reference)) {
                        throw new Error("مرجع اختباري غير صالح");
                    }

                    if(!confirm("تأكيد تسجيل القيد الاختباري؟")) return;

                    await api("/requests/settle",{
                        requestId:id,
                        reference
                    });

                    await refresh();
                });
            }

            if(item.status === "settled") {
                line(card,"Test settlement completed / تمت التسوية الاختبارية");
            }

            rows.appendChild(card);
        }

        if(!items.length) {
            rows.textContent = "No requests / لا توجد طلبات";
        }
    }

    async function run(action) {
        if(busy) return;
        busy = true;

        root.querySelectorAll("button").forEach(
            b => b.disabled = true
        );

        status.textContent = "Processing / جاري التنفيذ";

        try {
            await action();
            status.textContent = "Updated / تم التحديث";
        } catch(e) {
            status.textContent = e.message;
        } finally {
            busy = false;

            root.querySelectorAll("button").forEach(
                b => b.disabled = false
            );
            syncForm();
        }
    }

    if(form) {
        const amount = form.querySelector("[name=amount]");
        const type = form.querySelector("[name=type]");
        const estimate = root.querySelector("[data-estimate]");

        const barcodeBox = document.createElement("div");
        barcodeBox.style.margin = "16px 0";
        barcodeBox.hidden = true;

        const barcodeLabel = document.createElement("label");
        barcodeLabel.textContent =
            "Sham Cash QR / باركود شام كاش";

        const barcode = document.createElement("input");

        barcode.type = "file";
        barcode.id = "shamCashBarcode";
        barcode.name = "barcode";
        barcode.accept = "image/jpeg,image/png,image/webp";
        barcode.style.display = "block";
        barcode.style.width = "100%";
        barcode.style.marginTop = "10px";

        const hint = document.createElement("small");
        hint.textContent =
            "أرفق صورة باركود حسابك على شام كاش - 2 MB";

        barcodeLabel.appendChild(barcode);
        barcodeBox.append(barcodeLabel,hint);
        form.prepend(barcodeBox);


        const shortcut = document.getElementById("withdrawalShortcut");
        const submit = form.querySelector('[type="submit"]');
        function openWithdrawal() {
            type.value = "withdrawal";
            updateEstimate();
            root.scrollIntoView({block:"start",behavior:"smooth"});
            amount.focus({preventScroll:true});
        }
        if(shortcut) shortcut.addEventListener("click",openWithdrawal);
        if(location.hash === "#veltoraFinanceOperations") type.value="withdrawal";
        new MutationObserver(()=>{showAge();updateEstimate();}).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
        syncForm = () => {showAge();updateEstimate();};
        function updateEstimate() {

            const withdrawal = type.value === "withdrawal";

            barcodeBox.hidden = !withdrawal;
            barcode.required = withdrawal;
            barcode.disabled = !withdrawal;


            amount.min = withdrawal ? "50" : "1";
            amount.max = withdrawal ? "500" : "1000000";

            const ageBlocked = withdrawal && agePolicy?.withdrawalAgeEligible !== true;
            if(submit) submit.disabled = busy || ageBlocked;
            if(ageBlocked) {
                estimate.textContent = ageMessage();
                return;
            }
            if(withdrawal && pendingWithdrawal) {
                estimate.textContent =
                    "An unresolved withdrawal request already exists. / لديك طلب سحب قيد المعالجة.";
                return;
            }
            try {
                const value = cents(amount.value);

                if(type.value === "withdrawal") {
                    if(feeBps === null) {
                        estimate.textContent = "Fee unavailable";
                        return;
                    }

                    const fee = (value*feeBps+5000n)/10000n;

                    estimate.textContent =
                        "Fee / الرسوم: "+money(fee)+
                        " | Net / الصافي: "+money(value-fee);
                } else {
                    estimate.textContent = money(value);
                }
            } catch {
                estimate.textContent = "";
            }
        }

        amount.addEventListener("input",updateEstimate);
        type.addEventListener("change",updateEstimate);
        updateEstimate();

        form.addEventListener("submit",event => {
            event.preventDefault();

            run(async() => {
                const value = cents(amount.value);

                if(type.value === "withdrawal") {

                    if(value < 5000n || value > 50000n) {
                        throw new Error(
                            "Withdrawal amount must be between $50 and $500. / مبلغ السحب يجب أن يكون بين 50 و500 دولار."
                        );
                    }

                    await refreshWithdrawalBalance();

                    if(agePolicy?.withdrawalAgeEligible !== true) {
                        throw new Error(ageMessage());
                    }
                    if(!walletLoaded) {
                        throw new Error("Balance unavailable. / تعذر تحميل الرصيد.");
                    }

                    if(pendingWithdrawal) {
                        throw new Error(
                            "An unresolved withdrawal request already exists. / لديك طلب سحب قيد المعالجة."
                        );
                    }

                    if(value > withdrawableCents) {
                        throw new Error(
                            "Insufficient withdrawable balance / الرصيد غير كافٍ للسحب. المتاح: "+
                            money(withdrawableCents)
                        );
                    }
                }

                if(value<100n || value>100000000n) {
                    throw new Error("Amount outside permitted range");
                }

                let key = type.value+":"+value;
                let image = null;

                if(type.value==="withdrawal"){
                    image = barcode.files[0];

                    if(!image){
                        throw new Error(
                            "يرجى إرفاق باركود شام كاش"
                        );
                    }

                    if(image.size>2097152 ||
                       !["image/jpeg","image/png","image/webp"]
                         .includes(image.type)){
                        throw new Error(
                            "صورة غير صالحة أو أكبر من 2 MB"
                        );
                    }

                    const hash = await crypto.subtle.digest(
                        "SHA-256",await image.arrayBuffer()
                    );

                    key += ":" + Array.from(new Uint8Array(hash))
                        .map(n=>n.toString(16).padStart(2,"0"))
                        .join("");
                }


                if(!pendingOperation || pendingOperation.key !== key) {
                    pendingOperation = {
                        key,
                        id:crypto.randomUUID()
                    };
                }

                if(image){
                    const body = new FormData();

                    body.append("barcode",image);
                    body.append("amountCents",value.toString());
                    body.append("operationId",pendingOperation.id);

                    const response = await fetch(
                        base+"/requests/withdrawal",
                        {
                            method:"POST",
                            credentials:"same-origin",
                            cache:"no-store",
                            body
                        }
                    );

                    const result = await response.json();

                    if(!response.ok || !result.success){
                        throw new Error("تعذر إرسال طلب السحب");
                    }
                } else {
                    await api("/requests/create",{
                        type:type.value,
                        amountCents:value.toString(),
                        operationId:pendingOperation.id
                    });
                }

                pendingOperation = null;
                form.reset();
                updateEstimate();
                await refresh();
            });
        });

        run(async() => {
            const data = await api("/financial-policy");
            feeBps = BigInt(data.policy.withdrawalFeeBps);
            await refresh();
        });

    } else {
        run(refresh);
    }

    root.querySelector("[data-refresh]").onclick =
        () => run(refresh);

})();