'use strict';
var pw = document.getElementById('pw'), err = document.getElementById('err');
function go() {
  fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: pw.value }),
  }).then(function (r) {
    if (r.ok) { location.href = '/admin'; }
    else { return r.json().then(function (j) { err.textContent = j.error || '登录失败'; }); }
  }).catch(function (e) { err.textContent = '网络错误'; });
}
document.getElementById('go').onclick = go;
pw.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
pw.focus();
