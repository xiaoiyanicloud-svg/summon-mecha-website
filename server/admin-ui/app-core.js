var toastT;
const panel = typeof document === 'undefined' ? null : document.getElementById('legacy-controls');
export const legacy = panel ? JSON.parse(decodeURIComponent(panel.dataset.policy)) : null;
export function permitted(path, method = 'GET') {
  return !legacy || !legacy.blocked.includes(method.toUpperCase() + ' ' + path.split('?')[0]);
}
export function toast(m){var t=document.getElementById('toast');t.textContent=m;t.classList.add('is-visible');clearTimeout(toastT);toastT=setTimeout(function(){t.classList.remove('is-visible');},2200);}
export function api(path,opt){
  if (!permitted(path, opt?.method)) return Promise.reject(new Error('旧站操作受限，请查阅移交记录'));
  return fetch(path,Object.assign({credentials:'same-origin',headers:{'Content-Type':'application/json'}},opt||{})).then(function(r){if(r.status===401){location.href='/admin/login';throw new Error('未登录');}return r.text().then(function(txt){var j={};if(txt){try{j=JSON.parse(txt);}catch(e){j={};}}if(!r.ok)throw new Error(j.error||('HTTP '+r.status));return j;});});}
export function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
