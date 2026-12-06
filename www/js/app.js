/* ============ AlbumBox 逻辑 ============ */
(function () {
  var STORE_KEY = 'albumbox.collection.v2';   // 存完整专辑对象
  var API_BASE = window.ALBUMBOX_API_BASE || '';  // 空 = 同源 /api/*（由 server.js 代理）

  var $ = function (s) { return document.querySelector(s); };
  var shelfWrap = $('#shelfWrap');
  var emptyHint = $('#emptyHint');
  var countNum = $('#countNum');
  var viewShelf = $('#view-shelf');
  var viewDetail = $('#view-detail');
  var detailScroll = $('#detailScroll');
  var sheet = $('#sheetSearch');
  var searchInput = $('#searchInput');
  var searchResults = $('#searchResults');
  var toastEl = $('#toast');

  /* ---------- 网易云 API ---------- */
  // App 内走原生插件（绕过跨域）；浏览器内走 server.js 代理
  var nativeNet = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NetProxy) || null;

  function api(path) {
    if (nativeNet) {
      return nativeNet.get({ path: path }).then(function (res) {
        return JSON.parse(res.data);
      });
    }
    return fetch(API_BASE + path, { headers: { Accept: 'application/json' } })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      });
  }

  // 封面图：App 内用原生取图转 dataURL（避开防盗链/CORS）
  var picCache = {};
  function resolvePic(url) {
    if (!url || !nativeNet) return Promise.resolve(url);
    if (picCache[url]) return Promise.resolve(picCache[url]);
    return nativeNet.image({ url: url })
      .then(function (r) { picCache[url] = r.dataUrl; return r.dataUrl; })
      .catch(function () { return url; });
  }

  function searchAlbums(q) {
    return api('/api/search?type=10&limit=20&s=' + encodeURIComponent(q))
      .then(function (d) {
        var list = (d && d.result && d.result.albums) || [];
        return list.map(mapListAlbum);
      });
  }

  function fetchAlbum(id) {
    return api('/api/album/' + id).then(function (d) {
      var a = d.album || {};
      var songs = d.songs || a.songs || [];
      return {
        id: String(a.id),
        title: a.name || '',
        artist: (a.artist && a.artist.name) || joinArtists(a.artists),
        company: a.company || '未知发行',
        date: a.publishTime ? fmtDate(a.publishTime) : '',
        pic: upgradePic(a.picUrl || a.blurPicUrl),
        intro: (a.description || a.briefDesc || '暂无专辑简介').trim(),
        tracks: songs.map(function (s) {
          return {
            id: s.id,
            name: s.name || '',
            dur: s.dt ? fmtDur(s.dt) : '',
            fee: s.fee
          };
        })
      };
    });
  }

  function fetchStats(id) {
    return api('/api/album/' + id + '/stats')
      .then(function (d) {
        return {
          comments: d.commentCount || 0,
          likes: d.subCount || 0,   // subCount = 专辑收藏数
          shares: d.shareCount || 0
        };
      })
      .catch(function () { return { comments: 0, likes: 0, shares: 0 }; });
  }

  function mapListAlbum(a) {
    return {
      id: String(a.id),
      title: a.name || '',
      artist: (a.artist && a.artist.name) || '',
      size: a.size,
      pic: upgradePic(a.picUrl || a.blurPicUrl),
      date: a.publishTime ? fmtDate(a.publishTime) : '',
      company: a.company || ''
    };
  }

  function upgradePic(u) {
    if (!u) return '';
    return u.replace(/^http:/, 'https:') + '?param=300y300';
  }
  function joinArtists(arr) {
    return (arr || []).map(function (x) { return x.name; }).join(' / ');
  }
  function fmtDate(ts) {
    var d = new Date(ts);
    if (isNaN(d)) return '';
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '.' + p(d.getMonth() + 1) + '.' + p(d.getDate());
  }
  function fmtDur(ms) {
    var s = Math.round(ms / 1000);
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  }

  /* ---------- 本地存储 ---------- */
  var collection = load();
  function load() {
    try {
      var raw = localStorage.getItem(STORE_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(collection)); }
    catch (e) { toast('存储空间不足，未能保存'); }
  }
  function isCollected(id) {
    return collection.some(function (a) { return a.id === String(id); });
  }
  function addToCollection(album) {
    if (isCollected(album.id)) return false;
    collection.push(album);
    save(); renderShelf();
    return true;
  }
  function removeFromCollection(id) {
    collection = collection.filter(function (a) { return a.id !== String(id); });
    save(); renderShelf();
  }
  function albumById(id) {
    var hit = null;
    collection.forEach(function (a) { if (a.id === String(id)) hit = a; });
    return hit;
  }

  /* ---------- 工具 ---------- */
  function initials(a) { return (a.title || '♪').trim().slice(0, 2); }
  function fmtNum(v) {
    if (typeof v === 'number') return v >= 10000 ? (v / 10000).toFixed(1) + '万' : String(v);
    return String(v == null ? 0 : v);
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  var toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 1800);
  }

  /* ---------- 封面渲染 ---------- */
  function coverHtml(a, tag) {
    if (a.pic) {
      return '<img class="cover-img" data-pic="' + esc(a.pic) + '" alt="' + esc(a.title) + '" ' +
        'src="' + (nativeNet ? '' : esc(a.pic)) + '" loading="lazy" ' +
        'onerror="this.style.display=\'none\'">';
    }
    return '<div class="cover-fallback"><div class="mono">' + esc(initials(a)) +
      '<small>' + esc(a.artist) + '</small></div></div>';
  }

  // App 内：把占位 img 换成原生取到的 dataURL
  function hydratePics(root) {
    if (!nativeNet) return;
    (root || document).querySelectorAll('img[data-pic]').forEach(function (img) {
      var url = img.getAttribute('data-pic');
      if (!url || img.dataset.hydrated) return;
      img.dataset.hydrated = '1';
      resolvePic(url).then(function (src) {
        if (src) { img.src = src; img.style.display = ''; }
      }).catch(function () { img.style.visibility = 'hidden'; });
    });
  }

  /* ---------- 柜子 ---------- */
  function renderShelf() {
    countNum.textContent = collection.length;
    shelfWrap.innerHTML = '';
    if (!collection.length) { emptyHint.style.display = ''; return; }
    emptyHint.style.display = 'none';

    var perRow = window.matchMedia('(min-width: 761px)').matches ? 5 : 3;
    var rows = Math.ceil(collection.length / perRow);
    for (var r = 0; r < rows; r++) {
      var row = document.createElement('div');
      row.className = 'shelf-row';
      for (var c = 0; c < perRow; c++) {
        var a = collection[r * perRow + c];
        if (!a) continue;
        row.appendChild(buildCase(a));
      }
      shelfWrap.appendChild(row);
    }
    hydratePics(shelfWrap);
  }

  function buildCase(a) {
    var el = document.createElement('div');
    el.className = 'case';
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', a.title + ' ' + a.artist);
    el.innerHTML =
      '<div class="case-cover">' + coverHtml(a) + '<div class="sheen"></div>' +
        '<div class="case-title">' + esc(a.title) + '</div></div>';
    el.addEventListener('click', function () { openDetail(a.id); });

    var timer = null;
    el.addEventListener('pointerdown', function () {
      timer = setTimeout(function () {
        if (confirm('把《' + a.title + '》从收藏馆移除？')) {
          removeFromCollection(a.id); toast('已移除');
        }
      }, 700);
    });
    ['pointerup', 'pointercancel', 'pointerleave', 'click'].forEach(function (ev) {
      el.addEventListener(ev, function () { clearTimeout(timer); });
    });
    return el;
  }

  /* ---------- 详情 ---------- */
  function openDetail(id) {
    var a = albumById(id);
    if (!a) return;
    viewShelf.classList.remove('active');
    viewDetail.classList.add('active');
    window.scrollTo(0, 0);

    detailScroll.innerHTML = buildDetail(a, null);
    bindDetail(a);
    renderShelf();

    // 异步补数据：简介 + 曲目 + 统计数据
    Promise.all([
      fetchAlbum(a.id).catch(function () { return null; }),
      fetchStats(a.id)
    ]).then(function (res) {
      var live = res[0], stats = res[1];
      if (live) {
        if (live.intro && live.intro !== '暂无专辑简介') a.intro = live.intro;
        if (live.tracks && live.tracks.length) a.tracks = live.tracks;
        if (live.company && live.company !== '未知发行') a.company = live.company;
        if (live.date) a.date = live.date;
        if (live.pic) a.pic = live.pic;
      }
      a.stats = stats;
      albumById(a.id) && Object.assign(albumById(a.id), a);
      save(); renderShelf();
      detailScroll.innerHTML = buildDetail(a, stats);
      hydratePics(detailScroll);
      bindDetail(a);
    });
  }

  function bindDetail(a) {
    var back = detailScroll.querySelector('.detail-back');
    if (back) back.addEventListener('click', closeDetail);
    detailScroll.querySelectorAll('.btn-listen').forEach(function (btn) {
      btn.addEventListener('click', function () {
        listen(btn.getAttribute('data-song'));
      });
    });
  }

  function closeDetail() {
    viewDetail.classList.remove('active');
    viewShelf.classList.add('active');
  }

  function buildDetail(a, stats) {
    var tracks = (a.tracks || []);
    var trackHtml = tracks.length
      ? tracks.map(function (t, i) {
          return '<div class="track-row" style="animation-delay:' + (i * 16) + 'ms">' +
            '<div class="track-idx">' + (i + 1) + '</div>' +
            '<div class="track-name">' + esc(t.name) + '</div>' +
            '<div class="track-dur">' + esc(t.dur || '') + '</div>' +
            '<button class="btn-listen" data-song="' + esc(t.id || t.name) + '">点击收听</button>' +
          '</div>';
        }).join('')
      : '<div class="track-loading">正在读取曲目…</div>';

    var s = stats || a.stats || {};
    return '' +
      '<div class="detail-hero">' +
        '<button class="detail-back">‹ 返回收藏柜</button>' +
        '<div class="detail-cover-wrap"><div class="detail-cover">' + coverHtml(a) + '</div></div>' +
        '<h1 class="detail-title">' + esc(a.title) + '</h1>' +
        '<div class="detail-artist">' + esc(a.artist) + '</div>' +
        '<div class="detail-meta">' + esc(a.date) + (a.company ? ' · ' + esc(a.company) : '') + '</div>' +
        '<div class="detail-stats">' +
          '<div class="stat"><div class="v">' + fmtNum(s.comments) + '</div><div class="k">评论</div></div>' +
          '<div class="stat"><div class="v">' + fmtNum(s.likes) + '</div><div class="k">收藏</div></div>' +
          '<div class="stat"><div class="v">' + fmtNum(s.shares) + '</div><div class="k">转发</div></div>' +
        '</div>' +
        '<div class="detail-intro' + (a.intro ? '' : ' muted') + '">' + esc(a.intro || '正在读取专辑简介…') + '</div>' +
      '</div>' +
      '<div class="track-list">' + trackHtml + '</div>';
  }

  function listen(songId) {
    // 跳转网易云 APP 播放页；未安装则回落网页
    if (songId && /^\d+$/.test(songId)) {
      location.href = 'orpheus://song/' + songId;
      setTimeout(function () {
        location.href = 'https://music.163.com/#/song?id=' + songId;
      }, 900);
    } else {
      location.href = 'https://music.163.com/#/search/m/?s=' + encodeURIComponent(songId || '');
    }
  }

  /* ---------- 搜索 ---------- */
  function openSheet() {
    sheet.classList.add('open');
    setTimeout(function () { searchInput.focus(); }, 150);
  }
  function closeSheet() { sheet.classList.remove('open'); }

  var searchSeq = 0;
  function doSearch() {
    var q = searchInput.value.trim();
    if (!q) { searchResults.innerHTML = '<div class="search-empty">输入专辑名或歌手试试</div>'; return; }
    var seq = ++searchSeq;
    searchResults.innerHTML = '<div class="search-empty">搜索中…</div>';

    searchAlbums(q).then(function (list) {
      if (seq !== searchSeq) return;
      if (!list.length) {
        searchResults.innerHTML = '<div class="search-empty">没搜到专辑，换个关键词试试</div>';
        return;
      }
      searchResults.innerHTML = list.map(function (a) {
        var done = isCollected(a.id);
        return '<div class="result-row" data-id="' + esc(a.id) + '">' +
          '<div class="result-thumb">' + coverHtml(a) +
            '<span class="thumb-fallback">' + esc(initials(a)) + '</span>' + '</div>' +
          '<div class="result-info">' +
            '<div class="t">' + esc(a.title) + '</div>' +
            '<div class="s">' + esc(a.artist) + (a.date ? ' · ' + esc(a.date) : '') + (a.size ? ' · ' + a.size + ' 首' : '') + '</div>' +
          '</div>' +
          '<button class="btn-collect' + (done ? ' done' : '') + '">' + (done ? '已收藏' : '收藏') + '</button>' +
        '</div>';
      }).join('');
      hydratePics(searchResults);

      searchResults.querySelectorAll('.result-row').forEach(function (row) {
        var btn = row.querySelector('.btn-collect');
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          var id = row.getAttribute('data-id');
          if (isCollected(id)) { toast('已经在馆里了'); return; }
          var item = list.filter(function (x) { return x.id === id; })[0];
          btn.textContent = '…';
          fetchAlbum(id).then(function (full) {
            var album = Object.assign({}, item, full);
            addToCollection(album);
            btn.textContent = '已收藏';
            btn.classList.add('done');
            toast('已放进收藏柜');
          }).catch(function () {
            btn.textContent = '收藏';
            toast('读取专辑失败，再试一次');
          });
        });
      });
    }).catch(function (err) {
      if (seq !== searchSeq) return;
      searchResults.innerHTML =
        '<div class="search-empty">搜索失败：' + esc(err.message) +
        '<br><span class="hint">需通过 server.js 启动（同源代理），直接打开 HTML 文件无法跨域</span></div>';
    });
  }

  /* ---------- 事件 ---------- */
  $('#btnAdd').addEventListener('click', openSheet);
  $('#btnDoSearch').addEventListener('click', doSearch);
  searchInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') doSearch(); });
  sheet.querySelector('.sheet-backdrop').addEventListener('click', closeSheet);
  window.addEventListener('resize', function () {
    if (viewShelf.classList.contains('active')) renderShelf();
  });

  renderShelf();
})();
