(function(){
var slug=document.documentElement.getAttribute("data-shop");
var T={
barber:{f:"family=Anton&family=Inter:wght@400;500;600;700",d:"'Anton',Impact,sans-serif",b:"'Inter',system-ui,sans-serif",r:"6px",bs:"24px",bt:".04em",bc:"uppercase",h1w:"400",h1m:"132px",h1l:".9",h1t:".01em",h1c:"uppercase",h2w:"400",h2m:"72px",em:"normal",po:".06",mf:"grayscale(1) contrast(1.05)"},
salon:{f:"family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,600;1,9..144,400&family=DM+Sans:wght@400;500;600;700",d:"'Fraunces',Georgia,serif",b:"'DM Sans',system-ui,sans-serif",r:"18px",bs:"24px",bt:"0",bc:"none",h1w:"400",h1m:"104px",h1l:"1",h1t:"-.02em",h1c:"none",h2w:"400",h2m:"60px",em:"italic",po:".18",mf:"saturate(.7)"},
braid:{f:"family=Syne:wght@600;700;800&family=DM+Sans:wght@400;500;600;700",d:"'Syne',system-ui,sans-serif",b:"'DM Sans',system-ui,sans-serif",r:"14px",bs:"21px",bt:"0",bc:"none",h1w:"800",h1m:"104px",h1l:".95",h1t:"-.03em",h1c:"none",h2w:"800",h2m:"60px",em:"normal",po:".10",mf:"sepia(.25) saturate(.9)"}};
function e(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")}
function pat(th,a,b){
 if(th=="barber")return '<svg class="pattern" aria-hidden="true" width="100%" height="100%"><defs><pattern id="p" width="46" height="46" patternUnits="userSpaceOnUse" patternTransform="rotate(-35)"><rect width="16" height="46" fill="'+a+'"/></pattern></defs><rect width="100%" height="100%" fill="url(#p)"/></svg>';
 if(th=="salon")return '<svg class="pattern" aria-hidden="true" width="100%" height="100%"><defs><pattern id="p" width="120" height="120" patternUnits="userSpaceOnUse"><circle cx="0" cy="120" r="80" fill="none" stroke="'+a+'" stroke-width="1.5"/><circle cx="0" cy="120" r="100" fill="none" stroke="'+a+'" stroke-width="1.5"/><circle cx="120" cy="0" r="80" fill="none" stroke="'+a+'" stroke-width="1.5"/></pattern></defs><rect width="100%" height="100%" fill="url(#p)"/></svg>';
 return '<svg class="pattern" aria-hidden="true" width="100%" height="100%"><defs><pattern id="p" width="64" height="64" patternUnits="userSpaceOnUse"><path d="M0 32 L16 16 L32 32 L48 16 L64 32" fill="none" stroke="'+a+'" stroke-width="4"/><path d="M0 64 L16 48 L32 64 L48 48 L64 64" fill="none" stroke="'+b+'" stroke-width="4"/><rect x="28" y="4" width="8" height="8" fill="'+b+'"/></pattern></defs><rect width="100%" height="100%" fill="url(#p)"/></svg>';
}
var DAYS=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
fetch("../shops.json").then(function(r){return r.json()}).then(function(all){
 var s=all[slug]; if(!s){document.body.textContent="Sample not found.";return}
 var t=T[s.th],p=s.p,tel="+1"+s.ph.replace(/\D/g,""),addr=s.ad+", Chicago, IL";
 var dir="https://www.google.com/maps/dir/?api=1&destination="+encodeURIComponent(addr);
 var n=Math.floor(parseFloat(s.r)+0.5),stars="★★★★★".slice(0,n)+"☆☆☆☆☆".slice(0,5-n);
 var brand=s.br||s.n,fd=s.fd||{},pr=fd.prices||{};
 var l=document.createElement("link");l.rel="stylesheet";l.href="https://fonts.googleapis.com/css2?"+t.f+"&display=swap";document.head.appendChild(l);
 var R=document.documentElement.style,v={bg:p.bg,bg2:p.bg2,ink:p.ink,muted:p.muted,accent:p.accent,"accent-ink":p.accent_ink,accent2:p.accent2,line:p.line,card:p.card,display:t.d,body:t.b,radius:t.r,"t-brand-size":t.bs,"t-brand-track":t.bt,"t-brand-case":t.bc,"t-h1-weight":t.h1w,"t-h1-max":t.h1m,"t-h1-lh":t.h1l,"t-h1-track":t.h1t,"t-h1-case":t.h1c,"t-h2-weight":t.h2w,"t-h2-max":t.h2m,"t-em-style":t.em,"t-pattern-opacity":t.po,"t-map-filter":t.mf};
 for(var k in v)R.setProperty("--"+k,v[k]);
 var call='<a class="btn btn-primary" href="tel:'+tel+'">Call '+e(s.ph)+'</a>';
 var h='<div class="sample"><b>Sample design</b> made by The Plug AI for '+e(s.n)+'. This is not the shop\'s official website. <a href="sms:+17086829676">Text Stefan</a></div>';
 h+='<nav><div class="wrap"><a class="brand" href="#top">'+e(brand)+'</a><div class="navlinks"><a href="#services">Services</a><a href="#reviews">Reviews</a><a href="#visit">Hours &amp; location</a></div><a class="btn btn-primary nav-call" href="tel:'+tel+'">Call</a></div></nav>';
 h+='<header class="hero" id="top">'+pat(s.th,p.accent,p.accent2)+'<div class="wrap"><span class="eyebrow">'+e(s.ey)+'</span><h1>'+s.hl+'</h1><p class="lede">'+e(s.le)+'</p><div class="cta">'+call+'<a class="btn btn-ghost" href="'+dir+'">Get directions</a></div><div class="proof"><span class="stars" aria-hidden="true">'+stars+'</span><span><strong>'+e(s.r)+'</strong> from '+s.rc+' Google reviews</span><span class="openchip">'+(s.hr?'<span class="dot" id="opendot"></span><span id="opentext">'+e(s.nb)+'</span>':e(s.nb))+'</span></div></div></header>';
 h+='<section id="services" class="alt"><div class="wrap"><h2>'+e(s.st)+'</h2><p class="sub">'+e(s.ss)+'</p><div class="menu">';
 s.sv.forEach(function(i){h+='<div class="item"><div class="row"><h3>'+e(i[0])+'</h3><span class="price">'+(pr[i[0]]?e(pr[i[0]]):"$ —")+'</span></div><p>'+e(i[1])+'</p></div>'});
 h+='</div>'+(fd.live?'':'<p class="note">Sample menu. Your real services and prices go here, and you can change them any time.</p>')+'</div></section>';
 h+='<section id="reviews"><div class="wrap"><div class="rating-big"><span class="num">'+e(s.r)+'</span><div><div class="stars" aria-hidden="true">'+stars+'</div><div style="color:var(--muted)">'+s.rc+' reviews on Google</div></div></div><h2>'+e(s.rt)+'</h2>';
 if(s.q&&s.q.length){h+='<div class="quotes">';s.q.forEach(function(q){h+='<blockquote class="quote"><span class="q">“</span>'+e(q)+'<footer>FROM A GOOGLE REVIEW</footer></blockquote>'});h+='</div>'}
 if(s.tm&&s.tm.length){h+='<div class="quotes" style="margin-top:14px">';s.tm.forEach(function(q){h+='<div class="quote" style="font-size:17px">'+e(q)+'<footer>WHAT REVIEWS SAY</footer></div>'});h+='</div>'}
 if(s.tp&&s.tp.length){h+='<div class="chips">';s.tp.forEach(function(c){h+='<span class="chip"><b>'+e(c[0])+'</b> · '+c[1]+' mentions</span>'});h+='</div>'}
 h+='</div></section>';
 var team=s.sf&&s.sf.length;
 if(team){h+='<section class="alt"><div class="wrap"><h2>'+e(s.tt)+'</h2><p class="sub">Named by clients in their reviews.</p><div class="team">';s.sf.forEach(function(m){h+='<div class="member"><span class="avatar">'+e(m[0])+'</span><b>'+e(m)+'</b></div>'});h+='</div></div></section>'}
 h+='<section id="visit"'+(team?'':' class="alt"')+'><div class="wrap visit"><div><h2>Come through</h2><p class="addr">'+e(s.ad)+'</p><div class="contact-lines"><span>'+e(s.nb)+', Chicago</span><a href="tel:'+tel+'">'+e(s.ph)+'</a></div>';
 if(s.hr){h+='<table class="hours" id="hours">';DAYS.forEach(function(d,i){h+='<tr data-day="'+i+'"><td>'+d+'</td><td>'+e(s.hr[i])+'</td></tr>'});h+='</table>'}
 else h+='<p class="note" style="margin-top:0">Your hours go here. Google doesn\'t list them yet, so customers have to call to find out.</p>';
 h+='<div class="cta"><a class="btn btn-primary" href="'+dir+'">Get directions</a></div></div><div class="map"><iframe loading="lazy" title="Map to '+e(s.n)+'" src="https://www.google.com/maps?q='+encodeURIComponent(s.n+", "+addr)+'&output=embed"></iframe></div></div></section>';
 h+='<div class="band"><div class="wrap"><h2>'+e(s.bd)+'</h2><a class="btn" href="tel:'+tel+'">Call '+e(s.ph)+'</a></div></div>';
 h+='<footer class="foot"><div class="wrap"><span>© '+e(s.n)+' · '+e(s.ad)+'</span><span>Website by The Plug AI</span></div><div class="wrap"><div class="pitch"><b>Like what you see?</b> This sample was built for '+e(s.n)+' by Stefan at The Plug AI. The finished site is $350 total ($175 to start, the rest once you approve it), with your real photos, services and prices. Text or call Stefan at <a href="sms:+17086829676">708-682-9676</a>.</div></div></footer>';
 h+='<div class="callbar"><a class="btn btn-primary" href="tel:'+tel+'">Call now</a><a class="btn btn-ghost" style="background:var(--bg)" href="'+dir+'">Directions</a></div>';
 document.body.innerHTML=h;
 if(s.fd||new URLSearchParams(location.search).get("desk")==="1"){var fs=document.createElement("script");fs.src="../assets/frontdesk.js?v=1";fs.onload=function(){FrontDesk.mount(FrontDesk.fromSample(s,{plug:"+17086829676"}))};document.head.appendChild(fs)}
 if(!s.hm)return;
 var hours=s.hm,now=new Date(new Date().toLocaleString("en-US",{timeZone:"America/Chicago"})),idx=(now.getDay()+6)%7;
 var row=document.querySelector('#hours tr[data-day="'+idx+'"]');if(row)row.classList.add("today");
 var tt=hours[idx],mins=now.getHours()*60+now.getMinutes(),dot=document.getElementById("opendot"),txt=document.getElementById("opentext");
 function fmt(m){var H=Math.floor(m/60),M=m%60,ap=H>=12?"PM":"AM";H=H%12||12;return H+(M?":"+String(M).padStart(2,"0"):"")+" "+ap}
 if(tt&&mins>=tt[0]&&mins<tt[1]){dot.classList.add("open");txt.textContent="Open now · until "+fmt(tt[1])}
 else for(var k2=0;k2<7;k2++){var j=(idx+k2)%7,hh=hours[j];if(!hh)continue;if(k2===0&&mins<hh[0]){txt.textContent="Closed now · opens "+fmt(hh[0]);break}if(k2>0){txt.textContent="Closed now · opens "+(k2===1?"tomorrow":["Mon","Tue","Wed","Thu","Fri","Sat","Sun"][j])+" "+fmt(hh[0]);break}}
});
})();
