'use strict';

const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const money = value => Number(value).toFixed(2).replace(/0+$/, '').replace(/\.$/, '') + '억';
const newestFirst = items => items.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
const bloggerPosts = blogger => newestFirst(blogger.scope === 'category'
  ? blogger.posts.filter(post => post.categoryNo === blogger.feedCategoryNo) : blogger.posts);
const link = (url, label = '원문 보기') => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`;
const linkedText = text => text.split(/(https?:\/\/[^\s<>]+)/g)
  .map(part => /^https?:\/\//.test(part) ? link(part, part) : esc(part)).join('');


const articleKey = url => {
  try {
    const u = new URL(url);
    const blog = u.hostname.replace(/^m\./, '') === 'blog.naver.com';
    if (blog && /PostView\.naver$/.test(u.pathname)) return 'blog.naver.com/'+u.searchParams.get('blogId')+'/'+u.searchParams.get('logNo');
    return u.hostname.replace(/^m\./, '')+u.pathname.replace(/\/$/, '');
  } catch { return String(url); }
};
const articleSummaries = new Map();
for (const item of [...DATA.seoul, ...DATA.news, ...DATA.bloggers.flatMap(b => b.posts)]) {
  const key = articleKey(item.url), prior = articleSummaries.get(key) || {};
  articleSummaries.set(key, {
    detailSummary: item.detailSummary || prior.detailSummary,
    summary: item.summary || prior.summary
  });
}
function articleSummaryText(item) {
  const shared = articleSummaries.get(articleKey(item.url)) || {};
  return item.detailSummary || shared.detailSummary || item.summary || shared.summary || '';
}
function articleSummaryHtml(item) {
  const text = articleSummaryText(item);
  if (!text) return '<p class="summary-empty">요약이 아직 등록되지 않았습니다.</p>';
  return text.split(/\n\n+/).map(block => {
    const [heading, ...body] = block.split('\n');
    return /^\d+\.\s/.test(heading)
      ? '<section class="article-summary-section"><h4>'+esc(heading)+'</h4><p>'+esc(body.join('\n'))+'</p></section>'
      : '<p>'+esc(block)+'</p>';
  }).join('');
}
// Display a compact, source-verified photo collage. Never infer missing images.
function blogPhoto(p){
 const sources=Array.isArray(p.images) && p.images.length ? p.images : p.image ? [p.image] : [];
 const urls=[...new Set(sources)].filter(src=>{
   if(typeof src!=='string')return false;
   try{const u=new URL(src);return u.protocol==='https:'&&u.hostname==='mblogthumb-phinf.pstatic.net'}
   catch{return false}
 }).slice(0,4);
 if(!urls.length)return '';
 const count=urls.length;
 const extra=Math.max(0,Math.floor(Number(p.imageCount)||count)-count);
 const tiles=urls.map((src,i)=>{
   const extraBadge=(i===count-1&&extra>0)?'<span class="blog-collage-extra" aria-hidden="true">+'+extra+'</span>':'';
   return '<a class="blog-collage-cell" href="'+esc(p.url)+'" target="_blank" rel="noopener noreferrer" aria-label="블로그 원문 이미지 '+(i+1)+' 보기"><img data-src="'+esc(src)+'" alt="블로그 본문 이미지 '+(i+1)+'" width="150" height="88" loading="lazy" decoding="async">'+extraBadge+'</a>';
 }).join('');
 return '<figure class="blog-collage blog-collage-n'+count+'"><div class="blog-collage-grid">'+tiles+'</div><figcaption>원문 이미지 '+count+'장'+(extra>0?' 외 '+extra+'장':'')+' · 누르면 원문으로 이동</figcaption></figure>';
}
const articleOriginal = item => '<a class="article-original" href="'+esc(item.url)+'" target="_blank" rel="noopener noreferrer">원문 보기 ↗</a>';

// Keep existing visitor preferences and locally saved premium history.
const HISTORY_KEY = 'bukahyeon-premium-weekly-v8';
const SEEN_KEY = 'bukahyeon_dashboard_seen_v1';
function readStored(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; }
  catch { return fallback; }
}
const contentIds = {
  news: DATA.news.map(item => item.url),
  seoul: DATA.seoul.map(item => item.url),
  blogs: DATA.bloggers.flatMap(blogger => bloggerPosts(blogger).map(post => post.url)),
  chat: CHAT_POSTS.flatMap(post => [...(post.summary ? [post.id] : []), ...(post.satire ? ['satire:'+post.date] : [])])
};
const storedSeen = readStored(SEEN_KEY, {});
const seenIds = Object.fromEntries(Object.entries(contentIds).map(([key, ids]) =>
  [key, Array.isArray(storedSeen[key]) ? storedSeen[key] : ids.slice()]));
let newIds = {};
function refreshNewIds() {
  for (const [key, ids] of Object.entries(contentIds)) {
    newIds[key] = new Set(ids.filter(id => !seenIds[key].includes(id)));
  }
}
function saveSeen() {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify(seenIds)); } catch { /* Browsing works without storage. */ }
}
function markSectionViewed(key) {
  seenIds[key] = contentIds[key].slice();
  saveSeen();
}
const newMark = () => '<span class="new-flag" aria-label="새로 등록된 글">NEW</span>';
const badgeIfNew = (key, id) => newIds[key]?.has(id) ? newMark() : '';
const badgeCount = key => newIds[key]?.size ? newMark() : '';
saveSeen();
refreshNewIds();

function snapshot(zone) {
  const values = DATA.price[zone].values;
  return {
    count: values.length, min: Math.min(...values), max: Math.max(...values),
    avg: values.reduce((sum, value) => sum + value, 0) / values.length
  };
}
function premiumCollectionDelayed() {
  return PREMIUM_COLLECTION_STATUS.status === 'failed_preserved' &&
    PREMIUM_COLLECTION_STATUS.attemptDate > PREMIUM_BASE_DATE;
}
function premiumHistory(zone) {
  // Public records are stored in index.html. Preserve local earlier records as fallback.
  const stored=readStored(HISTORY_KEY,{});
  const local=Array.isArray(stored[zone])?stored[zone]:[];
  const shared=Array.isArray(PREMIUM_DAILY_HISTORY?.[zone])?PREMIUM_DAILY_HISTORY[zone]:[];
  const base={date:PREMIUM_BASE_DATE,value:snapshot(zone).avg};
  const dates=new Map();
  for(const record of [...local,...shared,base]){
    if(record&&/^20\d{2}-\d{2}-\d{2}$/.test(record.date)&&Number.isFinite(+record.value)&&+record.value>0)
      dates.set(record.date,{date:record.date,value:+record.value});
  }
  return [...dates.values()].sort((a,b)=>a.date.localeCompare(b.date));
}
const latestPremium = zone => premiumHistory(zone).at(-1);
function weeklyComparison(zone) {
  const series = premiumHistory(zone);
  const latest = series.at(-1);
  const date = new Date(latest.date + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() - 7);
  const previous = series.find(item => item.date === date.toISOString().slice(0, 10));
  if (!previous) return null;
  const diff = latest.value - previous.value;
  return { diff, percent: 100 * diff / previous.value };
}
function changeHtml(zone) {
  const change = weeklyComparison(zone);
  if (!change) return '<span class="delta">지난주 대비<b>비교 자료 없음</b></span>';
  const direction = change.diff > 0 ? 'up' : change.diff < 0 ? 'down' : 'flat';
  const sign = change.diff > 0 ? '+' : '';
  return `<span class="delta ${direction}">지난주 대비<b>${sign}${money(change.diff)} (${sign}${change.percent.toFixed(1)}%)</b></span>`;
}
// Daily chart: plot recorded survey dates on a calendar axis.
function trendChart(zone, compact = false) {
  const history=premiumHistory(zone);
  if(!history.length)return '<div class="trend-empty">일별 조사 기록이 없습니다.</div>';
  const MS=86400000, days=compact?14:30;
  const endMs=Date.parse(history.at(-1).date+'T00:00:00Z');
  const startMs=endMs-(days-1)*MS;
  const sample = history
    .map(point => ({ ...point, ms: Date.parse(point.date + 'T00:00:00Z') }))
    .filter(point => point.ms >= startMs && Number.isFinite(point.value));
  const W=510,H=compact?102:194,L=compact?18:28,R=compact?18:24,T=compact?13:18,B=compact?13:30;
  const values=sample.map(p=>p.value), min=Math.min(...values), max=Math.max(...values);
  const margin=min===max?.35:Math.max(.08,(max-min)*.22),lo=min-margin,hi=max+margin;
  const x=ms=>L+(ms-startMs)/((days-1)*MS)*(W-L-R);
  const y=v=>T+(hi-v)/(hi-lo)*(H-T-B);
  const points=sample.map(p=>({...p,x:x(p.ms),y:y(p.value)}));
  const lines=points.slice(1).map((p,i)=>{
    const prior=points[i];
    return p.ms-prior.ms===MS
      ?`<line x1="${prior.x.toFixed(1)}" y1="${prior.y.toFixed(1)}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}" stroke="#287655" stroke-width="${compact?5:3}" stroke-linecap="round"/>`
      :'';
  }).join('');
  const marks=points.map(p=>`<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${compact?7:5}" fill="white" stroke="#287655" stroke-width="${compact?4:3}"><title>${esc(p.date)} 평균 P ${esc(money(p.value))}</title></circle>`).join('');
  const ticks=(compact?[0,days-1]:[0,7,14,21,days-1]).map((d,i,arr)=>{
    const ms=startMs+d*MS,xx=x(ms).toFixed(1),label=new Date(ms).toISOString().slice(5,10).replace('-','/');
    return `<line x1="${xx}" y1="${T}" x2="${xx}" y2="${H-B}" stroke="#e3ebe5"/>`+
    (compact?'':`<text x="${xx}" y="${H-7}" text-anchor="${i===0?'start':i===arr.length-1?'end':'middle'}" font-size="12" fill="#70847a">${label}</text>`);
  }).join('');
  const first=new Date(startMs).toISOString().slice(5,10).replace('-','/');
  const last=new Date(endMs).toISOString().slice(5,10).replace('-','/');
  return `<svg class="${compact?'compact-spark':'trend-svg'}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${zone}구역 최근 ${days}일 일별 프리미엄 추이, 표시 ${sample.length}일">
    <line x1="${L}" y1="${H-B}" x2="${W-R}" y2="${H-B}" stroke="#d6e4da"/>${ticks}${lines}${marks}</svg>
    <div class="trend-meta"><span>${first}</span><span>${last}</span></div>
    ${compact?'':`<p class="daily-chart-note">실제 조사 ${sample.length}일 · 미조사일은 비워 둡니다.${sample.length<2?' 기록이 더 쌓이면 일별 변화를 비교할 수 있습니다.':''}</p>`}`;
}

