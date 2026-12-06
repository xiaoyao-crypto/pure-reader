/*!
 * PureReader · 本地小说阅读器
 * 纯本地、免安装、可放 U 盘的 TXT / EPUB 阅读器
 * 阅读进度直接写入书库文件夹，换电脑接着读
 * License: MIT
 */

/* ===== 核心：全局状态、工具函数、设置项、进度存储 ===== */

/* ================= 基础设施 ================= */
var $ = function(s,el){ return (el||document).querySelector(s); };
var $$ = function(s,el){ return Array.prototype.slice.call((el||document).querySelectorAll(s)); };

var VERSION = '1.0.0';
var LS_SET = 'lr.settings.v1';
var LS_PROG = 'lr.progress.v1';
var DB_NAME = 'lr.handles';
var STORE = 'kv';
var PROGRESS_FILE = '阅读数据.json';

var state = {
  books: [], cur: null, ch: 0, drawerTab: 'toc', hits: [],
  dir: null, folderMode: false, selSearch: '',
  settings: { fontSize:19, lineHeight:1.9, width:760, family:'sans', theme:'day' },
  progress: {}, bookmarks: {}
};
var pctCache = {};

/* ---- toast ---- */
var toastTimer=null;
function toast(msg){
  var t=$('#toast'); t.textContent=msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer=setTimeout(function(){ t.classList.remove('show'); },2000);
}

/* ---- IndexedDB 存目录句柄 ---- */
function idb(){
  return new Promise(function(res,rej){
    var r = indexedDB.open(DB_NAME,1);
    r.onupgradeneeded=function(){ r.result.createObjectStore(STORE); };
    r.onsuccess=function(){ res(r.result); };
    r.onerror=function(){ rej(r.error); };
  });
}
function idbSet(k,v){
  return idb().then(function(db){
    return new Promise(function(res,rej){
      var tx=db.transaction(STORE,'readwrite');
      tx.objectStore(STORE).put(v,k);
      tx.oncomplete=function(){res(true);}; tx.onerror=function(){rej(tx.error);};
    });
  });
}
function idbGet(k){
  return idb().then(function(db){
    return new Promise(function(res,rej){
      var tx=db.transaction(STORE,'readonly');
      var q=tx.objectStore(STORE).get(k);
      q.onsuccess=function(){res(q.result);}; q.onerror=function(){rej(q.error);};
    });
  });
}


/* ================= 设置 ================= */
var THEMES = {
  day:   { bg:'#ffffff', text:'#22262b', bar:'#fafbfc', name:'日间' },
  sepia: { bg:'#f6efe1', text:'#4b3f2f', bar:'#f0e7d6', name:'羊皮' },
  green: { bg:'#e3eddf', text:'#2f3b2c', bar:'#dbe7d6', name:'护眼' },
  gray:  { bg:'#d9dde3', text:'#2a2f36', bar:'#d2d6dd', name:'灰调' },
  night: { bg:'#16181c', text:'#b9bec7', bar:'#1c1f24', name:'夜间' }
};
var FAMILIES = { sans:'默认黑体', song:'宋体 / 衷线', kai:'楷体' };

function loadSettings(){
  try{
    var s = JSON.parse(localStorage.getItem(LS_SET)||'null');
    if(s && typeof s==='object'){
      for(var k in state.settings){ if(s[k]!==undefined) state.settings[k]=s[k]; }
    }
  }catch(e){}
}
function saveSettings(){ try{ localStorage.setItem(LS_SET, JSON.stringify(state.settings)); }catch(e){} }
function applySettings(){
  var s = state.settings, th = THEMES[s.theme] || THEMES.day;
  var root = document.documentElement.style;
  var vr = $('#viewReader');
  vr.style.setProperty('--readbg', th.bg);
  vr.style.setProperty('--readtext', th.text);
  vr.style.setProperty('--readbar', th.bar);
  vr.style.background = th.bg;
  $('#readerBar').style.color = th.text;
  $('#readerFoot').style.color = th.text;
  var col = $('#textCol');
  col.style.setProperty('--readfont', s.fontSize+'px');
  col.style.setProperty('--readline', s.lineHeight);
  col.style.setProperty('--readwidth', s.width+'px');
  col.style.setProperty('--readtext', th.text);
  var fam = s.family==='song' ? '"Source Han Serif SC","Noto Serif SC",SimSun,serif'
          : s.family==='kai' ? 'KaiTi,"Kaiti SC",STKaiti,serif' : 'inherit';
  col.style.setProperty('--readfamily', fam);
  col.style.fontFamily = fam;
}


/* ================= 进度存储 ================= */
function loadLocalProgress(){
  try{
    var p = JSON.parse(localStorage.getItem(LS_PROG)||'null');
    if(p && p.books){ state.progress = p.books; state.bookmarks = p.bookmarks||{}; }
  }catch(e){}
}
function progressPayload(){
  return { version:1, updated:new Date().toISOString(), books:state.progress, bookmarks:state.bookmarks };
}
function saveProgressLocal(){
  try{ localStorage.setItem(LS_PROG, JSON.stringify(progressPayload())); }catch(e){}
}
var saveTimer=null;
function saveProgressSoon(){
  clearTimeout(saveTimer);
  saveTimer=setTimeout(function(){ flushProgress(); }, 900);
}
function flushProgress(){
  saveProgressLocal();
  if(!state.dir) return;
  var data = JSON.stringify(progressPayload(), null, 1);
  state.dir.getFileHandle(PROGRESS_FILE,{create:true}).then(function(fh){
    return fh.createWritable();
  }).then(function(w){
    return w.write(data).then(function(){ return w.close(); });
  }).catch(function(){});
}
function readFolderProgress(){
  if(!state.dir) return Promise.resolve();
  return state.dir.getFileHandle(PROGRESS_FILE).then(function(fh){
    return fh.getFile();
  }).then(function(f){
    return f.text();
  }).then(function(txt){
    var p = JSON.parse(txt);
    if(p && p.books){
      for(var k in p.books){
        if(!state.progress[k] || (p.books[k].ts||0) > (state.progress[k].ts||0)) state.progress[k]=p.books[k];
      }
      var bm=p.bookmarks||{};
      for(var b in bm){ if(!state.bookmarks[b]) state.bookmarks[b]=bm[b]; }
    }
  }).catch(function(){});
}
