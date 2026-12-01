(() => {

    const byId = id => document.getElementById(id);
    const base = "/api/admin/management";

    let offset = 0;
    let loading = false;

    const labels = {
        pending:"قيد الانتظار",
        approved:"مقبول",
        active:"نشط",
        suspended:"معلق",
        closed:"مغلق",
        rejected:"مرفوض",
        member_registered:"تسجيل عضو",
        identity_document_submitted:"إرسال وثيقة هوية",
        super_admin_bootstrapped:"إنشاء المدير الأعلى",
        admin_mfa_enrollment_started:"إعداد المصادقة الثنائية"
    };

    function translate(value) {
        return labels[value] || value || "—";
    }

    function date(value) {
        return value
            ? new Date(value).toLocaleString("ar-SY")
            : "—";
    }

    async function request(url,options={}) {

        const response = await fetch(url,{
            ...options,
            cache:"no-store",
            credentials:"same-origin"
        });

        if (response.status === 401) {
            location.replace("/admin-login.html");
            throw new Error("SESSION EXPIRED");
        }

        if (!response.ok) {
            throw new Error("REQUEST FAILED");
        }

        return response.json();
    }

    function renderRows(target,rows,columns) {

        const body = byId(target);
        body.replaceChildren();

        if (!rows.length) {

            const row = body.insertRow();
            const cell = row.insertCell();

            cell.colSpan = columns;
            cell.textContent = "لا توجد بيانات";

            return;
        }

        for (const values of rows) {

            const row = body.insertRow();

            for (const value of values) {
                row.insertCell().textContent = String(value ?? "—");
            }
        }
    }

    async function load() {

        if (loading) return;

        loading = true;
        byId("refresh").disabled = true;
        byId("previous").disabled = true;
        byId("next").disabled = true;

        try {

            const [overview,members,events] = await Promise.all([
                request(base+"/overview"),
                request(base+"/members?offset="+offset),
                request(base+"/events")
            ]);

            for (const key of [
                "total","active","pending",
                "identity_pending","suspended","approved"
            ]) {
                byId(key).textContent =
                    overview.statistics[key] ?? "0";
            }

            renderRows(
                "members",
                members.members.map(member => [
                    member.full_name || "اسم غير مسجل",
                    translate(member.status),
                    translate(member.identity_status),
                    member.document_submitted ? "مرفقة" : "غير مرفقة",
                    date(member.created_at)
                ]),
                6
            );

            members.members.forEach((member,index)=>{
                const row = byId("members").rows[index];
                window.veltoraAdminActions(row.insertCell(),member);
            });

            renderRows(
                "events",
                events.events.map(event => [
                    translate(event.action),
                    event.entity_type,
                    date(event.created_at)
                ]),
                3
            );

            byId("page").textContent = String(offset/100+1);
            byId("previous").disabled = offset === 0;
            byId("next").disabled = members.members.length < 100;

            byId("message").textContent =
                "تم تحديث بيانات المنصة بنجاح";

        } catch {

            byId("message").textContent =
                "تعذر تحميل البيانات أو انتهت الجلسة";

        } finally {

            loading = false;
            byId("refresh").disabled = false;
        }
    }

    byId("refresh").onclick = load;

    byId("previous").onclick = () => {
        if (loading) return;
        offset = Math.max(0,offset-100);
        load();
    };

    byId("next").onclick = () => {
        if (loading) return;
        offset += 100;
        load();
    };

    byId("logout").onclick = async () => {

        try {

            await request("/api/admin/auth/logout",{
                method:"POST",
                headers:{"Content-Type":"application/json"},
                body:"{}"
            });

            location.replace("/admin-login.html");

        } catch {

            byId("message").textContent =
                "تعذر تسجيل الخروج";
        }
    };

    load();

})();