// Make use of empty space in existing card frames, without stretching the grid.
function fitHomePreview(id, baseMarkup, fullMarkup) {
  const area=$(id);
  area.style.maxHeight='';
  area.innerHTML=baseMarkup;
  const available=area.clientHeight;
  if(!available)return;
  area.style.maxHeight=available+'px';
  area.innerHTML=fullMarkup;
  while(area.children.length>1 && area.scrollHeight>area.clientHeight+1) area.lastElementChild.remove();
}

function homeTiles() {
  $('newsNew').innerHTML = badgeCount('news') || badgeCount('seoul');
  $('blogsNew').innerHTML = badgeCount('blogs');
  $('chatNew').innerHTML = badgeCount('chat');
  const dates = [...DATA.news, ...DATA.seoul, ...DATA.bloggers.flatMap(bloggerPosts), ...CHAT_POSTS]
    .map(item => item.date).filter(Boolean).sort();
  $('updatedDate').textContent = dates.length ? `최근 등록 ${dates.at(-1).replaceAll('-', '.')}` : '등록 자료 없음';
  const unread = Object.values(newIds).reduce((sum, ids) => sum + ids.size, 0);
  $('updateNew').textContent = unread ? `새로 등록 ${unread}건` : '북아현 소식 모아보기';
  $('newsTile').innerHTML = newestFirst(DATA.news).slice(0, 3).map(item =>
    `<div class="minirow"><div class="desc"><small>${esc(item.date.slice(5).replace('-', '.'))} · ${esc(item.source)}</small><span class="row-title">${badgeIfNew('news', item.url)}${esc(item.title)}</span></div></div>`).join('');
  const blogMarkup = DATA.bloggers.slice(0, 6).map(blogger => {
    const posts = bloggerPosts(blogger);
    return `<div class="minirow blog-row"><div class="desc"><span class="row-title" title="${esc(blogger.name)}">${posts.some(post => newIds.blogs.has(post.url)) ? newMark() : ''}${esc(blogger.name)}</span></div><span class="pill">${posts.length}건</span></div>`;
  }).join('');
  const chatMarkup = newestFirst(CHAT_POSTS).filter(post => post.summary).slice(0, 5).map(post =>
    `<div class="minirow"><div class="desc"><small>${esc(post.date.slice(5).replace('-', '.'))} 브리핑</small><span class="row-title">${badgeIfNew('chat', post.id)}${esc(post.title.replace(/^.*?·\s*/, ''))}</span></div></div>`).join('') || '<p class="empty">등록된 요약 없음</p>';
  $('priceTile').innerHTML = `<div class="pricegrid">${['3', '2'].map(zone =>
    `<div class="pricebox ${zone === '3' ? 'primary' : ''}"><small>${zone}구역</small><strong>${money(latestPremium(zone).value)}</strong>${weeklyComparison(zone) ? changeHtml(zone) : '<span class="delta">전주 비교 자료 없음</span>'}</div>`).join('')}</div>
    <div class="compact-trend"><span class="compact-trend-label">3구역 일별 P 추이 · 최근 14일</span>${trendChart('3', true)}</div>
    <p class="source-date">P 조사 ${esc(PREMIUM_BASE_DATE.replaceAll('-', '.'))}${premiumCollectionDelayed() ? ' · 재수집 지연' : ''}</p>`;
  // Fit within the original card footprint, keeping the same two-by-two grid.
  // Use the actual DOM row nodes for baseline rather than cutting their HTML.
  const b=document.createElement('div');
  b.innerHTML=blogMarkup;
  const c=document.createElement('div');
  c.innerHTML=chatMarkup;
  fitHomePreview('blogTile',Array.from(b.children).slice(0,4).map(el=>el.outerHTML).join(''),blogMarkup);
  fitHomePreview('chatTile',Array.from(c.children).slice(0,3).map(el=>el.outerHTML).join(''),chatMarkup);

}

