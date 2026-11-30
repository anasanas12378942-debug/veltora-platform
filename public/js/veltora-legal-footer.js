(()=>{
    "use strict";

    if(document.getElementById("vltLegalFooter"))return;

    const links=[
        ["about.html","About Us","من نحن"],
        ["terms.html","Terms & Conditions","الشروط والأحكام"],
        ["privacy.html","Privacy Policy","سياسة الخصوصية"],
        ["financial-policy.html","Deposit & Withdrawal","الإيداع والسحب"],
        ["investment-policy.html","Investment & Risk","الاستثمار والمخاطر"],
        ["aml-policy.html","Financial Integrity","النزاهة المالية"],
        ["account-closure.html","Account Closure","إغلاق الحساب"],
        ["faq.html","FAQ","الأسئلة الشائعة"],
        ["contact.html","Contact Us","تواصل معنا"]
    ];

    const footer=document.createElement("footer");
    footer.id="vltLegalFooter";
    footer.className="vlt-legal-footer";

    const brand=document.createElement("div");
    brand.className="vlt-footer-brand";

    const logo=document.createElement("img");
    logo.src="/images/veltora/signature-v.svg";
    logo.alt="";

    brand.append(logo,document.createTextNode("VELTORA"));

    const nav=document.createElement("nav");
    nav.className="vlt-footer-links";

    const copyright=document.createElement("div");
    copyright.className="vlt-footer-copy";

    footer.append(brand,nav,copyright);

    const main=document.querySelector(".member-main");

    if(main){
        main.append(footer);
    }else{
        document.body.append(footer);
    }

    function render(){
        const ar=document.documentElement.lang==="ar";

        nav.replaceChildren();

        nav.setAttribute(
            "aria-label",
            ar?"السياسات القانونية":"Legal information"
        );

        for(const [path,en,arabic] of links){
            const a=document.createElement("a");
            a.href="/"+path;
            a.textContent=ar?arabic:en;
            nav.append(a);
        }

        const year=new Date().getFullYear();

        copyright.textContent=ar
            ? "© "+year+" VELTORA — جميع الحقوق محفوظة."
            : "© "+year+" VELTORA — All rights reserved.";
    }

    new MutationObserver(render).observe(
        document.documentElement,
        {attributes:true,attributeFilter:["lang"]}
    );

    render();
})();