/*! 面板：目录 / 书签 / 搜索 / 设置 / 弹窗 */

/* ================= 目录 / 书签 / 搜索 / 设置 ================= */
function renderToc(){
  if(state.drawerTab!=='toc') return;
  var book=state.cur; if(!book) return;
  var html='';
  for(var i=0;i<book.chapters.length;i++){
    html += '<div class="toc-item'+(i===state.ch?' on':'')+'" data-ch="'+i+'">'+
            '<span class="i">'+(i+1)+'</span><span>'+escapeHtml(book.chapters[i].title)+'</span></div>';
  }
  $('#tabBody').innerHTML = html;
  $$('#tabBody .toc-item').forEach(function(el){
    el.addEventListener('click', function(){
      goChapter(parseInt(el.getAttribute('data-ch'),10), 0);
      if(window.innerWidth<=720) $('#drawer').classList.add('hidden');
    });
  });
  var cur = $('#tabBody .toc-item.on');
  if(cur && cur.scrollIntoView) cur.scrollIntoView({block:'center'});
}

function renderBm(){
  var book=state.cur; if(!book) return;
  var list = state.bookmarks[book.key] || [];
  if(!list.length){
    $('#tabBody').innerHTML = '<div class="hint">还没有书签。阅读时点顶部的「书签」按钮，就能记住当前章节和位置。</div>';
    return;
  }
  var html='';
  for(var i=list.length-1;i>=0;i--){
    var b=list[i];
    html += '<div class="bm-item" data-i="'+i+'"><span>'+escapeHtml(b.chapter)+' · '+Math.round((b.ratio||0)*100)+'%</span>'+
            '<span class="d">'+new Date(b.ts).toLocaleDateString('zh-CN')+'</span></div>';
  }
  $('#tabBody').innerHTML = html;
  $$('#tabBody .bm-item').forEach(function(el){
    el.addEventListener('click', function(){
      var b = list[parseInt(el.getAttribute('data-i'),10)];
      goChapter(b.ch, b.ratio);
    });
  });
}

function addBookmark(){
  var book=state.cur; if(!book) return;
  var cur = pctCache.current || {ch:state.ch, ratio:0};
  var arr = state.bookmarks[book.key] || (state.bookmarks[book.key]=[]);
  arr.push({ ch:cur.ch, ratio:cur.ratio, chapter:book.chapters[cur.ch].title, ts:Date.now() });
  saveProgressSoon();
  toast('已添加书签：' + book.chapters[cur.ch].title);
}

function renderFind(q){
  if(q===undefined){ q = $('#findInput') ? $('#findInput').value : ''; }
  var book=state.cur; if(!book) return;
  q = (q||'').trim();
  var html = '<div class="set-row" style="border:none;padding:4px 6px"><input id="findInput" placeholder="输入关键词，回车搜索" value="'+escapeHtml(q)+'" style="flex:1;border:1px solid #e6e8ee;border-radius:9px;padding:8px 10px;font-size:13px;outline:none"></div>';
  if(!q){
    $('#tabBody').innerHTML = html + '<div class="hint">在全书中搜索，点结果直接跳转到对应位置。</div>';
    bindFindInput();
    return;
  }
  var hits=[], limit=80;
  for(var i=0;i<book.chapters.length && hits.length<limit;i++){
    var t = book.chapters[i].text;
    var pos = t.indexOf(q);
    while(pos>=0 && hits.length<limit){
      hits.push({ ch:i, pos:pos, ctx: t.slice(Math.max(0,pos-30), pos+q.length+30).replace(/\n/g,' ') });
      pos = t.indexOf(q, pos+q.length);
    }
  }
  if(!hits.length){
    $('#tabBody').innerHTML = html + '<div class="hint">没有找到「'+escapeHtml(q)+'」。</div>';
    bindFindInput();
    return;
  }
  html += '<div class="hint">共 '+hits.length+' 处结果'+(hits.length>=limit?'（仅显示前 '+limit+' 处）':'')+'</div>';
  for(var h=0;h<hits.length;h++){
    var ctx = escapeHtml(hits[h].ctx).split(escapeHtml(q)).join('<b>'+escapeHtml(q)+'</b>');
    html += '<div class="search-hit" data-ch="'+hits[h].ch+'" data-pos="'+hits[h].pos+'">'+
              '<div class="h">'+escapeHtml(book.chapters[hits[h].ch].title)+'</div>'+ctx+'</div>';
  }
  $('#tabBody').innerHTML = html;
  bindFindInput();
  $$('#tabBody .search-hit').forEach(function(el){
    el.addEventListener('click', function(){
      var ch = parseInt(el.getAttribute('data-ch'),10);
      var pos = parseInt(el.getAttribute('data-pos'),10);
      goChapter(ch, 0);
      setTimeout(function(){
        var c = book.chapters[ch];
        var ratio = c.text.length? (pos/c.text.length) : 0;
        var area = $('#scrollArea');
        area.scrollTop = (area.scrollHeight-area.clientHeight)*ratio;
        updateFoot();
      },60);
    });
  });
}
function bindFindInput(){
  var inp = $('#findInput');
  if(!inp) return;
  inp.addEventListener('keydown', function(e){
    if(e.key==='Enter'){ renderFind(inp.value); }
    e.stopPropagation();
  });
}