// Manually published hot issues only. Never promote news posts automatically.
const approvedHotIssues=()=>HOT_ISSUES.filter(item=>item && item.title && /^\d{4}-\d{2}-\d{2}$/.test(item.date||''))
  .slice().sort((a,b)=>b.date.localeCompare(a.date));
function hotIssueRows(q='',selectedId=''){
 const items=approvedHotIssues().filter(item=>(!selectedId||item.id===selectedId)&&(!q||[item.title,item.summary||'',item.body||'',item.date].join(' ').toLowerCase().includes(q)));
 if(selectedId&&!items.length)return '<div class="news-empty">해당 핫이슈를 찾을 수 없습니다.</div>';
 if(!items.length)return '<div class="news-empty">'+esc(q?'검색 결과가 없습니다.':'아직 등록된 핫이슈가 없습니다.')+'</div>';
 return items.map(item=>{
   const full=typeof item.body==='string'?item.body.trim():'';
   const body=full?'<div class="hot-issue-body">'+full.split(/\n\n+/).map(chunk=>'<p>'+esc(chunk)+'</p>').join('')+'</div>':'';
   const attachments=Array.isArray(item.images)?item.images.filter(img=>img && typeof img.src==='string' && /^assets\/hot-issues\/[\w-]+\/\d+\.webp$/.test(img.src)):[];
   const gallery=attachments.map(img=>'<figure class="hot-issue-attachment"><a href="'+esc(img.src)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc((img.alt||'첨부자료')+' 원본 이미지 보기')+'"><img src="'+esc(img.src)+'" alt="'+esc(img.alt||'첨부자료')+'" loading="lazy" decoding="async" width="1536" height="864"></a><figcaption>'+esc(img.alt||'첨부자료')+'</figcaption></figure>').join('');
   const image=typeof item.image==='string' && item.image.startsWith('https://')?'<figure class="hot-issue-attachment"><a href="'+esc(item.image)+'" target="_blank" rel="noopener noreferrer" aria-label="첨부 안내문 원본 이미지 보기"><img src="'+esc(item.image)+'" alt="'+esc(item.imageAlt||'첨부 안내문')+'" loading="lazy" decoding="async" width="1086" height="1536"></a><figcaption>첨부 안내문 · 이미지를 누르면 원본으로 열립니다.</figcaption></figure>':'';
   const url=typeof item.url==='string' && item.url.startsWith('https://') && item.url!==item.image?'<a class="hot-issue-original" href="'+esc(item.url)+'" target="_blank" rel="noopener noreferrer">관련 원문 보기 ↗</a>':'';
   return '<article class="news-card hot-issue-card"><div class="news-meta"><span class="news-tag">HOT ISSUE</span><time>'+esc(item.date.replaceAll('-','.'))+'</time>'+hotIssueShareButton(item)+'</div><h3 class="news-headline">'+esc(item.title)+'</h3>'+
    (item.summary?'<p>'+esc(item.summary)+'</p>':'')+
    (body||image||gallery||url?'<details class="hot-issue-details"'+(selectedId?' open':'')+'><summary>첨부자료 자세히 보기</summary>'+body+image+gallery+url+'</details>':'')+'</article>';
 }).join('');
}
function hotIssueShareButton(item){
 return '<button type="button" class="hot-issue-share-button" data-hot-share="'+esc(item.id)+'" title="핫이슈 공유" aria-label="'+esc(item.title+' 공유')+'">'+chatShareIcon+'<span>공유</span></button>';
}
function hotIssueDetail(id){
 return '<div class="hot-issue-route-actions"><a href="#hot">← 핫이슈 전체 목록</a></div><div class="news-cards">'+hotIssueRows('',id)+'</div>';
}
function shareHotIssue(id){
 const post=approvedHotIssues().find(item=>item.id===id);if(!post)return;
 const link=new URL('./',location.href);link.hash='hot/'+post.id;
 const dialog=$('pwaDialog'),body=$('pwaBody'),status=$('pwaStatus');
 $('pwaTitle').textContent='핫이슈 공유';
 status.textContent='';
 body.innerHTML='<p><strong>'+esc(post.title)+'</strong></p><input class="pwa-link" id="hotShareUrl" readonly aria-label="핫이슈 공유 주소" value="'+esc(link.href)+'"><div class="pwa-buttons"><button type="button" id="hotShareCopy">주소 복사</button>'+(navigator.share?'<button type="button" id="hotShareNative">카카오톡 등 공유</button>':'')+'</div>';
 if(!dialog.open)dialog.showModal();
 const field=$('hotShareUrl');
 $('hotShareCopy').addEventListener('click',async()=>{
   try{await navigator.clipboard.writeText(link.href);status.textContent='주소를 복사했습니다.';}
   catch{field.focus();field.select();status.textContent='선택된 주소를 직접 복사해 주세요.';}
 });
 $('hotShareNative')?.addEventListener('click',async()=>{
   try{await navigator.share({title:post.title,text:post.title,url:link.href});}
   catch(error){if(error.name!=='AbortError')status.textContent='주소 복사로 공유해 주세요.';}
 });
}
function hotIssueKstDate(){
 return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
}
const HOT_POPUP_SKIP_KEY='bukahyeon_hot_popup_skip_day_v1';
let hotPopupShown=false;
function showHotIssuePopup(){
 if(hotPopupShown || location.hash || document.getElementById('dashboard').hidden)return;
 const latest=approvedHotIssues()[0];
 if(!latest)return;
 try{if(localStorage.getItem(HOT_POPUP_SKIP_KEY)===hotIssueKstDate())return}catch{}
 const dialog=document.getElementById('hotIssueDialog');
 if(!dialog || dialog.open)return;
 document.getElementById('hotIssuePopupDate').textContent=latest.date.replaceAll('-','.');
 document.getElementById('hotIssuePopupHeading').textContent=latest.title;
 const brief=(latest.summary||latest.body||'').trim();
 document.getElementById('hotIssuePopupSummary').textContent=brief.length>210?brief.slice(0,210).trimEnd()+'…':brief;
 document.getElementById('hotIssuePopupSummary').hidden=!brief;
 hotPopupShown=true;
 dialog.showModal();
}
function closeHotIssuePopup(){
 const dialog=document.getElementById('hotIssueDialog');
 if(dialog?.open)dialog.close();
}
document.getElementById('hotIssueClose').addEventListener('click',closeHotIssuePopup);
document.getElementById('hotIssueDismiss')?.addEventListener('click',closeHotIssuePopup);
document.getElementById('hotIssueSkipToday').addEventListener('click',()=>{
 try{localStorage.setItem(HOT_POPUP_SKIP_KEY,hotIssueKstDate())}catch{}
 closeHotIssuePopup();
});
document.getElementById('hotIssueMore').addEventListener('click',closeHotIssuePopup);

