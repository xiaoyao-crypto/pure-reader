/*! 应用：书库文件夹、事件绑定、启动 */

/* ================= 书库文件夹 ================= */
function chooseFolder(){
  if(!('showDirectoryPicker' in window)){
    toast('当前浏览器不支持目录直连，请用 Chrome / Edge 打开');
    pickFiles();
    return;
  }
  window.showDirectoryPicker({mode:'readwrite', id:'lrlib'}).then(function(dir){
    state.dir = dir;
    state.folderMode = true;
    idbSet('dir', dir).catch(function(){});
    return scanDir(dir);
  }).catch(function(e){
    if(e && e.name==='AbortError') return;
    toast('打开文件夹失败：'+(e&&e.message||e));
  });
}

function scanDir(dir){
  state.books = [];
  var jobs = [];
  function walk(d){
    var it = d.entries();
    function step(){
      return it.next().then(function(r){
        if(r.done) return;
        var h = r.value[1];
        if(h.kind==='directory'){
          if(h.name.charAt(0)!=='.' && h.name!=='assets') return walk(h).then(step);
          return step();
        }
        if(/\.(txt|epub)$/i.test(h.name)) jobs.push(h);
        return step();
      });
    }
    return step();
  }
  return walk(dir).then(function(){
    return Promise.all(jobs.map(function(fh){
      return fh.getFile().then(function(f){
        if(!f.size) return null;
        return {
          key: makeKey(f.name, f.size), name: f.name, size: f.size,
          type: /\.epub$/i.test(f.name) ? 'epub' : 'txt',
          title: cleanTitle(f.name), cover: null, chapters: null, handle: fh
        };
      }).catch(function(){ return null; });
    }));
  }).then(function(list){
    state.books = list.filter(Boolean);
    return readFolderProgress();
  }).then(function(){
    renderShelf();
    toast('书库已载入：'+state.books.length+' 本');
  });
}

function resumeDir(){
  var h = state.pendingDir;
  if(!h) return;
  h.requestPermission({mode:'readwrite'}).then(function(p){
    if(p==='granted'){
      state.dir = h; state.folderMode = true; state.pendingDir = null;
      scanDir(h);
    }else{
      toast('没有拿到文件夹权限');
    }
  }).catch(function(){ toast('授权失败，可重新选一次文件夹'); });
}

function restoreFolder(){
  return idbGet('dir').then(function(h){
    if(!h) return false;
    return h.queryPermission({mode:'readwrite'}).then(function(p){
      if(p==='granted'){
        state.dir=h; state.folderMode=true;
        return scanDir(h).then(function(){ return true; });
      }
      state.pendingDir = h;
      return false;
    });
  }).catch(function(){ return false; });
}


