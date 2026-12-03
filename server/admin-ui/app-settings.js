/* ── 安全：修改管理口令 ── */
import { api, esc, toast } from './app-core.js';
var PW_CARD='<div class="card" style="border-left:3px solid #2F80FF;margin-bottom:16px"><h3>🔐 安全 · 修改管理口令</h3>'
  +'<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">'
  +'<label style="flex:1;min-width:150px">旧口令<input type="password" id="pwold"/></label>'
  +'<label style="flex:1;min-width:150px">新口令（至少 8 位）<input type="password" id="pwnew"/></label>'
  +'<label style="flex:1;min-width:150px">确认新口令<input type="password" id="pwnew2"/></label>'
  +'<button class="btn" id="pwsave">修改口令</button></div>'
  +'<div id="pwerr" style="color:#d64545;font-size:12px;margin-top:6px;min-height:16px"></div>'
  +'<div class="hint">修改成功后所有登录状态立即失效，需用新口令重新登录。口令以加盐哈希存于 data/admin.json，前端与配置文件均不可见明文。</div></div>';

/* ── 信任资质结构化编辑（免 JSON） ── */
var TRUST_GROUPS=[
  ['credential','资质证书',[['name','名称'],['no','编号'],['issuer','发证机构'],['validTo','有效期至']]],
  ['verify','第三方核验入口',[['label','显示名'],['url','链接 URL']]],
  ['cases','客户案例（可脱敏）',[['client','客户'],['industry','行业'],['region','地区'],['period','服务周期'],['result','交付成果']]],
  ['team','核心团队',[['name','姓名'],['role','职务'],['bio','履历']]]
];
var TROWS={};
function trustRows(g){
  var grp=TRUST_GROUPS.filter(function(x){return x[0]===g;})[0];
  if(!TROWS[g]||!TROWS[g].length)return '<p class="hint">暂无条目，点右上「＋ 添加」。</p>';
  return TROWS[g].map(function(r,ri){
    return '<div style="display:flex;gap:6px;margin-bottom:6px;flex-wrap:wrap;align-items:center">'
      +grp[2].map(function(fd){return '<input style="'+(fd[0]==='bio'||fd[0]==='result'?'flex:3':'flex:1')+';min-width:110px" placeholder="'+fd[1]+'" value="'+esc(r[fd[0]]||'')+'" data-tg="'+g+'" data-ti="'+ri+'" data-tf="'+fd[0]+'"/>';}).join('')
      +'<button class="btn btn--danger" data-tact="tdel" data-tg="'+g+'" data-ti="'+ri+'" style="flex:none">删</button></div>';
  }).join('');
}
function drawTrustGroup(g){
  var grp=TRUST_GROUPS.filter(function(x){return x[0]===g;})[0];
  var box=document.getElementById('tbody-'+g);
  if(box)box.innerHTML=trustRows(g);
}

