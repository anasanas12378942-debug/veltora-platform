(() => {

    const buttons = [...document.querySelectorAll("[data-slot]")];

    let slots = [];
    let busy = false;

    const ar = ()=>document.documentElement.lang==="ar";

    function render() {

        for (const button of buttons) {

            const index = Number(button.dataset.slot);
            const slot = slots.find(s=>Number(s.slot_id)===index+1);

            button.disabled =
                busy || !slot || !slot.available || slot.completed;

            button.textContent = slot?.completed
                ? (ar()?"تم الإنجاز":"Completed")
                : (ar()?"إنجاز المهمة":"Complete Task");

            const status = document.getElementById("status"+index);

            if (status) {
                status.textContent = slot?.completed
                    ? (ar()?"مكتملة":"Completed")
                    : slot?.available
                        ? (ar()?"متاحة الآن":"Available")
                        : (ar()?"غير متاحة":"Unavailable");
            }
        }

        const completed = slots.filter(s=>s.completed).length;

        const count = document.getElementById("completedTasks");
        const progress = document.getElementById("taskProgress");

        if (count) count.textContent = completed+" / 3";
        if (progress) progress.style.width = completed/3*100+"%";
    }

    async function refresh() {

        if (!buttons.length) return;

        try {

            const response = await fetch("/api/tasks/status",{
                cache:"no-store"
            });

            if (!response.ok) throw new Error();

            const data = await response.json();

            slots = data.slots;

        } catch {
            slots = [];
        }

        render();
    }

    for (const button of buttons) {

        button.onclick = async()=>{

            if (busy) return;

            const slotId = Number(button.dataset.slot)+1;

            const slot = slots.find(s=>Number(s.slot_id)===slotId);

            if (!slot?.available || slot.completed || !slot.question) return;

            const answer = prompt(
                ar()?slot.question.ar:slot.question.en
            );

            if (answer===null) return;

            busy = true;
            render();

            try {

                const response = await fetch("/api/tasks/complete",{
                    method:"POST",
                    headers:{"Content-Type":"application/json"},
                    body:JSON.stringify({slotId,answer})
                });

                if (!response.ok) {

                    alert(ar()
                        ?"الإجابة غير صحيحة أو المهمة غير متاحة"
                        :"Incorrect answer or task unavailable");

                } else {

                    alert(ar()
                        ?"تم الإنجاز وإضافة نقطة مشاركة"
                        :"Completed: 1 practice point added");
                }

            } catch {

                alert(ar()?"تعذر الاتصال":"Connection failed");

            } finally {

                busy = false;
                await refresh();
            }
        };
    }

    function countdowns() {

        const parts = Object.fromEntries(
            new Intl.DateTimeFormat("en-GB",{
                timeZone:"Asia/Damascus",
                year:"numeric",
                month:"2-digit",
                day:"2-digit",
                hour:"2-digit",
                minute:"2-digit",
                second:"2-digit",
                hourCycle:"h23"
            }).formatToParts(new Date()).map(p=>[p.type,p.value])
        );

        const seconds =
            Number(parts.hour)*3600+
            Number(parts.minute)*60+
            Number(parts.second);

        const format = value=>[
            Math.floor(value/3600),
            Math.floor(value%3600/60),
            value%60
        ].map(v=>String(v).padStart(2,"0")).join(":");

        const next = [11,17,23].find(h=>h*3600>seconds);

        const task = document.getElementById("taskCountdown");

        if (task) {

            task.textContent = format(
                next===undefined
                    ?86400-seconds+39600
                    :next*3600-seconds
            );
        }

        const weekly = document.getElementById("weeklyCountdown");

        if (weekly) {

            const day = new Date(
                parts.year+"-"+parts.month+"-"+parts.day+"T00:00:00Z"
            ).getUTCDay();

            let days = (5-day+7)%7;

            if (days===0 && seconds>0) days=7;

            weekly.textContent = format(days*86400-seconds);
        }
    }

    render();
    refresh();
    countdowns();

    setInterval(refresh,15000);
    setInterval(countdowns,1000);

    new MutationObserver(render).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

})();
