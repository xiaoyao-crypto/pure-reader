/*! 解析：文本解码、TXT 分章、EPUB（ZIP + OPF + spine） */

/* ================= 文本解码 ================= */
function decodeBuffer(buf){
  var txt='';
  try{
    txt = new TextDecoder('utf-8',{fatal:true}).decode(buf);
  }catch(e){
    try{ txt = new TextDecoder('gb18030').decode(buf); }
    catch(e2){ txt = new TextDecoder('utf-8').decode(buf); }
  }
  if(txt.charCodeAt(0)===0xFEFF) txt = txt.slice(1);
  return txt.replace(/\r\n?/g,'\n');
}


/* ================= TXT 解析 ================= */
var CHAP_RE = /^[ \t\u3000]{0,4}(?:第[0-9零一二三四五六七八九十百千万两]{1,8}[章节回卷集篇部幕][^\n]{0,40}|序章[^\n]{0,20}|序言[^\n]{0,20}|楔子[^\n]{0,20}|引子[^\n]{0,20}|前言[^\n]{0,20}|尾声[^\n]{0,20}|后记[^\n]{0,20}|番外[^\n]{0,25}|终章[^\n]{0,20})[ \t\u3000]*$/;

function isChapLine(t){
  if(!t || t.length>60) return false;
  if(/[。，、；：！？…”]$/.test(t)) return false;   /* 句末标点的不算标题，避免把正文当成章名 */
  return CHAP_RE.test(t);
}

function parseTxt(text, bookKey){
  var lines = text.split('\n');
  var marks = [];
  for(var i=0;i<lines.length;i++){
    var ln = lines[i].trim();
    if(isChapLine(ln)) marks.push({ i:i, title:ln });
  }
  var chapters = [];
  if(marks.length>=2 && marks[0].i<400){
    if(marks[0].i>0){
      var head = lines.slice(0,marks[0].i).join('\n').trim();
      if(head) chapters.push({ title:'前言', text:head });
    }
    for(var m=0;m<marks.length;m++){
      var s = marks[m].i, e = (m+1<marks.length)? marks[m+1].i : lines.length;
      chapters.push({ title:marks[m].title, text:lines.slice(s+1,e).join('\n').trim() });
    }
  }else{
    chapters = splitByLength(lines, 9000);
  }
  chapters = refineChapters(chapters);
  return { title: cleanTitle(bookKey), chapters: chapters };
}

function splitByLength(lines, size){
  var out=[], buf=[], len=0, n=1;
  for(var i=0;i<lines.length;i++){
    buf.push(lines[i]); len += lines[i].length+1;
    if(len>=size){
      out.push({ title:'第 '+n+' 节', text:buf.join('\n').trim() });
      buf=[]; len=0; n++;
    }
  }
  if(buf.join('').trim()) out.push({ title:'第 '+n+' 节', text:buf.join('\n').trim() });
  return out;
}

/* 超长章节按段落切块，避免单章几万字渲染卡顿 */
function refineChapters(chapters){
  var out=[], MAX=20000;
  for(var i=0;i<chapters.length;i++){
    var c = chapters[i];
    if(!c.text){ continue; }
    if(c.text.length<=MAX){ out.push(c); continue; }
    var paras = c.text.split('\n'), buf='', part=1;
    for(var p=0;p<paras.length;p++){
      if((buf+paras[p]).length > MAX && buf){
        out.push({ title:c.title+(part>1?(' ('+part+')'):''), text:buf.trim() });
        buf=''; part++;
      }
      buf += paras[p]+'\n';
    }
    if(buf.trim()) out.push({ title:c.title+(part>1?(' ('+part+')'):''), text:buf.trim() });
  }
  return out;
}

function cleanTitle(name){
  var t = name.replace(/\.(txt|epub)$/i,'');
  t = t.replace(/\[[^\]]*\]|\([^)]*\)|（[^）]*）/g,'').trim();
  return t || name;
}