/* ── 扩展配置 ── */
export function renderSettings(){
  var el=document.getElementById('tab-settings');
  api('/api/admin/settings').then(function(r){
    /* cur 是本地快照：每次保存成功后就地更新。
       此前 annSave 保存后不刷新快照，先存公告再存联系方式会把公告静默回滚。 */
    var cur=(r.settings&&typeof r.settings==='object'&&!Array.isArray(r.settings))?r.settings:{};
    function push(patch,okMsg,errId,replaceAll){
      var errEl=errId?document.getElementById(errId):null;if(errEl)errEl.textContent='';
      var next=replaceAll?patch:Object.assign({},cur,patch);
      return api('/api/admin/settings',{method:'PUT',body:JSON.stringify({settings:next})})
        .then(function(){cur=next;toast(okMsg);})
        .catch(function(e){if(errEl)errEl.textContent=e.message;});
    }
    function val(id){var n=document.getElementById(id);return n?n.value.trim():'';}
    function setv(id,v){var n=document.getElementById(id);if(n)n.value=v||'';}
    function inp(id,ph,label){return '<label style="display:flex;flex-direction:column;gap:4px;font-size:12px;color:#667085">'+label+'<input id="'+id+'" placeholder="'+ph+'" style="min-width:186px"/></label>';}
    var T=(cur.trust&&typeof cur.trust==='object')?cur.trust:{};
    var TE=T.entity||{},TS=T.sla||{},TI=T.insurance||{},TT=(T.terms&&typeof T.terms==='object')?T.terms:{};
    function listJson(){
      return JSON.stringify({credential:T.credential||[],verify:T.verify||[],cases:cur.cases||[],team:cur.team||[]},null,2);
    }
    el.innerHTML=PW_CARD+'<div style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:16px;margin-bottom:14px">'+'<div style="font-weight:600;margin-bottom:10px">站点公告条（官网顶部，即时生效）</div>'
    +'<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:10px">'
    +'<label style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="annOn" style="width:auto"/> 启用</label>'
    +'<input id="annText" placeholder="公告文案，如：新上方企业客户专享 9 折活动" style="flex:1;min-width:260px"/>'
    +'<button class="btn" id="annSave">保存公告</button><span id="annErr" style="color:#d64545"></span></div></div>'
    +'<div style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:16px;margin-bottom:14px">'+'<div style="font-weight:600;margin-bottom:10px">联系方式（官网页脚实时显示）</div>'+'<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px">'+'<input id="cemail" placeholder="邮箱，如 hello@summonmecha.com" style="flex:1;min-width:220px"/>'+'<input id="cphone" placeholder="电话，如 +86 21 1234 5678" style="flex:1;min-width:220px"/><input id="cicp" placeholder="ICP备案号，如 京ICP备2026000000号-1" style="flex:1;min-width:220px"/><input id="cps" placeholder="公安备案号，如 京公网安备11010000000000号" style="flex:1;min-width:220px"/>'+'<button class="btn" id="csave">保存联系方式</button></div>'+'<span id="cerr" style="color:#d64545"></span></div>'
+'<div style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:16px;margin-bottom:14px">'
+'<div style="font-weight:600;margin-bottom:4px">信任与资质（官网 trust / sla / terms 页实时显示）</div>'
+'<div style="color:#667085;font-size:12px;margin-bottom:6px">留空的字段在官网上一律整行隐藏，不显示占位符、也不以估算值代替。</div>'
+'<div style="color:#d64545;font-size:12px;margin-bottom:12px">⚠ SLA 数字是对外可追责的承诺，请确认能兑现再填 —— 填一个做不到的响应时限，比不填更伤信用。</div>'
+'<div style="font-weight:600;font-size:13px;margin:12px 0 8px">公司主体</div>'
+'<div style="display:flex;gap:10px;flex-wrap:wrap">'
+inp('te_legalName','如 上海召唤机甲科技有限公司','公司全称')
+inp('te_creditCode','如 91310000MA1FL2XXXX','统一社会信用代码')
+inp('te_address','如 上海市浦东新区XX路XX号','注册地址')
+inp('te_founded','如 2023-06-12','成立日期')
+'</div>'
+'<div style="font-weight:600;font-size:13px;margin:16px 0 8px">服务等级承诺（SLA）</div>'
+'<div style="display:flex;gap:10px;flex-wrap:wrap">'
+inp('ts_respond','如 2 小时内响应','故障响应时限')
+inp('ts_uptime','如 99.0%','机器人可用率')
+inp('ts_swap','如 24 小时内','备用机替换时限')
+inp('ts_operator','如 每 3 台配 1 名','操作员配置')
+inp('ts_penalty','如 合同总额的 5%','违约金比例')
+'</div>'
+'<div style="font-weight:600;font-size:13px;margin:16px 0 8px">保险</div>'
+'<div style="display:flex;gap:10px;flex-wrap:wrap">'
+inp('ti_carrier','如 中国人民财产保险股份有限公司','承保公司')
+inp('ti_policyNo','保单号','保单号')
+inp('ti_coverage','如 设备损坏 / 公众责任','承保范围')
+inp('ti_limit','如 单次事故 500 万元','保额')
+'</div>'
+'<div style="font-weight:600;font-size:13px;margin:16px 0 8px">服务条款</div>'
+'<div style="display:flex;gap:10px;flex-wrap:wrap">'
+inp('tt_law','如 适用中华人民共和国法律 / 签约主体：上海召唤机甲科技有限公司','适用法律与签约主体')
+'</div>'
+'<div id="trustedit"></div>'
+'<div style="margin-top:10px"><button class="btn" id="tsave">保存信任与资质</button> <span id="terr" style="color:#d64545;font-size:13px"></span></div>'
+'</div>'
    +'<div style="background:#fff;border:1px solid #e3e8f0;border-radius:12px;padding:16px;margin-bottom:14px">'
    +'<div style="font-weight:600;margin-bottom:10px">数据备份与迁移（D4）</div>'
    +'<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">'
    +'<a class="btn btn--ghost" style="text-decoration:none" href="/api/admin/export">导出全部数据（JSON）</a>'
    +'<label class="btn btn--ghost" style="cursor:pointer;margin:0">导入备份<input type="file" id="impfile" accept=".json" style="display:none"/></label>'
    +'<span id="impmsg" style="color:#667085;font-size:13px">导出含线索/方案/规则/配置，导入为覆盖式恢复</span>'
    +'</div></div>'
    +'<p style="color:#667085;margin-bottom:10px">通用扩展位：保存任意 JSON 对象（如公告、开关）。前端可经 GET /api/settings 读取。其中 contact.email / contact.phone 即上方表单写入的联系方式。</p>'
      +'<textarea id="sjson" rows="12" style="font-family:Consolas,monospace;font-size:12px">'+esc(JSON.stringify(r.settings||{},null,2))+'</textarea>'
      +'<div style="margin-top:10px"><button class="btn" id="ssave">保存</button> <span id="serr" style="color:#d64545"></span></div>';
    var ann=cur.announcement||{};
    document.getElementById('annOn').checked=!!ann.enabled;
    document.getElementById('annText').value=ann.text||'';
    document.getElementById('annSave').onclick=function(){
      push({announcement:{enabled:document.getElementById('annOn').checked,text:document.getElementById('annText').value}},'公告已更新','annErr');
    };
    var ce=cur.contact||{};
    setv('cemail',ce.email);setv('cphone',ce.phone);
    var bd=cur.beian||{};setv('cicp',bd.icp);setv('cps',bd.ps);
    document.getElementById('csave').onclick=function(){
      var email=val('cemail'),phone=val('cphone');
      var beian={icp:val('cicp'),ps:val('cps')};
      if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)){document.getElementById('cerr').textContent='邮箱格式不对';return;}
      push({contact:{email:email,phone:phone},beian:beian},'联系方式已保存，官网页脚已更新','cerr');
    };
    /* 信任与资质：cur.trust 是嵌套对象，必须展开合并 ——
       直接传 {trust:{...}} 会把 trust 里其它键一起清掉。 */
    setv('te_legalName',TE.legalName);setv('te_creditCode',TE.creditCode);
    setv('te_address',TE.address);setv('te_founded',TE.founded);
    setv('ts_respond',TS.respond);setv('ts_uptime',TS.uptime);setv('ts_swap',TS.swap);
    setv('ts_operator',TS.operator);setv('ts_penalty',TS.penalty);
    setv('ti_carrier',TI.carrier);setv('ti_policyNo',TI.policyNo);
    setv('ti_coverage',TI.coverage);setv('ti_limit',TI.limit);
    setv('tt_law',TT.law);
    /* 信任资质结构化装载：credential/verify 在 trust 内，cases/team 在配置根级 */
    TROWS.credential=(T.credential&&T.credential.length)?T.credential.slice():[];
    TROWS.verify=(T.verify&&T.verify.length)?T.verify.slice():[];
    TROWS.cases=(cur.cases&&cur.cases.length)?cur.cases.slice():[];
    TROWS.team=(cur.team&&cur.team.length)?cur.team.slice():[];
    document.getElementById('trustedit').innerHTML=TRUST_GROUPS.map(function(g){return '<div class="card"><h3>'+g[1]
      +'<button class="btn btn--ghost" data-tact="tadd" data-tg="'+g[0]+'" style="float:right;padding:4px 10px">＋ 添加</button></h3>'
      +'<div id="tbody-'+g[0]+'">'+trustRows(g[0])+'</div></div>';}).join('');
    el.oninput=function(ev){var t=ev.target;if(t.dataset&&t.dataset.tg&&TROWS[t.dataset.tg]&&TROWS[t.dataset.tg][+t.dataset.ti])TROWS[t.dataset.tg][+t.dataset.ti][t.dataset.tf]=t.value;};
    el.onclick=function(ev){var b=ev.target.closest?ev.target.closest('[data-tact]'):null;if(!b)return;var g=b.dataset.tg;
      if(b.dataset.tact==='tadd'){if(!TROWS[g])TROWS[g]=[];TROWS[g].push({});}
      else{TROWS[g].splice(+b.dataset.ti,1);}
      drawTrustGroup(g);};
    document.getElementById('tsave').onclick=function(){
      push({
        trust:Object.assign({},T,{
          entity:{legalName:val('te_legalName'),creditCode:val('te_creditCode'),address:val('te_address'),founded:val('te_founded')},
          sla:{respond:val('ts_respond'),uptime:val('ts_uptime'),swap:val('ts_swap'),operator:val('ts_operator'),penalty:val('ts_penalty')},
          insurance:{carrier:val('ti_carrier'),policyNo:val('ti_policyNo'),coverage:val('ti_coverage'),limit:val('ti_limit')},
          terms:Object.assign({},TT,{law:val('tt_law')}),
          credential:TROWS.credential||[],
          verify:TROWS.verify||[]
        }),
        cases:TROWS.cases||[],
        team:TROWS.team||[]
      },'信任与资质已保存，官网对应页面已更新','terr');
    };
    document.getElementById('ssave').onclick=function(){
      var errEl=document.getElementById('serr');errEl.textContent='';
      var obj;try{obj=JSON.parse(document.getElementById('sjson').value||'{}');}catch(e){errEl.textContent='JSON 语法错误：'+e.message;return;}
      if(typeof obj!=='object'||obj===null||Array.isArray(obj)){errEl.textContent='请填写一个 JSON 对象';return;}
      /* 通用扩展位是整体替换语义（与其它分块保存的合并语义不同），显式传 true */
      push(obj,'配置已保存','serr',true);
    };
    /* D4: 导入备份 */
    document.getElementById('impfile').onchange=function(){
      var f=this.files[0]; if(!f) return;
      var msg=document.getElementById('impmsg');
      var rd=new FileReader();
      rd.onload=function(){
        var data; try{data=JSON.parse(rd.result);}catch(e){msg.textContent='文件不是合法 JSON：'+e.message;return;}
        if(!confirm('导入将覆盖当前的线索/方案/规则/配置，确认继续？'))return;
        api('/api/admin/import',{method:'POST',body:JSON.stringify(data)})
          .then(function(r){msg.textContent='导入完成：'+JSON.stringify(r.counts);toast('数据已恢复');})
          .catch(function(e){msg.textContent='导入失败：'+e.message;});
      };
      rd.readAsText(f);
    };
  });
}
