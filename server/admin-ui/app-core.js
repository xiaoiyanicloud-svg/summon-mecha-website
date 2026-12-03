var toastT;
export function toast(m){var t=document.getElementById('toast');t.textContent=m;t.classList.add('is-visible');clearTimeout(toastT);toastT=setTimeout(function(){t.classList.remove('is-visible');},2200);}
export function api(path,opt){return fetch(path,Object.assign({headers:{'Content-Type':'application/json'}},opt||{})).then(function(r){if(r.status===401){location.href='/admin/login';throw new Error('未登录');}return r.json().then(function(j){if(!r.ok)throw new Error(j.error||('HTTP '+r.status));return j;});});}
export function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