/* ================= EPUB 解析 ================= */
function readZip(buf){
  var dv = new DataView(buf);
  var eocd = -1, len = buf.byteLength;
  for(var i=len-22;i>=Math.max(0,len-66000);i--){
    if(dv.getUint32(i,true)===0x06054b50){ eocd=i; break; }
  }
  if(eocd<0) throw new Error('不是有效的 EPUB');
  var count = dv.getUint16(eocd+10,true);
  var off = dv.getUint32(eocd+16,true);
  var map = {};
  for(var k=0;k<count;k++){
    if(dv.getUint32(off,true)!==0x02014b50) break;
    var method = dv.getUint16(off+10,true);
    var csize  = dv.getUint32(off+20,true);
    var nlen   = dv.getUint16(off+28,true);
    var elen   = dv.getUint16(off+30,true);
    var clen   = dv.getUint16(off+32,true);
    var lho    = dv.getUint32(off+42,true);
    var name   = new TextDecoder('utf-8').decode(new Uint8Array(buf,off+46,nlen));
    map[name] = { method:method, csize:csize, lho:lho };
    off += 46+nlen+elen+clen;
  }
  function raw(name){
    var it = map[name]; if(!it) return null;
    var l = it.lho;
    var nlen = dv.getUint16(l+26,true), elen = dv.getUint16(l+28,true);
    var start = l+30+nlen+elen;
    return new Uint8Array(buf, start, it.csize);
  }
  function inflate(bytes){
    if(typeof DecompressionStream==='undefined') throw new Error('浏览器太旧，不支持解压 EPUB');
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(function(ab){ return new Uint8Array(ab); });
  }
  function get(name){
    var it = map[name]; if(!it) return Promise.resolve(null);
    var bytes = raw(name);
    if(it.method===0) return Promise.resolve(bytes);
    return inflate(bytes);
  }
  return { list:Object.keys(map), get:get, map:map };
}

function joinPath(base, rel){
  if(!rel) return base;
  if(/^[a-z]+:/i.test(rel)) return rel;
  var parts = (base ? base.split('/').slice(0,-1) : []).concat(rel.split('/'));
  var out=[];
  for(var i=0;i<parts.length;i++){
    var p=parts[i];
    if(p==='' || p==='.') continue;
    if(p==='..') out.pop(); else out.push(p);
  }
  return out.join('/');
}
function dirOf(p){ var i=p.lastIndexOf('/'); return i<0?'':p.slice(0,i+1); }

function htmlToText(html){
  var s = html.replace(/<\?xml[\s\S]*?\?>/gi,'')
              .replace(/<!DOCTYPE[\s\S]*?>/gi,'')
              .replace(/<script[\s\S]*?<\/script>/gi,'')
              .replace(/<style[\s\S]*?<\/style>/gi,'')
              .replace(/<br\s*\/?>/gi,'\n')
              .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|tr|section|article|blockquote)>/gi,'\n\n')
              .replace(/<[^>]+>/g,'');
  var doc = new DOMParser().parseFromString(s,'text/html');
  var t = doc.body ? doc.body.textContent : s;
  return t.replace(/\u00a0/g,' ').replace(/\n{3,}/g,'\n\n').replace(/[ \t\u3000]+\n/g,'\n').trim();
}