/* ================= 事件绑定 ================= */
function bindEvents(){
  $('#navShelf').addEventListener('click', backToShelf);
  $('#btnBack').addEventListener('click', backToShelf);
  $('#navOpen').addEventListener('click', chooseFolder);
  $('#btnFolder').addEventListener('click', chooseFolder);
  $('#btnFiles').addEventListener('click', pickFiles);
  $('#navHelp').addEventListener('click', showHelp);
  $('#navTheme').addEventListener('click', function(){
    if(state.cur){
      var keys=Object.keys(THEMES);
      var i=keys.indexOf(state.settings.theme);
      state.settings.theme = keys[(i+1)%keys.length];
      applySettings(); saveSettings();
      if(!$('#drawer').classList.contains('hidden') && state.drawerTab==='set') renderSet();
      toast('主题：'+THEMES[state.settings.theme].name);
    }else{
      var keys2=Object.keys(THEMES);
      var i2=keys2.indexOf(state.settings.theme);
      state.settings.theme = keys2[(i2+1)%keys2.length];
      saveSettings(); toast('主题：'+THEMES[state.settings.theme].name);
    }
  });

  $('#fileInput').addEventListener('change', function(){
    var files = Array.prototype.slice.call(this.files||[]);
    if(!files.length) return;
    state.folderMode = false;
    var added = 0;
    files.forEach(function(f){
      if(!/\.(txt|epub)$/i.test(f.name)) return;
      var key = makeKey(f.name, f.size);
      if(state.books.some(function(x){ return x.key===key; })) return;
      state.books.push({
        key:key, name:f.name, size:f.size,
        type:/\.epub$/i.test(f.name)?'epub':'txt',
        title:cleanTitle(f.name), cover:null, chapters:null, file:f, handle:null
      });
      added++;
    });
    renderShelf();
    toast(added? ('已导入 '+added+' 本（临时，关掉页面就消失）') : '没有可识别的 TXT / EPUB 文件');
  });

  $('#shelfSearch').addEventListener('input', function(){
    state.selSearch = this.value;
    renderShelf();
  });

  $('#scrollArea').addEventListener('scroll', function(){
    updateFoot(); saveProgressSoon();
  });

  $('#btnPrev').addEventListener('click', prevChapter);
  $('#btnNext').addEventListener('click', nextChapter);
  $('#btnToc').addEventListener('click', function(){
    if(!$('#drawer').classList.contains('hidden') && state.drawerTab==='toc') $('#drawer').classList.add('hidden');
    else openDrawer('toc');
  });
  $('#btnBm').addEventListener('click', function(){
    var open = !$('#drawer').classList.contains('hidden');
    if(open && state.drawerTab==='bm'){ addBookmark(); openDrawer('bm'); }
    else { addBookmark(); openDrawer('bm'); }
  });
  $('#btnFind').addEventListener('click', function(){ openDrawer('find'); });
  $('#btnSet').addEventListener('click', function(){
    if(!$('#drawer').classList.contains('hidden') && state.drawerTab==='set') $('#drawer').classList.add('hidden');
    else openDrawer('set');
  });
  $('#btnFull').addEventListener('click', toggleFull);
  $$('.tab').forEach(function(t){
    t.addEventListener('click', function(){ openDrawer(t.getAttribute('data-tab')); });
  });
  $('#mask').addEventListener('click', closeModal);

  document.addEventListener('keydown', function(e){
    var tag = (e.target.tagName||'').toLowerCase();
    if(tag==='input'||tag==='textarea') return;
    if(e.key==='Escape'){
      if($('#modal').style.display==='block'){ closeModal(); return; }
      if(!$('#drawer').classList.contains('hidden')){ $('#drawer').classList.add('hidden'); return; }
      backToShelf(); return;
    }
    if($('#viewReader').classList.contains('hidden')) return;
    if(e.key==='ArrowLeft'){ e.preventDefault(); prevChapter(); }
    else if(e.key==='ArrowRight'){ e.preventDefault(); nextChapter(); }
    else if(e.key===' '){ e.preventDefault(); nextChapter(); }
    else if(e.key==='PageDown'){ e.preventDefault(); nextChapter(); }
    else if(e.key==='PageUp'){ e.preventDefault(); prevChapter(); }
    else if(e.key==='f'||e.key==='F'){ toggleFull(); }
    else if(e.key==='b'||e.key==='B'){ addBookmark(); }
  });

  window.addEventListener('resize', function(){
    if(state.cur && !$('#viewReader').classList.contains('hidden')){
      var cur = pctCache.current || {ratio:0};
      var area=$('#scrollArea');
      var max=area.scrollHeight-area.clientHeight;
      area.scrollTop = max*(cur.ratio||0);
    }
  });

  window.addEventListener('beforeunload', function(){ flushProgress(); });

  /* 拖拽导入 */
  ['dragover','drop'].forEach(function(ev){
    document.addEventListener(ev, function(e){
      e.preventDefault();
      if(ev!=='drop') return;
      var files = Array.prototype.slice.call(e.dataTransfer.files||[]);
      if(!files.length) return;
      var inp = $('#fileInput');
      var dt = new DataTransfer();
      files.forEach(function(f){ dt.items.add(f); });
      inp.files = dt.files;
      inp.dispatchEvent(new Event('change'));
    });
  });
}

function toggleFull(){
  if(!document.fullscreenElement){
    document.documentElement.requestFullscreen().catch(function(){});
  }else{
    document.exitFullscreen().catch(function(){});
  }
}

function backToShelf(){
  flushProgress();
  $('#viewReader').classList.add('hidden');
  $('#viewShelf').classList.remove('hidden');
  $('#topbar').style.display='flex';
  $('#drawer').classList.add('hidden');
  $('#navShelf').classList.add('on');
  state.cur = null;
  renderShelf();
}


/* ================= 启动 ================= */
function init(){
  loadSettings();
  loadLocalProgress();
  applySettings();
  bindEvents();
  renderShelf();

  var helped = false;
  function helpOnce(){
    if(helped) return;
    helped = true;
    if(localStorage.getItem('lr.seen')) return;
    localStorage.setItem('lr.seen','1');
    showHelp();
  }
  /* 即使浏览器禁用了 IndexedDB，也不会卡住首屏 */
  setTimeout(function(){ if(!state.books.length && !state.pendingDir) helpOnce(); }, 1800);
  restoreFolder()
    .then(function(){ if(!state.books.length && !state.pendingDir) helpOnce(); })
    .catch(function(){ helpOnce(); });
}
init();
