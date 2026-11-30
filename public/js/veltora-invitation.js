(()=>{
    "use strict";

    const input=document.getElementById("invitationCode");
    const label=document.getElementById("invitationCodeLabel");

    if(!input||!label)return;

    const code=new URLSearchParams(location.search).get("invite");

    if(code&&/^[A-Fa-f0-9]{32}$/.test(code)){
        input.value=code.toUpperCase();
    }

    function render(){

        const ar=document.documentElement.lang==="ar";

        label.textContent=ar
            ?"كود الدعوة (اختياري)"
            :"Invitation code (optional)";

        input.placeholder=ar
            ?"أدخل كود الدعوة"
            :"Enter invitation code";
    }

    input.addEventListener("input",()=>{
        input.value=input.value.toUpperCase();
    });

    new MutationObserver(render).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

    render();
})();