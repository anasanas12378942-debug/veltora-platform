(() => {

    "use strict";

    const id=name=>document.getElementById(name);

    let data=null;
    let busy=false;

    const ar=()=>document.documentElement.lang==="ar";

    const dictionary={
        center:["VELTORA Market Intelligence","مركز التحليل الفني"],
        demo:["MARKET PREVIEW","معاينة السوق"],
        refresh:["Refresh","تحديث التحليل"],
        price:["Simulated price","السعر التوضيحي"],
        direction:["Technical direction","الاتجاه الفني"],
        score:["Indicator agreement","توافق المؤشرات"],
        indicators:["Technical Indicators","المؤشرات الفنية"],
        reasons:["Analysis Explanation","أسباب التحليل"],
        history:["Signal History","سجل الإشارات"],
        date:["Date","التاريخ"],
        notice:[
            "Synthetic market data. Indicator scores are not success probabilities.",
            "البيانات السعرية توضيحية وليست أسعارا مباشرة. درجة توافق المؤشرات ليست احتمال نجاح الصفقة."
        ]
    };

    const labels={
        ema20:"EMA 20",
        ema50:"EMA 50",
        ema200:"EMA 200",
        rsi14:"RSI 14",
        macd:"MACD",
        macdSignal:"MACD Signal",
        histogram:"MACD Histogram",
        atr14:"ATR 14",
        bollingerUpper:"Bollinger Upper",
        bollingerMiddle:"Bollinger Middle",
        bollingerLower:"Bollinger Lower",
        support:"Support",
        resistance:"Resistance",
        volatilityPercent:"Volatility %"
    };

    const arabicLabels={
        support:"الدعم",
        resistance:"المقاومة",
        volatilityPercent:"التقلب %",
        histogram:"مدرج MACD",
        bollingerUpper:"بولينجر العلوي",
        bollingerMiddle:"بولينجر الأوسط",
        bollingerLower:"بولينجر السفلي"
    };

    function direction(value) {

        return ar()
            ?({BUY:"شراء",SELL:"بيع",NEUTRAL:"انتظار"}[value]||value)
            :({NEUTRAL:"WAIT"}[value]||value);
    }

    function number(value) {

        return Number(value).toLocaleString("en-US",{
            maximumFractionDigits:8
        });
    }

    function translate() {

        document.querySelectorAll("[data-s]").forEach(element=>{

            const value=dictionary[element.dataset.s];

            if (value) {
                element.textContent=value[ar()?1:0];
            }
        });
    }

    function draw() {

        if (!data) return;

        const canvas=id("signalChart");
        const ctx=canvas.getContext("2d");

        const width=canvas.clientWidth;
        const height=canvas.clientHeight;

        if (!width || !height) return;

        const ratio=Math.min(devicePixelRatio||1,2);

        canvas.width=width*ratio;
        canvas.height=height*ratio;

        ctx.setTransform(ratio,0,0,ratio,0,0);

        const candles=data.candles;

        const minimum=Math.min(...candles.map(c=>c.low));
        const maximum=Math.max(...candles.map(c=>c.high));

        const range=Math.max(maximum-minimum,0.00000001);

        const padding=15;

        const y=value=>height-padding-
            (value-minimum)/range*(height-padding*2);

        const spacing=(width-padding*2)/candles.length;

        ctx.strokeStyle="#d4af3720";

        for(let i=1;i<6;i++){

            ctx.beginPath();
            ctx.moveTo(0,height*i/6);
            ctx.lineTo(width,height*i/6);
            ctx.stroke();
        }

        candles.forEach((c,i)=>{

            const x=padding+spacing*(i+.5);

            const color=c.close>=c.open
                ?"#2ecc91":"#ef6464";

            ctx.strokeStyle=color;
            ctx.fillStyle=color;

            ctx.beginPath();
            ctx.moveTo(x,y(c.high));
            ctx.lineTo(x,y(c.low));
            ctx.stroke();

            ctx.fillRect(
                x-spacing*.3,
                Math.min(y(c.open),y(c.close)),
                Math.max(1,spacing*.6),
                Math.max(1,Math.abs(y(c.open)-y(c.close)))
            );
        });
    }

    function render() {

        translate();

        if (!data) return;

        const analysis=data.analysis;

        id("signalPrice").textContent=
            number(analysis.referencePrice);

        id("signalDirection").textContent=
            direction(analysis.direction);

        id("signalDirection").className=
            "signal-"+analysis.direction.toLowerCase();

        id("signalScore").textContent=
            analysis.confidenceScore+" / 100";

        id("signalMeter").style.width=
            analysis.confidenceScore+"%";

        const indicators=id("signalIndicators");

        indicators.replaceChildren();

        for(const [key,value] of Object.entries(analysis.indicators)){

            const card=document.createElement("article");
            const label=document.createElement("span");
            const result=document.createElement("strong");

            label.textContent=
                ar()?(arabicLabels[key]||labels[key]):labels[key];

            result.textContent=number(value);

            card.append(label,result);
            indicators.append(card);
        }

        const reasons=id("signalReasons");

        reasons.replaceChildren();

        for(const reason of analysis.reasons){

            const p=document.createElement("p");

            p.textContent=
                direction(reason.direction)+" — "+
                (ar()?reason.ar:reason.en)+
                " ("+reason.weight+")";

            p.className=
                "signal-"+reason.direction.toLowerCase();

            reasons.append(p);
        }

        const history=id("signalHistory");

        history.replaceChildren();

        for(const entry of data.history){

            const row=history.insertRow();

            for(const value of [
                direction(entry.direction),
                number(entry.reference_price),
                entry.confidence_score+"/100",
                new Date(entry.created_at).toLocaleString(
                    ar()?"ar-SY":"en-GB"
                )
            ]){
                row.insertCell().textContent=value;
            }
        }

        draw();
    }

    async function refresh(){

        if(busy) return;

        busy=true;

        id("signalRefresh").disabled=true;
        id("signalAsset").disabled=true;
        id("signalTimeframe").disabled=true;

        id("signalStatus").textContent=
            ar()?"جار حساب المؤشرات...":"Calculating indicators...";

        try{

            const query=new URLSearchParams({
                symbol:id("signalAsset").value,
                timeframe:id("signalTimeframe").value
            });

            const response=await fetch(
                "/api/market/analysis?"+query,
                {cache:"no-store"}
            );

            if(!response.ok) throw new Error();

            const result=await response.json();

            if(result.simulation!==true) throw new Error();

            data=result;

            render();

            id("signalStatus").textContent=
                ar()?"تم تحديث تحليل السوق التوضيحي":"Market analysis updated";

        }catch{

            data=null;

            for(const name of [
                "signalPrice","signalDirection","signalScore"
            ]){
                id(name).textContent="—";
            }

            for(const name of [
                "signalIndicators","signalReasons","signalHistory"
            ]){
                id(name).replaceChildren();
            }

            id("signalMeter").style.width="0";

            const canvas=id("signalChart");

            canvas.getContext("2d").clearRect(
                0,0,canvas.width,canvas.height
            );

            id("signalStatus").textContent=
                ar()?"تعذر تحميل التحليل":"Analysis unavailable";

        }finally{

            busy=false;

            id("signalRefresh").disabled=false;
            id("signalAsset").disabled=false;
            id("signalTimeframe").disabled=false;
        }
    }

    id("signalRefresh").onclick=refresh;
    id("signalAsset").onchange=refresh;
    id("signalTimeframe").onchange=refresh;

    window.addEventListener("resize",draw);

    new MutationObserver(render).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

    translate();
    refresh();

    setInterval(()=>{
        if(!document.hidden) refresh();
    },60000);

})();
