'use strict';
var pw = document.getElementById('pw'), err = document.getElementById('err');
function go() {
  fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: pw.value }),
  }).then(function (r) {
    if (r.ok) { location.href = '/admin'; return; }
    return r.text().then(function (txt) {
      var j = {};
      if (txt) { try { j = JSON.parse(txt); } catch (e) { j = {}; } }
      err.textContent = j.error || ('登录失败（HTTP ' + r.status + '）');
    });
  }).catch(function () { err.textContent = '网络错误'; });
}
document.getElementById('go').onclick = go;
pw.addEventListener('keydown', function (e) { if (e.key === 'Enter') go(); });
pw.focus();
