(() => {

    const base = "/api/admin/management";

    async function post(url,data) {
    if(url==="/identity/review" &&
       data.decision==="approved"){

        if(!confirm("هل راجعت الهوية وأكدت تسجيل دفعة الاشتراك التجريبية بقيمة 500 دولار؟")){
            return;
        }

        data.paymentConfirmed=true;
    }


        const response = await fetch(base+url,{
            method:"POST",
            credentials:"same-origin",
            headers:{"Content-Type":"application/json"},
            body:JSON.stringify(data)
        });

        if (!response.ok) {
            throw new Error("ACTION FAILED");
        }

        location.reload();
    }

    function button(text,action) {

        const element = document.createElement("button");

        element.textContent = text;
        element.style.margin = "4px";

        element.onclick = async () => {

            element.disabled = true;

            try {
                await action();
            } catch {
                alert("تعذر تنفيذ العملية. حدث البيانات وحاول مجدداً.");
            } finally {
                element.disabled = false;
            }
        };

        return element;
    }

    async function review(member) {

        const response = await fetch(
            base+"/identity/"+member.id,
            {cache:"no-store"}
        );

        if (!response.ok) {
            throw new Error("DOCUMENT UNAVAILABLE");
        }

        const documentId = response.headers.get("X-Document-Id");

        if (!documentId) {
            throw new Error("DOCUMENT UNAVAILABLE");
        }

        const url = URL.createObjectURL(await response.blob());

        const dialog = document.createElement("dialog");

        dialog.style.cssText =
            "background:#15171c;color:white;border:1px solid #d4af37;max-width:90vw;border-radius:15px;padding:20px";

        const title = document.createElement("h2");
        title.textContent = "مراجعة وثيقة الهوية التجريبية";

        const image = document.createElement("img");

        image.src = url;
        image.style.cssText =
            "display:block;max-width:100%;max-height:65vh;margin:auto";

        dialog.append(title,image);

        for (const [label,decision] of [
            ["قبول الهوية","approved"],
            ["رفض الهوية","rejected"]
        ]) {

            dialog.append(button(label,async()=>{

                if (!confirm("تأكيد قرار مراجعة الهوية؟")) return;

                await post("/identity/review",{
                    memberId:member.id,
                    documentId,
                    decision
                });
            }));
        }

        dialog.append(button("إغلاق",()=>dialog.close()));

        dialog.addEventListener("close",()=>{

            URL.revokeObjectURL(url);
            dialog.remove();

        },{once:true});

        document.body.append(dialog);
        dialog.showModal();
    }

    window.veltoraAdminActions = function(cell,member) {

        if (
            member.status === "pending" &&
            member.identity_status === "pending" &&
            member.document_submitted
        ) {
            cell.append(button("مراجعة الهوية",()=>review(member)));
        }


        if (
            member.status === "approved" &&
            member.identity_status === "approved"
        ) {
            const info = document.createElement("span");
            info.textContent = "بانتظار اعتماد الاشتراك";
            cell.append(info);
            return;
        }

        const transitions = {
            pending:["approved","قبول العضوية"],
            approved:["active","تفعيل الحساب"],
            active:["suspended","تعليق الحساب"],
            suspended:["active","إعادة التنشيط"]
        };

        const transition = transitions[member.status];

        if (!transition) return;

        if (
            ["pending","approved","suspended"].includes(member.status) &&
            member.identity_status !== "approved"
        ) return;

        cell.append(button(transition[1],async()=>{

            const reason = prompt("أدخل سبب العملية الإدارية");

            if (!reason || reason.trim().length<3) return;

            await post("/members/status",{
                memberId:member.id,
                expectedStatus:member.status,
                newStatus:transition[0],
                reason:reason.trim()
            });
        }));
    };

})();
