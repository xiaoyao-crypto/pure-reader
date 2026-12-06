/*! 书架：书籍装载、封面卡片、打开与渲染 */

/* ================= 书籍装载 ================= */
function makeKey(name, size){ return name + '|' + size; }

function loadTxtOrEpub(name, buf, size){
  var key = makeKey(name, size);
  if(/\.epub$/i.test(name)){
    return parseEpub(buf).then(function(res){
      return {
        key:key, name:name, title: res.title || cleanTitle(name), type:'epub',
        chapters: res.chapters, cover: res.cover || null, size:size
      };
    });
  }
  var text = decodeBuffer(buf);
  var res = parseTxt(text, name);
  return Promise.resolve({
    key:key, name:name, title:res.title, type:'txt', chapters:res.chapters, cover:null, size:size
  });
}

function pickFiles(){
  $('#fileInput').value='';
  $('#fileInput').click();
}


/* ================= 书架渲染 ================= */
function hueOf(str){
  var h=0; for(var i=0;i<str.length;i++){ h=(h*31+str.charCodeAt(i))%360; }
  return h;
}
function coverHTML(book){
  if(book.cover){
    return '<img src="'+book.cover+'" alt="">';
  }
  var h = hueOf(book.title);
  var c1='hsl('+h+',52%,52%)', c2='hsl('+((h+42)%360)+',48%,38%)';
  var ini = book.title;
  return '<div class="ph" style="background:linear-gradient(140deg,'+c1+','+c2+')">'+
         '<span>'+escapeHtml(ini)+'</span>'+
         '<em>'+ (book.type==='epub'?'EPUB':'TXT') +'</em></div>';
}
function escapeHtml(s){
  return String(s).replace(/[&<>"']/g,function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];
  });
}
function pctOf(book){
  var p = state.progress[book.key];
  if(!p) return 0;
  /* 还没解析的书没有章节数，直接用存下来的整体百分比 */
  if(!book.chapters || !book.chapters.length) return Math.round((p.pct||0)*10)/10;
  var ch = p.ch||0, total = book.chapters.length||1;
  var inCh = p.ratio||0;
  return Math.min(100, Math.round(((ch+inCh)/total)*1000)/10);
}

function renderShelf(){
  var kw = state.selSearch.trim().toLowerCase();
  var list = state.books.filter(function(b){
    return !kw || b.title.toLowerCase().indexOf(kw)>=0 || b.name.toLowerCase().indexOf(kw)>=0;
  });
  list.sort(function(a,b){
    var ta=(state.progress[a.key]||{}).ts||0, tb=(state.progress[b.key]||{}).ts||0;
    if(ta!==tb) return tb-ta;
    return a.title.localeCompare(b.title,'zh');
  });

  var wrap = $('#shelfWrap');
  $('#topTitle').textContent = '书架';
  $('#topSub').textContent = state.books.length? ('共 '+state.books.length+' 本'+(state.folderMode?' · 书库文件夹模式':' · 临时导入')) : '';
  $('#shelfSearchWrap').style.display='';

  if(!state.books.length){
    wrap.innerHTML =
      '<div class="empty">'+
        '<div class="ico"><svg viewBox="0 0 24 24"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v18H6.5A2.5 2.5 0 0 1 4 18.5z"/><path d="M8 3v18"/></svg></div>'+
        '<h3>书架还是空的</h3>'+
        '<p>把 TXT / EPUB 放进 U 盘里的一个文件夹，点「打开书库文件夹」选中它。<br>这样阅读进度会直接写进这个文件夹，换电脑插上 U 盘接着读。</p>'+
        '<div class="row">'+
          (state.pendingDir? '<button class="btn primary" id="btnResume">恢复上次书库（'+escapeHtml(state.pendingDir.name)+'）</button>' : '')+
          '<button class="btn primary" onclick="document.getElementById(\'btnFolder\').click()">打开书库文件夹</button>'+
          '<button class="btn" onclick="document.getElementById(\'btnFiles\').click()">临时选几个文件</button>'+
        '</div>'+
      '</div>';
    if(state.pendingDir && $('#btnResume')) $('#btnResume').addEventListener('click', resumeDir);
    return;
  }
  if(!list.length){
    wrap.innerHTML = '<div class="empty"><h3>没找到匹配的书</h3><p>换个关键词试试。</p></div>';
    return;
  }
  var html = '<div class="shelf-hd"><h1>我的书架</h1><span>'+(kw?'筛选结果 '+list.length+' 本':'')+'</span></div><div class="grid">';
  for(var i=0;i<list.length;i++){
    var b=list[i], pc=pctOf(b);
    html += '<div class="book" data-key="'+escapeHtml(b.key)+'">'+
      '<div class="cover">'+coverHTML(b)+
        (pc>0?'<div class="badge"><i style="width:'+pc+'%"></i></div>':'')+
        '<div class="book-del" data-del="'+escapeHtml(b.key)+'">×</div>'+
      '</div>'+
      '<div class="book-title">'+escapeHtml(b.title)+'</div>'+
      '<div class="book-meta"><span>'+(b.chapters? b.chapters.length+' 章' : fmtSize(b.size))+'</span><span>'+(pc>0?pc+'%':'未读')+'</span></div>'+
    '</div>';
  }
  html += '</div>';
  wrap.innerHTML = html;

  $$('.book',wrap).forEach(function(el){
    el.addEventListener('click', function(ev){
      if(ev.target.getAttribute && ev.target.getAttribute('data-del')){ return; }
      var key = el.getAttribute('data-key');
      var book = state.books.filter(function(x){ return x.key===key; })[0];
      if(book) openBook(book);
    });
  });
  $$('[data-del]',wrap).forEach(function(el){
    el.addEventListener('click', function(ev){
      ev.stopPropagation();
      var key = el.getAttribute('data-del');
      var book = state.books.filter(function(x){ return x.key===key; })[0];
      if(!book) return;
      modal('移出书架',
        '<p>确认把《'+escapeHtml(book.title)+'》移出书架？<br>只是从这个列表移除，U 盘里的原文件不会被删除。</p>',
        [{t:'取消'},{t:'移出',p:true,fn:function(){
          state.books = state.books.filter(function(x){ return x.key!==key; });
          renderShelf(); closeModal(); toast('已移出');
        }}]);
    });
  });
}


