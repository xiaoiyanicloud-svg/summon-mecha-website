import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import {randomUUID as uuid,createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {withWebsite} from './global-pc-lab.mjs'

// 用法见官网 README。只使用项目的临时官网副本、回环模拟接口和全新浏览器上下文。
const [core, directory] = process.argv.slice(2)
assert.ok(core && directory, 'node _tools/pc-product-detail.mjs <core-repo> <empty-output-directory>')
const out = path.resolve(directory)
const browser = path.join(fs.realpathSync(core), 'my-bagisto-store/qa/global-pc/browser.mjs')
const {browserSession} = await import(pathToFileURL(browser))
const sha=b=>createHash('sha256').update(b).digest('hex')
const expires=(s=300)=>new Date(Date.now()+s*1000).toISOString()
assert.equal(fs.realpathSync(out),out)
assert.equal(fs.readdirSync(out).length,0)
const langs=['zh','en','ja']
const data=[
  ['测试样品 · 模块 A','合成测试用可拆装模块，用于核对产品中心的详情显示。','接口尺寸','适配测试底座 A'],
  ['Sample module A','Removable demonstration module for the product detail check.','Connector size','Compatible with test base A'],
  ['検証サンプル A','製品ページの表示を確認するための取外し可能なテスト用モジュールです。','接続部寸法','テスト台 A に対応']]
const rows=[],checks=[],unexpected=[],previews=[]
let published=true
await withWebsite(async ws=>{
  const bytes=fs.readFileSync(path.join(ws.site,'assets/img/pc-catalog/battery-dnk.webp'))
  const hash=sha(bytes)
  const area={country:'ZZ',area_ref:uuid(),label:'QA City',mode:'onsite'},market='test-a'
  function fixture(sparse,reference){
    const translations=Object.fromEntries(langs.map((lg,i)=>{
      const [name,desc,label,fit]=data[i],title=name+(sparse?' (B)':reference?' (R)':'')
      return [lg,{title,description:sparse?title:desc,specs:sparse?[]:[{label,value:'24 mm'},{label:'QA & Test',value:'A & B'}],
        compatibility:sparse?[]:[fit],media:[{type:'image',width:960,height:720,alt:title,sha256:hash}]}]
    }))
    return {ref:uuid(),approval_ref:uuid(),revision:1,status:'public',model:uuid(),version:7,previous:[],expires:expires(1800),
      browse:{brand:'QA Lab',brand_en:'QA Lab',category:reference?'accessory':'other',flows:reference?['parts']:['buy'],reference_only:reference},translations,assets:{[hash]:'image/webp'}}
  }
  const items=[fixture(false,false),fixture(true,true),fixture(false,true)]
  const doc={schema:1,revision:1,items},pin={revision:1,sha256:sha(JSON.stringify(doc))}
  const write=(name,v)=>fs.writeFileSync(path.join(ws.data,name),JSON.stringify(v),{flag:'wx'})
  write('pc-gateway.json',{enabled:true,origin:ws.base,targets:[{origin:ws.mockURL,host:'pc-intl.example.invalid',markets:[market,'test-cn']}],
    pages:{catalog:true,account:true,checkout:true,orders:true,services:{parts:true,rent:true,buy:true,develop:true,skills:true,support:true},publication:pin}})
  write('pc-public.json',doc)
  write('pc-public-status.json',{...pin,expires:expires(210),withdrawn:[],blocked_media:[]})
  fs.mkdirSync(path.join(ws.data,'pc-media'))
  fs.writeFileSync(path.join(ws.data,'pc-media',hash),bytes,{flag:'wx'})
  const subject=uuid(),offer=uuid(),variant=uuid()
  ws.mountPC(async(req,res)=>{
    const u=new URL(req.url,ws.base),[,pc,ver,code,...bits]=u.pathname.split('/'),endpoint=bits.join('/'),lg=u.searchParams.get('locale')||'zh'
    const send=(data,st=200)=>{
      res.writeHead(st,{'content-type':'application/json','cache-control':'no-store'})
      res.end(JSON.stringify({data,error:st===200?null:{code:'REGION_UNAVAILABLE'},meta:{request_id:uuid(),market:code==='markets'?null:code}}))
    }
    if(code==='markets')return send({items:published?[
      {code:market,label:'QA Zone',country:'ZZ',location_required:true,features:{buy:true}},
      {code:'test-cn',label:'QA CN',country:'CN',location_required:true,features:{}}
    ]:[]})
    if(code!==market){unexpected.push('unexpected market');return send(null,404)}
    if(req.method!=='GET'&&!['availability','orders/preview'].includes(endpoint)){
      unexpected.push('unexpected write');return send(null,403)
    }
    if(endpoint==='context')return send({region:'INTL',market,area,subject_ref:subject,csrf_token:uuid(),session_state:'guest',checkout_flows:['buy']})
    if(endpoint==='service-areas')return send({items:[area],next_cursor:null})
    if(endpoint==='categories/tree')return send({roots:[]})
    if(endpoint==='brands'||endpoint.endsWith('/related'))return send({items:[],next_cursor:null})
    const v=items[0].translations[lg],product={...v,public_id:items[0].ref,brand:{label:'QA Lab'},summary:'QA module',
        media:v.media.map(m=>({...m,src:'/media/pc/'+hash})),flows:['buy'],
        variants:[{flow:'buy',mode:area.mode,offer_ref:offer,variant_ref:variant,label:'QA Standard',plans:[]}],allowed_actions:[]}
    if(endpoint==='products')return send({items:[product],sorts:['relevance'],next_cursor:null})
    if(endpoint==='products/'+product.public_id)return send(product)
    if(endpoint==='offerings/'+offer)return send({public_id:product.public_id,variant_ref:variant,mode:area.mode})
    if(req.method==='POST'&&['availability','orders/preview'].includes(endpoint)){
      let raw='';for await(const c of req)raw+=c
      const input=JSON.parse(raw),plan=input.plan||input,line=input.items?.[0]||input
      const qty=plan.quantity||line.quantity
      if(plan.area_ref!==area.area_ref||plan.mode!==area.mode||plan.flow!=='buy'||line.offer_ref!==offer||line.variant_ref!==variant||!Number.isInteger(qty)) {
        unexpected.push('invalid offer or service area');return send(null,400)
      }
      if(endpoint==='availability'){
        if(input.public_id!==product.public_id)unexpected.push('product')
        if(qty>2)return send({decision:'UNAVAILABLE',allowed_actions:[],expires_at:expires(60)})
        return send({decision:'CHECKOUT',allowed_actions:['preview'],expires_at:expires(60),price:{money:{currency:'USD',exponent:2,amount_minor:'76000'},kind:'transaction',unit:'unit'}})
      }
      previews.push(qty)
      const total=String(qty*76000)
      return send({items:[{offer_ref:offer,quantity:qty,line_minor:total}],
          totals:{currency:'USD',exponent:2,goods_minor:total,order_due_minor:total,funds_required_minor:total,
          discount_minor:'0',tax_extra_minor:'0',delivery_minor:'0',service_minor:'0',deposit_separate_minor:'0'},
          expires_at:expires(120),requires_login:true,allowed_methods:[],can_submit:false})
    }
    unexpected.push(req.method+' '+endpoint)
    return send(null,503)
  })
  await ws.start()
  const info=await browserSession({allowed:[ws.base],width:1440,height:920},async(page,metrics)=>{
    page.setDefaultTimeout(4000)
    const ready=()=>page.evaluate(async()=>{await window.Pc.ready;return [document.documentElement.dataset.pcDisplayRegion,window.Pc.context?.region||null]})
    async function expectView(region,actual=null){
      assert.deepEqual(await ready(),[region,actual])
      const label=await page.locator('[data-pc-location]').first().innerText()
      const lang=await page.locator('html').getAttribute('data-lang')
      const expected=actual ? area.label : region==='CN'?'国内版':{en:'International',ja:'国際版',zh:'国际版'}[lang]
      assert.equal(label.trim(),expected)
      checks.push([new URL(page.url()).pathname,region,actual])
    }
    await page.goto(ws.base+'/')
    await expectView('INTL')
    await page.locator('a[data-pc-nav=products]').first().click()
    await page.waitForURL('**/products/')
    await expectView('INTL')
    for(const [lg,region] of [['en','INTL'],['zh','CN'],['ja','INTL'],['zh','CN']]){
      await page.locator('a[data-lang-set='+lg+']').first().click()
      await page.waitForURL(ws.base+(lg==='zh'?'':'/'+lg)+'/products/')
      await expectView(region)
    }
    // 暂无市场时展示国家偏好。确认浏览偏好绝不能激活业务上下文。
    published=false
    await page.locator('main [data-pc-location]').first().click()
    const pref=page.locator('dialog.pc-area-browse')
    assert.equal(await pref.locator('select').first().inputValue(),'CN')
    await pref.locator('button[type=submit]').click()
    assert.equal(await page.evaluate(()=>Pc.context),null)
    await page.locator('main [data-pc-location]').first().click()
    await pref.locator('footer button').first().click()
    assert.equal((await page.locator('main [data-pc-location]').first().innerText()).trim(),'全球')
    published=true
    page.on('dialog',d=>d.accept())
    for(const lg of langs)for(const width of [1440,375]){
      await page.setViewportSize({width,height:width===375?812:920})
      const prefix=lg==='zh'?'':'/'+lg
      for(const mode of ['public','sparse','reference','market']){
        const ix=mode==='sparse'?1:mode==='reference'?2:0
        const title=items[ix].translations[lg].title
        await page.evaluate(()=>sessionStorage.clear())
        const nav=await page.goto(ws.base+prefix+'/products/',{waitUntil:'domcontentloaded'});assert.equal(nav.status(),200,'catalog')
        await expectView(lg==='zh'?'CN':'INTL')
        if(mode==='market'){
          await page.locator('main [data-pc-location]').first().click()
          const markets=page.locator('dialog.pc-area select').first()
          await markets.locator('option').nth(2).waitFor({state:'attached'})
          assert.equal(await markets.locator('option').nth(1).getAttribute('value'),lg==='zh'?'test-cn':market)
          assert.equal(await markets.inputValue(),'')
          await markets.selectOption(market)
          await page.locator('dialog.pc-area .pc-area-list button').first().click()
          await page.locator('dialog.pc-area').waitFor({state:'hidden'})
          await expectView('INTL','INTL')
        }
        const container=mode==='market'?'#pc-content':'#pc-public'
        const card=page.locator(container+' .pc-title').filter({hasText:title}).first()
        try{
            await card.click()
            await page.waitForURL('**/products/'+items[ix].ref+'/**')
            await page.locator(container+' img').first().waitFor({state:'visible'})
            await page.locator(container+' img').first().evaluate(el=>el.decode())
            const record=await page.locator(container).evaluate((box,[desc,fit])=>{
                const text=box.innerText,first=box.querySelector('.pc-spec'),img=box.querySelector('img')
                return {description:text.includes(desc),spec:text.includes('24 mm'),fit:text.includes(fit),brand:text.includes('QA Lab'),
                    exact:text.includes('QA & Test')&&text.includes('A & B'),
                    image:img?.naturalWidth>0,firstSpecY:first?.getBoundingClientRect().top,imageY:img?.getBoundingClientRect().top,
                    heading:document.querySelector('h1').textContent,overflow:document.documentElement.scrollWidth-innerWidth,body:text.slice(0,320)}
            },[data[langs.indexOf(lg)][1],data[langs.indexOf(lg)][3]])
            assert.equal(record.heading,title)
            if(mode==='sparse'){
              assert.equal(record.spec,false)
              assert.match(record.body,/暂未发布|not been published|未公開/)
            }
            if(mode==='market')await page.locator('.pc-supply button.pc-primary').waitFor()
            rows.push({lg,width,mode,...record})
            if(lg==='zh')await page.screenshot({path:path.join(out,mode+'-'+width+'.jpg'),type:'jpeg',quality:80,fullPage:true})
            if(mode==='market'){
              const review=page.locator('.pc-supply button.pc-primary')
              const quantity=page.locator('.pc-supply input[type=number]')
              await quantity.fill('3')
              await page.locator('.pc-supply .pc-notice a[href$="/products/"]').waitFor()
              assert.equal(await review.count(),0)
              await quantity.fill('2')
              await review.waitFor()
              assert.match(await page.locator('.pc-supply').innerText(),/USD 760\.00/)
              await review.click()
              await page.waitForURL('**/checkout/')
              await page.locator('#pc-content a[href*="/account/login/"][href*="next="]').waitFor()
              assert.equal(await page.locator('input[name=qty0]').inputValue(),'2')
              assert.match(await page.locator('#pc-content').innerText(),/USD 1,520\.00/)
              assert.equal(await page.locator('#pc-content input[name=phone]').count(),0)
              assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
              if(lg==='zh')await page.screenshot({path:path.join(out,'checkout-'+width+'.jpg'),type:'jpeg',quality:80,fullPage:true})
              if(lg==='en'&&width===1440){
                await page.locator('a[data-lang-set=zh]').first().click()
                await page.waitForURL(ws.base+'/checkout/')
                await expectView('INTL','INTL')
                await page.locator('#pc-content a[href*="/account/login/"][href*="next="]').waitFor()
              }
            }else assert.equal(await page.locator('.pc-supply').count(),0)
        }catch(e){console.error(lg,width,mode,unexpected);throw e}
      }
    }
  })
  console.log(JSON.stringify({browser:info.browser,blocked:info.blocked,errors:info.errors,rows:rows.length,views:checks.length,previews,unexpected}))
  fs.writeFileSync(path.join(out,'detail.json'),JSON.stringify({browser:info.browser,blocked:info.blocked,rows,errors:info.errors,checks,previews,unexpected},null,2))
  assert.equal(info.blocked,0)
  assert.equal(rows.length,24)
  assert.equal(info.errors.length,0)
  assert.deepEqual(unexpected,[])
  assert.deepEqual(previews,Array(7).fill(2))
  for(const r of rows){
    assert.equal(r.overflow,0,r.mode)
    assert.ok(r.image)
    if(r.mode!=='sparse')assert.ok(r.description&&r.spec&&r.fit&&r.exact,r.mode)
    assert.ok(r.brand,'missing approved brand in '+r.mode)
  }
})