let newsMode = '최근소식';
const NEWS_TABS=['최근소식','핫이슈','서울 정비사업'];
function newsRows(){
 const q=(document.getElementById('nq')?.value||'').trim().toLowerCase();
 // News, blogs and public cafe posts stay together in recent news.
 // Hot issues use the separate user-managed HOT_ISSUES dataset only.
 if(newsMode==='핫이슈')return hotIssueRows(q);
 const records=newsMode==='서울 정비사업'
   ? DATA.seoul.map(x=>({...x,kind:'뉴스',area:'서울 정비사업',originSection:'seoul'}))
   : DATA.news.map(x=>({...x,originSection:'news'}));
 const seen=new Set();
 const items=records.filter(x=>{
   if(!x.url||seen.has(x.url))return false;
   seen.add(x.url);
   return !q||(x.title+' '+x.source+' '+(x.summary||'')+' '+(x.area||'')+' '+(x.kind||'')).toLowerCase().includes(q);
 }).sort((a,b)=>(b.date||'').localeCompare(a.date||''));
 if(!items.length){
  const message=q?'검색 결과가 없습니다.':newsMode==='핫이슈'?'선정된 핫이슈가 없습니다. 확인된 주요 사안을 별도로 등록하면 여기에 표시됩니다.':'등록된 '+newsMode+' 소식이 없습니다.';
  return '<div class="news-empty">'+esc(message)+'</div>';
 }
 return items.map(x=>`<a class="news-card" target="_blank" rel="noopener noreferrer" href="${esc(x.url)}" aria-label="게시글 원문 열기: ${esc(x.title)}"><div class="news-meta"><span class="news-tag">${x.kind==='뉴스'?'NEWS':x.kind==='블로그'?'BLOG':esc(x.kind||'소식')}</span>${badgeIfNew(x.originSection==='seoul'?'seoul':'news',x.url)}<time>${esc((x.date||'').replaceAll('-','.'))}</time><span>·</span><span>${esc(x.source)}</span><span class="origin-note">· ${esc(x.area||'북아현')} · 원문 바로가기 ↗</span></div><div class="news-headline">${esc(x.title)}</div><p>${esc(x.summary||'관련 보도를 원문에서 확인할 수 있습니다.')}</p></a>`).join('');
}
function newsDetail(){
 return `<div class="news-filter" role="group" aria-label="소식 분류">${NEWS_TABS.map(t=>`<button type="button" class="news-chip ${t===newsMode?'selected':''}" data-news-mode="${t}" aria-pressed="${t===newsMode}">${t}</button>`).join('')}</div><div class="seoul-search"><input id="nq" type="search" placeholder="북아현3구역 · 조합 · 이주 등 검색" aria-label="최근소식 검색"></div><div class="news-cards" id="newsItems">${newsRows()}</div>`;
}