/* ================= 打开书籍 ================= */
function fmtSize(n){
  if(!n) return '';
  if(n<1024) return n+'B';
  if(n<1048576) return (n/1024).toFixed(0)+'KB';
  return (n/1048576).toFixed(1)+'MB';
}

/* 打开书籍：首次点开才解析，书多也不卡 */
function openBook(book){
  if(book.chapters && book.chapters.length){ enterReader(book); return; }
  toast('正在解析《'+book.title+'》…');
  var getF = book.handle ? book.handle.getFile() : (book.file ? Promise.resolve(book.file) : null);
  if(!getF){ toast('找不到原文件，请重新打开书库'); return; }
  getF.then(function(f){ return f.arrayBuffer(); })
  .then(function(buf){ return loadTxtOrEpub(book.name, buf, book.size || buf.byteLength); })
  .then(function(res){
    if(!res.chapters || !res.chapters.length) throw new Error('没有解析出章节内容');
    book.chapters = res.chapters;
    book.type = res.type;
    if(res.title) book.title = res.title;
    if(res.cover) book.cover = res.cover;
    enterReader(book);
  })
  .catch(function(e){ toast('打开失败：'+(e && e.message || e)); });
}

function enterReader(book){
  state.cur = book;
  var p = state.progress[book.key] || { ch:0, ratio:0 };
  var ch = Math.max(0, Math.min(book.chapters.length-1, p.ch||0));
  state.ch = ch;

  $('#viewShelf').classList.add('hidden');
  $('#viewReader').classList.remove('hidden');
  $('#navShelf').classList.remove('on');
  $('#drawer').classList.add('hidden');
  $('#topbar').style.display='none';
  $('#rName').textContent = book.title;

  applySettings();
  renderChapter(p.ratio||0);
}

function renderChapter(ratio){
  var book = state.cur; if(!book) return;
  var c = book.chapters[state.ch];
  $('#rChap').textContent = c.title;
  var col = $('#textCol');
  var frag = document.createDocumentFragment();
  var lines = c.text.split('\n');
  for(var i=0;i<lines.length;i++){
    var t = lines[i].trim();
    if(!t) continue;
    var p = document.createElement('p');
    p.textContent = t;
    frag.appendChild(p);
  }
  col.innerHTML='';
  col.appendChild(frag);

  var area = $('#scrollArea');
  area.scrollTop = 0;
  var target = ratio||0;
  requestAnimationFrame(function(){
    var max = area.scrollHeight - area.clientHeight;
    if(max>0) area.scrollTop = max*target;
    updateFoot();
  });
  renderToc();
  saveProgressSoon();
}

function updateFoot(){
  var book = state.cur; if(!book) return;
  var area = $('#scrollArea');
  var max = area.scrollHeight - area.clientHeight;
  var ratio = max>0 ? Math.min(1, Math.max(0, area.scrollTop/max)) : 0;
  var total = book.chapters.length;
  var overall = ((state.ch + ratio)/total*100);
  $('#footPos').textContent = '第 '+(state.ch+1)+' / '+total+' 章 · 本章 '+Math.round(ratio*100)+'%';
  $('#footPct').textContent = overall.toFixed(1)+'%';
  $('#footBar').style.width = overall.toFixed(1)+'%';
  pctCache.current = { ch:state.ch, ratio:ratio };
  state.progress[book.key] = { ch:state.ch, ratio:ratio, pct:overall, ts:Date.now() };
}

function goChapter(i, ratio){
  var book = state.cur; if(!book) return;
  if(i<0){ toast('已经是第一章'); return; }
  if(i>=book.chapters.length){ toast('已经是最后一章'); return; }
  state.ch = i;
  renderChapter(ratio||0);
}
function nextChapter(){
  var book=state.cur;
  var area = $('#scrollArea');
  var max = area.scrollHeight - area.clientHeight;
  if(max>40 && area.scrollTop < max-6){
    area.scrollTop = Math.min(max, area.scrollTop + area.clientHeight*0.9);
    updateFoot(); saveProgressSoon();
    return;
  }
  goChapter(state.ch+1, 0);
}
function prevChapter(){
  var area = $('#scrollArea');
  if(area.scrollTop>8){
    area.scrollTop = Math.max(0, area.scrollTop - area.clientHeight*0.9);
    updateFoot(); saveProgressSoon(); return;
  }
  goChapter(state.ch-1, 0.98);
}