function renderSet(){
  var s = state.settings;
  var html='';
  html += '<div class="set-row"><span class="lab">字号</span><div style="display:flex;align-items:center;gap:8px">'+
          '<input type="range" id="setFont" min="14" max="34" step="1" value="'+s.fontSize+'">'+
          '<span style="font-size:12px;color:#8b93a0;width:26px">'+s.fontSize+'</span></div></div>';
  html += '<div class="set-row"><span class="lab">行距</span><div style="display:flex;align-items:center;gap:8px">'+
          '<input type="range" id="setLine" min="1.4" max="2.4" step="0.05" value="'+s.lineHeight+'">'+
          '<span style="font-size:12px;color:#8b93a0;width:26px">'+s.lineHeight.toFixed(2)+'</span></div></div>';
  html += '<div class="set-row"><span class="lab">页宽</span><div style="display:flex;align-items:center;gap:8px">'+
          '<input type="range" id="setWidth" min="560" max="1100" step="20" value="'+s.width+'">'+
          '<span style="font-size:12px;color:#8b93a0;width:34px">'+s.width+'</span></div></div>';
  html += '<div class="set-row"><span class="lab">字体</span><div class="seg" id="segFamily">'+
          '<button data-v="sans" class="'+(s.family==='sans'?'on':'')+'">黑体</button>'+
          '<button data-v="song" class="'+(s.family==='song'?'on':'')+'">宋体</button>'+
          '<button data-v="kai" class="'+(s.family==='kai'?'on':'')+'">楷体</button></div></div>';
  html += '<div class="set-row"><span class="lab">背景</span><div class="swatches" id="swTheme">';
  for(var k in THEMES){
    html += '<div class="sw'+(s.theme===k?' on':'')+'" data-v="'+k+'" title="'+THEMES[k].name+'" style="background:'+THEMES[k].bg+';border-color:'+(s.theme===k?'#4c6bff':'#d6d9e0')+'"></div>';
  }
  html += '</div></div>';
  html += '<div class="set-row"><span class="lab">进度保存</span><span style="font-size:12px;color:'+(state.folderMode?'#1a9b5f':'#c07a12')+'">'+(state.folderMode?'已保存到书库文件夹':'仅本机浏览器，导出后带走')+'</span></div>';
  html += '<div class="set-row"><span class="lab">备份进度</span><div style="display:flex;gap:8px">'+
          '<button class="btn" id="btnExport" style="height:30px;padding:0 10px;font-size:12px">导出</button>'+
          '<button class="btn" id="btnImport" style="height:30px;padding:0 10px;font-size:12px">导入</button></div></div>';
  html += '<div class="hint">进度记录：书名+章节+章节内位置；同一个文件在不同电脑上都能接上。</div>';
  $('#tabBody').innerHTML = html;

  $('#setFont').addEventListener('input', function(){ s.fontSize=+this.value; applySettings(); saveSettings(); renderSet(); });
  $('#setLine').addEventListener('input', function(){ s.lineHeight=+this.value; applySettings(); saveSettings(); renderSet(); });
  $('#setWidth').addEventListener('input', function(){ s.width=+this.value; applySettings(); saveSettings(); renderSet(); });
  $$('#segFamily button').forEach(function(b){
    b.addEventListener('click', function(){ s.family=b.getAttribute('data-v'); applySettings(); saveSettings(); renderSet(); });
  });
  $$('#swTheme .sw').forEach(function(el){
    el.addEventListener('click', function(){ s.theme=el.getAttribute('data-v'); applySettings(); saveSettings(); renderSet(); });
  });
  $('#btnExport').addEventListener('click', exportProgress);
  $('#btnImport').addEventListener('click', importProgress);
}