function blogPostCard(p){
 return '<details class="post article-brief"><summary>'+badgeIfNew('blogs',p.url)+esc(p.title)+(p.date?'<small> ('+esc(p.date)+')</small>':'')+'</summary><div class="article-summary">'+blogPhoto(p)+articleSummaryHtml(p)+articleOriginal(p)+'</div></details>';
}
function authorCards(items){
 return items.map(b=>'<div class="author"><h3><a class="blogger-direct-title" href="#blog/'+esc(b.id)+'">'+esc(b.name)+'</a> '+(bloggerPosts(b).slice(0,5).some(p=>newIds.blogs.has(p.url))?newMark():'')+'</h3><a class="blogger-direct-shortcut" href="#blog/'+esc(b.id)+'">이 블로거만 보기 ↗</a>'+bloggerPosts(b).slice(0,5).map(blogPostCard).join('')+'<div class="bottom">'+link(b.url,b.scope==='category'?'재개발 글 전체 보기 ↗':'블로그 모든 글 보기 ↗')+'</div></div>').join('');
}
function blogDetail(){return '<div class="filter"><input id="blogq" placeholder="블로거 이름·글 제목 검색" aria-label="블로그 검색"></div><div class="author-grid" id="authors">'+authorCards(DATA.bloggers)+'</div>'}
function bloggerDetail(b){
 const posts=bloggerPosts(b);
 return '<div class="blogger-route-actions"><a href="#blogs">← 블로그 전체 목록</a><button type="button" data-blog-share="'+esc(b.id)+'"><svg class="blogger-share-icon" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.6 6.6-4.2m-6.6 7 6.6 4.2"/></svg><span>주소 공유</span></button></div><div class="author blogger-solo"><h3>'+esc(b.name)+'</h3><p class="blogger-solo-caption">최신 글 '+Math.min(posts.length,5)+'개 · 제목을 눌러 요약 보기</p>'+posts.slice(0,5).map(blogPostCard).join('')+'<div class="bottom">'+link(b.url,b.scope==='category'?'해당 카테고리 모든 글 보기 ↗':'블로그 모든 글 보기 ↗')+'</div></div>';
}
async function shareBlogger(id){
 const b=DATA.bloggers.find(x=>x.id===id);if(!b)return;
 const u=new URL('./',location.href);u.hash='blog/'+b.id;
 if(navigator.share){try{await navigator.share({title:b.name+' | 북아현 블로그',url:u.href});return}catch(e){if(e.name==='AbortError')return}}
 try{await navigator.clipboard.writeText(u.href);alert('주소를 복사했습니다.')}catch{prompt('아래 링크를 복사하세요.',u.href)}
}