function parseEpub(buf){
  var zip = readZip(buf);
  var dec = new TextDecoder('utf-8');
  function readText(name){ return zip.get(name).then(function(b){ return b?dec.decode(b):null; }); }

  return readText('META-INF/container.xml').then(function(cx){
    if(!cx) throw new Error('EPUB 结构异常');
    var doc = new DOMParser().parseFromString(cx,'text/xml');
    var rf = doc.getElementsByTagName('rootfile')[0];
    var opfPath = rf ? rf.getAttribute('full-path') : null;
    if(!opfPath) throw new Error('找不到 OPF');
    return readText(opfPath).then(function(opfTxt){
      var opf = new DOMParser().parseFromString(opfTxt,'text/xml');
      var base = dirOf(opfPath);
      var items = {}, order = [];
      var els = opf.getElementsByTagName('item');
      for(var i=0;i<els.length;i++){
        var el=els[i];
        var id = el.getAttribute('id');
        items[id] = {
          href: joinPath(opfPath, el.getAttribute('href')||''),
          type: el.getAttribute('media-type')||'',
          props: el.getAttribute('properties')||''
        };
      }
      var spineEls = opf.getElementsByTagName('itemref');
      for(var j=0;j<spineEls.length;j++){
        var idref = spineEls[j].getAttribute('idref');
        if(items[idref]) order.push(items[idref]);
      }
      var title='';
      var tEls = opf.getElementsByTagName('dc:title');
      if(!tEls.length){
        var all = opf.getElementsByTagName('*');
        for(var a=0;a<all.length;a++){ if(all[a].localName==='title'){ tEls=[all[a]]; break; } }
      }
      if(tEls.length) title = (tEls[0].textContent||'').trim();

      /* 封面 */
      var coverPath=null;
      for(var id in items){ if(/cover-image/.test(items[id].props)) coverPath=items[id].href; }
      if(!coverPath){
        var metas = opf.getElementsByTagName('meta');
        for(var m=0;m<metas.length;m++){
          if(metas[m].getAttribute('name')==='cover'){
            var cid = metas[m].getAttribute('content');
            if(items[cid]) coverPath = items[cid].href;
          }
        }
      }

      /* 目录 nav */
      var navPath=null;
      for(var id2 in items){ if(/nav/.test(items[id2].props)) navPath = items[id2].href; }
      var navMap = {};
      var navP = navPath ? readText(navPath).then(function(navHtml){
        if(!navHtml) return;
        var nd = new DOMParser().parseFromString(navHtml,'text/html');
        var as = nd.getElementsByTagName('a');
        for(var i2=0;i2<as.length;i2++){
          var href = as[i2].getAttribute('href')||'';
          var clean = href.split('#')[0];
          if(!clean) continue;
          var full = joinPath(navPath, clean);
          var label = (as[i2].textContent||'').replace(/\s+/g,' ').trim();
          if(label && !navMap[full]) navMap[full]=label;
        }
      }) : Promise.resolve();

      return navP.then(function(){
        var chapters=[];
        var idx=0;
        function next(){
          if(idx>=order.length) return Promise.resolve();
          var it = order[idx++];
          if(!/xhtml|html|htm/i.test(it.type+it.href)) return next();
          return readText(it.href).then(function(h){
            if(!h) return next();
            var text = htmlToText(h);
            if(!text || text.length<2) return next();
            var nm = navMap[it.href];
            if(!nm){
              var hd = new DOMParser().parseFromString(h,'text/html');
              var hEl = hd.querySelector('h1,h2,h3,title');
              if(hEl) nm = (hEl.textContent||'').trim().slice(0,40);
            }
            chapters.push({ title: nm || ('第 '+(chapters.length+1)+' 节'), text:text });
            return next();
          });
        }
        return next().then(function(){
          var coverUrl=null;
          var p = coverPath ? zip.get(coverPath).then(function(bytes){
            if(!bytes) return null;
            var ext = (coverPath.match(/\.(\w+)$/)||[,'jpeg'])[1].toLowerCase();
            var mime = ext==='png'?'image/png':ext==='gif'?'image/gif':ext==='webp'?'image/webp':'image/jpeg';
            var url = URL.createObjectURL(new Blob([bytes],{type:mime}));
            coverUrl = url; return url;
          }) : Promise.resolve(null);
          return p.then(function(){
            return { title:title, author:'', chapters:refineChapters(chapters), cover:coverUrl };
          });
        });
      });
    });
  });
}