function exportProgress(){
  var data = JSON.stringify(progressPayload(), null, 1);
  var blob = new Blob([data], {type:'application/json'});
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '阅读数据.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function(){ URL.revokeObjectURL(a.href); }, 3000);
  toast('已导出 阅读数据.json，可直接放到 U 盘');
}
function importProgress(){
  var inp = document.createElement('input');
  inp.type='file'; inp.accept='.json,application/json';
  inp.onchange = function(){
    var f = inp.files[0]; if(!f) return;
    f.text().then(function(t){
      try{
        var p = JSON.parse(t);
        if(p.books){ for(var k in p.books){ state.progress[k]=p.books[k]; } }
        if(p.bookmarks){ for(var b in p.bookmarks){ state.bookmarks[b]=p.bookmarks[b]; } }
        saveProgressLocal(); renderShelf(); toast('进度已导入');
      }catch(e){ toast('文件格式不对'); }
    });
  };
  inp.click();
}

function openDrawer(tab){
  state.drawerTab = tab;
  $('#drawer').classList.remove('hidden');
  $$('.tab').forEach(function(t){ t.classList.toggle('on', t.getAttribute('data-tab')===tab); });
  if(tab==='toc') renderToc();
  else if(tab==='bm') renderBm();
  else if(tab==='find') renderFind('');
  else if(tab==='set') renderSet();
}


/* ================= 弹窗 ================= */
function modal(title, html, buttons){
  var m = $('#modal');
  var bhtml = '';
  (buttons||[{t:'知道了'}]).forEach(function(b,i){
    bhtml += '<button class="btn '+(b.p?'primary':'')+'" data-bi="'+i+'">'+b.t+'</button>';
  });
  m.innerHTML = '<h3>'+title+'</h3>'+html+'<div class="foot">'+bhtml+'</div>';
  m.style.display='block';
  $('#mask').classList.remove('hidden');
  $$('[data-bi]',m).forEach(function(el){
    el.addEventListener('click', function(){
      var b = (buttons||[])[+el.getAttribute('data-bi')];
      if(b && b.fn) b.fn(); else closeModal();
    });
  });
}
function closeModal(){ $('#modal').style.display='none'; $('#mask').classList.add('hidden'); }

function showHelp(){
  var sup = ('showDirectoryPicker' in window);
  modal('使用说明',
    '<p>这是一个纯本地、单文件的阅读器：不联网、不安装、不要管理员权限，U 盘拷走就能用。</p>'+
    '<ol>'+
      '<li>把这个 <b>.html 文件</b>和你的小说放在同一个 U 盘文件夹里（小说支持 TXT、EPUB）。</li>'+
      '<li>双击 HTML 打开（推荐 Chrome / Edge）。点左边「开库」或右上角「打开书库文件夹」，选中这个文件夹。</li>'+
      '<li>书架出现书之后点开就能读，进度（第几章、章内位置）会自动写进文件夹里的 <b>阅读数据.json</b>。</li>'+
      '<li>换到机房另一台电脑，同样打开这个 HTML、选同一个文件夹，进度自动接上。</li>'+
    '</ol>'+
    '<p>当前浏览器：<b>'+(sup?'支持目录直连（推荐）':'不支持目录直连')+'</b>'+
    (sup?'':'。请用 Chrome / Edge 打开，或改用「选文件」+「设置 → 导出/导入进度」。')+'</p>'+
    '<p>快捷键：← → 上下章，空格/PageDown 翻页，Esc 返回书架，F 全屏。</p>'+
    '<p style="color:#98a0ac;font-size:12px">PureReader v'+VERSION+' · MIT 开源 · 无账号、无联网</p>',
    [{t:'知道了',p:true}]);
}