// Date-specific share URLs reuse the existing published briefing data.
const chatShareIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 10.5 6.8-4m-6.8 7 6.8 4"/></svg>';
const CHAT_OPINION_NOTE = '「조합원 대나무숲 · AI 생성 글」\n아현뚜방 대화를 바탕으로 AI가 작성한 풍자·논평입니다. 제기된 의혹은 확인된 사실과 구분해 읽어주세요.';
const chatTypeName = type => type === 'satire' ? '조합원 대나무숲' : '브리핑';
const chatTitle = (post, type) => type === 'satire' ? post.satire.split('\n')[0] : (post.title || '').replace(/^.*?·\s*/, '');
const chatText = (post, type) => type === 'satire' ? post.satire.slice(post.satire.indexOf('\n')+1).trim() : post.summary;
const chatId = (post,type) => type === 'satire' ? 'satire:'+post.date : post.id;
const chatHas = (post,type) => Boolean(type==='satire' ? post.satire : post.summary);
function markChatRead(post,type) {
  if (!post || !chatHas(post,type)) return;
  const id=chatId(post,type);
  if(!seenIds.chat.includes(id)){seenIds.chat.push(id);saveSeen();}
  newIds.chat?.delete(id);
}
function chatShareButton(post,type='briefing'){
  return '<button type="button" class="chat-share-button" data-chat-share="'+esc(post.date)+'" data-chat-type="'+type+'" aria-label="'+esc(post.date+' '+chatTypeName(type)+' 공유')+'" title="'+esc(chatTypeName(type)+' 공유')+'">'+chatShareIcon+'</button>';
}
function chatBody(post) {
  return post.summary.split(/\n\n+/).map(block => {
    const [heading, ...body] = block.split('\n');
    return `<section class="brief-section ${/주요 공지 및 운영진 답변|운영진 직접 답변/.test(heading) ? 'response' : ''}"><h4>${esc(heading)}</h4><p>${linkedText(body.join('\n'))}</p></section>`;
  }).join('');
}
function chatArticleBody(post,type){
  if(type==='briefing')return chatBody(post);
  return '<div class="chat-opinion-note">'+esc(CHAT_OPINION_NOTE)+'</div><div class="chat-opinion-text">'+chatText(post,type).split(/\n\n+/).map(p=>'<p>'+esc(p)+'</p>').join('')+'</div>';
}
function chatActions(post,type,fold=false){
  return '<div class="chat-article-actions"><button type="button" data-chat-share="'+esc(post.date)+'" data-chat-type="'+type+'">'+(type==='satire'?'링크 공유':'공유 · 복사')+'</button>'+(fold?'<button type="button" data-chat-fold>접기 ↑</button>':'')+'</div>';
}
function chatArticle(post,type,open=false){
  const title=chatTitle(post,type);
  return '<div class="chat-share-row chat-type-'+type+'"><details class="chat-brief chat-entry" data-chat-date="'+esc(post.date)+'" data-chat-type="'+type+'"'+(open?' open':'')+'><summary><span class="chat-type-label">'+chatTypeName(type)+'</span> '+badgeIfNew('chat',chatId(post,type))+esc(title)+'</summary><div class="chat-entry-body">'+chatArticleBody(post,type)+chatActions(post,type,true)+'</div></details>'+chatShareButton(post,type)+'</div>';
}
function chatDetail(mode='all') {
  const tabs=[['all','전체'],['briefing','브리핑'],['satire','조합원 대나무숲']];
  const filters='<div class="chat-filter" role="group" aria-label="아현뚜방 글 분류">'+tabs.map(([id,label])=>'<button type="button" data-chat-filter="'+id+'" aria-pressed="'+(mode===id)+'">'+label+'</button>').join('')+'</div>';
  const cards=newestFirst(CHAT_POSTS).map(post=>{
    const types=['briefing','satire'].filter(type=>(mode==='all'||mode===type)&&chatHas(post,type));
    if(!types.length)return '';
    const dateLabel=post.title?.split(/\s*·\s*/)[0]||post.date.replaceAll('-','.');
    return '<article class="chat-date-card"><time datetime="'+esc(post.date)+'">'+esc(dateLabel)+'</time>'+types.map(type=>chatArticle(post,type)).join('')+'</article>';
  }).join('');
  return filters+'<div class="chat-date-list">'+(cards||'<p class="empty">등록된 글이 없습니다.</p>')+'</div>';
}
function chatDayDetail(date,type='briefing') {
  const post=CHAT_POSTS.find(item=>item.date===date);
  const nav='<div class="chat-day-nav"><a href="#chat">다른 날짜 보기</a><button type="button" data-page="home">전체 대시보드 보기</button></div>';
  if(!post||!chatHas(post,type))return '<p class="panel">해당 날짜의 글이 없습니다.</p>'+nav;
  return '<article class="chat-date-card"><time datetime="'+esc(date)+'">'+esc(date.replaceAll('-','.'))+'</time>'+chatArticle(post,type,true)+'</article>'+nav;
}
async function shareChatDay(date,type='briefing') {
  const post=CHAT_POSTS.find(item=>item.date===date);
  if(!post||!chatHas(post,type))return;
  const title=chatTitle(post,type);
  const linkOnly=type==='satire';
  const message=linkOnly?'':'[아현뚜방 '+chatTypeName(type)+'] '+date+'\n'+title+'\n\n'+chatText(post,type);
  const root=new URL('./',location.href),target=new URL(root);
  target.hash=type==='satire'?'chat/satire/'+date:'chat/'+date;
  const shareTarget=linkOnly?new URL('satire/'+date+'.html',root):target;
  const dialog=$('pwaDialog'),body=$('pwaBody'),status=$('pwaStatus');
  $('pwaTitle').textContent=chatTypeName(type)+' 공유';
  status.textContent='';
  body.innerHTML='<p><strong>'+esc(title)+'</strong></p>'+(linkOnly?'':'<textarea class="pwa-link chat-share-text" id="chatShareBody" readonly aria-label="공유할 글" rows="7">'+esc(message)+'</textarea>')+'<input class="pwa-link" id="chatShareUrl" readonly aria-label="글 공유 주소" value="'+esc(shareTarget.href)+'"><div class="pwa-buttons chat-share-actions"><button type="button" id="chatCopyLink">주소 복사</button>'+(linkOnly?'':'<button type="button" id="chatCopyText">본문 복사</button>')+(navigator.share?'<button type="button" id="chatShareNative">공유하기</button>':'')+'</div>';
  if(!dialog.open)dialog.showModal();
  const field=$('chatShareUrl'),area=$('chatShareBody');
  let url=shareTarget.href;
  const copy=async(value,element)=>{
    try{await navigator.clipboard.writeText(value);status.textContent='복사했습니다.'}
    catch{element.focus();element.select();try{status.textContent=document.execCommand('copy')?'복사했습니다.':'선택된 내용을 직접 복사해 주세요.'}catch{status.textContent='선택된 내용을 직접 복사해 주세요.'}}
  };
  $('chatCopyLink').onclick=()=>copy(url,field);
  if($('chatCopyText'))$('chatCopyText').onclick=()=>copy(message,area);
  if($('chatShareNative'))$('chatShareNative').onclick=async()=>{
    try{await navigator.share(linkOnly?{url}:{title,text:message,url})}
    catch(error){if(error.name!=='AbortError')status.textContent=linkOnly?'주소를 복사해 공유해 주세요.':'주소 또는 본문을 복사해 공유해 주세요.'}
  };
  // Satire landing pages expose per-article Open Graph metadata. If a new preview is missing, preserve the direct hash route.
  if(linkOnly){
    const buttons=[$('chatCopyLink'),$('chatShareNative')].filter(Boolean);
    buttons.forEach(button=>button.disabled=true);
    try{
      const response=await Promise.race([fetch(shareTarget.href,{method:'HEAD',cache:'no-cache'}),new Promise(resolve=>setTimeout(()=>resolve(null),1800))]);
      if(response&&response.status===404&&field.isConnected&&$('chatShareUrl')===field){url=target.href;field.value=url;}
    }catch{}finally{buttons.forEach(button=>button.disabled=false);}
  }
  // Keep existing briefing preview URLs for rich Kakao link cards, with hash fallback.
  if(type==='briefing'){
    const preview=new URL('briefing/'+date+'.html',root);
    try{const available=await Promise.race([fetch(preview.href,{method:'HEAD',cache:'no-cache'}).then(r=>r.ok),new Promise(resolve=>setTimeout(()=>resolve(false),1800))]);
      if(available&&field.isConnected&&$('chatShareUrl')===field){url=preview.href;field.value=url;}
    }catch{}
  }
}

