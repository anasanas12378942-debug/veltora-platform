"use strict";

function normalize(value) {
    return String(value || "")
        .toLowerCase()
        .normalize("NFKC")
        .replace(/[\u064B-\u065F\u0670\u0640]/g,"")
        .replace(/[أإآ]/g,"ا")
        .replace(/ى/g,"ي")
        .replace(/ة/g,"ه")
        .replace(/[^\p{L}\p{N}\s]/gu," ")
        .replace(/\s+/g," ")
        .trim();
}

const rules = [
    ["invitation",/دعوتي|رابط دعو|كود دعو|رمز دعو|invite|referral/],
    ["withdrawal",/سحب|اسحب|withdraw/],
    ["deposit",/ايداع|اودع|اشحن|deposit/],
    ["tasks",/مهم|مهام|انجاز|task|mission/],
    ["power",/قوتي|قوه|باور|power/],
    ["team",/فريقي|فريق|اعضاء|team/],
    ["profits",/ارباح|ربح|توزيع|profit|distribution/],
    ["balance",/رصيد|محفظ|مصاري|balance|wallet/],
    ["projects",/مشاريع|مشروع|عقار|project/],
    ["support",/اداره|دعم|مساعده|شكوي|support|help/],
    ["profile",/حسابي|عضويتي|ملفي|profile|account/],
    ["market",/سوق|اسواق|اشاره|تحليل|market|signal/],
    ["greeting",/مرحبا|اهلا|السلام|كيفك|hello|^hi$/]
];

function detect(message) {
    const text=normalize(message);

    for(const [intent,pattern] of rules){
        if(pattern.test(text)) return intent;
    }

    return "unknown";
}

function usd(cents){
    const value=BigInt(cents);
    const sign=value<0n?"-":"";
    const absolute=value<0n?-value:value;

    return sign+"$"+String(absolute/100n)+"."+
        String(absolute%100n).padStart(2,"0");
}

async function answer(pool,userId,message,language){

    const ar=language==="ar";
    const t=(a,e)=>ar?a:e;
    const intent=detect(message);

    const query=async(sql)=>{
        const result=await pool.query(sql,[userId]);
        return result.rows;
    };

    let reply="";
    let page=null;
    let invitationCode=null;

    switch(intent){

        case "balance": {

            const [b]=await query(
                "SELECT * FROM finance.member_wallet($1)"
            );

            reply=t(
                "رصيدك الإجمالي: "+usd(b.total_cents)+
                "\nالرصيد المتاح: "+usd(b.available_cents)+
                "\nالرصيد المحجوز: "+usd(b.reserved_cents),

                "Total balance: "+usd(b.total_cents)+
                "\nAvailable: "+usd(b.available_cents)+
                "\nReserved: "+usd(b.reserved_cents)
            );

            page="/wallet.html";
            break;
        }

        case "tasks": {

            const slots=await query(
                "SELECT * FROM tasks.member_daily_status($1)"
            );

            const completed=slots.filter(s=>s.completed).length;
            const available=slots.filter(
                s=>s.available&&!s.completed
            ).length;

            reply=t(
                "أنجزت "+completed+" من "+slots.length+
                " مهمات اليوم.\nالمهمات المتاحة الآن: "+available,

                "Completed: "+completed+" of "+slots.length+
                "\nAvailable now: "+available
            );

            page="/tasks.html";
            break;
        }

        case "power":
        case "team":
        case "invitation": {

            const [row]=await query(
                "SELECT community.member_power($1) AS power"
            );

            const p=row.power;

            if(intent==="power"){

                reply=t(
                    "قوتك الحالية: "+p.powerPercent+
                    "%\nمستواك: "+p.level,

                    "Current POWER: "+p.powerPercent+
                    "%\nLevel: "+p.level
                );

            }else if(intent==="team"){

                reply=t(
                    "عدد أعضاء فريقك النشطين: "+p.teamMembers,
                    "Active team members: "+p.teamMembers
                );

            }else{

                invitationCode=p.invitationCode;

                reply=t(
                    "رمز دعوتك الخاص: "+invitationCode,
                    "Your invitation code: "+invitationCode
                );
            }

            page="/dashboard.html";
            break;
        }

        case "withdrawal":
        case "deposit": {

            const requests=await query(
                "SELECT * FROM finance.member_payment_requests($1)"
            );

            const type=intent==="withdrawal"
                ?"withdrawal":"deposit";

            const latest=requests.find(
                r=>r.request_type===type
            );

            const states={
                pending:"قيد المراجعة",
                approved:"معتمد",
                rejected:"مرفوض",
                settled:"تمت التسوية",
                cancelled:"ملغى"
            };

            reply=latest?t(
                "آخر طلب: "+usd(latest.amount_cents)+
                "\nالحالة: "+(states[latest.status]||latest.status),

                "Latest request: "+usd(latest.amount_cents)+
                "\nStatus: "+latest.status
            ):t(
                "لا يوجد طلب مسجل من هذا النوع.",
                "No recorded request of this type."
            );

            page="/wallet.html";
            break;
        }

        case "profits": {

            reply=t(
                "يمكنك مراجعة التوزيعات المسجلة في صفحة الأرباح الأسبوعية. تعتمد التوزيعات على الأرباح الموثقة والعقود المعتمدة.",

                "Review recorded distributions on the weekly distribution page. Distributions depend on verified profits and approved contracts."
            );

            page="/weekly.html";
            break;
        }

        case "projects":

            reply=t(
                "يمكنك الاطلاع على المشاريع المنشورة وتفاصيلها.",
                "Explore published projects and their details."
            );

            page="/projects.html";
            break;

        case "support":

            reply=t(
                "يمكنك التواصل مع الإدارة عبر مركز الدعم.",
                "Contact the administration through Support."
            );

            page="/support.html";
            break;

        case "profile":

            reply=t(
                "يمكنك مراجعة بيانات عضويتك من ملفك الشخصي.",
                "Review your membership through your profile."
            );

            page="/profile.html";
            break;

        case "market":

            reply=t(
                "يمكنك متابعة مؤشرات وتحليلات محاكاة السوق.",
                "Explore simulated market indicators and analysis."
            );

            page="/market.html";
            break;

        case "greeting":

            reply=t(
                "أهلاً بك! أنا مساعد VELTORA. اسألني عن رصيدك أو مهماتك أو قوتك أو فريقك.",

                "Welcome! I am VELTORA Assistant. Ask me about your balance, tasks, POWER or team."
            );

            break;

        default:

            reply=t(
                "يمكنني مساعدتك في الرصيد والمهمات والفريق والقوة والمحفظة والمشاريع والدعم.",

                "I can help with balances, tasks, teams, POWER, wallets, projects and support."
            );
    }

    return {
        success:true,
        intent,
        reply,
        page,
        invitationCode,
        realPaymentsEnabled:false
    };
}

module.exports={normalize,detect,usd,answer};