function detailTrendChart(z){return '<div class="trend-wrap">'+trendChart(z,false)+'</div>';}

function priceDetail(){let rows=['3','2'].map(z=>{let s=snapshot(z),p=DATA.price[z],latest=latestPremium(z);return `<section class="panel"><h3>북아현${z}구역 · 매물 프리미엄(P)</h3><div class="stats3"><div class="metric"><small>최저 P</small><strong>${money(s.min)}</strong></div><div class="metric accent"><small>평균 프리미엄</small><strong>${money(latest.value)}</strong></div><div class="metric"><small>최대 P</small><strong>${money(s.max)}</strong></div></div><div class="compare">${changeHtml(z)} · 최근 기록일 ${latest.date}</div><p class="source-date">조사 ${esc(PREMIUM_BASE_DATE.replaceAll('-', '.'))} · 등록 표본 ${s.count}건${premiumCollectionDelayed() ? ` · ${esc(PREMIUM_COLLECTION_STATUS.attemptDate.slice(5).replace('-', '.'))} 재수집 지연, 기존 자료 유지` : ''}</p><p class="daily-chart-note">${esc(p.collectionNote || "평형과 권리관계가 서로 다른 매물의 혼합 표본입니다. 전체 시장의 평균과 다를 수 있습니다.")}</p><div class="detail-trend"><h4>일별 평균 P 추이 · 최근 30일</h4>${detailTrendChart(z)}</div><p>${link(p.url,'네이버 부동산 매물 원문 ↗')}</p></section>`}).join('');let near=`<section class="panel"><h3>주변 아파트 최근 확인 실거래 · 전용 84㎡대</h3>${DATA.near.map(x=>`<div class="resultrow"><small>${esc(x.name)}</small><strong class="nearprice">${money(x.price)}</strong><div class="blurb">${esc(x.size)} · 계약 ${esc(x.date)} · ${esc(x.floor)} · ${esc(x.tradeType || (x.name.includes('라첼스')?'입주권 여부 별도 확인':'매매 실거래'))}</div>${link(x.url,'실거래 출처 ↗')}</div>`).join('')}<div class="footer">경희궁자이는 2단지, 마포래미안푸르지오는 2단지 기준입니다. 라첼스의 거래 유형은 각 거래의 출처 표기를 따릅니다. 신고·해제 반영에는 시차가 있을 수 있습니다.</div></section>`;return rows+near}

const routes = {
  news: ['북아현·서대문 최근소식', newsDetail, 'news'],
  seoul: ['서울 정비사업', newsDetail, 'seoul'],
  hot: ['핫이슈', newsDetail],
  blogs: ['블로그', blogDetail, 'blogs'],
  prices: ['시세와 주변 실거래', priceDetail],
  chat: ['아현뚜방', chatDetail]
};
function renderRoute() {
  const page = location.hash.slice(1);
  const chatDay = /^chat\/(\d{4}-\d{2}-\d{2})$/.exec(page);
  const satireDay = /^chat\/satire\/(\d{4}-\d{2}-\d{2})$/.exec(page);
  const blogMatch=/^blog\/([a-z0-9_-]+)$/.exec(page);
  const selectedBlogger=blogMatch?DATA.bloggers.find(b=>b.id===blogMatch[1]):null;
  const hotMatch=/^hot\/([a-z0-9_-]+)$/.exec(page);
  const selectedHot=hotMatch?approvedHotIssues().find(item=>item.id===hotMatch[1]):null;
  const route = selectedBlogger ? [selectedBlogger.name,()=>bloggerDetail(selectedBlogger)] : satireDay ? ['아현뚜방', () => chatDayDetail(satireDay[1], 'satire')] : chatDay ? ['아현뚜방 브리핑', () => chatDayDetail(chatDay[1])] : hotMatch ? ['핫이슈',()=>hotIssueDetail(hotMatch[1])] : Object.hasOwn(routes, page) ? routes[page] : null;
  document.title = selectedBlogger ? selectedBlogger.name+' | 북아현3구역 블로그' : satireDay ? '조합원 대나무숲 · '+satireDay[1]+' | 북아현3구역' : chatDay ? '아현뚜방 브리핑 · '+chatDay[1]+' | 북아현3구역' : selectedHot ? selectedHot.title+' | 북아현3구역 핫이슈' : '북아현3구역 브리핑 | 재개발 시세·소식 대시보드';
  document.body.classList.toggle('view-home', !route);
  $('dashboard').hidden = Boolean(route);
  $('detail').hidden = !route;
  $('detailChatLink').hidden = page !== 'chat' && !chatDay && !satireDay;
  $('detail').classList.toggle('chat-route', page === 'chat' || Boolean(chatDay || satireDay));
  document.body.classList.toggle('view-chat-day', Boolean(chatDay || satireDay));
  document.body.classList.toggle('view-blogger', Boolean(selectedBlogger));
  if (route) {
    if (page === 'seoul') newsMode = '서울 정비사업';
    else if (page === 'hot') newsMode = '핫이슈';
    else if (page === 'news') newsMode = '최근소식';
    $('detailContent').replaceChildren();
    $('detailTitle').textContent = route[0];
    $('detailContent').innerHTML = route[1]();
    if (route[2]) markSectionViewed(route[2]);
    if (selectedBlogger) {
      const seen=new Set(seenIds.blogs);
      bloggerPosts(selectedBlogger).forEach(p=>seen.add(p.url));
      seenIds.blogs=[...seen];saveSeen();
    }
    if (chatDay || satireDay) {
      markChatRead(CHAT_POSTS.find(item => item.date === (chatDay || satireDay)[1]), satireDay ? 'satire' : 'briefing');
      $('detailContent').querySelector('summary .new-flag')?.remove();
    }
  } else {
    $('detailContent').replaceChildren();
    refreshNewIds();
    homeTiles();
    showHotIssuePopup();
  }
  window.scrollTo(0, 0);
}
document.addEventListener('click', event => {
  const hotShare=event.target.closest('[data-hot-share]');
  if(hotShare){shareHotIssue(hotShare.dataset.hotShare);return}
  const blogShare=event.target.closest('[data-blog-share]');
  if(blogShare){shareBlogger(blogShare.dataset.blogShare);return}
  const chatFilter = event.target.closest('[data-chat-filter]');
  if (chatFilter) {
    const mode=chatFilter.dataset.chatFilter;
    if (['all','briefing','satire'].includes(mode)) $('detailContent').innerHTML=chatDetail(mode);
    return;
  }
  const share = event.target.closest('[data-chat-share]');
  if (share) { shareChatDay(share.dataset.chatShare, share.dataset.chatType || 'briefing'); return; }
  const fold=event.target.closest('[data-chat-fold]');
  if (fold) {
    const detail=fold.closest('details.chat-brief');
    if(detail){detail.open=false;detail.querySelector('summary').scrollIntoView({block:'start'});}
    return;
  }
  const navigation = event.target.closest('[data-page]');
  if (navigation) {
    const page = navigation.dataset.page;
    if (page === 'home') {
      history.replaceState(null, '', location.pathname + location.search);
      renderRoute();
    } else location.hash = page;
  }
  const filter = event.target.closest('[data-news-mode]');
  if (filter) {
    if (!NEWS_TABS.includes(filter.dataset.newsMode)) return;
    newsMode = filter.dataset.newsMode;
    if(newsMode!=='핫이슈')markSectionViewed(newsMode === '서울 정비사업' ? 'seoul' : 'news');
    document.querySelectorAll('[data-news-mode]').forEach(button => {
      const active = button.dataset.newsMode === newsMode;
      button.classList.toggle('selected', active);
      button.setAttribute('aria-pressed', active);
    });
    $('newsItems').innerHTML = newsRows();
  }
});
const briefingContainer = $('detailContent');
briefingContainer.addEventListener('error',e=>{if(e.target.matches?.('.hot-issue-attachment img'))e.target.closest('.hot-issue-attachment')?.setAttribute('hidden','')},true);
briefingContainer.addEventListener('error',e=>{if(e.target.matches?.('.blog-collage img')){const tile=e.target.closest('.blog-collage-cell');const collage=e.target.closest('.blog-collage');tile?.remove();const remaining=collage?.querySelectorAll('.blog-collage-cell').length||0;if(collage){if(remaining===0)collage.hidden=true;else collage.className='blog-collage blog-collage-n'+remaining}}},true);
briefingContainer.addEventListener('click', event => {
  const card = event.target.closest('.hot-issue-card');
  if (!card || event.target.closest('a, button, summary, details')) return;
  const details = card.querySelector('.hot-issue-details');
  if (details && !details.open) details.open = true;
});
let briefingNavigation = 0;
briefingContainer.addEventListener('click', event => {
  const summary = event.target.closest('summary');
  const brief = summary?.parentElement;
  if (!brief?.matches('.chat-brief, .article-brief')) return;
  event.preventDefault();
  const shouldOpen = !brief.open;
  const navigation = ++briefingNavigation;
  // Finish collapsing the old content before calculating the new title position.
  briefingContainer.querySelectorAll('.chat-brief[open], .article-brief[open]').forEach(other => {
    if (other !== brief) other.open = false;
  });
  brief.open = shouldOpen;
  if (!shouldOpen) return;
  if(brief.dataset.chatDate){
    markChatRead(CHAT_POSTS.find(p=>p.date===brief.dataset.chatDate),brief.dataset.chatType);
    summary.querySelector('.new-flag')?.remove();
  }
  brief.querySelectorAll('img[data-src]').forEach(img=>{img.src=img.dataset.src;img.removeAttribute('data-src')});
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (navigation !== briefingNavigation || !brief.isConnected || !brief.open) return;
    window.scrollTo({
      top: Math.max(0, summary.getBoundingClientRect().top + window.scrollY - 12),
      behavior: 'instant'
    });
  }));
});
briefingContainer.addEventListener('toggle', event => {
  const opened = event.target;
  if (!opened.matches?.('.chat-brief, .article-brief') || !opened.open) return;
  briefingContainer.querySelectorAll('.chat-brief[open], .article-brief[open]').forEach(other => {
    if (other !== opened) other.open = false;
  });
}, true);
document.addEventListener('input', event => {
  if (event.target.id === 'nq') $('newsItems').innerHTML = newsRows();
  if (event.target.id === 'blogq') {
    const query = event.target.value.toLowerCase().trim();
    $('authors').innerHTML = authorCards(DATA.bloggers.filter(blogger =>
      [blogger.name, blogger.id, ...bloggerPosts(blogger).map(post => post.title)].join(' ').toLowerCase().includes(query)));
  }
});
let homeResizeFrame=0;
window.addEventListener('resize',()=>{
  if(!$('dashboard').hidden) {
    cancelAnimationFrame(homeResizeFrame);
    homeResizeFrame=requestAnimationFrame(homeTiles);
  }
});
window.addEventListener('hashchange', renderRoute);
renderRoute();

