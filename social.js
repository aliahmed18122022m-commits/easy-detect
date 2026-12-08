/* ============ community / auth layer (stage 1) ============ */
(function () {
  'use strict';
  var SUPABASE_URL = 'https://eovyffjaeckqjcgiraks.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_5CVQ5s80wC-1vA7YxIswaQ_9HgswYFF';

  var q = function (sel) { return document.querySelector(sel); };
  var el = function (tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  };

  var state = { session: null, me: null, channel: null, chatLoaded: false, seen: {} };
  var sb = null;

  function siteUrl() {
    return location.origin + location.pathname;
  }
  function returningFromOauth() {
    return /[?&](code|error|error_description)=/.test(location.search) ||
      /(^|[#&])(access_token|error_description)=/.test(location.hash);
  }

  function routeName() {
    return (location.hash || '').replace(/^#\/?/, '').trim() || 'home';
  }
  function displayName() {
    if (state.me && state.me.display_name) return state.me.display_name;
    var e = state.session && state.session.user && state.session.user.email;
    return e ? e.split('@')[0] : 'مستخدم';
  }
  function setStatus(node, msg, kind) {
    if (!node) return;
    node.textContent = msg || '';
    node.className = 'status' + (kind ? ' ' + kind : '');
  }
  function fmtTime(iso) {
    try {
      return new Date(iso).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }

  /* ---------------- auth state ---------------- */
  async function loadMe() {
    state.me = null;
    if (!state.session) return;
    try {
      var res = await sb.from('profiles')
        .select('id,email,display_name,is_admin,avatar_url,bio,german_level,native_language,country,level_de,level_fr,level_es,hero_until,hero_ring,supporter')
        .eq('id', state.session.user.id)
        .maybeSingle();
      if (res.data) { state.me = res.data; try { pbPaint(); repaintRings(); paintProfileDeco(25); } catch (e1) {} return; }
      if (res.error) return;
      var email = state.session.user.email || null;
      var meta = (state.session.user.user_metadata || {});
      var ins = await sb.from('profiles').insert({
        id: state.session.user.id,
        email: email,
        display_name: meta.full_name || meta.name || (email ? email.split('@')[0] : 'مستخدم'),
      }).select('id,email,display_name,is_admin,avatar_url,bio,german_level,native_language,country,level_de,level_fr,level_es,hero_until,hero_ring,supporter').maybeSingle();
      if (ins.data) state.me = ins.data;
    } catch (e) { /* keep going: chat still works */ }
  }

  function paint() {
    var on = !!state.session;
    var admin = !!(state.me && state.me.is_admin);
    try { admFab(); } catch (e) {}

    var authCard = q('#authCard');
    if (authCard) authCard.hidden = on;
    var dmForm = q('#dmForm');
    if (dmForm) dmForm.hidden = !on;
    var dmGate = q('#dmGate');
    if (dmGate) dmGate.hidden = on;

    var btn = q('#authBtn');
    if (btn) btn.textContent = on ? displayName() : 'دخول';
    try { if (PB.ready) pbPaint(); } catch (e) {}
    var navAdmin = q('#navAdmin');
    if (navAdmin) {
      navAdmin.hidden = !admin;
      navAdmin.style.display = admin ? '' : 'none';
      navAdmin.setAttribute('aria-hidden', admin ? 'false' : 'true');
    }

    var gate = q('#adminGate');
    if (gate) gate.hidden = admin;
    var inbox = q('#adminInbox');
    if (inbox) inbox.hidden = !admin;
    if (!admin) {
      var al = q('#adminList');
      if (al) al.innerHTML = '';
      var ac = q('#adminCount');
      if (ac) ac.textContent = '';
    }
  }

  /* ---------------- chat ---------------- */
  /* ---------------- admin inbox ---------------- */
  async function loadAdmin() {
    var list = q('#adminList');
    if (!list) return;
    if (!state.session) { list.innerHTML = ''; return; }
    if (!state.me) { try { await loadMe(); } catch (e) {} }
    if (!(state.me && state.me.is_admin)) { list.innerHTML = ''; return; }
    setStatus(q('#adminStatus'), 'بنجيب الرسايل…');
    var res = await sb.from('admin_messages')
      .select('id,user_id,email,body,created_at,is_read')
      .order('created_at', { ascending: false })
      .limit(100);
    if (res.error) {
      setStatus(q('#adminStatus'), res.error.message, 'no');
      return;
    }
    list.innerHTML = '';
    var unread = 0;
    res.data.forEach(function (m) { if (!m.is_read) unread++; });
    var cnt = q('#adminCount');
    if (cnt) cnt.textContent = res.data.length ? (res.data.length + ' رسالة · ' + unread + ' جديدة') : '';
    if (!res.data.length) {
      list.appendChild(el('div', 'chatempty', 'مفيش رسايل لسه.'));
      setStatus(q('#adminStatus'), '');
      return;
    }
    res.data.forEach(function (m) {
      var row = el('div', 'admrow' + (m.is_read ? '' : ' unread'));
      var who = el('div', 'who');
      who.appendChild(el('span', 'em', m.email || 'مستخدم'));
      who.appendChild(el('time', null, fmtTime(m.created_at)));
      row.appendChild(who);
      row.appendChild(el('div', 'txt', m.body));
      var foot = el('div', 'foot');
      if (m.is_read) {
        foot.appendChild(el('span', 'done', '✓ مقروءة'));
      } else {
        var b = el('button', 'pillbtn', 'علّم كمقروءة');
        b.type = 'button';
        b.addEventListener('click', async function () {
          b.disabled = true;
          var up = await sb.from('admin_messages').update({ is_read: true }).eq('id', m.id);
          if (up.error) {
            setStatus(q('#adminStatus'), up.error.message, 'no');
            b.disabled = false;
            return;
          }
          setStatus(q('#adminStatus'), 'اتعلّمت كمقروءة.', 'ok');
          loadAdmin();
        });
        foot.appendChild(b);
      }
      row.appendChild(foot);
      list.appendChild(row);
    });
    setStatus(q('#adminStatus'), '');
  }

  /* ---------------- page hooks ---------------- */
  window.addEventListener('hashchange', function () { onRoute(); });
  window.addEventListener('popstate', function () { onRoute(); });
  function onRoute() {
    var r = routeName();
    if (r === 'community') {
      paint();
    } else if (r === 'admin') {
      paint();
      loadAdmin();
    }
  }

  /* ---------------- wire the auth card ---------------- */
  function wire() {
    var mode = 'signin';

    function setMode(next) {
      mode = next;
      var si = q('#tabSignin'), su = q('#tabSignup');
      if (si) si.setAttribute('aria-pressed', String(mode === 'signin'));
      if (su) su.setAttribute('aria-pressed', String(mode === 'signup'));
      var nf = q('#nameField');
      if (nf) nf.hidden = mode !== 'signup';
      var sub = q('#authSubmit');
      if (sub) sub.textContent = mode === 'signin' ? 'دخول' : 'اعمل حساب';
      var title = q('#authTitle');
      if (title) title.textContent = mode === 'signin' ? 'ادخل عشان تشارك' : 'اعمل حساب جديد';
      var pass = q('#authPass');
      if (pass) pass.setAttribute('autocomplete', mode === 'signin' ? 'current-password' : 'new-password');
      setStatus(q('#authStatus'), '');
    }

    if (q('#tabSignin')) q('#tabSignin').addEventListener('click', function () { setMode('signin'); });
    if (q('#tabSignup')) q('#tabSignup').addEventListener('click', function () { setMode('signup'); });

    var form = q('#authForm');
    if (form) form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var email = (q('#authEmail').value || '').trim();
      var pass = q('#authPass').value || '';
      var name = (q('#authName').value || '').trim();
      var out = q('#authStatus');
      if (!email || !pass) { setStatus(out, 'اكتب الإيميل والباسورد.', 'no'); return; }
      var btn = q('#authSubmit');
      btn.disabled = true;
      setStatus(out, mode === 'signin' ? 'بندخل…' : 'بنعمل الحساب…');
      try {
        if (mode === 'signin') {
          var r = await sb.auth.signInWithPassword({ email: email, password: pass });
          if (r.error) { setStatus(out, r.error.message, 'no'); }
          else { setStatus(out, 'Welcome', 'ok'); q('#authPass').value = ''; }
        } else {
          var s = await sb.auth.signUp({
            email: email,
            password: pass,
            options: { data: { full_name: name || email.split('@')[0] } }
          });
          if (s.error) { setStatus(out, s.error.message, 'no'); }
          else if (!s.data.session) { setStatus(out, 'بعتنالك إيميل تأكيد. افتحه واضغط اللينك وبعدين ادخل.', 'ok'); }
          else { setStatus(out, 'الحساب جاهز، Welcome', 'ok'); }
        }
      } catch (e) {
        setStatus(out, 'حصلت مشكلة في الاتصال. جرّب تاني.', 'no');
      }
      btn.disabled = false;
    });

    var g = q('#googleBtn');
    if (g) g.addEventListener('click', async function () {
      var out = q('#authStatus');
      if (!sb) { setStatus(out, 'مكتبة الاتصال مش محمّلة. جرّب تحديث الصفحة.', 'no'); return; }
      g.disabled = true;
      setStatus(out, 'بنجهّز الدخول بجوجل…');
      try {
        var res = await sb.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: siteUrl(), queryParams: { prompt: 'select_account' } }
        });
        if (res && res.error) { setStatus(out, res.error.message, 'no'); g.disabled = false; }
      } catch (e) {
        setStatus(out, 'مش قادر أبدأ الدخول بجوجل دلوقتي. جرّب تاني.', 'no');
        g.disabled = false;
      }
    });

    var df = q('#dmForm');
    if (df) df.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var body = (q('#dmBody').value || '').trim();
      var out = q('#dmStatus');
      if (!body) { setStatus(out, 'اكتب رسالتك الأول.', 'no'); return; }
      if (!state.session) { setStatus(out, 'ادخل الأول عشان تبعت.', 'no'); return; }
      var btn = q('#dmSend');
      btn.disabled = true;
      setStatus(out, 'بنبعت…');
      var res = await sb.from('admin_messages').insert({
        user_id: state.session.user.id,
        email: state.session.user.email || null,
        body: body
      });
      btn.disabled = false;
      if (res.error) { setStatus(out, res.error.message, 'no'); return; }
      q('#dmBody').value = '';
      setStatus(out, 'وصلت للأدمن. شكراً!', 'ok');
    });

    var gl = q('#dmGateLink');
    if (gl) gl.addEventListener('click', function () { location.hash = '#/community'; q('#authEmail') && q('#authEmail').focus(); });
    var ab = q('#authBtn');
    if (ab) ab.addEventListener('click', function () {
      if (!state.session) { location.hash = '#/community'; }
      else { location.hash = (state.me && state.me.is_admin) ? '#/admin' : '#/community'; }
    });
    var ar = q('#adminRefresh');
    if (ar) ar.addEventListener('click', loadAdmin);

  }

  /* ================= stage 3a: profiles, follow, friends ================= */
  var SOC = {
    people: [], stats: {}, following: {}, friendRows: {}, pendingIn: {}, pendingOut: {},
    loaded: false, view: null, busy: false
  };

  function socCss() {
    if (document.getElementById('socialCss')) return;
    var css = [
      '.socialcard{margin-top:18px;padding:18px}',
      '.socialcard .shead{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}',
      '.peoplebar{display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap}',
      '.peoplelist{display:flex;flex-direction:column;gap:10px}',
      '.prow{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.06)}',
      '.prow .who{flex:1;min-width:0}',
      '.prow .nm{font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.prow .mini{font-size:12px;color:var(--muted,#9a9a9a);margin-top:2px}',
      '.prow .acts{display:flex;gap:6px;flex-wrap:wrap}',
      '.av{width:42px;height:42px;border-radius:50%;overflow:hidden;flex:0 0 42px;display:flex;align-items:center;justify-content:center;background:rgba(255,106,26,.18);color:#ffb083;font-weight:800;font-size:18px}',
      '.av img{width:100%;height:100%;object-fit:cover;display:block}',
      '.av.big{width:88px;height:88px;flex:0 0 88px;font-size:34px}',
      '.btn-s{font:inherit;font-size:12px;padding:6px 10px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:#eee;cursor:pointer}',
      '.btn-s.on{border-color:var(--accent,#ff6a1a);color:#ffb083;background:rgba(255,106,26,.12)}',
      '.btn-s.pri{background:var(--accent,#ff6a1a);border-color:var(--accent,#ff6a1a);color:#1a0d05;font-weight:700}',
      '.btn-s[disabled]{opacity:.55;cursor:default}',
      '.pmodal{position:fixed;inset:0;z-index:90;display:flex;align-items:flex-end;justify-content:center;padding:0}',
      '.pmodal[hidden]{display:none}',
      '.pmodal .bg{position:absolute;inset:0;background:rgba(0,0,0,.62)}',
      '.pmodal .box{position:relative;width:min(560px,100%);max-height:86vh;overflow:auto;border-radius:20px 20px 0 0;padding:20px;background:#141110;border:1px solid rgba(255,255,255,.09)}',
      '.phead{display:flex;gap:14px;align-items:center}',
      '.phead .nm{font-size:19px;font-weight:800;color:#fff}',
      '.phead .bio{font-size:13px;color:var(--muted,#9a9a9a);margin-top:4px;line-height:1.5}',
      '.pchips .chip{display:inline-flex;align-items:center;gap:5px}',
      '.flagim{width:18px;height:13px;border-radius:2px;object-fit:cover;display:inline-block;flex:0 0 auto;vertical-align:-1px}',
      '.flab{display:inline-flex;align-items:center;gap:6px}',
      '.pchips{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}',
      '.chip{font-size:11px;padding:3px 8px;border-radius:999px;background:rgba(255,106,26,.14);color:#ffb083;border:1px solid rgba(255,106,26,.25)}',
      '.pedit select{width:100%;font:inherit;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:#fff}',
      '.pavwrap{display:flex;flex-direction:column;align-items:center;gap:6px;margin:2px 0 10px}',
      '.pavbtn{position:relative;background:none;border:none;padding:0;cursor:pointer;border-radius:50%}',
      '.pavbtn .av.big{width:96px;height:96px;font-size:34px}',
      '.pavedit{position:absolute;bottom:0;left:0;width:30px;height:30px;border-radius:50%;background:var(--accent,#ff6a1a);color:#1a0d05;display:flex;align-items:center;justify-content:center;font-size:14px;border:2px solid #141110}',
      '.pavhint{font-size:12px;color:var(--muted,#9a9a9a);text-align:center}',
      '.prow2{display:flex;gap:8px;margin-top:8px}',
      '.pstats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;text-align:center;margin:16px 0;padding:12px 0;border-top:1px solid rgba(255,255,255,.08);border-bottom:1px solid rgba(255,255,255,.08)}',
      '.pstats b{display:block;font-size:17px;color:#fff}',
      '.pstats span{font-size:12px;color:var(--muted,#9a9a9a)}',
      '.pacts{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px}',
      '.pedit{display:flex;flex-direction:column;gap:10px;margin-top:10px}',
      '.pedit label{font-size:12px;color:var(--muted,#9a9a9a)}',
      '.pedit input[type=text],.pedit textarea{width:100%;font:inherit;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:#fff}',
      '.reqrow{display:flex;align-items:center;gap:10px;padding:8px 0}',
      '.reqrow .who{flex:1}',
      '.reqrow .nm{font-weight:700;color:#fff;font-size:14px}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'socialCss';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function socStatus(msg, kind) {
    var n = q('#socialStatus');
    if (!n) return;
    n.textContent = msg || '';
    n.className = 'status' + (kind ? ' ' + kind : '');
  }

  var ADM = { ids: {}, ready: false,
    has: function (id) { return !!(id && this.ids[String(id)]); },
    add: function (id) { if (id) this.ids[String(id)] = 1; },
    load: async function () {
      try { if (state.me && state.me.is_admin) ADM.add(state.me.id); } catch (e) {}
      try {
        if (sb && state.session) {
          var r = await sb.from('profiles_public').select('id,is_admin').eq('is_admin', true).limit(200);
          ((r.data) || []).forEach(function (x) { if (x.is_admin) ADM.add(x.id); });
        }
      } catch (e) {}
      ADM.ready = true;
      try { refreshPeople(); } catch (e) {}
      try { roomsRender(); } catch (e) {}
      try { roomPageRender(); } catch (e) {}
      try { pbPaint(); } catch (e) {}
    } };

  function admNote(rows) {
    (rows || []).forEach(function (r) { if (r && r.is_admin) ADM.add(r.id); });
  }

  function socAvatar(url, name, big, uid) {
    var w = el('div', 'av' + (big ? ' big' : ''));
    if (uid && ADM.has(uid)) w.classList.add('admring');
    try { paintHeroRing(w, uid); } catch (e0) {}
    try {
      var hi = heroInfo(uid);
      if (hi && hi.supporter) {
        var sup = document.createElement('span');
        sup.className = 'supBadge'; sup.textContent = '\u2665';
        sup.title = 'داعم';
        w.appendChild(sup);
      }
    } catch (e1) {}
    if (url) {
      var img = document.createElement('img');
      img.src = url; img.alt = name || ''; img.loading = 'lazy';
      w.appendChild(img);
    } else {
      w.textContent = (name || '؟').trim().charAt(0).toUpperCase();
    }
    return w;
  }

  function socCounts(id) {
    return SOC.stats[id] || { followers: 0, following: 0, friends: 0 };
  }

  function socName(p) {
    return (p && p.display_name) || 'مستخدم';
  }

  function mountPeopleCard() {
    if (document.getElementById('peopleCard')) return;
    var dm = q('#dmCard');
    if (!dm || !dm.parentNode) return;
    var card = el('div', 'glass socialcard');
    card.id = 'peopleCard';
    var head = el('div', 'shead');
    head.appendChild(el('h2', null, 'الأعضاء'));
    var cnt = el('span', 'shint'); cnt.id = 'peopleCount';
    head.appendChild(cnt);
    card.appendChild(head);
    var bar = el('div', 'peoplebar');
    var me = el('button', 'btn-s pri', 'بروفايلي'); me.type = 'button'; me.id = 'myProfileBtn';
    var rf = el('button', 'btn-s', 'تحديث'); rf.type = 'button'; rf.id = 'peopleRefresh';
    bar.appendChild(me); bar.appendChild(rf);
    card.appendChild(bar);
    var list = el('div', 'peoplelist'); list.id = 'peopleList';
    card.appendChild(list);
    var st = el('div', 'status'); st.id = 'socialStatus';
    card.appendChild(st);
    dm.parentNode.insertBefore(card, dm.nextSibling);
    me.addEventListener('click', function () { openProfile(state.session && state.session.user.id); });
    rf.addEventListener('click', function () { refreshPeople(); });
  }

  function ensureModal() {
    if (document.getElementById('pModal')) return;
    var m = el('div', 'pmodal'); m.id = 'pModal'; m.hidden = true;
    var bg = el('div', 'bg');
    var box = el('div', 'box'); box.id = 'pBox';
    m.appendChild(bg); m.appendChild(box);
    document.body.appendChild(m);
    bg.addEventListener('click', closeProfile);
  }

  function closeProfile() {
    SOC.view = null;
    var m = document.getElementById('pModal');
    if (m) m.hidden = true;
  }

  async function refreshPeople() {
    if (!state.session) { renderPeople(); return; }
    var uid = state.session.user.id;
    socStatus('بنجيب الأعضاء…');
    var pr = await sb.from('profiles_public')
      .select('id,display_name,avatar_url,bio,created_at,german_level,native_language,country,level_de,level_fr,level_es,is_admin')
      .order('created_at', { ascending: true })
      .limit(300);
    admNote(pr.data); heroNote(pr.data);
    if (pr.error) { socStatus(pr.error.message, 'no'); return; }
    SOC.people = pr.data || [];
    var st = await sb.from('profile_stats').select('id,followers,following,friends');
    SOC.stats = {};
    (st.data || []).forEach(function (r) { SOC.stats[r.id] = r; });
    SOC.following = {}; SOC.friendRows = {}; SOC.pendingIn = {}; SOC.pendingOut = {};
    var f = await sb.from('follows').select('following_id').eq('follower_id', uid);
    (f.data || []).forEach(function (r) { SOC.following[r.following_id] = 1; });
    var fr = await sb.from('friend_requests')
      .select('id,requester_id,addressee_id,status,created_at')
      .or('requester_id.eq.' + uid + ',addressee_id.eq.' + uid);
    (fr.data || []).forEach(function (r) {
      var other = r.requester_id === uid ? r.addressee_id : r.requester_id;
      if (r.status === 'accepted') { SOC.friendRows[other] = r; }
      else if (r.status === 'pending') {
        if (r.addressee_id === uid) { SOC.pendingIn[other] = r; } else { SOC.pendingOut[other] = r; }
      }
    });
    SOC.loaded = true;
    socStatus('');
    renderPeople();
    if (SOC.view) renderProfile();
  }

  function renderPeople() {
    var list = q('#peopleList');
    var cnt = q('#peopleCount');
    if (!list) return;
    list.innerHTML = '';
    if (!state.session) {
      if (cnt) cnt.textContent = '';
      list.appendChild(el('div', 'chatempty', 'ادخل الأول عشان تشوف الأعضاء وتتابعهم.'));
      return;
    }
    var uid = state.session.user.id;
    var others = SOC.people.filter(function (p) { return p.id !== uid; });
    if (cnt) cnt.textContent = others.length ? (others.length + ' عضو') : '';
    if (!others.length) {
      list.appendChild(el('div', 'chatempty', 'لسه مفيش أعضاء غيرك. ابعت اللينك لحد يجي.'));
      return;
    }
    others.forEach(function (p) { list.appendChild(personRow(p)); });
  }

  function personRow(p) {
    var row = el('div', 'prow');
    row.appendChild(socAvatar(p.avatar_url, socName(p), false, p.id));
    var who = el('div', 'who');
    var nm = el('div', 'nm', socName(p));
    nm.style.cursor = 'pointer';
    nm.addEventListener('click', function () { openProfile(p.id); });
    who.appendChild(nm);
    var c = socCounts(p.id);
    var extra = [];
    COURSE_LANGS.forEach(function (cl) { var lv = levelOf(p, cl[0]); if (lv) extra.push(flagEmoji(cl[2]) + ' ' + lv); });
    if (p.native_language) extra.push(langLabel(p.native_language));
    who.appendChild(el('div', 'mini', c.followers + ' متابع · ' + c.friends + ' صديق' + (extra.length ? ' · ' + extra.join(' · ') : '')));
    var pr = PRES[p.id];
    if (pr && pr.room_id) {
      var prw = el('div', 'pres');
      prw.appendChild(el('span', 'pdot'));
      prw.appendChild(document.createTextNode(pr.title ? ('في غرفة: ' + pr.title) : 'في غرفة دلوقتي'));
      who.appendChild(prw);
    }
    row.appendChild(who);
    row.appendChild(actionButtons(p.id));
    return row;
  }

  function actionButtons(uid) {
    var acts = el('div', 'acts');
    var following = !!SOC.following[uid];
    var fb = el('button', 'btn-s' + (following ? ' on' : ''), following ? 'متابع' : 'متابعة');
    fb.type = 'button';
    fb.addEventListener('click', async function () {
      if (SOC.busy) return;
      SOC.busy = true; fb.disabled = true;
      await toggleFollow(uid);
      SOC.busy = false; fb.disabled = false;
    });
    acts.appendChild(fb);
    var isFriend = !!SOC.friendRows[uid];
    var inReq = SOC.pendingIn[uid];
    var outReq = SOC.pendingOut[uid];
    if (isFriend) {
      acts.appendChild(el('span', 'btn-s on', 'أصدقاء'));
    } else if (inReq) {
      var ab = el('button', 'btn-s pri', 'اقبل الصداقة');
      ab.type = 'button';
      ab.addEventListener('click', async function () { ab.disabled = true; await respondFriend(inReq.id, 'accepted'); });
      acts.appendChild(ab);
    } else if (outReq) {
      var pb = el('button', 'btn-s', 'الطلب مبعوت');
      pb.type = 'button';
      pb.disabled = true;
      acts.appendChild(pb);
    } else {
      var rb = el('button', 'btn-s', 'أضف صديق');
      rb.type = 'button';
      rb.addEventListener('click', async function () { rb.disabled = true; await sendFriendRequest(uid); });
      acts.appendChild(rb);
    }
    return acts;
  }

  async function toggleFollow(target) {
    var uid = state.session.user.id;
    if (SOC.following[target]) {
      var d = await sb.from('follows').delete().eq('follower_id', uid).eq('following_id', target);
      if (d.error) { socStatus(d.error.message, 'no'); return; }
      delete SOC.following[target];
    } else {
      var i = await sb.from('follows').insert({ follower_id: uid, following_id: target });
      if (i.error) { socStatus(i.error.message, 'no'); return; }
      SOC.following[target] = 1;
    }
    await refreshPeople();
  }

  async function sendFriendRequest(target) {
    var uid = state.session.user.id;
    var r = await sb.from('friend_requests').insert({ requester_id: uid, addressee_id: target });
    if (r.error) { socStatus(r.error.message, 'no'); return; }
    socStatus('طلب الصداقة اتبعت.', 'ok');
    await refreshPeople();
  }

  async function respondFriend(id, status) {
    var u = await sb.from('friend_requests').update({ status: status, responded_at: new Date().toISOString() }).eq('id', id);
    if (u.error) { socStatus(u.error.message, 'no'); return; }
    socStatus(status === 'accepted' ? 'بقيتوا أصدقاء.' : 'الطلب اترفض.', 'ok');
    await refreshPeople();
  }

  async function removeFriend(id) {
    var d = await sb.from('friend_requests').delete().eq('id', id);
    if (d.error) { socStatus(d.error.message, 'no'); return; }
    socStatus('شلت الصداقة.', 'ok');
    await refreshPeople();
  }

  function openProfile(uid) {
    if (!uid) { socStatus('ادخل الأول عشان تعمل بروفايل.', 'no'); return; }
    ensureModal();
    SOC.view = uid;
    renderProfile();
    var m = document.getElementById('pModal');
    if (m) m.hidden = false;
  }

  function renderProfile() {
    var box = document.getElementById('pBox');
    if (!box || !SOC.view) return;
    var uid = SOC.view;
    var me = state.session && state.session.user.id;
    var isMe = uid === me;
    var p = null;
    for (var i = 0; i < SOC.people.length; i++) { if (SOC.people[i].id === uid) { p = SOC.people[i]; break; } }
    if (!p && state.me && state.me.id === uid) {
      p = { id: uid, display_name: state.me.display_name, avatar_url: state.me.avatar_url, bio: state.me.bio, german_level: state.me.german_level, level_de: state.me.level_de, level_fr: state.me.level_fr, level_es: state.me.level_es, native_language: state.me.native_language, country: state.me.country };
    }
    if (!p) { p = { id: uid, display_name: 'مستخدم', avatar_url: null, bio: null }; }
    box.innerHTML = '';

    var head = el('div', 'phead');
    head.appendChild(socAvatar(p.avatar_url, socName(p), true, uid));
    var hw = el('div');
    hw.appendChild(el('div', 'nm', socName(p)));
    hw.appendChild(el('div', 'bio', p.bio || (isMe ? 'ضيف نبذة عنك.' : '')));
    var chips = [];
    COURSE_LANGS.forEach(function (cl) {
      var lv = levelOf(p, cl[0]);
      if (lv) chips.push({ flag: cl[2], text: cl[1] + ' ' + lv });
    });
    if (p.native_language) chips.push({ flag: LANG_FLAGS[p.native_language] || '', text: p.native_language });
    if (p.country) chips.push({ flag: countryISO(p.country), text: p.country });
    if (chips.length) {
      var cw = el('div', 'pchips');
      chips.forEach(function (t) { cw.appendChild(chipNode(t)); });
      hw.appendChild(cw);
    }
    head.appendChild(hw);
    box.appendChild(head);

    var c = socCounts(uid);
    var st = el('div', 'pstats');
    [['followers', 'متابع'], ['following', 'يتابع'], ['friends', 'صديق']].forEach(function (pair) {
      var d = el('div');
      d.appendChild(el('b', null, String(c[pair[0]] || 0)));
      d.appendChild(el('span', null, pair[1]));
      st.appendChild(d);
    });
    box.appendChild(st);

    var acts = el('div', 'pacts');
    if (!isMe && me) {
      var following = !!SOC.following[uid];
      var fb = el('button', 'btn-s' + (following ? ' on' : ''), following ? 'متابع' : 'متابعة');
      fb.type = 'button';
      fb.addEventListener('click', async function () { fb.disabled = true; await toggleFollow(uid); });
      acts.appendChild(fb);
      if (SOC.friendRows[uid]) {
        var rm = el('button', 'btn-s', 'شيل الصداقة');
        rm.type = 'button';
        rm.addEventListener('click', async function () { rm.disabled = true; await removeFriend(SOC.friendRows[uid].id); });
        acts.appendChild(rm);
      } else if (SOC.pendingIn[uid]) {
        var ac = el('button', 'btn-s pri', 'اقبل الصداقة');
        ac.type = 'button';
        ac.addEventListener('click', async function () { ac.disabled = true; await respondFriend(SOC.pendingIn[uid].id, 'accepted'); });
        acts.appendChild(ac);
      } else if (SOC.pendingOut[uid]) {
        var wb = el('button', 'btn-s', 'الطلب مبعوت');
        wb.type = 'button'; wb.disabled = true;
        acts.appendChild(wb);
      } else {
        var ad = el('button', 'btn-s', 'أضف صديق');
        ad.type = 'button';
        ad.addEventListener('click', async function () { ad.disabled = true; await sendFriendRequest(uid); });
        acts.appendChild(ad);
      }
    }
    var cl = el('button', 'btn-s', 'اقفل');
    cl.type = 'button';
    cl.addEventListener('click', closeProfile);
    acts.appendChild(cl);
    box.appendChild(acts);

    if (isMe) {
      if (SOC.editing) { box.appendChild(profileEditor(p)); }
      else {
        var ed = el('button', 'btn primary', 'تعديل البروفايل');
        ed.type = 'button';
        ed.id = 'editProfileBtn';
        ed.addEventListener('click', function () { SOC.editing = true; renderProfile(); });
        box.appendChild(ed);
      }
    }
    var stt = el('div', 'status'); stt.id = 'profileStatus';
    box.appendChild(stt);

    if (isMe) {
      var inList = Object.keys(SOC.pendingIn);
      if (inList.length) {
        box.appendChild(el('div', 'mini', 'طلبات صداقة مستنية ردك'));
        inList.forEach(function (otherId) {
          var other = null;
          for (var j = 0; j < SOC.people.length; j++) { if (SOC.people[j].id === otherId) { other = SOC.people[j]; break; } }
          var rr = el('div', 'reqrow');
          rr.appendChild(socAvatar(other && other.avatar_url, other ? socName(other) : 'مستخدم'));
          var w = el('div', 'who');
          w.appendChild(el('div', 'nm', other ? socName(other) : 'مستخدم'));
          rr.appendChild(w);
          var a1 = el('button', 'btn-s pri', 'اقبل'); a1.type = 'button';
          a1.addEventListener('click', async function () { a1.disabled = true; await respondFriend(SOC.pendingIn[otherId].id, 'accepted'); });
          var a2 = el('button', 'btn-s', 'ارفض'); a2.type = 'button';
          a2.addEventListener('click', async function () { a2.disabled = true; await respondFriend(SOC.pendingIn[otherId].id, 'declined'); });
          rr.appendChild(a1); rr.appendChild(a2);
          box.appendChild(rr);
        });
      }
    }
  }

  var LANG_FLAGS = {'العربية':'SA','English':'GB','Deutsch':'DE','Français':'FR','Español':'ES','Italiano':'IT','Türkçe':'TR','Русский':'RU','اردو':'PK','हिन्दी':'IN','中文':'CN','Português':'PT','Nederlands':'NL'};
  var COUNTRY_LIST = [['EG','مصر','Egypt'],['SA','السعودية','Saudi Arabia'],['AE','الإمارات','United Arab Emirates'],['KW','الكويت','Kuwait'],['QA','قطر','Qatar'],['BH','البحرين','Bahrain'],['OM','عمان','Oman'],['JO','الأردن','Jordan'],['LB','لبنان','Lebanon'],['SY','سوريا','Syria'],['PS','فلسطين','Palestine'],['IQ','العراق','Iraq'],['YE','اليمن','Yemen'],['SD','السودان','Sudan'],['LY','ليبيا','Libya'],['TN','تونس','Tunisia'],['DZ','الجزائر','Algeria'],['MA','المغرب','Morocco'],['MR','موريتانيا','Mauritania'],['SO','الصومال','Somalia'],['DJ','جيبوتي','Djibouti'],['KM','جزر القمر','Comoros'],['TR','تركيا','Turkey'],['DE','ألمانيا','Germany'],['AT','النمسا','Austria'],['CH','سويسرا','Switzerland'],['FR','فرنسا','France'],['ES','إسبانيا','Spain'],['IT','إيطاليا','Italy'],['GB','بريطانيا','United Kingdom'],['US','أمريكا','United States'],['CA','كندا','Canada'],['NL','هولندا','Netherlands'],['BE','بلجيكا','Belgium'],['SE','السويد','Sweden'],['NO','النرويج','Norway'],['DK','الدنمارك','Denmark'],['FI','فنلندا','Finland'],['PL','بولندا','Poland'],['PT','البرتغال','Portugal'],['GR','اليونان','Greece'],['IE','أيرلندا','Ireland'],['RU','روسيا','Russia'],['UA','أوكرانيا','Ukraine'],['CZ','التشيك','Czechia'],['RO','رومانيا','Romania'],['HU','المجر','Hungary'],['BG','بلغاريا','Bulgaria'],['HR','كرواتيا','Croatia'],['RS','صربيا','Serbia'],['AL','ألبانيا','Albania'],['AZ','أذربيجان','Azerbaijan'],['KZ','كازاخستان','Kazakhstan'],['UZ','أوزبكستان','Uzbekistan'],['IN','الهند','India'],['PK','باكستان','Pakistan'],['BD','بنغلاديش','Bangladesh'],['ID','إندونيسيا','Indonesia'],['MY','ماليزيا','Malaysia'],['SG','سنغافورة','Singapore'],['CN','الصين','China'],['JP','اليابان','Japan'],['KR','كوريا الجنوبية','South Korea'],['PH','الفلبين','Philippines'],['TH','تايلاند','Thailand'],['VN','فيتنام','Vietnam'],['IR','إيران','Iran'],['AF','أفغانستان','Afghanistan'],['NG','نيجيريا','Nigeria'],['KE','كينيا','Kenya'],['ET','إثيوبيا','Ethiopia'],['GH','غانا','Ghana'],['ZA','جنوب أفريقيا','South Africa'],['BR','البرازيل','Brazil'],['MX','المكسيك','Mexico'],['AR','الأرجنتين','Argentina'],['AU','أستراليا','Australia'],['NZ','نيوزيلندا','New Zealand'],['HK','هونج كونج','Hong Kong']];
  var COURSE_LANGS = [['de', 'ألماني', 'DE'], ['fr', 'فرنساوي', 'FR'], ['es', 'إسباني', 'ES']];
  function flagEmoji(iso) {
    if (!iso || String(iso).length !== 2) return '';
    var out = '', up = String(iso).toUpperCase();
    for (var i = 0; i < 2; i++) out += String.fromCodePoint(0x1F1E6 + up.charCodeAt(i) - 65);
    return out;
  }
  function countryISO(v) {
    if (!v) return '';
    var raw = String(v).trim(), t = raw.toLowerCase();
    for (var i = 0; i < COUNTRY_LIST.length; i++) {
      var c = COUNTRY_LIST[i];
      if (c[0].toLowerCase() === t || c[1] === raw || c[2].toLowerCase() === t) return c[0];
    }
    return '';
  }
  function countryFlag(v) { return flagEmoji(countryISO(v)); }
  function countryLabel(v) { var f = countryFlag(v); return f ? f + ' ' + v : String(v || ''); }
  function langFlag(v) { return flagEmoji(LANG_FLAGS[v] || ''); }
  function langLabel(v) { var f = langFlag(v); return f ? f + ' ' + v : String(v || ''); }
  function flagImg(iso) {
    var im = document.createElement('img');
    im.className = 'flagim';
    im.alt = '';
    im.src = 'https://flagcdn.com/20x15/' + String(iso).toLowerCase() + '.png';
    im.addEventListener('error', function () {
      var f = document.createElement('span');
      f.textContent = flagEmoji(iso);
      if (im.parentNode) im.parentNode.replaceChild(f, im);
    });
    return im;
  }
  function flagTag(iso) {
    var sp = el('span', 'flab');
    if (iso) sp.appendChild(flagImg(iso));
    return sp;
  }
  function chipNode(t) {
    var sp = el('span', 'chip');
    if (t && typeof t === 'object' && t.flag) {
      sp.appendChild(flagImg(t.flag));
      sp.appendChild(document.createTextNode(' ' + t.text));
    } else {
      sp.textContent = String(t);
    }
    return sp;
  }
  function levelOf(p, code) {
    if (!p) return '';
    var v = p['level_' + code];
    if (!v && code === 'de') v = p.german_level;
    return v || '';
  }
  var LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  var LANGS = ['العربية', 'English', 'Deutsch', 'Français', 'Español', 'Italiano', 'Türkçe', 'Русский', 'اردو', 'हिन्दी', '中文', 'Português', 'Nederlands'];

  function profileEditor(p) {
    var wrap = el('div', 'pedit');

    var avWrap = el('div', 'pavwrap');
    var avBtn = el('button', 'pavbtn');
    avBtn.type = 'button';
    avBtn.id = 'avatarPick';
    avBtn.title = 'غيّر الصورة';
    var prev = socAvatar(p.avatar_url, p.display_name, true);
    prev.id = 'avatarPreview';
    avBtn.appendChild(prev);
    var cam = el('span', 'pavedit', '');
    cam.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#1a0d05" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5h3l1.6-2.2h8.8L18 8.5h3v10H3z"/><circle cx="12" cy="13" r="3.4"/></svg>';
    avBtn.appendChild(cam);
    avWrap.appendChild(avBtn);
    avWrap.appendChild(el('div', 'pavhint', 'دوس على الصورة عشان تغيرها (لحد 2 ميجا)'));
    var avSt = el('div', 'status');
    avSt.id = 'avatarStatus';
    avWrap.appendChild(avSt);
    wrap.appendChild(avWrap);

    var file = document.createElement('input');
    file.type = 'file';
    file.accept = 'image/*';
    file.id = 'avatarInput';
    file.style.display = 'none';
    wrap.appendChild(file);
    avBtn.addEventListener('click', function () { file.click(); });
    file.addEventListener('change', async function () {
      var f = file.files && file.files[0];
      if (!f) return;
      if (f.size > 2 * 1024 * 1024) { setStatus(avSt, 'الصورة كبيرة، اختار صورة أصغر من 2 ميجا.', 'no'); return; }
      var local = null;
      try { local = URL.createObjectURL(f); } catch (e) {}
      var node = document.getElementById('avatarPreview');
      if (local && node) {
        node.innerHTML = '';
        var im = document.createElement('img');
        im.src = local; im.alt = '';
        node.appendChild(im);
      }
      setStatus(avSt, 'بنرفع الصورة…');
      var r = await uploadAvatar(f);
      if (r.error) { setStatus(avSt, r.error, 'no'); return; }
      var node2 = document.getElementById('avatarPreview');
      if (node2 && r.url) {
        node2.innerHTML = '';
        var im2 = document.createElement('img');
        im2.src = r.url; im2.alt = '';
        node2.appendChild(im2);
      }
      p.avatar_url = r.url;
      for (var i = 0; i < SOC.people.length; i++) if (SOC.people[i].id === p.id) SOC.people[i].avatar_url = r.url;
      var headAv = document.querySelector('#pBox .phead .av');
      if (headAv && r.url) {
        headAv.innerHTML = '';
        var hi = document.createElement('img');
        hi.src = r.url; hi.alt = '';
        headAv.appendChild(hi);
      }
      setStatus(avSt, 'اتحفظت الصورة ✓', 'ok');
    });

    wrap.appendChild(el('label', null, 'اسمك اللي بيظهر للناس'));
    var ni = document.createElement('input');
    ni.type = 'text';
    ni.id = 'profName';
    ni.maxLength = 40;
    ni.value = p.display_name || '';
    wrap.appendChild(ni);
    var nSt = el('div', 'status');
    nSt.id = 'nameStatus';
    var nrow = el('div', 'prow2');
    var nsave = el('button', 'btn primary', 'احفظ الاسم');
    nsave.type = 'button';
    nsave.id = 'saveName';
    nsave.addEventListener('click', async function () {
      var nm = (ni.value || '').trim();
      if (nm.length < 2) { setStatus(nSt, 'الاسم قصير جدًا.', 'no'); return; }
      nsave.disabled = true;
      var r = await saveProfileName(nm);
      nsave.disabled = false;
      if (r.error) { setStatus(nSt, r.error, 'no'); return; }
      p.display_name = nm;
      for (var i = 0; i < SOC.people.length; i++) if (SOC.people[i].id === p.id) SOC.people[i].display_name = nm;
      var nmNode = document.querySelector('#pBox .nm');
      if (nmNode) nmNode.textContent = nm;
      setStatus(nSt, 'اتحفظ الاسم ✓', 'ok');
    });
    nrow.appendChild(nsave);
    wrap.appendChild(nrow);
    wrap.appendChild(nSt);

    wrap.appendChild(el('label', null, 'نبذة'));
    var bi = document.createElement('textarea');
    bi.id = 'profBio';
    bi.rows = 2;
    bi.maxLength = 300;
    bi.value = p.bio || '';
    wrap.appendChild(bi);

    function fieldLabel(text, iso) {
      var lab = el('label');
      if (iso) lab.appendChild(flagTag(iso));
      lab.appendChild(document.createTextNode(text));
      wrap.appendChild(lab);
      return lab;
    }
    COURSE_LANGS.forEach(function (cl) {
      fieldLabel('مستواك في ' + cl[1], cl[2]);
      var sel = document.createElement('select');
      sel.id = 'profLevel_' + cl[0];
      sel.appendChild(new Option('مش بتعلمها دلوقتي', ''));
      LEVELS.forEach(function (lv) {
        var o = new Option(lv, lv);
        if (levelOf(p, cl[0]) === lv) o.selected = true;
        sel.appendChild(o);
      });
      wrap.appendChild(sel);
    });

    var langLab = fieldLabel('لغتك الأم', LANG_FLAGS[p.native_language] || '');
    var gs = document.createElement('select');
    gs.id = 'profLang';
    gs.appendChild(new Option('اختار اللغة', ''));
    LANGS.forEach(function (lg) {
      var o = new Option(langLabel(lg), lg);
      if ((p.native_language || '') === lg) o.selected = true;
      gs.appendChild(o);
    });
    gs.addEventListener('change', function () {
      var old = langLab.querySelector('.flagim');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var iso = LANG_FLAGS[gs.value] || '';
      if (iso) langLab.insertBefore(flagImg(iso), langLab.firstChild);
    });
    wrap.appendChild(gs);

    var cLab = fieldLabel('الجنسية', countryISO(p.country));
    var ci = document.createElement('select');
    ci.id = 'profCountry';
    ci.appendChild(new Option('اختار البلد', ''));
    var curISO = countryISO(p.country);
    var gotC = false;
    COUNTRY_LIST.forEach(function (c) {
      var o = new Option(flagEmoji(c[0]) + ' ' + c[1], c[1]);
      if (curISO ? c[0] === curISO : (p.country || '') === c[1]) { o.selected = true; gotC = true; }
      ci.appendChild(o);
    });
    if (p.country && !gotC) {
      var oc = new Option(countryLabel(p.country), p.country);
      oc.selected = true;
      ci.appendChild(oc);
    }
    ci.addEventListener('change', function () {
      var old = cLab.querySelector('.flagim');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var iso = countryISO(ci.value);
      if (iso) cLab.insertBefore(flagImg(iso), cLab.firstChild);
    });
    wrap.appendChild(ci);

    var row = el('div');
    row.style.display = 'flex';
    row.style.gap = '8px';
    var save = el('button', 'btn primary', 'احفظ');
    save.type = 'button';
    save.addEventListener('click', async function () {
      save.disabled = true;
      var lvDe = document.getElementById('profLevel_de');
      var lvFr = document.getElementById('profLevel_fr');
      var lvEs = document.getElementById('profLevel_es');
      var r = await saveProfile(ni.value, bi.value, {
        de: lvDe ? lvDe.value : '',
        fr: lvFr ? lvFr.value : '',
        es: lvEs ? lvEs.value : ''
      }, gs.value, ci.value);
      save.disabled = false;
      if (r.error) { setStatus(q('#profileStatus'), r.error, 'no'); return; }
      setStatus(q('#profileStatus'), 'اتحفظ.', 'ok');
      SOC.editing = false;
      await refreshPeople();
      renderProfile();
    });
    var cancel = el('button', 'btn-s', 'إلغاء');
    cancel.type = 'button';
    cancel.addEventListener('click', function () { SOC.editing = false; renderProfile(); });
    row.appendChild(save);
    row.appendChild(cancel);
    wrap.appendChild(row);
    return wrap;
  }

  async function uploadAvatar(file) {
    var uid = state.session.user.id;
    var ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (['png', 'jpg', 'jpeg', 'webp', 'gif'].indexOf(ext) < 0) ext = 'png';
    var path = uid + '/avatar-' + Date.now() + '.' + ext;
    var up = await sb.storage.from('avatars').upload(path, file, { upsert: true, cacheControl: '3600', contentType: file.type || 'image/png' });
    if (up.error) return { error: up.error.message };
    var pub = sb.storage.from('avatars').getPublicUrl(path);
    var url = pub && pub.data && pub.data.publicUrl;
    if (!url) return { error: 'مش قادر أجيب لينك الصورة.' };
    var upd = await sb.from('profiles').update({ avatar_url: url }).eq('id', uid);
    if (upd.error) return { error: upd.error.message };
    if (state.me) state.me.avatar_url = url;
    return { url: url };
  }

  async function saveProfileName(name) {
    var uid = state.session.user.id;
    var r = await sb.from('profiles').update({ display_name: name }).eq('id', uid);
    if (r.error) return { error: r.error.message };
    if (state.me) state.me.display_name = name;
    return {};
  }

  async function saveProfile(name, bio, levels, lang, country) {
    var uid = state.session.user.id;
    levels = levels || {};
    var patch = {
      display_name: (name || '').trim() || null,
      bio: (bio || '').trim() || null,
      level_de: (levels.de || '').trim() || null,
      level_fr: (levels.fr || '').trim() || null,
      level_es: (levels.es || '').trim() || null,
      german_level: (levels.de || '').trim() || null,
      native_language: (lang || '').trim() || null,
      country: (country || '').trim() || null
    };
    var r = await sb.from('profiles').update(patch).eq('id', uid);
    if (r.error) return { error: r.error.message };
    if (state.me) { for (var k in patch) state.me[k] = patch[k]; }
    return {};
  }


  /* ---------------- 24h stories ---------------- */
  var ST = { rows: [], names: {}, busy: false };
  function stEn() { return I18N.lang === 'en'; }
  function stAge(iso) {
    var m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    if (m < 1) return stEn() ? 'just now' : 'دلوقتي';
    if (m < 60) return stEn() ? (m + 'm ago') : ('قبل ' + m + ' د');
    var h = Math.round(m / 60);
    return stEn() ? (h + 'h ago') : ('قبل ' + h + ' س');
  }
  function stCss() {
    if (document.getElementById('stCss')) return;
    var css = [
      '#storiesWrap{margin:12px 0 6px}',
      '#storiesRow{display:flex;gap:14px;overflow-x:auto;padding:4px 2px 8px;scrollbar-width:none}',
      '#storiesRow::-webkit-scrollbar{display:none}',
      '.stItem{flex:0 0 auto;width:74px;display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;background:none;border:0;padding:0}',
      '.stRing{width:62px;height:62px;border-radius:50%;padding:2px;background:conic-gradient(from 210deg,#ff6a1a,#ffb083,#ff6a1a);display:flex;align-items:center;justify-content:center}',
      '.stRing .av{width:56px;height:56px;border-radius:50%;font-size:18px}',
      '.stName{font-size:11px;color:#d8cec6;max-width:72px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.stAdd{width:62px;height:62px;border-radius:50%;border:1px dashed rgba(255,106,26,.7);color:#ffb083;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:700;line-height:1}',
      '.stOv{position:fixed;inset:0;background:#0b0908;z-index:900;display:flex;flex-direction:column}',
      '.stHead{display:flex;align-items:center;gap:10px;padding:14px 14px 8px;color:#fff}',
      '.stHead .av{width:36px;height:36px;border-radius:50%;font-size:14px}',
      '.stMeta{font-size:12px;color:#b9ada4}',
      '.stX{margin-inline-start:auto;background:none;border:0;color:#fff;font-size:26px;line-height:1;padding:4px 8px;cursor:pointer}',
      '.stBody{flex:1;display:flex;align-items:center;justify-content:center;padding:10px 16px 24px}',
      '.stBody img{max-width:100%;max-height:68vh;border-radius:16px;object-fit:contain}',
      '.stText{font-size:21px;line-height:1.7;color:#fff;text-align:center;max-width:520px;background:linear-gradient(160deg,#2a1a12,#3a2114);border:1px solid rgba(255,106,26,.35);border-radius:20px;padding:26px 20px;white-space:pre-wrap}',
      '.stForm{position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:910;display:flex;align-items:flex-end}',
      '.stBox{background:#171210;border-radius:20px 20px 0 0;padding:16px;width:100%;display:flex;flex-direction:column;gap:10px;max-height:80vh}',
      '.stBox textarea{min-height:90px;resize:vertical}',
      '.stRow2{display:flex;gap:8px;align-items:center;flex-wrap:wrap}'
    ];
    var s2 = document.createElement('style'); s2.id = 'stCss'; s2.textContent = css.join('\n');
    document.head.appendChild(s2);
  }
  function storiesMount() {
    if (!state.session) return;
    var card = document.getElementById('authCard');
    if (!card || !card.parentNode) return;
    stCss();
    if (!document.getElementById('storiesWrap')) {
      var w = el('div'); w.id = 'storiesWrap';
      card.parentNode.insertBefore(w, card.nextSibling);
    }
    storiesRender();
  }
  async function storiesLoad() {
    ST.rows = []; ST.names = {};
    if (!sb || !state.session) return [];
    var uid = state.session.user.id, ids = [uid];
    try {
      var f = await sb.from('follows').select('following_id').eq('follower_id', uid);
      ((f.data) || []).forEach(function (x) { if (x.following_id) ids.push(x.following_id); });
    } catch (e) {}
    var since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    try {
      var r = await sb.from('stories').select('id,user_id,kind,body,media_url,created_at')
        .in('user_id', ids).gte('created_at', since).order('created_at', { ascending: false }).limit(80);
      ST.rows = (r.data) || [];
    } catch (e) { ST.rows = []; }
    var owners = {};
    ST.rows.forEach(function (x) { owners[x.user_id] = 1; });
    var ok = Object.keys(owners);
    if (ok.length) {
      try {
        var pp = await sb.from('profiles_public').select('id,display_name,avatar_url').in('id', ok);
        ((pp.data) || []).forEach(function (p2) { ST.names[p2.id] = p2; });
      } catch (e) {}
    }
    return ST.rows;
  }
  async function storiesRender() {
    var wrap = document.getElementById('storiesWrap');
    if (!wrap || !state.session) return;
    await storiesLoad();
    var me = state.session.user.id;
    var by = {};
    ST.rows.forEach(function (r) { (by[r.user_id] = by[r.user_id] || []).push(r); });
    wrap.innerHTML = '';
    var row = el('div'); row.id = 'storiesRow';
    var add = el('button', 'stItem'); add.type = 'button'; add.id = 'stAddBtn';
    add.appendChild(el('div', 'stAdd', '+'));
    add.appendChild(el('div', 'stName', stEn() ? 'Your story' : 'ستوريك'));
    add.addEventListener('click', stCompose);
    row.appendChild(add);
    var order = Object.keys(by);
    order.sort(function (a, b) { return a === me ? -1 : (b === me ? 1 : 0); });
    order.forEach(function (uid) {
      var list = by[uid];
      var b = el('button', 'stItem'); b.type = 'button';
      var ring = el('div', 'stRing');
      var p2 = ST.names[uid] || {};
      ring.appendChild(socAvatar(p2.avatar_url, uid === me ? (displayName() || 'انت') : (p2.display_name || 'عضو')));
      b.appendChild(ring);
      b.appendChild(el('div', 'stName', uid === me ? (stEn() ? 'You' : 'انت') : (p2.display_name || 'عضو')));
      b.addEventListener('click', (function (u2, l2) { return function () { stView(u2, l2); }; })(uid, list));
      row.appendChild(b);
    });
    wrap.appendChild(row);
  }
  function stView(uid, list) {
    stCss();
    var old = document.getElementById('stOv'); if (old) old.parentNode.removeChild(old);
    var p2 = ST.names[uid] || {};
    var it = list[0];
    var ov = el('div', 'stOv'); ov.id = 'stOv';
    var head = el('div', 'stHead');
    head.appendChild(socAvatar(p2.avatar_url, p2.display_name || 'عضو'));
    var mw = el('div');
    mw.appendChild(el('div', 'stName', p2.display_name || 'عضو'));
    mw.appendChild(el('div', 'stMeta', stAge(it.created_at)));
    head.appendChild(mw);
    var x = el('button', 'stX', '\u00d7'); x.type = 'button';
    x.addEventListener('click', function () { if (ov.parentNode) ov.parentNode.removeChild(ov); });
    head.appendChild(x);
    ov.appendChild(head);
    var body = el('div', 'stBody');
    if (it.kind === 'image' && it.media_url) {
      var img = document.createElement('img'); img.src = it.media_url; img.alt = '';
      body.appendChild(img);
    } else {
      body.appendChild(el('div', 'stText', it.body || ''));
    }
    ov.appendChild(body);
    ov.addEventListener('click', function (e) { if (e.target === ov || e.target === body) { if (ov.parentNode) ov.parentNode.removeChild(ov); } });
    document.body.appendChild(ov);
  }
  function stCompose() {
    stCss();
    var old = document.getElementById('stForm'); if (old) old.parentNode.removeChild(old);
    var wrap = el('div', 'stForm'); wrap.id = 'stForm';
    var box = el('div', 'stBox');
    box.appendChild(el('div', 'rapttl', stEn() ? 'New story' : 'ستوري جديد'));
    var ta = document.createElement('textarea');
    ta.id = 'stText'; ta.placeholder = stEn() ? 'Write something...' : 'اكتب حاجة…';
    box.appendChild(ta);
    var row = el('div', 'stRow2');
    var fi = document.createElement('input');
    fi.type = 'file'; fi.accept = 'image/*'; fi.id = 'stFile';
    row.appendChild(fi);
    box.appendChild(row);
    var row2 = el('div', 'stRow2');
    var post = el('button', 'btn primary', stEn() ? 'Post' : 'انشر'); post.type = 'button'; post.id = 'stPost';
    var cancel = el('button', 'btn-s', stEn() ? 'Cancel' : 'إلغاء'); cancel.type = 'button';
    row2.appendChild(post); row2.appendChild(cancel);
    box.appendChild(row2);
    var st = el('div', 'status'); st.id = 'stStat';
    box.appendChild(st);
    wrap.appendChild(box);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) wrap.parentNode.removeChild(wrap); });
    cancel.addEventListener('click', function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); });
    post.addEventListener('click', async function () {
      post.disabled = true;
      st.textContent = stEn() ? 'Posting...' : 'بننشر…';
      var res = await stPost(ta.value, fi.files && fi.files[0]);
      post.disabled = false;
      if (res && res.error) { st.textContent = res.error; st.className = 'status no'; return; }
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      storiesRender();
    });
    document.body.appendChild(wrap);
    setTimeout(function () { try { ta.focus(); } catch (e) {} }, 60);
  }
  async function stPost(text, file) {
    if (!sb || !state.session) return { error: 'ادخل الأول' };
    var uid = state.session.user.id;
    var body = (text || '').trim();
    var url = null;
    if (file) {
      var ext = ((file.name || '').split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (['png', 'jpg', 'jpeg', 'webp', 'gif'].indexOf(ext) < 0) ext = 'jpg';
      var path = uid + '/story-' + Date.now() + '.' + ext;
      var up = await sb.storage.from('avatars').upload(path, file, { upsert: true, cacheControl: '3600', contentType: file.type || 'image/jpeg' });
      if (up.error) return { error: up.error.message };
      var pub = sb.storage.from('avatars').getPublicUrl(path);
      url = pub && pub.data && pub.data.publicUrl;
      if (!url) return { error: stEn() ? 'Could not get the image link.' : 'مش قادر أجيب لينك الصورة.' };
    }
    if (!body && !url) return { error: stEn() ? 'Write something or pick a photo.' : 'اكتب حاجة أو اختار صورة.' };
    var r = await sb.from('stories').insert({ user_id: uid, kind: url ? 'image' : 'text', body: body || null, media_url: url }).select('id');
    if (r.error) return { error: r.error.message };
    var sid = r.data && r.data[0] && r.data[0].id;
    if (sid) {
      if (url) { try { await modImageCheck(sid); } catch (e) {} }
      else if (body) { try { await modAfterSend(body, null, null); } catch (e) {} }
    }
    return { ok: true };
  }

  function socialBoot() {
    try { modLoadDb(); } catch (e) {}
    try { ringsLoad().then(function () { try { repaintRings(); paintProfileDeco(25); } catch (e2) {} }); } catch (e) {}
    socCss();
    ensureModal();
    mountPeopleCard();
    try { rcpLoad(); } catch (e) {}
    try { presenceRefresh(); setInterval(presenceRefresh, 30000); } catch (e) {}
    if (state.session) refreshPeople(); else renderPeople();
  }

  function socialPaint() {
    try { storiesMount(); } catch (e) {}
    socCss();
    ensureModal();
    mountPeopleCard();
    if (state.session) refreshPeople();
    else { SOC.people = []; SOC.stats = {}; closeProfile(); renderPeople(); }
  }

  window.addEventListener('hashchange', function () {
    if (routeName() === 'community' && state.session) refreshPeople();
  });

  /* ================= stage 3b: floating circle, DMs, global chat ================= */
  var DM = { rows: [], byFriend: {}, unread: {}, with: null, chan: null, loaded: false, busy: false };

  function panelCss() {
    if (document.getElementById('panelCss')) return;
    var css = [
      '.fab{position:fixed;left:16px;bottom:18px;z-index:80;width:58px;height:58px;border-radius:50%;border:none;cursor:pointer;background:linear-gradient(180deg,#ff8a3d,#ff6a1a);box-shadow:0 10px 26px rgba(255,106,26,.35);display:flex;align-items:center;justify-content:center;font-size:24px;color:#1a0d05}',
      '.fab:active{transform:scale(.96)}',
      '.fab.up{bottom:104px}',
      '@media(max-width:520px){.fab{left:12px;bottom:calc(14px + env(safe-area-inset-bottom,0px))}.fab.up{bottom:calc(96px + env(safe-area-inset-bottom,0px))}.panel .psheet{height:min(86vh,720px)}}',
      '.fabbadge{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;border-radius:10px;background:#ff2d55;color:#fff;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;padding:0 5px}',
      '.fabbadge[hidden]{display:none}',
      '.panel{position:fixed;inset:0;z-index:95;display:flex;align-items:flex-end;justify-content:center}',
      '.panel[hidden]{display:none}',
      '.panel .pbg{position:absolute;inset:0;background:rgba(0,0,0,.66)}',
      '.panel .psheet{position:relative;width:min(520px,100%);height:min(78vh,700px);display:flex;flex-direction:column;background:#141110;border:1px solid rgba(255,255,255,.09);border-radius:20px 20px 0 0;overflow:hidden}',
      '.ptabs{display:flex;gap:6px;padding:12px 12px 8px;border-bottom:1px solid rgba(255,255,255,.08)}',
      '.ptab{flex:1;font:inherit;font-size:13px;padding:9px 10px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#ddd;cursor:pointer}',
      '.ptab[aria-pressed=true]{background:rgba(255,106,26,.16);border-color:var(--accent,#ff6a1a);color:#ffb083;font-weight:700}',
      '.ptab .cnt{display:inline-block;margin-inline-start:6px;background:#ff2d55;color:#fff;border-radius:9px;padding:0 6px;font-size:11px}',
      '.ppanes{flex:1;min-height:0;display:flex;flex-direction:column}',
      '.ppane{flex:1;min-height:0;display:none;flex-direction:column;padding:10px 12px 12px;overflow:hidden}',
      '.ppane.on{display:flex}',
      '.dmfriend{display:flex;align-items:center;gap:10px;padding:10px;border-radius:14px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.06);cursor:pointer;margin-bottom:8px}',
      '.dmfriend .who{flex:1;min-width:0}',
      '.dmfriend .nm{font-weight:700;color:#fff;font-size:14px}',
      '.dmfriend .last{font-size:12px;color:var(--muted,#9a9a9a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.dmfriend .ub{min-width:20px;height:20px;border-radius:10px;background:#ff2d55;color:#fff;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;padding:0 5px}',
      '.dmhead{display:flex;align-items:center;gap:8px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,.08);margin-bottom:8px}',
      '.dmhead .nm{font-weight:800;color:#fff;flex:1}',
      '.dmmsgs{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:8px;padding:4px 2px}',
      '.dmb{margin:0;max-width:82%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.5;word-break:break-word}',
      '.dmb.them{background:rgba(255,255,255,.06);color:#eee;align-self:flex-start;border-bottom-right-radius:4px}',
      '.dmb.me{background:linear-gradient(180deg,#ff8a3d,#ff6a1a);color:#1a0d05;align-self:flex-end;border-bottom-left-radius:4px}',
      '.dmb time{display:block;font-size:10px;opacity:.65;margin-top:3px}',
      'body.rrpage .topbar,body.rrpage #nav,body.rrpage #profBar{display:none!important}',
      '#heroPanel,#modNote{position:fixed;inset:0;z-index:1200;background:rgba(0,0,0,.78);display:flex;align-items:center;justify-content:center;padding:20px}',
      '.adbox{background:#1b1512;border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:18px;max-width:340px;width:100%;box-shadow:0 24px 60px rgba(0,0,0,.5)}',
      '.adbox .adt{font-weight:900;font-size:1.02rem;color:#ff8a3d;margin-bottom:8px}',
      '.adbox .adp{font-size:.88rem;line-height:1.6;color:#e8ddd5}',
      '.adbox .adacts{display:flex;gap:8px;margin-top:14px}',
      '.adbox .adacts .btn{flex:1 1 auto}',
      '.dmb .modact{display:flex;gap:6px;justify-content:flex-end;margin-top:5px}',
      '.dmb .modbtn{font:inherit;font-size:10px;font-weight:800;line-height:1;padding:4px 7px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.25);color:#f3e8de;cursor:pointer}',
      '.dmb.me .modbtn{border-color:rgba(0,0,0,.22);background:rgba(0,0,0,.16);color:#1a0d05}',
      '.dmb .modbtn.arm{border-color:#ff6a1a;background:rgba(255,106,26,.25);color:#ffb066}',
      '.dmb .modbtn:disabled{opacity:.5}',
      '.pnote.modflash{background:rgba(255,106,26,.16);border:1px solid rgba(255,106,26,.4);color:#ffd0ac}',
      '.dmcompose{display:flex;gap:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.08);flex:0 0 auto;position:relative;z-index:3;background:#141110}',
      '.dmcompose textarea{flex:1;font:inherit;font-size:14px;padding:10px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:#fff;resize:none;max-height:110px}',
      '.dmcompose button{font:inherit;font-weight:700;padding:0 16px;border-radius:12px;border:none;background:var(--accent,#ff6a1a);color:#1a0d05;cursor:pointer}',
      '.pnote{color:var(--muted,#9a9a9a);font-size:13px;line-height:1.6;padding:8px 2px}',
      '.rhead{display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap}',
      '.rhead .rtitle{flex:1;font-weight:800;color:#fff;font-size:15px}',
      '.rlist{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:8px}',
      '.rrow{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07)}',
      '.rrow .who{flex:1;min-width:0}',
      '.rrow .nm{font-weight:700;color:#fff;font-size:14px}',
      '.rrow .meta{font-size:12px;color:var(--muted,#9a9a9a);margin-top:2px;line-height:1.5}',
      '.rrow .full{font-size:11px;color:#ff8f8f;border:1px solid rgba(255,143,143,.35);border-radius:999px;padding:3px 8px}',
      '.rform{display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:14px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07);margin-bottom:10px}',
      '.rform input,.rform select{width:100%;font:inherit;font-size:14px;padding:9px 11px;border-radius:11px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:#fff}',
      '.rform label{font-size:12px;color:var(--muted,#9a9a9a)}',
      '.rform .row2{display:flex;gap:8px;flex-wrap:wrap}',
      '.rform .row2>div{flex:1 1 140px;min-width:0}',
      '.rform .row2>div{flex:1;min-width:0}',
      '.rmeta{font-size:12px;color:var(--muted,#9a9a9a);margin-bottom:6px;line-height:1.5}',
      '.dmb .rmeta{margin:0 0 2px;font-size:11px;opacity:.75}',
      '.voice{margin:6px 0 10px}',
      '.vwarn{font-size:12px;line-height:1.6;color:#ffd9b8;background:rgba(255,106,26,.12);border:1px solid rgba(255,106,26,.28);border-radius:12px;padding:8px 10px;margin-bottom:8px}',
      '.verr{font-size:12px;line-height:1.6;color:#ffb4b4;background:rgba(255,45,85,.12);border:1px solid rgba(255,45,85,.3);border-radius:12px;padding:8px 10px;margin-bottom:8px}',
      '.vtiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px}',
      '.vtile{position:relative;padding:8px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);text-align:center;transition:border-color .15s,box-shadow .15s}',
      '.vtile.speak{border-color:var(--accent,#ff6a1a);box-shadow:0 0 0 2px rgba(255,106,26,.35)}',
      '.vtile .vnm{font-size:12px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vtile .vst{font-size:10px;margin-top:3px;color:var(--muted,#9a9a9a)}',
      '.vtile .vst-connected{color:#7ee2a8}',
      '.vtile .vst-failed{color:#ff8f8f}',
      '.vtile .vmut{font-size:10px;margin-top:3px;color:#ffb4b4}',
      '.vctl{display:flex;gap:8px;margin-top:8px}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'panelCss';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function panelBuild() {
    panelCss();
    if (document.getElementById('circleBtn')) return;
    var fab = el('button', 'fab');
    fab.id = 'circleBtn'; fab.type = 'button';
    fab.setAttribute('aria-label', 'المجتمع والرسايل');
    fab.innerHTML = '<span aria-hidden="true" style="display:flex"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M12 3C7.03 3 3 6.58 3 11c0 2.2 1.05 4.2 2.75 5.63-.14 1.2-.6 2.3-1.35 3.22-.2.25.02.62.34.58 1.9-.25 3.42-1.02 4.47-1.83.88.26 1.82.4 2.79.4 4.97 0 9-3.58 9-8s-4.03-8-9-8z"/></svg></span><span class="fabbadge" id="fabBadge" hidden>0</span>';
    document.body.appendChild(fab);

    var wrap = el('div', 'panel');
    wrap.id = 'circlePanel';
    wrap.hidden = true;
    var bg = el('div', 'pbg');
    var sheet = el('div', 'psheet');
    var tabs = el('div', 'ptabs');
    var t2 = el('button', 'ptab', 'الرسايل'); t2.type = 'button'; t2.id = 'tabDMs';
    var t3 = el('button', 'ptab', 'الغرف'); t3.type = 'button'; t3.id = 'tabRooms';
    tabs.appendChild(t2); tabs.appendChild(t3);
    var panes = el('div', 'ppanes');
    var p2 = el('div', 'ppane'); p2.id = 'paneDMs';
    var p3 = el('div', 'ppane'); p3.id = 'paneRooms';
    panes.appendChild(p2); panes.appendChild(p3);
    sheet.appendChild(tabs); sheet.appendChild(panes);
    wrap.appendChild(bg); wrap.appendChild(sheet);
    document.body.appendChild(wrap);

    bg.addEventListener('click', panelClose);
    fab.addEventListener('click', function () { panelOpen('dms'); });
    t2.addEventListener('click', function () { panelTab('dms'); });
    t3.addEventListener('click', function () { panelClose(); location.hash = '#/rooms'; });
  }

  function panelTab(which) {
    var map = { dms: ['tabDMs', 'paneDMs'] };
    var keys = Object.keys(map);
    keys.forEach(function (k) {
      var t = document.getElementById(map[k][0]), p = document.getElementById(map[k][1]);
      if (!t || !p) return;
      t.setAttribute('aria-pressed', String(k === which));
      p.classList.toggle('on', k === which);
    });
    if (which === 'dms') { dmLoad(); dmSubscribe(); } else { roomUnsubscribe(); }
  }

  function panelOpen(which) {
    panelBuild();
    var w = document.getElementById('circlePanel');
    if (w) w.hidden = false;
    panelTab(which || 'dms');
    panelSync();
  }

  function panelClose() {
    var w = document.getElementById('circlePanel');
    if (w) w.hidden = true;
  }

  function panelSync() {}

  function dmBadge() {
    var b = document.getElementById('fabBadge');
    if (!b) return;
    var n = 0;
    Object.keys(DM.unread).forEach(function (k) { n += DM.unread[k] || 0; });
    if (n > 0) { b.hidden = false; b.textContent = n > 99 ? '99+' : String(n); }
    else { b.hidden = true; b.textContent = '0'; }
    var t2 = document.getElementById('tabDMs');
    if (t2) {
      t2.textContent = 'الرسايل';
      if (n > 0) { var s = el('span', 'cnt', String(n)); t2.appendChild(s); }
    }
  }

  function dmPerson(id) {
    for (var i = 0; i < SOC.people.length; i++) if (SOC.people[i].id === id) return SOC.people[i];
    return { id: id, display_name: 'صديق' };
  }

  async function dmLoad() {
    if (!state.session) { dmRender(); return; }
    var uid = state.session.user.id;
    var r = await sb.from('direct_messages')
      .select('id,sender_id,recipient_id,body,created_at,read_at')
      .or('sender_id.eq.' + uid + ',recipient_id.eq.' + uid)
      .order('created_at', { ascending: false })
      .limit(300);
    if (r.error) {
      var box = document.getElementById('dmFriends');
      if (box) box.innerHTML = '<div class="pnote">' + r.error.message + '</div>';
      return;
    }
    DM.rows = r.data || [];
    DM.byFriend = {}; DM.unread = {};
    DM.rows.forEach(function (m) {
      var other = m.sender_id === uid ? m.recipient_id : m.sender_id;
      if (!DM.byFriend[other]) DM.byFriend[other] = m;
      if (m.recipient_id === uid && !m.read_at) DM.unread[other] = (DM.unread[other] || 0) + 1;
    });
    DM.loaded = true;
    dmBadge();
    dmRender();
  }

  function dmFriendsList() {
    var box = document.getElementById('paneDMs');
    if (!box) return;
    box.innerHTML = '';
    if (!state.session) {
      box.appendChild(el('div', 'pnote', 'ادخل بحسابك عشان تشوف رسايلك.'));
      return;
    }
    var ids = Object.keys(SOC.friendRows);
    if (!ids.length) {
      box.appendChild(el('div', 'pnote', 'لسه مفيش أصدقاء. من كارت الأعضاء تحت، ابعت طلب صداقة، وأول ما يتقبل تقدر تتكلم هنا.'));
      return;
    }
    var list = el('div');
    list.id = 'dmFriends';
    list.style.overflow = 'auto';
    list.style.flex = '1';
    ids.sort(function (a, b) {
      var ma = DM.byFriend[a], mb = DM.byFriend[b];
      return (mb ? Date.parse(mb.created_at) : 0) - (ma ? Date.parse(ma.created_at) : 0);
    });
    ids.forEach(function (id) {
      var p = dmPerson(id);
      var row = el('div', 'dmfriend');
      row.appendChild(socAvatar(p.avatar_url, socName(p)));
      var who = el('div', 'who');
      who.appendChild(el('div', 'nm', socName(p)));
      var last = DM.byFriend[id];
      who.appendChild(el('div', 'last', last ? ((last.sender_id === state.session.user.id ? 'انت: ' : '') + last.body) : 'ابدأ الكلام'));
      row.appendChild(who);
      if (DM.unread[id]) row.appendChild(el('span', 'ub', String(DM.unread[id])));
      row.addEventListener('click', function () { dmOpen(id); });
      list.appendChild(row);
    });
    box.appendChild(list);
  }

  function dmOpen(friendId) {
    DM.with = friendId;
    dmRender();
  }

  function dmRender() {
    if (!DM.with) { dmFriendsList(); return; }
    var box = document.getElementById('paneDMs');
    if (!box) return;
    var uid = state.session.user.id;
    var p = dmPerson(DM.with);
    box.innerHTML = '';
    var head = el('div', 'dmhead');
    var back = el('button', 'btn-s', 'رجوع');
    back.type = 'button';
    back.addEventListener('click', function () { DM.with = null; dmRender(); });
    head.appendChild(back);
    head.appendChild(el('div', 'nm', socName(p)));
    box.appendChild(head);
    var msgs = el('div', 'dmmsgs');
    msgs.id = 'dmMsgs';
    var convo = DM.rows.filter(function (m) {
      return (m.sender_id === uid && m.recipient_id === DM.with) || (m.sender_id === DM.with && m.recipient_id === uid);
    }).slice().reverse();
    if (!convo.length) msgs.appendChild(el('div', 'pnote', 'لسه مفيش رسايل بينكم. اكتب أول رسالة.'));
    convo.forEach(function (m) {
      var b = el('div', 'dmb ' + (m.sender_id === uid ? 'me' : 'them'));
      b.appendChild(document.createTextNode(m.body));
      b.appendChild(el('time', null, fmtTime(m.created_at)));
      msgs.appendChild(b);
    });
    box.appendChild(msgs);
    var form = el('form', 'dmcompose');
    var ta = document.createElement('textarea');
    ta.id = 'dmInput'; ta.rows = 1; ta.maxLength = 2000; ta.placeholder = 'اكتب رسالة…';
    var send = el('button', null, 'ابعت'); send.type = 'submit';
    form.appendChild(ta); form.appendChild(send);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var body = (ta.value || '').trim();
      if (!body || DM.busy) return;
      DM.busy = true; send.disabled = true;
      var res = await sb.from('direct_messages').insert({ sender_id: uid, recipient_id: DM.with, body: body }).select('id');
      DM.busy = false; send.disabled = false;
      if (res.error) { alert(res.error.message); return; }
      ta.value = '';
      await dmLoad();
      try { modAfterSend(body, null, res.data && res.data[0] && res.data[0].id); } catch (e) {}
      var mm = document.getElementById('dmMsgs');
      if (mm) mm.scrollTop = mm.scrollHeight;
    });
    box.appendChild(form);
    msgs.scrollTop = msgs.scrollHeight;
    dmMarkRead(DM.with);
  }

  async function dmMarkRead(friendId) {
    var uid = state.session && state.session.user.id;
    if (!uid) return;
    var ids = DM.rows.filter(function (m) {
      return m.recipient_id === uid && m.sender_id === friendId && !m.read_at;
    }).map(function (m) { return m.id; });
    if (!ids.length) return;
    var up = await sb.from('direct_messages').update({ read_at: new Date().toISOString() }).in('id', ids);
    if (up.error) return;
    ids.forEach(function (id) {
      DM.rows.forEach(function (m) { if (m.id === id) m.read_at = 'x'; });
    });
    DM.unread[friendId] = 0;
    dmBadge();
  }

  function dmSubscribe() {
    if (DM.chan || !state.session) return;
    try {
      DM.chan = sb.channel('dm_live')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, function (pl) {
          var uid = state.session && state.session.user.id;
          if (!uid) return;
          var m = pl.new || {};
          if (m.sender_id !== uid && m.recipient_id !== uid) return;
          dmLoad();
        })
        .subscribe();
    } catch (e) { /* realtime is a bonus */ }
  }

  function dmUnsubscribe() {
    if (!DM.chan) return;
    try { sb.removeChannel(DM.chan); } catch (e) {}
    DM.chan = null;
    DM.rows = []; DM.byFriend = {}; DM.unread = {}; DM.with = null; DM.loaded = false;
    dmBadge();
  }

  function panelBoot() {
    panelBuild();
    panelSync();
    if (state.session) { dmSubscribe(); dmLoad(); }
  }

  function panelPaint() {
    panelBuild();
    panelSync();
    if (state.session) { dmSubscribe(); dmLoad(); }
    else { dmUnsubscribe(); DM.with = null; dmRender(); }
  }

  var _socBoot = socialBoot;
  socialBoot = function () { _socBoot(); panelBoot(); };
  var _socPaint = socialPaint;
  socialPaint = function () { _socPaint(); panelPaint(); try { roomsRoute(); } catch (e) {} };

  /* ---------------- rooms (stage 3c) ---------------- */
  var ROOM = { list: [], mine: {}, members: {}, roles: {}, roleMap: {}, rrChan: null, open: null, msgs: [], names: {}, pending: {}, chan: null, busy: false, form: false, page: false, lang: null, chipsAll: false, onlyFree: false, sortNew: true, menu: null, enteredAt: 0, loaded: false, openRoom: null, hb: null, hbAt: 0, pres: null, liveChan: null, liveT: null };
  var RLEVELS = [['any', 'الكل'], ['beginner', 'مبتدئ'], ['intermediate', 'متوسط'], ['advanced', 'متقدم']];

  function rrTr(s) { try { return I18N.lang === 'en' ? i18nTr(s) : s; } catch (e) { return s; } }
  function roomLevelLabel(k) {
    for (var i = 0; i < RLEVELS.length; i++) if (RLEVELS[i][0] === k) return RLEVELS[i][1];
    return k || '';
  }
  function roomPane() {
    if (ROOM.page) return document.getElementById('roomsPageBody');
    return document.getElementById('paneRooms');
  }
  function roomNote(msg) { return el('div', 'pnote', msg); }
  function roomWho(id) {
    var n = ROOM.names[id];
    if (n) return n;
    var p = null;
    for (var i = 0; i < SOC.people.length; i++) if (SOC.people[i].id === id) p = SOC.people[i];
    if (p) { ROOM.names[id] = p; return p; }
    return { id: id, display_name: 'عضو' };
  }

  var PRESENCE_MS = 60000;
  var HB_MS = 15000;

  function roomTouch() {
    if (!ROOM.open || !state.session) return;
    var rid = ROOM.open, uid = state.session.user.id;
    ROOM.hbAt = Date.now();
    sb.from('room_members')
      .update({ last_seen: new Date().toISOString() })
      .eq('room_id', rid).eq('user_id', uid).select('user_id')
      .then(function (r) {
        if (r && !r.error && (r.data || []).length) return;
        sb.from('room_members').insert({ room_id: rid, user_id: uid }).then(function () {});
      });
  }
  function roomsLiveStart() {
    if (ROOM.liveChan || !sb) return;
    try {
      ROOM.liveChan = sb.channel('rooms-members-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members' }, function (p) {
          try {
            var meK = state.session && state.session.user.id;
            var uidK = (p && p.old && p.old.user_id) || (p && p.new && p.new.user_id);
            var ridK = (p && p.old && p.old.room_id) || (p && p.new && p.new.room_id);
            if (meK && p && p.eventType === 'DELETE' && String(uidK) === String(meK) && String(ridK) === String(ROOM.open)) { rrKickedOut(); return; }
          } catch (e) {}
          if (ROOM.view === 'room') return;
          if (ROOM.liveT) clearTimeout(ROOM.liveT);
          ROOM.liveT = setTimeout(function () { roomsLoad(); }, 700);
        })
        .subscribe();
    } catch (e) { ROOM.liveChan = null; }
  }

  function roomHeartbeatStart() {
    roomHeartbeatStop();
    roomTouch();
    ROOM.hb = setInterval(function () {
      if (!ROOM.open) { roomHeartbeatStop(); return; }
      roomTouch();
    }, HB_MS);
    ROOM.pres = setInterval(function () {
      if (!ROOM.open || ROOM.view !== 'room') return;
      roomsMembers().then(function () { roomPageRender(); });
    }, 8000);
  }
  function roomHeartbeatStop() {
    if (ROOM.hb) { clearInterval(ROOM.hb); ROOM.hb = null; }
    if (ROOM.pres) { clearInterval(ROOM.pres); ROOM.pres = null; }
  }
  function roomLeaveBeacon() {
    if (!ROOM.open || !state.session) return;
    var tok = null;
    try { tok = state.session.access_token; } catch (e) {}
    if (!tok) return;
    var url = SUPABASE_URL + '/rest/v1/room_members?room_id=eq.' + encodeURIComponent(ROOM.open) + '&user_id=eq.' + encodeURIComponent(state.session.user.id);
    try {
      fetch(url, { method: 'PATCH', keepalive: true, headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ last_seen: new Date(0).toISOString() }) });
    } catch (e) {}
  }

  async function roomsMembers() {
    ROOM.members = {};
    var ids = ROOM.list.map(function (x) { return x.id; });
    if (!ids.length) return;
    var mm = await sb.from('room_members').select('room_id,user_id,last_seen,role').in('room_id', ids);
    var uids = {};
    var cutoff = Date.now() - PRESENCE_MS;
    ((mm.data) || []).forEach(function (x) {
      if (Date.parse(x.last_seen || 0) < cutoff) return;
      if (!ROOM.members[x.room_id]) ROOM.members[x.room_id] = [];
      ROOM.members[x.room_id].push({ user_id: x.user_id, role: x.role || 'member' });
      uids[x.user_id] = 1;
    });
    var uk = Object.keys(uids);
    if (!uk.length) return;
    var byId = {}, fol = {};
    var pp = await sb.from('profiles_public').select('id,display_name,avatar_url,is_admin').in('id', uk);
    admNote(pp.data); heroNote(pp.data);
    ((pp.data) || []).forEach(function (p) { byId[p.id] = p; });
    var st = await sb.from('profile_stats').select('id,followers').in('id', uk);
    ((st.data) || []).forEach(function (x) { fol[x.id] = x.followers; });
    Object.keys(ROOM.members).forEach(function (rid) {
      ROOM.members[rid] = ROOM.members[rid].map(function (mm2) {
        var p = byId[mm2.user_id] || {};
        return { user_id: mm2.user_id, role: mm2.role || 'member', display_name: p.display_name || 'عضو', avatar_url: p.avatar_url || null, followers: fol[mm2.user_id] || 0 };
      });
    });
  }

  async function roomsLoad() {
    if (!state.session) { roomsRender(); return; }
    var uid = state.session.user.id;
    var r = await sb.from('rooms_public')
      .select('id,owner_id,title,language,level,capacity,kind,created_at,members,owner_name')
      .is('closed_at', null)
      .order('created_at', { ascending: false })
      .limit(100);
    if (r.error) {
      var box = roomPane();
      if (box) { box.innerHTML = ''; box.appendChild(roomNote('مش قادر أجيب الغرف دلوقتي: ' + r.error.message)); }
      return;
    }
    ROOM.list = r.data || [];
    ROOM.loaded = true;
    if (ROOM.open) {
      var found = null;
      for (var li = 0; li < ROOM.list.length; li++) if (ROOM.list[li].id === ROOM.open) found = ROOM.list[li];
      ROOM.openRoom = found || ROOM.openRoom;
    }
    try {
      var jr = await sb.from('join_requests').select('room_id,status').eq('user_id', uid);
      JOIN_REQ = {};
      ((jr && jr.data) || []).forEach(function (x) { JOIN_REQ[x.room_id] = x.status; });
    } catch (e5) {}
    var m = await sb.from('room_members').select('room_id').eq('user_id', uid);
    ROOM.mine = {};
    ((m.data) || []).forEach(function (x) { ROOM.mine[x.room_id] = true; });
    await roomsMembers();
    roomsRender();
  }

  function roomForm() {
    var f = el('div', 'rform');
    f.id = 'roomForm';
    f.appendChild(el('label', null, 'اسم الغرفة (اختياري)'));
    var ti = document.createElement('input');
    ti.type = 'text'; ti.id = 'roomTitle'; ti.maxLength = 60; ti.placeholder = 'مثال: نتكلم ألماني A2 — أو سيبه فاضي';
    f.appendChild(ti);
    var row = el('div', 'row2');
    var c1 = el('div'), c2 = el('div'), c3 = el('div');
    c1.appendChild(el('label', null, 'نوع الغرفة'));
    var kd = document.createElement('select'); kd.id = 'roomKind';
    kd.appendChild(new Option('نصية', 'text'));
    kd.appendChild(new Option('صوتية', 'voice'));
    c1.appendChild(kd);
    c2.appendChild(el('label', null, 'اللغة'));
    var lg = document.createElement('select'); lg.id = 'roomLang';
    LANGS.forEach(function (x) { lg.appendChild(new Option(x, x)); });
    lg.value = LANG_NAMES[SITE_LANG] || 'Deutsch';
    c2.appendChild(lg);
    var lg2 = document.createElement('select'); lg2.id = 'roomLang2';
    lg2.appendChild(new Option('بدون لغة تانية', ''));
    LANGS.forEach(function (x) { lg2.appendChild(new Option(x, x)); });
    var c2b = el('div');
    c2b.appendChild(el('label', null, 'لغة تانية (اختياري)'));
    c2b.appendChild(lg2);
    c3.appendChild(el('label', null, 'المستوى'));
    var lv = document.createElement('select'); lv.id = 'roomLevel';
    RLEVELS.forEach(function (x) { lv.appendChild(new Option(x[1], x[0])); });
    c3.appendChild(lv);
    row.appendChild(c1); row.appendChild(c2); row.appendChild(c2b); row.appendChild(c3);
    f.appendChild(row);
    var row2 = el('div', 'row2');
    var c4 = el('div');
    c4.appendChild(el('label', null, 'عدد الأماكن'));
    var cp = document.createElement('select'); cp.id = 'roomCap';
    function fillCap() {
      var opts = kd.value === 'voice' ? [2, 3, 4, 5, 6] : [2, 3, 4, 5, 6, 8, 10];
      cp.innerHTML = '';
      opts.forEach(function (n) { cp.appendChild(new Option(String(n), String(n))); });
      cp.value = '4';
    }
    fillCap();
    kd.addEventListener('change', fillCap);
    c4.appendChild(cp);
    row2.appendChild(c4);
    f.appendChild(row2);
    f.appendChild(el('div', 'pnote', 'الغرف الصوتية لحد 6 أشخاص. أول ما تدخل غرفة صوتية المتصفح هيسألك تسمح بالمايك.'));
    var go = el('button', 'btn primary', 'اعمل الغرفة');
    go.type = 'button';
    go.id = 'roomCreateBtn';
    go.addEventListener('click', async function () {
      go.disabled = true;
      var res = await roomCreate(ti.value, lg.value, lv.value, cp.value, kd.value, lg2.value);
      go.disabled = false;
      if (res.error) { setStatus(q('#roomStatus'), res.error, 'no'); }
    });
    f.appendChild(go);
    var st = el('div', 'status');
    st.id = 'roomStatus';
    f.appendChild(st);
    return f;
  }

  function roomChips() {
    var langs = {}, total = ROOM.list.length;
    ROOM.list.forEach(function (r) {
      var k = r.language || 'أخرى';
      langs[k] = (langs[k] || 0) + 1;
    });
    var keys = Object.keys(langs).sort(function (a, b) { return langs[b] - langs[a]; });
    var wrap = el('div', 'rchips');
    wrap.id = 'roomChips';
    var all = el('button', 'rchip' + (ROOM.lang ? '' : ' on'), 'الكل (' + total + ')');
    all.type = 'button';
    all.id = 'chipAll';
    all.addEventListener('click', function () { ROOM.lang = null; roomsRender(); });
    wrap.appendChild(all);
    var shown = ROOM.chipsAll ? keys : keys.slice(0, 8);
    shown.forEach(function (k) {
      var b = el('button', 'rchip' + (ROOM.lang === k ? ' on' : ''), k + ' (' + langs[k] + ')');
      b.type = 'button';
      b.setAttribute('data-lang', k);
      b.addEventListener('click', function () { ROOM.lang = (ROOM.lang === k ? null : k); roomsRender(); });
      wrap.appendChild(b);
    });
    if (keys.length > 8) {
      var ex = el('button', 'rchip ghost', ROOM.chipsAll ? 'تصغير' : 'توسيع');
      ex.type = 'button';
      ex.id = 'chipExpand';
      ex.addEventListener('click', function () { ROOM.chipsAll = !ROOM.chipsAll; roomsRender(); });
      wrap.appendChild(ex);
    }
    return wrap;
  }

  function roomsRender() {
    var box = roomPane();
    if (!box) return;
    box.innerHTML = '';
    if (!state.session) { box.appendChild(roomNote('ادخل بحسابك عشان تشوف الغرف وتدخلها.')); return; }
    if (ROOM.view === 'room') { roomPageRender(); return; }

    var head = el('div', 'rhead');
    head.appendChild(el('div', 'rtitle', 'الغرف المفتوحة'));
    var rf = el('button', 'btn-s', 'تحديث');
    rf.type = 'button';
    rf.id = 'roomsRefresh';
    rf.addEventListener('click', function () { roomsLoad(); });
    head.appendChild(rf);
    var nb = el('button', 'btn primary', '+ غرفة');
    nb.type = 'button';
    nb.id = 'newRoomBtn';
    nb.addEventListener('click', function () { ROOM.form = !ROOM.form; roomsRender(); });
    head.appendChild(nb);
    box.appendChild(head);

    if (ROOM.form) box.appendChild(roomForm());

    box.appendChild(roomChips());

    var bar = el('div', 'rbar');
    var s1 = el('button', 'rchip' + (ROOM.sortNew ? ' on' : ''), 'الأحدث');
    s1.type = 'button';
    s1.id = 'sortNew';
    s1.addEventListener('click', function () { ROOM.sortNew = true; roomsRender(); });
    var s2 = el('button', 'rchip' + (ROOM.sortNew ? '' : ' on'), 'الكل');
    s2.type = 'button';
    s2.id = 'sortAll';
    s2.addEventListener('click', function () { ROOM.sortNew = false; roomsRender(); });
    var s3 = el('button', 'rchip' + (ROOM.onlyFree ? ' on' : ''), 'المتاحة فقط');
    s3.type = 'button';
    s3.id = 'onlyFree';
    s3.addEventListener('click', function () { ROOM.onlyFree = !ROOM.onlyFree; roomsRender(); });
    bar.appendChild(s1); bar.appendChild(s2); bar.appendChild(s3);
    box.appendChild(bar);

    var list = ROOM.list.filter(function (r) {
      if (ROOM.lang && roomLangPrimary(r.language) !== ROOM.lang) return false;
      if (ROOM.onlyFree && (r.members || 0) >= r.capacity) return false;
      return true;
    });
    if (!ROOM.sortNew) {
      list = list.slice().sort(function (a, b) {
        var la = roomLangPrimary(a.language), lb = roomLangPrimary(b.language);
        if (la !== lb) return la < lb ? -1 : 1;
        return Date.parse(b.created_at) - Date.parse(a.created_at);
      });
    }
    if (!list.length) {
      box.appendChild(roomNote(ROOM.list.length ? 'مفيش غرف بالفلتر ده.' : 'مفيش غرف مفتوحة دلوقتي. اعمل غرفة وابدأ الكلام.'));
      return;
    }
    var grid = el('div', 'rgrid');
    grid.id = 'roomGrid';
    list.forEach(function (r) { grid.appendChild(roomCard(r)); });
    box.appendChild(grid);
  }

  function roomGoneLabel(since) {
    var left = 5 * 60000 - (Date.now() - Date.parse(since || 0));
    if (!(left > 0)) return 'هتتشال دلوقتي';
    var mins = Math.ceil(left / 60000);
    return 'فاضية · هتتشال بعد ' + mins + ' دقايق لو محدش دخل';
  }

  function roomLangDisplay(v) {
    var raw = (v || '').trim();
    if (!raw) return 'أخرى';
    var parts = raw.split(/\s*[·,|]\s*|\s+\+\s+/).filter(Boolean);
    if (!parts.length) return 'أخرى';
    if (parts.length === 1) return parts[0];
    return parts[0] + ' + ' + parts[1];
  }

  function roomLangIcon(v) {
    var s0 = roomLangPrimary(v) || 'أ';
    return s0.trim().charAt(0).toUpperCase();
  }

  function roomLangPrimary(v) {
    var raw = (v || '').trim();
    if (!raw) return 'أخرى';
    var parts = raw.split(/\s*[·,|]\s*|\s+\+\s+/).filter(Boolean);
    return parts[0] || 'أخرى';
  }

  var JOIN_REQ = {};

  function roomCard(r) {
    var card = el('div', 'rcard');
    card.setAttribute('data-room', String(r.id));
    var top = el('div', 'rctop');
    top.appendChild(el('div', 'rclangico', roomLangIcon(r.language)));
    var lang = el('div', 'rclang');
    lang.appendChild(el('span', 'rclangname', roomLangDisplay(r.language)));
    lang.appendChild(el('span', 'rclevel', roomLevelLabel(r.level)));
    lang.appendChild(el('span', r.kind === 'voice' ? 'rckind' : 'rckind off', r.kind === 'voice' ? '· ' + rrTr('صوتية') : '· ' + rrTr('نصية')));
    top.appendChild(lang);
    if (state.session && r.owner_id === state.session.user.id) {
      var gear = el('button', 'rcgear', '⚙');
      gear.type = 'button';
      gear.setAttribute('data-gear', String(r.id));
      gear.title = 'إعدادات الغرفة';
      gear.addEventListener('click', function (e) {
        e.stopPropagation();
        ROOM.menu = ROOM.menu === r.id ? null : r.id;
        roomsRender();
      });
      top.appendChild(gear);
    }
    card.appendChild(top);
    if (roomName(r)) card.appendChild(el('div', 'rctopic', roomName(r)));

    var seats = el('div', 'rcseats');
    var cap = Math.min(Math.max(Number(r.capacity) || 4, 2), 6);
    var mem = (ROOM.members[r.id] || []).slice(0, cap);
    mem.forEach(function (m) {
      var t = el('div', 'rcseat');
      t.title = m.display_name || '';
      t.appendChild(socAvatar(m.avatar_url, m.display_name, false, m.user_id));
      var c = el('div', 'rcpc');
      c.appendChild(document.createTextNode('♥ ' + String(m.followers || 0)));
      t.appendChild(c);
      seats.appendChild(t);
    });
    for (var i = mem.length; i < cap; i++) {
      var e2 = el('div', 'rcseat');
      e2.appendChild(el('div', 'rcpe'));
      seats.appendChild(e2);
    }
    card.appendChild(seats);

    if (!(r.members || 0) && !r.keep_alive) {
      card.appendChild(el('div', 'rcempty', r.empty_since ? roomGoneLabel(r.empty_since) : 'فاضية'));
    }

    var full = (r.members || 0) >= r.capacity;
    var isAdm = !!(state.me && state.me.is_admin);
    if (full && !ROOM.mine[r.id] && !isAdm) {
      var fu = el('div', 'rcfull');
      fu.appendChild(el('span', null, '🔒'));
      fu.appendChild(el('span', null, 'الغرفة مليانة'));
      card.appendChild(fu);
      var pend = JOIN_REQ[r.id];
      var rq = el('button', 'rcask' + (pend ? ' on' : ''), pend === 'pending' ? 'طلبك مبعوت · مستني الموافقة' : (pend === 'declined' ? 'الطلب اترفض مؤخرًا' : 'اطلب الانضمام'));
      rq.type = 'button';
      rq.setAttribute('data-ask', String(r.id));
      if (pend === 'pending' || pend === 'declined') rq.disabled = true;
      rq.addEventListener('click', async function () {
        if (!state.session) { setStatus(q('#roomStatus'), 'ادخل بحسابك الأول.', 'no'); return; }
        rq.disabled = true;
        var res = await sb.rpc('join_request', { p_room: r.id });
        if (res.error) {
          var m = res.error.message || '';
          if (/declined_recently/.test(m)) { JOIN_REQ[r.id] = 'declined'; modFlash('الطلب اترفض قريب. جرّب تاني بعد شوية.'); }
          else if (/room_not_full/.test(m)) { modFlash('الغرفة فيها مكان، تقدر تدخل على طول.'); roomsLoad(); return; }
          else modFlash(m);
          roomsRender();
          return;
        }
        JOIN_REQ[r.id] = 'pending';
        modFlash('طلبك راح لصاحب الغرفة.');
        roomsRender();
      });
      card.appendChild(rq);
    } else {
      var jbLabel = r.kind === 'voice' ? (ROOM.mine[r.id] ? 'ادخل الغرفة' : 'انضم واتكلم') : (ROOM.mine[r.id] ? 'ادخل الشات' : 'انضم للشات');
      var jb = el('button', 'rcjoin');
      jb.appendChild(el('span', null, r.kind === 'voice' ? '☎' : '💬'));
      jb.appendChild(el('span', null, jbLabel));
      jb.type = 'button';
      jb.setAttribute('data-join', String(r.id));
      jb.addEventListener('click', function () {
        if (!state.session) { setStatus(q('#roomStatus'), 'ادخل بحسابك الأول.', 'no'); return; }
        if (!ROOM.mine[r.id] && (r.members || 0) >= r.capacity) { jb.disabled = true; jb.textContent = 'الغرفة مليانة'; return; }
        openRoomTab(r.id);
      });
      card.appendChild(jb);
    }

    if (ROOM.menu === r.id) {
      var menu = el('div', 'rcmenu');
      var cl = el('button', 'btn-s', 'اقفل الغرفة');
      cl.type = 'button';
      cl.setAttribute('data-close', String(r.id));
      cl.addEventListener('click', async function () { cl.disabled = true; await roomClose(r.id); });
      var cx = el('button', 'btn-s', 'إلغاء');
      cx.type = 'button';
      cx.addEventListener('click', function () { ROOM.menu = null; roomsRender(); });
      menu.appendChild(cl); menu.appendChild(cx);
      card.appendChild(menu);
    }
    return card;
  }

  async function roomSetKind(id, kind) {
    if (!state.session) return;
    var r = await sb.from('rooms').update({ kind: kind }).eq('id', id).eq('owner_id', state.session.user.id);
    if (r.error) {
      var act0 = document.getElementById('rrActions');
      if (act0) act0.appendChild(el('div', 'verr', 'مش قادر أغيّر نوع الغرفة: ' + r.error.message));
      return;
    }
    await roomsLoad();
    if (ROOM.open === id) { vMaybeStart(); roomPageRender(); }
  }

  async function roomClose(id) {
    ROOM.menu = null;
    if (!state.session) return;
    await sb.from('rooms').update({ closed_at: new Date().toISOString() }).eq('id', id).eq('owner_id', state.session.user.id);
    await roomsLoad();
  }

  async function roomEnter(id) {
    if (!state.session) return { error: 'ادخل بحسابك الأول' };
    var uid = state.session.user.id;
    if (!ROOM.mine[id]) {
      var ins = await sb.from('room_members').insert({ room_id: id, user_id: uid });
      if (ins.error) {
        if (/duplicate key/i.test(ins.error.message)) { ROOM.mine[id] = true; }
        else {
          await roomsLoad();
          return { error: 'الغرفة مليانة' };
        }
      }
      ROOM.mine[id] = true;
    }
    ROOM.open = id;
    ROOM.msgs = [];
    await roomMsgs(id);
    roomSubscribe();
    return {};
  }

  async function roomMsgs(id) {
    var r = await sb.from('room_messages')
      .select('id,room_id,user_id,body,created_at')
      .eq('room_id', id)
      .order('created_at', { ascending: true })
      .limit(200);
    ROOM.msgs = (r.data || []);
    var ids = {};
    ROOM.msgs.forEach(function (m) { ids[m.user_id] = true; });
    var mm = await sb.from('room_members').select('user_id').eq('room_id', id);
    ((mm.data) || []).forEach(function (x) { ids[x.user_id] = true; });
    var keys = Object.keys(ids).filter(function (k) { return !ROOM.names[k]; });
    if (keys.length) {
      var p = await sb.from('profiles_public').select('id,display_name,avatar_url').in('id', keys);
      ((p.data) || []).forEach(function (x) { ROOM.names[x.id] = x; });
    }
    roomsRender();
  }

  function roomFillNames() {
    var miss = {};
    ROOM.msgs.forEach(function (m) { if (!ROOM.names[m.user_id] && !ROOM.pending[m.user_id]) miss[m.user_id] = true; });
    var keys = Object.keys(miss);
    if (!keys.length) return;
    keys.forEach(function (k) { ROOM.pending[k] = true; });
    sb.from('profiles_public').select('id,display_name,avatar_url').in('id', keys).then(function (p) {
      ((p.data) || []).forEach(function (x) { ROOM.names[x.id] = x; });
      keys.forEach(function (k) { delete ROOM.pending[k]; });
      roomsRender();
    });
  }

  var MOD_WORDS = {
    2: ['هقتلك', 'اقتلك', 'أقتلك', 'هذبحك', 'شرموط', 'شرموطة', 'عاهر', 'عاهرة', 'سكس', 'نيك', 'طيز', 'زبي', 'كسي', 'بورن',
        'kill you', 'fuck you', 'bitch', 'whore', 'nigger', 'faggot', 'porn', 'porno', 'nudes', 'onlyfans', 'xxx'],
    1: ['غبي', 'حمار', 'تافه', 'زفت', 'كلب', 'حقير', 'خرا', 'زبالة', 'stupid', 'idiot', 'dumb', 'moron', 'loser']
  };

  function modTokens(t) {
    return String(t || '').toLowerCase().split(/[^\u0621-\u064Aa-z0-9]+/).filter(Boolean);
  }

  var MOD_DB = { s1: null, s2: null, long: null, ready: false, count: 0, ver: 0 };

  function modNorm(t) {
    var s = String(t || '').toLowerCase();
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e0) {}
    s = s.replace(/[\u064B-\u0652\u0640\u0670]/g, '');
    s = s.replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ئ/g, 'ي').replace(/ؤ/g, 'و').replace(/ة/g, 'ه');
    s = s.replace(/3/g, 'ع').replace(/7/g, 'ح').replace(/5/g, 'خ').replace(/2/g, 'ء').replace(/4/g, 'ش')
         .replace(/6/g, 'ط').replace(/8/g, 'ق').replace(/9/g, 'ص').replace(/0/g, 'و');
    s = s.replace(/ß/g, 'ss');
    s = s.replace(/[^\u0621-\u064aa-z]+/g, ' ');
    s = s.replace(/(.)\1{2,}/g, '$1');
    return s;
  }

  async function modLoadDb() {
    if (MOD_DB.ready) return MOD_DB;
    MOD_DB.ready = true;
    try {
      var v = (window.DG_BUILD || '1');
      var r = await fetch('badwords.json?v=' + v, { cache: 'force-cache' });
      if (!r.ok) return MOD_DB;
      var d = await r.json();
      var s1 = {}, s2 = {}, lng = {};
      (d.entries || []).forEach(function (e) {
        var w = e && e[0]; if (!w) return;
        if ((e[2] || 1) >= 2) s2[w] = 1; else s1[w] = 1;
        if (String(w).length >= 5) lng[w] = 1;
      });
      (d.allow || []).forEach(function (w) { delete s1[w]; delete s2[w]; delete lng[w]; });
      MOD_DB.s1 = s1; MOD_DB.s2 = s2; MOD_DB.long = Object.keys(lng);
      MOD_DB.count = Object.keys(s1).length + Object.keys(s2).length;
      MOD_DB.ver = d.v || 0;
    } catch (e) {}
    return MOD_DB;
  }

  function modLook(tok) {
    if (!MOD_DB.s1) return 0;
    var cands = [tok];
    var c = tok.replace(/(.)\1+/g, '$1');
    if (c !== tok) cands.push(c);
    var bare = tok.replace(/^[وبف]?ال/, '');
    if (bare !== tok && bare.length >= 2) { cands.push(bare); cands.push(bare.replace(/(.)\1+/g, '$1')); }
    for (var i = 0; i < cands.length; i++) {
      if (MOD_DB.s2[cands[i]]) return 2;
      if (MOD_DB.s1[cands[i]]) return 1;
    }
    return 0;
  }

  function modScan(text) {
    var raw = String(text || '');
    var low = raw.toLowerCase();
    var norm = modNorm(raw);
    var toks = norm.split(' ').filter(Boolean);
    var i, w, sv;
    for (i = 0; i < toks.length; i++) {
      sv = modLook(toks[i]);
      if (sv) return { sev: sv, word: toks[i] };
    }
    var run = 0, best = 0;
    for (i = 0; i < toks.length; i++) {
      if (toks[i].length === 1) { run++; if (run > best) best = run; } else run = 0;
    }
    if (best >= 3 && MOD_DB.s1) {
      var sq = toks.join('');
      if (MOD_DB.s2[sq]) return { sev: 2, word: sq };
      if (MOD_DB.s1[sq]) return { sev: 1, word: sq };
    }
    for (i = 0; i < MOD_WORDS[2].length; i++) {
      w = MOD_WORDS[2][i];
      if (w.indexOf(' ') >= 0 ? low.indexOf(w) >= 0 : toks.indexOf(modNorm(w)) >= 0) return { sev: 2, word: w };
    }
    for (i = 0; i < MOD_WORDS[1].length; i++) {
      w = MOD_WORDS[1][i];
      if (w.indexOf(' ') >= 0 ? low.indexOf(w) >= 0 : toks.indexOf(modNorm(w)) >= 0) return { sev: 1, word: w };
    }
    return { sev: 0, word: '' };
  }

  var RINGS = [];
  var HERO = { info: {} };

  async function ringsLoad() {
    if (RINGS.length) return RINGS;
    try {
      var r = await fetch('decos.json?v=' + (window.DG_BUILD || '1'));
      var d = await r.json();
      RINGS = Array.isArray(d) ? d : ((d && d.rings) || []);
    } catch (e) { RINGS = []; }
    return RINGS;
  }

  function heroInfo(id) {
    var h = (id && HERO.info[String(id)]) || null;
    if (id && ADM.has(String(id))) {
      var r2 = (h && h.ring) || (state.me && String(state.me.id) === String(id) && state.me.hero_ring) || '';
      return { until: null, ring: r2, hero: true, supporter: true, admin: true };
    }
    return h;
  }

  function heroNote(rows) {
    (rows || []).forEach(function (p) {
      if (!p || !p.id) return;
      HERO.info[String(p.id)] = { until: p.hero_until || null, ring: p.hero_ring || '', hero: !!p.is_hero, supporter: !!p.supporter };
    });
  }

  function heroMine() {
    var me = state.me;
    if (!me) return null;
    if (ADM.has(String(me.id))) {
      return { until: null, ring: (HERO.info[String(me.id)] || {}).ring || me.hero_ring || '', hero: true, supporter: true, admin: true };
    }
    var h = heroInfo(me.id);
    if (!h) {
      h = { until: me.hero_until || null, ring: me.hero_ring || '', hero: !!(me.hero_until && new Date(me.hero_until) > new Date()), supporter: !!me.supporter };
      HERO.info[String(me.id)] = h;
    }
    return h;
  }

  var DECO_CATS = [
    { id: 'boys', name: 'أولاد' },
    { id: 'girls', name: 'بنات' },
    { id: 'moms', name: 'أمهات' },
    { id: 'heroes', name: 'أبطال' },
    { id: 'rings', name: 'حلقات' }
  ];
  var DECO_UI = { cat: 'boys' };
  var RING_ALIAS = { silver: 'ring-metal', gold: 'ring-metal', sunset: 'ring-flame', neon: 'ring-crystal', royal: 'ring-crystal', emerald: 'ring-crystal', metal: 'ring-metal', flame: 'ring-flame', crystal: 'ring-crystal', arcs: 'ring-crystal', stars: 'star-silver' };

  function ringTint(id) {
    var k = RING_ALIAS[id] || id;
    for (var i = 0; i < RINGS.length; i++) if (RINGS[i].id === k) return RINGS[i];
    return RINGS[0] || null;
  }

  var RING_SEQ = 0;
  function decoDefs(k, t) {
    return '<defs>' +
      '<linearGradient id="' + k + 'm" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0" stop-color="' + t.c1 + '"/>' +
        '<stop offset=".34" stop-color="' + t.c2 + '"/>' +
        '<stop offset=".5" stop-color="#ffffff"/>' +
        '<stop offset=".7" stop-color="' + t.c2 + '"/>' +
        '<stop offset="1" stop-color="' + t.c1 + '"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + k + 'v" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#ffffff"/>' +
        '<stop offset="1" stop-color="' + t.c2 + '"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + k + 'f" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="' + t.c1 + '"/>' +
        '<stop offset=".6" stop-color="' + t.c2 + '"/>' +
        '<stop offset="1" stop-color="#ffffff"/>' +
      '</linearGradient>' +
      '<filter id="' + k + 'b" x="-50%" y="-50%" width="200%" height="200%">' +
        '<feGaussianBlur stdDeviation="2.6"/>' +
      '</filter>' +
    '</defs>';
  }

  function decoFrame(k, t) {
    var r = '<g class="decoGlow"><rect x="2" y="2" width="96" height="96" rx="26" fill="none" stroke="' + t.c2 + '" stroke-width="6" filter="url(#' + k + 'b)" opacity=".8"/></g>';
    r += '<rect x="2" y="2" width="96" height="96" rx="26" fill="none" stroke="url(#' + k + 'm)" stroke-width="3.4"/>';
    r += '<rect class="decoShine" x="2" y="2" width="96" height="96" rx="26" fill="none" stroke="#ffffff" stroke-width="3.4" stroke-dasharray="15 85" pathLength="100" opacity=".95"/>';
    return r;
  }

  function decoTop(k, t) {
    var g = function (s) { return '<g class="decoTop">' + s + '</g>'; };
    if (t.type === 'ears') {
      return g('<path d="M10 0 L19 -23 L35 -3 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.4"/>' +
        '<path d="M16 -4 L21 -16 L29 -5 Z" fill="#ff9ec4"/>' +
        '<path d="M90 0 L81 -23 L65 -3 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.4"/>' +
        '<path d="M84 -4 L79 -16 L71 -5 Z" fill="#ff9ec4"/>');
    }
    if (t.type === 'crown') {
      return g('<path d="M24 -4 L31 -21 L41 -9 L50 -25 L59 -9 L69 -21 L76 -4 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.6"/>' +
        '<circle cx="31" cy="-14" r="2.6" fill="#ffffff"/><circle cx="50" cy="-18" r="3" fill="#ffffff"/><circle cx="69" cy="-14" r="2.6" fill="#ffffff"/>');
    }
    if (t.type === 'cap') {
      return g('<path d="M6 0 Q50 -26 94 0 Q50 -13 6 0 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.4"/>' +
        '<circle cx="50" cy="-12" r="5.5" fill="url(#' + k + 'v)" stroke="#ffffff" stroke-width="1.2"/>');
    }
    if (t.type === 'mask') {
      return g('<path d="M4 2 Q16 -18 36 -8 Q22 2 4 2 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.2"/>' +
        '<path d="M96 2 Q84 -18 64 -8 Q78 2 96 2 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.2"/>');
    }
    if (t.type === 'flower') {
      var petals = '';
      for (var i = 0; i < 6; i++) {
        var a = 60 * i;
        petals += '<ellipse cx="50" cy="-19" rx="4.4" ry="7" fill="url(#' + k + 'v)" transform="rotate(' + a + ' 50 -12)"/>';
      }
      return g(petals + '<circle cx="50" cy="-12" r="4" fill="' + t.c2 + '" stroke="#ffffff" stroke-width="1.1"/>');
    }
    if (t.type === 'heart') {
      return g('<path d="M50 -22 c-9 -11 -26 -2 -13 13 l13 13 l13 -13 c13 -15 -4 -24 -13 -13 z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.6"/>');
    }
    if (t.type === 'ribbon') {
      return g('<path d="M50 -8 L28 -22 L28 -2 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.3"/>' +
        '<path d="M50 -8 L72 -22 L72 -2 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.3"/>' +
        '<circle cx="50" cy="-8" r="5" fill="url(#' + k + 'v)" stroke="#ffffff" stroke-width="1.2"/>');
    }
    if (t.type === 'shield') {
      return g('<path d="M50 -24 L72 -15 L67 4 L50 13 L33 4 L28 -15 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.8"/>' +
        '<path d="M50 -14 l3.4 7.6 l8 1 l-6 5.6 l1.8 8 l-7.2 -4.2 l-7.2 4.2 l1.8 -8 l-6 -5.6 l8 -1 z" fill="#ffffff" opacity=".92"/>');
    }
    if (t.type === 'bolt') {
      return g('<path d="M40 -22 L56 -22 L47 -8 L60 -8 L40 12 L47 -3 L34 -3 Z" fill="url(#' + k + 'v)" stroke="' + t.c1 + '" stroke-width="1.2"/>');
    }
    return g('<path d="M50 -24 l4.6 12.4 l12.4 4.6 l-12.4 4.6 l-4.6 12.4 l-4.6 -12.4 l-12.4 -4.6 l12.4 -4.6 z" fill="url(#' + k + 'v)" stroke="#ffffff" stroke-width="1.2"/>');
  }

  function decoShape(k, t) {
    if (t.type === 'heart') return '<path d="M0 -3 c-6 -8 -17 -1 -8 9 l8 9 l8 -9 c9 -10 -2 -17 -8 -9 z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1"/>';
    if (t.type === 'bolt') return '<path d="M3 -13 L12 -13 L5 -2 L13 -2 L-1 13 L3 1 L-5 1 Z" fill="url(#' + k + 'v)" stroke="#ffffff" stroke-width=".8"/>';
    if (t.type === 'flower' || t.type === 'ears' || t.type === 'ribbon') return '<path d="M0 -2 C-11 -9 -15 3 0 13 C15 3 11 -9 0 -2 Z" fill="url(#' + k + 'v)" stroke="#ffffff" stroke-width=".9"/>';
    if (t.type === 'shield' || t.type === 'cap' || t.type === 'crown' || t.type === 'mask') return '<path d="M0 -13 L7 -1 L0 12 L-7 -1 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1"/>';
    return '<path d="M0 -13 l3.2 9.8 l9.8 3.2 l-9.8 3.2 l-3.2 9.8 l-3.2 -9.8 l-9.8 -3.2 l9.8 -3.2 z" fill="url(#' + k + 'v)" stroke="#ffffff" stroke-width=".9"/>';
  }

  function decoCorners(k, t) {
    var pos = [[3, 3, 0], [97, 3, 90], [97, 97, 180], [3, 97, 270]];
    var out = '';
    for (var i = 0; i < pos.length; i++) {
      out += '<g transform="translate(' + pos[i][0] + ',' + pos[i][1] + ') rotate(' + pos[i][2] + ')">' +
        '<g class="decoTw" style="animation-delay:-' + (i * 0.42).toFixed(2) + 's">' + decoShape(k, t) + '</g></g>';
    }
    return out;
  }

  function ringBody(t, k) {
    var i, a, out = '';
    if (t.type === 'flame') {
      out += '<g class="decoGlow"><circle cx="50" cy="50" r="45" fill="none" stroke="' + t.c2 + '" stroke-width="7" opacity=".4" filter="url(#' + k + 'b)"/></g>';
      out += '<g class="rgSpinSlow">';
      for (i = 0; i < 14; i++) {
        a = (360 / 14) * i;
        out += '<g transform="rotate(' + a + ' 50 50)"><g class="rgFlick" style="animation-delay:-' + (i * 0.11).toFixed(2) + 's">' +
          '<path d="M50 2 C55 9 53.5 13 50 17 C46.5 13 45 9 50 2 Z" fill="url(#' + k + 'f)" opacity=".95"/></g></g>';
      }
      out += '</g>';
      return out;
    }
    if (t.type === 'seg') {
      out += '<g class="decoGlow"><circle cx="50" cy="50" r="45" fill="none" stroke="' + t.c2 + '" stroke-width="6" opacity=".4" filter="url(#' + k + 'b)"/></g>';
      out += '<g class="rgSpin"><circle cx="50" cy="50" r="45" fill="none" stroke="url(#' + k + 'm)" stroke-width="4" stroke-linecap="round" stroke-dasharray="14 9" pathLength="100"/></g>';
      out += '<g class="rgSpinRev"><circle cx="50" cy="50" r="37" fill="none" stroke="' + t.c2 + '" stroke-width="2" stroke-linecap="round" stroke-dasharray="7 16" pathLength="100" opacity=".9"/></g>';
      return out;
    }
    if (t.type === 'crystal') {
      out += '<g class="decoGlow"><circle cx="50" cy="50" r="45" fill="none" stroke="' + t.c2 + '" stroke-width="5" opacity=".4" filter="url(#' + k + 'b)"/></g>';
      out += '<g class="rgSpinSlow">';
      for (i = 0; i < 8; i++) {
        a = (360 / 8) * i;
        out += '<g transform="rotate(' + a + ' 50 50)"><path d="M50 1.5 L56.5 11 L50 22 L43.5 11 Z" fill="url(#' + k + 'f)" opacity=".92"/></g>';
      }
      out += '</g>';
      out += '<circle cx="50" cy="50" r="45" fill="none" stroke="' + t.c2 + '" stroke-width="1.2" opacity=".5"/>';
      return out;
    }
    out += '<g class="decoGlow"><circle cx="50" cy="50" r="45" fill="none" stroke="' + t.c2 + '" stroke-width="4.2" filter="url(#' + k + 'b)"/></g>';
    out += '<circle cx="50" cy="50" r="45" fill="none" stroke="url(#' + k + 'm)" stroke-width="2.8"/>';
    out += '<g class="rgArc"><path d="M50 5 A45 45 0 0 1 79 17.5" fill="none" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" filter="url(#' + k + 'b)"/></g>';
    return out;
  }

  function buildDecoSvg(t, hero) {
    if (!t) return null;
    RING_SEQ++;
    var k = 'dg' + RING_SEQ;
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '-22 -22 144 144');
    svg.setAttribute('class', 'decoSvg' + (hero ? ' decoBig' : ''));
    svg.setAttribute('aria-hidden', 'true');
    var body = decoDefs(k, t);
    if (t.cat === 'rings') {
      body += '<g transform="translate(50 50) scale(1.02) translate(-50 -50)">' + ringBody(t, k) + '</g>';
    } else {
      body += decoFrame(k, t) + decoTop(k, t) + decoCorners(k, t);
    }
    svg.innerHTML = body;
    return svg;
  }

  function buildRingSvg(t, hero) { return buildDecoSvg(t, hero); }
  function paintHeroRing(elm, uid, ringsOnly) {
    if (!elm || !uid) return;
    elm.setAttribute('data-hero-uid', String(uid));
    var h = heroInfo(uid);
    if (!h && state.me && String(state.me.id) === String(uid)) {
      h = {
        until: state.me.hero_until || null,
        ring: state.me.hero_ring || '',
        hero: !!(state.me.is_admin || (state.me.hero_until && new Date(state.me.hero_until) > new Date())),
        supporter: !!state.me.supporter,
        admin: !!state.me.is_admin
      };
    }
    var old = elm.querySelector('.decoSvg');
    if (!h || !h.hero || !h.ring) {
      if (old && old.parentNode) old.parentNode.removeChild(old);
      elm.classList.remove('heroring'); elm.classList.remove('decod');
      return;
    }
    if (!RINGS.length) { try { ringsLoad().then(function () { repaintRings(); }); } catch (e0) {} return; }
    var dsel = ringTint(h.ring);
    if (ringsOnly && (!dsel || dsel.cat !== 'rings')) {
      if (old && old.parentNode) old.parentNode.removeChild(old);
      elm.classList.remove('heroring'); elm.classList.remove('decod');
      return;
    }
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var svg = buildDecoSvg(ringTint(h.ring), true);
    if (!svg) return;
    elm.classList.add('heroring');
    elm.classList.add('decod');
    elm.classList.remove('admring');
    elm.appendChild(svg);
  }

  function paintProfileDeco(tries) {
    var av = document.getElementById('pbAv');
    if (!av || !state.me) { if (tries > 0) setTimeout(function () { paintProfileDeco(tries - 1); }, 500); return; }
    if (!RINGS.length) { try { ringsLoad(); } catch (e3) {} }
    paintHeroRing(av, state.me.id, true);
    var want = (state.me.hero_ring || '').trim();
    if (want && !av.querySelector('.decoSvg') && tries > 0) setTimeout(function () { paintProfileDeco(tries - 1); }, 500);
  }

  function repaintRings() {
    var els = document.querySelectorAll('[data-hero-uid]');
    for (var i = 0; i < els.length; i++) paintHeroRing(els[i], els[i].getAttribute('data-hero-uid'));
  }

  function heroPanel() {
    var old = document.getElementById('heroPanel');
    if (old && old.parentElement) old.parentElement.removeChild(old);
    var ov = el('div'); ov.id = 'heroPanel';
    var bx = el('div', 'adbox');
    var me = state.me || {};
    var h = heroMine() || {};
    var en = pbEn();
    bx.appendChild(el('div', 'adt', en ? 'Hero' : 'هيرو'));
    bx.appendChild(el('div', 'adp', h.admin
      ? (en ? 'Admin: permanent hero' : 'أدمن: هيرو دائم على الموقع.')
      : (h.hero
        ? ((en ? 'You are a hero until ' : 'انت هيرو لحد ') + new Date(h.until).toLocaleDateString('ar-EG'))
        : (en ? 'You are not a hero yet.' : 'انت مش هيرو دلوقتي.'))));
    if (h.hero) {
      var gal = el('div', 'decoGal');
      var noneSw = el('button', 'decoSw decoNone' + (!h.ring ? ' on' : ''));
      noneSw.type = 'button';
      noneSw.title = 'بدون إطار';
      noneSw.textContent = 'بدون';
      noneSw.addEventListener('click', async function () {
        var r = await sb.rpc('hero_set_ring', { p_ring: '' });
        if (r && !r.error) { h.ring = ''; HERO.info[String(me.id)] = h; if (state.me) state.me.hero_ring = ''; heroPanel(); try { pbPaint(); } catch (e) {} try { repaintRings(); } catch (e2) {} }
        else if (r && r.error) modFlash(r.error.message);
      });
      gal.appendChild(noneSw);
      (RINGS.length ? RINGS : []).forEach(function (dg) {
        var sw = el('button', 'decoSw' + (dg.id === h.ring ? ' on' : ''));
        sw.type = 'button';
        sw.title = dg.name;
        var swsvg = buildDecoSvg(dg, false);
        if (swsvg) sw.appendChild(swsvg);
        sw.addEventListener('click', async function () {
          var r = await sb.rpc('hero_set_ring', { p_ring: dg.id });
          if (r && !r.error) { h.ring = dg.id; HERO.info[String(me.id)] = h; if (state.me) state.me.hero_ring = dg.id; heroPanel(); try { pbPaint(); } catch (e) {} try { repaintRings(); } catch (e2) {} }
          else if (r && r.error) modFlash(r.error.message);
        });
        gal.appendChild(sw);
      });
      bx.appendChild(gal);
    }
    if (me.is_admin) {
      var row = el('div', 'heroRow');
      var inp = document.createElement('input');
      inp.id = 'heroId';
      inp.placeholder = en ? 'Account ID to gift' : 'ID الحساب اللي تهديه';
      row.appendChild(inp);
      var b1 = el('button', 'btn', en ? 'Gift 30 days' : 'اهديه 30 يوم');
      b1.type = 'button';
      b1.addEventListener('click', async function () {
        var id = (inp.value || '').trim();
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) { modFlash(en ? 'That is not an account ID' : 'ده مش ID حساب'); return; }
        var r = await sb.rpc('hero_grant', { p_user: id, p_days: 30 });
        modFlash(r && r.error ? r.error.message : (en ? 'Hero granted for 30 days' : 'الهيرو اتفعّل 30 يوم'));
      });
      row.appendChild(b1);
      bx.appendChild(row);
      var b2 = el('button', 'btn primary', en ? 'Make me a hero for 30 days' : 'فعّل لي هيرو 30 يوم');
      b2.type = 'button';
      b2.addEventListener('click', async function () {
        var r = await sb.rpc('hero_grant', { p_user: me.id, p_days: 30 });
        if (r && r.error) { modFlash(r.error.message); return; }
        try { await loadMe(); } catch (e) {}
        HERO.info[String(me.id)] = { until: (state.me && state.me.hero_until) || null, ring: (state.me && state.me.hero_ring) || '', hero: true, supporter: !!(state.me && state.me.supporter) };
        modFlash(en ? 'Hero activated for 30 days' : 'الهيرو اتفعّل 30 يوم');
        heroPanel(); try { pbPaint(); } catch (e) {}
      });
      bx.appendChild(b2);
    } else {
      bx.appendChild(el('div', 'pnote', en ? 'Payment is not live yet. An admin activates hero for now.' : 'الدفع لسه مش متاح. الأدمن بيفعّل الهيرو دلوقتي.'));
    }
    var close = el('button', 'btn', en ? 'Close' : 'تمام');
    close.type = 'button';
    close.addEventListener('click', function () { if (ov.parentElement) ov.parentElement.removeChild(ov); });
    bx.appendChild(close);
    ov.appendChild(bx);
    document.body.appendChild(ov);
  }

  function modOverlay(id, title, body, actions) {
    var old = document.getElementById(id);
    if (old && old.parentElement) old.parentElement.removeChild(old);
    var ov = el('div'); ov.id = id;
    var bx = el('div', 'adbox');
    bx.appendChild(el('div', 'adt', title));
    bx.appendChild(el('div', 'adp', body));
    var row = el('div', 'adacts');
    (actions || []).forEach(function (a) {
      var b = el('button', a.pri ? 'btn primary' : 'btn', a.label);
      b.type = 'button';
      b.addEventListener('click', function () {
        if (ov.parentElement) ov.parentElement.removeChild(ov);
        if (a.fn) a.fn();
      });
      row.appendChild(b);
    });
    bx.appendChild(row);
    ov.appendChild(bx);
    document.body.appendChild(ov);
    return ov;
  }

  function modNotice(act, sev) {
    var en = pbEn();
    var t = act === 'ban' ? (en ? 'Banned' : 'اتمنعت') : act === 'timeout' ? (en ? 'Timed out' : 'وقف مؤقت') : (en ? 'Warning' : 'تحذير');
    var b;
    if (act === 'ban') b = en ? 'This post broke the rules, so it was removed and posting is paused.' : 'الرسالة دي خالفت القواعد فاتشالت، واتمنعت من الكتابة مؤقتًا.';
    else if (act === 'timeout') b = en ? 'This message broke the rules again. Posting is paused for a short while.' : 'الرسالة دي خالفت القواعد تاني، فالكتابة اتوقفت مؤقتًا شوية.';
    else b = en ? 'This message contains words that are not allowed here. Repeat it and posting gets paused.' : 'الرسالة دي فيها كلام ممنوع هنا. لو اتكررت، الكتابة هتتوقف مؤقتًا.';
    modOverlay('modNote', t, b, [{ label: en ? 'OK' : 'تمام', pri: true }]);
  }

  async function modAfterSend(text, roomId, msgId) {
    if (!sb || !state.session) return;
    if (state.me && state.me.is_admin) return;
    var sc = modScan(text);
    if (!sc.sev) return;
    try {
      var r = await sb.rpc('mod_strike', {
        p_room: roomId || null,
        p_msg: msgId || null,
        p_sev: sc.sev,
        p_reason: sc.sev >= 2 ? 'كلام ممنوع (تحريض أو إهانة قوية)' : 'إهانة',
        p_snippet: String(text || '').slice(0, 300)
      });
      if (r && r.error) return;
      var act = (r && r.data) || 'warn';
      if (act === 'ban') {
        if (roomId && msgId) {
          ROOM.msgs = ROOM.msgs.filter(function (x) { return String(x.id) !== String(msgId); });
          try { rrChatRebuild(); } catch (e1) {}
        } else if (!roomId) {
          try { await dmLoad(); } catch (e2) {}
        }
      }
      modNotice(act, sc.sev);
    } catch (e) {}
  }

  async function modImageCheck(storyId) {
    if (!sb || !state.session || !storyId) return null;
    if (state.me && state.me.is_admin) return null;
    try {
      var r = await sb.functions.invoke('mod-image', { body: { story_id: storyId } });
      var d = r && r.data;
      if (!d || d.error) return null;
      if (d.banned) {
        try { await storiesLoad(); storiesRender(); } catch (e) {}
        modNotice('ban', 2);
      }
      return d;
    } catch (e) { return null; }
  }

  function rrChatRebuild() {
    var cm = document.getElementById('rrChatMsgs');
    if (cm) { cm.innerHTML = ''; cm.setAttribute('data-count', '0'); }
    try { roomPageRender(); } catch (e) {}
  }

  function modFlash(txt) {
    try {
      var cm = document.getElementById('rrChatMsgs');
      if (!cm) return;
      var n = el('div', 'pnote modflash', txt);
      cm.appendChild(n);
      cm.scrollTop = cm.scrollHeight;
      setTimeout(function () { if (n.parentElement) n.parentElement.removeChild(n); }, 3200);
    } catch (e) {}
  }

  async function modDelMsg(id) {
    if (!sb || !state.session) return;
    try {
      var r = await sb.from('room_messages').delete().eq('id', id).select('id');
      if (r.error) { modFlash((pbEn() ? 'Could not delete: ' : 'مش عارف أحذف: ') + r.error.message); return; }
      if (!r.data || !r.data.length) { modFlash(pbEn() ? 'Not allowed to delete this message' : 'مش مسموح لك تحذف الرسالة دي'); return; }
      ROOM.msgs = ROOM.msgs.filter(function (x) { return String(x.id) !== String(id); });
      rrChatRebuild();
      modFlash(pbEn() ? 'Message deleted' : 'الرسالة اتحذفت');
    } catch (e) { modFlash(String(e)); }
  }

  async function modReport(m) {
    if (!sb || !state.session) return;
    try {
      var r = await sb.from('reports').insert({
        reporter: state.session.user.id,
        target_user: m.user_id,
        room_id: ROOM.open,
        message_id: m.id,
        kind: 'room_msg',
        snippet: String(m.body || '').slice(0, 400)
      });
      if (r.error) { modFlash((pbEn() ? 'Report failed: ' : 'البلاغ مطلعش: ') + r.error.message); return; }
      modFlash(pbEn() ? 'Report sent to the admin' : 'البلاغ وصل للأدمن');
    } catch (e) { modFlash(String(e)); }
  }

  function roomUnsubscribe() {
    if (ROOM.chan) { try { sb.removeChannel(ROOM.chan); } catch (e) {} ROOM.chan = null; }
  }

  function roomSubscribe() {
    roomUnsubscribe();
    if (!ROOM.open || !sb) return;
    var rid = ROOM.open;
    ROOM.chan = sb.channel('room-' + rid)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_messages', filter: 'room_id=eq.' + rid }, function (payload) {
        var m = payload.new;
        if (!m || m.room_id !== rid) return;
        for (var i = 0; i < ROOM.msgs.length; i++) if (ROOM.msgs[i].id === m.id) return;
        ROOM.msgs.push(m);
        if (!ROOM.names[m.user_id]) {
          sb.from('profiles_public').select('id,display_name,avatar_url').eq('id', m.user_id).then(function (p) {
            if (p.data && p.data[0]) { ROOM.names[m.user_id] = p.data[0]; roomsRender(); }
          });
        }
        roomsRender();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: 'room_id=eq.' + rid }, function () {
        roomsMembers().then(function () {
          try { roomsRender(); } catch (e) {}
          try { roomPageRender(); } catch (e) {}
        });
        rrRefreshRoom(rid);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: 'id=eq.' + rid }, function (payload) {
        rrApplyRoom(payload.new);
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'room_messages' }, function (payload) {
        var old = payload.old || {};
        if (!old.id) return;
        var before = ROOM.msgs.length;
        ROOM.msgs = ROOM.msgs.filter(function (x) { return String(x.id) !== String(old.id); });
        if (ROOM.msgs.length !== before) { try { rrChatRebuild(); } catch (e) {} }
      })
      .subscribe();
  }

  function rrApplyRoom(nr) {
    if (!nr || nr.id == null) return;
    for (var i = 0; i < ROOM.list.length; i++) {
      if (String(ROOM.list[i].id) === String(nr.id)) {
        ROOM.list[i].owner_id = nr.owner_id;
        if (typeof nr.title === 'string') ROOM.list[i].title = nr.title;
        if (nr.kind) ROOM.list[i].kind = nr.kind;
        if (nr.language) ROOM.list[i].language = nr.language;
      }
    }
    if (ROOM.openRoom && String(ROOM.openRoom.id) === String(nr.id)) {
      ROOM.openRoom.owner_id = nr.owner_id;
      if (typeof nr.title === 'string') ROOM.openRoom.title = nr.title;
      if (nr.kind) ROOM.openRoom.kind = nr.kind;
      if (nr.language) ROOM.openRoom.language = nr.language;
    }
    try { roomPageRender(); } catch (e) {}
    try { roomsRender(); } catch (e) {}
    try { rrInfoRender(rrPresenceIds()); } catch (e) {}
  }

  async function rrRefreshRoom(rid) {
    try {
      var r = await sb.from('rooms_public')
        .select('id,owner_id,title,language,level,capacity,kind,created_at,members,owner_name,closed_at')
        .eq('id', rid).maybeSingle();
      if (r.data) rrApplyRoom(r.data);
    } catch (e) {}
  }

  function roomRender() {
    var box = roomPane();
    if (!box) return;
    var uid = state.session.user.id;
    var room = null;
    for (var i = 0; i < ROOM.list.length; i++) if (ROOM.list[i].id === ROOM.open) room = ROOM.list[i];
    box.innerHTML = '';
    var head = el('div', 'dmhead');
    var back = el('button', 'btn-s', 'رجوع');
    back.type = 'button';
    back.id = 'roomBack';
    back.addEventListener('click', function () {
      vStop();
      ROOM.open = null; ROOM.msgs = []; roomUnsubscribe(); roomsLoad();
    });
    head.appendChild(back);
    var t = el('div', 'nm', roomLabel(room));
    head.appendChild(t);
    var lv = el('button', 'btn-s', 'خروج');
    lv.type = 'button';
    lv.id = 'roomLeave';
    lv.addEventListener('click', async function () {
      lv.disabled = true;
      await vStop();
      await sb.from('room_members').update({ last_seen: new Date(0).toISOString() }).eq('room_id', ROOM.open).eq('user_id', uid);
      ROOM.open = null; ROOM.msgs = []; roomUnsubscribe(); roomsLoad();
    });
    head.appendChild(lv);
    box.appendChild(head);
    if (room) box.appendChild(el('div', 'rmeta', [(room.kind === 'voice' ? rrTr('صوتية') : rrTr('نصية')), roomLangDisplay(room.language), rrTr(roomLevelLabel(room.level)), room.members + '/' + room.capacity].join(' · ')));
    if (room && room.kind === 'voice') box.appendChild(voicePanel());

    var msgs = el('div', 'dmmsgs');
    msgs.id = 'roomMsgs';
    if (!ROOM.msgs.length) msgs.appendChild(roomNote('لسه مفيش كلام. ابدأ انت.'));
    ROOM.msgs.forEach(function (m) {
      var p = roomWho(m.user_id);
      var b = el('div', 'dmb ' + (m.user_id === uid ? 'me' : 'them'));
      if (m.user_id !== uid) b.appendChild(el('div', 'rmeta', p.display_name || 'عضو'));
      b.appendChild(document.createTextNode(m.body));
      b.appendChild(el('time', null, fmtTime(m.created_at)));
      msgs.appendChild(b);
    });
    box.appendChild(msgs);

    var comp = el('div', 'dmcompose');
    var ta = document.createElement('textarea');
    ta.id = 'roomInput'; ta.rows = 1; ta.placeholder = 'اكتب رسالة للغرفة…'; ta.maxLength = 2000;
    var send = el('button', null, 'ابعت');
    send.type = 'button'; send.id = 'roomSend';
    var doSend = async function () {
      var v = (ta.value || '').trim();
      if (!v) return;
      send.disabled = true;
      var res = await roomSend(v);
      send.disabled = false;
      if (res.error) { ta.value = v; setStatus(q('#roomStatus2'), res.error, 'no'); return; }
      ta.value = '';
      ta.focus();
    };
    send.addEventListener('click', doSend);
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); }
    });
    comp.appendChild(ta); comp.appendChild(send);
    box.appendChild(comp);
    var st2 = el('div', 'status');
    st2.id = 'roomStatus2';
    box.appendChild(st2);
    roomFillNames();
    vMaybeStart();
    setTimeout(function () { var m = document.getElementById('roomMsgs'); if (m) m.scrollTop = m.scrollHeight; }, 30);
  }

  async function roomSend(text) {
    if (!ROOM.open || !state.session) return { error: 'مش متاح' };
    var uid = state.session.user.id;
    var r = await sb.from('room_messages')
      .insert({ room_id: ROOM.open, user_id: uid, body: text })
      .select('id,room_id,user_id,body,created_at');
    if (r.error) {
      var bmsg = '';
      try { bmsg = await admBanMsg(); } catch (e) {}
      return { error: bmsg || r.error.message };
    }
    var row = r.data && r.data[0];
    if (row) {
      var seen = false;
      for (var i = 0; i < ROOM.msgs.length; i++) if (ROOM.msgs[i].id === row.id) seen = true;
      if (!seen) { ROOM.msgs.push(row); roomsRender(); }
    }
    try { modAfterSend(text, ROOM.open, row && row.id); } catch (e) {}
    return {};
  }

  function roomName(r) {
    return (r && r.title) ? String(r.title).trim() : '';
  }

  function roomLabel(r) {
    var t = roomName(r);
    if (t) return t;
    var lg = (r && r.language) ? String(r.language) : '';
    var lv = (r && r.level) ? String(r.level) : '';
    var out = [lg, lv].filter(Boolean).join(' · ');
    return out || ('#' + ((r && r.id) ? r.id : ''));
  }

  async function roomCreate(title, lang, level, cap, kind, lang2) {
    if (!state.session) return { error: 'ادخل بحسابك الأول' };
    var uid = state.session.user.id;
    var tt = (title || '').trim();
    var l1 = (lang || '').trim();
    var l2 = (lang2 || '').trim();
    if (l2 && l2 === l1) l2 = '';
    var langVal = l2 ? (l1 + ' + ' + l2) : l1;
    var r = await sb.from('rooms')
      .insert({ owner_id: uid, title: tt, language: langVal, level: level, capacity: Number(cap), kind: kind === 'voice' ? 'voice' : 'text' })
      .select('id');
    if (r.error) {
      var em = (r.error.message || '') + ' ' + (r.error.details || '');
      if (/one_open_room_only/.test(em) || r.error.code === '23505') {
        return { error: 'عندك غرفة مفتوحة بالفعل. لازم تنقل ملكيتها أو تقفلها قبل ما تعمل غرفة جديدة.' };
      }
      return { error: r.error.message };
    }
    var id = r.data && r.data[0] && r.data[0].id;
    if (!id) return { error: 'الغرفة ماتعملتش، جرّب تاني.' };
    ROOM.form = false;
    var ins = await sb.from('room_members').insert({ room_id: id, user_id: uid });
    if (!ins.error) ROOM.mine[id] = true;
    await roomsLoad();
    roomsRender();
    openRoomTab(id);
    return {};
  }

  /* ---------------- voice rooms (stage 3d) ---------------- */
  var ICE = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
  ];
  var V = { room: null, local: null, pcs: {}, streams: {}, vstreams: {}, vkind: {}, peers: [], sig: null, hb: null, tick: null, muted: false, ctx: null, level: {}, speak: {}, warned: false, err: '', iceq: {}, cam: null, camOn: false, share: null, shareOn: false, camErr: '', startAt: 0 };

  function vFirstTime() {
    try { return !localStorage.getItem('dg_voice_warned'); } catch (e) { return true; }
  }

  async function vStart(roomId) {
    if (!state.session || V.room === roomId) return;
    await vStop();
    V.room = roomId; V.err = ''; V.speak = {}; V.muted = false; V.needAllow = false;
    V.startAt = Date.now();
    if (vFirstTime()) { V.needAllow = true; roomsRender(); return; }
    await vGo();
  }

  async function vGo() {
    if (!V.room) return;
    if (rrMyRole() === 'guest') { V.err = 'انت GUEST في الغرفة — المايك للمشرفين والأعضاء بس.'; roomPageRender(); return; }
    var rid = V.room;
    var gen = (V.gen = (V.gen || 0) + 1);
    V.needAllow = false;
    V.err = '';
    var got = null;
    try {
      got = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: !!RR.magic }, video: false });
    } catch (e) {
      got = null;
      V.err = 'المتصفح مش سامح بالمايك. اسمح بالمايك من إعدادات الموقع وجرب تاني. دلوقتي تقدر تسمع بس.';
    }
    if (gen !== V.gen || V.room !== rid) {
      if (got) { try { got.getTracks().forEach(function (t) { t.stop(); }); } catch (e2) {} }
      return;
    }
    V.local = got;
    if (V.local) { try { localStorage.setItem('dg_voice_warned', '1'); } catch (e) {} }
    if (V.local) vLevel(state.session.user.id, V.local);
    if (!V.startAt) V.startAt = Date.now();
    await vPublish();
    await vLoadPeers();
    vSubscribe();
    V.hb = setInterval(vHeartbeat, 10000);
    V.tick = setInterval(vTick, 700);
    roomsRender();
  }

  async function vStop() {
    V.gen = (V.gen || 0) + 1;
    if (V.hb) { clearInterval(V.hb); V.hb = null; }
    if (V.tick) { clearInterval(V.tick); V.tick = null; }
    vUnsubscribe();
    Object.keys(V.pcs).forEach(function (k) { try { V.pcs[k].close(); } catch (e) {} });
    V.pcs = {}; V.streams = {}; V.peers = []; V.level = {}; V.speak = {}; V.iceq = {};
    if (V.local) { V.local.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); V.local = null; }
    if (V.cam) { V.cam.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); V.cam = null; }
    if (V.share) { V.share.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); V.share = null; }
    V.camOn = false; V.shareOn = false; V.vstreams = {}; V.startAt = 0; V.camErr = '';
    if (RR.vidFor) RR.vidFor = null;
    if (V.ctx) { try { V.ctx.close(); } catch (e) {} V.ctx = null; }
    var room = V.room; V.room = null;
    if (room && state.session) {
      try { await sb.from('room_voice').delete().eq('room_id', room).eq('user_id', state.session.user.id); } catch (e) {}
    }
    var box = document.getElementById('voiceAudio');
    if (box) box.innerHTML = '';
  }

  async function vPublish() {
    if (!V.room || !state.session) return;
    try {
      await sb.from('room_voice').upsert({
        room_id: V.room, user_id: state.session.user.id, muted: V.muted, last_seen: new Date().toISOString()
      });
    } catch (e) {}
  }
  function vHeartbeat() { vPublish(); }

  async function vLoadPeers() {
    if (!V.room || !state.session) return;
    var r = await sb.from('room_voice').select('user_id,muted,last_seen').eq('room_id', V.room);
    var me = state.session.user.id;
    var fresh = [];
    ((r.data) || []).forEach(function (p) {
      if (p.user_id === me) return;
      if (Date.now() - Date.parse(p.last_seen || 0) > 45000) return;
      fresh.push(p);
    });
    V.peers = fresh;
    fresh.forEach(function (p) { if (!V.pcs[p.user_id] && me < p.user_id) vOffer(p.user_id); });
    var miss = fresh.map(function (p) { return p.user_id; }).filter(function (id) { return !ROOM.names[id] && !ROOM.pending[id]; });
    if (miss.length) {
      miss.forEach(function (k) { ROOM.pending[k] = true; });
      sb.from('profiles_public').select('id,display_name,avatar_url').in('id', miss).then(function (p) {
        ((p.data) || []).forEach(function (x) { ROOM.names[x.id] = x; });
        miss.forEach(function (k) { delete ROOM.pending[k]; });
        roomsRender();
      });
    }
  }

  function vUnsubscribe() {
    if (V.sig) { try { sb.removeChannel(V.sig); } catch (e) {} V.sig = null; }
  }

  function vSubscribe() {
    vUnsubscribe();
    if (!V.room || !sb) return;
    var rid = V.room;
    V.sig = sb.channel('voice-' + rid + '-' + Math.random().toString(36).slice(2, 8))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_signals', filter: 'room_id=eq.' + rid }, function (p) { vOnSignal(p.new); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_voice', filter: 'room_id=eq.' + rid }, function () { vLoadPeers().then(function () { roomsRender(); }); })
      .subscribe();
  }

  async function vSend(kind, target, payload) {
    if (!V.room || !state.session) return;
    try {
      await sb.from('room_signals').insert({
        room_id: V.room, sender_id: state.session.user.id, target_id: target || null, kind: kind, payload: payload || {}
      });
    } catch (e) {}
  }

  function vPeer(id) {
    if (V.pcs[id]) return V.pcs[id];
    var pc = new RTCPeerConnection({ iceServers: ICE });
    V.pcs[id] = pc;
    if (V.local) V.local.getTracks().forEach(function (t) { try { pc.addTrack(t, V.local); } catch (e) {} });
    var vtrack = V.shareOn && V.share ? V.share.getVideoTracks()[0] : (V.camOn && V.cam ? V.cam.getVideoTracks()[0] : null);
    if (vtrack) { try { pc.addTrack(vtrack, V.share || V.cam); } catch (e) {} }
    pc.onicecandidate = function (e) { if (e.candidate) vSend('ice', id, { candidate: e.candidate }); };
    pc.ontrack = function (e) {
      if (e.track && e.track.kind === 'video') {
        V.vstreams[id] = e.streams[0];
        if (RR.vidFor === id) RR.vidFor = null;
        roomsRender();
        return;
      }
      V.streams[id] = e.streams[0];
      vAudio(id, e.streams[0]);
      vLevel(id, e.streams[0]);
      roomsRender();
    };
    pc.onconnectionstatechange = function () { roomsRender(); };
    return pc;
  }

  async function vOffer(peerId) {
    var pc = vPeer(peerId);
    if (pc.signalingState !== 'stable') return;
    var o = await pc.createOffer();
    await pc.setLocalDescription(o);
    await vSend('offer', peerId, { sdp: pc.localDescription });
  }

  function vFlushIce(id) {
    var q = V.iceq[id] || [];
    V.iceq[id] = [];
    var pc = V.pcs[id];
    if (!pc) return;
    q.forEach(function (c) { try { pc.addIceCandidate(c); } catch (e) {} });
  }

  async function vOnSignal(sig) {
    if (!sig || sig.room_id !== V.room || !state.session) return;
    var me = state.session.user.id;
    if (sig.sender_id === me) return;
    if (sig.target_id && sig.target_id !== me) return;
    var from = sig.sender_id;
    if (sig.kind === 'offer') {
      var pc = vPeer(from);
      try {
        if (pc.signalingState === 'have-local-offer') await pc.setLocalDescription({ type: 'rollback' });
        await pc.setRemoteDescription(new RTCSessionDescription(sig.payload.sdp));
      } catch (e) { return; }
      vFlushIce(from);
      var a = await pc.createAnswer();
      await pc.setLocalDescription(a);
      await vSend('answer', from, { sdp: pc.localDescription });
      await vLoadPeers();
      roomsRender();
    } else if (sig.kind === 'answer') {
      var pc2 = V.pcs[from];
      if (pc2 && pc2.signalingState === 'have-local-offer') {
        await pc2.setRemoteDescription(new RTCSessionDescription(sig.payload.sdp));
        vFlushIce(from);
        roomsRender();
      }
    } else if (sig.kind === 'ice') {
      var pc3 = vPeer(from);
      if (pc3.remoteDescription && pc3.remoteDescription.type) {
        try { await pc3.addIceCandidate(sig.payload.candidate); } catch (e) {}
      } else {
        if (!V.iceq[from]) V.iceq[from] = [];
        V.iceq[from].push(sig.payload.candidate);
      }
    } else if (sig.kind === 'media') {
      V.vkind[from] = (sig.payload && sig.payload.kind) || 'off';
      if (ROOM.view === 'room') roomPageRender();
    } else if (sig.kind === 'bye') {
      vDrop(from);
      roomsRender();
    }
  }

  function vDrop(id) {
    var pc = V.pcs[id];
    if (pc) { try { pc.close(); } catch (e) {} delete V.pcs[id]; }
    delete V.streams[id];
    delete V.level[id];
    delete V.speak[id];
    var a = document.getElementById('va-' + id);
    if (a) { a.srcObject = null; a.remove(); }
    V.peers = (V.peers || []).filter(function (p) { return p.user_id !== id; });
  }

  function vAudio(id, stream) {
    var box = document.getElementById('voiceAudio');
    if (!box) { box = el('div'); box.id = 'voiceAudio'; box.style.display = 'none'; document.body.appendChild(box); }
    var a = document.getElementById('va-' + id);
    if (!a) { a = document.createElement('audio'); a.id = 'va-' + id; a.autoplay = true; box.appendChild(a); }
    try { a.srcObject = stream; } catch (e) {}
    try { a.volume = rcMuted(id) ? 0 : Math.max(0, Math.min(1, rcVol(id) / 100)); } catch (e) {}
  }

  function vLevel(id, stream) {
    if (V.level[id] || !stream) return;
    try {
      if (!V.ctx) V.ctx = new (window.AudioContext || window.webkitAudioContext)();
      var src = V.ctx.createMediaStreamSource(stream);
      var an = V.ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      V.level[id] = { an: an, buf: new Uint8Array(an.frequencyBinCount) };
    } catch (e) {}
  }

  function vTick() {
    if (!V.room) return;
    var changed = false;
    Object.keys(V.level).forEach(function (k) {
      var L = V.level[k];
      try { L.an.getByteFrequencyData(L.buf); } catch (e) { return; }
      var sum = 0;
      for (var i = 0; i < L.buf.length; i++) sum += L.buf[i];
      var on = (sum / L.buf.length) > 12;
      if (on !== !!V.speak[k]) { V.speak[k] = on; changed = true; }
    });
    if (changed) {
      Object.keys(V.speak).forEach(function (k) {
        var t = document.querySelector('.vtile[data-user="' + k + '"]');
        if (t) t.classList.toggle('speak', !!V.speak[k]);
      });
      if (ROOM.view === 'room') roomPageRender();
    }
    var tm = document.getElementById('rrTimer');
    if (tm && ROOM.enteredAt) tm.textContent = rrFmt(Date.now() - ROOM.enteredAt);
  }

  function vState(id, isMe, row) {
    if (isMe) return V.local ? 'connected' : 'no-mic';
    var pc = V.pcs[id];
    if (!pc) return 'connecting';
    var cs = pc.connectionState;
    if (cs === 'connected') return 'connected';
    if (cs === 'failed' || cs === 'disconnected' || cs === 'closed') return 'failed';
    return 'connecting';
  }

  function voiceTile(id, isMe, row) {
    var t = el('div', 'vtile');
    t.setAttribute('data-user', id);
    var nm = isMe ? 'انت' : ((roomWho(id) || {}).display_name || 'عضو');
    t.appendChild(el('div', 'vnm', nm));
    var st = vState(id, isMe, row);
    var txt = { connected: 'متصل', connecting: 'بيتصل…', failed: 'مش قادر يتصل', 'no-mic': 'من غير مايك' }[st] || '…';
    t.appendChild(el('div', 'vst vst-' + st, txt));
    if (isMe ? V.muted : !!(row && row.muted)) t.appendChild(el('div', 'vmut', 'المايك مكتوم'));
    if (V.speak[id]) t.classList.add('speak');
    return t;
  }

  function voicePanel() {
    var wrap = el('div', 'voice');
    wrap.id = 'voicePanel';
    if (V.needAllow) {
      wrap.appendChild(el('div', 'vwarn', 'دي أول مرة تدخل غرفة صوتية. لما تدوس «شغّل المايك» المتصفح هيسألك تسمح بالمايك، وافق عشان تقدر تتكلم. لو رفضت، هتسمع بس.'));
      var allow = el('button', 'btn primary', 'شغّل المايك');
      allow.type = 'button';
      allow.id = 'voiceAllow';
      allow.addEventListener('click', function () { allow.disabled = true; vGo(); });
      wrap.appendChild(allow);
      return wrap;
    }
    if (V.err) {
      wrap.appendChild(el('div', 'verr', V.err));
      var retry = el('button', 'btn-s', 'جرّب المايك تاني');
      retry.type = 'button';
      retry.id = 'voiceRetry';
      retry.addEventListener('click', function () { retry.disabled = true; vGo(); });
      wrap.appendChild(retry);
    }
    var tiles = el('div', 'vtiles');
    tiles.id = 'voiceTiles';
    tiles.appendChild(voiceTile(state.session.user.id, true, null));
    (V.peers || []).forEach(function (p) { tiles.appendChild(voiceTile(p.user_id, false, p)); });
    wrap.appendChild(tiles);
    var ctl = el('div', 'vctl');
    var mb = el('button', 'btn-s', V.muted ? 'شغّل المايك' : 'اكتم المايك');
    mb.type = 'button';
    mb.id = 'voiceMute';
    if (!V.local) mb.disabled = true;
    mb.addEventListener('click', async function () {
      V.muted = !V.muted;
      if (V.local) V.local.getAudioTracks().forEach(function (t) { t.enabled = !V.muted; });
      await vPublish();
      roomsRender();
    });
    ctl.appendChild(mb);
    wrap.appendChild(ctl);
    return wrap;
  }

  function vMaybeStart() {
    var room = null;
    for (var i = 0; i < ROOM.list.length; i++) if (ROOM.list[i].id === ROOM.open) room = ROOM.list[i];
    if (room) ROOM.openRoom = room;
    else room = ROOM.openRoom;
    if (!room) { if (ROOM.loaded && V.room) vStop(); return; }
    if (room.kind === 'voice') { if (V.room !== room.id) vStart(room.id); }
    else if (V.room) vStop();
  }


  /* ---------------- room page (its own route) ---------------- */
  var RR = { vidFor: null, clock: null, pres: null, presIds: {}, presOk: false };

  function rrStartClock() {
    rrStopClock();
    RR.clock = setInterval(function () {
      var tm = document.getElementById('rrTimer');
      if (!tm || !ROOM.enteredAt) return;
      tm.textContent = rrFmt(Date.now() - ROOM.enteredAt);
    }, 1000);
  }

  function rrStopClock() {
    if (RR.clock) { clearInterval(RR.clock); RR.clock = null; }
  }

  function rrFmt(ms) {
    var t = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60;
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return h ? (p(h) + ':' + p(m) + ':' + p(x)) : (p(m) + ':' + p(x));
  }

  function rrIcon(kind) {
    var d = {
      mic: '<path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>',
      micOff: '<path d="M9 6a3 3 0 0 1 6 0v5"/><path d="M5 11a7 7 0 0 0 11 6"/><path d="M12 18v3"/><path d="M4 3l16 18"/>',
      cam: '<rect x="3" y="7" width="12" height="10" rx="2"/><path d="M15 11l6-3v8l-6-3z"/>',
      share: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>',
      leave: '<path d="M4 14c5-4 11-4 16 0"/><path d="M3 18l1-4 4 1-1 4"/><path d="M21 18l-1-4-4 1 1 4"/>'
    }[kind] || '';
    return '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  }

  /* ---------------- member card + presence ---------------- */
  var RCP = { ov: null, uid: null };
  var RS = { open: false };
  var MUTE = {}, VOL = {}, BLK = {};
  var PRES = {};
  function rcpLoad() {
    try { MUTE = JSON.parse(localStorage.getItem('dg_muted') || '{}') || {}; } catch (e) { MUTE = {}; }
    try { VOL = JSON.parse(localStorage.getItem('dg_vol') || '{}') || {}; } catch (e) { VOL = {}; }
    try { BLK = JSON.parse(localStorage.getItem('dg_blocked') || '{}') || {}; } catch (e) { BLK = {}; }
  }
  function rcpSave() {
    try { localStorage.setItem('dg_muted', JSON.stringify(MUTE)); } catch (e) {}
    try { localStorage.setItem('dg_vol', JSON.stringify(VOL)); } catch (e) {}
    try { localStorage.setItem('dg_blocked', JSON.stringify(BLK)); } catch (e) {}
  }
  function rcMuted(id) { return !!MUTE[id]; }
  function rcChatReset() {
    var cm = document.getElementById('rrChatMsgs');
    if (cm) { cm.innerHTML = ''; cm.setAttribute('data-count', '0'); }
  }
  function rcBlocked(id) { return !!BLK[id]; }
  function rcVol(id) { var v = VOL[id]; return (v === undefined || v === null) ? 100 : v; }
  function rcApplyAudio(id) {
    var a = document.getElementById('va-' + id);
    if (!a) return;
    try { a.volume = rcMuted(id) ? 0 : Math.max(0, Math.min(1, rcVol(id) / 100)); } catch (e) {}
  }
  function rcShortId(id) { return String(id || '').replace(/-/g, '').slice(0, 10).toUpperCase(); }

  function rrRoom() {
    var r = ROOM.openRoom || null;
    if (!r) { for (var i = 0; i < ROOM.list.length; i++) if (String(ROOM.list[i].id) === String(ROOM.open)) r = ROOM.list[i]; }
    return r || null;
  }
  async function rrLoadRoles(rid) {
    if (!sb || !rid) return false;
    try {
      var r = await sb.from('room_members').select('user_id,role').eq('room_id', rid);
      if (r.error) return false;
      var m = {};
      ((r.data) || []).forEach(function (x) { m[x.user_id] = x.role || 'member'; });
      ROOM.roles[rid] = m;
      ROOM.roleMap = m;
      var mems = ROOM.members[rid] || [];
      for (var i = 0; i < mems.length; i++) { if (m[mems[i].user_id]) mems[i].role = m[mems[i].user_id]; }
      return Object.keys(m).length > 0;
    } catch (e) { return false; }
  }

  var RRL = {}, RRLN = {};
  function rrEnsureRoles(rid) {
    if (!rid || RRL[rid]) return;
    var tries = RRLN[rid] || 0;
    if (tries >= 3) return;
    RRL[rid] = true;
    rrLoadRoles(rid).then(function (ok) {
      RRL[rid] = false;
      if (ok) {
        RRLN[rid] = 0;
        try { roomPageRender(); } catch (e) {}
      } else {
        RRLN[rid] = tries + 1;
        setTimeout(function () { try { rrEnsureRoles(rid); } catch (e) {} }, 1200);
      }
    });
  }
  function rrRolesNow(rid) {
    if (!rid) return;
    RRLN[rid] = 0;
    rrLoadRoles(rid).then(function () { try { roomPageRender(); } catch (e) {} });
  }
  try { window.DG_DEBUG = function () { return { sb: !!sb, sess: !!(state.session && state.session.user), open: ROOM.open, view: ROOM.view, roleMap: ROOM.roleMap, roles: ROOM.roles, members: ROOM.members }; }; } catch (e) {}

  var FABDOCK = null;
  function rrFabDock(where) {
    try {
      var ids = ['circleBtn', 'admFab'];
      var host = null;
      if (where === 'room') host = document.querySelector('#pageRoom .rrbar');
      else if (where) host = document.querySelector('#profBar .pbin');
      if (!host) {
        if (FABDOCK && FABDOCK.parentElement) FABDOCK.parentElement.removeChild(FABDOCK);
        ids.forEach(function (id) { var b = document.getElementById(id); if (b && b.parentElement !== document.body) document.body.appendChild(b); });
        return;
      }
      if (!FABDOCK) { FABDOCK = el('div'); FABDOCK.id = 'fabDock'; }
      ids.forEach(function (id) { var b = document.getElementById(id); if (b && b.parentElement !== FABDOCK) FABDOCK.appendChild(b); });
      if (FABDOCK.parentElement !== host) host.appendChild(FABDOCK);
    } catch (e) {}
  }

  function rrRole(uid) {
    var r = rrRoom();
    if (r && uid && r.owner_id && String(r.owner_id) === String(uid)) return 'owner';
    var rl = (r && ROOM.roles[r.id]) || ROOM.roleMap || null;
    if (rl && uid && rl[uid]) {
      var v0 = rl[uid];
      if (v0 === 'owner') return 'owner';
      if (v0 === 'cohost' || v0 === 'moderator' || v0 === 'admin') return 'moderator';
      if (v0 === 'guest') return 'guest';
    }
    var mems = (r && ROOM.members[r.id]) || [];
    var v = 'member';
    for (var i = 0; i < mems.length; i++) if (String(mems[i].user_id) === String(uid)) v = mems[i].role || 'member';
    if (v === 'owner') return 'owner';
    if (v === 'cohost' || v === 'moderator' || v === 'admin') return 'moderator';
    if (v === 'guest') return 'guest';
    return 'member';
  }
  function rrMyRole() { return state.session ? rrRole(state.session.user.id) : 'member'; }
  function rrRoleTag(uid) {
    var r = rrRole(uid);
    if (r === 'owner') return { t: 'OWNER', c: '' };
    if (r === 'moderator') return { t: 'MODERATOR', c: ' mod' };
    if (r === 'guest') return { t: 'GUEST', c: ' guest' };
    return null;
  }
  function rrKickedOut() {
    if (document.getElementById('rrKickOv')) return;
    var ov = el('div', 'rrkickov'); ov.id = 'rrKickOv';
    var bx = el('div', 'rrkickbox');
    bx.appendChild(el('div', 'rrkickt', 'the owner has kicked you'));
    bx.appendChild(el('div', 'rrkicks', 'المالك طردك من الغرفة'));
    var ok = el('button', 'btn primary', 'اطلع برا الغرفة');
    ok.type = 'button'; ok.id = 'rrKickOk';
    ok.addEventListener('click', function () {
      if (ov.parentNode) ov.parentNode.removeChild(ov);
      try { roomPageLeave(); } catch (e) { location.hash = '#/rooms'; }
    });
    bx.appendChild(ok);
    ov.appendChild(bx);
    document.body.appendChild(ov);
  }

  function rrKicksKey() { return 'dg_kicks_' + String(ROOM.open || ''); }
  function rrKicksGet() { try { return JSON.parse(localStorage.getItem(rrKicksKey()) || '[]'); } catch (e) { return []; } }
  function rrKicksAdd(uid, name) {
    try {
      var a = rrKicksGet();
      a.unshift({ id: uid, name: name || '', at: Date.now() });
      localStorage.setItem(rrKicksKey(), JSON.stringify(a.slice(0, 50)));
    } catch (e) {}
  }

  var RAP = { open: false, view: '', note: '' };
  var RAP_APPS = [
    { k: 'yt', ic: '\u25b6', n: 'يوتيوب' },
    { k: 'sp', ic: '\u266b', n: 'سبوتيفاي' },
    { k: 'screen', ic: '\u2934', n: 'مشاركة الشاشة' },
    { k: 'wb', ic: '\u25ad', n: 'سبورة' },
    { k: 'doc', ic: '\u25a4', n: 'مستند' },
    { k: 'stream', ic: '\ud83c\udfac', n: 'بث' },
    { k: 'game', ic: '\ud83c\udfae', n: 'لعبة فيديو' },
    { k: 'party', ic: '\ud83e\udde9', n: 'ألعاب جماعية' },
    { k: 'watch', ic: '\ud83d\udcfa', n: 'مشاهدة مع بعض' }
  ];
  var RAP_TOOLS = [
    { k: 'magicmic', ic: '\ud83c\udf99', n: 'مايك ذكي' },
    { k: 'magiccam', ic: '\u2728', n: 'كاميرا ذكية' },
    { k: 'ip', ic: '\ud83d\udee1', n: 'حماية IP' },
    { k: 'mods', ic: '\ud83d\udc64', n: 'قايمة المشرفين' },
    { k: 'block', ic: '\ud83d\udeab', n: 'قايمة المحظورين' },
    { k: 'kicks', ic: '\ud83d\udc5f', n: 'قايمة المطرودين' }
  ];
  var WB = { ch: null, ov: null, cv: null, ctx: null, on: false, color: '#ff8a3d', last: null, hist: [] };
  function wbClose() {
    if (WB.ov && WB.ov.parentNode) WB.ov.parentNode.removeChild(WB.ov);
    WB.ov = null; WB.cv = null; WB.ctx = null; WB.on = false; WB.last = null;
  }
  function wbLeave() {
    wbClose();
    if (WB.ch) { try { sb.removeChannel(WB.ch); } catch (e) {} WB.ch = null; }
    WB.hist = [];
  }
  function wbJoin() {
    if (!sb || !ROOM.open || WB.ch) return;
    try {
      WB.ch = sb.channel('wb-' + ROOM.open, { config: { broadcast: { self: false } } });
      WB.ch.on('broadcast', { event: 'draw' }, function (m) {
        if (!m || !m.payload) return;
        var p2 = m.payload;
        if (p2.clr) { WB.hist = []; if (WB.ctx) { try { WB.ctx.clearRect(0, 0, WB.cv.width, WB.cv.height); } catch (e) {} } return; }
        if (!WB.on) { try { wbOpen(); } catch (e) {} }
        if (WB.ctx) wbPaint(p2);
        WB.hist.push(p2); if (WB.hist.length > 3000) WB.hist.shift();
      });
      WB.ch.on('broadcast', { event: 'hello' }, function () {
        if (!WB.hist.length || !WB.ch) return;
        try { WB.ch.send({ type: 'broadcast', event: 'hist', payload: { segs: WB.hist.slice(-800) } }); } catch (e) {}
      });
      WB.ch.on('broadcast', { event: 'hist' }, function (m) {
        var segs = (m && m.payload && m.payload.segs) || [];
        if (!segs.length) return;
        if (!WB.on) { try { wbOpen(); } catch (e) {} }
        segs.forEach(function (s2) { if (WB.ctx) wbPaint(s2); });
        WB.hist = segs.slice();
      });
      WB.ch.subscribe();
    } catch (e) { WB.ch = null; }
  }
  function wbPaint(seg) {
    var c = WB.ctx;
    if (!c) return;
    c.strokeStyle = seg.c || '#ff8a3d';
    c.lineWidth = seg.w || 3;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (seg.clr) { c.clearRect(0, 0, WB.cv.width, WB.cv.height); return; }
    c.beginPath();
    c.moveTo(seg.x0 * WB.cv.width, seg.y0 * WB.cv.height);
    c.lineTo(seg.x1 * WB.cv.width, seg.y1 * WB.cv.height);
    c.stroke();
  }
  function wbSend(seg) {
    if (!seg.clr) { WB.hist.push(seg); if (WB.hist.length > 3000) WB.hist.shift(); } else { WB.hist = []; }
    if (!WB.ch) return;
    try { WB.ch.send({ type: 'broadcast', event: 'draw', payload: seg }); } catch (e) {}
  }
  function wbOpen() {
    if (WB.on) return;
    try { rrAppsClose(); } catch (e) {}
    var ov = el('div', 'wbov'); ov.id = 'wbOv';
    var top = el('div', 'wbbar');
    top.appendChild(el('div', 'wbttl', 'السبورة'));
    var cols = ['#ff8a3d', '#ffffff', '#7ee2a8', '#93c5fd', '#fca5a5'];
    cols.forEach(function (c2) {
      var sw = el('button', 'wbsw' + (c2 === WB.color ? ' on' : ''));
      sw.type = 'button';
      sw.style.background = c2;
      sw.addEventListener('click', function () {
        WB.color = c2;
        [].forEach.call(top.querySelectorAll('.wbsw'), function (x) { x.classList.remove('on'); });
        sw.classList.add('on');
      });
      top.appendChild(sw);
    });
    var clr = el('button', 'btn-s', 'امسح الكل');
    clr.type = 'button'; clr.id = 'wbClear';
    clr.addEventListener('click', function () {
      if (WB.ctx) WB.ctx.clearRect(0, 0, WB.cv.width, WB.cv.height);
      wbSend({ clr: 1 });
    });
    top.appendChild(clr);
    var x = el('button', 'wbx', '\u00d7');
    x.type = 'button';
    x.addEventListener('click', wbClose);
    top.appendChild(x);
    ov.appendChild(top);
    var cv = document.createElement('canvas');
    cv.className = 'wbcv'; cv.id = 'wbCanvas';
    ov.appendChild(cv);
    document.body.appendChild(ov);
    WB.ov = ov; WB.cv = cv; WB.ctx = cv.getContext('2d');
    function fit() {
      var r = cv.getBoundingClientRect();
      var img = null;
      try { img = cv.toDataURL(); } catch (e) {}
      cv.width = Math.max(1, Math.round(r.width));
      cv.height = Math.max(1, Math.round(r.height));
      if (img) { var i2 = new Image(); i2.onload = function () { try { WB.ctx.drawImage(i2, 0, 0); } catch (e) {} }; i2.src = img; }
    }
    setTimeout(fit, 30);
    window.addEventListener('resize', fit);
    var down = false;
    function pt(ev) {
      var r = cv.getBoundingClientRect();
      var t = ev.touches ? ev.touches[0] : ev;
      return { x: (t.clientX - r.left) / r.width, y: (t.clientY - r.top) / r.height };
    }
    cv.addEventListener('pointerdown', function (ev) { ev.preventDefault(); down = true; WB.last = pt(ev); cv.setPointerCapture && cv.setPointerCapture(ev.pointerId); });
    cv.addEventListener('pointermove', function (ev) {
      if (!down) return;
      ev.preventDefault();
      var p2 = pt(ev);
      var seg = { x0: WB.last.x, y0: WB.last.y, x1: p2.x, y1: p2.y, c: WB.color, w: 3 };
      wbPaint(seg); wbSend(seg);
      WB.last = p2;
    });
    window.addEventListener('pointerup', function () { down = false; });
    cv.addEventListener('touchstart', function (ev) { ev.preventDefault(); down = true; WB.last = pt(ev); }, { passive: false });
    cv.addEventListener('touchmove', function (ev) {
      ev.preventDefault();
      if (!down) return;
      var p2 = pt(ev);
      var seg = { x0: WB.last.x, y0: WB.last.y, x1: p2.x, y1: p2.y, c: WB.color, w: 3 };
      wbPaint(seg); wbSend(seg);
      WB.last = p2;
    }, { passive: false });
    cv.addEventListener('touchend', function () { down = false; });
    WB.on = true;
    wbJoin();
    if (WB.hist.length) {
      setTimeout(function () {
        if (!WB.ctx) return;
        WB.hist.slice(-800).forEach(function (s2) { wbPaint(s2); });
      }, 120);
    }
    try { if (WB.ch) WB.ch.send({ type: 'broadcast', event: 'hello', payload: {} }); } catch (e) {}
  }

  function rrAppsClose() {
    var o = document.getElementById('rrAppsOv');
    if (o && o.parentNode) o.parentNode.removeChild(o);
    RAP.open = false; RAP.view = ''; RAP.note = '';
  }
  function rrAppsToggle() { if (RAP.open) { rrAppsClose(); return; } RAP.open = true; RAP.view = ''; RAP.note = ''; rrAppsRender(); }
  function rrAppsNote(t) { RAP.note = t; rrAppsRender(); }
  function rrAppsRender() {
    var ov = document.getElementById('rrAppsOv');
    if (!ov) {
      ov = el('div', 'rapov'); ov.id = 'rrAppsOv';
      ov.addEventListener('click', function (e) { if (e.target === ov) rrAppsClose(); });
      document.body.appendChild(ov);
    }
    ov.innerHTML = '';
    var box = el('div', 'rapbox');
    ov.appendChild(box);
    var head = el('div', 'raphead');
    head.appendChild(el('div', 'rapttl', RAP.view === 'mods' ? 'قايمة المشرفين' : RAP.view === 'block' ? 'قايمة المحظورين' : RAP.view === 'kicks' ? 'قايمة المطرودين' : 'التطبيقات والأدوات'));
    var x = el('button', 'rapx', '\u00d7');
    x.type = 'button';
    x.addEventListener('click', rrAppsClose);
    head.appendChild(x);
    box.appendChild(head);
    if (RAP.view) {
      var back = el('button', 'rapback', '\u2190 رجوع');
      back.type = 'button';
      back.addEventListener('click', function () { RAP.view = ''; RAP.note = ''; rrAppsRender(); });
      box.appendChild(back);
      var wrap = el('div', null); wrap.id = 'rapList';
      box.appendChild(wrap);
      rrAppsList(RAP.view, wrap);
      return;
    }
    var g1 = el('div', 'rapgrid');
    RAP_APPS.forEach(function (a) {
      var b = el('button', 'rapt');
      b.type = 'button';
      b.setAttribute('data-app', a.k);
      b.appendChild(el('div', 'rapic', a.ic));
      b.appendChild(el('span', null, a.n));
      b.addEventListener('click', function () { rrAppsAct(a.k); });
      g1.appendChild(b);
    });
    box.appendChild(g1);
    box.appendChild(el('div', 'rapdiv', 'أدوات'));
    var g2 = el('div', 'rapgrid');
    RAP_TOOLS.forEach(function (a) {
      var b = el('button', 'rapt');
      b.type = 'button';
      b.setAttribute('data-tool', a.k);
      var ic = el('div', 'rapic' + (a.k === 'magicmic' && RR.magic ? ' on' : ''), a.ic);
      b.appendChild(ic);
      b.appendChild(el('span', null, a.n));
      b.addEventListener('click', function () { rrAppsAct(a.k); });
      g2.appendChild(b);
    });
    box.appendChild(g2);
    if (RAP.note) box.appendChild(el('div', 'rapempty', RAP.note));
  }
  function rrAppsAct(k) {
    if (k === 'screen') { rrAppsClose(); try { vToggleShare(); } catch (e) {} return; }
    if (k === 'wb') { try { wbOpen(); } catch (e) { RAP.note = 'السبورة مش قادرة تفتح هنا.'; rrAppsRender(); } return; }
    if (k === 'mods' || k === 'block' || k === 'kicks') { RAP.view = k; RAP.note = ''; rrAppsRender(); return; }
    if (k === 'magicmic') {
      RR.magic = !RR.magic;
      try {
        if (V.local) V.local.getAudioTracks().forEach(function (t) {
          try { t.applyConstraints({ echoCancellation: true, noiseSuppression: !!RR.magic, autoGainControl: !!RR.magic }); } catch (e) {}
        });
      } catch (e) {}
      RAP.note = RR.magic ? 'المايك الذكي شغال — بيقلل الضوضاء.' : 'المايك الذكي مقفول.';
      rrAppsRender();
      return;
    }
    if (k === 'magiccam') { RAP.note = 'الكاميرا الذكية لسه مش متاحة — محتاجة معالجة صورة في المتصفح.'; rrAppsRender(); return; }
    if (k === 'ip') { RAP.note = 'حماية IP لسه مش متاحة.'; rrAppsRender(); return; }
    RAP.note = 'ده لسه مكان فاضي — هيتوصل بعدين.';
    rrAppsRender();
  }
  async function rrAppsList(kind, wrap) {
    wrap.appendChild(el('div', 'rapempty', rrTr('بنحمّل…')));
    var rows = [];
    if (kind === 'mods') {
      var r = rrRoom();
      var mems = (r && ROOM.members[r.id]) || [];
      var ids = [];
      if (r && r.owner_id) ids.push(String(r.owner_id));
      mems.forEach(function (m) { if (m.role === 'moderator' || m.role === 'cohost') ids.push(String(m.user_id)); });
      var names = {};
      try {
        if (ids.length) {
          var pr = await sb.from('profiles_public').select('id,display_name').in('id', ids);
          (pr.data || []).forEach(function (x) { names[x.id] = x.display_name; });
        }
      } catch (e) {}
      ids.forEach(function (id) {
        rows.push({ id: id, name: names[id] || ((roomWho(id) || {}).display_name) || 'عضو', tag: (r && String(r.owner_id) === id) ? 'OWNER' : 'MODERATOR' });
      });
      if (!ids.length) wrap.appendChild(el('div', 'rapempty', 'مفيش مشرفين غير مالك الغرفة.'));
    } else if (kind === 'block') {
      Object.keys(BLK || {}).forEach(function (id) {
        rows.push({ id: id, name: ((roomWho(id) || {}).display_name) || rcShortId(id), tag: 'محظور' });
      });
      if (!rows.length) wrap.appendChild(el('div', 'rapempty', 'مفيش حد محظور عندك.'));
    } else {
      rrKicksGet().forEach(function (x) { rows.push({ id: x.id, name: x.name || rcShortId(x.id), tag: rcAgo(new Date(x.at).toISOString()) }); });
      if (!rows.length) wrap.appendChild(el('div', 'rapempty', 'مفيش حد اتطرد من الغرفة دي.'));
    }
    if (!rows.length) return;
    wrap.innerHTML = '';
    rows.forEach(function (row) {
      var line = el('div', 'raprow');
      line.appendChild(el('div', 'rapnm', row.name));
      var tg = el('span', 'rrtag' + (row.tag === 'MODERATOR' ? ' mod' : ' guest'), row.tag);
      line.appendChild(tg);
      if (kind === 'block') {
        var un = el('button', 'rapback', 'شيل');
        un.type = 'button';
        un.addEventListener('click', function () { delete BLK[row.id]; rcpSave(); rcChatReset(); try { roomPageRender(); } catch (e) {} rrAppsRender(); });
        line.appendChild(un);
      }
      wrap.appendChild(line);
    });
  }
  function rcAgo(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var diff = Date.now() - d.getTime();
    if (diff < 60000) return 'دلوقتي';
    if (diff < 3600000) return 'من ' + Math.round(diff / 60000) + ' دقيقة';
    if (diff < 86400000) return 'من ' + Math.round(diff / 3600000) + ' ساعة';
    if (diff < 2592000000) return 'من ' + Math.round(diff / 86400000) + ' يوم';
    return d.toLocaleDateString('ar-EG');
  }
  function rcDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('ar-EG');
  }
  function rcBtn(label, cls, fn) {
    var b = el('button', 'rcact' + (cls ? ' ' + cls : ''), label);
    b.type = 'button';
    b.addEventListener('click', function () { fn(b); });
    return b;
  }
  function rcStat(msg) {
    var st = document.getElementById('rcStat');
    if (st) st.textContent = msg || '';
  }
  function memberCardClose() {
    if (RCP.ov && RCP.ov.parentNode) RCP.ov.parentNode.removeChild(RCP.ov);
    RCP.ov = null;
    RCP.uid = null;
  }
  function rrInfoRender(ids) {
    var box = document.getElementById('rrInfo');
    if (!box) return;
    if (RS.open) { rrRoomSettings(); return; }
    var r = ROOM.openRoom || null;
    if (!r) { for (var i = 0; i < ROOM.list.length; i++) if (String(ROOM.list[i].id) === String(ROOM.open)) r = ROOM.list[i]; }
    r = r || {};
    box.innerHTML = '';
    var head = el('div', 'rctop');
    head.appendChild(el('div', 'rclangico', roomLangIcon(r.language)));
    var hw = el('div', 'rclang');
    hw.appendChild(el('span', 'rclangname', roomLangDisplay(r.language)));
    hw.appendChild(el('span', 'rclevel', roomLevelLabel(r.level)));
    hw.appendChild(el('span', r.kind === 'voice' ? 'rckind' : 'rckind off', r.kind === 'voice' ? '· ' + rrTr('صوتية') : '· ' + rrTr('نصية')));
    head.appendChild(hw);
    if (state.session && r.owner_id === state.session.user.id) {
      var gb2 = el('button', 'rcgear', '⚙');
      gb2.type = 'button';
      gb2.id = 'rrEditRoom';
      gb2.title = 'إعدادات الغرفة';
      gb2.addEventListener('click', function () { RS.open = true; rrInfoRender([]); });
      head.appendChild(gb2);
    }
    box.appendChild(head);
    box.appendChild(el('div', 'rctopic', roomLabel(r)));
    var n = (ids || []).length;
    box.appendChild(el('div', 'rrminfo', I18N.lang === 'en' ? (n + (Number(n) === 1 ? ' person in the room now' : ' people in the room now')) : (n + ' في الغرفة دلوقتي')));

  }
  function rrRoomSettings() {
    var box = document.getElementById('rrInfo');
    if (!box) return;
    var r = ROOM.openRoom || {};
    if (!r.id) { for (var i = 0; i < ROOM.list.length; i++) if (String(ROOM.list[i].id) === String(ROOM.open)) r = ROOM.list[i]; }
    box.innerHTML = '';
    box.appendChild(el('div', 'rrttl', 'تعديل الغرفة'));
    box.appendChild(el('label', null, 'اسم الغرفة'));
    var ti = document.createElement('input');
    ti.type = 'text'; ti.id = 'rsTitle'; ti.maxLength = 60; ti.value = r.title || '';
    box.appendChild(ti);
    box.appendChild(el('label', null, 'اللغة'));
    var lg = document.createElement('select');
    lg.id = 'rsLang';
    LANGS.forEach(function (x) { lg.appendChild(new Option(x, x)); });
    var curL = String(r.language || '').split(/\s*\+\s*/)[0];
    lg.value = LANGS.indexOf(curL) >= 0 ? curL : (LANGS.indexOf('Deutsch') >= 0 ? 'Deutsch' : LANGS[0]);
    box.appendChild(lg);
    box.appendChild(el('label', null, 'المستوى'));
    var lv = document.createElement('select');
    lv.id = 'rsLevel';
    RLEVELS.forEach(function (x) { lv.appendChild(new Option(x[1], x[0])); });
    lv.value = r.level || 'any';
    box.appendChild(lv);
    box.appendChild(el('label', null, 'نوع الغرفة'));
    var kd = document.createElement('select');
    kd.id = 'rsKind';
    kd.appendChild(new Option('نصية بس', 'text'));
    kd.appendChild(new Option('صوتية', 'voice'));
    kd.value = r.kind === 'voice' ? 'voice' : 'text';
    box.appendChild(kd);
    var row = el('div', 'rcacts');
    var sv = el('button', 'rcact pri', 'احفظ');
    sv.type = 'button'; sv.id = 'rsSave';
    var cn = el('button', 'rcact', 'إلغاء');
    cn.type = 'button'; cn.id = 'rsCancel';
    row.appendChild(sv); row.appendChild(cn);
    box.appendChild(row);
    var st = el('div', 'rcstat', '');
    st.id = 'rsStat';
    box.appendChild(st);
    cn.addEventListener('click', function () { RS.open = false; rrInfoRender([]); });
    sv.addEventListener('click', async function () {
      sv.disabled = true;
      st.textContent = 'بنحفظ…';
      var patch = { title: (ti.value || '').trim(), language: lg.value, level: lv.value };
      var rr = await sb.from('rooms').update(patch).eq('id', ROOM.open);
      if (rr.error) { sv.disabled = false; st.textContent = rr.error.message; return; }
      try {
        if (ROOM.openRoom && String(ROOM.openRoom.id) === String(ROOM.open)) {
          ROOM.openRoom.title = patch.title;
          ROOM.openRoom.language = patch.language;
          ROOM.openRoom.level = patch.level;
        }
        for (var li = 0; li < ROOM.list.length; li++) {
          if (String(ROOM.list[li].id) === String(ROOM.open)) {
            ROOM.list[li].title = patch.title;
            ROOM.list[li].language = patch.language;
            ROOM.list[li].level = patch.level;
          }
        }
      } catch (e) {}
      var wantKind = (kd.value === 'voice') ? 'voice' : 'text';
      var hadKind = (r.kind === 'voice') ? 'voice' : 'text';
      if (wantKind !== hadKind) {
        try { await roomSetKind(ROOM.open, wantKind); } catch (e) {}
      }
      try { await roomsLoad(); } catch (e) {}
      sv.disabled = false;
      RS.open = false;
      try { roomPageRender(); } catch (e) {}
    });
  }
  async function presenceRefresh() {
    if (!state.session || !sb) return;
    try {
      var since = new Date(Date.now() - 90000).toISOString();
      var r = await sb.from('room_members').select('room_id,user_id,last_seen').gt('last_seen', since).limit(500);
      if (r.error) return;
      var titles = {};
      try {
        var rp = await sb.from('rooms_public').select('id,title');
        (rp.data || []).forEach(function (x) { titles[x.id] = x.title; });
      } catch (e) {}
      var next = {};
      (r.data || []).forEach(function (x) {
        if (!titles[x.room_id] && ROOM.list.length) {
          for (var i = 0; i < ROOM.list.length; i++) if (ROOM.list[i].id === x.room_id) titles[x.room_id] = ROOM.list[i].title;
        }
        next[x.user_id] = { room_id: x.room_id, title: titles[x.room_id] || '', last_seen: x.last_seen };
      });
      PRES = next;
      try { renderPeople(); } catch (e) {}
    } catch (e) {}
  }
  async function memberCard(uid) {
    if (!uid || !state.session) return;
    memberCardClose();
    RCP.uid = uid;
    var me = state.session.user.id;
    var ov = el('div', 'rcov');
    ov.id = 'rcOv';
    ov.addEventListener('click', function (ev) { if (ev.target === ov) memberCardClose(); });
    var box = el('div', 'rcbox');
    box.id = 'rcBox';
    ov.appendChild(box);
    document.body.appendChild(ov);
    RCP.ov = ov;
    box.appendChild(el('div', 'rcload', 'بنحمّل الكارت…'));

    var prof = null, mem = null, stt = null, room = null;
    try { var r1 = await sb.from('profiles_public').select('id,display_name,avatar_url,bio,german_level,native_language,country,level_de,level_fr,level_es,created_at,is_admin').eq('id', uid).maybeSingle(); prof = r1.data || null; admNote([prof]); heroNote([prof]); } catch (e) {}
    try { var r2 = await sb.from('room_members').select('room_id,user_id,joined_at,last_seen,role').eq('room_id', ROOM.open).eq('user_id', uid).maybeSingle(); mem = r2.data || null; } catch (e) {}
    try { var r3 = await sb.from('profile_stats').select('followers,following,friends').eq('id', uid).maybeSingle(); stt = r3.data || null; } catch (e) {}
    try { var r4 = await sb.from('rooms').select('id,owner_id,title,kind').eq('id', ROOM.open).maybeSingle(); room = r4.data || null; } catch (e) {}
    if (!RCP.ov || RCP.uid !== uid) return;

    var p = prof || roomWho(uid) || { id: uid };
    var isMe = uid === me;
    var ownerId = room && room.owner_id;
    var iAmOwner = ownerId === me;
    var role = (mem && mem.role) || 'member';
    box.innerHTML = '';

    var head = el('div', 'rchead');
    head.appendChild(socAvatar(p.avatar_url, p.display_name || 'عضو', true, uid));
    var hw = el('div', 'rcwho');
    hw.appendChild(el('div', 'rcname', (p.display_name || 'عضو') + (isMe ? ' (انت)' : '')));
    var myRole = rrMyRole();
    var tRole = rrRole(uid);
    var roleTxt = tRole === 'owner' ? 'OWNER' : (tRole === 'moderator' ? 'MODERATOR' : (tRole === 'guest' ? 'GUEST' : 'MEMBER'));
    hw.appendChild(el('span', 'rcrole' + (tRole === 'owner' ? ' own' : ''), roleTxt));
    var idRow = el('div', 'rcid');
    idRow.appendChild(el('span', null, 'ID: ' + rcShortId(uid)));
    var cp = el('button', 'rcmini', 'انسخ');
    cp.type = 'button';
    cp.addEventListener('click', async function () {
      try { await navigator.clipboard.writeText(rcShortId(uid)); cp.textContent = 'اتنسخ'; setTimeout(function () { cp.textContent = 'انسخ'; }, 1600); }
      catch (e) { cp.textContent = 'مش قادر'; }
    });
    idRow.appendChild(cp);
    hw.appendChild(idRow);
    var lv = PRES[uid];
    if (lv && lv.room_id && String(lv.room_id) === String(ROOM.open)) hw.appendChild(el('div', 'rcpres', 'دلوقتي في الغرفة'));
    head.appendChild(hw);
    var xb = el('button', 'rcx', '×');
    xb.type = 'button';
    xb.setAttribute('aria-label', 'اقفل');
    xb.addEventListener('click', memberCardClose);
    head.appendChild(xb);
    box.appendChild(head);

    if (p.bio) box.appendChild(el('div', 'rcbio', p.bio));

    var chips = [];
    COURSE_LANGS.forEach(function (cl) { var l2 = levelOf(p, cl[0]); if (l2) chips.push({ flag: cl[2], text: cl[1] + ' ' + l2 }); });
    if (p.native_language) chips.push({ flag: LANG_FLAGS[p.native_language] || '', text: p.native_language });
    if (p.country) chips.push({ flag: countryISO(p.country), text: p.country });
    if (chips.length) {
      var cw = el('div', 'pchips');
      chips.forEach(function (t) { cw.appendChild(chipNode(t)); });
      box.appendChild(cw);
    }

    var meta = el('div', 'rcmeta');
    function mrow(k, v) {
      if (!v) return;
      var r = el('div', 'rcmrow');
      r.appendChild(el('span', 'rck', k));
      r.appendChild(el('span', 'rcv', v));
      meta.appendChild(r);
    }
    mrow('في الغرفة من', rcAgo(mem && mem.joined_at));
    mrow('عضو في الموقع من', rcDate(p.created_at));
    mrow('آخر ظهور', mem && mem.last_seen ? rcAgo(mem.last_seen) : '');
    if (stt) mrow('متابع / يتابع / صديق', (stt.followers || 0) + ' / ' + (stt.following || 0) + ' / ' + (stt.friends || 0));
    box.appendChild(meta);

    if (isMe) {
      box.appendChild(el('div', 'rcnote', 'ده انت. تعديل بياناتك من البروفايل.'));
    } else {
      var acts = el('div', 'rcacts');
      var fol = !!SOC.following[uid];
      acts.appendChild(rcBtn(fol ? 'إلغاء المتابعة' : 'متابعة', fol ? 'on' : 'pri', async function (b) {
        b.disabled = true;
        try { await toggleFollow(uid); } catch (e) {}
        var f2 = !!SOC.following[uid];
        b.textContent = f2 ? 'إلغاء المتابعة' : 'متابعة';
        b.className = 'rcact ' + (f2 ? 'on' : 'pri');
        b.disabled = false;
      }));
      acts.appendChild(rcBtn('رسالة خاصة', '', function () {
        memberCardClose();
        try { panelOpen('dms'); dmOpen(uid); } catch (e) {}
      }));
      var muted = rcMuted(uid);
      acts.appendChild(rcBtn(muted ? 'شيل الكتم' : 'اكتم', muted ? 'on' : '', function (b) {
        if (MUTE[uid]) delete MUTE[uid]; else MUTE[uid] = 1;
        rcpSave();
        rcApplyAudio(uid);
        var m2 = rcMuted(uid);
        b.textContent = m2 ? 'شيل الكتم' : 'اكتم';
        b.className = 'rcact' + (m2 ? ' on' : '');
        try { roomPageRender(); } catch (e) {}
      }));
      var blocked = rcBlocked(uid);
      acts.appendChild(rcBtn(blocked ? 'شيل الحظر' : 'احظر', blocked ? 'on' : 'warn', function (b) {
        if (!blocked && b.getAttribute('data-armed') !== '1') { b.setAttribute('data-armed', '1'); b.textContent = 'متأكد؟ اضغط تاني'; return; }
        if (BLK[uid]) delete BLK[uid]; else BLK[uid] = 1;
        rcpSave();
        rcChatReset();
        var b2 = rcBlocked(uid);
        b.textContent = b2 ? 'شيل الحظر' : 'احظر';
        b.className = 'rcact' + (b2 ? ' on' : ' warn');
        try { roomPageRender(); } catch (e) {}
        rcStat(b2 ? 'اتحظر — مش هتشوف رسايله' : 'اتشال الحظر');
      }));
      acts.appendChild(rcBtn('امسح الشات عندي', '', function () {
        ROOM.msgs = [];
        try { roomPageRender(); } catch (e) {}
        memberCardClose();
      }));
      acts.appendChild(rcBtn('إبلاغ', 'warn', async function (b) {
        if (b.getAttribute('data-armed') !== '1') { b.setAttribute('data-armed', '1'); b.textContent = 'متأكد؟ اضغط تاني'; return; }
        b.disabled = true;
        var body = 'بلاغ عن ' + (p.display_name || 'عضو') + ' (ID ' + rcShortId(uid) + ') في غرفة ' + roomLabel(room) + ' — ' + new Date().toISOString();
        var rr = await sb.from('admin_messages').insert({ user_id: me, email: (state.session.user.email || ''), body: body });
        if (rr.error) { rcStat(rr.error.message); b.disabled = false; return; }
        b.textContent = 'اتبعت';
        rcStat('وصل البلاغ للإدارة');
      }));
      var canMod = iAmOwner || myRole === 'moderator';
      var canTouch = canMod && !(tRole === 'owner') && !(tRole === 'moderator' && !iAmOwner);
      if (canTouch) {
        if (iAmOwner) acts.appendChild(rcBtn(tRole === 'moderator' ? 'شيل MODERATOR' : 'خليه MODERATOR', '', async function (b) {
          b.disabled = true;
          var nr = (tRole === 'moderator') ? 'member' : 'moderator';
          var rr = await sb.from('room_members').update({ role: nr }).eq('room_id', ROOM.open).eq('user_id', uid).select('user_id,role');
          b.disabled = false;
          if (rr.error) { rcStat(rr.error.message); return; }
          if (!rr.data || !rr.data.length) { rcStat('السيرفر رفض التغيير (مفيش صلاحية) — التغيير ماوصلش.'); return; }
          rcStat(nr === 'moderator' ? 'بقى MODERATOR' : 'بقى عضو عادي');
          try { await roomsLoad(); } catch (e) {}
          setTimeout(function () { memberCard(uid); }, 800);
        }));
        acts.appendChild(rcBtn(tRole === 'guest' ? 'شيل GUEST' : 'خليه GUEST', '', async function (b) {
          b.disabled = true;
          var nr = (tRole === 'guest') ? 'member' : 'guest';
          var rr = await sb.from('room_members').update({ role: nr }).eq('room_id', ROOM.open).eq('user_id', uid).select('user_id,role');
          b.disabled = false;
          if (rr.error) { rcStat(rr.error.message); return; }
          if (!rr.data || !rr.data.length) { rcStat('السيرفر رفض التغيير (مفيش صلاحية) — التغيير ماوصلش.'); return; }
          rcStat(nr === 'guest' ? 'بقى GUEST — مش هيعرف يفتح المايك' : 'بقى عضو عادي');
          try { await roomsLoad(); } catch (e) {}
          setTimeout(function () { memberCard(uid); }, 800);
        }));
      }
      if (iAmOwner) {
        acts.appendChild(rcBtn('اطرده', 'warn', async function (b) {
          if (b.getAttribute('data-armed') !== '1') { b.setAttribute('data-armed', '1'); b.textContent = 'متأكد؟ اضغط تاني'; return; }
          b.disabled = true;
          var rr = await sb.from('room_members').delete().eq('room_id', ROOM.open).eq('user_id', uid);
          b.disabled = false;
          if (rr.error) { rcStat(rr.error.message); return; }
          rrKicksAdd(uid, p.display_name || '');
          rcStat('اتطرد من الغرفة');
          setTimeout(function () { memberCardClose(); try { roomPageRender(); } catch (e) {} }, 900);
        }));
        acts.appendChild(rcBtn('انقل الغرفة ليه', 'warn', async function (b) {
          if (b.getAttribute('data-armed') !== '1') { b.setAttribute('data-armed', '1'); b.textContent = 'متأكد؟ اضغط تاني'; return; }
          b.disabled = true;
          await sb.from('room_members').update({ role: 'moderator' }).eq('room_id', ROOM.open).eq('user_id', me);
          await sb.from('room_members').update({ role: 'owner' }).eq('room_id', ROOM.open).eq('user_id', uid);
          var rr = await sb.from('rooms').update({ owner_id: uid }).eq('id', ROOM.open);
          b.disabled = false;
          if (rr.error) { rcStat(rr.error.message); return; }
          rcStat('الغرفة بقت باسمه');
          setTimeout(function () { memberCardClose(); try { roomPageRender(); } catch (e) {} }, 900);
        }));
      }
      box.appendChild(acts);
      if (room && room.kind === 'voice') {
        var vw = el('div', 'rcvol');
        vw.appendChild(el('span', 'rck', 'الصوت'));
        var sl = document.createElement('input');
        sl.type = 'range'; sl.min = '0'; sl.max = '100'; sl.value = String(rcVol(uid));
        var vlab = el('span', 'rcv', rcVol(uid) + '%');
        sl.addEventListener('input', function () {
          VOL[uid] = Number(sl.value);
          rcpSave();
          rcApplyAudio(uid);
          vlab.textContent = sl.value + '%';
        });
        vw.appendChild(sl);
        vw.appendChild(vlab);
        box.appendChild(vw);
      }
    }
    var stl = el('div', 'rcstat', '');
    stl.id = 'rcStat';
    box.appendChild(stl);
  }

  function roomPageMount() {
    if (document.getElementById('pageRoom')) return;
    var main = document.querySelector('main');
    if (!main) return;
    var page = document.createElement('div');
    page.className = 'page';
    page.setAttribute('data-route', 'room');
    page.id = 'pageRoom';
    var sec = document.createElement('section');
    var wrap = el('div', 'rrwrap');
    wrap.id = 'roomPageBody';
    sec.appendChild(wrap);
    page.appendChild(sec);
    main.appendChild(page);
  }

  function roomPageSkeleton() {
    var box = document.getElementById('roomPageBody');
    if (!box) return null;
    if (box.getAttribute('data-built') === '1') return box;
    box.setAttribute('data-built', '1');
    box.innerHTML = '';

    var bar = el('div', 'rrbar');
    var mic = el('button', 'rrbtn on');
    mic.type = 'button'; mic.id = 'rrMic'; mic.title = 'المايك';
    mic.innerHTML = rrIcon('mic');
    mic.addEventListener('click', async function () {
      if (!V.room) return;
      if (!V.local) { roomPageRender(); vGo(); return; }
      V.muted = !V.muted;
      V.local.getAudioTracks().forEach(function (t) { t.enabled = !V.muted; });
      roomPageRender();
      await vPublish();
      roomPageRender();
    });
    var cam = el('button', 'rrbtn');
    cam.type = 'button'; cam.id = 'rrCam'; cam.title = 'الكاميرا';
    cam.innerHTML = rrIcon('cam');
    cam.addEventListener('click', function () { vToggleCam(); });
    var mir = el('button', 'rrbtn' + (RR.mirror ? ' on' : ''), '\u21c4');
    mir.type = 'button'; mir.id = 'rrMirror'; mir.title = I18N.lang === 'en' ? 'Mirror my video' : 'مرايا';
    mir.setAttribute('data-noi18n', '1');
    mir.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); vMirrorToggle(); });
    var sh = el('button', 'rrbtn');
    sh.type = 'button'; sh.id = 'rrShare'; sh.title = 'مشاركة الشاشة';
    sh.innerHTML = rrIcon('share');
    sh.addEventListener('click', function () { vToggleShare(); });
    var lv = el('button', 'rrbtn leave');
    lv.type = 'button'; lv.id = 'rrLeave'; lv.title = 'خروج';
    lv.innerHTML = rrIcon('leave');
    lv.addEventListener('click', function () { lv.disabled = true; roomPageLeave(); });
    var ap = el('button', 'rrbtn');
    ap.type = 'button'; ap.id = 'rrApps'; ap.title = 'التطبيقات والأدوات';
    ap.textContent = '\u25a6';
    ap.addEventListener('click', function () { rrAppsToggle(); });
    bar.appendChild(mic); bar.appendChild(cam);
    bar.appendChild(mir); bar.appendChild(sh); bar.appendChild(ap); bar.appendChild(lv);

    var meta = el('div', 'rrmeta');
    var nm = el('div', 'rrname'); nm.id = 'rrName'; meta.appendChild(nm);
    var sub = el('div', 'rrmsub'); sub.id = 'rrSub'; meta.appendChild(sub);
    bar.appendChild(meta);

    var tm = el('div', 'rrtimer', '00:00');
    tm.id = 'rrTimer';
    bar.appendChild(tm);
    box.appendChild(bar);

    var rrbody = el('div', 'rrbody');
    rrbody.id = 'rrBody';
    var rrside = el('div', 'rrside');
    rrside.id = 'rrSide';
    var rrInfo = el('div', 'rrinfo');
    rrInfo.id = 'rrInfo';
    rrside.appendChild(rrInfo);
    var rrmain = el('div', 'rrmain');
    rrmain.id = 'rrMain';
    box.appendChild(rrbody);
    rrbody.appendChild(rrside);
    rrbody.appendChild(rrmain);

    var stage = el('div', 'rrstage');
    stage.id = 'rrStage';
    var big = el('div', 'rrbig');
    big.id = 'rrBig';
    stage.appendChild(big);
    var who = el('div', 'rrwho');
    who.id = 'rrWho';
    stage.appendChild(who);
    var s2 = el('div', 'rrsub');
    s2.id = 'rrSub2';
    stage.appendChild(s2);
    var act = el('div', 'rractions');
    act.id = 'rrActions';
    stage.appendChild(act);
    rrmain.appendChild(stage);

    var tiles = el('div', 'rrtiles');
    tiles.id = 'rrTiles';
    /* tiles live in the side column now */

    var chat = el('div', 'rrchat');
    var cmsgs = el('div', 'rrchatmsgs');
    cmsgs.id = 'rrChatMsgs';
    chat.appendChild(cmsgs);
    var comp = el('div', 'rrcompose');
    var ta = document.createElement('textarea');
    ta.id = 'rrInput'; ta.rows = 1; ta.placeholder = 'اكتب رسالة للغرفة…'; ta.maxLength = 2000;
    var send = el('button', 'btn primary', 'ابعت');
    send.type = 'button'; send.id = 'rrSend';
    var doSend = async function () {
      var v = (ta.value || '').trim();
      if (!v) return;
      send.disabled = true;
      var res = await roomSend(v);
      send.disabled = false;
      if (res.error) { setStatus(q('#rrStatus'), res.error, 'no'); return; }
      ta.value = '';
      ta.focus();
      roomPageRender();
    };
    send.addEventListener('click', doSend);
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); }
    });
    comp.appendChild(ta); comp.appendChild(send);
    chat.appendChild(comp);
    var st = el('div', 'status');
    st.id = 'rrStatus';
    chat.appendChild(st);
    rrside.appendChild(tiles);
    rrside.appendChild(chat);
    return box;
  }

  var RPROF = {};
  function rrProfile(id) {
    if (!id) return {};
    var p = roomWho(id);
    if (p && (p.avatar_url || p.display_name)) return p;
    if (RPROF[id]) return RPROF[id];
    if (p) return p;
    if (state.session && id === state.session.user.id) {
      return { id: id, display_name: displayName(), avatar_url: state.me && state.me.avatar_url };
    }
    return {};
  }

  async function rrHydrate(ids) {
    if (!sb) return;
    var miss = (ids || []).filter(function (id) { return id && !RPROF[id] && !((roomWho(id) || {}).avatar_url); });
    if (!miss.length) return;
    miss.forEach(function (id) { RPROF[id] = RPROF[id] || { id: id }; });
    try {
      var r = await sb.from('profiles_public').select('id,display_name,avatar_url,is_admin').in('id', miss);
      admNote(r.data); heroNote(r.data);
      (r.data || []).forEach(function (p) { RPROF[p.id] = { id: p.id, display_name: p.display_name, avatar_url: p.avatar_url }; });
      try { roomPageRender(); } catch (e) {}
    } catch (e) {}
  }

  function rrVideoFor(id) {
    if (!id) return null;
    if (state.session && id === state.session.user.id) {
      if (V.shareOn && V.share) return V.share;
      if (V.camOn && V.cam) return V.cam;
      return null;
    }
    return V.vstreams[id] || null;
  }

  function roomPresenceStart() {
    roomPresenceStop();
    if (!ROOM.open || !state.session || !sb) return;
    var uid = state.session.user.id;
    var rid = ROOM.open;
    var ch = null;
    try { ch = sb.channel('presence-room-' + rid, { config: { presence: { key: uid } } }); } catch (e) { return; }
    RR.pres = ch;
    var sync = function () {
      try { RR.presIds = ch.presenceState() || {}; } catch (e) { RR.presIds = {}; }
      roomPageRender();
    };
    ch.on('presence', { event: 'sync' }, sync)
      .on('presence', { event: 'join' }, sync)
      .on('presence', { event: 'leave' }, sync)
      .subscribe(function (status) {
        if (status === 'SUBSCRIBED') {
          RR.presOk = true;
          try { ch.track({ user_id: uid, at: Date.now() }); } catch (e) {}
          roomPageRender();
        }
      });
  }
  function roomPresenceStop() {
    var ch = RR.pres;
    RR.pres = null; RR.presIds = {}; RR.presOk = false;
    if (!ch) return;
    try { ch.untrack(); } catch (e) {}
    try { sb.removeChannel(ch); } catch (e) {}
  }
  function rrPresenceIds() { return Object.keys(RR.presIds || {}); }

  function rrShowFull(isMeActive, active, isScreen) {
    if (!active) return false;
    if (isMeActive) return !!(V.shareOn || V.camOn);
    return !!isScreen || !!V.vstreams[active];
  }

  function rrConnState() {
    if (!V.room) return 'idle';
    var ids = Object.keys(V.pcs);
    if (!ids.length) return (V.peers && V.peers.length) ? 'connecting' : 'alone';
    var anyFail = false, anyOk = false;
    ids.forEach(function (k) {
      var st = V.pcs[k].connectionState;
      if (st === 'connected') anyOk = true;
      if (st === 'failed' || st === 'disconnected' || st === 'closed') anyFail = true;
    });
    if (anyOk) return 'ok';
    return anyFail ? 'failed' : 'connecting';
  }

  function roomPageRender() {
    var box = roomPageSkeleton();
    if (!box) return;
    var me = state.session ? state.session.user.id : null;
    var room = null;
    for (var i = 0; i < ROOM.list.length; i++) if (ROOM.list[i].id === ROOM.open) room = ROOM.list[i];
    if (!room) room = ROOM.openRoom;
    var voice = !!(room && room.kind === 'voice');

    var nm = document.getElementById('rrName');
    if (nm) { var nmT = roomName(room); nm.textContent = nmT; nm.style.display = nmT ? '' : 'none'; }
    var sub = document.getElementById('rrSub');
    var liveN = room ? (ROOM.members[room.id] || []).length : 0;
    if (RR.presOk) liveN = Math.max(1, rrPresenceIds().length);
    if (sub) sub.textContent = room ? [voice ? rrTr('صوتية') : rrTr('نصية'), roomLangDisplay(room.language), rrTr(roomLevelLabel(room.level)), liveN + '/' + (room.capacity || 0)].filter(Boolean).join(' · ') : '';
    var tm = document.getElementById('rrTimer');
    if (tm) tm.textContent = rrFmt(ROOM.enteredAt ? Date.now() - ROOM.enteredAt : 0);

    var mic = document.getElementById('rrMic');
    if (mic) {
      mic.className = 'rrbtn' + (V.local ? (V.muted ? ' off' : ' on') : '');
      mic.innerHTML = rrIcon(V.muted ? 'micOff' : 'mic');
      mic.disabled = !voice;
      mic.title = !voice ? 'غرفة نصية — مفيش صوت' : (V.local ? (V.muted ? 'شغّل المايك' : 'اكتم المايك') : 'شغّل المايك');
    }
    var cam = document.getElementById('rrCam');
    if (cam) {
      cam.className = 'rrbtn' + (V.camOn ? ' on' : '');
      cam.disabled = !voice;
      cam.title = voice ? (V.camOn ? 'اقفل الكاميرا' : 'شغّل الكاميرا') : 'غرفة نصية — مفيش كاميرا';
    }
    var sh = document.getElementById('rrShare');
    if (sh) {
      sh.className = 'rrbtn' + (V.shareOn ? ' on' : '');
      sh.disabled = !voice;
      sh.title = voice ? (V.shareOn ? 'اقفل المشاركة' : 'شارك الشاشة') : 'غرفة نصية — مفيش مشاركة';
    }

    var ids = [];
    if (me) ids.push(me);
    (V.peers || []).forEach(function (p) { if (p.user_id !== me && ids.indexOf(p.user_id) < 0) ids.push(p.user_id); });
    if (voice && RR.presOk) {
      ids = [];
      if (me) ids.push(me);
      rrPresenceIds().forEach(function (k) { if (ids.indexOf(k) < 0) ids.push(k); });
    }
    if (!voice && room && ROOM.members[room.id]) {
      ids = ROOM.members[room.id].map(function (m) { return m.user_id; });
    }
    try { rrHydrate(ids); } catch (e) {}
    var active = null;
    for (var k = 0; k < ids.length; k++) if (V.speak[ids[k]]) { active = ids[k]; break; }
    if (!active) active = me || (ids[0] || null);

    var p = rrProfile(active);
    var isMeActive = active && me && active === me;
    var label = isMeActive ? 'انت' : (p.display_name || 'عضو');
    var big = document.getElementById('rrBig');
    if (big) {
      var isScreen = (isMeActive && V.shareOn) || (!isMeActive && V.vkind[active] === 'screen');
      var fsOn = rrShowFull(isMeActive, active, isScreen);
      big.className = 'rrbig' + (isScreen ? ' wide' : '') + (active && V.speak[active] ? ' speak' : '') + (fsOn ? ' fs' : '');
      var _bar = document.querySelector('#pageRoom .rrbar');
      if (_bar) {
        _bar.classList.toggle('fsbar', !!fsOn);
        document.body.style.paddingTop = fsOn ? '' : (_bar.offsetHeight + 'px');
      }
      var stream = rrVideoFor(active);
      if (stream) {
        var v = document.getElementById('rrVid');
        if (!v) {
          v = document.createElement('video');
          v.id = 'rrVid'; v.autoplay = true; v.playsInline = true;
          big.innerHTML = '';
          big.appendChild(v);
        } else if (v.parentNode !== big) {
          big.innerHTML = '';
          big.appendChild(v);
        }
        v.muted = !!isMeActive;
        try { v.classList.toggle('mirror', !!RR.mirror && !!isMeActive); } catch (e) {}
        if (RR.vidFor !== active) { try { v.srcObject = stream; } catch (e) {} RR.vidFor = active; }
        var _fab = document.getElementById('circleBtn');
        if (_fab) _fab.style.display = fsOn ? 'none' : '';
        if (fsOn && !document.getElementById('rrFsClose')) {
          var fx = el('button', 'rrfsx', '✕');
          fx.type = 'button'; fx.id = 'rrFsClose'; fx.title = 'اقفل العرض الكبير';
          fx.addEventListener('click', function () {
            if (V.shareOn) { vToggleShare(); } else if (V.camOn) { vToggleCam(); }
          });
          big.appendChild(fx);
          var fb = document.getElementById('rrFlip');
          if (!fb) {
            fb = el('button', 'rrflip' + (RR.mirror ? ' on' : ''), '\u21c4');
            fb.type = 'button'; fb.id = 'rrFlip';
            fb.title = I18N.lang === 'en' ? 'Mirror my video' : 'مرايا';
            fb.setAttribute('aria-label', 'mirror');
            fb.setAttribute('data-noi18n', '1');
            fb.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); vMirrorToggle(); });
            big.appendChild(fb);
          } else {
            fb.className = 'rrflip' + (RR.mirror ? ' on' : '');
            fb.setAttribute('aria-pressed', RR.mirror ? 'true' : 'false');
          }
        } else if (!fsOn && document.getElementById('rrFsClose')) {
          document.getElementById('rrFsClose').remove();
        }
      } else {
        if (document.getElementById('rrVid')) { var old = document.getElementById('rrVid'); old.srcObject = null; old.remove(); }
        RR.vidFor = null;
        var img = big.querySelector('img');
        if (p.avatar_url) {
          if (!img || img.getAttribute('src') !== p.avatar_url) {
            big.innerHTML = '';
            var im = document.createElement('img');
            im.src = p.avatar_url; im.alt = '';
            big.appendChild(im);
          }
        } else {
          var initial = (label || '؟').trim().charAt(0).toUpperCase();
          if (!big.firstChild || big.firstChild.nodeType !== 3 || big.textContent !== initial) {
            big.innerHTML = '';
            big.appendChild(document.createTextNode(initial));
          }
        }
      }
    }
    var who = document.getElementById('rrWho');
    if (who) who.textContent = label;
    var s2 = document.getElementById('rrSub2');
    if (s2) {
      var txt = '';
      var conn = rrConnState();
      if (!voice) txt = 'غرفة نصية · اتكلم في الشات تحت';
      else if (conn === 'failed') txt = 'مش قادر أوصل بالصوت — الشبكة سادة الاتصال. جرّب تشغّل المايك تاني.';
      else if (conn === 'connecting') txt = 'بيتصل…';
      else if (active && V.speak[active]) txt = 'بيتكلم دلوقتي';
      else if (V.camOn || V.shareOn) txt = V.shareOn ? 'بتشارك شاشتك' : 'الكاميرا شغالة';
      else txt = V.local ? 'ساكت' : 'المايك مقفول — دوس على المايك عشان تتكلم';
      s2.textContent = txt;
      s2.className = 'rrsub' + (conn === 'failed' ? ' bad' : '');
    }

    var act = document.getElementById('rrActions');
    if (act) {
      act.innerHTML = '';
      if (voice && V.needAllow) {
        var allow = el('button', 'btn primary', 'شغّل المايك');
        allow.type = 'button'; allow.id = 'rrAllow';
        allow.addEventListener('click', function () { allow.disabled = true; vGo(); });
        act.appendChild(el('div', 'pnote', 'دي أول مرة تدخل غرفة صوتية. لما تدوس «شغّل المايك» المتصفح هيسألك تسمح بالمايك.'));
        act.appendChild(allow);
      } else if (voice && V.err) {
        act.appendChild(el('div', 'verr', V.err));
        var retry = el('button', 'btn-s', 'جرّب المايك تاني');
        retry.type = 'button'; retry.id = 'rrRetry';
        retry.addEventListener('click', function () { retry.disabled = true; vGo(); });
        act.appendChild(retry);
      }
      if (!voice) {
        var tb = el('div', 'rrtextnote');
        tb.id = 'rrTextNote';
        tb.appendChild(el('div', 'rrtexttitle', 'دي غرفة نصية — مفيش صوت ولا كاميرا فيها'));
        tb.appendChild(el('div', 'rrtextsub', 'الكلام هنا بالكتابة في الشات تحت. عشان تتكلم بالصوت، حوّلها لغرفة صوتية.'));
        act.appendChild(tb);
        if (room && me && room.owner_id === me) {
          var mk = el('button', 'btn primary', 'حوّلها لغرفة صوتية');
          mk.type = 'button'; mk.id = 'rrMakeVoice';
          mk.addEventListener('click', async function () {
            mk.disabled = true;
            mk.textContent = 'بيحوّلها…';
            await roomSetKind(room.id, 'voice');
          });
          act.appendChild(mk);
        }
      }
      if (voice && room && me && room.owner_id === me) {
        var mt = el('button', 'btn-s', rrTr('حوّلها لغرفة نصية'));
        mt.type = 'button'; mt.id = 'rrMakeText';
        mt.addEventListener('click', async function () {
          mt.disabled = true; mt.textContent = rrTr('بيحوّلها…');
          await roomSetKind(room.id, 'text');
        });
        act.appendChild(mt);
      }
      if (V.camErr) act.appendChild(el('div', 'verr', V.camErr));
      var stg = document.querySelector('#pageRoom .rrstage');
      if (stg) stg.classList.toggle('hide', !act.children.length);
    }

    if (room && room.id) rrEnsureRoles(room.id);
    var tiles = document.getElementById('rrTiles');
    if (tiles) {
      tiles.innerHTML = '';
      ids.forEach(function (id) {
        var isMe = id === me;
        var row = null;
        (V.peers || []).forEach(function (x) { if (x.user_id === id) row = x; });
        var prof = rrProfile(id);
        var t = el('div', 'rrtile' + (V.speak[id] ? ' speak' : ''));
        t.setAttribute('data-user', id);
        var tstream = rrVideoFor(id);
        if (tstream) {
          var tv = document.createElement('video');
          tv.autoplay = true; tv.playsInline = true; tv.muted = !!isMe;
          tv.className = 'rrtvid';
          try { tv.srcObject = tstream; } catch (e) {}
          t.appendChild(tv);
        } else {
          t.appendChild(socAvatar(prof.avatar_url, isMe ? (displayName() || 'انت') : prof.display_name, false, id));
        }
        t.appendChild(el('div', 'rrtname', isMe ? 'انت' : (prof.display_name || 'عضو')));
        var rtag = rrRoleTag(id);
        if (rtag) t.appendChild(el('span', 'rrtag' + rtag.c, rtag.t));
        var stt = '';
        if (voice) {
          if (isMe ? V.muted : !!(row && row.muted)) stt = 'المايك مكتوم';
          else stt = { connected: 'متصل', connecting: 'بيتصل…', failed: 'مش قادر يتصل', 'no-mic': 'من غير مايك' }[vState(id, isMe, row)] || '';
        } else {
          stt = 'في الغرفة';
        }
        t.appendChild(el('div', 'rrtst', stt));
        if (rcMuted(id)) t.classList.add('rmuted');
        t.addEventListener('click', function () { memberCard(id); });
        tiles.appendChild(t);
      });
      var seatCap = Math.min(Math.max(Number(room && room.capacity) || 4, 2), 6);
      var seatFree = Math.max(0, seatCap - ids.length);
      for (var si = 0; si < seatFree; si++) {
        var se = el('div', 'rrtile empty');
        se.appendChild(el('div', 'rrseatempty'));
        tiles.appendChild(se);
      }
    }

    rrInfoRender(ids);

    var cm = document.getElementById('rrChatMsgs');
    if (cm) {
      var have = Number(cm.getAttribute('data-count') || '0');
      if (ROOM.msgs.length < have) { cm.innerHTML = ''; have = 0; }
      for (var j = have; j < ROOM.msgs.length; j++) {
        var m = ROOM.msgs[j];
        var mu = (m.user_id !== me) && rcMuted(m.user_id);
        var b = el('div', 'dmb ' + (m.user_id === me ? 'me' : 'them') + (mu ? ' rmuted' : '') + (rcBlocked(m.user_id) ? ' rblk' : ''));
        if (m.user_id !== me) {
          var tg2 = rrRoleTag(m.user_id);
          var meta2 = el('div', 'rmeta tap');
          var who2 = roomWho(m.user_id) || {};
          var av2 = socAvatar((rrProfile(m.user_id) || {}).avatar_url, who2.display_name || 'عضو');
          av2.classList.add('avxs');
          meta2.appendChild(av2);
          meta2.appendChild(document.createTextNode((who2.display_name || 'عضو') + (tg2 ? ' · ' + tg2.t : '') + (mu ? ' · مكتوم' : '')));
          meta2.addEventListener('click', (function (u2) { return function () { memberCard(u2); }; })(m.user_id));
          b.appendChild(meta2);
        }
        b.appendChild(document.createTextNode(m.body));
        b.appendChild(el('time', null, fmtTime(m.created_at)));
        var mrole = rrMyRole();
        var canDel = (m.user_id === me) || mrole === 'owner' || mrole === 'moderator' || !!(state.me && state.me.is_admin);
        if (canDel || m.user_id !== me) {
          var mact = el('div', 'modact');
          if (canDel) {
            var dbtn = el('button', 'modbtn', '✕');
            dbtn.type = 'button';
            dbtn.title = pbEn() ? 'Delete message' : 'احذف الرسالة';
            dbtn.addEventListener('click', (function (mm, bt) {
              return function (ev) {
                ev.stopPropagation();
                if (bt.getAttribute('data-armed') !== '1') {
                  bt.setAttribute('data-armed', '1');
                  bt.classList.add('arm');
                  bt.textContent = pbEn() ? 'sure?' : 'متأكد؟';
                  return;
                }
                bt.disabled = true;
                modDelMsg(mm.id);
              };
            })(m, dbtn));
            mact.appendChild(dbtn);
          }
          if (m.user_id !== me) {
            var rbtn = el('button', 'modbtn', '⚑');
            rbtn.type = 'button';
            rbtn.title = pbEn() ? 'Report to admin' : 'بلّغ الأدمن';
            rbtn.addEventListener('click', (function (mm, bt) {
              return function (ev) {
                ev.stopPropagation();
                if (bt.getAttribute('data-armed') !== '1') {
                  bt.setAttribute('data-armed', '1');
                  bt.classList.add('arm');
                  bt.textContent = pbEn() ? 'report?' : 'بلّغ؟';
                  return;
                }
                bt.disabled = true;
                modReport(mm);
              };
            })(m, rbtn));
            mact.appendChild(rbtn);
          }
          b.appendChild(mact);
        }
        cm.appendChild(b);
      }
      if (!ROOM.msgs.length && !cm.querySelector('.pnote')) cm.appendChild(roomNote('لسه مفيش كلام. ابدأ انت.'));
      cm.setAttribute('data-count', String(ROOM.msgs.length));
      cm.scrollTop = cm.scrollHeight;
    }
  }

  function vRefreshCamCount() {
    try {
      navigator.mediaDevices.enumerateDevices().then(function (ds) {
        var n = ds.filter(function (d) { return d.kind === 'videoinput'; }).length;
        if (n !== RR.camCount) { RR.camCount = n; try { roomPageRender(); } catch (e) {} }
      });
    } catch (e) {}
  }
  function vMediaState() {
    if (V.camOn) { try { vRefreshCamCount(); } catch (e) {} }
    var kind = V.shareOn ? 'screen' : (V.camOn ? 'cam' : 'off');
    try { vSend('media', null, { kind: kind }); } catch (e) {}
    roomPageRender();
  }

  async function vAttachVideo(track, stream) {
    var ids = Object.keys(V.pcs);
    for (var i = 0; i < ids.length; i++) {
      var pc = V.pcs[ids[i]];
      var sender = null;
      pc.getSenders().forEach(function (s) { if (s.track && s.track.kind === 'video') sender = s; });
      if (sender) {
        try { await sender.replaceTrack(track); } catch (e) {}
      } else {
        try { pc.addTrack(track, stream); } catch (e) {}
        try {
          if (pc.signalingState === 'stable') {
            var o = await pc.createOffer();
            await pc.setLocalDescription(o);
            await vSend('offer', ids[i], { sdp: pc.localDescription });
          }
        } catch (e) {}
      }
    }
    RR.vidFor = null;
  }


  function vMirrorToggle() {
    RR.mirror = !RR.mirror;
    try { roomPageRender(); } catch (e) {}
    try { vMediaState(); } catch (e) {}
    try {
      var mb = document.getElementById('rrMirror');
      if (mb) { mb.className = 'rrbtn' + (RR.mirror ? ' on' : ''); mb.setAttribute('aria-pressed', RR.mirror ? 'true' : 'false'); }
      var fb = document.getElementById('rrFlip');
      if (fb) { fb.className = 'rrflip' + (RR.mirror ? ' on' : ''); fb.setAttribute('aria-pressed', RR.mirror ? 'true' : 'false'); }
      var v = document.getElementById('rrVid');
      if (v) v.classList.toggle('mirror', !!RR.mirror);
    } catch (e) {}
  }
  async function vToggleCam() {
    if (!V.room) return;
    if (rrMyRole() === 'guest') { V.camErr = 'انت ضيف في الغرفة — الكاميرا للمشرفين والأعضاء بس.'; roomPageRender(); return; }
    if (V.camOn) { vStopCam(); vMediaState(); return; }
    try {
      V.cam = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
    } catch (e) {
      V.camErr = 'المتصفح مش سامح بالكاميرا. اسمح بها من إعدادات الموقع وجرب تاني.';
      roomPageRender();
      return;
    }
    V.camErr = '';
    V.camOn = true;
    var t = V.cam.getVideoTracks()[0];
    if (t) t.onended = function () { vStopCam(); roomPageRender(); };
    try {
      var ds = await navigator.mediaDevices.enumerateDevices();
      RR.camCount = ds.filter(function (d) { return d.kind === 'videoinput'; }).length;
    } catch (e) { RR.camCount = 0; }
    await vAttachVideo(t, V.cam);
    vMediaState();
  }

  function vStopCam() {
    V.camOn = false;
    if (V.cam) { V.cam.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); V.cam = null; }
    if (!V.shareOn) {
      Object.keys(V.pcs).forEach(function (id) {
        V.pcs[id].getSenders().forEach(function (s) {
          if (s.track && s.track.kind === 'video') { try { s.replaceTrack(null); } catch (e) {} }
        });
      });
    }
    RR.vidFor = null;
  }

  async function vToggleShare() {
    if (!V.room) return;
    if (rrMyRole() === 'guest') { V.camErr = 'انت ضيف في الغرفة — مشاركة الشاشة للمشرفين والأعضاء بس.'; roomPageRender(); return; }
    if (V.shareOn) { vStopShare(); vMediaState(); return; }
    var s = null;
    try { s = await navigator.mediaDevices.getDisplayMedia({ video: true }); }
    catch (e) {
      V.camErr = 'مشاركة الشاشة اتلغت أو المتصفح رفضها.';
      roomPageRender();
      return;
    }
    V.share = s;
    V.shareOn = true;
    V.camErr = '';
    var t = s.getVideoTracks()[0];
    if (t) t.onended = function () { vStopShare(); roomPageRender(); };
    await vAttachVideo(t, s);
    vMediaState();
  }

  function vStopShare() {
    V.shareOn = false;
    if (V.share) { V.share.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); V.share = null; }
    var back = V.camOn && V.cam ? V.cam.getVideoTracks()[0] : null;
    Object.keys(V.pcs).forEach(function (id) {
      V.pcs[id].getSenders().forEach(function (s) {
        if (s.track && s.track.kind === 'video') { try { s.replaceTrack(back || null); } catch (e) {} }
      });
    });
    RR.vidFor = null;
  }

  async function roomPageEnter(id) {
    ROOM.view = 'room';
    ROOM.open = id;
    try { document.body.classList.add('rrpage'); } catch (e) {}
    ROOM.msgs = [];
    ROOM.enteredAt = Date.now();
    ROOM.openRoom = null;
    rrStartClock();
    if (!V.startAt) V.startAt = Date.now();
    try {
      var rr = await sb.from('rooms_public').select('id,owner_id,title,language,level,capacity,kind,created_at,members,owner_name,empty_since,keep_alive').eq('id', id).maybeSingle();
      if (rr && rr.data) ROOM.openRoom = rr.data;
    } catch (e) {}
    roomsRender();
    await roomsLoad();
    var res = await roomEnter(id);
    if (res && res.error && !state.session) { ROOM.view = 'grid'; ROOM.open = null; return; }
    if (res && res.error) {
      ROOM.view = 'grid'; ROOM.open = null; V.startAt = 0; ROOM.enteredAt = 0;
      roomHeartbeatStop();
      rrStopClock();
      location.hash = '#/rooms';
      setTimeout(function () { setStatus(q('#roomStatus'), res.error, 'no'); }, 250);
      return;
    }
    await roomsLoad();
    roomsRender();
    roomHeartbeatStart();
    roomPresenceStart();
    await rrLoadRoles(id);
    rrRoomLive(id);
    try { wbJoin(); } catch (e) {}
    vMaybeStart();
    roomPageRender();
    rrFabDock('room');
  }

  function rrRoomLive(id) {
    if (!sb) return;
    try { if (ROOM.rrChan) { sb.removeChannel(ROOM.rrChan); ROOM.rrChan = null; } } catch (e) {}
    try {
      ROOM.rrChan = sb.channel('roomlive-' + id)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: 'room_id=eq.' + id }, function () {
          rrLoadRoles(id).then(function () {
            try { roomPageRender(); } catch (e) {}
            try { rrInfoRender(rrPresenceIds()); } catch (e) {}
          });
          rrRefreshRoom(id);
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: 'id=eq.' + id }, function (payload) {
          try { if (payload && payload.new) rrApplyRoom(payload.new); } catch (e) {}
          rrRefreshRoom(id);
          try { roomPageRender(); } catch (e) {}
        })
        .subscribe();
    } catch (e) {}
  }

  async function roomPageLeave() {
    var id = ROOM.open;
    rrStopClock();
    try { if (ROOM.rrChan) { sb.removeChannel(ROOM.rrChan); ROOM.rrChan = null; } } catch (e) {}
    roomHeartbeatStop();
    roomPresenceStop();
    await vStop();
    if (id && state.session) {
      try { await sb.from('room_members').update({ last_seen: new Date(0).toISOString() }).eq('room_id', id).eq('user_id', state.session.user.id); } catch (e) {}
    }
    ROOM.open = null; ROOM.msgs = []; ROOM.view = 'grid'; ROOM.menu = null; ROOM.enteredAt = 0;
    try { document.body.classList.remove('rrpage'); } catch (e) {}
    rrFabDock('page');
    try { wbLeave(); } catch (e) {}
    roomUnsubscribe();
    location.hash = '#/rooms';
  }

  window.__rrState = function () {
    return {
      room: V.room, camOn: V.camOn, shareOn: V.shareOn, muted: V.muted, local: !!V.local,
      vstreams: Object.keys(V.vstreams), streams: Object.keys(V.streams),
      peers: (V.peers || []).map(function (p) { return p.user_id; }),
      speak: Object.keys(V.speak).filter(function (k) { return V.speak[k]; }),
      pcs: Object.keys(V.pcs).map(function (k) {
        return { id: k, state: V.pcs[k].connectionState, recv: V.pcs[k].getReceivers().map(function (r) { return r.track ? r.track.kind : 'none'; }) };
      })
    };
  };

  function openRoomTab(id) {
    var url = location.origin + location.pathname + '#/room/' + id;
    var w = null;
    try { w = window.open(url, '_blank'); } catch (e) { w = null; }
    if (!w) location.href = url;
  }

  function roomPageUnloadWire() {
    if (window.__rrUnloadWired) return;
    window.__rrUnloadWired = true;
    window.addEventListener('pagehide', function () { roomHeartbeatStop(); roomPresenceStop(); roomLeaveBeacon(); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && ROOM.open && ROOM.view === 'room') { roomTouch(); }
    });
  }

  function roomRoute() {
    roomsMount();
    roomPageMount();
    roomPageUnloadWire();
    var r = routeName();
    if (r === 'room') { location.hash = '#/rooms'; return; }
    var isRoom = r.indexOf('room/') === 0;
    var pg = document.getElementById('pageRoom');
    if (pg) pg.classList.toggle('on', isRoom);
    if (!isRoom) {
      try { document.body.classList.remove('rrpage'); } catch (e) {}
      rrFabDock('page');
      document.body.style.paddingTop = '';
      if (ROOM.view === 'room') { ROOM.view = 'grid'; ROOM.open = null; }
      return;
    }
    var others = document.querySelectorAll('.page[data-route]');
    for (var i = 0; i < others.length; i++) {
      if (others[i].id !== 'pageRoom') others[i].classList.remove('on');
    }
    var fab = document.getElementById('circleBtn');
    if (fab) { fab.style.display = ''; fab.classList.add('up'); }
    var navLink = document.querySelector('#nav .inner a[data-r="rooms"]');
    if (navLink) {
      var links = document.querySelectorAll('#nav .inner a');
      for (var j = 0; j < links.length; j++) links[j].classList.remove('active');
      navLink.classList.add('active');
    }
    var id = Number(r.split('/')[1]);
    if (!id) { location.hash = '#/rooms'; return; }
    if (ROOM.view === 'room' && ROOM.open === id) { roomPageRender(); return; }
    roomPageEnter(id);
  }

  /* ---------------- rooms page + form contrast ---------------- */
  function formFixCss() {
    if (document.getElementById('formFix')) return;
    var css = [
      'html{color-scheme:dark}',
      'select,input:not([type=checkbox]):not([type=radio]):not([type=file]),textarea{background-color:#1d1815 !important;color:#f5efe9 !important;-webkit-text-fill-color:#f5efe9;border:1px solid rgba(255,255,255,.16) !important;border-radius:12px}',
      'select option,select optgroup{background-color:#1d1815 !important;color:#f5efe9 !important}',
      'select:focus,input:focus,textarea:focus{outline:none !important;border-color:#ff6a1a !important;box-shadow:0 0 0 2px rgba(255,106,26,.25)}',
      'input::placeholder,textarea::placeholder{color:rgba(245,239,233,.45) !important}',
      'input[type=file]{color:#f5efe9}',
      '.roomsbody{min-height:320px}',
      '.rpagehead{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
      '.rpagehead h2{margin:0;font-size:22px}',
      '.rlead{color:var(--muted,#9a9a9a);font-size:13px;line-height:1.7;margin:8px 0 16px}',
      '.roomsbody .rlist{max-height:none}',
      '.rchips{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 8px}',
      '.rchip{font:inherit;font-size:12px;padding:6px 10px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:#e8e0d8;cursor:pointer}',
      '.rchip.on{background:rgba(255,106,26,.18);border-color:var(--accent,#ff6a1a);color:#ffb083;font-weight:700}',
      '.rchip.ghost{background:transparent;color:#9a9a9a;border-style:dashed}',
      '.rbar{display:flex;gap:6px;margin-bottom:12px;flex-wrap:wrap}',
      '.rgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:18px}',
      '.rcard{position:relative;display:flex;flex-direction:column;gap:12px;padding:18px;border-radius:20px;background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.08)}',
      '.rctop{display:flex;align-items:center;gap:10px}',
      '.rclangico{width:36px;height:36px;flex:0 0 36px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(255,106,26,.16);border:1px solid rgba(255,106,26,.32);color:#ffb083;font-weight:800;font-size:17px;line-height:1}',
      '.rclang{flex:1;display:flex;align-items:baseline;gap:8px;min-width:0;flex-wrap:wrap}',
      '.rclangname{font-size:17px;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.rclevel{font-size:13px;font-weight:600;font-style:italic;color:#b6aca4;background:none;border:none;padding:0;white-space:nowrap}',
      '.rckind{font-size:13px;font-weight:700;color:#9a9a9a;white-space:nowrap}',
      '.rcgear{font:inherit;font-size:19px;line-height:1;flex:0 0 auto;background:transparent;border:none;color:#9a9a9a;cursor:pointer;padding:6px;border-radius:10px}',
      '.rctopic{font-size:15px;font-weight:700;line-height:1.55;color:#ff8a3d;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}',
      '.rcseats{display:flex;gap:14px;align-items:flex-start;padding:6px 2px 2px;overflow-x:auto;scrollbar-width:none;min-height:96px}',
      '.rcseats::-webkit-scrollbar{display:none}',
      '.rcseat{flex:0 0 74px;width:74px;display:flex;flex-direction:column;align-items:center;gap:6px}',
      '.rcseat .av{width:64px;height:64px;flex:0 0 64px;font-size:23px;box-shadow:0 0 0 2px rgba(255,255,255,.08)}',
      '.rcseat .rcpe{width:64px;height:64px;flex:0 0 64px;border-radius:50%;border:1px dashed rgba(255,255,255,.2)}',
      '.rcpc{font-size:12px;color:#8f8f8f;line-height:1;display:flex;align-items:center;gap:3px}',
      '.rcjoin{margin-top:auto;display:flex;align-items:center;justify-content:center;gap:8px;font:inherit;font-weight:800;font-size:16px;padding:14px;border-radius:14px;border:1px dashed rgba(34,197,94,.55);background:rgba(34,197,94,.10);color:#7ee2a8;cursor:pointer}',
      '.rcfull{margin-top:auto;display:flex;align-items:center;justify-content:center;gap:8px;font-size:15px;font-weight:700;padding:14px;border-radius:14px;border:1px dashed rgba(255,255,255,.22);background:rgba(255,255,255,.02);color:#8a8a8a}',
      '.rcmenu{position:absolute;top:34px;left:10px;z-index:3;display:flex;gap:6px;padding:6px;border-radius:12px;background:#201a16;border:1px solid rgba(255,255,255,.12)}',
      '.rrwrap{display:flex;flex-direction:column;gap:14px;padding:0 0 30px;min-height:calc(100vh - 110px)}',
      '.rrbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:rgba(20,17,16,.96);border-bottom:1px solid rgba(255,255,255,.12);border-radius:0;padding:10px 14px;width:100%;margin:0;flex:0 0 auto}',
      '.rrbar.fsbar{position:fixed;top:0;left:0;right:0;width:100%;z-index:140}',
      '@media(max-width:520px){.rgrid{grid-template-columns:1fr}.rcard{padding:16px}.rrbtn{width:52px;height:52px}}',
      '.rrbtn{width:56px;height:56px;border-radius:16px;border:1.5px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#e8e0d8;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:22px}',
      '.rrbtn:hover{border-color:rgba(255,255,255,.28)}',
      '.rrbtn.on{background:rgba(255,106,26,.18);border-color:rgba(255,106,26,.55);color:#ffb083}',
      '.rrbtn.off{background:rgba(239,68,68,.18);border-color:rgba(239,68,68,.5);color:#ffb4b4}',
      '.rrbtn.leave{background:#e2453a;border-color:transparent;color:#fff}',
      '.rrmeta{margin-inline-start:auto;text-align:end;min-width:0}',
      '.av.heroring,.pbav.heroring{padding:3px}',
      '.av.heroring img,.pbav.heroring img{border-radius:50%}',
      '.heroGal{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin:10px 0}',
      '.heroSw{width:42px;height:42px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.04);cursor:pointer;padding:0;position:relative}',
      '.heroSw.on{border-color:#ff6a1a;box-shadow:0 0 0 2px rgba(255,106,26,.45)}',
      '.heroRow{display:flex;gap:8px;margin:10px 0}',
      '.heroRow input{flex:1 1 auto;min-width:0;font:inherit;font-size:.8rem;color:#f5efe9;background:#1d1815;border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:8px 10px}',
      '.rrname{font-size:15px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.rrmsub{font-size:11px;color:#9a9a9a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.rrtimer{font-variant-numeric:tabular-nums;font-size:15px;font-weight:700;color:#ffb083;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.1);padding:8px 12px;border-radius:12px;letter-spacing:.5px}',
      '.rrstage{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;min-height:330px;border-radius:22px;background:radial-gradient(circle at 50% 42%,rgba(255,106,26,.12),rgba(255,255,255,.02) 62%);border:1px solid rgba(255,255,255,.07);padding:22px 14px}',
      '.rrbig{width:200px;height:200px;border-radius:50%;overflow:hidden;display:flex;align-items:center;justify-content:center;background:rgba(255,106,26,.2);color:#ffb083;font-size:72px;font-weight:800;box-shadow:0 0 0 8px rgba(255,106,26,.10),0 0 44px rgba(255,106,26,.22);transition:box-shadow .18s}',
      '.rrbig.speak{box-shadow:0 0 0 10px rgba(34,197,94,.20),0 0 50px rgba(34,197,94,.28)}',
      '.rrbig.wide{width:100%;max-width:820px;height:auto;aspect-ratio:16/9;border-radius:18px;box-shadow:0 0 0 4px rgba(255,106,26,.16),0 0 40px rgba(255,106,26,.18)}',
      '.rrbig.wide video{object-fit:contain}',
      '.rrbig img{width:100%;height:100%;object-fit:cover;display:block}',
      '.rrbig video{width:100%;height:100%;object-fit:cover;display:block;background:#000}',
      '.rrwho{font-size:20px;font-weight:700;color:#fff}',
      '.rrsub{font-size:13px;color:#9a9a9a}',
      '.rrsub.bad{color:#ffb4b4}',
      '.rrbody{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;align-items:start;min-width:0;max-width:100%}',
      '#pageRoom,#pageRoomBody,.rrwrap,.rrbody>*,.rrside,.rrbody,.rrtiles,.rrinfo,.rctop,.rrchatmsgs{min-width:0;max-width:100%}',
      '#pageRoom{overflow-x:clip}',
      '#rrMain{order:1}#rrSide{order:2}',
      '@media(min-width:900px){#rrMain{order:0}#rrSide{order:0}}',
      '.rrmain{min-width:0}',
      '.rrside{display:flex;flex-direction:column;gap:8px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07);border-radius:16px;padding:10px}',
      '.rrinfo{display:flex;flex-direction:column;gap:6px;border-bottom:1px solid rgba(255,255,255,.07);padding-bottom:8px}',
      '.rrttl{font-size:15px;font-weight:800;color:#fff}',
      '.rrminfo{font-size:11.5px;color:#a99c93}',
      '.rrplist{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}',
      '.rrpchip{display:inline-flex;align-items:center;gap:6px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.10);border-radius:999px;padding:3px 8px 3px 4px;font:inherit;font-size:11.5px;color:#f3e8de;cursor:pointer}',
      '.rrpchip .av{width:20px;height:20px;font-size:10px}',
      '@media(min-width:900px){.rrbody{grid-template-columns:340px minmax(0,1fr)}.rrside{position:sticky;top:56px;height:calc(100vh - 84px)}.rrchat{flex:1;min-height:0;display:flex;flex-direction:column}.rrchatmsgs{flex:1;overflow-y:auto;max-height:none!important}.rrcompose{flex:0 0 auto}}',
      '.pres{display:flex;align-items:center;gap:5px;font-size:11px;color:#7ee0a3;margin-top:2px}',
      '.pres .pdot{width:6px;height:6px;border-radius:50%;background:#37d67a;box-shadow:0 0 0 3px rgba(55,214,122,.18)}',
      '.rmeta.tap{display:flex;align-items:center;gap:5px}',
      '.rmeta .avxs{width:18px;height:18px;flex:0 0 18px;font-size:9px}',
      '.rmeta2{cursor:pointer;text-decoration:underline dotted}',
      '.rmuted{opacity:.55;font-style:italic}',
      '.rblk{display:none!important}',
      '.rrkickov{position:fixed;inset:0;z-index:700;background:rgba(0,0,0,.88);display:flex;align-items:center;justify-content:center;padding:20px}',
      '.rrkickbox{max-width:340px;width:100%;background:#1b1512;border:1px solid rgba(255,106,26,.4);border-radius:18px;padding:22px;text-align:center;display:flex;flex-direction:column;gap:10px}',
      '.rrkickt{font-size:17px;font-weight:800;color:#ff8a3d;letter-spacing:.01em}',
      '.rrkicks{font-size:14px;color:#e7e1db}',
      '.rcov{position:fixed;inset:0;background:rgba(0,0,0,.62);z-index:400;display:flex;align-items:flex-end;justify-content:center;padding:0}',
      '.rcbox{width:100%;max-width:460px;max-height:88vh;overflow-y:auto;background:#191310;border:1px solid rgba(255,255,255,.10);border-radius:18px 18px 0 0;padding:14px;display:flex;flex-direction:column;gap:10px}',
      '@media(min-width:640px){.rcov{align-items:center}.rcbox{border-radius:18px}}',
      '.rchead{display:flex;align-items:flex-start;gap:10px}',
      '.rcwho{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;align-items:flex-start}',
      '.rcname{font-size:17px;font-weight:800;color:#fff}',
      '.rcrole{font-size:10.5px;font-weight:800;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.10);color:#f0d9c8}',
      '.rcrole.own{background:linear-gradient(135deg,#ff6a1a,#ffb066);color:#1c0f08}',
      '.rcid{display:flex;align-items:center;gap:8px;font-size:11.5px;color:#a99c93;direction:ltr}',
      '.rcx{margin-inline-start:auto;background:transparent;border:0;color:#c9bdb4;font-size:18px;cursor:pointer;line-height:1}',
      '.rcpres{font-size:11px;color:#7ee0a3}',
      '.rcbio{font-size:13px;color:#d9cec6;line-height:1.6}',
      '.rcmeta{display:flex;flex-direction:column;gap:4px;border-top:1px solid rgba(255,255,255,.07);padding-top:8px}',
      '.rcmrow{display:flex;justify-content:space-between;gap:10px;font-size:12px}',
      '.rck{color:#a99c93}.rcv{color:#f3e8de;font-weight:700}',
      '.rcacts{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
      '.rcact{font:inherit;font-size:12.5px;font-weight:800;padding:10px 8px;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#f3e8de;cursor:pointer}',
      '.rcact.pri{background:linear-gradient(135deg,#ff6a1a,#ffb066);color:#1c0f08;border:0}',
      '.rcact.on{background:rgba(55,214,122,.16);border-color:rgba(55,214,122,.5);color:#9ff0c1}',
      '.rcact.warn{background:rgba(255,80,80,.12);border-color:rgba(255,80,80,.4);color:#ffb4b4}',
      '.rcmini{font:inherit;font-size:10.5px;padding:2px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:transparent;color:#e9ded6;cursor:pointer}',
      '.rcvol{display:flex;align-items:center;gap:8px;font-size:12px}',
      '.rcvol input[type=range]{flex:1;accent-color:#ff7a2a}',
      '.rcnote{font-size:11.5px;color:#a99c93}',
      '.rcload{font-size:12px;color:#a99c93;text-align:center;padding:14px 0}',
      '.rcstat{font-size:11.5px;color:#9ff0c1;min-height:14px}',
      '.rcempty{font-size:11px;color:#8d8d8d;margin:6px 0 2px}',
      '.rrbig.fs{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;border-radius:0;background:#000;z-index:120;margin:0}',
      '.rrbig.fs video{width:100%;height:100%;object-fit:contain;border-radius:0}',
      '.rrbar{position:fixed;top:0;left:0;right:0;z-index:200}',
      '.rrfsx{position:fixed;top:86px;left:18px;z-index:130;width:58px;height:58px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(0,0,0,.72);color:#fff;font-size:26px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 20px rgba(0,0,0,.45)}',
      '.rrfsx:active{transform:scale(.95)}',
      '.rrflip{position:fixed;top:86px;left:88px;z-index:130;width:58px;height:58px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(0,0,0,.72);color:#fff;font-size:30px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 20px rgba(0,0,0,.45)}',
      '.rrflip:active{transform:scale(.95)}',
      '.rrflip.on{background:rgba(255,106,26,.85);border-color:#ffb083;color:#fff}',
      '#rrVid.mirror{transform:scaleX(-1)}',
      '.rrtextnote{background:rgba(255,106,26,.10);border:1px solid rgba(255,106,26,.35);border-radius:14px;padding:14px 16px;margin:0 auto 12px;max-width:520px;text-align:center}',
      '.rrtexttitle{font-weight:700;color:#ffb27a;margin-bottom:6px}',
      '.rrtextsub{font-size:13px;color:#b9b9b9;line-height:1.7}',
      '.rckind.off{color:#8d8d8d}',
      '.rractions{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}',
      '.rrtiles{display:flex;gap:18px;overflow-x:auto;padding:6px 2px 10px;justify-content:flex-start;scrollbar-width:none}',
      '.rrtiles::-webkit-scrollbar{display:none}',
      '.rrtile{flex:0 0 94px;display:flex;flex-direction:column;align-items:center;gap:6px;padding:0;border-radius:0;background:none;border:none}',
      '.rrtile.speak .av,.rrtile.speak .rrtvid{box-shadow:0 0 0 3px rgba(34,197,94,.65)}',
      '.rrtile .av{width:88px;height:88px;flex:0 0 88px;font-size:29px;box-shadow:0 0 0 2px rgba(255,255,255,.08)}',
      '.rrseatempty{width:88px;height:88px;flex:0 0 88px;border-radius:50%;border:1px dashed rgba(255,255,255,.2)}',
      '.rrtvid{width:88px;height:88px;border-radius:50%;object-fit:cover;background:#000;display:block}',
      '.rrtname{font-size:12px;color:#f2ece6;max-width:92px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.rrtst{font-size:10px;color:#9a9a9a;text-align:center}',
      '#rrBig{display:none!important}',
      '.rrstage.hide{display:none!important}',
      '.rrstage{min-height:0!important;padding:4px 0 0}',
      '.rrtag{font-size:9px;font-weight:800;letter-spacing:.04em;padding:2px 6px;border-radius:999px;border:1px solid rgba(255,106,26,.45);color:#ffb083;background:rgba(255,106,26,.12);line-height:1.2}',
      '.rrtag.mod{border-color:rgba(96,165,250,.5);color:#93c5fd;background:rgba(96,165,250,.12)}',
      '.rrtag.guest{border-color:rgba(255,255,255,.25);color:#c9c2bb;background:rgba(255,255,255,.06)}',
      '.rapov{position:fixed;inset:0;z-index:520;background:rgba(0,0,0,.55);display:flex;align-items:flex-start;justify-content:flex-start;padding:12px}',
      '.rapbox{width:min(340px,94vw);max-height:88vh;overflow:auto;background:#15110e;border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:14px}',
      '.raphead{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}',
      '.rapttl{font-size:16px;font-weight:800;color:#f2ece6}',
      '.rapx{font:inherit;font-size:22px;line-height:1;background:transparent;border:none;color:#9a9a9a;cursor:pointer;padding:2px 8px}',
      '.rapgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px 8px}',
      '.rapt{display:flex;flex-direction:column;align-items:center;gap:6px;background:none;border:none;color:#e7e1db;font:inherit;font-size:11px;font-weight:700;cursor:pointer;padding:4px 2px;border-radius:12px}',
      '.rapt:active{background:rgba(255,255,255,.06)}',
      '.rapic{width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:20px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.09)}',
      '.rapic.on{background:rgba(255,106,26,.18);border-color:rgba(255,106,26,.45);color:#ffb083}',
      '.rapdiv{display:flex;align-items:center;gap:10px;margin:16px 0 12px;color:#9a9a9a;font-size:13px;font-weight:700}',
      '.rapdiv:before,.rapdiv:after{content:"";flex:1;height:1px;background:rgba(255,255,255,.12)}',
      '.raprow{display:flex;align-items:center;gap:8px;padding:8px 6px;border-bottom:1px solid rgba(255,255,255,.07)}',
      '.raprow:last-child{border-bottom:none}',
      '.rapnm{flex:1;font-size:13px;color:#e7e1db;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.rapback{font:inherit;font-size:13px;font-weight:700;background:none;border:none;color:#ffb083;cursor:pointer;padding:4px 0}',
      '.rapempty{font-size:12px;color:#8a8a8a;padding:8px 2px}',
      '.wbov{position:fixed;inset:0;z-index:600;background:#0d0b09;display:flex;flex-direction:column}',
      '.wbbar{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.1);flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}',
      '.wbbar::-webkit-scrollbar{display:none}',
      '.wbttl{font-weight:800;font-size:15px;color:#f2ece6;flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.wbbar .wbsw,.wbbar #wbClear,.wbbar .wbx{flex:0 0 auto}',
      '.wbbar #wbClear{white-space:nowrap}',
      '.wbsw{width:26px;height:26px;border-radius:50%;border:2px solid transparent;cursor:pointer;padding:0}',
      '.wbsw.on{border-color:#fff}',
      '.wbx{font:inherit;font-size:24px;line-height:1;background:none;border:none;color:#9a9a9a;cursor:pointer;padding:0 6px}',
      '.wbcv{flex:1;width:100%;display:block;touch-action:none;background:#0d0b09;cursor:crosshair}',
      '.rrchat{border-top:1px solid rgba(255,255,255,.08);padding-top:10px;display:flex;flex-direction:column;gap:8px}',
      '.rrchatmsgs{max-height:150px;overflow:auto;display:flex;flex-direction:column;gap:6px}',
      '.rrwrap .dmb{align-self:flex-end}',
      '.rrwrap .dmb.me{align-self:flex-start}',
      '.rrcompose{display:flex;gap:8px;align-items:flex-end}',
      '.rrcompose textarea{flex:1;min-height:40px;resize:vertical}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'formFix';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function roomsMount() {
    formFixCss();
    if (!window.__roomsHook) {
      window.__roomsHook = 1;
      window.addEventListener('hashchange', function () { setTimeout(function () { roomsRoute(); roomRoute(); }, 30); });
      setTimeout(function () { roomsRoute(); roomRoute(); }, 120);
    }
    var nav = document.querySelector('#nav .inner');
    if (nav && !nav.querySelector('a[data-r="rooms"]')) {
      var a = document.createElement('a');
      a.href = '#/rooms';
      a.setAttribute('data-r', 'rooms');
      a.textContent = 'الغرف';
      var admin = document.getElementById('navAdmin');
      if (admin) nav.insertBefore(a, admin); else nav.appendChild(a);
    }
    if (!document.getElementById('pageRooms')) {
      var main = document.querySelector('main');
      if (!main) return;
      var page = document.createElement('div');
      page.className = 'page';
      page.setAttribute('data-route', 'rooms');
      page.id = 'pageRooms';
      var sec = document.createElement('section');
      var wrap = el('div', 'wrap');
      wrap.style.padding = '26px 16px 70px';
      var head = el('div', 'rpagehead');
      head.appendChild(el('h2', null, 'غرف الكلام'));
      wrap.appendChild(head);
      wrap.appendChild(el('p', 'rlead', 'غرف نصية وصوتية بالألماني. اختار اللغة والمستوى وعدد الأماكن وادخل اتكلم. الغرف الصوتية لحد 6 أشخاص.'));
      var body = el('div', 'roomsbody');
      body.id = 'roomsPageBody';
      wrap.appendChild(body);
      sec.appendChild(wrap);
      page.appendChild(sec);
      main.appendChild(page);
    }
  }

  function roomsRoute() {
    roomsMount();
    var on = routeName() === 'rooms';
    var pg = document.getElementById('pageRooms');
    if (pg) pg.classList.toggle('on', on);
    if (on) {
      var others = document.querySelectorAll('.page[data-route]');
      for (var i = 0; i < others.length; i++) {
        if (others[i].id !== 'pageRooms') others[i].classList.remove('on');
      }
    }
    var fab = document.getElementById('circleBtn');
    if (fab) { fab.style.display = ''; fab.classList.toggle('up', !!on); }
    var myLink = document.querySelector('#nav .inner a[data-r="rooms"]');
    if (myLink) {
      if (on) {
        var links = document.querySelectorAll('#nav .inner a');
        for (var j = 0; j < links.length; j++) links[j].classList.remove('active');
        myLink.classList.add('active');
      } else {
        myLink.classList.remove('active');
      }
    }
    ROOM.page = on;
    if (on) { panelCss(); roomsLiveStart(); roomsLoad(); }
    else if (V.room && routeName().indexOf('room/') !== 0) { vStop(); }
  }


  /* ---------------- language switch (AR <-> EN) ---------------- */
  var I18N = { lang: 'ar', dict: {"السبورة": "Whiteboard", "امسح الكل": "Clear all", "التطبيقات والأدوات": "Apps and tools", "يوتيوب": "YouTube", "سبوتيفاي": "Spotify", "سبورة": "Whiteboard", "مستند": "Document", "بث": "Stream", "لعبة فيديو": "Video game", "ألعاب جماعية": "Group games", "مشاهدة مع بعض": "Watch together", "أدوات": "Tools", "مايك ذكي": "Smart mic", "كاميرا ذكية": "Smart camera", "حماية IP": "IP protection", "قايمة المشرفين": "Moderators", "قايمة المحظورين": "Blocked list", "قايمة المطرودين": "Kicked list", "← رجوع": "← Back", "تعديل الغرفة": "Edit room", "مفيش حد محظور عندك.": "Nobody is blocked.", "مفيش حد اتطرد من الغرفة دي.": "Nobody has been kicked from this room.", "بنحمّل…": "Loading…", "حوّلها لغرفة نصية": "Turn it into a text room", "بيحوّلها…": "Switching…", "حوّلها لغرفة صوتية": "Switch to voice room", "الرئيسية": "Home", "الكلمات": "Words", "التجميعات": "Groups", "الأساسيات": "Basics", "الحروف": "Letters", "الأفعال": "Verbs", "القواعد": "Grammar", "الاختبار": "Quiz", "تقدمي": "Progress", "المجتمع": "Community", "الأدمن": "Admin", "المساعد": "Assistant", "بنساعدك في الألماني": "I help you with German", "بنساعدك في الفرنساوي": "I help you with French", "بنساعدك في الإسباني": "I help you with Spanish", "اسألني عن أي كلمة أو قاعدة في الكورس اللي بتتعلمه، وأنا أشرحلك بالعربي وبأمثلة من نفس اللغة.": "Ask me about any word or rule in the course you are learning, and I will explain it in Arabic with examples from that language.", "اكتب سؤالك هنا…": "Type your question here…", "سؤالك": "Your question", "ابعت": "Send", "دخول": "Sign in", "اتفرج على الكلمات": "Open the words", "كلمة من الدفتر": "word from the notebook", "حرف بالأمثلة": "letter with examples", "فعل يومي": "daily verb", "3 خطوات": "3 steps", "وضع المراجعة": "review mode", "الضمائر": "Pronouns", "مثال على كل حالة": "An example of each case", "تصريف الفعل": "Conjugation", "الحالتين": "The two cases", "النطق": "Pronunciation", "أدوات الاستفهام": "Question words", "الغرف": "Rooms", "الغرف المفتوحة": "Open rooms", "+ غرفة": "+ Room", "تحديث": "Refresh", "الأحدث": "Newest", "الكل": "All", "المتاحة فقط": "Available only", "انضم واتكلم": "Join and talk", "ادخل الغرفة": "Enter room", "انضم للشات": "Join the chat", "ادخل الشات": "Enter the chat", "الغرفة مليانة": "Room is full", "اقفل الغرفة": "Close room", "إلغاء": "Cancel", "اسم الغرفة": "Room name", "صوتية": "Voice", "نصية": "Text", "شغّل المايك": "Turn the mic on", "جرّب المايك تاني": "Try the mic again", "الكاميرا": "Camera", "المايك": "Mic", "مشاركة الشاشة": "Share screen", "خروج": "Leave", "الملف الشخصي": "Profile", "البروفايل": "Profile", "الأصدقاء": "Friends", "أصدقاء": "Friends", "الرسائل": "Messages", "احفظ": "Save", "احفظ الاسم": "Save the name", "تعديل": "Edit", "حذف": "Delete", "إرسال": "Send", "الشات العام": "Global chat", "اكتب رسالة": "Write a message", "عضو": "member", "أعضاء": "members", "فاضية": "empty", "متصل": "online", "بيتصل…": "connecting…", "المايك مكتوم": "mic muted", "ساكت": "quiet", "بيتكلم دلوقتي": "speaking now", "الكاميرا شغالة": "camera on", "بتشارك شاشتك": "sharing your screen", "انت": "you", "اقفل الكاميرا": "Turn the camera off", "شغّل الكاميرا": "Turn the camera on", "اقفل المشاركة": "Stop sharing", "شارك الشاشة": "Share the screen", "اكتم المايك": "Mute the mic", "حوّلها لغرفة صوتية": "Turn it into a voice room", "بيحوّلها…": "Converting…", "دي غرفة نصية — مفيش صوت ولا كاميرا فيها": "This is a text room — no audio or camera here", "الكلام هنا بالكتابة في الشات تحت. عشان تتكلم بالصوت، حوّلها لغرفة صوتية.": "You talk here by typing in the chat below. To talk with voice, turn it into a voice room.", "دي أول مرة تدخل غرفة صوتية. لما تدوس «شغّل المايك» المتصفح هيسألك تسمح بالمايك.": "This is your first voice room. When you press \"Turn the mic on\", the browser will ask you to allow the mic.", "المتصفح مش سامح بالمايك. اسمح بالمايك من إعدادات الموقع وجرب تاني. دلوقتي تقدر تسمع بس.": "The browser is not allowing the mic. Allow it in the site settings and try again. For now you can only listen.", "المتصفح مش سامح بالكاميرا. اسمح بها من إعدادات الموقع وجرب تاني.": "The browser is not allowing the camera. Allow it in the site settings and try again.", "مش قادر أوصل بالصوت — الشبكة سادة الاتصال. جرّب تشغّل المايك تاني.": "Cannot connect the audio — the network is blocking it. Try turning the mic on again.", "مشاركة الشاشة اتلغت أو المتصفح رفضها.": "Screen sharing was cancelled or refused by the browser.", "المايك مقفول — دوس على المايك عشان تتكلم": "Mic is off — press the mic to talk", "دي غرفة نصية: الكلام بالكتابة في الشات تحت. الصوت والكاميرا في الغرف الصوتية.": "This is a text room: you talk by typing in the chat below. Voice and camera live in voice rooms.", "غرفة نصية · اتكلم في الشات تحت": "Text room · talk in the chat below", "غرفة": "Room", "أخرى": "Other", "9 ضمائر · 3 حالات": "9 pronouns · 3 cases", "الضمير": "Pronoun", "فاعل": "subject", "مفعول به": "direct object", "مفعول تاني": "second object", "أنا": "I", "أنت": "you", "هو": "he", "هي": "she", "هو / هي (لحاجة)": "it (for a thing)", "إحنا": "we", "أنتم": "you (plural)", "هم": "they", "حضرتك (رسمي)": "you (formal)", "أنا تعبان.": "I am tired.", "هو بيحبني.": "He loves me.", "هي بتساعدني.": "She helps me.", "الحالة الأولى (Nominativ) للفاعل، والتانية (Akkusativ) للمفعول به، والتالتة (Dativ) بتيجي مع أفعال زي helfen (يساعد) وgeben (يدّي) ومع حروف زي mit وbei. لاحظ إن er بتبقى ihn / ihm، وsie (هي) بتبقى sie / ihr.": "The first case (Nominativ) is for the subject, the second (Akkusativ) for the direct object, and the third (Dativ) comes with verbs like helfen (to help) and geben (to give) and with prepositions like mit and bei. Notice that er becomes ihn / ihm, and sie (she) becomes sie / ihr.", "9 ضمائر · [[-e / -st / -t / -en]]": "9 pronouns · [[-e / -st / -t / -en]]", "النهاية": "ending", "التصريف": "conjugation", "فعل منتظم: lernen (يتعلّم)": "A regular verb: lernen (to learn)", "أنا بتعلّم ألماني.": "I am learning German.", "أنت بتتعلّم ألماني.": "You are learning German.", "هو بيتعلّم ألماني.": "He is learning German.", "هي بتتعلّم ألماني.": "She is learning German.", "إحنا بنتعلّم ألماني.": "We are learning German.", "أنتم بتتعلّموا ألماني.": "You are learning German.", "هم بيتعلّموا ألماني.": "They are learning German.", "الفعل المنتظم = جذر الفعل + النهاية: [[lern + e / st / t / en]]. er و sie و es و ihr كلهم نهايتهم [[-t]]، و wir و sie (هم) و Sie (حضرتك) نهايتهم [[-en]]. يعني [[Sie lernen Deutsch]] هي نفس صيغة «هم» بالظبط.": "A regular verb = stem + ending: [[lern + e / st / t / en]]. er, sie, es and ihr all take [[-t]], and wir, sie (they) and Sie (formal you) take [[-en]]. So [[Sie lernen Deutsch]] is exactly the same form as «they learn».", "لو الجذر خالص بـ [[t]] أو [[d]] بنزوّد [[e]] عشان النطق: [[du arbeitest]]، [[er arbeitet]]. والأفعال الشاذة بتغيّر الحرف في du و er / sie / es بس: [[fahren → du fährst]]، [[sehen → du siehst]].": "When the stem ends in [[t]] or [[d]] we add [[e]] for pronunciation: [[du arbeitest]], [[er arbeitet]]. Strong verbs change their vowel in du and er / sie / es only: [[fahren → du fährst]], [[sehen → du siehst]].", "2 حالات · [[40]] مثال": "2 cases · [[40]] examples", "**الأكوزاتيف (Akkusativ)** = المفعول به المباشر، يعني الحاجة اللي الفعل واقع عليها. أسهل طريقة تعرفه: اسأل «بيعمل إيه؟ / بيشوف إيه؟».": "**The accusative (Akkusativ)** is the direct object: the thing the verb acts on. The quickest test is to ask «doing what? / seeing what?».", "**الداتيف (Dativ)** = المفعول التاني، يعني الشخص اللي الفعل أو الحاجة بتوصله. أسهل طريقة تعرفه: اسأل «بيساعد مين؟ / بيدّي مين؟».": "**The dative (Dativ)** is the second object: the person the action or the thing reaches. The quickest test is to ask «helping whom? / giving to whom?».", "الأداة بتتغير إزاي": "How the article changes", "الاسم": "Noun", "مذكر": "masculine", "مؤنث": "feminine", "محايد": "neuter", "جمع": "plural", "في الداتيف الجمع بياخد [[n]] زيادة على الاسم نفسه: [[die Kinder]] بتبقى [[den Kindern]].": "In the dative plural the noun itself adds [[n]]: [[die Kinder]] becomes [[den Kindern]].", "أفعال بتاخد Dativ": "Verbs that take the dative", "يساعد": "to help", "<span class=\"ctag\">Dativ</span> بساعد أخويا.": "<span class=\"ctag\">Dativ</span> I help my brother.", "يشكر": "to thank", "<span class=\"ctag\">Dativ</span> بشكرك على المساعدة.": "<span class=\"ctag\">Dativ</span> I thank you for the help.", "يعجب": "to please / appeal to", "<span class=\"ctag\">Dativ</span> العربية عاجباني.": "<span class=\"ctag\">Dativ</span> I like the car.", "يكون بتاع": "to belong to", "<span class=\"ctag\">Dativ</span> الكتاب بتاع أختي.": "<span class=\"ctag\">Dativ</span> The book belongs to my sister.", "يناسب / على المقاس": "to fit / be the right size", "<span class=\"ctag\">Dativ</span> الجزم مش على مقاسي.": "<span class=\"ctag\">Dativ</span> The shoes do not fit me.", "طعمه يبقى حلو": "it should taste good", "<span class=\"ctag\">Dativ</span> القهوة عاجباني طعمها.": "<span class=\"ctag\">Dativ</span> I like the taste of the coffee.", "يردّ على": "to answer", "<span class=\"ctag\">Dativ</span> برد على المدرس.": "<span class=\"ctag\">Dativ</span> I answer the teacher.", "يهنّي": "to congratulate", "<span class=\"ctag\">Dativ</span> بنهنيك بعيد ميلادك.": "<span class=\"ctag\">Dativ</span> We congratulate you on your birthday.", "يتبع": "to follow", "<span class=\"ctag\">Dativ</span> الكلب بيتبعني.": "<span class=\"ctag\">Dativ</span> The dog follows me.", "يصدّق (شخص)": "to believe (a person)", "<span class=\"ctag\">Dativ</span> أنا مصدقك.": "<span class=\"ctag\">Dativ</span> I believe you.", "أفعال بتاخد Akkusativ": "Verbs that take the accusative", "عنده": "he has", "<span class=\"ctag\">Akkusativ</span> عندي كلب.": "<span class=\"ctag\">Akkusativ</span> I have a dog.", "يشوف": "to see", "<span class=\"ctag\">Akkusativ</span> إحنا شايفين فيلم.": "<span class=\"ctag\">Akkusativ</span> We are watching a film.", "يشتري": "to buy", "<span class=\"ctag\">Akkusativ</span> بشتري تفاحة.": "<span class=\"ctag\">Akkusativ</span> I am buying an apple.", "ياكل": "to eat", "<span class=\"ctag\">Akkusativ</span> بناكل الكيكة.": "<span class=\"ctag\">Akkusativ</span> We eat the cake.", "يشرب": "to drink", "<span class=\"ctag\">Akkusativ</span> هو بيشرب شاي.": "<span class=\"ctag\">Akkusativ</span> He is drinking tea.", "يقرا": "to read", "<span class=\"ctag\">Akkusativ</span> بقرا الكتاب.": "<span class=\"ctag\">Akkusativ</span> I read the book.", "يكتب": "to write", "<span class=\"ctag\">Akkusativ</span> بكتب جواب.": "<span class=\"ctag\">Akkusativ</span> I write a letter.", "يحتاج": "to need", "<span class=\"ctag\">Akkusativ</span> محتاج قلم.": "<span class=\"ctag\">Akkusativ</span> I need a pen.", "يلاقي": "to find", "<span class=\"ctag\">Akkusativ</span> مش لاقي المفتاح.": "<span class=\"ctag\">Akkusativ</span> I cannot find the key.", "يحب": "to love", "<span class=\"ctag\">Akkusativ</span> بحب عيلتي.": "<span class=\"ctag\">Akkusativ</span> I love my family.", "حروف جر بتجبر Akkusativ": "Prepositions that take the accusative", "<span class=\"ctag\">Akkusativ</span> من خلال / في وسط — بنمشي في الجنينة.": "<span class=\"ctag\">Akkusativ</span> through / in the middle of — we walk through the park", "<span class=\"ctag\">Akkusativ</span> لـ / عشان — الهدية دي ليك.": "<span class=\"ctag\">Akkusativ</span> for — this present is for you", "<span class=\"ctag\">Akkusativ</span> ضد — بنلعب ضد الفريق التاني.": "<span class=\"ctag\">Akkusativ</span> against — we play against the other team", "<span class=\"ctag\">Akkusativ</span> من غير — بشرب قهوة من غير سكر.": "<span class=\"ctag\">Akkusativ</span> without — I drink coffee without sugar", "<span class=\"ctag\">Akkusativ</span> حوالين / الساعة — قاعدين حوالين الترابيزة.": "<span class=\"ctag\">Akkusativ</span> around / o'clock — sitting around the table", "حروف جر بتجبر Dativ": "Prepositions that take the dative", "<span class=\"ctag\">Dativ</span> من (جوه) — أنا من مصر.": "<span class=\"ctag\">Dativ</span> from (inside) — I am from Egypt", "<span class=\"ctag\">Dativ</span> عند — ساكن عند عيلتي.": "<span class=\"ctag\">Dativ</span> at / with — I live with my family", "<span class=\"ctag\">Dativ</span> مع — بروح بالأتوبيس.": "<span class=\"ctag\">Dativ</span> with — I go by bus", "<span class=\"ctag\">Dativ</span> بعد / ناحية — بعد الأكل بنروح نتمشى.": "<span class=\"ctag\">Dativ</span> after / towards — after the meal we go for a walk", "<span class=\"ctag\">Dativ</span> من (وقت) — بتعلم ألماني من سنة.": "<span class=\"ctag\">Dativ</span> for (time) — I have been learning German for a year", "<span class=\"ctag\">Dativ</span> من (شخص) — دي هدية من والدي.": "<span class=\"ctag\">Dativ</span> from (a person) — this is a gift from my father", "<span class=\"ctag\">Dativ</span> لـ / عند — رايح عند تيتا.": "<span class=\"ctag\">Dativ</span> to / at — I am going to grandma's", "حروف بتاخد الحالتين": "Prepositions that take both cases", "[[in · auf · an · über · unter · vor · hinter · neben · zwischen]] لو فيه حركة واتجاه (رايح فين) تاخد **Akkusativ**، ولو فيه مكان ثابت (فين) تاخد **Dativ**.": "[[in · auf · an · über · unter · vor · hinter · neben · zwischen]] take the **accusative** with movement towards a place (going where), and the **dative** with a fixed place (where).", "<span class=\"ctag\">Akkusativ</span> أنا رايح المدرسة · حركة": "<span class=\"ctag\">Akkusativ</span> I am going to school · movement", "<span class=\"ctag\">Dativ</span> أنا في المدرسة · مكان ثابت": "<span class=\"ctag\">Dativ</span> I am at school · fixed place", "<span class=\"ctag\">Akkusativ</span> بحط الكتاب على الترابيزة · حركة": "<span class=\"ctag\">Akkusativ</span> I put the book on the table · movement", "<span class=\"ctag\">Dativ</span> الكتاب على الترابيزة · مكان ثابت": "<span class=\"ctag\">Dativ</span> The book is on the table · fixed place", "فعل واحد ومعاه الحالتين": "One verb, both cases", "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> بدّي الطفل الكورة": "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> I give the child the ball", "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> بهدّي أمي كتاب": "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> I give my mother a book", "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> المدرس بيشرح للعيال الجرامر": "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> The teacher explains the grammar to the children", "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> بوريك الصورة": "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> I show you the picture", "الفعل اللي بيدّي حاجة لحد بياخد الاتنين مع بعض: الشخص **Dativ** والحاجة **Akkusativ**. ولو مش متأكد من فعل، شوفه في صفحة الأفعال أو اسأل نفسك: بيوصّل حاجة لشخص؟": "A verb that gives something to someone takes both objects at once: the person in the **dative** and the thing in the **accusative**. If you are unsure about a verb, look it up on the verbs page or ask yourself: does it pass something to a person?", "12 أداة · [[44]] مثال": "12 words · [[44]] examples", "مين": "who", "مين ده؟": "Who is this?", "هو مين؟": "Who is he?", "هي مين؟": "Who is she?", "أنتم مين؟": "Who are you?", "حضرتك مين؟": "Who are you?", "إيه": "what", "بتعمل إيه؟": "What are you doing?", "أنا بعمل إيه؟": "What am I doing?", "بنعمل إيه النهاردة؟": "What are we doing today?", "أنتم بتعملوا إيه؟": "What are you doing?", "فين": "where", "بتسكن فين؟": "Where do you live?", "هو ساكن فين؟": "Where does he live?", "هي ساكنة فين؟": "Where does she live?", "إحنا فين؟": "Where are we?", "إمتى": "when", "هتيجي إمتى؟": "When will you come?", "بوصل إمتى؟": "When do I arrive?", "إحنا جايين إمتى؟": "When are we coming?", "هي جاية إمتى؟": "When is she coming?", "بيبدأ إمتى؟": "When does it start?", "ليه": "why", "بتتعلم ألماني ليه؟": "Why are you learning German?", "بنتعلم ألماني ليه؟": "Why are we learning German?", "أنتم بتتعلموا ألماني ليه؟": "Why are you learning German?", "إزاي": "how", "اسمك إيه؟": "What is your name?", "حضرتك اسمك إيه؟": "What is your name?", "أوصل لمحطة القطر إزاي؟": "How do I get to the train station?", "اسمه إيه؟": "What is his name?", "منين": "from where", "إنت منين؟": "Where are you from?", "أنتم منين؟": "Where are you from?", "حضرتك منين؟": "Where are you from?", "رايح فين": "where to", "رايح فين؟": "Where are you going?", "إحنا رايحين فين؟": "Where are we going?", "هو رايح فين؟": "Where is he going?", "أنتم رايحين فين؟": "Where are you going?", "بكام (لحاجة مش معدودة)": "how much (for things you do not count)", "ده بكام؟": "How much is this?", "معانا كام فلوس؟": "How much money do we have?", "عندكم وقت قد إيه؟": "How much time do you have?", "كام واحد (للمعدود)": "how many (for things you count)", "عندك كام طفل؟": "How many children do you have?", "بنتكلم كام لغة؟": "How many languages do we speak?", "حضرتك عندك كام طفل؟": "How many children do you have?", "أنهي": "which", "بتقرا أنهي كتاب؟": "Which book are you reading?", "بنشوف أنهي فيلم؟": "Which film are we watching?", "أنتم بتقروا أنهي كتاب؟": "Which book are you reading?", "بتاع مين": "whose", "دي شنطة مين؟": "Whose bag is this?", "معاكم كتاب مين؟": "Whose book do you have?", "ده موبايل مين؟": "Whose phone is this?", "welcher مع المذكر، welche مع المؤنث والجمع، welches مع المحايد. وwessen معناها «بتاع مين» وبعدها الاسم على طول.": "welcher for masculine, welche for feminine and plural, welches for neuter. wessen means «whose» and the noun follows it directly.", "نفس السؤال بيتصرّف مع كل ضمير: [[Was mache ich? · Was machst du? · Was macht er? · Was machen wir? · Was macht ihr? · Was machen Sie?]] — أداة الاستفهام ثابتة، والفعل هو اللي بيتغير مع الضمير.": "The same question moves across the pronouns: [[Was mache ich? · Was machst du? · Was macht er? · Was machen wir? · Was macht ihr? · Was machen Sie?]] — the question word stays fixed, the verb is what changes with the pronoun.", "الأرقام": "Numbers", "[[0 → 1.000.000]]": "[[0 → 1.000.000]]", "[[0 — 12]]": "[[0 — 12]]", "[[13 — 19]]": "[[13 — 19]]", "العشرات": "Tens", "مثال على القلب": "An example with inversion", "من 21 لفوق بيتقلب الترتيب: الوحدة الأول، بعدها [[und]] (يعني «و»)، وبعدها العشرة. فـ«واحد وعشرين» بتتقال بالعكس: واحد + و + عشرين.": "From 21 upwards the order flips: the unit first, then [[und]] («and»), then the ten. So «one and twenty» comes out backwards: one + and + twenty.", "واحد وعشرين = 21": "twenty-one = 21", "اتنين وعشرين · خمسة وتلاتين": "twenty-two · thirty-five", "المية والألف والمليون": "Hundred, thousand, million", "المية والألف بيفضلوا زي ما هما، لكن المليون اسم مؤنث.": "Hundert and Tausend stay as they are, but Million is a feminine noun.", "مليون · ملايين": "million · millions", "استخدامات كل يوم": "Everyday uses", "عندي اتنين وعشرين سنة.": "I am twenty-two years old.", "ده بخمسة يورو وخمسين.": "It is five euros fifty.", "الساعة سبعة ونص (نص الساعة التمانية).": "It is half past seven (half to eight).", "أيام الأسبوع": "Days of the week", "7 أيام + الويك إند": "7 days + the weekend", "الاثنين": "Monday", "الثلاثاء": "Tuesday", "الأربعاء": "Wednesday", "الخميس": "Thursday", "الجمعة": "Friday", "السبت": "Saturday", "الأحد": "Sunday", "الويك إند (السبت والأحد)": "the weekend (Saturday and Sunday)", "يوم معيّن ويوم متكرر": "a particular day and a repeated day", "قبل اليوم بنحط [[am]] لما نتكلم عن يوم معيّن، وبنزوّد [[s]] على اليوم لما يكون متكرر كل أسبوع.": "Before a day we use [[am]] when we mean one particular day, and we add [[s]] to the day when it repeats every week.", "يوم الاثنين عندي ألماني.": "On Monday I have German.", "كل يوم اثنين مش بشتغل.": "Every Monday I do not work.", "أيام الأسبوع كلها مذكرة وبتتكتب بحرف كبير في أولها.": "The days of the week are all masculine and take a capital letter in German.", "الاثنين · الجمعة": "Monday · Friday", "الألوان": "Colours", "[[11]] لون + [[die Farbe]]": "[[11]] colours + [[die Farbe]]", "أحمر": "red", "الطماطم حمرا.": "The tomato is red.", "أزرق": "blue", "السما زرقا.": "The sky is blue.", "أخضر": "green", "العشب أخضر.": "The grass is green.", "أصفر": "yellow", "الشمس صفرا.": "The sun is yellow.", "أسود": "black", "قطتي سودا.": "My cat is black.", "أبيض": "white", "التلج أبيض.": "The snow is white.", "رمادي": "grey", "الفيل رمادي.": "The elephant is grey.", "بني": "brown", "الترابيزة بني.": "The table is brown.", "برتقاني": "orange", "البرتقانة برتقاني.": "The orange is orange.", "وردي": "pink", "القميص وردي.": "The shirt is pink.", "بنفسجي": "purple", "الزهرة بنفسجي.": "The flower is purple.", "اللون": "colour", "بتحب أنهي لون؟": "Which colour do you like?", "اللون بعد [[sein]] بيفضل زي ما هو، لكن لو جيت قبل الاسم بياخد نهاية.": "A colour after [[sein]] stays as it is, but before a noun it takes an ending.", "العربية حمرا · العربية الحمرا": "The car is red · the red car", "تكوين الجملة": "Sentence structure", "6 قواعد": "6 rules", "الفعل في المكان التاني": "The verb in second position", "في الجملة العادية الفعل بيقعد في المكان التاني دايمًا. أول مكان ممكن يكون الفاعل أو الزمان أو أي حاجة، والفعل يجي بعدهم على طول، والفاعل يتحرك بعد الفعل لو مش في الأول.": "In a normal sentence the verb always sits in second position. The first position can be the subject, a time, or anything else; the verb follows immediately, and the subject moves behind the verb if it is not first.", "أنا بتعلم ألماني كل يوم.": "I learn German every day.", "كل يوم أنا بتعلم ألماني.": "Every day I learn German.", "السؤال اللي جوابه آه أو لأ": "Yes/no questions", "السؤال اللي جوابه آه أو لأ بيبدأ بالفعل، وبعده الفاعل. مفيش do/does زي الإنجليزي، الفعل نفسه بيروح الأول.": "A yes/no question starts with the verb, then the subject. There is no do/does as in English: the verb itself moves to the front.", "بتتعلم ألماني؟": "Are you learning German?", "هتيجي بكرة؟": "Will you come tomorrow?", "سؤال الاستفهام": "Question-word questions", "سؤال الاستفهام بيبدأ بأداة الاستفهام، وبعدها الفعل على طول، وبعدها الفاعل. نفس ترتيب الجملة العادية بس الأداة واخدة أول مكان.": "A question-word question starts with the question word, then the verb, then the subject. Same order as a normal sentence, except the question word takes first place.", "القطر بييجي إمتى؟": "When does the train come?", "النفي: nicht و kein": "Negation: nicht and kein", "[[nicht]] بتنفي الفعل أو الصفة أو اسم معاه أداة تعريف أو ضمير ملكية. [[kein]] بتيجي قبل اسم معاه [[ein]] أو من غير أداة خالص، وبتتصرف زي ein: [[kein]] للمذكر والمحايد، [[keine]] للمؤنث والجمع.": "[[nicht]] negates a verb, an adjective, or a noun with a definite article or a possessive. [[kein]] comes before a noun with [[ein]] or with no article at all, and takes the same endings as ein: [[kein]] for masculine and neuter, [[keine]] for feminine and plural.", "أنا مش فاهم ده.": "I do not understand this.", "معنديش وقت.": "I have no time.", "الترتيب: زمان، طريقة، مكان": "Order: time, manner, place", "لو الجملة فيها زمان ومكان، الترتيب المعتاد: الزمان (إمتى) الأول، بعدين الطريقة (إزاي)، بعدين المكان (فين). مش زي العربي، فخد بالك من الترتيب ده.": "When a sentence has both a time and a place, the usual order is time (when) first, then manner (how), then place (where). Arabic does not do this, so watch the order.", "أنا رايح بكرة بالأتوبيس برلين.": "Tomorrow I am going to Berlin by bus.", "هي رايحة النهاردة بسرعة البيت.": "Today she is going home quickly.", "الأفعال المنفصلة": "Separable verbs", "أفعال زي [[aufstehen]] و[[anfangen]] و[[einkaufen]] بينفصلوا: الجزء اللي بيتصرف بيقعد في المكان التاني، والباقي بيروح آخر الجملة.": "Verbs like [[aufstehen]], [[anfangen]] and [[einkaufen]] split: the part that conjugates sits in second position and the rest goes to the end of the sentence.", "بصحى الساعة سبعة.": "I wake up at seven.", "الفيلم بيبدأ الساعة تمانية.": "The film starts at eight.", "يكون": "to be", "عنده / يملك": "to have", "يمشي / يروح": "to go / to walk", "يجي": "to come", "يعمل": "to do / to make", "يتكلم": "to speak", "يشتغل": "to work", "يسكن": "to live (to reside)", "يسوق / يروح بمواصلة": "to drive / to go by vehicle", "يتعلم / يذاكر": "to learn / to study", "يفهم": "to understand", "ينام": "to sleep", "يقوم من النوم": "to get up", "يلعب": "to play", "يدي": "to give", "ياخد": "to take", "يسأل": "to ask", "يدفع": "to pay", "اسمه / يتسمى": "to be called", "يطير / يسافر بالطيارة": "to fly", "يجري / يمشي بسرعة": "to run / to walk fast", "يسمع": "to hear / to listen", "يجيب / يوصّل": "to bring", "يبيع": "to sell", "يفتح": "to open", "يقفل": "to close", "يدوّر على": "to look for", "يستنى": "to wait", "يبدأ": "to begin", "يخلص / ينتهي": "to end", "يستخدم": "to use", "يشرح": "to explain", "يتمرّن": "to practise", "يعيد / يكرر": "to repeat", "يبدأ (حاجة)": "to start (something)", "يبطّل / يوقف": "to stop", "يقدر": "can / to be able to", "لازم": "must / to have to", "عايز": "to want", "مسموح له": "may / to be allowed to", "المفروض": "should / ought to", "يحب / يعجبه": "to like", "يعرف (معلومة)": "to know (a fact)", "يبقى / يصبح": "to become", "يفضل / يقعد": "to stay", "يشيل / يلبس": "to wear / to carry", "يقابل": "to meet", "يفكر": "to think", "يعتقد / يصدّق": "to believe", "يتصل بـ": "to call (by phone)", "يتسوّق": "to shop", "يطبخ": "to cook", "عندي عربية.": "I have a car.", "أنا رايح المدرسة.": "I am going to school.", "أنا من مصر.": "I come from Egypt.", "أنا بعمل الواجب.": "I am doing the homework.", "أنا باكل تفاحة.": "I am eating an apple.", "هو بيشرب قهوة.": "He is drinking coffee.", "أنا بتكلم ألماني شوية.": "I speak a little German.", "أنا بشتغل في القاهرة.": "I work in Cairo.", "أنا ساكن في برلين.": "I live in Berlin.", "أنا بشتري عيش.": "I am buying bread.", "أنا بروح بالأتوبيس.": "I go by bus.", "هو بيقرا كتاب.": "He is reading a book.", "أنا بكتب إيميل.": "I am writing an email.", "أنا بتعلم ألماني.": "I am learning German.", "أنا مش فاهمك.": "I do not understand you.", "أنا شايف الأتوبيس.": "I see the bus.", "هو بينام ٨ ساعات.": "He sleeps eight hours.", "أنا بصحى الساعة ٧.": "I get up at seven.", "هو بيلعب كورة.": "He plays football.", "أنا محتاج مساعدة.": "I need help.", "هو بيديني الكتاب.": "He gives me the book.", "أنا باخد الأتوبيس.": "I take the bus.", "تقدر تساعدني؟": "Can you help me?", "أنا بسأل المدرس.": "I ask the teacher.", "أنا بدفع بالكارت.": "I pay by card.", "اسمي علي.": "My name is Ali.", "إحنا مسافرين ألمانيا بالطيارة.": "We are flying to Germany.", "هو بيجري كل صباح.": "He runs every morning.", "بسمع موسيقى.": "I am listening to music.", "هجيبلك قهوة.": "I will bring you a coffee.", "هو بيبيع عربيته.": "He is selling his car.", "بفتح الشباك.": "I open the window.", "المحل بيقفل الساعة تمانية.": "The shop closes at eight.", "بدوّر على مفتاحي.": "I am looking for my key.", "مش لاقي الكتاب.": "I cannot find the book.", "مستني الأتوبيس.": "I am waiting for the bus.", "الكورس بيبدأ الساعة تسعة.": "The course begins at nine.", "الحصة بتخلص الساعة عشرة.": "The lesson ends at ten.", "بستخدم الموبايل.": "I use the phone.", "المدرس بيشرح الجرامر.": "The teacher explains the grammar.", "بتمرّن ألماني كل يوم.": "I practise German every day.", "ممكن تعيدها تاني لو سمحت؟": "Could you repeat that, please?", "لو سمحت بطّل الدوشة دي.": "Please stop that noise.", "أقدر أتكلم ألماني كويس.": "I can speak German well.", "لازم أشتغل النهاردة.": "I have to work today.", "عايزين نسافر برلين.": "We want to travel to Berlin.", "مسموح أدخّن هنا؟": "May I smoke here?", "المفروض تشرب مية أكتر.": "You should drink more water.", "بحب القهوة.": "I like coffee.", "أنا مش عارف ده.": "I do not know that.", "هو هيبقى دكتور.": "He is becoming a doctor.", "هقعد في البيت النهاردة.": "I am staying at home today.", "هي لابسة جاكيت.": "She is wearing a jacket.", "هقابل أصحابي.": "I am meeting my friends.", "بفكر فيك كتير.": "I think about you often.", "أعتقد إنه جاي بعدين.": "I think he is coming later.", "هتصل بيك بكرة.": "I will call you tomorrow.", "بنتسوّق في السوبر ماركت.": "We shop at the supermarket.", "أمي بتطبخ حلو.": "My mother cooks well.", "A1 · كلمات من دفترك": "A1 · words from your notebook", "اتكلم ألماني": "Speak German", "من أول كلمة": "from the very first word", "كل كلمة بمعناها العربي ونطقها مكتوب، ودوس عليها تسمعها بصوت ألماني. ومعاهم الحروف والأفعال اليومية واختبار بيحفظ اللي بتغلط فيه.": "Every word comes with its meaning and how it sounds, and a tap plays it in a German voice. Letters, everyday verbs and a quiz that remembers what you get wrong come with it.", "ابدأ الاختبار": "Start the quiz", "إزاي تستخدمه": "How to use it", "اسمع": "Listen", "دوس على أي كلمة تسمع نطقها. المتصفح بينطق بالألماني، فلو النطق طلع غريب شوف إن في صوت ألماني متسطب على جهازك.": "Tap any word to hear it. The browser speaks with a German voice, so if it sounds odd, check that a German voice is installed on your device.", "اتمرّن": "Practise", "افتح": "Open", "، 4 اختيارات في كل سؤال، عربي وألماني. غلط؟ بيقولك الصح على طول.": ", four choices per question, Arabic and German. Wrong? It tells you the right answer straight away.", "راجع": "Review", "الكلمات اللي بتغلط فيها بتتجمع لوحدها في": "The words you get wrong collect by themselves in", "، والاختبار بيرجع لها أكتر من غيرها.": ", and the quiz comes back to them more often than the rest.", "كل موضوع في كارت لوحده: كلمات وجمل وأسئلة على نفس العنوان. دوس على أي كلمة أو جملة تسمعها.": "Each topic is its own card: words, sentences and questions on one subject. Tap any word or sentence to hear it.", "ضمائر · حالات · استفهام · أرقام · أيام · ألوان · جملة": "pronouns · cases · questions · numbers · days · colours · sentences", "الحاجات اللي بتتنسي بسرعة في مكان واحد: الضمائر والحالات (Dativ وAkkusativ) وأدوات الاستفهام والأرقام وأيام الأسبوع والألوان، وفي الآخر إزاي الجملة الألماني بتتكوّن. دوس على أي ألماني تسمعه.": "The things you forget fastest, in one place: the pronouns, the cases (Dativ and Akkusativ), the question words, the numbers, the days of the week and the colours, and at the end how a German sentence is built. Tap any German word to hear it.", "2 حالات ·": "2 cases ·", "مثال": "examples", "الأكوزاتيف (Akkusativ)": "The accusative (Akkusativ)", "= المفعول به المباشر، يعني الحاجة اللي الفعل واقع عليها. أسهل طريقة تعرفه: اسأل «بيعمل إيه؟ / بيشوف إيه؟».": "= the direct object: the thing the verb acts on. The quickest test is to ask «doing what? / seeing what?».", "الداتيف (Dativ)": "The dative (Dativ)", "= المفعول التاني، يعني الشخص اللي الفعل أو الحاجة بتوصله. أسهل طريقة تعرفه: اسأل «بيساعد مين؟ / بيدّي مين؟».": "= the second object: the person the action or the thing reaches. The quickest test is to ask «helping whom? / giving to whom?».", "في الداتيف الجمع بياخد": "In the dative plural it takes", "زيادة على الاسم نفسه:": "extra on the noun itself:", "بتبقى": "becomes", "بساعد أخويا.": "I help my brother.", "بشكرك على المساعدة.": "I thank you for the help.", "العربية عاجباني.": "I like the car.", "الكتاب بتاع أختي.": "The book belongs to my sister.", "الجزم مش على مقاسي.": "The shoes do not fit me.", "القهوة عاجباني طعمها.": "I like the taste of the coffee.", "برد على المدرس.": "I answer the teacher.", "بنهنيك بعيد ميلادك.": "We congratulate you on your birthday.", "الكلب بيتبعني.": "The dog follows me.", "أنا مصدقك.": "I believe you.", "عندي كلب.": "I have a dog.", "إحنا شايفين فيلم.": "We are watching a film.", "بشتري تفاحة.": "I am buying an apple.", "بناكل الكيكة.": "We eat the cake.", "هو بيشرب شاي.": "He is drinking tea.", "بقرا الكتاب.": "I read the book.", "بكتب جواب.": "I write a letter.", "محتاج قلم.": "I need a pen.", "مش لاقي المفتاح.": "I cannot find the key.", "بحب عيلتي.": "I love my family.", "من خلال / في وسط — بنمشي في الجنينة.": "through / in the middle of — we walk through the park", "لـ / عشان — الهدية دي ليك.": "for — this present is for you", "ضد — بنلعب ضد الفريق التاني.": "against — we play against the other team", "من غير — بشرب قهوة من غير سكر.": "without — I drink coffee without sugar", "حوالين / الساعة — قاعدين حوالين الترابيزة.": "around / o'clock — sitting around the table", "من (جوه) — أنا من مصر.": "from (inside) — I am from Egypt", "عند — ساكن عند عيلتي.": "at / with — I live with my family", "مع — بروح بالأتوبيس.": "with — I go by bus", "بعد / ناحية — بعد الأكل بنروح نتمشى.": "after / towards — after the meal we go for a walk", "من (وقت) — بتعلم ألماني من سنة.": "for (time) — I have been learning German for a year", "من (شخص) — دي هدية من والدي.": "from (a person) — this is a gift from my father", "لـ / عند — رايح عند تيتا.": "to / at — I am going to grandma's", "لو فيه حركة واتجاه (رايح فين) تاخد": "with movement towards a place (going where) it takes", "، ولو فيه مكان ثابت (فين) تاخد": ", and with a fixed place (where) it takes", "أنا رايح المدرسة · حركة": "I am going to school · movement", "أنا في المدرسة · مكان ثابت": "I am at school · fixed place", "بحط الكتاب على الترابيزة · حركة": "I put the book on the table · movement", "الكتاب على الترابيزة · مكان ثابت": "The book is on the table · fixed place", "بدّي الطفل الكورة": "I give the child the ball", "بهدّي أمي كتاب": "I give my mother a book", "المدرس بيشرح للعيال الجرامر": "The teacher explains the grammar to the children", "بوريك الصورة": "I show you the picture", "الفعل اللي بيدّي حاجة لحد بياخد الاتنين مع بعض: الشخص": "A verb that gives something to someone takes both objects at once: the person", "والحاجة": "and the thing", ". ولو مش متأكد من فعل، شوفه في صفحة الأفعال أو اسأل نفسك: بيوصّل حاجة لشخص؟": ". If you are unsure about a verb, look it up on the verbs page or ask yourself: does it pass something to a person?", "12 أداة": "12 question words", "من 21 لفوق بيتقلب الترتيب: الوحدة الأول، بعدها": "From 21 upwards the order flips: the unit first, then", "(يعني «و»)، وبعدها العشرة. فـ«واحد وعشرين» بتتقال بالعكس: واحد + و + عشرين.": "(«and»), then the ten. So «one and twenty» comes out backwards: one + and + twenty.", "قبل اليوم بنحط": "Before a day we use", "لما نتكلم عن يوم معيّن، وبنزوّد": "when we mean one particular day, and we add", "على اليوم لما يكون متكرر كل أسبوع.": "to the day when it repeats every week.", "لون +": "colours +", "اللون بعد": "A colour after", "بيفضل زي ما هو، لكن لو جيت قبل الاسم بياخد نهاية.": "stays as it is, but before a noun it takes an ending.", "بتنفي الفعل أو الصفة أو اسم معاه أداة تعريف أو ضمير ملكية.": "negates a verb, an adjective, or a noun with a definite article or a possessive.", "بتيجي قبل اسم معاه": "comes before a noun with", "أو من غير أداة خالص، وبتتصرف زي ein:": "or with no article at all, and takes the same endings as ein:", "للمذكر والمحايد،": "for masculine and neuter,", "للمؤنث والجمع.": "for feminine and plural.", "أفعال زي": "Verbs like", "بينفصلوا: الجزء اللي بيتصرف بيقعد في المكان التاني، والباقي بيروح آخر الجملة.": "split: the part that conjugates sits in second position and the rest goes to the end of the sentence.", "النطق والحروف": "Pronunciation and letters", "حرف r + الأبجدية بالأمثلة": "the letter r + the alphabet with examples", "الأفعال اليومية": "Everyday verbs", "61 فعل · مع المضارع ومثال": "61 verbs · with the present tense and an example", "القواعد هنا من A1 لحد B2، مش كل حاجة لـ C2. كل موضوع في كارت لوحده: شرح قصير بالعربي وبعده أمثلة ألماني وترجمتها.": "The grammar here runs from A1 to B2, not everything up to C2. Each topic has its own card: a short explanation and then German examples with their translation.", "4 اختيارات · الاتجاهين": "4 choices · both directions", "صح:": "Correct:", "من": "of", "دقة الجلسة:": "Session accuracy:", "متتالية:": "Streak:", "السؤال اللي بعده": "Next question", "نظرة عامة": "Overview", "بيتحفظ على جهازك": "Saved on your device", "كلمة اتجاوبت": "words answered", "الدقة": "accuracy", "كلمة محتاجة مراجعة": "words to review", "غطيت كام من الكلمات": "how much of the vocabulary you have covered", "كلمات محتاجة مراجعة": "Words to review", "من الاختبار": "from the quiz", "امسح كل التقدم": "Clear all progress", "شات مباشر": "Live chat", "ادخل عشان تشارك": "Sign in to take part", "سجّل دخولك وهتلاقي الشات شغال، وتقدر تكلم الأدمن.": "Sign in and the chat is live, so you can message the admin.", "حساب جديد": "Create an account", "اسمك": "Your name", "الإيميل": "Email", "الباسورد": "Password", "أو": "or", "كمّل بحساب جوجل": "Continue with Google", "بنجهّز الشات…": "Setting up the chat…", "ابعت": "Send", "كلم الأدمن": "Message the admin", "رسالتك بتوصل لصاحب الموقع على طول، ومحدش غيرك بيشوفها.": "Your message goes straight to the site owner, and nobody else can see it.", "رسالتك": "Your message", "ابعت للأدمن": "Send to the admin", "عشان تبعت للأدمن لازم تدخل الأول.": "You need to sign in before you can message the admin.", "ادخل من هنا": "Sign in here", "صندوق الأدمن": "Admin inbox", "رسايل المستخدمين": "User messages", "الصفحة دي للمشرف بس": "This page is for the admin only", "مفيش حاجة تتعرض هنا لو حسابك مش أدمن.": "Nothing shows here unless your account is an admin.", "الصوت من المتصفح على جهازك، وكل صفحات التعلم شغالة أوفلاين.": "The voice comes from your browser on your own device, and every learning page works offline.", "المجتمع والشات بس هما اللي بيحتاجوا نت.": "Only the community and the chat need a connection.", "التقدم بيتحفظ في المتصفح ده بس.": "Progress is saved in this browser only.", "· صح": "· correct", "آخر الحروف y z ß": "The last letters y z ß", "أداة تعريف للمؤنث": "the definite article, feminine", "أداة تعريف للمحايد": "the definite article, neuter", "أداة تعريف للمذكر": "the definite article, masculine", "أسئلة": "questions", "أمثلة: der (دِيا) – Bier (بِيا) – Wetter (فِتّا) – Uhr (أُوَه).": "Examples: der – Bier – Wetter – Uhr.", "أنا أتحدث الألمانية": "I speak German", "أنا أتعلم الألمانية": "I am learning German", "أنا أحب الألماني": "I like German", "أنا أعيش في برلين": "I live in Berlin", "أنا أكون / أنا": "I am / I", "أنا اسمي": "my name is", "أنا من …": "I am from …", "أهلاً": "hello", "أهلاً / سلام": "hello / bye", "أهلاً صاحبي": "hello, my friend", "أين": "where", "أين تسكن؟ (رسمي)": "Where do you live? (formal)", "أين تسكن؟ (غير رسمي)": "Where do you live? (informal)", "أين هي السيارة؟": "Where is the car?", "أيوه / نعم": "yes", "إلى اللقاء (رسمي)": "Goodbye (formal)", "إلى اللقاء (في التليفون)": "Goodbye (on the phone)", "اثنان": "two", "اختار الكلمة الألماني": "Choose the German word", "اختار المعنى العربي": "Choose the English meaning", "اسمع الجملة": "Listen to the sentence", "اسمع المثال": "Listen to the example", "اسمي …": "my name is …", "اكشف المعنى": "Show the meaning", "الألمانية لغة": "German is a language", "البلوفر (السويتر)": "the jumper (sweater)", "البوليس / الشرطة": "the police", "التحيات": "Greetings", "التعريف بالنفس": "Introducing yourself", "الجد (جدو)": "the grandfather (grandpa)", "الجدة": "the grandmother", "الدرس الرابع: حرف r": "Lesson four: the letter r", "الشارع": "the street", "الشمس": "the sun", "الصلصة": "the sauce", "القبلة": "the kiss", "الكلمة": "the word", "المحاضرة": "the lecture", "امرأة": "woman", "بيت": "house", "تحيات وجمل أساسية": "greetings and basic sentences", "ترابيزة / طاولة": "table", "تصبح على خير": "good night", "تفاح (جمع)": "apples (plural)", "تفاحة": "apple", "جاكيت": "jacket", "جرذ / فأر كبير": "rat", "جزيرة": "island", "جمل": "sentences", "جمل ·": "sentences ·", "جيبة": "skirt", "حديقة": "garden", "حرف r": "the letter r", "حرف y": "the letter y", "حرف z": "the letter z", "حرف ß (إس مضاعفة)": "the letter ß (double s)", "رجل": "man", "ساعة": "the clock", "سلام (بعدين)": "bye (later)", "سلام (قريب)": "see you soon", "سلام / باي": "bye", "سِنّة / ضرس": "tooth", "شكراً": "thank you", "شوية / القليل": "a little", "صباح الخير": "good morning", "صح ✅": "Correct ✅", "طائر / عصفور": "bird", "طعام / أكل": "food", "طفل": "child", "عجلة (دراجة)": "bicycle", "عربية": "car", "غلط": "Wrong", "غلط — الصح:": "Wrong. The answer:", "فم": "mouth", "في ألمانيا يتحدثون الألمانية": "In Germany they speak German", "في السيارة": "in the car", "قنديل البحر": "jellyfish", "كتاب": "book", "كلمات": "words", "كلمات الحروف A–O": "Words for the letters A–O", "كلمات الحروف P–W": "Words for the letters P–W", "كلمات وجمل الدرس الأول": "Words and sentences from lesson one", "كلمة": "word", "كلمة ·": "word ·", "لأ / لا": "no", "لسه مفيش كلمات غلط. اعمل الاختبار وأنا هجمعلك اللي محتاج مراجعة هنا.": "No wrong words yet. Take the quiz and I will gather whatever needs review here.", "ما اسمك؟ (رسمي)": "What is your name? (formal)", "ما اسمك؟ (غير رسمي)": "What is your name? (informal)", "مبنى البلدية": "the town hall", "مرحباً": "hello", "مساء الخير": "good evening", "مسابقة / اختبار قصير": "quiz", "مش راء عربية زي «ر». أمثلة: rot (روت) – rennen (رينّن).": "It is not an Arabic r. Examples: rot – rennen.", "من أين أنت؟ (رسمي)": "Where are you from? (formal)", "مواضيع ·": "topics ·", "موزة": "banana", "نهارك سعيد (تحية بالنهار)": "good day (daytime greeting)", "هتمسح كل التقدم والكلمات اللي غلطت فيها. متأكد؟": "This will clear all your progress and every word you got wrong. Are you sure?", "هذا كلام فارغ": "That is nonsense", "هل تأتي؟ / من أين أنت؟ (غير رسمي)": "Are you coming? / Where are you from? (informal)", "وأنت؟ (رسمي)": "And you? (formal)", "وأنت؟ (غير رسمي)": "And you? (informal)", "يا": "yes", "يجري": "runs", "يمكن": "maybe", "يمين": "right", "١) في أول الكلمة أو أول المقطع: بيتنطق شبه غ خفيفة من الزور.": "1) At the start of a word or a syllable: a soft sound from the back of the throat.", "٢) بعد متحرك أو في آخر الكلمة: بيتحوّل لصوت خفيف زي «أ».": "2) After a vowel or at the end of a word: it turns into a soft «a».", "٣) في نهاية الكلمة بـ -er: «ـا» خفيفة: Politiker (بوليتيكا).": "3) At the end of a word in -er: a soft «-a»: Politiker.", "٤) بعد ساكن (br, dr, gr, kr, pr): سريع: krank (كرانك).": "4) After a consonant (br, dr, gr, kr, pr): quick: krank.", "٥) الدرس بيرتّب الكلمات حسب مكان الـ r في الكلمة.": "5) The lesson groups the words by where the r sits in the word.", "شغل": "work", "كورة": "ball", "كمبيوتر": "computer", "كافيه": "café", "المدير / الشيف": "the boss / the chief", "قرية": "village", "دش": "shower", "تاريخ": "date", "آيس كريم": "ice cream", "فيل": "elephant", "ركن": "corner", "شباك": "window", "عيلة": "family", "سمكة": "fish", "فلوس": "money", "كوباية": "glass", "كلب": "dog", "إيد": "hand", "معلومة": "information", "قنفذ": "hedgehog", "سنة": "year", "ولد": "boy", "قهوة": "coffee", "قطة": "cat", "نور": "light", "مدرس": "teacher", "لمبة": "lamp", "راجل": "man", "لبن": "milk", "بحر": "sea", "ليل": "night", "مناخير": "nose", "اسم": "name", "جدة": "grandmother", "جد": "grandfather", "فاكهة": "fruit", "بيتزا": "pizza", "ورق": "paper", "بلوفر": "jumper (sweater)", "نبع / مصدر": "spring / source", "مسابقة": "quiz", "كلام فارغ": "nonsense", "عجلة": "wheel", "فاتورة": "bill", "مدرسة": "school", "شمس": "sun", "ابن": "son", "ترابيزة": "table", "شنطة": "bag", "شاي": "tea", "مترو": "underground (U-Bahn)", "حصة درس": "lesson", "بابا": "dad", "عصفور": "bird", "البياع": "shop assistant", "مياه": "water", "أسبوع": "week", "جو": "weather", "زيلوفون (آلة موسيقية)": "xylophone (a musical instrument)", "حرف نادر في الألماني، وأشهر كلمة بتبدأ بيه هي دي.": "A rare letter in German, and the best-known word that starts with it is this one.", "يوجا": "yoga", "حرف قليل، أغلب الكلمات الأجنبية اللي بتبدأ بيه.": "A rare letter too: most words that start with it are borrowed.", "قطار": "train", "وقت": "time", "طبيبة": "doctor (a woman)", "مشابه": "similar", "زيت": "oil", "النمسا": "Austria", "تمرين": "exercise", "فوق / عن": "over / about", "يترجم": "to translate", "القدم": "foot", "كبير": "big", "مفيش كلمة ألماني بتبدأ بـ ß، فدي أشهر كلمات فيها الحرف.": "No German word starts with ß, so these are the best-known words that contain it.", "أدوات التعريف": "Definite articles", "كل اسم في الألماني معاه أداة: der للمذكر، die للمؤنث، das للمحايد. الأداة جزء من الكلمة، فالأحسن تحفظها معاها من أول يوم.": "Every German noun comes with an article: der for masculine, die for feminine, das for neuter. The article is part of the word, so learn it with the noun from day one.", "الترابيزة جديدة.": "The table is new.", "الست مدرسة.": "The woman is a teacher.", "الطفل بيلعب.": "The child is playing.", "التنكير": "Indefinite articles", "ein للمذكر والمحايد، eine للمؤنث. بنستخدمها لما بنتكلم عن حاجة أول مرة أو مش محددة. وفي النفي بتبقى kein / keine.": "ein for masculine and neuter, eine for feminine. We use it for something mentioned for the first time, or not specified. In the negative it becomes kein / keine.", "دي عربية.": "This is a car.", "عندي سؤال.": "I have a question.", "هو مدرس شاطر.": "He is a good teacher.", "الجمع": "The plural", "الجمع بياخد die دايمًا. أشهر النهايات: -e و -er و -n/-en و -s، وساعات مفيش نهاية خالص مع تغيير الحرف لـ Umlaut.": "The plural always takes die. The commonest endings are -e, -er, -n/-en and -s, and sometimes there is no ending at all, just an umlaut.", "الكتاب → الكتب": "the book → the books", "الست → الستات": "the woman → the women", "العربية → العربيات": "the car → the cars", "تصريف المضارع": "Present tense conjugation", "بنشيل -en من المصدر ونحط النهاية: ich -e، du -st، er/sie/es -t، wir -en، ihr -t، sie/Sie -en. فيه أفعال بتغيّر الحرف مع du و er (sprichst، fährt).": "We drop -en from the infinitive and add the ending: ich -e, du -st, er/sie/es -t, wir -en, ihr -t, sie/Sie -en. Some verbs change their vowel with du and er (sprichst, fährt).", "أنت بتتكلم كويس.": "You speak well.", "هو رايح برلين.": "He is going to Berlin.", "ترتيب الجملة": "Word order", "في الجملة الخبرية الفعل بييجي في المكان التاني دايمًا. لو بدأت بظرف زمن، الفاعل بييجي بعد الفعل مش قبله.": "In a statement the verb always comes in second position. If you open with a time word, the subject comes after the verb, not before it.", "أنا رايح السينما النهارده.": "I am going to the cinema today.", "النهارده أنا رايح السينما.": "Today I am going to the cinema.", "يوم الاتنين هو بيشتغل.": "On Monday he works.", "النفي": "Negation", "nicht بتنفي الفعل أو الصفة أو الجملة كلها، و kein / keine بتنفي الاسم اللي كان هياخد ein.": "nicht negates a verb, an adjective or the whole sentence, and kein / keine negates the noun that would otherwise take ein.", "أنا مش بشتغل.": "I am not working.", "ده مش كتابي.": "That is not my book.", "معنديش فلوس.": "I have no money.", "السؤال": "Questions", "سؤال بـ نعم أو لا: الفعل بييجي الأول. سؤال W: كلمة السؤال الأول وبعدها الفعل على طول.": "A yes/no question: the verb comes first. A W-question: the question word first, then the verb straight after it.", "هتيجي النهارده؟": "Are you coming today?", "أنت ساكن فين؟": "Where do you live?", "الماضي التام": "The perfect tense", "haben أو sein + التصريف التالت (Partizip II). أفعال الحركة والتغيير بتاخد sein، والباقي haben. ده الزمن اللي بتستخدمه في الكلام.": "haben or sein + the past participle (Partizip II). Verbs of movement and change take sein, the rest take haben. This is the tense you use when you speak.", "أنا أكلت.": "I have eaten.", "هو راح القاهرة.": "He has gone to Cairo.", "إحنا قرينا الكتاب.": "We have read the book.", "السابقة (auf-, an-, ein-, mit-...) بتفصل وتروح آخر الجملة في المضارع والماضي البسيط، لكن بتفضل ملزوقة في الماضي التام.": "The prefix (auf-, an-, ein-, mit-...) separates and moves to the end of the sentence in the present and the simple past, but stays attached in the perfect tense.", "هو هيكلمني بكرة.": "He will call me tomorrow.", "أنا صحيت الساعة ٧.": "I woke up at seven.", "الأفعال المساعدة": "Modal verbs", "können و müssen و wollen و dürfen و sollen و mögen. الفعل التاني بيروح آخر الجملة في صيغة المصدر.": "können, müssen, wollen, dürfen, sollen and mögen. The second verb goes to the end of the sentence in the infinitive.", "أنا بعرف أطبخ كويس.": "I can cook well.", "لازم تمشي دلوقتي.": "You have to go now.", "ينفع أدخن هنا؟": "May I smoke here?", "حالة الجر": "The dative case", "الحالة التالتة للمفعول غير المباشر. الأدوات: dem، der، dem، den + n للجمع. والضمائر: mir، dir، ihm، ihr، uns، euch، ihnen.": "The third case, for the indirect object. The articles: dem, der, dem, den + n in the plural. The pronouns: mir, dir, ihm, ihr, uns, euch, ihnen.", "أنا بدي الكتاب للراجل.": "I give the book to the man.", "هي بتساعد مامتها.": "She helps her mother.", "حروف الجر المكانية": "Prepositions of place", "in، an، auf، über، unter، vor، hinter، neben، zwischen. سؤال wo (فين) → Dativ، سؤال wohin (لفين) → Akkusativ.": "in, an, auf, über, unter, vor, hinter, neben, zwischen. The question wo (where) → dative, the question wohin (where to) → accusative.", "الكتاب على الترابيزة.": "The book is on the table.", "أنا بحط الكتاب على الترابيزة.": "I put the book on the table.", "إحنا ساكنين في المدينة.": "We live in the city.", "الجملة الثانوية": "The subordinate clause", "weil و dass بيبعتوا الفعل لآخر الجملة. نفس الحكاية مع wenn و obwohl.": "weil and dass send the verb to the end of the sentence. Same with wenn and obwohl.", "بتعلم ألماني عشان بشتغل في برلين.": "I am learning German because I work in Berlin.", "أنا عارف إنه تعبان.": "I know that he is tired.", "هي مش جاية عشان معندهاش وقت.": "She is not coming because she has no time.", "المقارنة والتفضيل": "Comparison and superlative", "المقارنة: الصفة + er + als. التفضيل: am + sten أو der/die/das + ste. وفيه شواذ: gut → besser → am besten.": "Comparative: adjective + er + als. Superlative: am + sten, or der/die/das + ste. And there are irregulars: gut → besser → am besten.", "علي أطول من عمر.": "Ali is taller than Omar.", "ده أحسن مطعم.": "That is the best restaurant.", "هي بتجري أسرع مني.": "She runs faster than me.", "الماضي البسيط": "The simple past", "أكتر في الكتابة والحكي الرسمي. sein و haben و المودال بيتستخدموا في الكلام العادي كمان.": "Mostly in writing and formal speech. sein, haben and the modals are used in everyday speech too.", "أنا كنت في البيت امبارح.": "I was at home yesterday.", "هو مكانش عنده وقت.": "He had no time.", "كان لازم نستنى كتير.": "We had to wait a long time.", "المبني للمجهول": "The passive", "werden + Partizip II. المهم هو اللي بيحصل مش مين عمله.": "werden + Partizip II. What matters is what happens, not who does it.", "البيت بيتبني.": "The house is being built.", "الباب اتفتح.": "The door was opened.", "هنا بيتكلموا ألماني.": "German is spoken here.", "الجمل الوصلية": "Relative clauses", "der / die / das + نهاية حسب الجنس والحالة، والفعل بيروح آخر الجملة.": "der / die / das + an ending that follows gender and case, and the verb goes to the end of the clause.", "الراجل اللي واقف هناك ده بابا.": "The man standing over there is my father.", "الكتاب اللي بقراه حلو.": "The book I am reading is good.", "الست اللي أعرفها ساكنة هنا.": "The woman I know lives here.", "الأفعال الانعكاسية": "Reflexive verbs", "sich + الضمير الانعكاسي (mich، dich، sich...). الفعل بيرجع على الفاعل نفسه.": "sich + the reflexive pronoun (mich, dich, sich...). The action falls back on the subject itself.", "أنا مبسوط.": "I am pleased.", "هو مهتم بالمزيكا.": "He is interested in music.", "إحنا هنتقابل الساعة ٨.": "We are meeting at eight.", "نهايات الصفة": "Adjective endings", "الصفة قبل الاسم بتاخد نهاية حسب أداة التعريف والحالة. بعد ein/kein و من غير أداة النهاية بتتغير.": "An adjective before a noun takes an ending that follows the article and the case. After ein/kein, and with no article at all, the ending changes.", "ده نبيت حلو.": "That is a good wine.", "أنا شايف الراجل العجوز.": "I see the old man.", "عندها عربية جديدة.": "She has a new car.", "حروف الجر مع الجر": "Prepositions with the genitive", "wegen، trotz، während، statt + اسم في حالة الجر (des / der).": "wegen, trotz, während, statt + a noun in the genitive (des / der).", "بسبب الجو هنقعد في البيت.": "Because of the weather we are staying at home.", "رغم البرد هنتمشى.": "Despite the cold we are going for a walk.", "أثناء الحصة محدش بيتكلم في التليفون.": "During the lesson nobody talks on the phone.", "المستقبل": "The future", "werden + المصدر. وفي الكلام العادي كتير بنستخدم المضارع مع ظرف زمن.": "werden + the infinitive. In everyday speech we often use the present with a time word instead.", "هاجي بكرة.": "I will come tomorrow.", "هتمطر قريب.": "It will rain soon.", "هنعملها.": "We will do it.", "صيغة الأمر": "The imperative", "مع du بنشيل -st، مع ihr بنشيل -en، ومع Sie الفعل + Sie. الأفعال اللي بتغيّر الحرف (a → ä) بترجع لأصلها.": "With du we drop -st, with ihr we drop -en, and with Sie it is the verb + Sie. Verbs that change their vowel (a → ä) go back to the stem.", "تعال هنا!": "Come here!", "افتحوا الكتب!": "Open your books!", "لو سمحت سوق بالراحة!": "Please drive carefully!", "الشرط والتمني": "Conditional and wishes", "hätte و wäre و würde + المصدر. للطلبات المهذبة والافتراض والتمني.": "hätte, wäre and würde + the infinitive. For polite requests, hypotheses and wishes.", "عايز قهوة لو سمحت.": "I would like a coffee, please.", "لو كان عندي وقت كنت جيت.": "If I had had time, I would have come.", "ده ممكن؟": "Would that be possible?", "المبني للمجهول المتقدم": "The passive with modals", "مع المودال: muss + Partizip II + werden. وفي الماضي التام: ist gebaut worden.": "With a modal: muss + Partizip II + werden. And in the perfect: ist gebaut worden.", "المشكلة لازم تتحل.": "The problem has to be solved.", "البيت اتبني سنة ١٩٩٠.": "The house was built in 1990.", "الشغل ينفع يتعمل بكرة.": "The work can be done tomorrow.", "الجمل الوصلية مع حروف الجر": "Relative clauses with prepositions", "حرف الجر بييجي قبل الـ der / die / das: mit dem، über das، in der.": "The preposition comes before the der / die / das: mit dem, über das, in der.", "الصاحب اللي بشتغل معاه لطيف.": "The friend I work with is nice.", "الموضوع اللي بنتكلم فيه مهم.": "The topic we are talking about is important.", "المدينة اللي ساكن فيها صغيرة.": "The town I live in is small.", "الكلمات الرابطة": "Connecting words", "بتبدأ الجملة والفعل بييجي بعدها على طول، وبتوصل سبب أو نتيجة أو تناقض.": "They open the sentence and the verb follows straight after, and they join a reason, a result or a contrast.", "بتمطر، عشان كده هنقعد في البيت.": "It is raining, so we are staying at home.", "هو تعبان، ومع كده بيكمل شغل.": "He is tired, and he carries on working all the same.", "وقتي قليل، ومع ذلك هساعدك.": "I have little time, and I will help you anyway.", "المصدر مع zu": "The infinitive with zu", "um ... zu للهدف، و zu بعد أفعال زي versuchen و vergessen، وبعد الصفات.": "um ... zu for a purpose, and zu after verbs like versuchen and vergessen, and after adjectives.", "بتعلم ألماني عشان أدرس في ألمانيا.": "I am learning German in order to study in Germany.", "بحاول أنام بدري.": "I am trying to sleep early.", "مهم تتمرن كل يوم.": "It is important to practise every day.", "اسمية الأفعال": "Nominalisation", "المصدر بيتحول لاسم (das Lesen) وده بيسهل الجملة الرسمية، وكمان الصفة بتتحول لاسم (die Freiheit).": "The infinitive turns into a noun (das Lesen), which makes formal sentences easier, and an adjective turns into a noun too (die Freiheit).", "القراية ممتعة.": "Reading is enjoyable.", "بعد الأكل هنتمشى.": "After eating we will go for a walk.", "التحضير بياخد وقت طويل.": "The preparation takes a long time.", "الكلام غير المباشر": "Reported speech", "في نقل كلام حد رسميًا: er sei، er habe، er komme. أكتر في الأخبار والتقارير.": "For reporting what someone said formally: er sei, er habe, er komme. More common in news and reports.", "هو بيقول إنه تعبان.": "He says he is tired.", "هي بتقول إن معندهاش وقت.": "She says she has no time.", "المدرس بيقول إننا لازم نقرا أكتر.": "The teacher says we have to read more.", "أهلاً / مرحباً": "hello / hi", "نهارك سعيد": "good day", "إلى اللقاء": "goodbye", "لو سمحت / العفو": "please / you are welcome", "آسف / المعذرة": "sorry / excuse me", "إزيك؟": "how are you?", "سلام بعدين": "see you later", "أهلاً وسهلاً": "welcome", "صباح الخير يا مدام مولر!": "Good morning, Mrs Müller!", "أهلاً، أنا اسمي علي.": "Hello, my name is Ali.", "أنا كويس، شكراً.": "I am well, thank you.", "إلى اللقاء، لبكرة!": "Goodbye, see you tomorrow!", "آسف، أنا مش فاهم.": "Sorry, I do not understand.", "إزيك؟ (رسمي)": "How are you? (formal)", "بتتكلم ألماني؟": "Do you speak German?", "عندك كام سنة؟": "How old are you?", "الشغل": "Work", "الشغل / الوظيفة": "work / job", "العمل": "work", "المهنة": "profession", "المدرس": "the teacher", "المدرسة": "the school", "الدكتور": "the doctor", "المهندس": "the engineer", "البيّاع": "the shop assistant", "المكتب": "the office", "الزميل": "the colleague", "الشركة": "the company", "المدير": "the manager", "المرتب": "the salary", "أنا بشتغل في مكتب.": "I work in an office.", "أبويا مدرس.": "My father is a teacher.", "هي بتشتغل في شركة في برلين.": "She works at a company in Berlin.", "عندي شغل جديد.": "I have a new job.", "الشغل بيبدأ الساعة ٨.": "Work starts at eight.", "هو بيدور على وظيفة.": "He is looking for a job.", "شغلك إيه؟": "What do you do?", "بتشتغل فين؟": "Where do you work?", "بتحب تشتغل في المكتب؟": "Do you like working in the office?", "بتشتغل كام ساعة؟": "How many hours do you work?", "عندك شغل جديد؟": "Do you have a new job?", "الشغل بيبدأ إمتى؟": "When does work start?", "العيلة": "Family", "الأب / بابا": "father / dad", "الأم / ماما": "mother / mum", "الأخ": "brother", "الأخت": "sister", "الابن": "son", "البنت (الابنة)": "daughter", "الطفل": "child", "العم / الخال": "uncle", "العمة / الخالة": "aunt", "الوالدين": "parents", "الجد": "grandfather", "متجوز": "married", "عندي أخين وأخت.": "I have two brothers and a sister.", "أمي دكتورة.": "My mother is a doctor.", "أبويا بيشتغل في القاهرة.": "My father works in Cairo.", "عيلتي كبيرة.": "My family is big.", "عندها ابن وبنتين.": "She has a son and two daughters.", "جدودي ساكنين في بدر.": "My grandparents live in Badr.", "عندك إخوات؟": "Do you have brothers or sisters?", "اسم أمك إيه؟": "What is your mother's name?", "أهلك ساكنين فين؟": "Where does your family live?", "إنت متجوز؟": "Are you married?", "أخوك عنده كام سنة؟": "How old is your brother?", "الأكل": "Food", "المية": "water", "العيش": "bread", "الرز": "rice", "اللحمة": "meat", "الفرخة": "chicken", "السمك": "fish", "الجبنة": "cheese", "البيضة": "egg", "التفاحة": "apple", "القهوة": "coffee", "الشاي": "tea", "الخضار": "vegetables", "لذيذ": "delicious", "أنا بشرب قهوة باللبن.": "I drink coffee with milk.", "الأكل لذيذ جداً.": "The food is very good.", "بحب آكل رز بالفرخة.": "I like eating rice with chicken.", "هو بيشرب شاي كل صباح.": "He drinks tea every morning.", "إحنا هنطبخ النهاردة بالليل مع بعض.": "We are going to cook together tonight.", "عايز عيش لو سمحت.": "I would like bread, please.", "بتحب تاكل إيه؟": "What do you like to eat?", "بتشرب قهوة ولا شاي؟": "Do you drink coffee or tea?", "بتاكل لحمة؟": "Do you eat meat?", "تحب تشرب حاجة؟": "Would you like something to drink?", "الأكل طعمه إيه؟": "How does the food taste?", "بتطبخ كل يوم؟": "Do you cook every day?", "التسوق": "Shopping", "السوبر ماركت": "the supermarket", "المحل": "the shop", "السعر": "the price", "الفلوس": "the money", "الكاشير": "the checkout", "عربية السوبر ماركت": "the shopping trolley", "رخيص": "cheap", "غالي": "expensive", "الشنطة": "the bag", "الخصم": "the discount", "المقاس": "the size", "الفاتورة": "the bill", "أنا رايح السوبر ماركت النهاردة.": "I am going to the supermarket today.", "العيش رخيص النهاردة.": "The bread is cheap today.", "الجاكيت دي غالية أوي.": "This jacket is very expensive.", "عايز شنطة لو سمحت.": "I would like a bag, please.", "هو بيشتري كيلوين تفاح.": "He is buying two kilos of apples.", "عندك ده مقاس M؟": "Do you have this in size M?", "أقدر أدفع بالكارت؟": "Can I pay by card?", "السوبر ماركت فين؟": "Where is the supermarket?", "ده في العرض؟": "Is this on offer?", "تحب شنطة؟": "Would you like a bag?", "السفر": "Travel", "الرحلة": "the trip", "القطر": "the train", "الأتوبيس": "the bus", "الطيارة": "the plane", "محطة القطر": "the train station", "المطار": "the airport", "التذكرة": "the ticket", "الفندق": "the hotel", "الشنطة (السفر)": "the suitcase", "الأجازة": "the holiday", "يمشي / يسوق": "to go / to drive", "يطير": "to fly", "المدينة": "the city", "يوصل": "to arrive", "أنا رايح برلين بالقطر.": "I am going to Berlin by train.", "القطر بيوصل الساعة ٩.": "The train arrives at nine.", "إحنا طايرين مصر بكرة.": "We are flying to Egypt tomorrow.", "الفندق في السنتر.": "The hotel is in the centre.", "أنا اشتريت تذكرة.": "I bought a ticket.", "الرحلة بتاخد تلات ساعات.": "The journey takes three hours.", "القطر بيقوم إمتى؟": "When does the train leave?", "بتروح بالأتوبيس ولا القطر؟": "Do you go by bus or by train?", "الفندق فين؟": "Where is the hotel?", "معاك تذكرة؟": "Do you have a ticket?", "الرحلة بتاخد قد إيه؟": "How long does the journey take?", "الوقت": "Time", "الساعة (الجهاز)": "the clock", "اليوم": "the day", "الأسبوع": "the week", "الشهر": "the month", "السنة": "the year", "النهاردة": "today", "بكرة": "tomorrow", "إمبارح": "yesterday", "دلوقتي": "now", "الصبح": "the morning", "بالليل (المسا)": "the evening", "بدري": "early", "متأخر": "late", "دلوقتي الساعة ٨.": "It is eight o'clock now.", "بشتغل من ٩ لـ ٥.": "I work from nine to five.", "النهاردة الاتنين.": "Today is Monday.", "بكرة مش فاضي.": "Tomorrow I am not free.", "في الويك إند أنا في البيت.": "At the weekend I am at home.", "الكورس بيبدأ الأسبوع الجاي.": "The course starts next week.", "الساعة كام؟": "What time is it?", "الدرس بيبدأ إمتى؟": "When does the lesson start?", "إنت فاضي النهاردة؟": "Are you free today?", "النهاردة يوم إيه؟": "What day is it today?", "الساعة بقت كام؟": "What time is it now?", "بتعمل إيه في الويك إند؟": "What do you do at the weekend?", "الصحة": "Health", "دكتور الأسنان": "the dentist", "المستشفى": "the hospital", "الصيدلية": "the pharmacy", "الدوا": "the medicine", "القرص": "the tablet", "الراس": "the head", "البطن": "the stomach", "الزور": "the throat", "السخونية": "the fever", "عيان / مريض": "ill / sick", "كويس / سليم": "well / healthy", "تعبان / نعسان": "tired / sleepy", "الألم": "the pain", "أنا مش حاسس إني كويس.": "I do not feel well.", "عندي صداع.": "I have a headache.", "هو عيان وقاعد في البيت.": "He is ill and staying at home.", "هي رايحة للدكتور.": "She is going to the doctor.", "خد الدوا مرتين في اليوم.": "Take the medicine twice a day.", "أنا تعبان جداً.": "I am very tired.", "مالك؟ / إيه اللي وجعك؟": "What is wrong? / What hurts?", "عندك سخونية؟": "Do you have a fever?", "الصيدلية فين؟": "Where is the pharmacy?", "حاسس بإيه؟": "How do you feel?", "عندك ألم؟": "Do you have pain?", "معادك إمتى؟": "When is your appointment?", "البيت": "Home", "الشقة": "the flat", "الأوضة": "the room", "المطبخ": "the kitchen", "الحمام": "the bathroom", "أوضة النوم": "the bedroom", "الترابيزة": "the table", "الكرسي": "the chair", "السرير": "the bed", "الباب": "the door", "الشباك": "the window", "المفتاح": "the key", "الإيجار": "the rent", "أنا ساكن في شقة صغيرة.": "I live in a small flat.", "البيت فيه تلات أوض.": "The house has three rooms.", "المطبخ جديد.": "The kitchen is new.", "سريري مريح جداً.": "My bed is very comfortable.", "الباب مفتوح.": "The door is open.", "إحنا ساكنين في الدور التاني.": "We live on the second floor.", "ساكن فين؟": "Where do you live?", "شقتك كبيرة قد إيه؟": "How big is your flat?", "معاك مفتاح؟": "Do you have a key?", "البيت فيه كام أوضة؟": "How many rooms does the house have?", "المطبخ جديد؟": "Is the kitchen new?", "ساكن لوحدك؟": "Do you live alone?", "الاتجاهات": "Directions", "شمال": "left", "على طول / دغري": "straight on", "الناصية": "the corner", "إشارة المرور": "the traffic lights", "الميدان": "the square", "الكوبري": "the bridge", "قريب": "near", "بعيد": "far", "الخريطة": "the map", "يلف / ياخد يمين أو شمال": "to turn right or left", "الطريق": "the road", "محطة الأتوبيس": "the bus stop", "امشي على طول وبعدين يمين.": "Go straight on, then right.", "الصيدلية ورا الناصية.": "The pharmacy is round the corner.", "محطة القطر مش بعيدة من هنا.": "The train station is not far from here.", "خد شمال عند الإشارة.": "Turn left at the traffic lights.", "ده الطريق الغلط.": "That is the wrong road.", "الكوبري ورا الميدان.": "The bridge is behind the square.", "أوصل للسنتر إزاي؟": "How do I get to the centre?", "بعيد من هنا؟": "Is it far from here?", "أنا في الطريق الصح؟": "Am I on the right road?", "أقرب محطة أتوبيس فين؟": "Where is the nearest bus stop?", "لازم أخد شمال؟": "Should I turn left?", "<b>المضارع:</b> <span class=\"fv\" dir=\"ltr\">": "<b>Present tense:</b> <span class=\"fv\" dir=\"ltr\">", "الألماني — كلمات، حروف، أفعال واختبار": "German — words, letters, verbs and a quiz", "· عربي": "· Arabic", "🐢 نطق بطيء": "🐢 Slow pronunciation", "9 ضمائر ·": "9 pronouns ·", "الفعل المنتظم = جذر الفعل + النهاية:": "A regular verb = stem + ending:", ". er و sie و es و ihr كلهم نهايتهم": ". er, sie, es and ihr all take", "، و wir و sie (هم) و Sie (حضرتك) نهايتهم": ", and wir, sie (they) and Sie (formal you) take", ". يعني": ". So", "هي نفس صيغة «هم» بالظبط.": "it is exactly the same form as «they».", "لو الجذر خالص بـ": "When the stem ends in", "بنزوّد": "we add", "عشان النطق:": "for pronunciation:", "،": ",", ". والأفعال الشاذة بتغيّر الحرف في du و er / sie / es بس:": ". Strong verbs change their vowel in du and er / sie / es only:", "12 أداة ·": "12 words ·", "نفس السؤال بيتصرّف مع كل ضمير:": "The same question moves across the pronouns:", "— أداة الاستفهام ثابتة، والفعل هو اللي بيتغير مع الضمير.": "— the question word stays fixed, the verb is what changes with the pronoun.", "و": "and", "مستخدم": "user", "مش قادر يجيب الرسايل دلوقتي. جرّب تحديث الصفحة.": "Cannot load the messages right now. Try refreshing the page.", "لسه مفيش رسايل. ابدأ انت الكلام.": "No messages yet. You start the conversation.", "بنجيب الرسايل…": "Loading the messages…", "رسالة ·": "message ·", "جديدة": "new", "مفيش رسايل لسه.": "No messages yet.", "✓ مقروءة": "✓ Read", "علّم كمقروءة": "Mark as read", "اتعلّمت كمقروءة.": "Marked as read.", "اعمل حساب": "Sign up", "اعمل حساب جديد": "Create a new account", "اكتب الإيميل والباسورد.": "Enter your email and password.", "بندخل…": "Signing in…", "بنعمل الحساب…": "Creating the account…", "بعتنالك إيميل تأكيد. افتحه واضغط اللينك وبعدين ادخل.": "We sent you a confirmation email. Open it, tap the link, then sign in.", "الحساب جاهز، Welcome": "Your account is ready, welcome", "حصلت مشكلة في الاتصال. جرّب تاني.": "Something went wrong with the connection. Try again.", "مكتبة الاتصال مش محمّلة. جرّب تحديث الصفحة.": "The connection library is not loaded. Try refreshing the page.", "بنجهّز الدخول بجوجل…": "Setting up Google sign-in…", "مش قادر أبدأ الدخول بجوجل دلوقتي. جرّب تاني.": "Cannot start Google sign-in right now. Try again.", "ادخل الأول عشان تبعت.": "Sign in first to send.", "اكتب رسالتك الأول.": "Write your message first.", "بنبعت…": "Sending…", "وصلت للأدمن. شكراً!": "Sent to the admin. Thank you!", "؟": "?", "الأعضاء": "Members", "بروفايلي": "My profile", "بنجيب الأعضاء…": "Loading the members…", "ادخل الأول عشان تشوف الأعضاء وتتابعهم.": "Sign in first to see the members and follow them.", "لسه مفيش أعضاء غيرك. ابعت اللينك لحد يجي.": "No members besides you yet. Send the link to someone.", "متابع ·": "followers ·", "صديق": "friend", "متابع": "follower", "متابعة": "following", "اقبل الصداقة": "Accept the friend request", "الطلب مبعوت": "Request sent", "أضف صديق": "Add friend", "طلب الصداقة اتبعت.": "Friend request sent.", "بقيتوا أصدقاء.": "You are friends now.", "الطلب اترفض.": "Request declined.", "شلت الصداقة.": "Friend removed.", "ادخل الأول عشان تعمل بروفايل.": "Sign in first to set up your profile.", "ضيف نبذة عنك.": "Add a short bio.", "ألماني": "German", "يتابع": "follows", "شيل الصداقة": "Remove friend", "اقفل": "Close", "تعديل البروفايل": "Edit profile", "طلبات صداقة مستنية ردك": "Friend requests waiting for your answer", "اقبل": "Accept", "ارفض": "Decline", "العربية": "Arabic", "اردو": "Urdu", "غيّر الصورة": "Change the picture", "دوس على الصورة عشان تغيرها (لحد 2 ميجا)": "Tap the picture to change it (up to 2 MB)", "الصورة كبيرة، اختار صورة أصغر من 2 ميجا.": "That picture is too big. Choose one under 2 MB.", "بنرفع الصورة…": "Uploading the picture…", "اتحفظت الصورة ✓": "Picture saved ✓", "اسمك اللي بيظهر للناس": "the name people see", "الاسم قصير جدًا.": "That name is too short.", "اتحفظ الاسم ✓": "Name saved ✓", "نبذة": "Bio", "مستواك في الألماني": "Your German level", "اختار المستوى": "Choose a level", "لغتك الأم": "Your native language", "اختار اللغة": "Choose a language", "بلدك": "Your country", "اتحفظ.": "Saved.", "مش قادر أجيب لينك الصورة.": "Cannot get the picture link.", "المجتمع والرسايل": "Community and messages", "الرسايل": "Messages", "ادخل بحسابك عشان تشارك في الشات العام.": "Sign in to take part in the global chat.", "ادخل بحسابك عشان تشوف رسايلك.": "Sign in to see your messages.", "لسه مفيش أصدقاء. من كارت الأعضاء تحت، ابعت طلب صداقة، وأول ما يتقبل تقدر تتكلم هنا.": "No friends yet. From the members card below, send a friend request, and as soon as it is accepted you can talk here.", "انت:": "You:", "ابدأ الكلام": "Start the conversation", "رجوع": "Back", "لسه مفيش رسايل بينكم. اكتب أول رسالة.": "No messages between you yet. Write the first one.", "اكتب رسالة…": "Write a message…", "مبتدئ": "beginner", "متوسط": "intermediate", "متقدم": "advanced", "مش قادر أجيب الغرف دلوقتي:": "Cannot load the rooms right now:", "مثال: نتكلم ألماني A2": "Example: let us speak German A2", "نوع الغرفة": "Room type", "اللغة": "Language", "المستوى": "Level", "عدد الأماكن": "Number of places", "الغرف الصوتية لحد 6 أشخاص. أول ما تدخل غرفة صوتية المتصفح هيسألك تسمح بالمايك.": "Voice rooms take up to 6 people. When you join a voice room the browser will ask permission to use your microphone.", "اعمل الغرفة": "Create the room", "الكل (": "All (", "تصغير": "Minimise", "توسيع": "Expand", "ادخل بحسابك عشان تشوف الغرف وتدخلها.": "Sign in to see the rooms and join them.", "مفيش غرف بالفلتر ده.": "No rooms match that filter.", "مفيش غرف مفتوحة دلوقتي. اعمل غرفة وابدأ الكلام.": "No rooms are open right now. Create one and start talking.", "هتتشال دلوقتي": "closing now", "فاضية · هتتشال بعد": "empty · closes in", "دقايق لو محدش دخل": "minutes if nobody joins", "🎙 صوتية": "🎙 voice", "إعدادات الغرفة": "Room settings", "ادخل بحسابك الأول.": "Sign in first.", "مش قادر أغيّر نوع الغرفة:": "Cannot change the room type:", "ادخل بحسابك الأول": "Sign in first", "لسه مفيش كلام. ابدأ انت.": "Nothing said yet. You start.", "اكتب رسالة للغرفة…": "Write a message to the room…", "مش متاح": "not available", "اكتب اسم للغرفة (حرفين على الأقل).": "Give the room a name (at least two letters).", "الغرفة ماتعملتش، جرّب تاني.": "The room was not created. Try again.", "مش قادر يتصل": "cannot connect", "من غير مايك": "without a microphone", "دي أول مرة تدخل غرفة صوتية. لما تدوس «شغّل المايك» المتصفح هيسألك تسمح بالمايك، وافق عشان تقدر تتكلم. لو رفضت، هتسمع بس.": "This is your first time in a voice room. When you press «Turn on the mic» the browser will ask permission to use your microphone; allow it so you can speak. If you refuse, you will only listen.", "غرفة نصية — مفيش صوت": "Text room — no sound", "غرفة نصية — مفيش كاميرا": "Text room — no camera", "غرفة نصية — مفيش مشاركة": "Text room — no sharing", "اقفل العرض الكبير": "Close the full-screen view", "في الغرفة": "in the room", "غرف الكلام": "Talk rooms", "غرف نصية وصوتية بالألماني. اختار اللغة والمستوى وعدد الأماكن وادخل اتكلم. الغرف الصوتية لحد 6 أشخاص.": "Text and voice rooms in German. Choose the language, the level and the number of places, and join in. Voice rooms take up to 6 people.", "Language / اللغة": "Language", "مكتبة الاتصال مش محمّلة. اتأكد من النت وجرّب تحديث الصفحة.": "The connection library is not loaded. Check your connection and try refreshing the page."}, hide: {"هيلفن": 1, "دانكن": 1, "جفالن": 1, "جيهورن": 1, "باسن": 1, "شميكن": 1, "أنتورتن": 1, "جراتوليرن": 1, "فولجن": 1, "جلاوبن": 1, "هابن": 1, "زين": 1, "كاوفن": 1, "إسن": 1, "ترينكن": 1, "ليزن": 1, "شرايبن": 1, "براوخن": 1, "فيندن": 1, "ليبن": 1, "ڤير": 1, "ڤاس": 1, "ڤو": 1, "ڤان": 1, "ڤاروم": 1, "ڤي": 1, "ڤوهير": 1, "ڤوهين": 1, "ڤي فيل": 1, "ڤي فيله": 1, "ڤيلشر · ڤيلشه · ڤيلشِس": 1, "ڤيسن": 1, "نول": 1, "آينس": 1, "تسفاي": 1, "دراي": 1, "فير": 1, "فونف": 1, "زيكس": 1, "زيبن": 1, "أخت": 1, "نوين": 1, "تسين": 1, "إلف": 1, "تسفولف": 1, "درايتسين": 1, "فيرتسين": 1, "فونفتسين": 1, "زيكستسين": 1, "زيبتسين": 1, "أختتسين": 1, "نوينتسين": 1, "تسفانتسيخ": 1, "درايسيخ": 1, "فيرتسيخ": 1, "فونفتسيخ": 1, "زيكستسيخ": 1, "زيبتسيخ": 1, "أختتسيخ": 1, "نوينتسيخ": 1, "هوندرت": 1, "تاوزنت": 1, "آينه ميليون": 1, "مونتاج": 1, "دينستاج": 1, "ميتفوخ": 1, "دونرستاج": 1, "فرايتاج": 1, "زامستاج": 1, "زونتاج": 1, "ڤوخِنإنده": 1, "روت": 1, "بلاو": 1, "جرون": 1, "جيلب": 1, "شفارتس": 1, "فايس": 1, "جراو": 1, "براون": 1, "أورانج": 1, "روزا": 1, "ليلا": 1, "دي فاربه": 1, "آين بيسشن": 1, "أوف فيدرزين": 1, "أوف فيدرهورين": 1, "أوند دو": 1, "أوند زي": 1, "إبسيلون": 1, "إس تسيت": 1, "إم أوتو": 1, "إن دويتشلاند شبريشت مان دويتش": 1, "إيش": 1, "إيش بين": 1, "إيش شبريشه دويتش": 1, "إيش فونه إن برلين": 1, "إيش كومه أوس": 1, "إيش ليرنه دويتش": 1, "إيش ماج دويتش": 1, "إيش هايسه": 1, "بس بالد": 1, "بس شبيتر": 1, "بيجروسيجن": 1, "تسيت": 1, "تشوس": 1, "جروس زي": 1, "جوتن آبند": 1, "جوتن تاج": 1, "جوتن مورجن": 1, "جوتن ناخت": 1, "داس": 1, "داس أوتو": 1, "داس إست كفاتش": 1, "داس إسن": 1, "داس بوخ": 1, "داس راتهاوس": 1, "داس فاررات": 1, "داس فورت": 1, "داس كفيتس": 1, "داس كيند": 1, "داس هاوس": 1, "دانكه": 1, "دويتش إست آينه شبراخه": 1, "دي": 1, "دي أور": 1, "دي أوما": 1, "دي إبفل": 1, "دي إنزل": 1, "دي بانانه": 1, "دي بوليتساي": 1, "دي راتّه": 1, "دي زوسّه": 1, "دي زونّه": 1, "دي شتراسّه": 1, "دي كفالّه": 1, "دي ياكه": 1, "دير": 1, "دير أبفل": 1, "دير أوبا": 1, "دير بولوفَر": 1, "دير تسان": 1, "دير تيش": 1, "دير جارتن": 1, "دير روك": 1, "دير فوجل": 1, "دير كوس": 1, "دير موند": 1, "ديش": 1, "ريشتس": 1, "رينّن": 1, "سيرفوس": 1, "فراو": 1, "فو": 1, "فو إست داس أوتو": 1, "فو فونست دو": 1, "فو فونن زي": 1, "فوهير كومن زي": 1, "في هايست دو": 1, "في هايسن زي": 1, "فيلايشت": 1, "كومست دو": 1, "ليكسيون": 1, "مان": 1, "ماين نامه إست": 1, "ناين": 1, "هالو": 1, "آه": 1, "دي أربايت": 1, "بيه": 1, "دير بال": 1, "تسيه": 1, "دير كومبيوتر": 1, "داس كافيه": 1, "دير شيف": 1, "ديه": 1, "داس دورف": 1, "دي دوشه": 1, "داس داتوم": 1, "داس آيس": 1, "دير إلفانت": 1, "دي إيكه": 1, "إف": 1, "داس فينستر": 1, "دي فاميليه": 1, "دير فيش": 1, "جيه": 1, "داس جيلت": 1, "داس جلاس": 1, "ها": 1, "دير هوند": 1, "دي هاند": 1, "دي إنفورماتسيون": 1, "دير إيجل": 1, "يوت": 1, "داس يار": 1, "دير يونجه": 1, "كا": 1, "دير كافيه": 1, "دي كاتسه": 1, "إل": 1, "داس ليشت": 1, "دير ليرر": 1, "دي لامبه": 1, "إم": 1, "دير مان": 1, "دي ميلش": 1, "داس ميا": 1, "إن": 1, "دي ناخت": 1, "دي نازه": 1, "دير نامه": 1, "داس أوبست": 1, "دي بيتسا": 1, "داس بابير": 1, "كو": 1, "دي كفيله": 1, "دير كفاتش": 1, "إر": 1, "داس رات": 1, "دي ريشنونج": 1, "إس": 1, "دي شوله": 1, "دي زونه": 1, "دير زون": 1, "تيه": 1, "دي تاشه": 1, "دير تيه": 1, "دي أو-بان": 1, "دير أونترريشت": 1, "فاو": 1, "دير فاتر": 1, "دير فيركويفر": 1, "فيه": 1, "داس فاسر": 1, "دي فوخه": 1, "داس فيتر": 1, "إكس": 1, "داس كسيلوفون": 1, "داس يوجا": 1, "داس إبسيلون": 1, "دير تسوج": 1, "دي تسايت": 1, "آه أوملاوت": 1, "دي إرتستين": 1, "إهنليش": 1, "أوه أوملاوت": 1, "داس أول": 1, "أوستَرايش": 1, "أوفنن": 1, "أُو أوملاوت": 1, "دي أوبونج": 1, "أوبَر": 1, "أوبَرزيتسن": 1, "دي شتراسه": 1, "دير فوس": 1, "جروس": 1, "زاين": 1, "جيهن": 1, "كومن": 1, "ماخن": 1, "شبريشن": 1, "أربايتن": 1, "فونن": 1, "فارن": 1, "ليرنن": 1, "فيرشتيهن": 1, "زيهن": 1, "شلافن": 1, "أوفشتيهن": 1, "شبيلن": 1, "جيهبن": 1, "نيهمن": 1, "فراجن": 1, "بيتسالن": 1, "هايسن": 1, "فليجن": 1, "لاوفن": 1, "هورن": 1, "برينجن": 1, "فيركاوفن": 1, "إوفنن": 1, "شليسن": 1, "زوشن": 1, "فارتن": 1, "بجينن": 1, "إندن": 1, "بنوتسن": 1, "إركلهرن": 1, "أوبن": 1, "فيدرهولن": 1, "أنفانجن": 1, "أوفهورن": 1, "كونن": 1, "موسن": 1, "فولن": 1, "دورفن": 1, "زولن": 1, "موجن": 1, "فيسن": 1, "فيردن": 1, "بلايبن": 1, "تراجن": 1, "تريفن": 1, "دينكن": 1, "أنروفن": 1, "آينكاوفن": 1, "كوخن": 1, "جوتِه ناخت": 1, "بِتّه": 1, "إنتشولديجونج": 1, "في جيتس": 1, "فيلكومن": 1, "دير جوب": 1, "دير بيروف": 1, "دي ليررين": 1, "دير آرتست": 1, "دير إنجينيور": 1, "دير فيركاوفر": 1, "داس بورو": 1, "دير كوليجِه": 1, "دي فيرما": 1, "داس جِهالت": 1, "دي موتر": 1, "دير برودر": 1, "دي شفيستر": 1, "دي توختر": 1, "دير أونكل": 1, "دي تانته": 1, "دي إلترن": 1, "دير جروسفاتر": 1, "دي جروسموتر": 1, "فيرهايراتِت": 1, "داس بروت": 1, "دير رايس": 1, "داس فلايش": 1, "داس هون": 1, "دير كيزِه": 1, "داس آي": 1, "داس جيموزِه": 1, "ليكر": 1, "دير زوبرماركت": 1, "داس جِشيفت": 1, "دير برايس": 1, "داس جيلد": 1, "دي كاسِه": 1, "دير آينكاوفسفاجن": 1, "بيليش": 1, "تويَر": 1, "بيتساهلن": 1, "دي توتِه": 1, "دير رابات": 1, "دي جروسِه": 1, "دي رايزِه": 1, "دير بوس": 1, "داس فلوكتسويج": 1, "دير بان هوف": 1, "دير فلوكهافن": 1, "دي فاركارته": 1, "داس هوتيل": 1, "دير كوفر": 1, "دير أورلاوب": 1, "دي شتات": 1, "آنكومن": 1, "دير تاج": 1, "دي فوشِه": 1, "دير مونات": 1, "هويتِه": 1, "مورجن": 1, "جيسترن": 1, "يتست": 1, "دير مورجن": 1, "دير آبند": 1, "فرو": 1, "شبيت": 1, "دي جيزوندهايت": 1, "دير تسانآرتست": 1, "داس كرانكنهاوس": 1, "دي أبوتيكِه": 1, "دي ميديتسين": 1, "دي تابليتِه": 1, "دير كوبف": 1, "دير باوخ": 1, "دير هالس": 1, "داس فيبر": 1, "كرانك": 1, "جيزوند": 1, "مودِه": 1, "دي شميرتسن": 1, "دي فونونج": 1, "داس تسيمر": 1, "دي كوشِه": 1, "داس باد": 1, "داس شلافتسيمر": 1, "دير شتول": 1, "داس بيت": 1, "دي تور": 1, "دير شلوسل": 1, "دي ميتِه": 1, "دي شتراسِه": 1, "لينكس": 1, "جيرادِه آوس": 1, "دي إكِه": 1, "دي أمبل": 1, "دير بلاتس": 1, "دي بروكِه": 1, "نا": 1, "فايت": 1, "دي كارته": 1, "أببيجن": 1, "دير فيج": 1, "دي هالتيشتيلِه": 1, "ا": 1, "ي": 1, "ه": 1}, skip: '[data-noi18n],#roomMsgs,#roomChatMsgs,#chatMsgs,#dmMsgs,.rmsg,.msg' };


  /* ---- language content files: (language, block id) keyed rendering ---- */
  var LANG_FILES = { de: 'de.json', fr: 'fr.json', es: 'es.json' };
  var LANG_NAMES = { de: 'Deutsch', fr: 'Français', es: 'Español' };
  var SITE_LANG = 'de';
  try { var _sl = localStorage.getItem('dg_learn'); if (_sl && LANG_FILES[_sl]) SITE_LANG = _sl; } catch (e) {}
  try { window.dgCourseLang = function () { return SITE_LANG; }; } catch (e) {}
  var B_FILE = null, B_LOADING = false, B_AR = null;
  function bLoc(o) {
    if (o == null) return '';
    if (typeof o === 'string') return o;
    var k = I18N.lang === 'en' ? 'en' : 'ar';
    return o[k] != null && o[k] !== '' ? o[k] : (o.ar || '');
  }
  function bEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function bFmt(s) {
    var t = bEsc(bLoc(s));
    t = t.replace(/\[\[([\s\S]*?)\]\]/g, '<span class="iso">$1</span>');
    t = t.replace(/\*\*([\s\S]*?)\*\*/g, '<b>$1</b>');
    t = t.replace(/&lt;span class="ctag"&gt;/g, '<span class="ctag">').replace(/&lt;\/span&gt;/g, '</span>');
    return t;
  }
  var SPK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 0-2.5-4.03v8.06A4.5 4.5 0 0 0 16.5 12zM14 3.23v2.06a6.5 6.5 0 0 1 0 13.42v2.06A8.5 8.5 0 0 0 14 3.23z"/></svg>';
  function bSpk(say) {
    var s = bEsc(say || '');
    return '<button class="spk" type="button" data-say="' + s + '" aria-label="' + (I18N.lang === 'en' ? 'Listen: ' : 'اسمع ') + s + '">' + SPK_SVG + '</button>';
  }
  function bLine(p) {
    var say = p.say || p.de || '';
    return '<div class="tline" data-say="' + bEsc(say) + '">' + bSpk(say) +
      '<div class="tmeta"><div class="de">' + bFmt(p.de) + '</div><div class="tr">' + bFmt(p.tr) + '</div></div></div>';
  }
  function bPart(p) {
    var i, h;
    switch (p.type) {
      case 'note':
        return '<div class="note">' + bFmt(p.text) + '</div>';
      case 'label':
        return '<div class="tlbl">' + bFmt(p.text) + '</div>';
      case 'line':
        return bLine(p);
      case 'gex':
        return '<div class="gex" data-say="' + bEsc(p.say || p.de || '') + '"><div class="de">' + bFmt(p.de) + '</div><div class="tr">' + bFmt(p.tr) + '</div></div>';
      case 'table':
        h = '<div class="bscroll"><table class="btab' + (p.cls ? ' ' + bEsc(p.cls) : '') + '"><thead><tr>';
        for (i = 0; i < p.columns.length; i++) {
          var c = p.columns[i];
          h += '<th>' + (c.code ? '<b>' + bEsc(c.code) + '</b>' : '') + bFmt(c.label) + '</th>';
        }
        h += '</tr></thead><tbody>';
        for (i = 0; i < p.rows.length; i++) {
          var r = p.rows[i];
          h += '<tr><td class="p">' + (r.label_say ? '<span class="g" data-say="' + bEsc(r.label_say) + '">' + bFmt(r.label) + '</span>' : bFmt(r.label)) + '</td>';
          for (var j = 0; j < r.cells.length; j++) {
            var cl = r.cells[j];
            h += '<td><span class="g" data-say="' + bEsc(cl.say || cl.text) + '">' + bEsc(cl.text) + '</span></td>';
          }
          h += '</tr>';
        }
        return h + '</tbody></table></div>';
      case 'cards':
        h = '<div class="tgrid">';
        for (i = 0; i < p.items.length; i++) {
          var it = p.items[i];
          h += '<div class="wcard" data-say="' + bEsc(it.say || it.word) + '"><div class="wtop"><div class="de">' + bEsc(it.word) + '</div>' + bSpk(it.say || it.word) + '</div>';
          if (it.pron && I18N.lang !== 'en') h += '<div class="pron-line"><span class="lab">' + (I18N.lang === 'en' ? 'say it' : 'النطق') + '</span>' + bEsc(it.pron) + '</div>';
          h += '<div class="ar">' + bFmt(it.meaning) + '</div>';
          if (it.lines) for (var k = 0; k < it.lines.length; k++) h += bLine(it.lines[k]);
          h += '</div>';
        }
        return h + '</div>';
      case 'grid':
        h = '<div class="numgrid' + (p.layout === 'days' ? ' days' : '') + '">';
        for (i = 0; i < p.items.length; i++) {
          var g = p.items[i];
          h += '<div class="numcell" data-say="' + bEsc(g.say || g.word) + '">';
          if (g.num != null) h += '<b>' + bEsc(g.num) + '</b>';
          h += '<div class="de">' + bEsc(g.word) + '</div>';
          if (g.pron && I18N.lang !== 'en') h += '<div class="ar">' + bEsc(g.pron) + '</div>';
          if (p.layout === 'days') h += '<div class="ar">' + bFmt(g.meaning) + '</div>';
          h += '</div>';
        }
        return h + '</div>';
      case 'topic':
        h = '<div class="gtopic rv"><div class="gtop"><h3 class="gtitle">' + bFmt(p.title) + '</h3><span class="glvl">' + bEsc(p.level == null ? '' : p.level) + '</span></div>' +
          '<div class="gsub">' + bEsc(p.native || '') + '</div><p class="gtext">' + bFmt(p.text) + '</p>';
        if (p.lines) for (i = 0; i < p.lines.length; i++) h += bLine(p.lines[i]);
        return h + '</div>';
      default:
        return '';
    }
  }
  function bBlock(b) {
    var parts = b.parts || [], h = '', i, onlyTopics = true;
    for (i = 0; i < parts.length; i++) if (parts[i].type !== 'topic') onlyTopics = false;
    var head = '<div class="thead"><h3 class="ttitle">' + bEsc(b.title || '') + '</h3>' +
      (b.bar ? '<span class="tbar">' + bFmt(b.bar) + '</span>' : '') +
      (b.count ? '<span class="tcount">' + bFmt(b.count) + '</span>' : '') + '</div>';
    if (onlyTopics) {
      h = '<div class="tblock rv">' + head + '</div>';
      for (i = 0; i < parts.length; i++) h += bPart(parts[i]);
      return h;
    }
    h = '<div class="tblock rv">' + head;
    for (i = 0; i < parts.length; i++) h += bPart(parts[i]);
    return h + '</div>';
  }

  function i18nStyle() {
    if (document.getElementById('i18nCss')) return;
    var st = document.createElement('style');
    st.id = 'i18nCss';
    st.textContent = [
      'body.lang-en .tr,body.lang-en .ar,body.lang-en .extr,body.lang-en .forms,',
      'body.lang-en .vbody,body.lang-en .gex .tr,body.lang-en .tmeta .tr,',
      'body.lang-en .note,body.lang-en .tlbl,body.lang-en .gtext,body.lang-en .gsub,',
      'body.lang-en .pron-line,body.lang-en .bscroll,body.lang-en .gtopic,body.lang-en .wcard,',
      'body.lang-en .vcard,body.lang-en .exrow,body.lang-en .shead,body.lang-en .gnote,',
      'body.lang-en .numcell,body.lang-en .lrow,body.lang-en table.btab th,body.lang-en table.btab td.p',
      '{direction:ltr;text-align:left}',
      'body.lang-en .shead h2,body.lang-en .shead .shint,body.lang-en .thead{text-align:left}'
    ].join('');
    document.head.appendChild(st);
  }

  function verbsRender() {
    var box = document.getElementById('verblist');
    if (!box || !B_FILE || !B_FILE.verbs) return;
    var lab = I18N.lang === 'en' ? 'Present:' : 'المضارع:';
    var h = '';
    for (var i = 0; i < B_FILE.verbs.length; i++) {
      var v = B_FILE.verbs[i];
      var inf = v.inf || '';
      var mean = v[I18N.lang === 'en' ? 'en' : 'ar'] || v.ar || '';
      var exm = v[I18N.lang === 'en' ? 'exen' : 'exar'] || v.exar || '';
      h += '<div class="vcard rv" data-s="' + bEsc((inf + ' ' + (v.ar || '') + ' ' + (v.en || '') + ' ' + (v.ex || '')).toLowerCase()) + '">';
      h += '<div class="vhead"><div class="de" dir="ltr">' + bEsc(inf) + '</div>' + bSpk(inf) + '</div>';
      h += '<div class="vbody">';
      if (v.pron && I18N.lang !== 'en') h += '<div class="pron-line">' + bEsc(v.pron) + '</div>';
      h += '<div class="ar">' + bEsc(mean) + '</div></div>';
      h += '<div class="forms"><b>' + bEsc(lab) + '</b> <span class="fv" dir="ltr">' + bEsc(v.forms || '') + '</span></div>';
      if (v.ex) {
        h += '<div class="exrow">' + bSpk(v.ex) + '<div><div class="de" dir="ltr">' + bEsc(v.ex) + '</div>' +
          (exm ? '<div class="extr">' + bEsc(exm) + '</div>' : '') + '</div></div>';
      }
      h += '</div>';
    }
    box.innerHTML = h;
    var sh = document.querySelector('#verbs .shint');
    if (sh) sh.textContent = (I18N.lang === 'en' ? B_FILE.verbs.length + ' verbs' : B_FILE.verbs.length + ' فعل');
  }

  function basicsRender(lang) {
    var wrap = document.querySelector('#basics .wrap');
    if (!wrap) return;
    if (B_AR == null) B_AR = wrap.innerHTML;
    if (B_FILE) { paintBasics(wrap); try { verbsRender(); } catch (e) {} return; }
    if (B_LOADING) return;
    B_LOADING = true;
    var url = (LANG_FILES[SITE_LANG] || 'de.json');
    fetch(url, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      B_FILE = j; B_LOADING = false; try { homeTag(); } catch (e) {}; try { homeApply(); } catch (e) {}; try { if (typeof assistantApply === 'function') assistantApply(); } catch (e) {}
      try {
        (j.home || []).forEach(function (b2) { if (b2 && b2.ar && b2.en) I18N.dict[b2.ar] = b2.en; });
        if (I18N.lang === 'en') { try { i18nEl(document.body); } catch (e) {} }
      } catch (e) {} paintBasics(wrap); try { verbsRender(); } catch (e) {}
    }).catch(function (e) { B_LOADING = false; });
  }
  function paintBasics(wrap) {
    if (!B_FILE || !B_FILE.basics) return;
    var blocks = B_FILE.basics.blocks || [], h = '', i;
    for (i = 0; i < blocks.length; i++) h += bBlock(blocks[i]);
    wrap.innerHTML = h;
    wrap.setAttribute('data-rendered', '1');
    try { i18nEl(wrap); } catch (e) {}
  }

  try { window.I18N = I18N; } catch (e) {}

  function i18nApply(lang, silent) {
    I18N.lang = lang === 'en' ? 'en' : 'ar';
    try { localStorage.setItem('dg_lang', I18N.lang); } catch (e) {}
    var h = document.documentElement;
    h.setAttribute('lang', I18N.lang === 'en' ? 'en' : 'ar');
    h.setAttribute('dir', I18N.lang === 'en' ? 'ltr' : 'rtl');
    if (document.body) document.body.classList.toggle('lang-en', I18N.lang === 'en');
    try { i18nStyle(); } catch (e) {}
    i18nEl(document.body);
    var btns = document.querySelectorAll('[data-langbtn]');
    for (var i = 0; i < btns.length; i++) btns[i].textContent = I18N.lang === 'en' ? 'AR' : 'EN';
    if (!silent) {
      try { paint(); } catch (e) {}
      try { roomsRender(); } catch (e) {}
      try { roomPageRender(); } catch (e) {}
      try { i18nEl(document.body); } catch (e) {}
    }
    try { basicsRender(I18N.lang); } catch (e) {}
    try { if (window.dgDictSync) window.dgDictSync(); } catch (e) {}
    try { brandPaint(); } catch (e) {}
    try { if (PB.ready) pbPaint(); } catch (e) {}
    try { homeApply(); } catch (e) {}
    try { homeApplySoon(); } catch (e) {}
  }

  var I18N_RULES = [
    [/^المضارع:$/, 'Present tense:'],
    [/^الكل \((\d+)\)$/, 'All ($1)'],
    [/^(\d+) كلمة$/, function (m) { return m[1] === '1' ? '1 word' : m[1] + ' words'; }],
    [/^(\d+) عضو$/, function (m) { return m[1] === '1' ? '1 member' : m[1] + ' members'; }],
    [/^(\d+) مواضيع · (\d+) كلمة$/, '$1 topics · $2 words'],
    [/^(\d+) كلمة · (\d+) جمل · (\d+) أسئلة$/, '$1 words · $2 sentences · $3 questions'],
    [/^(\d+) متابع · (\d+) صديق$/, '$1 followers · $2 friends'],
    [/^(\d+) فعل · مع المضارع ومثال$/, '$1 verbs · with the present tense and an example'],
    [/^(\d+) فعل$/, '$1 verbs'],
    [/^(\d+) سؤال$/, '$1 questions'],
    [/^(\d+) جملة$/, '$1 sentences'],
    [/^(\d+) موضوع$/, '$1 topics'],
    [/^الجمع: (.+)$/, 'plural: $1'],
    [/^غلط — الصح: (.+)$/, 'Wrong. The right answer: $1'],
    [/^صح ✅$/, 'Right ✅']
  ];
  function i18nRule(s) {
    for (var i = 0; i < I18N_RULES.length; i++) {
      var r = I18N_RULES[i];
      if (r[0].test(s)) return s.replace(r[0], r[1]);
    }
    return null;
  }

  function i18nTr(s) {
    if (I18N.lang !== 'en') return s;
    if (I18N.dict[s]) return I18N.dict[s];
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
    if (m && I18N.dict[m[2]]) return m[1] + I18N.dict[m[2]] + m[3];
    if (m && m[2]) { var rv = i18nRule(m[2]); if (rv !== null) return m[1] + rv + m[3]; }
    return s;
  }
  var I18N_ORIG = new Map();
  function i18nNode(node) {
    var p = node.parentNode;
    if (!p || !p.closest) return;
    try { if (p.closest(I18N.skip)) return; } catch (e) {}
    if (I18N.lang !== 'en') {
      if (I18N_ORIG.has(node)) {
        var o = I18N_ORIG.get(node);
        if (node.nodeValue !== o) node.nodeValue = o;
      }
      return;
    }
    if (!I18N_ORIG.has(node) || (node.__i18nLast !== undefined && node.nodeValue !== node.__i18nLast)) I18N_ORIG.set(node, node.nodeValue);
    var base = I18N_ORIG.get(node);
    if (I18N.hide) {
      var hm = /^(\s*)([\s\S]*?)(\s*)$/.exec(base || '');
      if (hm && hm[2] && I18N.hide[hm[2]]) { if (node.nodeValue !== '') node.nodeValue = ''; return; }
    }
    var v = i18nTr(base);
    if (v !== node.nodeValue) node.nodeValue = v;
    node.__i18nLast = v;
  }
  function i18nEl(root) {
    if (!root) return;
    if (root.nodeType === 3) { i18nNode(root); return; }
    if (root.nodeType !== 1) return;
    var attrs = ['placeholder', 'title', 'aria-label'];
    for (var a = 0; a < attrs.length; a++) {
      var v = root.getAttribute ? root.getAttribute(attrs[a]) : null;
      if (!v) continue;
      if (I18N.lang !== 'en') {
        if (I18N_ORIG.has(root)) {
          var store0 = I18N_ORIG.get(root);
          if (store0 && store0[attrs[a]]) root.setAttribute(attrs[a], store0[attrs[a]]);
        }
        continue;
      }
      if (!I18N_ORIG.has(root)) I18N_ORIG.set(root, {});
      var store = I18N_ORIG.get(root);
      if (!store[attrs[a]]) store[attrs[a]] = v;
      var tv = i18nTr(store[attrs[a]]);
      if (tv !== root.getAttribute(attrs[a])) root.setAttribute(attrs[a], tv);
    }
    if (!root.querySelectorAll) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var n = w.nextNode();
    while (n) { i18nNode(n); n = w.nextNode(); }
  }
  function i18nToggle() { i18nApply(I18N.lang === 'en' ? 'ar' : 'en'); }
  function i18nWatch() {
    if (!window.MutationObserver || I18N.obs) return;
    I18N.obs = new MutationObserver(function (list) {
      if (I18N.lang !== 'en') return;
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (m.type === 'characterData') i18nNode(m.target);
        else if (m.addedNodes) for (var j = 0; j < m.addedNodes.length; j++) i18nEl(m.addedNodes[j]);
      }
    });
    I18N.obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  }


  var BRAND_UI = { ar: 'عربي', en: 'English' };
  var TITLES = {
    de: { ar: 'الألماني — كلمات، حروف، أفعال واختبار', en: 'German — words, letters, verbs and a quiz' },
    fr: { ar: 'الفرنساوي — كلمات، حروف، أفعال واختبار', en: 'French — words, letters, verbs and a quiz' },
    es: { ar: 'الإسباني — كلمات، حروف، أفعال واختبار', en: 'Spanish — words, letters, verbs and a quiz' }
  };

  var LWORD = {
    fr: [['بالألماني','بالفرنساوي'],['الألماني','الفرنساوي'],['ألماني','فرنساوي']],
    es: [['بالألماني','بالإسباني'],['الألماني','الإسباني'],['ألماني','إسباني']]
  };
  var LWORD_EN = { fr: 'French', es: 'Spanish', de: 'German' };
  var LWORD_ROOTS = ['.brand', '.gnote', '.step p', '#q'];
  var _lwOrig = null;
  function lwRoots() {
    var roots = [];
    LWORD_ROOTS.forEach(function (sel) {
      var n = document.querySelectorAll(sel);
      for (var i = 0; i < n.length; i++) if (roots.indexOf(n[i]) < 0) roots.push(n[i]);
    });
    return roots;
  }
  function lwWalk(root, fn) {
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false), t;
    while ((t = w.nextNode())) fn(t);
  }
  function langWordPaint() {
    var q0 = document.getElementById('q');
    if (I18N.lang === 'en') {
      if (q0) {
        if (!q0.dataset.origPh && q0.getAttribute('placeholder')) q0.dataset.origPh = q0.getAttribute('placeholder');
        q0.setAttribute('placeholder', 'Search a word or meaning in German, French or Spanish\u2026');
      }
      return;
    }
    var map = LWORD[SITE_LANG] || null;
    var sel = '.gnote, .step p';
    var nodes = document.querySelectorAll(sel);
    if (!window._lwOrig) window._lwOrig = new WeakMap();
    for (var i = 0; i < nodes.length; i++) {
      var w = document.createTreeWalker(nodes[i], NodeFilter.SHOW_TEXT, null, false), t;
      while ((t = w.nextNode())) {
        if (!window._lwOrig.has(t)) window._lwOrig.set(t, t.nodeValue);
        var v = window._lwOrig.get(t);
        if (map) map.forEach(function (m) { v = v.split(m[0]).join(m[1]); });
        if (t.nodeValue !== v) t.nodeValue = v;
      }
    }
    var q = document.getElementById('q');
    if (q) {
      if (!q.dataset.origPh && q.getAttribute('placeholder')) q.dataset.origPh = q.getAttribute('placeholder');
      var ph = q.dataset.origPh;
      if (ph) {
        if (map) map.forEach(function (m) { ph = ph.split(m[0]).join(m[1]); });
        q.setAttribute('placeholder', ph);
      }
    }
  }

  function homeResolve(root, k) {
    var parts = String(k || '').split('>'), cur = root;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], m = /^([a-z0-9]+)(?:#([^:]+))?:nth-child\((\d+)\)$/.exec(p);
      if (!m) return null;
      if (i === 0 && cur.tagName && cur.tagName.toLowerCase() === m[1]) continue;
      var want = parseInt(m[3], 10), found = null;
      var c = cur.children[want - 1];
      if (c && c.tagName.toLowerCase() === m[1] && (!m[2] || c.id === m[2])) found = c;
      if (!found) return null;
      cur = found;
    }
    return cur;
  }

  var HOME_TAGGED = false;
  function homeTag() {
    var blocks = B_FILE && B_FILE.home;
    if (!blocks || HOME_TAGGED) return;
    var sec = document.querySelector('.page[data-route="home"]');
    if (!sec) return;
    var n = 0;
    for (var i = 0; i < blocks.length; i++) {
      var el2 = homeResolve(sec, blocks[i].k);
      if (!el2) continue;
      if (!el2.getAttribute('data-hk')) { el2.setAttribute('data-hk', 'h' + i); n++; }
    }
    if (n) HOME_TAGGED = true;
  }


  function homeApplySoon() {
    [0, 80, 250].forEach(function (ms) {
      setTimeout(function () { try { homeTag(); homeApply(); homeStatsApply(); grammarApply(); topicsApply(); wordsApply(); alphaApply(); labelsApply(); assistantApply(); try { asstBind(); } catch (e) {} if (window.dgQuizSetPool) window.dgQuizSetPool(B_FILE); } catch (e) {} }, ms);
    });
  }

  function homeStatsApply() {
    try {
      var f = B_FILE || null;
      var vb = document.querySelector('#stVerbs');
      if (vb) {
        var nv = (f && f.verbs && f.verbs.length) ? f.verbs.length : null;
        if (nv) vb.textContent = nv;
        else if (f && f.stats && f.stats.verbs) vb.textContent = f.stats.verbs;
      }
      var wb = document.querySelector('#stWords');
      if (wb) {
        var nw = document.querySelectorAll('#words .wcard').length;
        if (nw) wb.textContent = nw;
        else if (f && f.stats && f.stats.words) wb.textContent = f.stats.words;
      }
      var lb = document.querySelector('#stLetters');
      if (lb) {
        var nl = document.querySelectorAll('#alphabet .lcard').length;
        if (nl) lb.textContent = nl;
        else if (f && f.stats && f.stats.letters) lb.textContent = f.stats.letters;
      }
    } catch (e) {}
  }

  var TOPIC_SLOTS = [];

  function topicsApply() {
    var f = B_FILE || null;
    if (!f) return;
    var en = I18N.lang === 'en';
    var list = f.topics || [];
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var node = null;
      try { node = document.querySelector(String(b.k).replace(/^topics\./, '')); } catch (e) { node = null; }
      if (!node) continue;
      if (b.slot) {
        var target = node.parentNode ? node.parentNode.querySelector('.de') : null;
        if (!target) continue;
        if (target.__latOrig === undefined) { target.__latOrig = target.textContent; TOPIC_SLOTS.push(target); }
        if (b.lat) { target.textContent = b.lat; target.dir = 'ltr'; target.lang = (f.lang || 'fr'); }
        else { target.textContent = target.__latOrig; }
        continue;
      }
      var txt = (en && b.en) ? b.en : b.ar;
      if (!txt) continue;
      var tn = null;
      for (var j = 0; j < node.childNodes.length; j++) { if (node.childNodes[j].nodeType === 3) { tn = node.childNodes[j]; break; } }
      if (tn) { tn.nodeValue = txt; if (en && b.en) { try { I18N_ORIG.set(tn, b.ar); } catch (e) {} } }
      else node.textContent = txt;
    }
    var pr = document.querySelectorAll('#topics .pron-line, #topiclist .pron-line');
    for (i = 0; i < pr.length; i++) pr[i].style.display = (f.lang === 'de') ? '' : 'none';
  }

  function wordsApply() {
    var f = B_FILE || null;
    if (!f) return;
    var list = f.words || [];
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var node = null;
      try { node = document.querySelector(String(b.k).replace(/^words\./, '')); } catch (e) { node = null; }
      if (!node) continue;
      if (node.closest && node.closest('[data-dict]')) continue;
      var target = node.parentNode ? node.parentNode.querySelector('.de') : null;
      if (!target) continue;
      if (target.closest && target.closest('[data-dict]')) continue;
      if (target.__wOrig === undefined) target.__wOrig = target.textContent;
      if (b.lat) { target.textContent = b.lat; target.dir = 'ltr'; target.lang = (f.lang || 'fr'); }
      else { target.textContent = target.__wOrig; }
    }
    var pr = document.querySelectorAll('#words .pron-line, #wordlist .pron-line');
    for (i = 0; i < pr.length; i++) pr[i].style.display = (f.lang === 'de') ? '' : 'none';
    var wc = f.wch || [];
    if (f.lang === 'de' || !wc.length) { wchRestore(); }
    else {
      for (i = 0; i < wc.length; i++) {
        var c = wc[i];
        var cn = null;
        try { cn = document.querySelector(String(c.k).replace(/^words\./, '')); } catch (e) { cn = null; }
        if (!cn || !c.t) continue;
        if (cn.closest && cn.closest('[data-dict]')) continue;
        if (cn.__wchOrig === undefined) { cn.__wchOrig = cn.textContent; WCH_NODES.push(cn); }
        cn.textContent = c.t;
      }
    }
  }

  var WCH_NODES = [];
  function wchRestore() {
    for (var i = 0; i < WCH_NODES.length; i++) {
      var n = WCH_NODES[i];
      if (n.__wchOrig !== undefined) n.textContent = n.__wchOrig;
    }
  }

  function alphaApply() {
    var f = B_FILE || null;
    if (!f) return;
    var en = I18N.lang === 'en';
    var i, j;
    var list = f.alpha || [];
    for (i = 0; i < list.length; i++) {
      var b = list[i];
      var node = null;
      try { node = document.querySelector(String(b.k).replace(/^alphabet\./, '')); } catch (e) { node = null; }
      if (!node) continue;
      var txt = (en && b.en) ? b.en : b.ar;
      if (!txt) continue;
      var tn = null;
      for (j = 0; j < node.childNodes.length; j++) { if (node.childNodes[j].nodeType === 3) { tn = node.childNodes[j]; break; } }
      if (tn) { tn.nodeValue = txt; if (en && b.en) { try { I18N_ORIG.set(tn, b.ar); } catch (e) {} } }
      else node.textContent = txt;
    }
    var ex = f.alat || [];
    for (i = 0; i < ex.length; i++) {
      var g = ex[i];
      var pn = null;
      try { pn = document.querySelector(String(g.k).replace(/^alphabet\./, '')); } catch (e) { pn = null; }
      if (!pn || !pn.parentNode) continue;
      var de = pn.parentNode.querySelector('.de');
      if (!de) continue;
      if (de.__aOrig === undefined) de.__aOrig = de.textContent;
      if (g.lat) { de.textContent = g.lat; de.dir = 'ltr'; de.lang = (f.lang || 'fr'); }
      else { de.textContent = de.__aOrig; }
    }
    var pr = document.querySelectorAll('#alphabet .pron-line');
    for (i = 0; i < pr.length; i++) pr[i].style.display = (f.lang === 'de') ? '' : 'none';
    var cards = document.querySelectorAll('#alphabet .lcard');
    for (i = 0; i < cards.length; i++) {
      var gl = cards[i].querySelector('.lgl');
      var nm = cards[i].querySelector('.lname');
      if (!gl || !nm) continue;
      if (gl.__glOrig === undefined) gl.__glOrig = gl.textContent;
      if (f.lang === 'de') { gl.textContent = gl.__glOrig; }
      else if (nm.textContent.trim()) { gl.textContent = nm.textContent.trim(); }
    }
  }

  /* ---------------- AI helper page ---------------- */
  var ASST = { msgs: [], busy: false, bound: false };
  var ASST_LINE = {
    de: '\u0628\u0646\u0633\u0627\u0639\u062f\u0643 \u0641\u064a \u0627\u0644\u0623\u0644\u0645\u0627\u0646\u064a',
    fr: '\u0628\u0646\u0633\u0627\u0639\u062f\u0643 \u0641\u064a \u0627\u0644\u0641\u0631\u0646\u0633\u0627\u0648\u064a',
    es: '\u0628\u0646\u0633\u0627\u0639\u062f\u0643 \u0641\u064a \u0627\u0644\u0625\u0633\u0628\u0627\u0646\u064a'
  };
  var ASST_LINE_EN = { de: 'I help you with German', fr: 'I help you with French', es: 'I help you with Spanish' };
  var ASST_NOTREADY_EN = 'The helper is not connected to a model yet. You can ask once the key is set; the topics and words still work.';
  var ASST_ERROR_EN = 'Something went wrong while I was preparing the reply. Try sending the question again.';
  var ASST_NOTREADY = '\u0627\u0644\u0645\u0633\u0627\u0639\u062f \u0644\u0633\u0647 \u0645\u0634 \u0645\u062a\u0648\u0635\u0651\u0644 \u0628\u0627\u0644\u0645\u0648\u062f\u064a\u0644. \u0645\u0645\u0643\u0646 \u062a\u0633\u0623\u0644 \u0628\u0639\u062f \u0645\u0627 \u064a\u062a\u0638\u0628\u0637 \u0627\u0644\u0645\u0641\u062a\u0627\u062d\u060c \u0648\u0633\u0627\u0639\u062a\u0647\u0627 \u0627\u0644\u0645\u0648\u0627\u0636\u064a\u0639 \u0648\u0627\u0644\u0643\u0644\u0645\u0627\u062a \u0644\u0633\u0647 \u0634\u063a\u0627\u0644\u0629.';
  var ASST_ERROR = '\u062d\u0635\u0644\u062a \u0645\u0634\u0643\u0644\u0629 \u0648\u0627\u0646\u0627 \u0628\u062c\u0647\u0632 \u0627\u0644\u0631\u062f. \u062c\u0631\u0651\u0628 \u062a\u0628\u0639\u062a \u0627\u0644\u0633\u0624\u0627\u0644 \u062a\u0627\u0646\u064a.';
  function asstEl(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function asstEsc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function asstInline(v) {
    var x = asstEsc(v);
    x = x.replace(/`([^`]+)`/g, function (_, c) { return '<code>' + c + '</code>'; });
    x = x.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    x = x.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    x = x.replace(/(^|[^*])\*([^*\n]+)\*/g, function (_, a, b) { return a + '<em>' + b + '</em>'; });
    x = x.replace(/(^|[^_])_([^_\n]+)_/g, function (_, a, b) { return a + '<em>' + b + '</em>'; });
    x = x.replace(/\*/g, '');
    return x;
  }
  function asstCells(row) {
    var s2 = row.replace(/^\|/, '').replace(/\|$/, '');
    var out = [], cur = '', i;
    for (i = 0; i < s2.length; i++) {
      if (s2.charAt(i) === '|') { out.push(cur); cur = ''; } else cur += s2.charAt(i);
    }
    out.push(cur);
    return out;
  }
  function asstTable(rows) {
    var body = rows.slice(1), i, cells, r;
    if (body.length && /^\s*\|?[\s:\-|]+\|?\s*$/.test(body[0])) body = body.slice(1);
    var h = '<table class="amtab"><thead><tr>';
    cells = asstCells(rows[0]);
    for (i = 0; i < cells.length; i++) h += '<th>' + asstInline(cells[i].replace(/^\s+|\s+$/g, '')) + '</th>';
    h += '</tr></thead><tbody>';
    for (r = 0; r < body.length; r++) {
      cells = asstCells(body[r]);
      h += '<tr>';
      for (i = 0; i < cells.length; i++) h += '<td>' + asstInline(cells[i].replace(/^\s+|\s+$/g, '')) + '</td>';
      h += '</tr>';
    }
    return h + '</tbody></table>';
  }
  function asstMd(src) {
    var text = String(src == null ? '' : src).replace(/\r\n?/g, '\n');
    var lines = text.split('\n');
    var html = '';
    var inList = false;
    for (var i = 0; i < lines.length; i++) {
      var trimmed = lines[i].replace(/^\s+/, '').replace(/\s+$/, '');
      if (trimmed.charAt(0) === '|' && trimmed.charAt(trimmed.length - 1) === '|') {
        var trows = [], j = i;
        while (j < lines.length) {
          var t2 = lines[j].replace(/^\s+/, '').replace(/\s+$/, '');
          if (!(t2.charAt(0) === '|' && t2.charAt(t2.length - 1) === '|')) break;
          trows.push(t2); j++;
        }
        if (trows.length > 1) {
          if (inList) { html += '</ul>'; inList = false; }
          html += asstTable(trows);
          i = j - 1;
          continue;
        }
      }
      var m = trimmed.match(/^(?:[*\-\u2022]|\d+[.)])\s+(.*)$/);
      if (m) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += '<li>' + asstInline(m[1]) + '</li>';
        continue;
      }
      if (inList) { html += '</ul>'; inList = false; }
      if (!trimmed) { html += '<br>'; continue; }
      html += asstInline(trimmed) + '<br>';
    }
    if (inList) html += '</ul>';
    return html.replace(/(<br>)+$/, '');
  }
  function asstPaint() {
    var box = document.getElementById('asstMsgs');
    if (!box) return;
    box.innerHTML = '';
    for (var i = 0; i < ASST.msgs.length; i++) {
      var m = ASST.msgs[i];
      var cls = 'am ' + (m.role === 'user' ? 'me' : m.role === 'note' ? 'sys' : 'bot');
      var node = asstEl('div', cls);
      if (m.role === 'assistant') node.innerHTML = asstMd(m.text); else node.textContent = m.text;
      box.appendChild(node);
    }
    box.scrollTop = box.scrollHeight;
    var emp = document.getElementById('asstEmpty');
    if (emp) emp.style.display = ASST.msgs.length ? 'none' : '';
  }
  function asstCourse() { var f = B_FILE || null; return (f && f.lang) ? f.lang : 'de'; }
  function assistantApply() {
    var line = document.getElementById('asstCourse');
    if (!line) return;
    var en = I18N.lang === 'en';
    line.textContent = en ? (ASST_LINE_EN[asstCourse()] || ASST_LINE_EN.de) : (ASST_LINE[asstCourse()] || ASST_LINE.de);
  }
  try { window.dgAssistantApply = assistantApply; } catch (e) {}
  try {
    window.addEventListener('hashchange', function () {
      try { assistantApply(); } catch (e) {}
      setTimeout(function () { try { assistantApply(); } catch (e) {} }, 150);
    });
  } catch (e) {}
  function asstSend() {
    if (ASST.busy) return;
    var inp = document.getElementById('asstIn');
    var st = document.getElementById('asstStatus');
    if (!inp) return;
    var text = (inp.value || '').trim();
    if (!text) return;
    ASST.msgs.push({ role: 'user', text: text });
    inp.value = '';
    asstPaint();
    ASST.busy = true;
    if (st) st.textContent = '...';
    var body = { course: asstCourse(), ui: I18N.lang === 'en' ? 'en' : 'ar', messages: ASST.msgs.filter(function (m) { return m.role !== 'note'; }).map(function (m) { return { role: m.role, content: m.text }; }) };
    fetch(SUPABASE_URL + '/functions/v1/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': 'Bearer ' + SUPABASE_KEY },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); }).then(function (res) {
      ASST.busy = false;
      if (st) st.textContent = '';
      if (res.j && res.j.reply) { ASST.msgs.push({ role: 'assistant', text: String(res.j.reply) }); }
      else if (res.j && res.j.configured === false) { ASST.msgs.push({ role: 'note', text: I18N.lang === 'en' ? ASST_NOTREADY_EN : ASST_NOTREADY }); }
      else { ASST.msgs.push({ role: 'note', text: I18N.lang === 'en' ? ASST_ERROR_EN : ASST_ERROR }); }
      asstPaint();
    }).catch(function () {
      ASST.busy = false;
      if (st) st.textContent = '';
      ASST.msgs.push({ role: 'note', text: I18N.lang === 'en' ? ASST_NOTREADY_EN : ASST_NOTREADY });
      asstPaint();
    });
  }
  function asstBind() {
    if (ASST.bound) return;
    var btn = document.getElementById('asstSend');
    var inp = document.getElementById('asstIn');
    if (!btn || !inp) return;
    ASST.bound = true;
    btn.addEventListener('click', asstSend);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); asstSend(); } });
  }
  try { asstBind(); } catch (e) {}

  function labelsApply() {
    var f = B_FILE || null;
    var de = !f || f.lang === 'de';
    var ts = document.querySelectorAll('#topics .ttitle');
    for (var i = 0; i < ts.length; i++) ts[i].style.display = de ? '' : 'none';
  }

  var GEX_NODES = [];

  function grammarApply() {
    var f = B_FILE || null;
    if (!f) return;
    var en = I18N.lang === 'en';
    var i, j;
    if (f.grammar && f.grammar.length) {
      for (i = 0; i < f.grammar.length; i++) {
        var b = f.grammar[i];
        var node = null;
        try { node = document.querySelector(String(b.k).replace(/^grammar\./, '')); } catch (e) { node = null; }
        if (!node) continue;
        var txt = (en && b.en) ? b.en : b.ar;
        if (!txt) continue;
        var tn = null;
        for (j = 0; j < node.childNodes.length; j++) { if (node.childNodes[j].nodeType === 3) { tn = node.childNodes[j]; break; } }
        if (tn) { tn.nodeValue = txt; if (en && b.en) { try { I18N_ORIG.set(tn, b.ar); } catch (e) {} } }
        else node.textContent = txt;
      }
    }
    if (!f.gex || !f.gex.length) {
      for (i = 0; i < GEX_NODES.length; i++) {
        var rn = GEX_NODES[i];
        if (rn.__gexOrig !== undefined) rn.textContent = rn.__gexOrig;
      }
    }
    var subs = document.querySelectorAll('#glist .gsub');
    for (i = 0; i < subs.length; i++) {
      var sb = subs[i];
      if (sb.__gsubOrig === undefined) sb.__gsubOrig = sb.textContent;
      if (f.lang === 'de') { sb.textContent = sb.__gsubOrig; sb.style.display = ''; }
      else { sb.style.display = 'none'; }
    }
    var gh = f.ghint || [];
    if (f.lang !== 'de' && gh.length) {
      for (i = 0; i < gh.length; i++) {
        var he = gh[i];
        var hn = null;
        try { hn = document.querySelector(String(he.k).replace(/^grammar\./, '')); } catch (e) { hn = null; }
        if (!hn || !he.t) continue;
        var card = hn.parentNode ? hn.parentNode.parentNode : null;
        var gs = card ? card.querySelector('.gsub') : null;
        if (!gs) continue;
        gs.textContent = he.t;
        gs.style.display = '';
        gs.dir = 'ltr';
        gs.lang = (f.lang || 'fr');
      }
    }
    if (f.gex && f.gex.length) {
      for (i = 0; i < f.gex.length; i++) {
        var g = f.gex[i];
        var tr = null;
        try { tr = document.querySelector(String(g.k).replace(/^grammar\./, '')); } catch (e) { tr = null; }
        if (!tr || !tr.parentNode) continue;
        var de = tr.parentNode.querySelector('.de');
        if (!de || !g.latin) continue;
        if (de.__gexOrig === undefined) { de.__gexOrig = de.textContent; GEX_NODES.push(de); }
        de.textContent = g.latin;
        de.dir = 'ltr';
        de.lang = (f.lang || 'fr');
      }
    }
  }

  function homeApply() {
    homeStatsApply();
    var blocks = B_FILE && B_FILE.home;
    if (!blocks || !blocks.length) return;
    var sec = document.querySelector('.page[data-route="home"]');
    if (!sec) return;
    var en = I18N.lang === 'en';
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      var el2 = (b.sel ? document.querySelector(b.sel) : null) || document.querySelector('[data-hk="h' + i + '"]') || homeResolve(sec, b.k);
      if (!el2) continue;
      var txt = (en && b.en) ? b.en : b.ar;
      if (!txt) continue;
      var tn = null;
      for (var j = 0; j < el2.childNodes.length; j++) { if (el2.childNodes[j].nodeType === 3) { tn = el2.childNodes[j]; break; } }
      if (tn) { tn.nodeValue = txt; if (en && b.en) { try { I18N_ORIG.set(tn, b.ar); } catch (e) {} } }
      else el2.textContent = txt;
    }
  }

  function brandPaint() {
    var b = document.querySelector('.brand b');
    if (b) b.textContent = LANG_NAMES[SITE_LANG] || 'Deutsch';
    var sp = document.querySelector('.brand span');
    if (sp) sp.setAttribute('data-noi18n', '1');
    if (sp) sp.textContent = '\u00b7 ' + (BRAND_UI[I18N.lang === 'en' ? 'en' : 'ar']);
    var t = TITLES[SITE_LANG];
    if (t) document.title = t[I18N.lang === 'en' ? 'en' : 'ar'];
    try { langWordPaint(); } catch (e) {}
    var md = document.querySelector('meta[name="description"]');
    if (md && t) md.setAttribute('content', t[I18N.lang === 'en' ? 'en' : 'ar']);
  }


  function learnSet(lang) {
    if (!LANG_FILES[lang] || lang === SITE_LANG) { learnPaint(); return; }
    SITE_LANG = lang;
    try { localStorage.setItem('dg_learn', lang); } catch (e) {}
    B_FILE = null;
    B_AR = null;
    var wrap = document.querySelector('#basics .wrap');
    if (wrap) wrap.removeAttribute('data-rendered');
    learnPaint();
    try { if (window.dgDictSync) window.dgDictSync(); } catch (e) {}
    try { brandPaint(); } catch (e) {}
    try { homeApply(); } catch (e) {}
    try { basicsRender(I18N.lang); } catch (e) {}
    try { paint(); } catch (e) {}
    try { i18nEl(document.body); } catch (e) {}
    try { homeApplySoon(); } catch (e) {}
  }
  function learnPaint() {
    var bs = document.querySelectorAll('[data-learnbtn]');
    for (var i = 0; i < bs.length; i++) {
      bs[i].classList.toggle('on', bs[i].getAttribute('data-learnbtn') === SITE_LANG);
    }
  }
  function learnPicker() {
    var wrap = document.createElement('div');
    wrap.className = 'learnpick';
    wrap.id = 'learnPick';
    wrap.setAttribute('data-noi18n', '1');
    ['de', 'fr', 'es'].forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'learnbtn';
      b.setAttribute('data-learnbtn', k);
      b.textContent = LANG_NAMES[k];
      b.title = I18N.lang === 'en' ? 'Learning language' : 'لغة التعلّم';
      b.addEventListener('click', function () { learnSet(k); });
      wrap.appendChild(b);
    });
    return wrap;
  }
  function learnInit() {
    if (document.getElementById('learnPick')) { learnPaint(); return; }
    var host = document.querySelector('.topbar');
    var p = learnPicker();
    if (host && host.parentNode) host.insertBefore(p, host.firstChild);
    else {
      p.style.position = 'fixed'; p.style.top = '10px'; p.style.left = '70px'; p.style.zIndex = 90;
      document.body.appendChild(p);
    }
    learnPaint();
  }
  function learnStyle() {
    if (document.getElementById('learnCss')) return;
    var st = document.createElement('style');
    st.id = 'learnCss';
    st.textContent = [
      '.learnpick{display:flex;gap:4px;align-items:center;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:999px;padding:3px;margin-inline-end:8px}',
      '.learnbtn{font:inherit;font-size:.82rem;font-weight:700;color:#e9dcd2;background:transparent;border:0;border-radius:999px;padding:5px 11px;cursor:pointer;line-height:1.1}',
      '.learnbtn.on{background:linear-gradient(135deg,var(--accent),#ffb066);color:#1c0f08}',
      '@media(max-width:520px){.learnbtn{font-size:.74rem;padding:4px 8px}}'
    ].join('');
    document.head.appendChild(st);
  }
  function langButton() {
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'langBtn';
    b.className = 'langbtn';
    b.setAttribute('data-langbtn', '1');
    b.textContent = I18N.lang === 'en' ? 'AR' : 'EN';
    b.title = 'Language / اللغة';
    b.addEventListener('click', function () { i18nToggle(); });
    return b;
  }
  function i18nInit() {
    var saved = 'ar';
    try { saved = localStorage.getItem('dg_lang') === 'en' ? 'en' : 'ar'; } catch (e) {}
    i18nApply(saved, true);
    i18nWatch();
    var host = document.querySelector('.topbar') || document.querySelector('header') || document.body.firstElementChild;
    if (host && host.parentNode && !document.getElementById('langBtn')) {
      var b = langButton();
      if (host.classList && host.classList.contains('topbar')) host.insertBefore(b, host.firstChild);
      else { b.style.position = 'fixed'; b.style.top = '10px'; b.style.left = '10px'; b.style.zIndex = 90; document.body.appendChild(b); }
    }
    try { learnStyle(); learnInit(); } catch (e) {}
    try { homeTag(); } catch (e) {}
    try { brandPaint(); } catch (e) {}
  }


  /* ---------------- pinned profile bar (every page) ---------------- */
  var PB = { ready: false, menu: null };

  function pbEn() { return I18N.lang === 'en'; }
  function pbGoogle() {
    try {
      var u = state.session && state.session.user;
      var m = (u && u.user_metadata) || {};
      return m.avatar_url || m.picture || null;
    } catch (e) { return null; }
  }
  function pbUrl() {
    var mine = state.me && state.me.avatar_url;
    return mine || pbGoogle() || null;
  }
  function pbName() {
    if (!state.session) return pbEn() ? 'Sign in' : 'دخول';
    return (state.me && state.me.display_name) || displayName();
  }
  function pbStyle() {
    if (document.getElementById('pbCss')) return;
    var st = document.createElement('style');
    st.id = 'pbCss';
    st.textContent = [
      '#profBar{position:sticky;top:0;z-index:90;background:rgba(16,13,12,.9);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-bottom:1px solid rgba(255,255,255,.09)}',
      '#profBar .pbin{max-width:940px;margin:0 auto;padding:12px 16px;display:flex;align-items:center;gap:10px}',
      '#profBar .pbav.decod{overflow:visible;border-radius:26%;border-color:transparent}',
      '#heroPanel{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:14px;overflow:auto;z-index:9999}',
      '#profBar .pbav{position:relative;width:32px;height:32px;border-radius:50%;overflow:hidden;border:1.5px solid rgba(255,106,26,.6);background:#241a14;color:#f7f0ea;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:.9rem;cursor:pointer;flex:0 0 auto;padding:0;line-height:1}',
      '#profBar .pbav img{width:100%;height:100%;object-fit:cover;display:block}',
      '#profBar .pbwho{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;justify-content:center}',
      '#profBar .pbname{font-weight:700;font-size:.86rem;color:#f7f0ea;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.25}',
      '#profBar .pbbio{font-size:.72rem;color:#a99c93;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.2;margin-top:1px}',
      '#profBar .pbmenu textarea{font:inherit;font-size:.84rem;color:#f5efe9;background:#1d1815;border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:9px 10px;resize:vertical;min-height:64px;margin:0 6px}',
      '#profBar .pbrow{display:flex;gap:6px;padding:6px 6px 2px}',
      '#profBar .pbrow button{flex:1 1 auto;border-radius:10px;padding:9px 10px;font-size:.82rem;font-weight:800;cursor:pointer;border:0}',
      '#profBar .pbsave{background:linear-gradient(135deg,#ff6a1a,#ffb066);color:#1c0f08}',
      '#profBar .pbcancel{background:rgba(255,255,255,.08);color:#f7f0ea;border:1px solid rgba(255,255,255,.16)!important}',
      '#profBar .pbedit{font:inherit;font-size:.76rem;font-weight:800;color:#1c0f08;background:linear-gradient(135deg,#ff6a1a,#ffb066);border:0;border-radius:999px;padding:6px 12px;cursor:pointer;flex:0 0 auto}',
      '#profBar .pbedit.ghost{background:rgba(255,255,255,.08);color:#f7f0ea;border:1px solid rgba(255,255,255,.16)}',
      '#profBar .pbmenu{position:absolute;top:100%;inset-inline-end:16px;margin-top:6px;background:#1b1512;border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:6px;box-shadow:0 18px 40px rgba(0,0,0,.45);display:flex;flex-direction:column;gap:2px;min-width:210px}',
      '#profBar .pbmenu button{font:inherit;font-size:.84rem;font-weight:700;color:#f3e8de;background:transparent;border:0;border-radius:10px;padding:10px 12px;text-align:start;cursor:pointer}',
      '#profBar .pbmenu button:hover{background:rgba(255,255,255,.08)}',
      '#profBar .pbstat{font-size:.74rem;color:#9d9188;padding:6px 12px;line-height:1.5}',
      '@media(max-width:520px){#profBar .pbin{padding:6px 12px;gap:8px}#profBar .pbav{width:30px;height:30px}#profBar .pbmenu{inset-inline-end:12px}}'
    ].join('');
    document.head.appendChild(st);
  }
  function pbPaint() {
    var av = document.getElementById('pbAv');
    var nm = document.getElementById('pbName');
    var ed = document.getElementById('pbEdit');
    if (!av || !nm || !ed) return;
    try { rrFabDock(ROOM.view === 'room' ? 'room' : 'page'); } catch (e) {}
    var signed = !!state.session;
    var url = pbUrl();
    var name = pbName();
    av.classList.toggle('admring', !!(state.me && state.me.is_admin));
    try {
      var hm = signed ? heroMine() : null;
      if (hm && hm.hero && state.me) { av.style.background = ''; paintHeroRing(av, state.me.id, true); }
      else {
        av.classList.remove('heroring'); av.style.background = '';
        var oldsvg = av.querySelector('.heroSvg'); if (oldsvg) oldsvg.remove();
      }
      if (signed && !document.getElementById('pbHero')) {
        var host0 = document.querySelector('#profBar .pbin');
        if (host0) {
          var hbtn = el('button', 'pbav', '★');
          hbtn.id = 'pbHero'; hbtn.type = 'button'; hbtn.title = 'هيرو';
          hbtn.addEventListener('click', function () { heroPanel(); });
          host0.appendChild(hbtn);
        }
      }
    } catch (e1) {}
    av.innerHTML = '';
    if (url) {
      var im = document.createElement('img');
      im.src = url; im.alt = '';
      av.appendChild(im);
    } else if (signed) {
      av.textContent = (name || '؟').trim().charAt(0).toUpperCase();
    } else {
      av.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#f7f0ea" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8.5" r="3.6"/><path d="M4.5 20c1.4-3.6 4.2-5.3 7.5-5.3s6.1 1.7 7.5 5.3"/></svg>';
    }
    nm.textContent = name;
    var bioEl = document.getElementById('pbBio');
    if (bioEl) {
      var bt = signed ? ((state.me && state.me.bio) || '') : '';
      bioEl.textContent = bt;
      bioEl.hidden = !bt;
    }
    ed.textContent = signed ? (pbEn() ? 'Change photo' : 'غيّر الصورة') : (pbEn() ? 'Sign in' : 'دخول');
    ed.className = 'pbedit' + (signed ? '' : ' ghost');
    ed.hidden = !signed;
    av.setAttribute('aria-label', pbEn() ? 'Profile' : 'البروفايل');
  }
  function pbCloseMenu() {
    if (PB.menu && PB.menu.parentNode) PB.menu.parentNode.removeChild(PB.menu);
    PB.menu = null;
  }
  function pbMenu() {
    var bar = document.getElementById('profBar');
    if (!bar) return;
    if (PB.menu) { pbCloseMenu(); return; }
    var m = el('div', 'pbmenu');
    m.id = 'pbMenu';
    var pick = el('button', null, pbEn() ? 'Upload a new photo' : 'ارفع صورة جديدة');
    pick.type = 'button';
    pick.addEventListener('click', function () {
      var f = document.getElementById('pbFile');
      if (f) f.click();
    });
    m.appendChild(pick);
    if (pbGoogle()) {
      var g = el('button', null, pbEn() ? 'Use my Google photo' : 'استخدم صورة جوجل');
      g.type = 'button';
      g.addEventListener('click', function () { pbUseGoogle(); });
      m.appendChild(g);
    }
    if (admIsMe()) {
      var adb = el('button', null, pbEn() ? 'Admin panel' : 'لوحة الأدمن');
      adb.type = 'button';
      adb.addEventListener('click', function () { pbCloseMenu(); admOpen(); });
      m.appendChild(adb);
    }
    var eb = el('button', null, pbEn() ? 'Edit my bio' : 'عدّل النبذة');
    eb.type = 'button';
    eb.addEventListener('click', function () { pbBioEditor(); });
    m.appendChild(eb);
    var pr = el('button', null, pbEn() ? 'Open my profile' : 'افتح البروفايل');
    pr.type = 'button';
    pr.addEventListener('click', function () {
      pbCloseMenu();
      try { openProfile(state.session && state.session.user.id); } catch (e) {}
    });
    m.appendChild(pr);
    var stat = el('div', 'pbstat', '');
    stat.id = 'pbStat';
    stat.hidden = true;
    m.appendChild(stat);
    bar.appendChild(m);
    PB.menu = m;
  }
  function pbBioEditor() {
    var m = PB.menu;
    if (!m) return;
    PB.hold = true;
    m.innerHTML = '';
    m.appendChild(el('div', 'pbstat', pbEn() ? 'Your bio (up to 300 characters)' : 'نبذتك (لحد 300 حرف)'));
    var ta = document.createElement('textarea');
    ta.id = 'pbBioInput';
    ta.rows = 3;
    ta.maxLength = 300;
    ta.value = (state.me && state.me.bio) || '';
    m.appendChild(ta);
    var row = el('div', 'pbrow');
    var save = el('button', 'pbsave', pbEn() ? 'Save' : 'احفظ');
    save.type = 'button';
    var cancel = el('button', 'pbcancel', pbEn() ? 'Cancel' : 'إلغاء');
    cancel.type = 'button';
    row.appendChild(save); row.appendChild(cancel);
    m.appendChild(row);
    var st = el('div', 'pbstat', '');
    st.id = 'pbStat';
    m.appendChild(st);
    cancel.addEventListener('click', pbCloseMenu);
    save.addEventListener('click', async function () {
      var uid = state.session && state.session.user.id;
      if (!uid) return;
      var v = (ta.value || '').trim();
      save.disabled = true;
      st.textContent = pbEn() ? 'Saving…' : 'بنحفظ…';
      var r = await sb.from('profiles').update({ bio: v || null }).eq('id', uid);
      save.disabled = false;
      if (r.error) { st.textContent = r.error.message; return; }
      if (state.me) state.me.bio = v || null;
      pbPaint();
      try { refreshPeople(); } catch (e) {}
      try { if (SOC.view && document.getElementById('pBox')) renderProfile(); } catch (e) {}
      pbCloseMenu();
    });
    try { ta.focus(); } catch (e) {}
  }

  async function pbUseGoogle() {
    var uid = state.session && state.session.user.id;
    var url = pbGoogle();
    if (!uid || !url) return;
    var stat = document.getElementById('pbStat');
    if (stat) { stat.hidden = false; stat.textContent = pbEn() ? 'Saving…' : 'بنحفظ…'; }
    var r = await sb.from('profiles').update({ avatar_url: url }).eq('id', uid);
    if (r.error) { if (stat) stat.textContent = r.error.message; return; }
    if (state.me) state.me.avatar_url = url;
    pbPaint();
    try { refreshPeople(); } catch (e) {}
    try { roomsRender(); } catch (e) {}
    try { roomPageRender(); } catch (e) {}
    pbCloseMenu();
  }
  async function pbUploadFile(file) {
    if (!file) return;
    var stat = document.getElementById('pbStat');
    if (file.size > 2 * 1024 * 1024) {
      if (stat) { stat.hidden = false; stat.textContent = pbEn() ? 'That photo is bigger than 2 MB. Pick a smaller one.' : 'الصورة أكبر من 2 ميجا، اختار صورة أصغر.'; }
      return;
    }
    if (stat) { stat.hidden = false; stat.textContent = pbEn() ? 'Uploading…' : 'بنرفع الصورة…'; }
    var r = await uploadAvatar(file);
    if (r.error) { if (stat) stat.textContent = r.error; return; }
    pbPaint();
    try { refreshPeople(); } catch (e) {}
    try { roomsRender(); } catch (e) {}
    try { roomPageRender(); } catch (e) {}
    pbCloseMenu();
  }
  function profBar() {
    if (!document.body) return;
    if (!PB.ready) {
      pbStyle();
      var bar = el('div');
      bar.id = 'profBar';
      var inner = el('div', 'pbin');
      var av = el('button', 'pbav');
      av.type = 'button'; av.id = 'pbAv';
      var who = el('div', 'pbwho');
      var nm = el('div', 'pbname');
      nm.id = 'pbName';
      var bio = el('div', 'pbbio');
      bio.id = 'pbBio';
      bio.hidden = true;
      who.appendChild(nm); who.appendChild(bio);
      var ed = el('button', 'pbedit');
      ed.type = 'button'; ed.id = 'pbEdit';
      inner.appendChild(av); inner.appendChild(who); inner.appendChild(ed);
      bar.appendChild(inner);
      document.body.insertBefore(bar, document.body.firstChild);
      var f = document.createElement('input');
      f.type = 'file'; f.accept = 'image/*'; f.id = 'pbFile'; f.style.display = 'none';
      document.body.appendChild(f);
      f.addEventListener('change', function () {
        var fl = f.files && f.files[0];
        f.value = '';
        if (fl) pbUploadFile(fl);
      });
      av.addEventListener('click', function () {
        if (!state.session) { location.hash = '#/community'; var e2 = q('#authEmail'); if (e2) e2.focus(); return; }
        pbMenu();
      });
      ed.addEventListener('click', function () {
        if (!state.session) { location.hash = '#/community'; var e3 = q('#authEmail'); if (e3) e3.focus(); return; }
        pbMenu();
      });
      document.addEventListener('click', function (ev) {
        if (PB.hold) { PB.hold = false; return; }
        if (!PB.menu) return;
        if (PB.menu.contains(ev.target) || ev.target === av || ev.target === ed || av.contains(ev.target) || ed.contains(ev.target)) return;
        pbCloseMenu();
      });
      PB.ready = true;
    }
    pbPaint();
  }
  window.dgProfBar = profBar;

  /* ================= admin: ring + panel ================= */
  function admCss() {
    if (document.getElementById('admCss')) return;
    var st = document.createElement('style');
    st.id = 'admCss';
    st.textContent = [
      '@keyframes admspin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}',
      '.av.admring{position:relative;overflow:visible}',
      '.av.admring>img{border-radius:50%}',
      '.av.admring::after{content:"";position:absolute;inset:-3px;border-radius:50%;border:2px dashed #ff3b3b;box-shadow:0 0 7px rgba(255,59,59,.55);animation:admspin 4s linear infinite;pointer-events:none}',
      '.avxs.admring::after{inset:-2px;border-width:1.5px;animation-duration:3s}',
      '#profBar .pbav.admring{position:relative;overflow:visible}',
      '#profBar .pbav.admring>img{border-radius:50%}',
      '#profBar .pbav.admring::after{content:"";position:absolute;inset:-3px;border-radius:50%;border:2px dashed #ff3b3b;box-shadow:0 0 7px rgba(255,59,59,.55);animation:admspin 4s linear infinite;pointer-events:none}',
      '#admFab{position:fixed;left:16px;bottom:calc(88px + env(safe-area-inset-bottom,0px));z-index:96;width:48px;height:48px;border-radius:50%;border:1px solid rgba(255,59,59,.55);background:rgba(22,15,13,.94);color:#ff9b9b;font-size:21px;line-height:1;display:flex;align-items:center;justify-content:center;box-shadow:0 8px 20px rgba(0,0,0,.5);cursor:pointer}',
      '#admFab svg{width:22px;height:22px;display:block}',
      '#fabDock{display:flex;align-items:center;gap:8px;margin-inline-start:6px;flex:0 0 auto}',
      '#fabDock #circleBtn,#fabDock #admFab{position:static;width:36px;height:36px;box-shadow:none;margin:0}',
      '#fabDock #circleBtn svg{width:20px;height:20px}',
      '#fabDock #admFab svg{width:18px;height:18px}',
      '#admPanel{position:fixed;inset:0;z-index:210;background:rgba(8,6,5,.74);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);display:flex;align-items:flex-end;justify-content:center}',
      '#admPanel[hidden]{display:none}',
      '#admPanel .apbox{width:100%;max-width:740px;height:min(88vh,780px);max-height:calc(100vh - 16px);display:flex;flex-direction:column;overflow:hidden;background:#14100e;border:1px solid rgba(255,255,255,.1);border-radius:18px 18px 0 0;box-shadow:0 -12px 44px rgba(0,0,0,.65)}',
      '#admPanel .aphead{flex:0 0 auto;display:flex;align-items:center;gap:10px;padding:calc(12px + env(safe-area-inset-top,0px)) 14px 12px;border-bottom:1px solid rgba(255,255,255,.08)}',
      '#admPanel .aptitle{font-weight:800;color:#fff;flex:1;font-size:15px}',
      '#admPanel .apx{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);color:#eee;border-radius:10px;width:32px;height:32px;cursor:pointer;font-size:15px;line-height:1}',
      '#admPanel .aptabs{flex:0 0 auto;display:flex;gap:8px;padding:10px 14px 0}',
      '#admPanel .aptab{font:inherit;font-size:13px;padding:7px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#ddd;cursor:pointer}',
      '#admPanel .aptab[aria-pressed="true"]{background:#ff6a1a;color:#1a0d05;border-color:#ff6a1a;font-weight:800}',
      '#admPanel .apbody{flex:1 1 auto;min-height:0;padding:12px 14px calc(28px + env(safe-area-inset-bottom,0px));overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;display:flex;flex-direction:column;gap:10px}',
      '#admPanel .apsearch{display:flex;gap:8px}',
      '#admPanel .apin{flex:1;min-width:0;font:inherit;font-size:13px;padding:8px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#f5efe9}',
      '#admPanel .aplist{display:flex;flex-direction:column;gap:10px}',
      '#admPanel .apitem{display:flex;flex-direction:column;gap:6px}',
      '#admPanel .aprow{display:flex;align-items:center;gap:10px;padding:10px;border-radius:14px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07)}',
      '#admPanel .apwho{flex:1;min-width:0}',
      '#admPanel .apnm{font-weight:700;color:#fff;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#admPanel .apmini{font-size:11px;color:#a99c93;margin-top:2px;white-space:normal;overflow-wrap:anywhere;line-height:1.6}',
      '#admPanel .apacts{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}',
      '#admPanel .apbtn{font:inherit;font-size:11.5px;padding:6px 10px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:#eee;cursor:pointer;white-space:nowrap}',
      '#admPanel .apbtn.dan{background:rgba(255,59,59,.16);border-color:rgba(255,59,59,.5);color:#ffb3b3}',
      '#admPanel .apbtn.good{background:rgba(46,204,113,.14);border-color:rgba(46,204,113,.45);color:#b6f0c9}',
      '#admPanel .apstat{font-size:12px;color:#ffb083;min-height:16px}',
      '#admPanel .apmem{display:flex;flex-direction:column;gap:7px;padding:9px;border-radius:12px;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.05)}',
      '#admPanel .apm{display:flex;align-items:center;gap:7px;font-size:12.5px;color:#e8ded6;flex-wrap:wrap}',
      '#admPanel .aptag{font-size:9.5px;font-weight:800;letter-spacing:.04em;padding:2px 7px;border-radius:999px;background:rgba(255,106,26,.2);color:#ffb083}',
      '#admPanel .apempty{font-size:12.5px;color:#a99c93;padding:14px;text-align:center}',
      '@media(min-width:700px){#admPanel{align-items:center;padding:24px}#admPanel .apbox{border-radius:18px;height:min(84vh,780px)}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  var AP = { tab: 'rooms', rooms: [], profs: [], bans: {}, members: {}, open: {}, errs: {}, q: '' };

  function admIsMe() { return !!(state.me && state.me.is_admin); }
  function apProf(uid) { for (var i = 0; i < AP.profs.length; i++) if (String(AP.profs[i].id) === String(uid)) return AP.profs[i]; return null; }
  function apName(uid) { var p = apProf(uid); return (p && (p.display_name || p.email)) || String(uid).slice(0, 8); }
  function apStat(t, bad) {
    var s = document.getElementById('apStat');
    if (!s) return;
    s.textContent = t || '';
    s.style.color = bad ? '#ffb3b3' : '#ffb083';
  }

  async function admBanMsg() {
    if (!sb || !state.session) return '';
    try {
      var r = await sb.from('bans').select('expires_at,reason').eq('user_id', state.session.user.id).maybeSingle();
      if (r.error || !r.data) return '';
      var until = r.data.expires_at ? new Date(r.data.expires_at).toLocaleString() : '';
      return pbEn()
        ? ('You are banned from posting' + (until ? ' until ' + until : ' permanently') + '.')
        : ('انت محظور من الكتابة' + (until ? ' لحد ' + until : ' بشكل دائم') + '.');
    } catch (e) { return ''; }
  }

  function admFab() {
    var old = document.getElementById('admFab');
    if (!admIsMe()) { if (old && old.parentNode) old.parentNode.removeChild(old); return; }
    if (old) return;
    var b = el('button', null, '');
    b.id = 'admFab'; b.type = 'button';
    try {
      b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.4-2.9 8.3-7 9.6C7.9 19.3 5 15.4 5 11V6l7-3z"/></svg>';
    } catch (e) { b.textContent = 'ADM'; }
    b.title = pbEn() ? 'Admin panel' : 'لوحة الأدمن';
    b.addEventListener('click', admOpen);
    document.body.appendChild(b);
  }

  function admPanel() {
    admCss();
    var p = document.getElementById('admPanel');
    if (p) return p;
    p = el('div'); p.id = 'admPanel'; p.hidden = true;
    var box = el('div', 'apbox');
    var head = el('div', 'aphead');
    head.appendChild(el('div', 'aptitle', pbEn() ? 'Admin panel' : 'لوحة الأدمن'));
    var x = el('button', 'apx', '✕'); x.type = 'button';
    x.addEventListener('click', function () { p.hidden = true; });
    head.appendChild(x);
    box.appendChild(head);
    var tabs = el('div', 'aptabs');
    [['rooms', pbEn() ? 'Rooms' : 'الغرف'], ['accs', pbEn() ? 'Accounts' : 'الحسابات'], ['reps', pbEn() ? 'Reports' : 'البلاغات'], ['pun', pbEn() ? 'Actions' : 'العقوبات']].forEach(function (t) {
      var b = el('button', 'aptab', t[1]);
      b.type = 'button';
      b.setAttribute('data-aptab', t[0]);
      b.addEventListener('click', function () { AP.tab = t[0]; admRender(); });
      tabs.appendChild(b);
    });
    box.appendChild(tabs);
    var body = el('div', 'apbody'); body.id = 'apBody';
    box.appendChild(body);
    p.appendChild(box);
    document.body.appendChild(p);
    return p;
  }

  function admOpen() {
    if (!admIsMe()) return;
    var p = admPanel();
    p.hidden = false;
    admLoad();
  }

  async function admLoad() {
    if (!sb || !admIsMe()) return;
    admRender();
    apStat(pbEn() ? 'Loading…' : 'بنجيب البيانات…');
    var errs = {};
    try {
      var r = await sb.from('rooms_public')
        .select('id,owner_id,title,language,level,capacity,kind,created_at,members,owner_name,closed_at')
        .order('created_at', { ascending: false }).limit(200);
      AP.rooms = (r.data) || [];
      if (r.error) errs.roomsErr = r.error.message;
    } catch (e) { errs.roomsErr = String(e); }
    try {
      var pr = await sb.from('profiles')
        .select('id,email,display_name,is_admin,hidden,avatar_url,created_at')
        .order('created_at', { ascending: false }).limit(300);
      AP.profs = (pr.data) || [];
      if (pr.error) errs.profsErr = pr.error.message;
    } catch (e) { errs.profsErr = String(e); }
    try {
      var bn = await sb.from('bans').select('user_id,reason,severity,expires_at,created_at').limit(200);
      AP.bans = {};
      ((bn.data) || []).forEach(function (b) { AP.bans[b.user_id] = b; });
      if (bn.error) errs.bansErr = bn.error.message;
    } catch (e) { errs.bansErr = String(e); }
    try {
      var rp = await sb.from('reports')
        .select('id,reporter,target_user,room_id,message_id,kind,snippet,status,created_at')
        .order('created_at', { ascending: false }).limit(200);
      AP.reps = (rp.data) || [];
      if (rp.error) errs.repsErr = rp.error.message;
    } catch (e) { errs.repsErr = String(e); }
    try {
      var mo = await sb.from('mod_actions')
        .select('id,user_id,action,severity,reason,snippet,room_id,message_id,until,created_at,undone_at')
        .order('created_at', { ascending: false }).limit(200);
      AP.acts = (mo.data) || [];
      if (mo.error) errs.actsErr = mo.error.message;
    } catch (e) { errs.actsErr = String(e); }
    AP.errs = errs;
    admRender();
    apStat(errs.roomsErr || errs.profsErr || errs.bansErr || '');
  }

  function admRender() {
    var p = document.getElementById('admPanel');
    if (!p) return;
    var body = document.getElementById('apBody');
    if (!body) return;
    var tabs = p.querySelectorAll('[data-aptab]');
    for (var i = 0; i < tabs.length; i++) tabs[i].setAttribute('aria-pressed', String(tabs[i].getAttribute('data-aptab') === AP.tab));
    body.innerHTML = '';
    var st = el('div', 'apstat', ''); st.id = 'apStat';
    body.appendChild(st);
    var sw = el('div', 'apsearch');
    var se = document.createElement('input');
    se.className = 'apin'; se.id = 'apQ'; se.value = AP.q || '';
    se.placeholder = AP.tab === 'rooms' ? (pbEn() ? 'Search room title or owner' : 'دوّر باسم الغرفة أو المالك') : (pbEn() ? 'Search name or email' : 'دوّر بالاسم أو الإيميل');
    se.addEventListener('input', function () { AP.q = se.value; apList(); });
    sw.appendChild(se);
    body.appendChild(sw);
    var list = el('div', 'aplist'); list.id = 'apList';
    body.appendChild(list);
    apList();
  }

  function apList() {
    var w = document.getElementById('apList');
    if (!w) return;
    w.innerHTML = '';
    var q = (AP.q || '').toLowerCase();
    if (AP.tab === 'rooms') apRooms(w, q); else if (AP.tab === 'reps') apReports(w, q); else if (AP.tab === 'pun') apPun(w, q); else apAccs(w, q);
  }

  function apPun(w, q) {
    var list = (AP.acts || []).filter(function (a) {
      if (!q) return true;
      return ((a.reason || '') + ' ' + (a.action || '') + ' ' + (a.snippet || '')).toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) { w.appendChild(el('div', 'apempty', pbEn() ? 'No automatic actions' : 'مفيش عقوبات تلقائية')); return; }
    list.forEach(function (a) {
      var item = el('div', 'apitem');
      var row = el('div', 'aprow');
      var who = el('div', 'apwho');
      var lbl = a.action === 'ban' ? (pbEn() ? 'Ban' : 'حظر') : a.action === 'timeout' ? (pbEn() ? 'Timeout' : 'وقف مؤقت') : (pbEn() ? 'Warning' : 'تحذير');
      who.appendChild(el('div', 'apnm', lbl + (a.undone_at ? (pbEn() ? ' · undone' : ' · اتراجعت') : '') + ' · ' + apName(a.user_id)));
      var mini = (pbEn() ? 'severity ' : 'خطورة ') + a.severity + (a.room_id ? ' · #' + a.room_id : '') + (a.until ? ' · ' + new Date(a.until).toLocaleString('en-GB') : '');
      who.appendChild(el('div', 'apmini', mini));
      if (a.reason) who.appendChild(el('div', 'apmini', a.reason));
      if (a.snippet) who.appendChild(el('div', 'apmini', '«' + String(a.snippet).slice(0, 140) + '»'));
      row.appendChild(who);
      if (!a.undone_at) {
        var acts = el('div', 'apacts');
        var b = el('button', 'apbtn', pbEn() ? 'Undo' : 'تراجع');
        b.type = 'button';
        b.addEventListener('click', async function () {
          b.disabled = true;
          try { await sb.rpc('mod_undo', { p_action: a.id }); } catch (e) {}
          admLoad();
        });
        acts.appendChild(b);
        row.appendChild(acts);
      }
      item.appendChild(row);
      w.appendChild(item);
    });
  }

  function apReports(w, q) {
    var list = (AP.reps || []).filter(function (r) {
      if (!q) return true;
      return ((r.snippet || '') + ' ' + (r.kind || '') + ' #' + r.id).toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) { w.appendChild(el('div', 'apempty', pbEn() ? 'No reports' : 'مفيش بلاغات')); return; }
    list.forEach(function (r) {
      var item = el('div', 'apitem');
      var row = el('div', 'aprow');
      var who = el('div', 'apwho');
      who.appendChild(el('div', 'apnm', (r.status === 'open' ? (pbEn() ? 'Open · #' : 'مفتوح · #') : (pbEn() ? 'Closed · #' : 'مقفول · #')) + r.id));
      who.appendChild(el('div', 'apmini', (pbEn() ? 'from ' : 'من ') + apName(r.reporter) + (r.target_user ? (pbEn() ? ' · about ' : ' · عن ') + apName(r.target_user) : '') + (r.room_id ? ' · #' + r.room_id : '')));
      if (r.snippet) who.appendChild(el('div', 'apmini', '«' + String(r.snippet).slice(0, 160) + '»'));
      row.appendChild(who);
      if (r.status === 'open') {
        var acts = el('div', 'apacts');
        var bd = el('button', 'apbtn dan', pbEn() ? 'Delete msg' : 'حذف الرسالة');
        bd.type = 'button';
        bd.addEventListener('click', async function () {
          bd.disabled = true;
          if (r.message_id) { try { await sb.from('room_messages').delete().eq('id', r.message_id); } catch (e) {} }
          try { await sb.from('reports').update({ status: 'closed' }).eq('id', r.id); } catch (e) {}
          admLoad();
        });
        acts.appendChild(bd);
        var bk = el('button', 'apbtn', pbEn() ? 'Dismiss' : 'تجاهل');
        bk.type = 'button';
        bk.addEventListener('click', async function () {
          bk.disabled = true;
          try { await sb.from('reports').update({ status: 'closed' }).eq('id', r.id); } catch (e) {}
          admLoad();
        });
        acts.appendChild(bk);
        row.appendChild(acts);
      }
      item.appendChild(row);
      w.appendChild(item);
    });
  }

  function apRooms(w, q) {
    var list = (AP.rooms || []).filter(function (r) {
      if (!q) return true;
      return ((r.title || '') + ' ' + (r.owner_name || '') + ' #' + r.id).toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) { w.appendChild(el('div', 'apempty', pbEn() ? 'No rooms found' : 'مفيش غرف')); return; }
    list.forEach(function (r) {
      var item = el('div', 'apitem');
      var row = el('div', 'aprow');
      var who = el('div', 'apwho');
      who.appendChild(el('div', 'apnm', roomLabel(r) + (r.closed_at ? (pbEn() ? ' · closed' : ' · مقفولة') : '')));
      var mini = '#' + r.id + ' · ' + (r.owner_name || '?') + ' · ' + (r.members != null ? r.members : '?') + ' ' + (pbEn() ? 'members' : 'عضو');
      if (r.language) mini += ' · ' + r.language + (r.level ? ' ' + r.level : '');
      who.appendChild(el('div', 'apmini', mini));
      row.appendChild(who);
      var acts = el('div', 'apacts');
      var b1 = el('button', 'apbtn', pbEn() ? 'Members' : 'الأعضاء');
      b1.type = 'button';
      b1.addEventListener('click', function () {
        var k = 'm' + r.id;
        AP.open[k] = !AP.open[k];
        if (AP.open[k] && !AP.members[r.id]) apMembers(r.id); else apList();
      });
      acts.appendChild(b1);
      var b2 = el('button', 'apbtn', pbEn() ? 'Set owner' : 'تعيين مالك');
      b2.type = 'button';
      b2.addEventListener('click', function () {
        var k = 'o' + r.id;
        AP.open[k] = !AP.open[k];
        apList();
      });
      acts.appendChild(b2);
      row.appendChild(acts);
      item.appendChild(row);
      if (AP.open['m' + r.id]) item.appendChild(apMemberBox(r));
      if (AP.open['o' + r.id]) item.appendChild(apOwnerPicker(r));
      w.appendChild(item);
    });
  }

  function apMemberBox(r) {
    var box = el('div', 'apmem');
    var mem = AP.members[r.id];
    if (!mem) { box.appendChild(el('div', 'apmini', pbEn() ? 'Loading members…' : 'بنجيب الأعضاء…')); return box; }
    if (!mem.length) { box.appendChild(el('div', 'apmini', pbEn() ? 'No members' : 'مفيش أعضاء')); return box; }
    mem.forEach(function (m) {
      var line = el('div', 'apm');
      line.appendChild(el('span', null, apName(m.user_id)));
      if (m.role && m.role !== 'member') line.appendChild(el('span', 'aptag', String(m.role).toUpperCase()));
      var sp = el('span', null, ''); sp.style.flex = '1 1 auto';
      line.appendChild(sp);
      var kick = el('button', 'apbtn dan', pbEn() ? 'Kick' : 'كيك');
      kick.type = 'button';
      kick.addEventListener('click', function () {
        if (kick.getAttribute('data-c') === '1') { apKick(r.id, m.user_id); return; }
        kick.setAttribute('data-c', '1');
        kick.textContent = pbEn() ? 'Sure?' : 'متأكد؟';
        setTimeout(function () { kick.setAttribute('data-c', ''); kick.textContent = pbEn() ? 'Kick' : 'كيك'; }, 4000);
      });
      line.appendChild(kick);
      var own = el('button', 'apbtn', pbEn() ? 'Make owner' : 'خليه المالك');
      own.type = 'button';
      own.addEventListener('click', function () {
        if (own.getAttribute('data-c') === '1') { apOwner(r.id, m.user_id); return; }
        own.setAttribute('data-c', '1');
        own.textContent = pbEn() ? 'Sure?' : 'متأكد؟';
        setTimeout(function () { own.setAttribute('data-c', ''); own.textContent = pbEn() ? 'Make owner' : 'خليه المالك'; }, 4000);
      });
      line.appendChild(own);
      box.appendChild(line);
    });
    return box;
  }

  function apOwnerPicker(r) {
    var box = el('div', 'apmem');
    var inp = document.createElement('input');
    inp.className = 'apin'; inp.placeholder = pbEn() ? 'Find any account' : 'دوّر على أي حساب';
    box.appendChild(inp);
    var holder = el('div', 'apmem');
    box.appendChild(holder);
    function paint() {
      holder.innerHTML = '';
      var q = (inp.value || '').toLowerCase();
      var list = (AP.profs || []).filter(function (p) {
        if (!q) return true;
        return ((p.display_name || '') + ' ' + (p.email || '') + ' ' + p.id).toLowerCase().indexOf(q) >= 0;
      }).slice(0, 12);
      if (!list.length) { holder.appendChild(el('div', 'apmini', pbEn() ? 'No match' : 'مفيش نتايج')); return; }
      list.forEach(function (p) {
        var line = el('div', 'apm');
        line.appendChild(el('span', null, (p.display_name || p.email || p.id.slice(0, 8))));
        var sp = el('span', null, ''); sp.style.flex = '1 1 auto';
        line.appendChild(sp);
        var b = el('button', 'apbtn', pbEn() ? 'Make owner' : 'خليه المالك');
        b.type = 'button';
        b.addEventListener('click', function () { apOwner(r.id, p.id); });
        line.appendChild(b);
        holder.appendChild(line);
      });
    }
    inp.addEventListener('input', paint);
    paint();
    return box;
  }

  function apAccs(w, q) {
    var list = (AP.profs || []).filter(function (p) {
      if (!q) return true;
      return ((p.display_name || '') + ' ' + (p.email || '') + ' ' + p.id).toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) { w.appendChild(el('div', 'apempty', pbEn() ? 'No accounts' : 'مفيش حسابات')); return; }
    list.forEach(function (p) {
      var item = el('div', 'apitem');
      var row = el('div', 'aprow');
      row.appendChild(socAvatar(p.avatar_url, p.display_name || p.email || '؟', false, p.id));
      var who = el('div', 'apwho');
      who.appendChild(el('div', 'apnm', (p.display_name || '—') + (p.is_admin ? ' · ADMIN' : '')));
      var tags = [];
      if (p.hidden) tags.push(pbEn() ? 'hidden' : 'مخفي');
      var ban = AP.bans[p.id];
      if (ban) tags.push((pbEn() ? 'banned' : 'محظور') + (ban.expires_at ? ' → ' + new Date(ban.expires_at).toLocaleString() : (pbEn() ? ' (permanent)' : ' (دائم)')));
      var mini = el('div', 'apmini');
      if (p.email) {
        var em = el('span', null, p.email);
        em.setAttribute('dir', 'ltr');
        em.style.display = 'inline-block';
        mini.appendChild(em);
      }
      if (tags.length) {
        if (p.email) mini.appendChild(document.createTextNode(' · '));
        mini.appendChild(document.createTextNode(tags.join(' · ')));
      }
      who.appendChild(mini);
      row.appendChild(who);
      var acts = el('div', 'apacts');
      var hb = el('button', 'apbtn', p.hidden ? (pbEn() ? 'Show' : 'إظهار') : (pbEn() ? 'Hide' : 'إخفاء'));
      hb.type = 'button';
      hb.addEventListener('click', function () { apHide(p.id, !p.hidden); });
      acts.appendChild(hb);
      if (ban) {
        var ub = el('button', 'apbtn good', pbEn() ? 'Unban' : 'رفع الحظر');
        ub.type = 'button';
        ub.addEventListener('click', function () { apUnban(p.id); });
        acts.appendChild(ub);
      } else {
        var bb = el('button', 'apbtn dan', pbEn() ? 'Ban' : 'حظر');
        bb.type = 'button';
        bb.addEventListener('click', function () { AP.open['b' + p.id] = !AP.open['b' + p.id]; apList(); });
        acts.appendChild(bb);
      }
      row.appendChild(acts);
      item.appendChild(row);
      if (AP.open['b' + p.id] && !ban) item.appendChild(apBanForm(p));
      w.appendChild(item);
    });
  }

  function apBanForm(p) {
    var box = el('div', 'apmem');
    var sel = document.createElement('select');
    sel.className = 'apin';
    var opts = [[60, pbEn() ? '1 hour' : 'ساعة'], [360, pbEn() ? '6 hours' : '٦ ساعات'], [1440, pbEn() ? '1 day' : 'يوم'], [4320, pbEn() ? '3 days' : '٣ أيام'], [10080, pbEn() ? '1 week' : 'أسبوع'], [43200, pbEn() ? '30 days' : '٣٠ يوم'], [0, pbEn() ? 'Permanent' : 'دائم']];
    opts.forEach(function (o) {
      var op = document.createElement('option');
      op.value = String(o[0]); op.textContent = o[1];
      sel.appendChild(op);
    });
    box.appendChild(sel);
    var mins = document.createElement('input');
    mins.className = 'apin'; mins.type = 'number'; mins.min = '0';
    mins.placeholder = pbEn() ? 'custom minutes (optional)' : 'دقايق مخصصة (اختياري)';
    box.appendChild(mins);
    var rs = document.createElement('input');
    rs.className = 'apin';
    rs.placeholder = pbEn() ? 'reason (optional)' : 'السبب (اختياري)';
    box.appendChild(rs);
    var go = el('button', 'apbtn dan', pbEn() ? 'Apply ban' : 'نفّذ الحظر');
    go.type = 'button';
    go.addEventListener('click', function () {
      var m = Number(mins.value);
      var minutes = (mins.value !== '' && !isNaN(m) && m >= 0) ? m : Number(sel.value);
      apBan(p.id, minutes, rs.value);
    });
    box.appendChild(go);
    return box;
  }

  async function apMembers(roomId) {
    apStat(pbEn() ? 'Loading members…' : 'بنجيب الأعضاء…');
    var r = await sb.from('room_members').select('user_id,role').eq('room_id', roomId);
    AP.members[roomId] = r.error ? [] : (r.data || []);
    apList();
    apStat(r.error ? r.error.message : '', !!r.error);
  }

  async function apKick(roomId, userId) {
    apStat((pbEn() ? 'Kicking ' : 'بشيل ') + apName(userId) + '…');
    var r = await sb.from('room_members').delete().eq('room_id', roomId).eq('user_id', userId).select('user_id');
    if (r.error) { apStat(r.error.message, true); return; }
    if (!r.data || !r.data.length) { apStat(pbEn() ? 'Refused: nothing was deleted' : 'مرفوض: مفيش حاجة اتشالت', true); return; }
    apStat((pbEn() ? 'Kicked ' : 'اتشال ') + apName(userId));
    delete AP.members[roomId];
    try { roomsLoad(); } catch (e) {}
    try { roomPageRender(); } catch (e) {}
    admLoad();
  }

  async function apOwner(roomId, userId) {
    var room = null;
    for (var i = 0; i < AP.rooms.length; i++) if (String(AP.rooms[i].id) === String(roomId)) room = AP.rooms[i];
    var prev = room ? room.owner_id : null;
    apStat(pbEn() ? 'Transferring ownership…' : 'بننقل الملكية…');
    var u = await sb.from('rooms').update({ owner_id: userId }).eq('id', roomId).select('id,owner_id');
    if (u.error) { apStat(u.error.message, true); return; }
    if (!u.data || !u.data.length) { apStat(pbEn() ? 'Refused: room not updated' : 'مرفوض: الغرفة ماتغيرتش', true); return; }
    var m1 = await sb.from('room_members').update({ role: 'owner' }).eq('room_id', roomId).eq('user_id', userId).select('user_id');
    if (!m1.error && (!m1.data || !m1.data.length)) {
      var ins = await sb.from('room_members').insert({ room_id: roomId, user_id: userId, role: 'owner' }).select('user_id');
      if (ins.error) apStat(ins.error.message, true);
    } else if (m1.error) apStat(m1.error.message, true);
    if (prev && String(prev) !== String(userId)) {
      var m2 = await sb.from('room_members').update({ role: 'moderator' }).eq('room_id', roomId).eq('user_id', prev).select('user_id');
      if (m2.error) apStat(m2.error.message, true);
    }
    apStat((pbEn() ? 'Owner is now ' : 'المالك بقى ') + apName(userId));
    delete AP.members[roomId];
    try { roomsLoad(); } catch (e) {}
    try { roomPageRender(); } catch (e) {}
    admLoad();
  }

  async function apHide(userId, hide) {
    apStat(pbEn() ? 'Saving…' : 'بنحفظ…');
    var r = await sb.from('profiles').update({ hidden: hide }).eq('id', userId).select('id,hidden');
    if (r.error) { apStat(r.error.message, true); return; }
    if (!r.data || !r.data.length) { apStat(pbEn() ? 'Refused: profile not updated' : 'مرفوض: البروفايل ماتغيرش', true); return; }
    apStat(hide ? (pbEn() ? 'Hidden' : 'اتخبى') : (pbEn() ? 'Visible again' : 'بقى ظاهر'));
    admLoad();
  }

  async function apBan(userId, minutes, reason) {
    var exp = minutes > 0 ? new Date(Date.now() + minutes * 60000).toISOString() : null;
    apStat(pbEn() ? 'Applying ban…' : 'بننفّذ الحظر…');
    var r = await sb.from('bans')
      .upsert({ user_id: userId, reason: reason || null, severity: 1, expires_at: exp, created_by: state.session.user.id }, { onConflict: 'user_id' })
      .select('user_id,expires_at');
    if (r.error) { apStat(r.error.message, true); return; }
    if (!r.data || !r.data.length) { apStat(pbEn() ? 'Refused: ban not saved' : 'مرفوض: الحظر ماتسجّلش', true); return; }
    apStat((pbEn() ? 'Banned ' : 'اتحظر ') + apName(userId) + (exp ? '' : (pbEn() ? ' permanently' : ' بشكل دائم')));
    delete AP.open['b' + userId];
    admLoad();
  }

  async function apUnban(userId) {
    apStat(pbEn() ? 'Removing ban…' : 'بنشيل الحظر…');
    var r = await sb.from('bans').delete().eq('user_id', userId).select('user_id');
    if (r.error) { apStat(r.error.message, true); return; }
    if (!r.data || !r.data.length) { apStat(pbEn() ? 'Refused: nothing removed' : 'مرفوض: مفيش حاجة اتشالت', true); return; }
    apStat((pbEn() ? 'Unbanned ' : 'اتشال الحظر عن ') + apName(userId));
    admLoad();
  }

  function admBoot() {
    admCss();
    try { admFab(); } catch (e) {}
    ADM.load();
  }

  /* ---------------- boot ---------------- */
  async function boot() {
    wire();
    paint();
    try { profBar(); } catch (e) {}
    try { i18nInit(); } catch (e) {}
    onRoute();
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      setStatus(q('#authStatus'), 'مكتبة الاتصال مش محمّلة. اتأكد من النت وجرّب تحديث الصفحة.', 'no');
      return;
    }
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
    });
    try {
      var got = await sb.auth.getSession();
      state.session = (got.data && got.data.session) || null;
    } catch (e) { state.session = null; }
    await loadMe();
    paint();
    try { admBoot(); } catch (e) {}
    try { socialBoot(); } catch (e) {}
    if (returningFromOauth()) {
      try { history.replaceState(null, '', location.pathname + '#/community'); } catch (e) {}
    }
    onRoute();
    if (ROOM.view === 'room' && ROOM.open) setTimeout(function () { rrRolesNow(ROOM.open); }, 400);

    sb.auth.onAuthStateChange(async function (evt, s) {
      state.session = s || null;
      if (!state.session) { state.me = null; }
      else { await loadMe(); }
      paint();
      try { socialPaint(); } catch (e) {}
      if (state.session && returningFromOauth()) {
        try { history.replaceState(null, '', location.pathname + '#/community'); } catch (e) {}
      }
      onRoute();
      if (state.session && ROOM.view === 'room' && ROOM.open) setTimeout(function () { rrRolesNow(ROOM.open); }, 400);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
/* ============ community / auth layer (stage 1) ============ */
(function () {
  'use strict';
  var SUPABASE_URL = 'https://eovyffjaeckqjcgiraks.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_5CVQ5s80wC-1vA7YxIswaQ_9HgswYFF';

  var q = function (sel) { return document.querySelector(sel); };
  var el = function (tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  };

  var state = { session: null, me: null, channel: null, chatLoaded: false, seen: {} };
  var sb = null;

  function siteUrl() {
    return location.origin + location.pathname;
  }
  function returningFromOauth() {
    return /[?&](code|error|error_description)=/.test(location.search) ||
      /(^|[#&])(access_token|error_description)=/.test(location.hash);
  }

  function routeName() {
    return (location.hash || '').replace(/^#\/?/, '').trim() || 'home';
  }
  function displayName() {
    if (state.me && state.me.display_name) return state.me.display_name;
    var e = state.session && state.session.user && state.session.user.email;
    return e ? e.split('@')[0] : 'مستخدم';
  }
  function setStatus(node, msg, kind) {
    if (!node) return;
    node.textContent = msg || '';
    node.className = 'status' + (kind ? ' ' + kind : '');
  }
  function fmtTime(iso) {
    try {
      return new Date(iso).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }

  /* ---------------- auth state ---------------- */
  async function loadMe() {
    state.me = null;
    if (!state.session) return;
    try {
      var res = await sb.from('profiles')
        .select('id,email,display_name,is_admin,avatar_url,bio,german_level,native_language,country,level_de,level_fr,level_es,hero_until,hero_ring,supporter')
        .eq('id', state.session.user.id)
        .maybeSingle();
      if (res.data) { state.me = res.data; try { pbPaint(); repaintRings(); paintProfileDeco(25); } catch (e1) {} return; }
      if (res.error) return;
      var email = state.session.user.email || null;
      var meta = (state.session.user.user_metadata || {});
      var ins = await sb.from('profiles').insert({
        id: state.session.user.id,
        email: email,
        display_name: meta.full_name || meta.name || (email ? email.split('@')[0] : 'مستخدم'),
      }).select('id,email,display_name,is_admin,avatar_url,bio,german_level,native_language,country,level_de,level_fr,level_es,hero_until,hero_ring,supporter').maybeSingle();
      if (ins.data) state.me = ins.data;
    } catch (e) { /* keep going: chat still works */ }
  }

  function paint() {
    var on = !!state.session;
    var admin = !!(state.me && state.me.is_admin);
    try { admFab(); } catch (e) {}

    var authCard = q('#authCard');
    if (authCard) authCard.hidden = on;
    var dmForm = q('#dmForm');
    if (dmForm) dmForm.hidden = !on;
    var dmGate = q('#dmGate');
    if (dmGate) dmGate.hidden = on;

    var btn = q('#authBtn');
    if (btn) btn.textContent = on ? displayName() : 'دخول';
    try { if (PB.ready) pbPaint(); } catch (e) {}
    var navAdmin = q('#navAdmin');
    if (navAdmin) {
      navAdmin.hidden = !admin;
      navAdmin.style.display = admin ? '' : 'none';
      navAdmin.setAttribute('aria-hidden', admin ? 'false' : 'true');
    }

    var gate = q('#adminGate');
    if (gate) gate.hidden = admin;
    var inbox = q('#adminInbox');
    if (inbox) inbox.hidden = !admin;
    if (!admin) {
      var al = q('#adminList');
      if (al) al.innerHTML = '';
      var ac = q('#adminCount');
      if (ac) ac.textContent = '';
    }
  }

  /* ---------------- chat ---------------- */
  /* ---------------- admin inbox ---------------- */
  async function loadAdmin() {
    var list = q('#adminList');
    if (!list) return;
    if (!state.session) { list.innerHTML = ''; return; }
    if (!state.me) { try { await loadMe(); } catch (e) {} }
    if (!(state.me && state.me.is_admin)) { list.innerHTML = ''; return; }
    setStatus(q('#adminStatus'), 'بنجيب الرسايل…');
    var res = await sb.from('admin_messages')
      .select('id,user_id,email,body,created_at,is_read')
      .order('created_at', { ascending: false })
      .limit(100);
    if (res.error) {
      setStatus(q('#adminStatus'), res.error.message, 'no');
      return;
    }
    list.innerHTML = '';
    var unread = 0;
    res.data.forEach(function (m) { if (!m.is_read) unread++; });
    var cnt = q('#adminCount');
    if (cnt) cnt.textContent = res.data.length ? (res.data.length + ' رسالة · ' + unread + ' جديدة') : '';
    if (!res.data.length) {
      list.appendChild(el('div', 'chatempty', 'مفيش رسايل لسه.'));
      setStatus(q('#adminStatus'), '');
      return;
    }
    res.data.forEach(function (m) {
      var row = el('div', 'admrow' + (m.is_read ? '' : ' unread'));
      var who = el('div', 'who');
      who.appendChild(el('span', 'em', m.email || 'مستخدم'));
      who.appendChild(el('time', null, fmtTime(m.created_at)));
      row.appendChild(who);
      row.appendChild(el('div', 'txt', m.body));
      var foot = el('div', 'foot');
      if (m.is_read) {
        foot.appendChild(el('span', 'done', '✓ مقروءة'));
      } else {
        var b = el('button', 'pillbtn', 'علّم كمقروءة');
        b.type = 'button';
        b.addEventListener('click', async function () {
          b.disabled = true;
          var up = await sb.from('admin_messages').update({ is_read: true }).eq('id', m.id);
          if (up.error) {
            setStatus(q('#adminStatus'), up.error.message, 'no');
            b.disabled = false;
            return;
          }
          setStatus(q('#adminStatus'), 'اتعلّمت كمقروءة.', 'ok');
          loadAdmin();
        });
        foot.appendChild(b);
      }
      row.appendChild(foot);
      list.appendChild(row);
    });
    setStatus(q('#adminStatus'), '');
  }

  /* ---------------- page hooks ---------------- */
  window.addEventListener('hashchange', function () { onRoute(); });
  window.addEventListener('popstate', function () { onRoute(); });
  function onRoute() {
    var r = routeName();
    if (r === 'community') {
      paint();
    } else if (r === 'admin') {
      if (!admIsMe()) { location.hash = '#/community'; return; }
      paint();
      try { admOpen(); } catch (e1) {}
      loadAdmin();
    }
  }

  /* ---------------- wire the auth card ---------------- */
  function wire() {
    var mode = 'signin';

    function setMode(next) {
      mode = next;
      var si = q('#tabSignin'), su = q('#tabSignup');
      if (si) si.setAttribute('aria-pressed', String(mode === 'signin'));
      if (su) su.setAttribute('aria-pressed', String(mode === 'signup'));
      var nf = q('#nameField');
      if (nf) nf.hidden = mode !== 'signup';
      var sub = q('#authSubmit');
      if (sub) sub.textContent = mode === 'signin' ? 'دخول' : 'اعمل حساب';
      var title = q('#authTitle');
      if (title) title.textContent = mode === 'signin' ? 'ادخل عشان تشارك' : 'اعمل حساب جديد';
      var pass = q('#authPass');
      if (pass) pass.setAttribute('autocomplete', mode === 'signin' ? 'current-password' : 'new-password');
      setStatus(q('#authStatus'), '');
    }

    if (q('#tabSignin')) q('#tabSignin').addEventListener('click', function () { setMode('signin'); });
    if (q('#tabSignup')) q('#tabSignup').addEventListener('click', function () { setMode('signup'); });

    var form = q('#authForm');
    if (form) form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var email = (q('#authEmail').value || '').trim();
      var pass = q('#authPass').value || '';
      var name = (q('#authName').value || '').trim();
      var out = q('#authStatus');
      if (!email || !pass) { setStatus(out, 'اكتب الإيميل والباسورد.', 'no'); return; }
      var btn = q('#authSubmit');
      btn.disabled = true;
      setStatus(out, mode === 'signin' ? 'بندخل…' : 'بنعمل الحساب…');
      try {
        if (mode === 'signin') {
          var r = await sb.auth.signInWithPassword({ email: email, password: pass });
          if (r.error) { setStatus(out, r.error.message, 'no'); }
          else { setStatus(out, 'Welcome', 'ok'); q('#authPass').value = ''; }
        } else {
          var s = await sb.auth.signUp({
            email: email,
            password: pass,
            options: { data: { full_name: name || email.split('@')[0] } }
          });
          if (s.error) { setStatus(out, s.error.message, 'no'); }
          else if (!s.data.session) { setStatus(out, 'بعتنالك إيميل تأكيد. افتحه واضغط اللينك وبعدين ادخل.', 'ok'); }
          else { setStatus(out, 'الحساب جاهز، Welcome', 'ok'); }
        }
      } catch (e) {
        setStatus(out, 'حصلت مشكلة في الاتصال. جرّب تاني.', 'no');
      }
      btn.disabled = false;
    });

    var g = q('#googleBtn');
    if (g) g.addEventListener('click', async function () {
      var out = q('#authStatus');
      if (!sb) { setStatus(out, 'مكتبة الاتصال مش محمّلة. جرّب تحديث الصفحة.', 'no'); return; }
      g.disabled = true;
      setStatus(out, 'بنجهّز الدخول بجوجل…');
      try {
        var res = await sb.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: siteUrl(), queryParams: { prompt: 'select_account' } }
        });
        if (res && res.error) { setStatus(out, res.error.message, 'no'); g.disabled = false; }
      } catch (e) {
        setStatus(out, 'مش قادر أبدأ الدخول بجوجل دلوقتي. جرّب تاني.', 'no');
        g.disabled = false;
      }
    });

    var df = q('#dmForm');
    if (df) df.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var body = (q('#dmBody').value || '').trim();
      var out = q('#dmStatus');
      if (!body) { setStatus(out, 'اكتب رسالتك الأول.', 'no'); return; }
      if (!state.session) { setStatus(out, 'ادخل الأول عشان تبعت.', 'no'); return; }
      var btn = q('#dmSend');
      btn.disabled = true;
      setStatus(out, 'بنبعت…');
      var res = await sb.from('admin_messages').insert({
        user_id: state.session.user.id,
        email: state.session.user.email || null,
        body: body
      });
      btn.disabled = false;
      if (res.error) { setStatus(out, res.error.message, 'no'); return; }
      q('#dmBody').value = '';
      setStatus(out, 'وصلت للأدمن. شكراً!', 'ok');
    });

    var gl = q('#dmGateLink');
    if (gl) gl.addEventListener('click', function () { location.hash = '#/community'; q('#authEmail') && q('#authEmail').focus(); });
    var ab = q('#authBtn');
    if (ab) ab.addEventListener('click', function () {
      if (!state.session) { location.hash = '#/community'; }
      else { location.hash = (state.me && state.me.is_admin) ? '#/admin' : '#/community'; }
    });
    var ar = q('#adminRefresh');
    if (ar) ar.addEventListener('click', loadAdmin);

  }

  /* ================= stage 3a: profiles, follow, friends ================= */
  var SOC = {
    people: [], stats: {}, following: {}, friendRows: {}, pendingIn: {}, pendingOut: {},
    loaded: false, view: null, busy: false
  };

  function socCss() {
    if (document.getElementById('socialCss')) return;
    var css = [
      '.socialcard{margin-top:18px;padding:18px}',
      '.socialcard .shead{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}',
      '.peoplebar{display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap}',
      '.peoplelist{display:flex;flex-direction:column;gap:10px}',
      '.prow{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.06)}',
      '.prow .who{flex:1;min-width:0}',
      '.prow .nm{font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.prow .mini{font-size:12px;color:var(--muted,#9a9a9a);margin-top:2px}',
      '.prow .acts{display:flex;gap:6px;flex-wrap:wrap}',
      '.av{width:42px;height:42px;border-radius:50%;overflow:hidden;flex:0 0 42px;display:flex;align-items:center;justify-content:center;background:rgba(255,106,26,.18);color:#ffb083;font-weight:800;font-size:18px}',
      '.av img{width:100%;height:100%;object-fit:cover;display:block}',
      '.av.big{width:88px;height:88px;flex:0 0 88px;font-size:34px}',
      '.btn-s{font:inherit;font-size:12px;padding:6px 10px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:#eee;cursor:pointer}',
      '.btn-s.on{border-color:var(--accent,#ff6a1a);color:#ffb083;background:rgba(255,106,26,.12)}',
      '.btn-s.pri{background:var(--accent,#ff6a1a);border-color:var(--accent,#ff6a1a);color:#1a0d05;font-weight:700}',
      '.btn-s[disabled]{opacity:.55;cursor:default}',
      '.pmodal{position:fixed;inset:0;z-index:90;display:flex;align-items:flex-end;justify-content:center;padding:0}',
      '.pmodal[hidden]{display:none}',
      '.pmodal .bg{position:absolute;inset:0;background:rgba(0,0,0,.62)}',
      '.pmodal .box{position:relative;width:min(560px,100%);max-height:86vh;overflow:auto;border-radius:20px 20px 0 0;padding:20px;background:#141110;border:1px solid rgba(255,255,255,.09)}',
      '.phead{display:flex;gap:14px;align-items:center}',
      '.phead .nm{font-size:19px;font-weight:800;color:#fff}',
      '.phead .bio{font-size:13px;color:var(--muted,#9a9a9a);margin-top:4px;line-height:1.5}',
      '.pchips .chip{display:inline-flex;align-items:center;gap:5px}',
      '.flagim{width:18px;height:13px;border-radius:2px;object-fit:cover;display:inline-block;flex:0 0 auto;vertical-align:-1px}',
      '.flab{display:inline-flex;align-items:center;gap:6px}',
      '.pchips{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}',
      '.chip{font-size:11px;padding:3px 8px;border-radius:999px;background:rgba(255,106,26,.14);color:#ffb083;border:1px solid rgba(255,106,26,.25)}',
      '.pedit select{width:100%;font:inherit;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:#fff}',
      '.pavwrap{display:flex;flex-direction:column;align-items:center;gap:6px;margin:2px 0 10px}',
      '.pavbtn{position:relative;background:none;border:none;padding:0;cursor:pointer;border-radius:50%}',
      '.pavbtn .av.big{width:96px;height:96px;font-size:34px}',
      '.pavedit{position:absolute;bottom:0;left:0;width:30px;height:30px;border-radius:50%;background:var(--accent,#ff6a1a);color:#1a0d05;display:flex;align-items:center;justify-content:center;font-size:14px;border:2px solid #141110}',
      '.pavhint{font-size:12px;color:var(--muted,#9a9a9a);text-align:center}',
      '.prow2{display:flex;gap:8px;margin-top:8px}',
      '.pstats{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;text-align:center;margin:16px 0;padding:12px 0;border-top:1px solid rgba(255,255,255,.08);border-bottom:1px solid rgba(255,255,255,.08)}',
      '.pstats b{display:block;font-size:17px;color:#fff}',
      '.pstats span{font-size:12px;color:var(--muted,#9a9a9a)}',
      '.pacts{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px}',
      '.pedit{display:flex;flex-direction:column;gap:10px;margin-top:10px}',
      '.pedit label{font-size:12px;color:var(--muted,#9a9a9a)}',
      '.pedit input[type=text],.pedit textarea{width:100%;font:inherit;padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:#fff}',
      '.reqrow{display:flex;align-items:center;gap:10px;padding:8px 0}',
      '.reqrow .who{flex:1}',
      '.reqrow .nm{font-weight:700;color:#fff;font-size:14px}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'socialCss';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function socStatus(msg, kind) {
    var n = q('#socialStatus');
    if (!n) return;
    n.textContent = msg || '';
    n.className = 'status' + (kind ? ' ' + kind : '');
  }

  var ADM = { ids: {}, ready: false,
    has: function (id) { return !!(id && this.ids[String(id)]); },
    add: function (id) { if (id) this.ids[String(id)] = 1; },
    load: async function () {
      try { if (state.me && state.me.is_admin) ADM.add(state.me.id); } catch (e) {}
      try {
        if (sb && state.session) {
          var r = await sb.from('profiles_public').select('id,is_admin').eq('is_admin', true).limit(200);
          ((r.data) || []).forEach(function (x) { if (x.is_admin) ADM.add(x.id); });
        }
      } catch (e) {}
      ADM.ready = true;
      try { refreshPeople(); } catch (e) {}
      try { roomsRender(); } catch (e) {}
      try { roomPageRender(); } catch (e) {}
      try { pbPaint(); } catch (e) {}
    } };

  function admNote(rows) {
    (rows || []).forEach(function (r) { if (r && r.is_admin) ADM.add(r.id); });
  }

  function socAvatar(url, name, big, uid) {
    var w = el('div', 'av' + (big ? ' big' : ''));
    if (uid && ADM.has(uid)) w.classList.add('admring');
    try { paintHeroRing(w, uid); } catch (e0) {}
    try {
      var hi = heroInfo(uid);
      if (hi && hi.supporter) {
        var sup = document.createElement('span');
        sup.className = 'supBadge'; sup.textContent = '\u2665';
        sup.title = 'داعم';
        w.appendChild(sup);
      }
    } catch (e1) {}
    if (url) {
      var img = document.createElement('img');
      img.src = url; img.alt = name || ''; img.loading = 'lazy';
      w.appendChild(img);
    } else {
      w.textContent = (name || '؟').trim().charAt(0).toUpperCase();
    }
    return w;
  }

  function socCounts(id) {
    return SOC.stats[id] || { followers: 0, following: 0, friends: 0 };
  }

  function socName(p) {
    return (p && p.display_name) || 'مستخدم';
  }

  function mountPeopleCard() {
    if (document.getElementById('peopleCard')) return;
    var dm = q('#dmCard');
    if (!dm || !dm.parentNode) return;
    var card = el('div', 'glass socialcard');
    card.id = 'peopleCard';
    var head = el('div', 'shead');
    head.appendChild(el('h2', null, 'الأعضاء'));
    var cnt = el('span', 'shint'); cnt.id = 'peopleCount';
    head.appendChild(cnt);
    card.appendChild(head);
    var bar = el('div', 'peoplebar');
    var me = el('button', 'btn-s pri', 'بروفايلي'); me.type = 'button'; me.id = 'myProfileBtn';
    var rf = el('button', 'btn-s', 'تحديث'); rf.type = 'button'; rf.id = 'peopleRefresh';
    bar.appendChild(me); bar.appendChild(rf);
    card.appendChild(bar);
    var list = el('div', 'peoplelist'); list.id = 'peopleList';
    card.appendChild(list);
    var st = el('div', 'status'); st.id = 'socialStatus';
    card.appendChild(st);
    dm.parentNode.insertBefore(card, dm.nextSibling);
    me.addEventListener('click', function () { openProfile(state.session && state.session.user.id); });
    rf.addEventListener('click', function () { refreshPeople(); });
  }

  function ensureModal() {
    if (document.getElementById('pModal')) return;
    var m = el('div', 'pmodal'); m.id = 'pModal'; m.hidden = true;
    var bg = el('div', 'bg');
    var box = el('div', 'box'); box.id = 'pBox';
    m.appendChild(bg); m.appendChild(box);
    document.body.appendChild(m);
    bg.addEventListener('click', closeProfile);
  }

  function closeProfile() {
    SOC.view = null;
    var m = document.getElementById('pModal');
    if (m) m.hidden = true;
  }

  async function refreshPeople() {
    if (!state.session) { renderPeople(); return; }
    var uid = state.session.user.id;
    socStatus('بنجيب الأعضاء…');
    var pr = await sb.from('profiles_public')
      .select('id,display_name,avatar_url,bio,created_at,german_level,native_language,country,level_de,level_fr,level_es,is_admin')
      .order('created_at', { ascending: true })
      .limit(300);
    admNote(pr.data); heroNote(pr.data);
    if (pr.error) { socStatus(pr.error.message, 'no'); return; }
    SOC.people = pr.data || [];
    var st = await sb.from('profile_stats').select('id,followers,following,friends');
    SOC.stats = {};
    (st.data || []).forEach(function (r) { SOC.stats[r.id] = r; });
    SOC.following = {}; SOC.friendRows = {}; SOC.pendingIn = {}; SOC.pendingOut = {};
    var f = await sb.from('follows').select('following_id').eq('follower_id', uid);
    (f.data || []).forEach(function (r) { SOC.following[r.following_id] = 1; });
    var fr = await sb.from('friend_requests')
      .select('id,requester_id,addressee_id,status,created_at')
      .or('requester_id.eq.' + uid + ',addressee_id.eq.' + uid);
    (fr.data || []).forEach(function (r) {
      var other = r.requester_id === uid ? r.addressee_id : r.requester_id;
      if (r.status === 'accepted') { SOC.friendRows[other] = r; }
      else if (r.status === 'pending') {
        if (r.addressee_id === uid) { SOC.pendingIn[other] = r; } else { SOC.pendingOut[other] = r; }
      }
    });
    SOC.loaded = true;
    socStatus('');
    renderPeople();
    if (SOC.view) renderProfile();
  }

  function renderPeople() {
    var list = q('#peopleList');
    var cnt = q('#peopleCount');
    if (!list) return;
    list.innerHTML = '';
    if (!state.session) {
      if (cnt) cnt.textContent = '';
      list.appendChild(el('div', 'chatempty', 'ادخل الأول عشان تشوف الأعضاء وتتابعهم.'));
      return;
    }
    var uid = state.session.user.id;
    var others = SOC.people.filter(function (p) { return p.id !== uid; });
    if (cnt) cnt.textContent = others.length ? (others.length + ' عضو') : '';
    if (!others.length) {
      list.appendChild(el('div', 'chatempty', 'لسه مفيش أعضاء غيرك. ابعت اللينك لحد يجي.'));
      return;
    }
    others.forEach(function (p) { list.appendChild(personRow(p)); });
  }

  function personRow(p) {
    var row = el('div', 'prow');
    row.appendChild(socAvatar(p.avatar_url, socName(p), false, p.id));
    var who = el('div', 'who');
    var nm = el('div', 'nm', socName(p));
    nm.style.cursor = 'pointer';
    nm.addEventListener('click', function () { openProfile(p.id); });
    who.appendChild(nm);
    var c = socCounts(p.id);
    var extra = [];
    COURSE_LANGS.forEach(function (cl) { var lv = levelOf(p, cl[0]); if (lv) extra.push(flagEmoji(cl[2]) + ' ' + lv); });
    if (p.native_language) extra.push(langLabel(p.native_language));
    who.appendChild(el('div', 'mini', c.followers + ' متابع · ' + c.friends + ' صديق' + (extra.length ? ' · ' + extra.join(' · ') : '')));
    var pr = PRES[p.id];
    if (pr && pr.room_id) {
      var prw = el('div', 'pres');
      prw.appendChild(el('span', 'pdot'));
      prw.appendChild(document.createTextNode(pr.title ? ('في غرفة: ' + pr.title) : 'في غرفة دلوقتي'));
      who.appendChild(prw);
    }
    row.appendChild(who);
    row.appendChild(actionButtons(p.id));
    return row;
  }

  function actionButtons(uid) {
    var acts = el('div', 'acts');
    var following = !!SOC.following[uid];
    var fb = el('button', 'btn-s' + (following ? ' on' : ''), following ? 'متابع' : 'متابعة');
    fb.type = 'button';
    fb.addEventListener('click', async function () {
      if (SOC.busy) return;
      SOC.busy = true; fb.disabled = true;
      await toggleFollow(uid);
      SOC.busy = false; fb.disabled = false;
    });
    acts.appendChild(fb);
    var isFriend = !!SOC.friendRows[uid];
    var inReq = SOC.pendingIn[uid];
    var outReq = SOC.pendingOut[uid];
    if (isFriend) {
      acts.appendChild(el('span', 'btn-s on', 'أصدقاء'));
    } else if (inReq) {
      var ab = el('button', 'btn-s pri', 'اقبل الصداقة');
      ab.type = 'button';
      ab.addEventListener('click', async function () { ab.disabled = true; await respondFriend(inReq.id, 'accepted'); });
      acts.appendChild(ab);
    } else if (outReq) {
      var pb = el('button', 'btn-s', 'الطلب مبعوت');
      pb.type = 'button';
      pb.disabled = true;
      acts.appendChild(pb);
    } else {
      var rb = el('button', 'btn-s', 'أضف صديق');
      rb.type = 'button';
      rb.addEventListener('click', async function () { rb.disabled = true; await sendFriendRequest(uid); });
      acts.appendChild(rb);
    }
    return acts;
  }

  async function toggleFollow(target) {
    var uid = state.session.user.id;
    if (SOC.following[target]) {
      var d = await sb.from('follows').delete().eq('follower_id', uid).eq('following_id', target);
      if (d.error) { socStatus(d.error.message, 'no'); return; }
      delete SOC.following[target];
    } else {
      var i = await sb.from('follows').insert({ follower_id: uid, following_id: target });
      if (i.error) { socStatus(i.error.message, 'no'); return; }
      SOC.following[target] = 1;
    }
    await refreshPeople();
  }

  async function sendFriendRequest(target) {
    var uid = state.session.user.id;
    var r = await sb.from('friend_requests').insert({ requester_id: uid, addressee_id: target });
    if (r.error) { socStatus(r.error.message, 'no'); return; }
    socStatus('طلب الصداقة اتبعت.', 'ok');
    await refreshPeople();
  }

  async function respondFriend(id, status) {
    var u = await sb.from('friend_requests').update({ status: status, responded_at: new Date().toISOString() }).eq('id', id);
    if (u.error) { socStatus(u.error.message, 'no'); return; }
    socStatus(status === 'accepted' ? 'بقيتوا أصدقاء.' : 'الطلب اترفض.', 'ok');
    await refreshPeople();
  }

  async function removeFriend(id) {
    var d = await sb.from('friend_requests').delete().eq('id', id);
    if (d.error) { socStatus(d.error.message, 'no'); return; }
    socStatus('شلت الصداقة.', 'ok');
    await refreshPeople();
  }

  function openProfile(uid) {
    if (!uid) { socStatus('ادخل الأول عشان تعمل بروفايل.', 'no'); return; }
    ensureModal();
    SOC.view = uid;
    renderProfile();
    var m = document.getElementById('pModal');
    if (m) m.hidden = false;
  }

  function renderProfile() {
    var box = document.getElementById('pBox');
    if (!box || !SOC.view) return;
    var uid = SOC.view;
    var me = state.session && state.session.user.id;
    var isMe = uid === me;
    var p = null;
    for (var i = 0; i < SOC.people.length; i++) { if (SOC.people[i].id === uid) { p = SOC.people[i]; break; } }
    if (!p && state.me && state.me.id === uid) {
      p = { id: uid, display_name: state.me.display_name, avatar_url: state.me.avatar_url, bio: state.me.bio, german_level: state.me.german_level, level_de: state.me.level_de, level_fr: state.me.level_fr, level_es: state.me.level_es, native_language: state.me.native_language, country: state.me.country };
    }
    if (!p) { p = { id: uid, display_name: 'مستخدم', avatar_url: null, bio: null }; }
    box.innerHTML = '';

    var head = el('div', 'phead');
    head.appendChild(socAvatar(p.avatar_url, socName(p), true, uid));
    var hw = el('div');
    hw.appendChild(el('div', 'nm', socName(p)));
    hw.appendChild(el('div', 'bio', p.bio || (isMe ? 'ضيف نبذة عنك.' : '')));
    var chips = [];
    COURSE_LANGS.forEach(function (cl) {
      var lv = levelOf(p, cl[0]);
      if (lv) chips.push({ flag: cl[2], text: cl[1] + ' ' + lv });
    });
    if (p.native_language) chips.push({ flag: LANG_FLAGS[p.native_language] || '', text: p.native_language });
    if (p.country) chips.push({ flag: countryISO(p.country), text: p.country });
    if (chips.length) {
      var cw = el('div', 'pchips');
      chips.forEach(function (t) { cw.appendChild(chipNode(t)); });
      hw.appendChild(cw);
    }
    head.appendChild(hw);
    box.appendChild(head);

    var c = socCounts(uid);
    var st = el('div', 'pstats');
    [['followers', 'متابع'], ['following', 'يتابع'], ['friends', 'صديق']].forEach(function (pair) {
      var d = el('div');
      d.appendChild(el('b', null, String(c[pair[0]] || 0)));
      d.appendChild(el('span', null, pair[1]));
      st.appendChild(d);
    });
    box.appendChild(st);

    var acts = el('div', 'pacts');
    if (!isMe && me) {
      var following = !!SOC.following[uid];
      var fb = el('button', 'btn-s' + (following ? ' on' : ''), following ? 'متابع' : 'متابعة');
      fb.type = 'button';
      fb.addEventListener('click', async function () { fb.disabled = true; await toggleFollow(uid); });
      acts.appendChild(fb);
      if (SOC.friendRows[uid]) {
        var rm = el('button', 'btn-s', 'شيل الصداقة');
        rm.type = 'button';
        rm.addEventListener('click', async function () { rm.disabled = true; await removeFriend(SOC.friendRows[uid].id); });
        acts.appendChild(rm);
      } else if (SOC.pendingIn[uid]) {
        var ac = el('button', 'btn-s pri', 'اقبل الصداقة');
        ac.type = 'button';
        ac.addEventListener('click', async function () { ac.disabled = true; await respondFriend(SOC.pendingIn[uid].id, 'accepted'); });
        acts.appendChild(ac);
      } else if (SOC.pendingOut[uid]) {
        var wb = el('button', 'btn-s', 'الطلب مبعوت');
        wb.type = 'button'; wb.disabled = true;
        acts.appendChild(wb);
      } else {
        var ad = el('button', 'btn-s', 'أضف صديق');
        ad.type = 'button';
        ad.addEventListener('click', async function () { ad.disabled = true; await sendFriendRequest(uid); });
        acts.appendChild(ad);
      }
    }
    var cl = el('button', 'btn-s', 'اقفل');
    cl.type = 'button';
    cl.addEventListener('click', closeProfile);
    acts.appendChild(cl);
    box.appendChild(acts);

    if (isMe) {
      if (SOC.editing) { box.appendChild(profileEditor(p)); }
      else {
        var ed = el('button', 'btn primary', 'تعديل البروفايل');
        ed.type = 'button';
        ed.id = 'editProfileBtn';
        ed.addEventListener('click', function () { SOC.editing = true; renderProfile(); });
        box.appendChild(ed);
      }
    }
    var stt = el('div', 'status'); stt.id = 'profileStatus';
    box.appendChild(stt);

    if (isMe) {
      var inList = Object.keys(SOC.pendingIn);
      if (inList.length) {
        box.appendChild(el('div', 'mini', 'طلبات صداقة مستنية ردك'));
        inList.forEach(function (otherId) {
          var other = null;
          for (var j = 0; j < SOC.people.length; j++) { if (SOC.people[j].id === otherId) { other = SOC.people[j]; break; } }
          var rr = el('div', 'reqrow');
          rr.appendChild(socAvatar(other && other.avatar_url, other ? socName(other) : 'مستخدم'));
          var w = el('div', 'who');
          w.appendChild(el('div', 'nm', other ? socName(other) : 'مستخدم'));
          rr.appendChild(w);
          var a1 = el('button', 'btn-s pri', 'اقبل'); a1.type = 'button';
          a1.addEventListener('click', async function () { a1.disabled = true; await respondFriend(SOC.pendingIn[otherId].id, 'accepted'); });
          var a2 = el('button', 'btn-s', 'ارفض'); a2.type = 'button';
          a2.addEventListener('click', async function () { a2.disabled = true; await respondFriend(SOC.pendingIn[otherId].id, 'declined'); });
          rr.appendChild(a1); rr.appendChild(a2);
          box.appendChild(rr);
        });
      }
    }
  }

  var LANG_FLAGS = {'العربية':'SA','English':'GB','Deutsch':'DE','Français':'FR','Español':'ES','Italiano':'IT','Türkçe':'TR','Русский':'RU','اردو':'PK','हिन्दी':'IN','中文':'CN','Português':'PT','Nederlands':'NL'};
  var COUNTRY_LIST = [['EG','مصر','Egypt'],['SA','السعودية','Saudi Arabia'],['AE','الإمارات','United Arab Emirates'],['KW','الكويت','Kuwait'],['QA','قطر','Qatar'],['BH','البحرين','Bahrain'],['OM','عمان','Oman'],['JO','الأردن','Jordan'],['LB','لبنان','Lebanon'],['SY','سوريا','Syria'],['PS','فلسطين','Palestine'],['IQ','العراق','Iraq'],['YE','اليمن','Yemen'],['SD','السودان','Sudan'],['LY','ليبيا','Libya'],['TN','تونس','Tunisia'],['DZ','الجزائر','Algeria'],['MA','المغرب','Morocco'],['MR','موريتانيا','Mauritania'],['SO','الصومال','Somalia'],['DJ','جيبوتي','Djibouti'],['KM','جزر القمر','Comoros'],['TR','تركيا','Turkey'],['DE','ألمانيا','Germany'],['AT','النمسا','Austria'],['CH','سويسرا','Switzerland'],['FR','فرنسا','France'],['ES','إسبانيا','Spain'],['IT','إيطاليا','Italy'],['GB','بريطانيا','United Kingdom'],['US','أمريكا','United States'],['CA','كندا','Canada'],['NL','هولندا','Netherlands'],['BE','بلجيكا','Belgium'],['SE','السويد','Sweden'],['NO','النرويج','Norway'],['DK','الدنمارك','Denmark'],['FI','فنلندا','Finland'],['PL','بولندا','Poland'],['PT','البرتغال','Portugal'],['GR','اليونان','Greece'],['IE','أيرلندا','Ireland'],['RU','روسيا','Russia'],['UA','أوكرانيا','Ukraine'],['CZ','التشيك','Czechia'],['RO','رومانيا','Romania'],['HU','المجر','Hungary'],['BG','بلغاريا','Bulgaria'],['HR','كرواتيا','Croatia'],['RS','صربيا','Serbia'],['AL','ألبانيا','Albania'],['AZ','أذربيجان','Azerbaijan'],['KZ','كازاخستان','Kazakhstan'],['UZ','أوزبكستان','Uzbekistan'],['IN','الهند','India'],['PK','باكستان','Pakistan'],['BD','بنغلاديش','Bangladesh'],['ID','إندونيسيا','Indonesia'],['MY','ماليزيا','Malaysia'],['SG','سنغافورة','Singapore'],['CN','الصين','China'],['JP','اليابان','Japan'],['KR','كوريا الجنوبية','South Korea'],['PH','الفلبين','Philippines'],['TH','تايلاند','Thailand'],['VN','فيتنام','Vietnam'],['IR','إيران','Iran'],['AF','أفغانستان','Afghanistan'],['NG','نيجيريا','Nigeria'],['KE','كينيا','Kenya'],['ET','إثيوبيا','Ethiopia'],['GH','غانا','Ghana'],['ZA','جنوب أفريقيا','South Africa'],['BR','البرازيل','Brazil'],['MX','المكسيك','Mexico'],['AR','الأرجنتين','Argentina'],['AU','أستراليا','Australia'],['NZ','نيوزيلندا','New Zealand'],['HK','هونج كونج','Hong Kong']];
  var COURSE_LANGS = [['de', 'ألماني', 'DE'], ['fr', 'فرنساوي', 'FR'], ['es', 'إسباني', 'ES']];
  function flagEmoji(iso) {
    if (!iso || String(iso).length !== 2) return '';
    var out = '', up = String(iso).toUpperCase();
    for (var i = 0; i < 2; i++) out += String.fromCodePoint(0x1F1E6 + up.charCodeAt(i) - 65);
    return out;
  }
  function countryISO(v) {
    if (!v) return '';
    var raw = String(v).trim(), t = raw.toLowerCase();
    for (var i = 0; i < COUNTRY_LIST.length; i++) {
      var c = COUNTRY_LIST[i];
      if (c[0].toLowerCase() === t || c[1] === raw || c[2].toLowerCase() === t) return c[0];
    }
    return '';
  }
  function countryFlag(v) { return flagEmoji(countryISO(v)); }
  function countryLabel(v) { var f = countryFlag(v); return f ? f + ' ' + v : String(v || ''); }
  function langFlag(v) { return flagEmoji(LANG_FLAGS[v] || ''); }
  function langLabel(v) { var f = langFlag(v); return f ? f + ' ' + v : String(v || ''); }
  function flagImg(iso) {
    var im = document.createElement('img');
    im.className = 'flagim';
    im.alt = '';
    im.src = 'https://flagcdn.com/20x15/' + String(iso).toLowerCase() + '.png';
    im.addEventListener('error', function () {
      var f = document.createElement('span');
      f.textContent = flagEmoji(iso);
      if (im.parentNode) im.parentNode.replaceChild(f, im);
    });
    return im;
  }
  function flagTag(iso) {
    var sp = el('span', 'flab');
    if (iso) sp.appendChild(flagImg(iso));
    return sp;
  }
  function chipNode(t) {
    var sp = el('span', 'chip');
    if (t && typeof t === 'object' && t.flag) {
      sp.appendChild(flagImg(t.flag));
      sp.appendChild(document.createTextNode(' ' + t.text));
    } else {
      sp.textContent = String(t);
    }
    return sp;
  }
  function levelOf(p, code) {
    if (!p) return '';
    var v = p['level_' + code];
    if (!v && code === 'de') v = p.german_level;
    return v || '';
  }
  var LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  var LANGS = ['العربية', 'English', 'Deutsch', 'Français', 'Español', 'Italiano', 'Türkçe', 'Русский', 'اردو', 'हिन्दी', '中文', 'Português', 'Nederlands'];

  function profileEditor(p) {
    var wrap = el('div', 'pedit');

    var avWrap = el('div', 'pavwrap');
    var avBtn = el('button', 'pavbtn');
    avBtn.type = 'button';
    avBtn.id = 'avatarPick';
    avBtn.title = 'غيّر الصورة';
    var prev = socAvatar(p.avatar_url, p.display_name, true);
    prev.id = 'avatarPreview';
    avBtn.appendChild(prev);
    var cam = el('span', 'pavedit', '');
    cam.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="#1a0d05" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5h3l1.6-2.2h8.8L18 8.5h3v10H3z"/><circle cx="12" cy="13" r="3.4"/></svg>';
    avBtn.appendChild(cam);
    avWrap.appendChild(avBtn);
    avWrap.appendChild(el('div', 'pavhint', 'دوس على الصورة عشان تغيرها (لحد 2 ميجا)'));
    var avSt = el('div', 'status');
    avSt.id = 'avatarStatus';
    avWrap.appendChild(avSt);
    wrap.appendChild(avWrap);

    var file = document.createElement('input');
    file.type = 'file';
    file.accept = 'image/*';
    file.id = 'avatarInput';
    file.style.display = 'none';
    wrap.appendChild(file);
    avBtn.addEventListener('click', function () { file.click(); });
    file.addEventListener('change', async function () {
      var f = file.files && file.files[0];
      if (!f) return;
      if (f.size > 2 * 1024 * 1024) { setStatus(avSt, 'الصورة كبيرة، اختار صورة أصغر من 2 ميجا.', 'no'); return; }
      var local = null;
      try { local = URL.createObjectURL(f); } catch (e) {}
      var node = document.getElementById('avatarPreview');
      if (local && node) {
        node.innerHTML = '';
        var im = document.createElement('img');
        im.src = local; im.alt = '';
        node.appendChild(im);
      }
      setStatus(avSt, 'بنرفع الصورة…');
      var r = await uploadAvatar(f);
      if (r.error) { setStatus(avSt, r.error, 'no'); return; }
      var node2 = document.getElementById('avatarPreview');
      if (node2 && r.url) {
        node2.innerHTML = '';
        var im2 = document.createElement('img');
        im2.src = r.url; im2.alt = '';
        node2.appendChild(im2);
      }
      p.avatar_url = r.url;
      for (var i = 0; i < SOC.people.length; i++) if (SOC.people[i].id === p.id) SOC.people[i].avatar_url = r.url;
      var headAv = document.querySelector('#pBox .phead .av');
      if (headAv && r.url) {
        headAv.innerHTML = '';
        var hi = document.createElement('img');
        hi.src = r.url; hi.alt = '';
        headAv.appendChild(hi);
      }
      setStatus(avSt, 'اتحفظت الصورة ✓', 'ok');
    });

    wrap.appendChild(el('label', null, 'اسمك اللي بيظهر للناس'));
    var ni = document.createElement('input');
    ni.type = 'text';
    ni.id = 'profName';
    ni.maxLength = 40;
    ni.value = p.display_name || '';
    wrap.appendChild(ni);
    var nSt = el('div', 'status');
    nSt.id = 'nameStatus';
    var nrow = el('div', 'prow2');
    var nsave = el('button', 'btn primary', 'احفظ الاسم');
    nsave.type = 'button';
    nsave.id = 'saveName';
    nsave.addEventListener('click', async function () {
      var nm = (ni.value || '').trim();
      if (nm.length < 2) { setStatus(nSt, 'الاسم قصير جدًا.', 'no'); return; }
      nsave.disabled = true;
      var r = await saveProfileName(nm);
      nsave.disabled = false;
      if (r.error) { setStatus(nSt, r.error, 'no'); return; }
      p.display_name = nm;
      for (var i = 0; i < SOC.people.length; i++) if (SOC.people[i].id === p.id) SOC.people[i].display_name = nm;
      var nmNode = document.querySelector('#pBox .nm');
      if (nmNode) nmNode.textContent = nm;
      setStatus(nSt, 'اتحفظ الاسم ✓', 'ok');
    });
    nrow.appendChild(nsave);
    wrap.appendChild(nrow);
    wrap.appendChild(nSt);

    wrap.appendChild(el('label', null, 'نبذة'));
    var bi = document.createElement('textarea');
    bi.id = 'profBio';
    bi.rows = 2;
    bi.maxLength = 300;
    bi.value = p.bio || '';
    wrap.appendChild(bi);

    function fieldLabel(text, iso) {
      var lab = el('label');
      if (iso) lab.appendChild(flagTag(iso));
      lab.appendChild(document.createTextNode(text));
      wrap.appendChild(lab);
      return lab;
    }
    COURSE_LANGS.forEach(function (cl) {
      fieldLabel('مستواك في ' + cl[1], cl[2]);
      var sel = document.createElement('select');
      sel.id = 'profLevel_' + cl[0];
      sel.appendChild(new Option('مش بتعلمها دلوقتي', ''));
      LEVELS.forEach(function (lv) {
        var o = new Option(lv, lv);
        if (levelOf(p, cl[0]) === lv) o.selected = true;
        sel.appendChild(o);
      });
      wrap.appendChild(sel);
    });

    var langLab = fieldLabel('لغتك الأم', LANG_FLAGS[p.native_language] || '');
    var gs = document.createElement('select');
    gs.id = 'profLang';
    gs.appendChild(new Option('اختار اللغة', ''));
    LANGS.forEach(function (lg) {
      var o = new Option(langLabel(lg), lg);
      if ((p.native_language || '') === lg) o.selected = true;
      gs.appendChild(o);
    });
    gs.addEventListener('change', function () {
      var old = langLab.querySelector('.flagim');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var iso = LANG_FLAGS[gs.value] || '';
      if (iso) langLab.insertBefore(flagImg(iso), langLab.firstChild);
    });
    wrap.appendChild(gs);

    var cLab = fieldLabel('الجنسية', countryISO(p.country));
    var ci = document.createElement('select');
    ci.id = 'profCountry';
    ci.appendChild(new Option('اختار البلد', ''));
    var curISO = countryISO(p.country);
    var gotC = false;
    COUNTRY_LIST.forEach(function (c) {
      var o = new Option(flagEmoji(c[0]) + ' ' + c[1], c[1]);
      if (curISO ? c[0] === curISO : (p.country || '') === c[1]) { o.selected = true; gotC = true; }
      ci.appendChild(o);
    });
    if (p.country && !gotC) {
      var oc = new Option(countryLabel(p.country), p.country);
      oc.selected = true;
      ci.appendChild(oc);
    }
    ci.addEventListener('change', function () {
      var old = cLab.querySelector('.flagim');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var iso = countryISO(ci.value);
      if (iso) cLab.insertBefore(flagImg(iso), cLab.firstChild);
    });
    wrap.appendChild(ci);

    var row = el('div');
    row.style.display = 'flex';
    row.style.gap = '8px';
    var save = el('button', 'btn primary', 'احفظ');
    save.type = 'button';
    save.addEventListener('click', async function () {
      save.disabled = true;
      var lvDe = document.getElementById('profLevel_de');
      var lvFr = document.getElementById('profLevel_fr');
      var lvEs = document.getElementById('profLevel_es');
      var r = await saveProfile(ni.value, bi.value, {
        de: lvDe ? lvDe.value : '',
        fr: lvFr ? lvFr.value : '',
        es: lvEs ? lvEs.value : ''
      }, gs.value, ci.value);
      save.disabled = false;
      if (r.error) { setStatus(q('#profileStatus'), r.error, 'no'); return; }
      setStatus(q('#profileStatus'), 'اتحفظ.', 'ok');
      SOC.editing = false;
      await refreshPeople();
      renderProfile();
    });
    var cancel = el('button', 'btn-s', 'إلغاء');
    cancel.type = 'button';
    cancel.addEventListener('click', function () { SOC.editing = false; renderProfile(); });
    row.appendChild(save);
    row.appendChild(cancel);
    wrap.appendChild(row);
    return wrap;
  }

  async function uploadAvatar(file) {
    var uid = state.session.user.id;
    var ext = (file.name.split('.').pop() || 'png').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (['png', 'jpg', 'jpeg', 'webp', 'gif'].indexOf(ext) < 0) ext = 'png';
    var path = uid + '/avatar-' + Date.now() + '.' + ext;
    var up = await sb.storage.from('avatars').upload(path, file, { upsert: true, cacheControl: '3600', contentType: file.type || 'image/png' });
    if (up.error) return { error: up.error.message };
    var pub = sb.storage.from('avatars').getPublicUrl(path);
    var url = pub && pub.data && pub.data.publicUrl;
    if (!url) return { error: 'مش قادر أجيب لينك الصورة.' };
    var upd = await sb.from('profiles').update({ avatar_url: url }).eq('id', uid);
    if (upd.error) return { error: upd.error.message };
    if (state.me) state.me.avatar_url = url;
    return { url: url };
  }

  async function saveProfileName(name) {
    var uid = state.session.user.id;
    var r = await sb.from('profiles').update({ display_name: name }).eq('id', uid);
    if (r.error) return { error: r.error.message };
    if (state.me) state.me.display_name = name;
    return {};
  }

  async function saveProfile(name, bio, levels, lang, country) {
    var uid = state.session.user.id;
    levels = levels || {};
    var patch = {
      display_name: (name || '').trim() || null,
      bio: (bio || '').trim() || null,
      level_de: (levels.de || '').trim() || null,
      level_fr: (levels.fr || '').trim() || null,
      level_es: (levels.es || '').trim() || null,
      german_level: (levels.de || '').trim() || null,
      native_language: (lang || '').trim() || null,
      country: (country || '').trim() || null
    };
    var r = await sb.from('profiles').update(patch).eq('id', uid);
    if (r.error) return { error: r.error.message };
    if (state.me) { for (var k in patch) state.me[k] = patch[k]; }
    return {};
  }


  /* ---------------- 24h stories ---------------- */
  var ST = { rows: [], names: {}, busy: false };
  function stEn() { return I18N.lang === 'en'; }
  function stAge(iso) {
    var m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    if (m < 1) return stEn() ? 'just now' : 'دلوقتي';
    if (m < 60) return stEn() ? (m + 'm ago') : ('قبل ' + m + ' د');
    var h = Math.round(m / 60);
    return stEn() ? (h + 'h ago') : ('قبل ' + h + ' س');
  }
  function stCss() {
    if (document.getElementById('stCss')) return;
    var css = [
      '#storiesWrap{margin:12px 0 6px}',
      '#storiesRow{display:flex;gap:14px;overflow-x:auto;padding:4px 2px 8px;scrollbar-width:none}',
      '#storiesRow::-webkit-scrollbar{display:none}',
      '.stItem{flex:0 0 auto;width:74px;display:flex;flex-direction:column;align-items:center;gap:6px;cursor:pointer;background:none;border:0;padding:0}',
      '.stRing{width:62px;height:62px;border-radius:50%;padding:2px;background:conic-gradient(from 210deg,#ff6a1a,#ffb083,#ff6a1a);display:flex;align-items:center;justify-content:center}',
      '.stRing .av{width:56px;height:56px;border-radius:50%;font-size:18px}',
      '.stName{font-size:11px;color:#d8cec6;max-width:72px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.stAdd{width:62px;height:62px;border-radius:50%;border:1px dashed rgba(255,106,26,.7);color:#ffb083;display:flex;align-items:center;justify-content:center;font-size:26px;font-weight:700;line-height:1}',
      '.stOv{position:fixed;inset:0;background:#0b0908;z-index:900;display:flex;flex-direction:column}',
      '.stHead{display:flex;align-items:center;gap:10px;padding:14px 14px 8px;color:#fff}',
      '.stHead .av{width:36px;height:36px;border-radius:50%;font-size:14px}',
      '.stMeta{font-size:12px;color:#b9ada4}',
      '.stX{margin-inline-start:auto;background:none;border:0;color:#fff;font-size:26px;line-height:1;padding:4px 8px;cursor:pointer}',
      '.stBody{flex:1;display:flex;align-items:center;justify-content:center;padding:10px 16px 24px}',
      '.stBody img{max-width:100%;max-height:68vh;border-radius:16px;object-fit:contain}',
      '.stText{font-size:21px;line-height:1.7;color:#fff;text-align:center;max-width:520px;background:linear-gradient(160deg,#2a1a12,#3a2114);border:1px solid rgba(255,106,26,.35);border-radius:20px;padding:26px 20px;white-space:pre-wrap}',
      '.stForm{position:fixed;inset:0;background:rgba(0,0,0,.8);z-index:910;display:flex;align-items:flex-end}',
      '.stBox{background:#171210;border-radius:20px 20px 0 0;padding:16px;width:100%;display:flex;flex-direction:column;gap:10px;max-height:80vh}',
      '.stBox textarea{min-height:90px;resize:vertical}',
      '.stRow2{display:flex;gap:8px;align-items:center;flex-wrap:wrap}'
    ];
    var s2 = document.createElement('style'); s2.id = 'stCss'; s2.textContent = css.join('\n');
    document.head.appendChild(s2);
  }
  function storiesMount() {
    if (!state.session) return;
    var card = document.getElementById('authCard');
    if (!card || !card.parentNode) return;
    stCss();
    if (!document.getElementById('storiesWrap')) {
      var w = el('div'); w.id = 'storiesWrap';
      card.parentNode.insertBefore(w, card.nextSibling);
    }
    storiesRender();
  }
  async function storiesLoad() {
    ST.rows = []; ST.names = {};
    if (!sb || !state.session) return [];
    var uid = state.session.user.id, ids = [uid];
    try {
      var f = await sb.from('follows').select('following_id').eq('follower_id', uid);
      ((f.data) || []).forEach(function (x) { if (x.following_id) ids.push(x.following_id); });
    } catch (e) {}
    var since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    try {
      var r = await sb.from('stories').select('id,user_id,kind,body,media_url,created_at')
        .in('user_id', ids).gte('created_at', since).order('created_at', { ascending: false }).limit(80);
      ST.rows = (r.data) || [];
    } catch (e) { ST.rows = []; }
    var owners = {};
    ST.rows.forEach(function (x) { owners[x.user_id] = 1; });
    var ok = Object.keys(owners);
    if (ok.length) {
      try {
        var pp = await sb.from('profiles_public').select('id,display_name,avatar_url').in('id', ok);
        ((pp.data) || []).forEach(function (p2) { ST.names[p2.id] = p2; });
      } catch (e) {}
    }
    return ST.rows;
  }
  async function storiesRender() {
    var wrap = document.getElementById('storiesWrap');
    if (!wrap || !state.session) return;
    await storiesLoad();
    var me = state.session.user.id;
    var by = {};
    ST.rows.forEach(function (r) { (by[r.user_id] = by[r.user_id] || []).push(r); });
    wrap.innerHTML = '';
    var row = el('div'); row.id = 'storiesRow';
    var add = el('button', 'stItem'); add.type = 'button'; add.id = 'stAddBtn';
    add.appendChild(el('div', 'stAdd', '+'));
    add.appendChild(el('div', 'stName', stEn() ? 'Your story' : 'ستوريك'));
    add.addEventListener('click', stCompose);
    row.appendChild(add);
    var order = Object.keys(by);
    order.sort(function (a, b) { return a === me ? -1 : (b === me ? 1 : 0); });
    order.forEach(function (uid) {
      var list = by[uid];
      var b = el('button', 'stItem'); b.type = 'button';
      var ring = el('div', 'stRing');
      var p2 = ST.names[uid] || {};
      ring.appendChild(socAvatar(p2.avatar_url, uid === me ? (displayName() || 'انت') : (p2.display_name || 'عضو')));
      b.appendChild(ring);
      b.appendChild(el('div', 'stName', uid === me ? (stEn() ? 'You' : 'انت') : (p2.display_name || 'عضو')));
      b.addEventListener('click', (function (u2, l2) { return function () { stView(u2, l2); }; })(uid, list));
      row.appendChild(b);
    });
    wrap.appendChild(row);
  }
  function stView(uid, list) {
    stCss();
    var old = document.getElementById('stOv'); if (old) old.parentNode.removeChild(old);
    var p2 = ST.names[uid] || {};
    var it = list[0];
    var ov = el('div', 'stOv'); ov.id = 'stOv';
    var head = el('div', 'stHead');
    head.appendChild(socAvatar(p2.avatar_url, p2.display_name || 'عضو'));
    var mw = el('div');
    mw.appendChild(el('div', 'stName', p2.display_name || 'عضو'));
    mw.appendChild(el('div', 'stMeta', stAge(it.created_at)));
    head.appendChild(mw);
    var x = el('button', 'stX', '\u00d7'); x.type = 'button';
    x.addEventListener('click', function () { if (ov.parentNode) ov.parentNode.removeChild(ov); });
    head.appendChild(x);
    ov.appendChild(head);
    var body = el('div', 'stBody');
    if (it.kind === 'image' && it.media_url) {
      var img = document.createElement('img'); img.src = it.media_url; img.alt = '';
      body.appendChild(img);
    } else {
      body.appendChild(el('div', 'stText', it.body || ''));
    }
    ov.appendChild(body);
    ov.addEventListener('click', function (e) { if (e.target === ov || e.target === body) { if (ov.parentNode) ov.parentNode.removeChild(ov); } });
    document.body.appendChild(ov);
  }
  function stCompose() {
    stCss();
    var old = document.getElementById('stForm'); if (old) old.parentNode.removeChild(old);
    var wrap = el('div', 'stForm'); wrap.id = 'stForm';
    var box = el('div', 'stBox');
    box.appendChild(el('div', 'rapttl', stEn() ? 'New story' : 'ستوري جديد'));
    var ta = document.createElement('textarea');
    ta.id = 'stText'; ta.placeholder = stEn() ? 'Write something...' : 'اكتب حاجة…';
    box.appendChild(ta);
    var row = el('div', 'stRow2');
    var fi = document.createElement('input');
    fi.type = 'file'; fi.accept = 'image/*'; fi.id = 'stFile';
    row.appendChild(fi);
    box.appendChild(row);
    var row2 = el('div', 'stRow2');
    var post = el('button', 'btn primary', stEn() ? 'Post' : 'انشر'); post.type = 'button'; post.id = 'stPost';
    var cancel = el('button', 'btn-s', stEn() ? 'Cancel' : 'إلغاء'); cancel.type = 'button';
    row2.appendChild(post); row2.appendChild(cancel);
    box.appendChild(row2);
    var st = el('div', 'status'); st.id = 'stStat';
    box.appendChild(st);
    wrap.appendChild(box);
    wrap.addEventListener('click', function (e) { if (e.target === wrap) wrap.parentNode.removeChild(wrap); });
    cancel.addEventListener('click', function () { if (wrap.parentNode) wrap.parentNode.removeChild(wrap); });
    post.addEventListener('click', async function () {
      post.disabled = true;
      st.textContent = stEn() ? 'Posting...' : 'بننشر…';
      var res = await stPost(ta.value, fi.files && fi.files[0]);
      post.disabled = false;
      if (res && res.error) { st.textContent = res.error; st.className = 'status no'; return; }
      if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
      storiesRender();
    });
    document.body.appendChild(wrap);
    setTimeout(function () { try { ta.focus(); } catch (e) {} }, 60);
  }
  async function stPost(text, file) {
    if (!sb || !state.session) return { error: 'ادخل الأول' };
    var uid = state.session.user.id;
    var body = (text || '').trim();
    var url = null;
    if (file) {
      var ext = ((file.name || '').split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (['png', 'jpg', 'jpeg', 'webp', 'gif'].indexOf(ext) < 0) ext = 'jpg';
      var path = uid + '/story-' + Date.now() + '.' + ext;
      var up = await sb.storage.from('avatars').upload(path, file, { upsert: true, cacheControl: '3600', contentType: file.type || 'image/jpeg' });
      if (up.error) return { error: up.error.message };
      var pub = sb.storage.from('avatars').getPublicUrl(path);
      url = pub && pub.data && pub.data.publicUrl;
      if (!url) return { error: stEn() ? 'Could not get the image link.' : 'مش قادر أجيب لينك الصورة.' };
    }
    if (!body && !url) return { error: stEn() ? 'Write something or pick a photo.' : 'اكتب حاجة أو اختار صورة.' };
    var r = await sb.from('stories').insert({ user_id: uid, kind: url ? 'image' : 'text', body: body || null, media_url: url }).select('id');
    if (r.error) return { error: r.error.message };
    var sid = r.data && r.data[0] && r.data[0].id;
    if (sid) {
      if (url) { try { await modImageCheck(sid); } catch (e) {} }
      else if (body) { try { await modAfterSend(body, null, null); } catch (e) {} }
    }
    return { ok: true };
  }

  function socialBoot() {
    try { modLoadDb(); } catch (e) {}
    try { ringsLoad().then(function () { try { repaintRings(); paintProfileDeco(25); } catch (e2) {} }); } catch (e) {}
    socCss();
    ensureModal();
    mountPeopleCard();
    try { rcpLoad(); } catch (e) {}
    try { presenceRefresh(); setInterval(presenceRefresh, 30000); } catch (e) {}
    if (state.session) refreshPeople(); else renderPeople();
  }

  function socialPaint() {
    try { storiesMount(); } catch (e) {}
    socCss();
    ensureModal();
    mountPeopleCard();
    if (state.session) refreshPeople();
    else { SOC.people = []; SOC.stats = {}; closeProfile(); renderPeople(); }
  }

  window.addEventListener('hashchange', function () {
    if (routeName() === 'community' && state.session) refreshPeople();
  });

  /* ================= stage 3b: floating circle, DMs, global chat ================= */
  var DM = { rows: [], byFriend: {}, unread: {}, with: null, chan: null, loaded: false, busy: false };

  function panelCss() {
    if (document.getElementById('panelCss')) return;
    var css = [
      '.fab{position:fixed;left:16px;bottom:18px;z-index:80;width:58px;height:58px;border-radius:50%;border:none;cursor:pointer;background:linear-gradient(180deg,#ff8a3d,#ff6a1a);box-shadow:0 10px 26px rgba(255,106,26,.35);display:flex;align-items:center;justify-content:center;font-size:24px;color:#1a0d05}',
      '.fab:active{transform:scale(.96)}',
      '.fab.up{bottom:104px}',
      '@media(max-width:520px){.fab{left:12px;bottom:calc(14px + env(safe-area-inset-bottom,0px))}.fab.up{bottom:calc(96px + env(safe-area-inset-bottom,0px))}.panel .psheet{height:min(86vh,720px)}}',
      '.fabbadge{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;border-radius:10px;background:#ff2d55;color:#fff;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;padding:0 5px}',
      '.fabbadge[hidden]{display:none}',
      '.panel{position:fixed;inset:0;z-index:95;display:flex;align-items:flex-end;justify-content:center}',
      '.panel[hidden]{display:none}',
      '.panel .pbg{position:absolute;inset:0;background:rgba(0,0,0,.66)}',
      '.panel .psheet{position:relative;width:min(520px,100%);height:min(78vh,700px);display:flex;flex-direction:column;background:#141110;border:1px solid rgba(255,255,255,.09);border-radius:20px 20px 0 0;overflow:hidden}',
      '.ptabs{display:flex;gap:6px;padding:12px 12px 8px;border-bottom:1px solid rgba(255,255,255,.08)}',
      '.ptab{flex:1;font:inherit;font-size:13px;padding:9px 10px;border-radius:12px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#ddd;cursor:pointer}',
      '.ptab[aria-pressed=true]{background:rgba(255,106,26,.16);border-color:var(--accent,#ff6a1a);color:#ffb083;font-weight:700}',
      '.ptab .cnt{display:inline-block;margin-inline-start:6px;background:#ff2d55;color:#fff;border-radius:9px;padding:0 6px;font-size:11px}',
      '.ppanes{flex:1;min-height:0;display:flex;flex-direction:column}',
      '.ppane{flex:1;min-height:0;display:none;flex-direction:column;padding:10px 12px 12px;overflow:hidden}',
      '.ppane.on{display:flex}',
      '.dmfriend{display:flex;align-items:center;gap:10px;padding:10px;border-radius:14px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.06);cursor:pointer;margin-bottom:8px}',
      '.dmfriend .who{flex:1;min-width:0}',
      '.dmfriend .nm{font-weight:700;color:#fff;font-size:14px}',
      '.dmfriend .last{font-size:12px;color:var(--muted,#9a9a9a);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.dmfriend .ub{min-width:20px;height:20px;border-radius:10px;background:#ff2d55;color:#fff;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;padding:0 5px}',
      '.dmhead{display:flex;align-items:center;gap:8px;padding-bottom:8px;border-bottom:1px solid rgba(255,255,255,.08);margin-bottom:8px}',
      '.dmhead .nm{font-weight:800;color:#fff;flex:1}',
      '.dmmsgs{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:8px;padding:4px 2px}',
      '.dmb{margin:0;max-width:82%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.5;word-break:break-word}',
      '.dmb.them{background:rgba(255,255,255,.06);color:#eee;align-self:flex-start;border-bottom-right-radius:4px}',
      '.dmb.me{background:linear-gradient(180deg,#ff8a3d,#ff6a1a);color:#1a0d05;align-self:flex-end;border-bottom-left-radius:4px}',
      '.dmb time{display:block;font-size:10px;opacity:.65;margin-top:3px}',
      'body.rrpage .topbar,body.rrpage #nav,body.rrpage #profBar{display:none!important}',
      '#heroPanel,#modNote{position:fixed;inset:0;z-index:1200;background:rgba(0,0,0,.78);display:flex;align-items:center;justify-content:center;padding:20px}',
      '.adbox{background:#1b1512;border:1px solid rgba(255,255,255,.14);border-radius:16px;padding:18px;max-width:340px;width:100%;box-shadow:0 24px 60px rgba(0,0,0,.5)}',
      '.adbox .adt{font-weight:900;font-size:1.02rem;color:#ff8a3d;margin-bottom:8px}',
      '.adbox .adp{font-size:.88rem;line-height:1.6;color:#e8ddd5}',
      '.adbox .adacts{display:flex;gap:8px;margin-top:14px}',
      '.adbox .adacts .btn{flex:1 1 auto}',
      '.dmb .modact{display:flex;gap:6px;justify-content:flex-end;margin-top:5px}',
      '.dmb .modbtn{font:inherit;font-size:10px;font-weight:800;line-height:1;padding:4px 7px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:rgba(0,0,0,.25);color:#f3e8de;cursor:pointer}',
      '.dmb.me .modbtn{border-color:rgba(0,0,0,.22);background:rgba(0,0,0,.16);color:#1a0d05}',
      '.dmb .modbtn.arm{border-color:#ff6a1a;background:rgba(255,106,26,.25);color:#ffb066}',
      '.dmb .modbtn:disabled{opacity:.5}',
      '.pnote.modflash{background:rgba(255,106,26,.16);border:1px solid rgba(255,106,26,.4);color:#ffd0ac}',
      '.dmcompose{display:flex;gap:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.08);flex:0 0 auto;position:relative;z-index:3;background:#141110}',
      '.dmcompose textarea{flex:1;font:inherit;font-size:14px;padding:10px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:#fff;resize:none;max-height:110px}',
      '.dmcompose button{font:inherit;font-weight:700;padding:0 16px;border-radius:12px;border:none;background:var(--accent,#ff6a1a);color:#1a0d05;cursor:pointer}',
      '.pnote{color:var(--muted,#9a9a9a);font-size:13px;line-height:1.6;padding:8px 2px}',
      '.rhead{display:flex;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap}',
      '.rhead .rtitle{flex:1;font-weight:800;color:#fff;font-size:15px}',
      '.rlist{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:8px}',
      '.rrow{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07)}',
      '.rrow .who{flex:1;min-width:0}',
      '.rrow .nm{font-weight:700;color:#fff;font-size:14px}',
      '.rrow .meta{font-size:12px;color:var(--muted,#9a9a9a);margin-top:2px;line-height:1.5}',
      '.rrow .full{font-size:11px;color:#ff8f8f;border:1px solid rgba(255,143,143,.35);border-radius:999px;padding:3px 8px}',
      '.rform{display:flex;flex-direction:column;gap:8px;padding:10px;border-radius:14px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07);margin-bottom:10px}',
      '.rform input,.rform select{width:100%;font:inherit;font-size:14px;padding:9px 11px;border-radius:11px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:#fff}',
      '.rform label{font-size:12px;color:var(--muted,#9a9a9a)}',
      '.rform .row2{display:flex;gap:8px;flex-wrap:wrap}',
      '.rform .row2>div{flex:1 1 140px;min-width:0}',
      '.rform .row2>div{flex:1;min-width:0}',
      '.rmeta{font-size:12px;color:var(--muted,#9a9a9a);margin-bottom:6px;line-height:1.5}',
      '.dmb .rmeta{margin:0 0 2px;font-size:11px;opacity:.75}',
      '.voice{margin:6px 0 10px}',
      '.vwarn{font-size:12px;line-height:1.6;color:#ffd9b8;background:rgba(255,106,26,.12);border:1px solid rgba(255,106,26,.28);border-radius:12px;padding:8px 10px;margin-bottom:8px}',
      '.verr{font-size:12px;line-height:1.6;color:#ffb4b4;background:rgba(255,45,85,.12);border:1px solid rgba(255,45,85,.3);border-radius:12px;padding:8px 10px;margin-bottom:8px}',
      '.vtiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(96px,1fr));gap:8px}',
      '.vtile{position:relative;padding:8px;border-radius:14px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08);text-align:center;transition:border-color .15s,box-shadow .15s}',
      '.vtile.speak{border-color:var(--accent,#ff6a1a);box-shadow:0 0 0 2px rgba(255,106,26,.35)}',
      '.vtile .vnm{font-size:12px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.vtile .vst{font-size:10px;margin-top:3px;color:var(--muted,#9a9a9a)}',
      '.vtile .vst-connected{color:#7ee2a8}',
      '.vtile .vst-failed{color:#ff8f8f}',
      '.vtile .vmut{font-size:10px;margin-top:3px;color:#ffb4b4}',
      '.vctl{display:flex;gap:8px;margin-top:8px}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'panelCss';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function panelBuild() {
    panelCss();
    if (document.getElementById('circleBtn')) return;
    var fab = el('button', 'fab');
    fab.id = 'circleBtn'; fab.type = 'button';
    fab.setAttribute('aria-label', 'المجتمع والرسايل');
    fab.innerHTML = '<span aria-hidden="true" style="display:flex"><svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="currentColor" d="M12 3C7.03 3 3 6.58 3 11c0 2.2 1.05 4.2 2.75 5.63-.14 1.2-.6 2.3-1.35 3.22-.2.25.02.62.34.58 1.9-.25 3.42-1.02 4.47-1.83.88.26 1.82.4 2.79.4 4.97 0 9-3.58 9-8s-4.03-8-9-8z"/></svg></span><span class="fabbadge" id="fabBadge" hidden>0</span>';
    document.body.appendChild(fab);

    var wrap = el('div', 'panel');
    wrap.id = 'circlePanel';
    wrap.hidden = true;
    var bg = el('div', 'pbg');
    var sheet = el('div', 'psheet');
    var tabs = el('div', 'ptabs');
    var t2 = el('button', 'ptab', 'الرسايل'); t2.type = 'button'; t2.id = 'tabDMs';
    var t3 = el('button', 'ptab', 'الغرف'); t3.type = 'button'; t3.id = 'tabRooms';
    tabs.appendChild(t2); tabs.appendChild(t3);
    var panes = el('div', 'ppanes');
    var p2 = el('div', 'ppane'); p2.id = 'paneDMs';
    var p3 = el('div', 'ppane'); p3.id = 'paneRooms';
    panes.appendChild(p2); panes.appendChild(p3);
    sheet.appendChild(tabs); sheet.appendChild(panes);
    wrap.appendChild(bg); wrap.appendChild(sheet);
    document.body.appendChild(wrap);

    bg.addEventListener('click', panelClose);
    fab.addEventListener('click', function () { panelOpen('dms'); });
    t2.addEventListener('click', function () { panelTab('dms'); });
    t3.addEventListener('click', function () { panelClose(); location.hash = '#/rooms'; });
  }

  function panelTab(which) {
    var map = { dms: ['tabDMs', 'paneDMs'] };
    var keys = Object.keys(map);
    keys.forEach(function (k) {
      var t = document.getElementById(map[k][0]), p = document.getElementById(map[k][1]);
      if (!t || !p) return;
      t.setAttribute('aria-pressed', String(k === which));
      p.classList.toggle('on', k === which);
    });
    if (which === 'dms') { dmLoad(); dmSubscribe(); } else { roomUnsubscribe(); }
  }

  function panelOpen(which) {
    panelBuild();
    var w = document.getElementById('circlePanel');
    if (w) w.hidden = false;
    panelTab(which || 'dms');
    panelSync();
  }

  function panelClose() {
    var w = document.getElementById('circlePanel');
    if (w) w.hidden = true;
  }

  function panelSync() {}

  function dmBadge() {
    var b = document.getElementById('fabBadge');
    if (!b) return;
    var n = 0;
    Object.keys(DM.unread).forEach(function (k) { n += DM.unread[k] || 0; });
    if (n > 0) { b.hidden = false; b.textContent = n > 99 ? '99+' : String(n); }
    else { b.hidden = true; b.textContent = '0'; }
    var t2 = document.getElementById('tabDMs');
    if (t2) {
      t2.textContent = 'الرسايل';
      if (n > 0) { var s = el('span', 'cnt', String(n)); t2.appendChild(s); }
    }
  }

  function dmPerson(id) {
    for (var i = 0; i < SOC.people.length; i++) if (SOC.people[i].id === id) return SOC.people[i];
    return { id: id, display_name: 'صديق' };
  }

  async function dmLoad() {
    if (!state.session) { dmRender(); return; }
    var uid = state.session.user.id;
    var r = await sb.from('direct_messages')
      .select('id,sender_id,recipient_id,body,created_at,read_at')
      .or('sender_id.eq.' + uid + ',recipient_id.eq.' + uid)
      .order('created_at', { ascending: false })
      .limit(300);
    if (r.error) {
      var box = document.getElementById('dmFriends');
      if (box) box.innerHTML = '<div class="pnote">' + r.error.message + '</div>';
      return;
    }
    DM.rows = r.data || [];
    DM.byFriend = {}; DM.unread = {};
    DM.rows.forEach(function (m) {
      var other = m.sender_id === uid ? m.recipient_id : m.sender_id;
      if (!DM.byFriend[other]) DM.byFriend[other] = m;
      if (m.recipient_id === uid && !m.read_at) DM.unread[other] = (DM.unread[other] || 0) + 1;
    });
    DM.loaded = true;
    dmBadge();
    dmRender();
  }

  function dmFriendsList() {
    var box = document.getElementById('paneDMs');
    if (!box) return;
    box.innerHTML = '';
    if (!state.session) {
      box.appendChild(el('div', 'pnote', 'ادخل بحسابك عشان تشوف رسايلك.'));
      return;
    }
    var ids = Object.keys(SOC.friendRows);
    if (!ids.length) {
      box.appendChild(el('div', 'pnote', 'لسه مفيش أصدقاء. من كارت الأعضاء تحت، ابعت طلب صداقة، وأول ما يتقبل تقدر تتكلم هنا.'));
      return;
    }
    var list = el('div');
    list.id = 'dmFriends';
    list.style.overflow = 'auto';
    list.style.flex = '1';
    ids.sort(function (a, b) {
      var ma = DM.byFriend[a], mb = DM.byFriend[b];
      return (mb ? Date.parse(mb.created_at) : 0) - (ma ? Date.parse(ma.created_at) : 0);
    });
    ids.forEach(function (id) {
      var p = dmPerson(id);
      var row = el('div', 'dmfriend');
      row.appendChild(socAvatar(p.avatar_url, socName(p)));
      var who = el('div', 'who');
      who.appendChild(el('div', 'nm', socName(p)));
      var last = DM.byFriend[id];
      who.appendChild(el('div', 'last', last ? ((last.sender_id === state.session.user.id ? 'انت: ' : '') + last.body) : 'ابدأ الكلام'));
      row.appendChild(who);
      if (DM.unread[id]) row.appendChild(el('span', 'ub', String(DM.unread[id])));
      row.addEventListener('click', function () { dmOpen(id); });
      list.appendChild(row);
    });
    box.appendChild(list);
  }

  function dmOpen(friendId) {
    DM.with = friendId;
    dmRender();
  }

  function dmRender() {
    if (!DM.with) { dmFriendsList(); return; }
    var box = document.getElementById('paneDMs');
    if (!box) return;
    var uid = state.session.user.id;
    var p = dmPerson(DM.with);
    box.innerHTML = '';
    var head = el('div', 'dmhead');
    var back = el('button', 'btn-s', 'رجوع');
    back.type = 'button';
    back.addEventListener('click', function () { DM.with = null; dmRender(); });
    head.appendChild(back);
    head.appendChild(el('div', 'nm', socName(p)));
    box.appendChild(head);
    var msgs = el('div', 'dmmsgs');
    msgs.id = 'dmMsgs';
    var convo = DM.rows.filter(function (m) {
      return (m.sender_id === uid && m.recipient_id === DM.with) || (m.sender_id === DM.with && m.recipient_id === uid);
    }).slice().reverse();
    if (!convo.length) msgs.appendChild(el('div', 'pnote', 'لسه مفيش رسايل بينكم. اكتب أول رسالة.'));
    convo.forEach(function (m) {
      var b = el('div', 'dmb ' + (m.sender_id === uid ? 'me' : 'them'));
      b.appendChild(document.createTextNode(m.body));
      b.appendChild(el('time', null, fmtTime(m.created_at)));
      msgs.appendChild(b);
    });
    box.appendChild(msgs);
    var form = el('form', 'dmcompose');
    var ta = document.createElement('textarea');
    ta.id = 'dmInput'; ta.rows = 1; ta.maxLength = 2000; ta.placeholder = 'اكتب رسالة…';
    var send = el('button', null, 'ابعت'); send.type = 'submit';
    form.appendChild(ta); form.appendChild(send);
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var body = (ta.value || '').trim();
      if (!body || DM.busy) return;
      DM.busy = true; send.disabled = true;
      var res = await sb.from('direct_messages').insert({ sender_id: uid, recipient_id: DM.with, body: body }).select('id');
      DM.busy = false; send.disabled = false;
      if (res.error) { alert(res.error.message); return; }
      ta.value = '';
      await dmLoad();
      try { modAfterSend(body, null, res.data && res.data[0] && res.data[0].id); } catch (e) {}
      var mm = document.getElementById('dmMsgs');
      if (mm) mm.scrollTop = mm.scrollHeight;
    });
    box.appendChild(form);
    msgs.scrollTop = msgs.scrollHeight;
    dmMarkRead(DM.with);
  }

  async function dmMarkRead(friendId) {
    var uid = state.session && state.session.user.id;
    if (!uid) return;
    var ids = DM.rows.filter(function (m) {
      return m.recipient_id === uid && m.sender_id === friendId && !m.read_at;
    }).map(function (m) { return m.id; });
    if (!ids.length) return;
    var up = await sb.from('direct_messages').update({ read_at: new Date().toISOString() }).in('id', ids);
    if (up.error) return;
    ids.forEach(function (id) {
      DM.rows.forEach(function (m) { if (m.id === id) m.read_at = 'x'; });
    });
    DM.unread[friendId] = 0;
    dmBadge();
  }

  function dmSubscribe() {
    if (DM.chan || !state.session) return;
    try {
      DM.chan = sb.channel('dm_live')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, function (pl) {
          var uid = state.session && state.session.user.id;
          if (!uid) return;
          var m = pl.new || {};
          if (m.sender_id !== uid && m.recipient_id !== uid) return;
          dmLoad();
        })
        .subscribe();
    } catch (e) { /* realtime is a bonus */ }
  }

  function dmUnsubscribe() {
    if (!DM.chan) return;
    try { sb.removeChannel(DM.chan); } catch (e) {}
    DM.chan = null;
    DM.rows = []; DM.byFriend = {}; DM.unread = {}; DM.with = null; DM.loaded = false;
    dmBadge();
  }

  function panelBoot() {
    panelBuild();
    panelSync();
    if (state.session) { dmSubscribe(); dmLoad(); }
  }

  function panelPaint() {
    panelBuild();
    panelSync();
    if (state.session) { dmSubscribe(); dmLoad(); }
    else { dmUnsubscribe(); DM.with = null; dmRender(); }
  }

  var _socBoot = socialBoot;
  socialBoot = function () { _socBoot(); panelBoot(); };
  var _socPaint = socialPaint;
  socialPaint = function () { _socPaint(); panelPaint(); try { roomsRoute(); } catch (e) {} };

  /* ---------------- rooms (stage 3c) ---------------- */
  var ROOM = { list: [], mine: {}, members: {}, roles: {}, roleMap: {}, rrChan: null, open: null, msgs: [], names: {}, pending: {}, chan: null, busy: false, form: false, page: false, lang: null, chipsAll: false, onlyFree: false, sortNew: true, menu: null, enteredAt: 0, loaded: false, openRoom: null, hb: null, hbAt: 0, pres: null, liveChan: null, liveT: null };
  var RLEVELS = [['any', 'الكل'], ['beginner', 'مبتدئ'], ['intermediate', 'متوسط'], ['advanced', 'متقدم']];

  function rrTr(s) { try { return I18N.lang === 'en' ? i18nTr(s) : s; } catch (e) { return s; } }
  function roomLevelLabel(k) {
    for (var i = 0; i < RLEVELS.length; i++) if (RLEVELS[i][0] === k) return RLEVELS[i][1];
    return k || '';
  }
  function roomPane() {
    if (ROOM.page) return document.getElementById('roomsPageBody');
    return document.getElementById('paneRooms');
  }
  function roomNote(msg) { return el('div', 'pnote', msg); }
  function roomWho(id) {
    var n = ROOM.names[id];
    if (n) return n;
    var p = null;
    for (var i = 0; i < SOC.people.length; i++) if (SOC.people[i].id === id) p = SOC.people[i];
    if (p) { ROOM.names[id] = p; return p; }
    return { id: id, display_name: 'عضو' };
  }

  var PRESENCE_MS = 60000;
  var HB_MS = 15000;

  function roomTouch() {
    if (!ROOM.open || !state.session) return;
    var rid = ROOM.open, uid = state.session.user.id;
    ROOM.hbAt = Date.now();
    sb.from('room_members')
      .update({ last_seen: new Date().toISOString() })
      .eq('room_id', rid).eq('user_id', uid).select('user_id')
      .then(function (r) {
        if (r && !r.error && (r.data || []).length) return;
        sb.from('room_members').insert({ room_id: rid, user_id: uid }).then(function () {});
      });
  }
  function roomsLiveStart() {
    if (ROOM.liveChan || !sb) return;
    try {
      ROOM.liveChan = sb.channel('rooms-members-live')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members' }, function (p) {
          try {
            var meK = state.session && state.session.user.id;
            var uidK = (p && p.old && p.old.user_id) || (p && p.new && p.new.user_id);
            var ridK = (p && p.old && p.old.room_id) || (p && p.new && p.new.room_id);
            if (meK && p && p.eventType === 'DELETE' && String(uidK) === String(meK) && String(ridK) === String(ROOM.open)) { rrKickedOut(); return; }
          } catch (e) {}
          if (ROOM.view === 'room') return;
          if (ROOM.liveT) clearTimeout(ROOM.liveT);
          ROOM.liveT = setTimeout(function () { roomsLoad(); }, 700);
        })
        .subscribe();
    } catch (e) { ROOM.liveChan = null; }
  }

  function roomHeartbeatStart() {
    roomHeartbeatStop();
    roomTouch();
    ROOM.hb = setInterval(function () {
      if (!ROOM.open) { roomHeartbeatStop(); return; }
      roomTouch();
    }, HB_MS);
    ROOM.pres = setInterval(function () {
      if (!ROOM.open || ROOM.view !== 'room') return;
      roomsMembers().then(function () { roomPageRender(); });
    }, 8000);
  }
  function roomHeartbeatStop() {
    if (ROOM.hb) { clearInterval(ROOM.hb); ROOM.hb = null; }
    if (ROOM.pres) { clearInterval(ROOM.pres); ROOM.pres = null; }
  }
  function roomLeaveBeacon() {
    if (!ROOM.open || !state.session) return;
    var tok = null;
    try { tok = state.session.access_token; } catch (e) {}
    if (!tok) return;
    var url = SUPABASE_URL + '/rest/v1/room_members?room_id=eq.' + encodeURIComponent(ROOM.open) + '&user_id=eq.' + encodeURIComponent(state.session.user.id);
    try {
      fetch(url, { method: 'PATCH', keepalive: true, headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ last_seen: new Date(0).toISOString() }) });
    } catch (e) {}
  }

  async function roomsMembers() {
    ROOM.members = {};
    var ids = ROOM.list.map(function (x) { return x.id; });
    if (!ids.length) return;
    var mm = await sb.from('room_members').select('room_id,user_id,last_seen,role').in('room_id', ids);
    var uids = {};
    var cutoff = Date.now() - PRESENCE_MS;
    ((mm.data) || []).forEach(function (x) {
      if (Date.parse(x.last_seen || 0) < cutoff) return;
      if (!ROOM.members[x.room_id]) ROOM.members[x.room_id] = [];
      ROOM.members[x.room_id].push({ user_id: x.user_id, role: x.role || 'member' });
      uids[x.user_id] = 1;
    });
    var uk = Object.keys(uids);
    if (!uk.length) return;
    var byId = {}, fol = {};
    var pp = await sb.from('profiles_public').select('id,display_name,avatar_url,is_admin').in('id', uk);
    admNote(pp.data); heroNote(pp.data);
    ((pp.data) || []).forEach(function (p) { byId[p.id] = p; });
    var st = await sb.from('profile_stats').select('id,followers').in('id', uk);
    ((st.data) || []).forEach(function (x) { fol[x.id] = x.followers; });
    Object.keys(ROOM.members).forEach(function (rid) {
      ROOM.members[rid] = ROOM.members[rid].map(function (mm2) {
        var p = byId[mm2.user_id] || {};
        return { user_id: mm2.user_id, role: mm2.role || 'member', display_name: p.display_name || 'عضو', avatar_url: p.avatar_url || null, followers: fol[mm2.user_id] || 0 };
      });
    });
  }

  async function roomsLoad() {
    if (!state.session) { roomsRender(); return; }
    var uid = state.session.user.id;
    var r = await sb.from('rooms_public')
      .select('id,owner_id,title,language,level,capacity,kind,created_at,members,owner_name')
      .is('closed_at', null)
      .order('created_at', { ascending: false })
      .limit(100);
    if (r.error) {
      var box = roomPane();
      if (box) { box.innerHTML = ''; box.appendChild(roomNote('مش قادر أجيب الغرف دلوقتي: ' + r.error.message)); }
      return;
    }
    ROOM.list = r.data || [];
    ROOM.loaded = true;
    if (ROOM.open) {
      var found = null;
      for (var li = 0; li < ROOM.list.length; li++) if (ROOM.list[li].id === ROOM.open) found = ROOM.list[li];
      ROOM.openRoom = found || ROOM.openRoom;
    }
    try {
      var jr = await sb.from('join_requests').select('room_id,status').eq('user_id', uid);
      JOIN_REQ = {};
      ((jr && jr.data) || []).forEach(function (x) { JOIN_REQ[x.room_id] = x.status; });
    } catch (e5) {}
    var m = await sb.from('room_members').select('room_id').eq('user_id', uid);
    ROOM.mine = {};
    ((m.data) || []).forEach(function (x) { ROOM.mine[x.room_id] = true; });
    await roomsMembers();
    roomsRender();
  }

  function roomForm() {
    var f = el('div', 'rform');
    f.id = 'roomForm';
    f.appendChild(el('label', null, 'اسم الغرفة (اختياري)'));
    var ti = document.createElement('input');
    ti.type = 'text'; ti.id = 'roomTitle'; ti.maxLength = 60; ti.placeholder = 'مثال: نتكلم ألماني A2 — أو سيبه فاضي';
    f.appendChild(ti);
    var row = el('div', 'row2');
    var c1 = el('div'), c2 = el('div'), c3 = el('div');
    c1.appendChild(el('label', null, 'نوع الغرفة'));
    var kd = document.createElement('select'); kd.id = 'roomKind';
    kd.appendChild(new Option('نصية', 'text'));
    kd.appendChild(new Option('صوتية', 'voice'));
    c1.appendChild(kd);
    c2.appendChild(el('label', null, 'اللغة'));
    var lg = document.createElement('select'); lg.id = 'roomLang';
    LANGS.forEach(function (x) { lg.appendChild(new Option(x, x)); });
    lg.value = LANG_NAMES[SITE_LANG] || 'Deutsch';
    c2.appendChild(lg);
    var lg2 = document.createElement('select'); lg2.id = 'roomLang2';
    lg2.appendChild(new Option('بدون لغة تانية', ''));
    LANGS.forEach(function (x) { lg2.appendChild(new Option(x, x)); });
    var c2b = el('div');
    c2b.appendChild(el('label', null, 'لغة تانية (اختياري)'));
    c2b.appendChild(lg2);
    c3.appendChild(el('label', null, 'المستوى'));
    var lv = document.createElement('select'); lv.id = 'roomLevel';
    RLEVELS.forEach(function (x) { lv.appendChild(new Option(x[1], x[0])); });
    c3.appendChild(lv);
    row.appendChild(c1); row.appendChild(c2); row.appendChild(c2b); row.appendChild(c3);
    f.appendChild(row);
    var row2 = el('div', 'row2');
    var c4 = el('div');
    c4.appendChild(el('label', null, 'عدد الأماكن'));
    var cp = document.createElement('select'); cp.id = 'roomCap';
    function fillCap() {
      var opts = kd.value === 'voice' ? [2, 3, 4, 5, 6] : [2, 3, 4, 5, 6, 8, 10];
      cp.innerHTML = '';
      opts.forEach(function (n) { cp.appendChild(new Option(String(n), String(n))); });
      cp.value = '4';
    }
    fillCap();
    kd.addEventListener('change', fillCap);
    c4.appendChild(cp);
    row2.appendChild(c4);
    f.appendChild(row2);
    f.appendChild(el('div', 'pnote', 'الغرف الصوتية لحد 6 أشخاص. أول ما تدخل غرفة صوتية المتصفح هيسألك تسمح بالمايك.'));
    var go = el('button', 'btn primary', 'اعمل الغرفة');
    go.type = 'button';
    go.id = 'roomCreateBtn';
    go.addEventListener('click', async function () {
      go.disabled = true;
      var res = await roomCreate(ti.value, lg.value, lv.value, cp.value, kd.value, lg2.value);
      go.disabled = false;
      if (res.error) { setStatus(q('#roomStatus'), res.error, 'no'); }
    });
    f.appendChild(go);
    var st = el('div', 'status');
    st.id = 'roomStatus';
    f.appendChild(st);
    return f;
  }

  function roomChips() {
    var langs = {}, total = ROOM.list.length;
    ROOM.list.forEach(function (r) {
      var k = r.language || 'أخرى';
      langs[k] = (langs[k] || 0) + 1;
    });
    var keys = Object.keys(langs).sort(function (a, b) { return langs[b] - langs[a]; });
    var wrap = el('div', 'rchips');
    wrap.id = 'roomChips';
    var all = el('button', 'rchip' + (ROOM.lang ? '' : ' on'), 'الكل (' + total + ')');
    all.type = 'button';
    all.id = 'chipAll';
    all.addEventListener('click', function () { ROOM.lang = null; roomsRender(); });
    wrap.appendChild(all);
    var shown = ROOM.chipsAll ? keys : keys.slice(0, 8);
    shown.forEach(function (k) {
      var b = el('button', 'rchip' + (ROOM.lang === k ? ' on' : ''), k + ' (' + langs[k] + ')');
      b.type = 'button';
      b.setAttribute('data-lang', k);
      b.addEventListener('click', function () { ROOM.lang = (ROOM.lang === k ? null : k); roomsRender(); });
      wrap.appendChild(b);
    });
    if (keys.length > 8) {
      var ex = el('button', 'rchip ghost', ROOM.chipsAll ? 'تصغير' : 'توسيع');
      ex.type = 'button';
      ex.id = 'chipExpand';
      ex.addEventListener('click', function () { ROOM.chipsAll = !ROOM.chipsAll; roomsRender(); });
      wrap.appendChild(ex);
    }
    return wrap;
  }

  function roomsRender() {
    var box = roomPane();
    if (!box) return;
    box.innerHTML = '';
    if (!state.session) { box.appendChild(roomNote('ادخل بحسابك عشان تشوف الغرف وتدخلها.')); return; }
    if (ROOM.view === 'room') { roomPageRender(); return; }

    var head = el('div', 'rhead');
    head.appendChild(el('div', 'rtitle', 'الغرف المفتوحة'));
    var rf = el('button', 'btn-s', 'تحديث');
    rf.type = 'button';
    rf.id = 'roomsRefresh';
    rf.addEventListener('click', function () { roomsLoad(); });
    head.appendChild(rf);
    var nb = el('button', 'btn primary', '+ غرفة');
    nb.type = 'button';
    nb.id = 'newRoomBtn';
    nb.addEventListener('click', function () { ROOM.form = !ROOM.form; roomsRender(); });
    head.appendChild(nb);
    box.appendChild(head);

    if (ROOM.form) box.appendChild(roomForm());

    box.appendChild(roomChips());

    var bar = el('div', 'rbar');
    var s1 = el('button', 'rchip' + (ROOM.sortNew ? ' on' : ''), 'الأحدث');
    s1.type = 'button';
    s1.id = 'sortNew';
    s1.addEventListener('click', function () { ROOM.sortNew = true; roomsRender(); });
    var s2 = el('button', 'rchip' + (ROOM.sortNew ? '' : ' on'), 'الكل');
    s2.type = 'button';
    s2.id = 'sortAll';
    s2.addEventListener('click', function () { ROOM.sortNew = false; roomsRender(); });
    var s3 = el('button', 'rchip' + (ROOM.onlyFree ? ' on' : ''), 'المتاحة فقط');
    s3.type = 'button';
    s3.id = 'onlyFree';
    s3.addEventListener('click', function () { ROOM.onlyFree = !ROOM.onlyFree; roomsRender(); });
    bar.appendChild(s1); bar.appendChild(s2); bar.appendChild(s3);
    box.appendChild(bar);

    var list = ROOM.list.filter(function (r) {
      if (ROOM.lang && roomLangPrimary(r.language) !== ROOM.lang) return false;
      if (ROOM.onlyFree && (r.members || 0) >= r.capacity) return false;
      return true;
    });
    if (!ROOM.sortNew) {
      list = list.slice().sort(function (a, b) {
        var la = roomLangPrimary(a.language), lb = roomLangPrimary(b.language);
        if (la !== lb) return la < lb ? -1 : 1;
        return Date.parse(b.created_at) - Date.parse(a.created_at);
      });
    }
    if (!list.length) {
      box.appendChild(roomNote(ROOM.list.length ? 'مفيش غرف بالفلتر ده.' : 'مفيش غرف مفتوحة دلوقتي. اعمل غرفة وابدأ الكلام.'));
      return;
    }
    var grid = el('div', 'rgrid');
    grid.id = 'roomGrid';
    list.forEach(function (r) { grid.appendChild(roomCard(r)); });
    box.appendChild(grid);
  }

  function roomGoneLabel(since) {
    var left = 5 * 60000 - (Date.now() - Date.parse(since || 0));
    if (!(left > 0)) return 'هتتشال دلوقتي';
    var mins = Math.ceil(left / 60000);
    return 'فاضية · هتتشال بعد ' + mins + ' دقايق لو محدش دخل';
  }

  function roomLangDisplay(v) {
    var raw = (v || '').trim();
    if (!raw) return 'أخرى';
    var parts = raw.split(/\s*[·,|]\s*|\s+\+\s+/).filter(Boolean);
    if (!parts.length) return 'أخرى';
    if (parts.length === 1) return parts[0];
    return parts[0] + ' + ' + parts[1];
  }

  function roomLangIcon(v) {
    var s0 = roomLangPrimary(v) || 'أ';
    return s0.trim().charAt(0).toUpperCase();
  }

  function roomLangPrimary(v) {
    var raw = (v || '').trim();
    if (!raw) return 'أخرى';
    var parts = raw.split(/\s*[·,|]\s*|\s+\+\s+/).filter(Boolean);
    return parts[0] || 'أخرى';
  }

  var JOIN_REQ = {};

  function roomCard(r) {
    var card = el('div', 'rcard');
    card.setAttribute('data-room', String(r.id));
    var top = el('div', 'rctop');
    top.appendChild(el('div', 'rclangico', roomLangIcon(r.language)));
    var lang = el('div', 'rclang');
    lang.appendChild(el('span', 'rclangname', roomLangDisplay(r.language)));
    lang.appendChild(el('span', 'rclevel', roomLevelLabel(r.level)));
    lang.appendChild(el('span', r.kind === 'voice' ? 'rckind' : 'rckind off', r.kind === 'voice' ? '· ' + rrTr('صوتية') : '· ' + rrTr('نصية')));
    top.appendChild(lang);
    if (state.session && r.owner_id === state.session.user.id) {
      var gear = el('button', 'rcgear', '⚙');
      gear.type = 'button';
      gear.setAttribute('data-gear', String(r.id));
      gear.title = 'إعدادات الغرفة';
      gear.addEventListener('click', function (e) {
        e.stopPropagation();
        ROOM.menu = ROOM.menu === r.id ? null : r.id;
        roomsRender();
      });
      top.appendChild(gear);
    }
    card.appendChild(top);
    if (roomName(r)) card.appendChild(el('div', 'rctopic', roomName(r)));

    var seats = el('div', 'rcseats');
    var cap = Math.min(Math.max(Number(r.capacity) || 4, 2), 6);
    var mem = (ROOM.members[r.id] || []).slice(0, cap);
    mem.forEach(function (m) {
      var t = el('div', 'rcseat');
      t.title = m.display_name || '';
      t.appendChild(socAvatar(m.avatar_url, m.display_name, false, m.user_id));
      var c = el('div', 'rcpc');
      c.appendChild(document.createTextNode('♥ ' + String(m.followers || 0)));
      t.appendChild(c);
      seats.appendChild(t);
    });
    for (var i = mem.length; i < cap; i++) {
      var e2 = el('div', 'rcseat');
      e2.appendChild(el('div', 'rcpe'));
      seats.appendChild(e2);
    }
    card.appendChild(seats);

    if (!(r.members || 0) && !r.keep_alive) {
      card.appendChild(el('div', 'rcempty', r.empty_since ? roomGoneLabel(r.empty_since) : 'فاضية'));
    }

    var full = (r.members || 0) >= r.capacity;
    var isAdm = !!(state.me && state.me.is_admin);
    if (full && !ROOM.mine[r.id] && !isAdm) {
      var fu = el('div', 'rcfull');
      fu.appendChild(el('span', null, '🔒'));
      fu.appendChild(el('span', null, 'الغرفة مليانة'));
      card.appendChild(fu);
      var pend = JOIN_REQ[r.id];
      var rq = el('button', 'rcask' + (pend ? ' on' : ''), pend === 'pending' ? 'طلبك مبعوت · مستني الموافقة' : (pend === 'declined' ? 'الطلب اترفض مؤخرًا' : 'اطلب الانضمام'));
      rq.type = 'button';
      rq.setAttribute('data-ask', String(r.id));
      if (pend === 'pending' || pend === 'declined') rq.disabled = true;
      rq.addEventListener('click', async function () {
        if (!state.session) { setStatus(q('#roomStatus'), 'ادخل بحسابك الأول.', 'no'); return; }
        rq.disabled = true;
        var res = await sb.rpc('join_request', { p_room: r.id });
        if (res.error) {
          var m = res.error.message || '';
          if (/declined_recently/.test(m)) { JOIN_REQ[r.id] = 'declined'; modFlash('الطلب اترفض قريب. جرّب تاني بعد شوية.'); }
          else if (/room_not_full/.test(m)) { modFlash('الغرفة فيها مكان، تقدر تدخل على طول.'); roomsLoad(); return; }
          else modFlash(m);
          roomsRender();
          return;
        }
        JOIN_REQ[r.id] = 'pending';
        modFlash('طلبك راح لصاحب الغرفة.');
        roomsRender();
      });
      card.appendChild(rq);
    } else {
      var jbLabel = r.kind === 'voice' ? (ROOM.mine[r.id] ? 'ادخل الغرفة' : 'انضم واتكلم') : (ROOM.mine[r.id] ? 'ادخل الشات' : 'انضم للشات');
      var jb = el('button', 'rcjoin');
      jb.appendChild(el('span', null, r.kind === 'voice' ? '☎' : '💬'));
      jb.appendChild(el('span', null, jbLabel));
      jb.type = 'button';
      jb.setAttribute('data-join', String(r.id));
      jb.addEventListener('click', function () {
        if (!state.session) { setStatus(q('#roomStatus'), 'ادخل بحسابك الأول.', 'no'); return; }
        if (!ROOM.mine[r.id] && (r.members || 0) >= r.capacity) { jb.disabled = true; jb.textContent = 'الغرفة مليانة'; return; }
        openRoomTab(r.id);
      });
      card.appendChild(jb);
    }

    if (ROOM.menu === r.id) {
      var menu = el('div', 'rcmenu');
      var cl = el('button', 'btn-s', 'اقفل الغرفة');
      cl.type = 'button';
      cl.setAttribute('data-close', String(r.id));
      cl.addEventListener('click', async function () { cl.disabled = true; await roomClose(r.id); });
      var cx = el('button', 'btn-s', 'إلغاء');
      cx.type = 'button';
      cx.addEventListener('click', function () { ROOM.menu = null; roomsRender(); });
      menu.appendChild(cl); menu.appendChild(cx);
      card.appendChild(menu);
    }
    return card;
  }

  async function roomSetKind(id, kind) {
    if (!state.session) return;
    var r = await sb.from('rooms').update({ kind: kind }).eq('id', id).eq('owner_id', state.session.user.id);
    if (r.error) {
      var act0 = document.getElementById('rrActions');
      if (act0) act0.appendChild(el('div', 'verr', 'مش قادر أغيّر نوع الغرفة: ' + r.error.message));
      return;
    }
    await roomsLoad();
    if (ROOM.open === id) { vMaybeStart(); roomPageRender(); }
  }

  async function roomClose(id) {
    ROOM.menu = null;
    if (!state.session) return;
    await sb.from('rooms').update({ closed_at: new Date().toISOString() }).eq('id', id).eq('owner_id', state.session.user.id);
    await roomsLoad();
  }

  async function roomEnter(id) {
    if (!state.session) return { error: 'ادخل بحسابك الأول' };
    var uid = state.session.user.id;
    if (!ROOM.mine[id]) {
      var ins = await sb.from('room_members').insert({ room_id: id, user_id: uid });
      if (ins.error) {
        if (/duplicate key/i.test(ins.error.message)) { ROOM.mine[id] = true; }
        else {
          await roomsLoad();
          return { error: 'الغرفة مليانة' };
        }
      }
      ROOM.mine[id] = true;
    }
    ROOM.open = id;
    ROOM.msgs = [];
    await roomMsgs(id);
    roomSubscribe();
    return {};
  }

  async function roomMsgs(id) {
    var r = await sb.from('room_messages')
      .select('id,room_id,user_id,body,created_at')
      .eq('room_id', id)
      .order('created_at', { ascending: true })
      .limit(200);
    ROOM.msgs = (r.data || []);
    var ids = {};
    ROOM.msgs.forEach(function (m) { ids[m.user_id] = true; });
    var mm = await sb.from('room_members').select('user_id').eq('room_id', id);
    ((mm.data) || []).forEach(function (x) { ids[x.user_id] = true; });
    var keys = Object.keys(ids).filter(function (k) { return !ROOM.names[k]; });
    if (keys.length) {
      var p = await sb.from('profiles_public').select('id,display_name,avatar_url').in('id', keys);
      ((p.data) || []).forEach(function (x) { ROOM.names[x.id] = x; });
    }
    roomsRender();
  }

  function roomFillNames() {
    var miss = {};
    ROOM.msgs.forEach(function (m) { if (!ROOM.names[m.user_id] && !ROOM.pending[m.user_id]) miss[m.user_id] = true; });
    var keys = Object.keys(miss);
    if (!keys.length) return;
    keys.forEach(function (k) { ROOM.pending[k] = true; });
    sb.from('profiles_public').select('id,display_name,avatar_url').in('id', keys).then(function (p) {
      ((p.data) || []).forEach(function (x) { ROOM.names[x.id] = x; });
      keys.forEach(function (k) { delete ROOM.pending[k]; });
      roomsRender();
    });
  }

  var MOD_WORDS = {
    2: ['هقتلك', 'اقتلك', 'أقتلك', 'هذبحك', 'شرموط', 'شرموطة', 'عاهر', 'عاهرة', 'سكس', 'نيك', 'طيز', 'زبي', 'كسي', 'بورن',
        'kill you', 'fuck you', 'bitch', 'whore', 'nigger', 'faggot', 'porn', 'porno', 'nudes', 'onlyfans', 'xxx'],
    1: ['غبي', 'حمار', 'تافه', 'زفت', 'كلب', 'حقير', 'خرا', 'زبالة', 'stupid', 'idiot', 'dumb', 'moron', 'loser']
  };

  function modTokens(t) {
    return String(t || '').toLowerCase().split(/[^\u0621-\u064Aa-z0-9]+/).filter(Boolean);
  }

  var MOD_DB = { s1: null, s2: null, long: null, ready: false, count: 0, ver: 0 };

  function modNorm(t) {
    var s = String(t || '').toLowerCase();
    try { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e0) {}
    s = s.replace(/[\u064B-\u0652\u0640\u0670]/g, '');
    s = s.replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ئ/g, 'ي').replace(/ؤ/g, 'و').replace(/ة/g, 'ه');
    s = s.replace(/3/g, 'ع').replace(/7/g, 'ح').replace(/5/g, 'خ').replace(/2/g, 'ء').replace(/4/g, 'ش')
         .replace(/6/g, 'ط').replace(/8/g, 'ق').replace(/9/g, 'ص').replace(/0/g, 'و');
    s = s.replace(/ß/g, 'ss');
    s = s.replace(/[^\u0621-\u064aa-z]+/g, ' ');
    s = s.replace(/(.)\1{2,}/g, '$1');
    return s;
  }

  async function modLoadDb() {
    if (MOD_DB.ready) return MOD_DB;
    MOD_DB.ready = true;
    try {
      var v = (window.DG_BUILD || '1');
      var r = await fetch('badwords.json?v=' + v, { cache: 'force-cache' });
      if (!r.ok) return MOD_DB;
      var d = await r.json();
      var s1 = {}, s2 = {}, lng = {};
      (d.entries || []).forEach(function (e) {
        var w = e && e[0]; if (!w) return;
        if ((e[2] || 1) >= 2) s2[w] = 1; else s1[w] = 1;
        if (String(w).length >= 5) lng[w] = 1;
      });
      (d.allow || []).forEach(function (w) { delete s1[w]; delete s2[w]; delete lng[w]; });
      MOD_DB.s1 = s1; MOD_DB.s2 = s2; MOD_DB.long = Object.keys(lng);
      MOD_DB.count = Object.keys(s1).length + Object.keys(s2).length;
      MOD_DB.ver = d.v || 0;
    } catch (e) {}
    return MOD_DB;
  }

  function modLook(tok) {
    if (!MOD_DB.s1) return 0;
    var cands = [tok];
    var c = tok.replace(/(.)\1+/g, '$1');
    if (c !== tok) cands.push(c);
    var bare = tok.replace(/^[وبف]?ال/, '');
    if (bare !== tok && bare.length >= 2) { cands.push(bare); cands.push(bare.replace(/(.)\1+/g, '$1')); }
    for (var i = 0; i < cands.length; i++) {
      if (MOD_DB.s2[cands[i]]) return 2;
      if (MOD_DB.s1[cands[i]]) return 1;
    }
    return 0;
  }

  function modScan(text) {
    var raw = String(text || '');
    var low = raw.toLowerCase();
    var norm = modNorm(raw);
    var toks = norm.split(' ').filter(Boolean);
    var i, w, sv;
    for (i = 0; i < toks.length; i++) {
      sv = modLook(toks[i]);
      if (sv) return { sev: sv, word: toks[i] };
    }
    var run = 0, best = 0;
    for (i = 0; i < toks.length; i++) {
      if (toks[i].length === 1) { run++; if (run > best) best = run; } else run = 0;
    }
    if (best >= 3 && MOD_DB.s1) {
      var sq = toks.join('');
      if (MOD_DB.s2[sq]) return { sev: 2, word: sq };
      if (MOD_DB.s1[sq]) return { sev: 1, word: sq };
    }
    for (i = 0; i < MOD_WORDS[2].length; i++) {
      w = MOD_WORDS[2][i];
      if (w.indexOf(' ') >= 0 ? low.indexOf(w) >= 0 : toks.indexOf(modNorm(w)) >= 0) return { sev: 2, word: w };
    }
    for (i = 0; i < MOD_WORDS[1].length; i++) {
      w = MOD_WORDS[1][i];
      if (w.indexOf(' ') >= 0 ? low.indexOf(w) >= 0 : toks.indexOf(modNorm(w)) >= 0) return { sev: 1, word: w };
    }
    return { sev: 0, word: '' };
  }

  var RINGS = [];
  var HERO = { info: {} };

  async function ringsLoad() {
    if (RINGS.length) return RINGS;
    try {
      var r = await fetch('decos.json?v=' + (window.DG_BUILD || '1'));
      var d = await r.json();
      RINGS = Array.isArray(d) ? d : ((d && d.rings) || []);
    } catch (e) { RINGS = []; }
    return RINGS;
  }

  function heroInfo(id) {
    var h = (id && HERO.info[String(id)]) || null;
    if (id && ADM.has(String(id))) {
      var r2 = (h && h.ring) || (state.me && String(state.me.id) === String(id) && state.me.hero_ring) || '';
      return { until: null, ring: r2, hero: true, supporter: true, admin: true };
    }
    return h;
  }

  function heroNote(rows) {
    (rows || []).forEach(function (p) {
      if (!p || !p.id) return;
      HERO.info[String(p.id)] = { until: p.hero_until || null, ring: p.hero_ring || '', hero: !!p.is_hero, supporter: !!p.supporter };
    });
  }

  function heroMine() {
    var me = state.me;
    if (!me) return null;
    if (ADM.has(String(me.id))) {
      return { until: null, ring: (HERO.info[String(me.id)] || {}).ring || me.hero_ring || '', hero: true, supporter: true, admin: true };
    }
    var h = heroInfo(me.id);
    if (!h) {
      h = { until: me.hero_until || null, ring: me.hero_ring || '', hero: !!(me.hero_until && new Date(me.hero_until) > new Date()), supporter: !!me.supporter };
      HERO.info[String(me.id)] = h;
    }
    return h;
  }

  var DECO_CATS = [
    { id: 'boys', name: 'أولاد' },
    { id: 'girls', name: 'بنات' },
    { id: 'moms', name: 'أمهات' },
    { id: 'heroes', name: 'أبطال' },
    { id: 'rings', name: 'حلقات' }
  ];
  var DECO_UI = { cat: 'boys' };
  var RING_ALIAS = { silver: 'ring-metal', gold: 'ring-metal', sunset: 'ring-flame', neon: 'ring-crystal', royal: 'ring-crystal', emerald: 'ring-crystal', metal: 'ring-metal', flame: 'ring-flame', crystal: 'ring-crystal', arcs: 'ring-crystal', stars: 'star-silver' };

  function ringTint(id) {
    var k = RING_ALIAS[id] || id;
    for (var i = 0; i < RINGS.length; i++) if (RINGS[i].id === k) return RINGS[i];
    return RINGS[0] || null;
  }

  var RING_SEQ = 0;
  function decoDefs(k, t) {
    return '<defs>' +
      '<linearGradient id="' + k + 'm" x1="0" y1="0" x2="1" y2="1">' +
        '<stop offset="0" stop-color="' + t.c1 + '"/>' +
        '<stop offset=".34" stop-color="' + t.c2 + '"/>' +
        '<stop offset=".5" stop-color="#ffffff"/>' +
        '<stop offset=".7" stop-color="' + t.c2 + '"/>' +
        '<stop offset="1" stop-color="' + t.c1 + '"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + k + 'v" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="#ffffff"/>' +
        '<stop offset="1" stop-color="' + t.c2 + '"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + k + 'f" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="' + t.c1 + '"/>' +
        '<stop offset=".6" stop-color="' + t.c2 + '"/>' +
        '<stop offset="1" stop-color="#ffffff"/>' +
      '</linearGradient>' +
      '<filter id="' + k + 'b" x="-50%" y="-50%" width="200%" height="200%">' +
        '<feGaussianBlur stdDeviation="2.6"/>' +
      '</filter>' +
    '</defs>';
  }

  function decoFrame(k, t) {
    var r = '<g class="decoGlow"><rect x="2" y="2" width="96" height="96" rx="26" fill="none" stroke="' + t.c2 + '" stroke-width="6" filter="url(#' + k + 'b)" opacity=".8"/></g>';
    r += '<rect x="2" y="2" width="96" height="96" rx="26" fill="none" stroke="url(#' + k + 'm)" stroke-width="3.4"/>';
    r += '<rect class="decoShine" x="2" y="2" width="96" height="96" rx="26" fill="none" stroke="#ffffff" stroke-width="3.4" stroke-dasharray="15 85" pathLength="100" opacity=".95"/>';
    return r;
  }

  function decoTop(k, t) {
    var g = function (s) { return '<g class="decoTop">' + s + '</g>'; };
    if (t.type === 'ears') {
      return g('<path d="M10 0 L19 -23 L35 -3 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.4"/>' +
        '<path d="M16 -4 L21 -16 L29 -5 Z" fill="#ff9ec4"/>' +
        '<path d="M90 0 L81 -23 L65 -3 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.4"/>' +
        '<path d="M84 -4 L79 -16 L71 -5 Z" fill="#ff9ec4"/>');
    }
    if (t.type === 'crown') {
      return g('<path d="M24 -4 L31 -21 L41 -9 L50 -25 L59 -9 L69 -21 L76 -4 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.6"/>' +
        '<circle cx="31" cy="-14" r="2.6" fill="#ffffff"/><circle cx="50" cy="-18" r="3" fill="#ffffff"/><circle cx="69" cy="-14" r="2.6" fill="#ffffff"/>');
    }
    if (t.type === 'cap') {
      return g('<path d="M6 0 Q50 -26 94 0 Q50 -13 6 0 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.4"/>' +
        '<circle cx="50" cy="-12" r="5.5" fill="url(#' + k + 'v)" stroke="#ffffff" stroke-width="1.2"/>');
    }
    if (t.type === 'mask') {
      return g('<path d="M4 2 Q16 -18 36 -8 Q22 2 4 2 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.2"/>' +
        '<path d="M96 2 Q84 -18 64 -8 Q78 2 96 2 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.2"/>');
    }
    if (t.type === 'flower') {
      var petals = '';
      for (var i = 0; i < 6; i++) {
        var a = 60 * i;
        petals += '<ellipse cx="50" cy="-19" rx="4.4" ry="7" fill="url(#' + k + 'v)" transform="rotate(' + a + ' 50 -12)"/>';
      }
      return g(petals + '<circle cx="50" cy="-12" r="4" fill="' + t.c2 + '" stroke="#ffffff" stroke-width="1.1"/>');
    }
    if (t.type === 'heart') {
      return g('<path d="M50 -22 c-9 -11 -26 -2 -13 13 l13 13 l13 -13 c13 -15 -4 -24 -13 -13 z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.6"/>');
    }
    if (t.type === 'ribbon') {
      return g('<path d="M50 -8 L28 -22 L28 -2 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.3"/>' +
        '<path d="M50 -8 L72 -22 L72 -2 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.3"/>' +
        '<circle cx="50" cy="-8" r="5" fill="url(#' + k + 'v)" stroke="#ffffff" stroke-width="1.2"/>');
    }
    if (t.type === 'shield') {
      return g('<path d="M50 -24 L72 -15 L67 4 L50 13 L33 4 L28 -15 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1.8"/>' +
        '<path d="M50 -14 l3.4 7.6 l8 1 l-6 5.6 l1.8 8 l-7.2 -4.2 l-7.2 4.2 l1.8 -8 l-6 -5.6 l8 -1 z" fill="#ffffff" opacity=".92"/>');
    }
    if (t.type === 'bolt') {
      return g('<path d="M40 -22 L56 -22 L47 -8 L60 -8 L40 12 L47 -3 L34 -3 Z" fill="url(#' + k + 'v)" stroke="' + t.c1 + '" stroke-width="1.2"/>');
    }
    return g('<path d="M50 -24 l4.6 12.4 l12.4 4.6 l-12.4 4.6 l-4.6 12.4 l-4.6 -12.4 l-12.4 -4.6 l12.4 -4.6 z" fill="url(#' + k + 'v)" stroke="#ffffff" stroke-width="1.2"/>');
  }

  function decoShape(k, t) {
    if (t.type === 'heart') return '<path d="M0 -3 c-6 -8 -17 -1 -8 9 l8 9 l8 -9 c9 -10 -2 -17 -8 -9 z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1"/>';
    if (t.type === 'bolt') return '<path d="M3 -13 L12 -13 L5 -2 L13 -2 L-1 13 L3 1 L-5 1 Z" fill="url(#' + k + 'v)" stroke="#ffffff" stroke-width=".8"/>';
    if (t.type === 'flower' || t.type === 'ears' || t.type === 'ribbon') return '<path d="M0 -2 C-11 -9 -15 3 0 13 C15 3 11 -9 0 -2 Z" fill="url(#' + k + 'v)" stroke="#ffffff" stroke-width=".9"/>';
    if (t.type === 'shield' || t.type === 'cap' || t.type === 'crown' || t.type === 'mask') return '<path d="M0 -13 L7 -1 L0 12 L-7 -1 Z" fill="url(#' + k + 'm)" stroke="#ffffff" stroke-width="1"/>';
    return '<path d="M0 -13 l3.2 9.8 l9.8 3.2 l-9.8 3.2 l-3.2 9.8 l-3.2 -9.8 l-9.8 -3.2 l9.8 -3.2 z" fill="url(#' + k + 'v)" stroke="#ffffff" stroke-width=".9"/>';
  }

  function decoCorners(k, t) {
    var pos = [[3, 3, 0], [97, 3, 90], [97, 97, 180], [3, 97, 270]];
    var out = '';
    for (var i = 0; i < pos.length; i++) {
      out += '<g transform="translate(' + pos[i][0] + ',' + pos[i][1] + ') rotate(' + pos[i][2] + ')">' +
        '<g class="decoTw" style="animation-delay:-' + (i * 0.42).toFixed(2) + 's">' + decoShape(k, t) + '</g></g>';
    }
    return out;
  }

  function ringBody(t, k) {
    var i, a, out = '';
    if (t.type === 'flame') {
      out += '<g class="decoGlow"><circle cx="50" cy="50" r="45" fill="none" stroke="' + t.c2 + '" stroke-width="7" opacity=".4" filter="url(#' + k + 'b)"/></g>';
      out += '<g class="rgSpinSlow">';
      for (i = 0; i < 14; i++) {
        a = (360 / 14) * i;
        out += '<g transform="rotate(' + a + ' 50 50)"><g class="rgFlick" style="animation-delay:-' + (i * 0.11).toFixed(2) + 's">' +
          '<path d="M50 2 C55 9 53.5 13 50 17 C46.5 13 45 9 50 2 Z" fill="url(#' + k + 'f)" opacity=".95"/></g></g>';
      }
      out += '</g>';
      return out;
    }
    if (t.type === 'dash') {
      out += '<g class="decoGlow"><circle cx="50" cy="50" r="45" fill="none" stroke="' + t.c2 + '" stroke-width="6" opacity=".35" filter="url(#' + k + 'b)"/></g>';
      out += '<g class="rgSpin" style="animation-duration:4s"><circle cx="50" cy="50" r="45" fill="none" stroke="' + t.c1 + '" stroke-width="3" stroke-dasharray="9 6" pathLength="100"/></g>';
      out += '<circle cx="50" cy="50" r="45" fill="none" stroke="' + t.c1 + '" stroke-width="1" opacity=".3"/>';
      return out;
    }
    if (t.type === 'seg') {
      out += '<g class="decoGlow"><circle cx="50" cy="50" r="45" fill="none" stroke="' + t.c2 + '" stroke-width="6" opacity=".4" filter="url(#' + k + 'b)"/></g>';
      out += '<g class="rgSpin"><circle cx="50" cy="50" r="45" fill="none" stroke="url(#' + k + 'm)" stroke-width="4" stroke-linecap="round" stroke-dasharray="14 9" pathLength="100"/></g>';
      out += '<g class="rgSpinRev"><circle cx="50" cy="50" r="37" fill="none" stroke="' + t.c2 + '" stroke-width="2" stroke-linecap="round" stroke-dasharray="7 16" pathLength="100" opacity=".9"/></g>';
      return out;
    }
    if (t.type === 'crystal') {
      out += '<g class="decoGlow"><circle cx="50" cy="50" r="45" fill="none" stroke="' + t.c2 + '" stroke-width="5" opacity=".4" filter="url(#' + k + 'b)"/></g>';
      out += '<g class="rgSpinSlow">';
      for (i = 0; i < 8; i++) {
        a = (360 / 8) * i;
        out += '<g transform="rotate(' + a + ' 50 50)"><path d="M50 1.5 L56.5 11 L50 22 L43.5 11 Z" fill="url(#' + k + 'f)" opacity=".92"/></g>';
      }
      out += '</g>';
      out += '<circle cx="50" cy="50" r="45" fill="none" stroke="' + t.c2 + '" stroke-width="1.2" opacity=".5"/>';
      return out;
    }
    out += '<g class="decoGlow"><circle cx="50" cy="50" r="45" fill="none" stroke="' + t.c2 + '" stroke-width="4.2" filter="url(#' + k + 'b)"/></g>';
    out += '<circle cx="50" cy="50" r="45" fill="none" stroke="url(#' + k + 'm)" stroke-width="2.8"/>';
    out += '<g class="rgArc"><path d="M50 5 A45 45 0 0 1 79 17.5" fill="none" stroke="#ffffff" stroke-width="2.8" stroke-linecap="round" filter="url(#' + k + 'b)"/></g>';
    return out;
  }

  function buildDecoSvg(t, hero) {
    if (!t) return null;
    RING_SEQ++;
    var k = 'dg' + RING_SEQ;
    var ns = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '-22 -22 144 144');
    svg.setAttribute('class', 'decoSvg' + (hero ? ' decoBig' : ''));
    svg.setAttribute('aria-hidden', 'true');
    var body = decoDefs(k, t);
    if (t.cat === 'rings') {
      body += '<g transform="translate(50 50) scale(1.02) translate(-50 -50)">' + ringBody(t, k) + '</g>';
    } else {
      body += decoFrame(k, t) + decoTop(k, t) + decoCorners(k, t);
    }
    svg.innerHTML = body;
    return svg;
  }

  function buildRingSvg(t, hero) { return buildDecoSvg(t, hero); }
  function paintHeroRing(elm, uid, ringsOnly) {
    if (!elm || !uid) return;
    elm.setAttribute('data-hero-uid', String(uid));
    var h = heroInfo(uid);
    if (!h && state.me && String(state.me.id) === String(uid)) {
      h = {
        until: state.me.hero_until || null,
        ring: state.me.hero_ring || '',
        hero: !!(state.me.is_admin || (state.me.hero_until && new Date(state.me.hero_until) > new Date())),
        supporter: !!state.me.supporter,
        admin: !!state.me.is_admin
      };
    }
    var old = elm.querySelector('.decoSvg');
    if (!h || !h.hero || !h.ring) {
      if (old && old.parentNode) old.parentNode.removeChild(old);
      elm.classList.remove('heroring'); elm.classList.remove('decod');
      return;
    }
    if (!RINGS.length) { try { ringsLoad().then(function () { repaintRings(); }); } catch (e0) {} return; }
    var dsel = ringTint(h.ring);
    if (ringsOnly && (!dsel || dsel.cat !== 'rings')) {
      if (old && old.parentNode) old.parentNode.removeChild(old);
      elm.classList.remove('heroring'); elm.classList.remove('decod');
      return;
    }
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var svg = buildDecoSvg(ringTint(h.ring), true);
    if (!svg) return;
    elm.classList.add('heroring');
    elm.classList.add('decod');
    elm.classList.remove('admring');
    elm.appendChild(svg);
  }

  function paintProfileDeco(tries) {
    var av = document.getElementById('pbAv');
    if (!av || !state.me) { if (tries > 0) setTimeout(function () { paintProfileDeco(tries - 1); }, 500); return; }
    if (!RINGS.length) { try { ringsLoad(); } catch (e3) {} }
    paintHeroRing(av, state.me.id, true);
    var want = (state.me.hero_ring || '').trim();
    if (want && !av.querySelector('.decoSvg') && tries > 0) setTimeout(function () { paintProfileDeco(tries - 1); }, 500);
  }

  function repaintRings() {
    var els = document.querySelectorAll('[data-hero-uid]');
    for (var i = 0; i < els.length; i++) paintHeroRing(els[i], els[i].getAttribute('data-hero-uid'));
  }

  function heroPanel() {
    var old = document.getElementById('heroPanel');
    if (old && old.parentElement) old.parentElement.removeChild(old);
    var ov = el('div'); ov.id = 'heroPanel';
    var bx = el('div', 'adbox');
    var me = state.me || {};
    var h = heroMine() || {};
    var en = pbEn();
    bx.appendChild(el('div', 'adt', en ? 'Hero' : 'هيرو'));
    bx.appendChild(el('div', 'adp', h.admin
      ? (en ? 'Admin: permanent hero' : 'أدمن: هيرو دائم على الموقع.')
      : (h.hero
        ? ((en ? 'You are a hero until ' : 'انت هيرو لحد ') + new Date(h.until).toLocaleDateString('ar-EG'))
        : (en ? 'You are not a hero yet.' : 'انت مش هيرو دلوقتي.'))));
    if (h.hero) {
      var gal = el('div', 'decoGal');
      var noneSw = el('button', 'decoSw decoNone' + (!h.ring ? ' on' : ''));
      noneSw.type = 'button';
      noneSw.title = 'بدون إطار';
      noneSw.textContent = 'بدون';
      noneSw.addEventListener('click', async function () {
        var r = await sb.rpc('hero_set_ring', { p_ring: '' });
        if (r && !r.error) { h.ring = ''; HERO.info[String(me.id)] = h; if (state.me) state.me.hero_ring = ''; heroPanel(); try { pbPaint(); } catch (e) {} try { repaintRings(); } catch (e2) {} }
        else if (r && r.error) modFlash(r.error.message);
      });
      gal.appendChild(noneSw);
      (RINGS.length ? RINGS : []).forEach(function (dg) {
        var sw = el('button', 'decoSw' + (dg.id === h.ring ? ' on' : ''));
        sw.type = 'button';
        sw.title = dg.name;
        var swsvg = buildDecoSvg(dg, false);
        if (swsvg) sw.appendChild(swsvg);
        sw.addEventListener('click', async function () {
          var r = await sb.rpc('hero_set_ring', { p_ring: dg.id });
          if (r && !r.error) { h.ring = dg.id; HERO.info[String(me.id)] = h; if (state.me) state.me.hero_ring = dg.id; heroPanel(); try { pbPaint(); } catch (e) {} try { repaintRings(); } catch (e2) {} }
          else if (r && r.error) modFlash(r.error.message);
        });
        gal.appendChild(sw);
      });
      bx.appendChild(gal);
    }
    if (me.is_admin) {
      var row = el('div', 'heroRow');
      var inp = document.createElement('input');
      inp.id = 'heroId';
      inp.placeholder = en ? 'Account ID to gift' : 'ID الحساب اللي تهديه';
      row.appendChild(inp);
      var b1 = el('button', 'btn', en ? 'Gift 30 days' : 'اهديه 30 يوم');
      b1.type = 'button';
      b1.addEventListener('click', async function () {
        var id = (inp.value || '').trim();
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) { modFlash(en ? 'That is not an account ID' : 'ده مش ID حساب'); return; }
        var r = await sb.rpc('hero_grant', { p_user: id, p_days: 30 });
        modFlash(r && r.error ? r.error.message : (en ? 'Hero granted for 30 days' : 'الهيرو اتفعّل 30 يوم'));
      });
      row.appendChild(b1);
      bx.appendChild(row);
      var b2 = el('button', 'btn primary', en ? 'Make me a hero for 30 days' : 'فعّل لي هيرو 30 يوم');
      b2.type = 'button';
      b2.addEventListener('click', async function () {
        b2.disabled = true;
        var r = await sb.rpc('hero_grant', { p_user: me.id, p_days: 30 });
        if (r && r.error) { b2.disabled = false; modFlash(r.error.message); return; }
        try { await loadMe(); } catch (e) {}
        var until = (state.me && state.me.hero_until) || null;
        var ring = (state.me && state.me.hero_ring) || '';
        HERO.info[String(me.id)] = { until: until, ring: ring, hero: true, supporter: !!(state.me && state.me.supporter) };
        if (state.me) { state.me.hero_until = until || new Date(Date.now() + 2592000000).toISOString(); }
        if (ov.parentElement) ov.parentElement.removeChild(ov);
        modFlash(en ? 'Hero activated for 30 days' : 'الهيرو اتفعّل 30 يوم');
        try { pbPaint(); } catch (e) {}
        try { repaintRings(); } catch (e2) {}
        try { paintProfileDeco(25); } catch (e3) {}
      });
      bx.appendChild(b2);
    } else {
      bx.appendChild(el('div', 'pnote', en ? 'Payment is not live yet. An admin activates hero for now.' : 'الدفع لسه مش متاح. الأدمن بيفعّل الهيرو دلوقتي.'));
    }
    var close = el('button', 'btn', en ? 'Close' : 'تمام');
    close.type = 'button';
    close.addEventListener('click', function () { if (ov.parentElement) ov.parentElement.removeChild(ov); });
    bx.appendChild(close);
    ov.appendChild(bx);
    document.body.appendChild(ov);
  }

  function modOverlay(id, title, body, actions) {
    var old = document.getElementById(id);
    if (old && old.parentElement) old.parentElement.removeChild(old);
    var ov = el('div'); ov.id = id;
    var bx = el('div', 'adbox');
    bx.appendChild(el('div', 'adt', title));
    bx.appendChild(el('div', 'adp', body));
    var row = el('div', 'adacts');
    (actions || []).forEach(function (a) {
      var b = el('button', a.pri ? 'btn primary' : 'btn', a.label);
      b.type = 'button';
      b.addEventListener('click', function () {
        if (ov.parentElement) ov.parentElement.removeChild(ov);
        if (a.fn) a.fn();
      });
      row.appendChild(b);
    });
    bx.appendChild(row);
    ov.appendChild(bx);
    document.body.appendChild(ov);
    return ov;
  }

  function modNotice(act, sev) {
    var en = pbEn();
    var t = act === 'ban' ? (en ? 'Banned' : 'اتمنعت') : act === 'timeout' ? (en ? 'Timed out' : 'وقف مؤقت') : (en ? 'Warning' : 'تحذير');
    var b;
    if (act === 'ban') b = en ? 'This post broke the rules, so it was removed and posting is paused.' : 'الرسالة دي خالفت القواعد فاتشالت، واتمنعت من الكتابة مؤقتًا.';
    else if (act === 'timeout') b = en ? 'This message broke the rules again. Posting is paused for a short while.' : 'الرسالة دي خالفت القواعد تاني، فالكتابة اتوقفت مؤقتًا شوية.';
    else b = en ? 'This message contains words that are not allowed here. Repeat it and posting gets paused.' : 'الرسالة دي فيها كلام ممنوع هنا. لو اتكررت، الكتابة هتتوقف مؤقتًا.';
    modOverlay('modNote', t, b, [{ label: en ? 'OK' : 'تمام', pri: true }]);
  }

  async function modAfterSend(text, roomId, msgId) {
    if (!sb || !state.session) return;
    if (state.me && state.me.is_admin) return;
    var sc = modScan(text);
    if (!sc.sev) return;
    try {
      var r = await sb.rpc('mod_strike', {
        p_room: roomId || null,
        p_msg: msgId || null,
        p_sev: sc.sev,
        p_reason: sc.sev >= 2 ? 'كلام ممنوع (تحريض أو إهانة قوية)' : 'إهانة',
        p_snippet: String(text || '').slice(0, 300)
      });
      if (r && r.error) return;
      var act = (r && r.data) || 'warn';
      if (act === 'ban') {
        if (roomId && msgId) {
          ROOM.msgs = ROOM.msgs.filter(function (x) { return String(x.id) !== String(msgId); });
          try { rrChatRebuild(); } catch (e1) {}
        } else if (!roomId) {
          try { await dmLoad(); } catch (e2) {}
        }
      }
      modNotice(act, sc.sev);
    } catch (e) {}
  }

  async function modImageCheck(storyId) {
    if (!sb || !state.session || !storyId) return null;
    if (state.me && state.me.is_admin) return null;
    try {
      var r = await sb.functions.invoke('mod-image', { body: { story_id: storyId } });
      var d = r && r.data;
      if (!d || d.error) return null;
      if (d.banned) {
        try { await storiesLoad(); storiesRender(); } catch (e) {}
        modNotice('ban', 2);
      }
      return d;
    } catch (e) { return null; }
  }

  function rrChatRebuild() {
    var cm = document.getElementById('rrChatMsgs');
    if (cm) { cm.innerHTML = ''; cm.setAttribute('data-count', '0'); }
    try { roomPageRender(); } catch (e) {}
  }

  function modFlash(txt) {
    try {
      var cm = document.getElementById('rrChatMsgs');
      if (!cm) return;
      var n = el('div', 'pnote modflash', txt);
      cm.appendChild(n);
      cm.scrollTop = cm.scrollHeight;
      setTimeout(function () { if (n.parentElement) n.parentElement.removeChild(n); }, 3200);
    } catch (e) {}
  }

  async function modDelMsg(id) {
    if (!sb || !state.session) return;
    try {
      var r = await sb.from('room_messages').delete().eq('id', id).select('id');
      if (r.error) { modFlash((pbEn() ? 'Could not delete: ' : 'مش عارف أحذف: ') + r.error.message); return; }
      if (!r.data || !r.data.length) { modFlash(pbEn() ? 'Not allowed to delete this message' : 'مش مسموح لك تحذف الرسالة دي'); return; }
      ROOM.msgs = ROOM.msgs.filter(function (x) { return String(x.id) !== String(id); });
      rrChatRebuild();
      modFlash(pbEn() ? 'Message deleted' : 'الرسالة اتحذفت');
    } catch (e) { modFlash(String(e)); }
  }

  async function modReport(m) {
    if (!sb || !state.session) return;
    try {
      var r = await sb.from('reports').insert({
        reporter: state.session.user.id,
        target_user: m.user_id,
        room_id: ROOM.open,
        message_id: m.id,
        kind: 'room_msg',
        snippet: String(m.body || '').slice(0, 400)
      });
      if (r.error) { modFlash((pbEn() ? 'Report failed: ' : 'البلاغ مطلعش: ') + r.error.message); return; }
      modFlash(pbEn() ? 'Report sent to the admin' : 'البلاغ وصل للأدمن');
    } catch (e) { modFlash(String(e)); }
  }

  function roomUnsubscribe() {
    if (ROOM.chan) { try { sb.removeChannel(ROOM.chan); } catch (e) {} ROOM.chan = null; }
  }

  function roomSubscribe() {
    roomUnsubscribe();
    if (!ROOM.open || !sb) return;
    var rid = ROOM.open;
    ROOM.chan = sb.channel('room-' + rid)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_messages', filter: 'room_id=eq.' + rid }, function (payload) {
        var m = payload.new;
        if (!m || m.room_id !== rid) return;
        for (var i = 0; i < ROOM.msgs.length; i++) if (ROOM.msgs[i].id === m.id) return;
        ROOM.msgs.push(m);
        if (!ROOM.names[m.user_id]) {
          sb.from('profiles_public').select('id,display_name,avatar_url').eq('id', m.user_id).then(function (p) {
            if (p.data && p.data[0]) { ROOM.names[m.user_id] = p.data[0]; roomsRender(); }
          });
        }
        roomsRender();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: 'room_id=eq.' + rid }, function () {
        roomsMembers().then(function () {
          try { roomsRender(); } catch (e) {}
          try { roomPageRender(); } catch (e) {}
        });
        rrRefreshRoom(rid);
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: 'id=eq.' + rid }, function (payload) {
        rrApplyRoom(payload.new);
      })
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'room_messages' }, function (payload) {
        var old = payload.old || {};
        if (!old.id) return;
        var before = ROOM.msgs.length;
        ROOM.msgs = ROOM.msgs.filter(function (x) { return String(x.id) !== String(old.id); });
        if (ROOM.msgs.length !== before) { try { rrChatRebuild(); } catch (e) {} }
      })
      .subscribe();
  }

  function rrApplyRoom(nr) {
    if (!nr || nr.id == null) return;
    for (var i = 0; i < ROOM.list.length; i++) {
      if (String(ROOM.list[i].id) === String(nr.id)) {
        ROOM.list[i].owner_id = nr.owner_id;
        if (typeof nr.title === 'string') ROOM.list[i].title = nr.title;
        if (nr.kind) ROOM.list[i].kind = nr.kind;
        if (nr.language) ROOM.list[i].language = nr.language;
      }
    }
    if (ROOM.openRoom && String(ROOM.openRoom.id) === String(nr.id)) {
      ROOM.openRoom.owner_id = nr.owner_id;
      if (typeof nr.title === 'string') ROOM.openRoom.title = nr.title;
      if (nr.kind) ROOM.openRoom.kind = nr.kind;
      if (nr.language) ROOM.openRoom.language = nr.language;
    }
    try { roomPageRender(); } catch (e) {}
    try { roomsRender(); } catch (e) {}
    try { rrInfoRender(rrPresenceIds()); } catch (e) {}
  }

  async function rrRefreshRoom(rid) {
    try {
      var r = await sb.from('rooms_public')
        .select('id,owner_id,title,language,level,capacity,kind,created_at,members,owner_name,closed_at')
        .eq('id', rid).maybeSingle();
      if (r.data) rrApplyRoom(r.data);
    } catch (e) {}
  }

  function roomRender() {
    var box = roomPane();
    if (!box) return;
    var uid = state.session.user.id;
    var room = null;
    for (var i = 0; i < ROOM.list.length; i++) if (ROOM.list[i].id === ROOM.open) room = ROOM.list[i];
    box.innerHTML = '';
    var head = el('div', 'dmhead');
    var back = el('button', 'btn-s', 'رجوع');
    back.type = 'button';
    back.id = 'roomBack';
    back.addEventListener('click', function () {
      vStop();
      ROOM.open = null; ROOM.msgs = []; roomUnsubscribe(); roomsLoad();
    });
    head.appendChild(back);
    var t = el('div', 'nm', roomLabel(room));
    head.appendChild(t);
    var lv = el('button', 'btn-s', 'خروج');
    lv.type = 'button';
    lv.id = 'roomLeave';
    lv.addEventListener('click', async function () {
      lv.disabled = true;
      await vStop();
      await sb.from('room_members').update({ last_seen: new Date(0).toISOString() }).eq('room_id', ROOM.open).eq('user_id', uid);
      ROOM.open = null; ROOM.msgs = []; roomUnsubscribe(); roomsLoad();
    });
    head.appendChild(lv);
    box.appendChild(head);
    if (room) box.appendChild(el('div', 'rmeta', [(room.kind === 'voice' ? rrTr('صوتية') : rrTr('نصية')), roomLangDisplay(room.language), rrTr(roomLevelLabel(room.level)), room.members + '/' + room.capacity].join(' · ')));
    if (room && room.kind === 'voice') box.appendChild(voicePanel());

    var msgs = el('div', 'dmmsgs');
    msgs.id = 'roomMsgs';
    if (!ROOM.msgs.length) msgs.appendChild(roomNote('لسه مفيش كلام. ابدأ انت.'));
    ROOM.msgs.forEach(function (m) {
      var p = roomWho(m.user_id);
      var b = el('div', 'dmb ' + (m.user_id === uid ? 'me' : 'them'));
      if (m.user_id !== uid) b.appendChild(el('div', 'rmeta', p.display_name || 'عضو'));
      b.appendChild(document.createTextNode(m.body));
      b.appendChild(el('time', null, fmtTime(m.created_at)));
      msgs.appendChild(b);
    });
    box.appendChild(msgs);

    var comp = el('div', 'dmcompose');
    var ta = document.createElement('textarea');
    ta.id = 'roomInput'; ta.rows = 1; ta.placeholder = 'اكتب رسالة للغرفة…'; ta.maxLength = 2000;
    var send = el('button', null, 'ابعت');
    send.type = 'button'; send.id = 'roomSend';
    var doSend = async function () {
      var v = (ta.value || '').trim();
      if (!v) return;
      send.disabled = true;
      var res = await roomSend(v);
      send.disabled = false;
      if (res.error) { ta.value = v; setStatus(q('#roomStatus2'), res.error, 'no'); return; }
      ta.value = '';
      ta.focus();
    };
    send.addEventListener('click', doSend);
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); }
    });
    comp.appendChild(ta); comp.appendChild(send);
    box.appendChild(comp);
    var st2 = el('div', 'status');
    st2.id = 'roomStatus2';
    box.appendChild(st2);
    roomFillNames();
    vMaybeStart();
    setTimeout(function () { var m = document.getElementById('roomMsgs'); if (m) m.scrollTop = m.scrollHeight; }, 30);
  }

  async function roomSend(text) {
    if (!ROOM.open || !state.session) return { error: 'مش متاح' };
    var uid = state.session.user.id;
    var r = await sb.from('room_messages')
      .insert({ room_id: ROOM.open, user_id: uid, body: text })
      .select('id,room_id,user_id,body,created_at');
    if (r.error) {
      var bmsg = '';
      try { bmsg = await admBanMsg(); } catch (e) {}
      return { error: bmsg || r.error.message };
    }
    var row = r.data && r.data[0];
    if (row) {
      var seen = false;
      for (var i = 0; i < ROOM.msgs.length; i++) if (ROOM.msgs[i].id === row.id) seen = true;
      if (!seen) { ROOM.msgs.push(row); roomsRender(); }
    }
    try { modAfterSend(text, ROOM.open, row && row.id); } catch (e) {}
    return {};
  }

  function roomName(r) {
    return (r && r.title) ? String(r.title).trim() : '';
  }

  function roomLabel(r) {
    var t = roomName(r);
    if (t) return t;
    var lg = (r && r.language) ? String(r.language) : '';
    var lv = (r && r.level) ? String(r.level) : '';
    var out = [lg, lv].filter(Boolean).join(' · ');
    return out || ('#' + ((r && r.id) ? r.id : ''));
  }

  async function roomCreate(title, lang, level, cap, kind, lang2) {
    if (!state.session) return { error: 'ادخل بحسابك الأول' };
    var uid = state.session.user.id;
    var tt = (title || '').trim();
    var l1 = (lang || '').trim();
    var l2 = (lang2 || '').trim();
    if (l2 && l2 === l1) l2 = '';
    var langVal = l2 ? (l1 + ' + ' + l2) : l1;
    var r = await sb.from('rooms')
      .insert({ owner_id: uid, title: tt, language: langVal, level: level, capacity: Number(cap), kind: kind === 'voice' ? 'voice' : 'text' })
      .select('id');
    if (r.error) {
      var em = (r.error.message || '') + ' ' + (r.error.details || '');
      if (/one_open_room_only/.test(em) || r.error.code === '23505') {
        return { error: 'عندك غرفة مفتوحة بالفعل. لازم تنقل ملكيتها أو تقفلها قبل ما تعمل غرفة جديدة.' };
      }
      return { error: r.error.message };
    }
    var id = r.data && r.data[0] && r.data[0].id;
    if (!id) return { error: 'الغرفة ماتعملتش، جرّب تاني.' };
    ROOM.form = false;
    var ins = await sb.from('room_members').insert({ room_id: id, user_id: uid });
    if (!ins.error) ROOM.mine[id] = true;
    await roomsLoad();
    roomsRender();
    openRoomTab(id);
    return {};
  }

  /* ---------------- voice rooms (stage 3d) ---------------- */
  var ICE = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
    { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
  ];
  var V = { room: null, local: null, pcs: {}, streams: {}, vstreams: {}, vkind: {}, peers: [], sig: null, hb: null, tick: null, muted: false, ctx: null, level: {}, speak: {}, warned: false, err: '', iceq: {}, cam: null, camOn: false, share: null, shareOn: false, camErr: '', startAt: 0 };

  function vFirstTime() {
    try { return !localStorage.getItem('dg_voice_warned'); } catch (e) { return true; }
  }

  async function vStart(roomId) {
    if (!state.session || V.room === roomId) return;
    await vStop();
    V.room = roomId; V.err = ''; V.speak = {}; V.muted = false; V.needAllow = false;
    V.startAt = Date.now();
    if (vFirstTime()) { V.needAllow = true; roomsRender(); return; }
    await vGo();
  }

  async function vGo() {
    if (!V.room) return;
    if (rrMyRole() === 'guest') { V.err = 'انت GUEST في الغرفة — المايك للمشرفين والأعضاء بس.'; roomPageRender(); return; }
    var rid = V.room;
    var gen = (V.gen = (V.gen || 0) + 1);
    V.needAllow = false;
    V.err = '';
    var got = null;
    try {
      got = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: !!RR.magic }, video: false });
    } catch (e) {
      got = null;
      V.err = 'المتصفح مش سامح بالمايك. اسمح بالمايك من إعدادات الموقع وجرب تاني. دلوقتي تقدر تسمع بس.';
    }
    if (gen !== V.gen || V.room !== rid) {
      if (got) { try { got.getTracks().forEach(function (t) { t.stop(); }); } catch (e2) {} }
      return;
    }
    V.local = got;
    if (V.local) { try { localStorage.setItem('dg_voice_warned', '1'); } catch (e) {} }
    if (V.local) vLevel(state.session.user.id, V.local);
    if (!V.startAt) V.startAt = Date.now();
    await vPublish();
    await vLoadPeers();
    vSubscribe();
    V.hb = setInterval(vHeartbeat, 10000);
    V.tick = setInterval(vTick, 700);
    roomsRender();
  }

  async function vStop() {
    V.gen = (V.gen || 0) + 1;
    if (V.hb) { clearInterval(V.hb); V.hb = null; }
    if (V.tick) { clearInterval(V.tick); V.tick = null; }
    vUnsubscribe();
    Object.keys(V.pcs).forEach(function (k) { try { V.pcs[k].close(); } catch (e) {} });
    V.pcs = {}; V.streams = {}; V.peers = []; V.level = {}; V.speak = {}; V.iceq = {};
    if (V.local) { V.local.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); V.local = null; }
    if (V.cam) { V.cam.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); V.cam = null; }
    if (V.share) { V.share.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); V.share = null; }
    V.camOn = false; V.shareOn = false; V.vstreams = {}; V.startAt = 0; V.camErr = '';
    if (RR.vidFor) RR.vidFor = null;
    if (V.ctx) { try { V.ctx.close(); } catch (e) {} V.ctx = null; }
    var room = V.room; V.room = null;
    if (room && state.session) {
      try { await sb.from('room_voice').delete().eq('room_id', room).eq('user_id', state.session.user.id); } catch (e) {}
    }
    var box = document.getElementById('voiceAudio');
    if (box) box.innerHTML = '';
  }

  async function vPublish() {
    if (!V.room || !state.session) return;
    try {
      await sb.from('room_voice').upsert({
        room_id: V.room, user_id: state.session.user.id, muted: V.muted, last_seen: new Date().toISOString()
      });
    } catch (e) {}
  }
  function vHeartbeat() { vPublish(); }

  async function vLoadPeers() {
    if (!V.room || !state.session) return;
    var r = await sb.from('room_voice').select('user_id,muted,last_seen').eq('room_id', V.room);
    var me = state.session.user.id;
    var fresh = [];
    ((r.data) || []).forEach(function (p) {
      if (p.user_id === me) return;
      if (Date.now() - Date.parse(p.last_seen || 0) > 45000) return;
      fresh.push(p);
    });
    V.peers = fresh;
    fresh.forEach(function (p) { if (!V.pcs[p.user_id] && me < p.user_id) vOffer(p.user_id); });
    var miss = fresh.map(function (p) { return p.user_id; }).filter(function (id) { return !ROOM.names[id] && !ROOM.pending[id]; });
    if (miss.length) {
      miss.forEach(function (k) { ROOM.pending[k] = true; });
      sb.from('profiles_public').select('id,display_name,avatar_url').in('id', miss).then(function (p) {
        ((p.data) || []).forEach(function (x) { ROOM.names[x.id] = x; });
        miss.forEach(function (k) { delete ROOM.pending[k]; });
        roomsRender();
      });
    }
  }

  function vUnsubscribe() {
    if (V.sig) { try { sb.removeChannel(V.sig); } catch (e) {} V.sig = null; }
  }

  function vSubscribe() {
    vUnsubscribe();
    if (!V.room || !sb) return;
    var rid = V.room;
    V.sig = sb.channel('voice-' + rid + '-' + Math.random().toString(36).slice(2, 8))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_signals', filter: 'room_id=eq.' + rid }, function (p) { vOnSignal(p.new); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_voice', filter: 'room_id=eq.' + rid }, function () { vLoadPeers().then(function () { roomsRender(); }); })
      .subscribe();
  }

  async function vSend(kind, target, payload) {
    if (!V.room || !state.session) return;
    try {
      await sb.from('room_signals').insert({
        room_id: V.room, sender_id: state.session.user.id, target_id: target || null, kind: kind, payload: payload || {}
      });
    } catch (e) {}
  }

  function vPeer(id) {
    if (V.pcs[id]) return V.pcs[id];
    var pc = new RTCPeerConnection({ iceServers: ICE });
    V.pcs[id] = pc;
    if (V.local) V.local.getTracks().forEach(function (t) { try { pc.addTrack(t, V.local); } catch (e) {} });
    var vtrack = V.shareOn && V.share ? V.share.getVideoTracks()[0] : (V.camOn && V.cam ? V.cam.getVideoTracks()[0] : null);
    if (vtrack) { try { pc.addTrack(vtrack, V.share || V.cam); } catch (e) {} }
    pc.onicecandidate = function (e) { if (e.candidate) vSend('ice', id, { candidate: e.candidate }); };
    pc.ontrack = function (e) {
      if (e.track && e.track.kind === 'video') {
        V.vstreams[id] = e.streams[0];
        if (RR.vidFor === id) RR.vidFor = null;
        roomsRender();
        return;
      }
      V.streams[id] = e.streams[0];
      vAudio(id, e.streams[0]);
      vLevel(id, e.streams[0]);
      roomsRender();
    };
    pc.onconnectionstatechange = function () { roomsRender(); };
    return pc;
  }

  async function vOffer(peerId) {
    var pc = vPeer(peerId);
    if (pc.signalingState !== 'stable') return;
    var o = await pc.createOffer();
    await pc.setLocalDescription(o);
    await vSend('offer', peerId, { sdp: pc.localDescription });
  }

  function vFlushIce(id) {
    var q = V.iceq[id] || [];
    V.iceq[id] = [];
    var pc = V.pcs[id];
    if (!pc) return;
    q.forEach(function (c) { try { pc.addIceCandidate(c); } catch (e) {} });
  }

  async function vOnSignal(sig) {
    if (!sig || sig.room_id !== V.room || !state.session) return;
    var me = state.session.user.id;
    if (sig.sender_id === me) return;
    if (sig.target_id && sig.target_id !== me) return;
    var from = sig.sender_id;
    if (sig.kind === 'offer') {
      var pc = vPeer(from);
      try {
        if (pc.signalingState === 'have-local-offer') await pc.setLocalDescription({ type: 'rollback' });
        await pc.setRemoteDescription(new RTCSessionDescription(sig.payload.sdp));
      } catch (e) { return; }
      vFlushIce(from);
      var a = await pc.createAnswer();
      await pc.setLocalDescription(a);
      await vSend('answer', from, { sdp: pc.localDescription });
      await vLoadPeers();
      roomsRender();
    } else if (sig.kind === 'answer') {
      var pc2 = V.pcs[from];
      if (pc2 && pc2.signalingState === 'have-local-offer') {
        await pc2.setRemoteDescription(new RTCSessionDescription(sig.payload.sdp));
        vFlushIce(from);
        roomsRender();
      }
    } else if (sig.kind === 'ice') {
      var pc3 = vPeer(from);
      if (pc3.remoteDescription && pc3.remoteDescription.type) {
        try { await pc3.addIceCandidate(sig.payload.candidate); } catch (e) {}
      } else {
        if (!V.iceq[from]) V.iceq[from] = [];
        V.iceq[from].push(sig.payload.candidate);
      }
    } else if (sig.kind === 'media') {
      V.vkind[from] = (sig.payload && sig.payload.kind) || 'off';
      if (ROOM.view === 'room') roomPageRender();
    } else if (sig.kind === 'bye') {
      vDrop(from);
      roomsRender();
    }
  }

  function vDrop(id) {
    var pc = V.pcs[id];
    if (pc) { try { pc.close(); } catch (e) {} delete V.pcs[id]; }
    delete V.streams[id];
    delete V.level[id];
    delete V.speak[id];
    var a = document.getElementById('va-' + id);
    if (a) { a.srcObject = null; a.remove(); }
    V.peers = (V.peers || []).filter(function (p) { return p.user_id !== id; });
  }

  function vAudio(id, stream) {
    var box = document.getElementById('voiceAudio');
    if (!box) { box = el('div'); box.id = 'voiceAudio'; box.style.display = 'none'; document.body.appendChild(box); }
    var a = document.getElementById('va-' + id);
    if (!a) { a = document.createElement('audio'); a.id = 'va-' + id; a.autoplay = true; box.appendChild(a); }
    try { a.srcObject = stream; } catch (e) {}
    try { a.volume = rcMuted(id) ? 0 : Math.max(0, Math.min(1, rcVol(id) / 100)); } catch (e) {}
  }

  function vLevel(id, stream) {
    if (V.level[id] || !stream) return;
    try {
      if (!V.ctx) V.ctx = new (window.AudioContext || window.webkitAudioContext)();
      var src = V.ctx.createMediaStreamSource(stream);
      var an = V.ctx.createAnalyser();
      an.fftSize = 512;
      src.connect(an);
      V.level[id] = { an: an, buf: new Uint8Array(an.frequencyBinCount) };
    } catch (e) {}
  }

  function vTick() {
    if (!V.room) return;
    var changed = false;
    Object.keys(V.level).forEach(function (k) {
      var L = V.level[k];
      try { L.an.getByteFrequencyData(L.buf); } catch (e) { return; }
      var sum = 0;
      for (var i = 0; i < L.buf.length; i++) sum += L.buf[i];
      var on = (sum / L.buf.length) > 12;
      if (on !== !!V.speak[k]) { V.speak[k] = on; changed = true; }
    });
    if (changed) {
      Object.keys(V.speak).forEach(function (k) {
        var t = document.querySelector('.vtile[data-user="' + k + '"]');
        if (t) t.classList.toggle('speak', !!V.speak[k]);
      });
      if (ROOM.view === 'room') roomPageRender();
    }
    var tm = document.getElementById('rrTimer');
    if (tm && ROOM.enteredAt) tm.textContent = rrFmt(Date.now() - ROOM.enteredAt);
  }

  function vState(id, isMe, row) {
    if (isMe) return V.local ? 'connected' : 'no-mic';
    var pc = V.pcs[id];
    if (!pc) return 'connecting';
    var cs = pc.connectionState;
    if (cs === 'connected') return 'connected';
    if (cs === 'failed' || cs === 'disconnected' || cs === 'closed') return 'failed';
    return 'connecting';
  }

  function voiceTile(id, isMe, row) {
    var t = el('div', 'vtile');
    t.setAttribute('data-user', id);
    var nm = isMe ? 'انت' : ((roomWho(id) || {}).display_name || 'عضو');
    t.appendChild(el('div', 'vnm', nm));
    var st = vState(id, isMe, row);
    var txt = { connected: 'متصل', connecting: 'بيتصل…', failed: 'مش قادر يتصل', 'no-mic': 'من غير مايك' }[st] || '…';
    t.appendChild(el('div', 'vst vst-' + st, txt));
    if (isMe ? V.muted : !!(row && row.muted)) t.appendChild(el('div', 'vmut', 'المايك مكتوم'));
    if (V.speak[id]) t.classList.add('speak');
    return t;
  }

  function voicePanel() {
    var wrap = el('div', 'voice');
    wrap.id = 'voicePanel';
    if (V.needAllow) {
      wrap.appendChild(el('div', 'vwarn', 'دي أول مرة تدخل غرفة صوتية. لما تدوس «شغّل المايك» المتصفح هيسألك تسمح بالمايك، وافق عشان تقدر تتكلم. لو رفضت، هتسمع بس.'));
      var allow = el('button', 'btn primary', 'شغّل المايك');
      allow.type = 'button';
      allow.id = 'voiceAllow';
      allow.addEventListener('click', function () { allow.disabled = true; vGo(); });
      wrap.appendChild(allow);
      return wrap;
    }
    if (V.err) {
      wrap.appendChild(el('div', 'verr', V.err));
      var retry = el('button', 'btn-s', 'جرّب المايك تاني');
      retry.type = 'button';
      retry.id = 'voiceRetry';
      retry.addEventListener('click', function () { retry.disabled = true; vGo(); });
      wrap.appendChild(retry);
    }
    var tiles = el('div', 'vtiles');
    tiles.id = 'voiceTiles';
    tiles.appendChild(voiceTile(state.session.user.id, true, null));
    (V.peers || []).forEach(function (p) { tiles.appendChild(voiceTile(p.user_id, false, p)); });
    wrap.appendChild(tiles);
    var ctl = el('div', 'vctl');
    var mb = el('button', 'btn-s', V.muted ? 'شغّل المايك' : 'اكتم المايك');
    mb.type = 'button';
    mb.id = 'voiceMute';
    if (!V.local) mb.disabled = true;
    mb.addEventListener('click', async function () {
      V.muted = !V.muted;
      if (V.local) V.local.getAudioTracks().forEach(function (t) { t.enabled = !V.muted; });
      await vPublish();
      roomsRender();
    });
    ctl.appendChild(mb);
    wrap.appendChild(ctl);
    return wrap;
  }

  function vMaybeStart() {
    var room = null;
    for (var i = 0; i < ROOM.list.length; i++) if (ROOM.list[i].id === ROOM.open) room = ROOM.list[i];
    if (room) ROOM.openRoom = room;
    else room = ROOM.openRoom;
    if (!room) { if (ROOM.loaded && V.room) vStop(); return; }
    if (room.kind === 'voice') { if (V.room !== room.id) vStart(room.id); }
    else if (V.room) vStop();
  }


  /* ---------------- room page (its own route) ---------------- */
  var RR = { vidFor: null, clock: null, pres: null, presIds: {}, presOk: false };

  function rrStartClock() {
    rrStopClock();
    RR.clock = setInterval(function () {
      var tm = document.getElementById('rrTimer');
      if (!tm || !ROOM.enteredAt) return;
      tm.textContent = rrFmt(Date.now() - ROOM.enteredAt);
    }, 1000);
  }

  function rrStopClock() {
    if (RR.clock) { clearInterval(RR.clock); RR.clock = null; }
  }

  function rrFmt(ms) {
    var t = Math.max(0, Math.floor(ms / 1000));
    var h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), x = t % 60;
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return h ? (p(h) + ':' + p(m) + ':' + p(x)) : (p(m) + ':' + p(x));
  }

  function rrIcon(kind) {
    var d = {
      mic: '<path d="M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/>',
      micOff: '<path d="M9 6a3 3 0 0 1 6 0v5"/><path d="M5 11a7 7 0 0 0 11 6"/><path d="M12 18v3"/><path d="M4 3l16 18"/>',
      cam: '<rect x="3" y="7" width="12" height="10" rx="2"/><path d="M15 11l6-3v8l-6-3z"/>',
      share: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/>',
      leave: '<path d="M4 14c5-4 11-4 16 0"/><path d="M3 18l1-4 4 1-1 4"/><path d="M21 18l-1-4-4 1 1 4"/>'
    }[kind] || '';
    return '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  }

  /* ---------------- member card + presence ---------------- */
  var RCP = { ov: null, uid: null };
  var RS = { open: false };
  var MUTE = {}, VOL = {}, BLK = {};
  var PRES = {};
  function rcpLoad() {
    try { MUTE = JSON.parse(localStorage.getItem('dg_muted') || '{}') || {}; } catch (e) { MUTE = {}; }
    try { VOL = JSON.parse(localStorage.getItem('dg_vol') || '{}') || {}; } catch (e) { VOL = {}; }
    try { BLK = JSON.parse(localStorage.getItem('dg_blocked') || '{}') || {}; } catch (e) { BLK = {}; }
  }
  function rcpSave() {
    try { localStorage.setItem('dg_muted', JSON.stringify(MUTE)); } catch (e) {}
    try { localStorage.setItem('dg_vol', JSON.stringify(VOL)); } catch (e) {}
    try { localStorage.setItem('dg_blocked', JSON.stringify(BLK)); } catch (e) {}
  }
  function rcMuted(id) { return !!MUTE[id]; }
  function rcChatReset() {
    var cm = document.getElementById('rrChatMsgs');
    if (cm) { cm.innerHTML = ''; cm.setAttribute('data-count', '0'); }
  }
  function rcBlocked(id) { return !!BLK[id]; }
  function rcVol(id) { var v = VOL[id]; return (v === undefined || v === null) ? 100 : v; }
  function rcApplyAudio(id) {
    var a = document.getElementById('va-' + id);
    if (!a) return;
    try { a.volume = rcMuted(id) ? 0 : Math.max(0, Math.min(1, rcVol(id) / 100)); } catch (e) {}
  }
  function rcShortId(id) { return String(id || '').replace(/-/g, '').slice(0, 10).toUpperCase(); }

  function rrRoom() {
    var r = ROOM.openRoom || null;
    if (!r) { for (var i = 0; i < ROOM.list.length; i++) if (String(ROOM.list[i].id) === String(ROOM.open)) r = ROOM.list[i]; }
    return r || null;
  }
  async function rrLoadRoles(rid) {
    if (!sb || !rid) return false;
    try {
      var r = await sb.from('room_members').select('user_id,role').eq('room_id', rid);
      if (r.error) return false;
      var m = {};
      ((r.data) || []).forEach(function (x) { m[x.user_id] = x.role || 'member'; });
      ROOM.roles[rid] = m;
      ROOM.roleMap = m;
      var mems = ROOM.members[rid] || [];
      for (var i = 0; i < mems.length; i++) { if (m[mems[i].user_id]) mems[i].role = m[mems[i].user_id]; }
      return Object.keys(m).length > 0;
    } catch (e) { return false; }
  }

  var RRL = {}, RRLN = {};
  function rrEnsureRoles(rid) {
    if (!rid || RRL[rid]) return;
    var tries = RRLN[rid] || 0;
    if (tries >= 3) return;
    RRL[rid] = true;
    rrLoadRoles(rid).then(function (ok) {
      RRL[rid] = false;
      if (ok) {
        RRLN[rid] = 0;
        try { roomPageRender(); } catch (e) {}
      } else {
        RRLN[rid] = tries + 1;
        setTimeout(function () { try { rrEnsureRoles(rid); } catch (e) {} }, 1200);
      }
    });
  }
  function rrRolesNow(rid) {
    if (!rid) return;
    RRLN[rid] = 0;
    rrLoadRoles(rid).then(function () { try { roomPageRender(); } catch (e) {} });
  }
  try { window.DG_DEBUG = function () { return { sb: !!sb, sess: !!(state.session && state.session.user), open: ROOM.open, view: ROOM.view, roleMap: ROOM.roleMap, roles: ROOM.roles, members: ROOM.members }; }; } catch (e) {}

  var FABDOCK = null;
  function rrFabDock(where) {
    try {
      var ids = ['circleBtn', 'admFab'];
      var host = null;
      if (where === 'room') host = document.querySelector('#pageRoom .rrbar');
      else if (where) host = document.querySelector('#profBar .pbin');
      if (!host) {
        if (FABDOCK && FABDOCK.parentElement) FABDOCK.parentElement.removeChild(FABDOCK);
        ids.forEach(function (id) { var b = document.getElementById(id); if (b && b.parentElement !== document.body) document.body.appendChild(b); });
        return;
      }
      if (!FABDOCK) { FABDOCK = el('div'); FABDOCK.id = 'fabDock'; }
      ids.forEach(function (id) { var b = document.getElementById(id); if (b && b.parentElement !== FABDOCK) FABDOCK.appendChild(b); });
      if (FABDOCK.parentElement !== host) host.appendChild(FABDOCK);
    } catch (e) {}
  }

  function rrRole(uid) {
    var r = rrRoom();
    if (r && uid && r.owner_id && String(r.owner_id) === String(uid)) return 'owner';
    var rl = (r && ROOM.roles[r.id]) || ROOM.roleMap || null;
    if (rl && uid && rl[uid]) {
      var v0 = rl[uid];
      if (v0 === 'owner') return 'owner';
      if (v0 === 'cohost' || v0 === 'moderator' || v0 === 'admin') return 'moderator';
      if (v0 === 'guest') return 'guest';
    }
    var mems = (r && ROOM.members[r.id]) || [];
    var v = 'member';
    for (var i = 0; i < mems.length; i++) if (String(mems[i].user_id) === String(uid)) v = mems[i].role || 'member';
    if (v === 'owner') return 'owner';
    if (v === 'cohost' || v === 'moderator' || v === 'admin') return 'moderator';
    if (v === 'guest') return 'guest';
    return 'member';
  }
  function rrMyRole() { return state.session ? rrRole(state.session.user.id) : 'member'; }
  function rrRoleTag(uid) {
    var r = rrRole(uid);
    if (r === 'owner') return { t: 'OWNER', c: '' };
    if (r === 'moderator') return { t: 'MODERATOR', c: ' mod' };
    if (r === 'guest') return { t: 'GUEST', c: ' guest' };
    return null;
  }
  function rrKickedOut() {
    if (document.getElementById('rrKickOv')) return;
    var ov = el('div', 'rrkickov'); ov.id = 'rrKickOv';
    var bx = el('div', 'rrkickbox');
    bx.appendChild(el('div', 'rrkickt', 'the owner has kicked you'));
    bx.appendChild(el('div', 'rrkicks', 'المالك طردك من الغرفة'));
    var ok = el('button', 'btn primary', 'اطلع برا الغرفة');
    ok.type = 'button'; ok.id = 'rrKickOk';
    ok.addEventListener('click', function () {
      if (ov.parentNode) ov.parentNode.removeChild(ov);
      try { roomPageLeave(); } catch (e) { location.hash = '#/rooms'; }
    });
    bx.appendChild(ok);
    ov.appendChild(bx);
    document.body.appendChild(ov);
  }

  function rrKicksKey() { return 'dg_kicks_' + String(ROOM.open || ''); }
  function rrKicksGet() { try { return JSON.parse(localStorage.getItem(rrKicksKey()) || '[]'); } catch (e) { return []; } }
  function rrKicksAdd(uid, name) {
    try {
      var a = rrKicksGet();
      a.unshift({ id: uid, name: name || '', at: Date.now() });
      localStorage.setItem(rrKicksKey(), JSON.stringify(a.slice(0, 50)));
    } catch (e) {}
  }

  var RAP = { open: false, view: '', note: '' };
  var RAP_APPS = [
    { k: 'yt', ic: '\u25b6', n: 'يوتيوب' },
    { k: 'sp', ic: '\u266b', n: 'سبوتيفاي' },
    { k: 'screen', ic: '\u2934', n: 'مشاركة الشاشة' },
    { k: 'wb', ic: '\u25ad', n: 'سبورة' },
    { k: 'doc', ic: '\u25a4', n: 'مستند' },
    { k: 'stream', ic: '\ud83c\udfac', n: 'بث' },
    { k: 'game', ic: '\ud83c\udfae', n: 'لعبة فيديو' },
    { k: 'party', ic: '\ud83e\udde9', n: 'ألعاب جماعية' },
    { k: 'watch', ic: '\ud83d\udcfa', n: 'مشاهدة مع بعض' }
  ];
  var RAP_TOOLS = [
    { k: 'magicmic', ic: '\ud83c\udf99', n: 'مايك ذكي' },
    { k: 'magiccam', ic: '\u2728', n: 'كاميرا ذكية' },
    { k: 'ip', ic: '\ud83d\udee1', n: 'حماية IP' },
    { k: 'mods', ic: '\ud83d\udc64', n: 'قايمة المشرفين' },
    { k: 'block', ic: '\ud83d\udeab', n: 'قايمة المحظورين' },
    { k: 'kicks', ic: '\ud83d\udc5f', n: 'قايمة المطرودين' }
  ];
  var WB = { ch: null, ov: null, cv: null, ctx: null, on: false, color: '#ff8a3d', last: null, hist: [] };
  function wbClose() {
    if (WB.ov && WB.ov.parentNode) WB.ov.parentNode.removeChild(WB.ov);
    WB.ov = null; WB.cv = null; WB.ctx = null; WB.on = false; WB.last = null;
  }
  function wbLeave() {
    wbClose();
    if (WB.ch) { try { sb.removeChannel(WB.ch); } catch (e) {} WB.ch = null; }
    WB.hist = [];
  }
  function wbJoin() {
    if (!sb || !ROOM.open || WB.ch) return;
    try {
      WB.ch = sb.channel('wb-' + ROOM.open, { config: { broadcast: { self: false } } });
      WB.ch.on('broadcast', { event: 'draw' }, function (m) {
        if (!m || !m.payload) return;
        var p2 = m.payload;
        if (p2.clr) { WB.hist = []; if (WB.ctx) { try { WB.ctx.clearRect(0, 0, WB.cv.width, WB.cv.height); } catch (e) {} } return; }
        if (!WB.on) { try { wbOpen(); } catch (e) {} }
        if (WB.ctx) wbPaint(p2);
        WB.hist.push(p2); if (WB.hist.length > 3000) WB.hist.shift();
      });
      WB.ch.on('broadcast', { event: 'hello' }, function () {
        if (!WB.hist.length || !WB.ch) return;
        try { WB.ch.send({ type: 'broadcast', event: 'hist', payload: { segs: WB.hist.slice(-800) } }); } catch (e) {}
      });
      WB.ch.on('broadcast', { event: 'hist' }, function (m) {
        var segs = (m && m.payload && m.payload.segs) || [];
        if (!segs.length) return;
        if (!WB.on) { try { wbOpen(); } catch (e) {} }
        segs.forEach(function (s2) { if (WB.ctx) wbPaint(s2); });
        WB.hist = segs.slice();
      });
      WB.ch.subscribe();
    } catch (e) { WB.ch = null; }
  }
  function wbPaint(seg) {
    var c = WB.ctx;
    if (!c) return;
    c.strokeStyle = seg.c || '#ff8a3d';
    c.lineWidth = seg.w || 3;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (seg.clr) { c.clearRect(0, 0, WB.cv.width, WB.cv.height); return; }
    c.beginPath();
    c.moveTo(seg.x0 * WB.cv.width, seg.y0 * WB.cv.height);
    c.lineTo(seg.x1 * WB.cv.width, seg.y1 * WB.cv.height);
    c.stroke();
  }
  function wbSend(seg) {
    if (!seg.clr) { WB.hist.push(seg); if (WB.hist.length > 3000) WB.hist.shift(); } else { WB.hist = []; }
    if (!WB.ch) return;
    try { WB.ch.send({ type: 'broadcast', event: 'draw', payload: seg }); } catch (e) {}
  }
  function wbOpen() {
    if (WB.on) return;
    try { rrAppsClose(); } catch (e) {}
    var ov = el('div', 'wbov'); ov.id = 'wbOv';
    var top = el('div', 'wbbar');
    top.appendChild(el('div', 'wbttl', 'السبورة'));
    var cols = ['#ff8a3d', '#ffffff', '#7ee2a8', '#93c5fd', '#fca5a5'];
    cols.forEach(function (c2) {
      var sw = el('button', 'wbsw' + (c2 === WB.color ? ' on' : ''));
      sw.type = 'button';
      sw.style.background = c2;
      sw.addEventListener('click', function () {
        WB.color = c2;
        [].forEach.call(top.querySelectorAll('.wbsw'), function (x) { x.classList.remove('on'); });
        sw.classList.add('on');
      });
      top.appendChild(sw);
    });
    var clr = el('button', 'btn-s', 'امسح الكل');
    clr.type = 'button'; clr.id = 'wbClear';
    clr.addEventListener('click', function () {
      if (WB.ctx) WB.ctx.clearRect(0, 0, WB.cv.width, WB.cv.height);
      wbSend({ clr: 1 });
    });
    top.appendChild(clr);
    var x = el('button', 'wbx', '\u00d7');
    x.type = 'button';
    x.addEventListener('click', wbClose);
    top.appendChild(x);
    ov.appendChild(top);
    var cv = document.createElement('canvas');
    cv.className = 'wbcv'; cv.id = 'wbCanvas';
    ov.appendChild(cv);
    document.body.appendChild(ov);
    WB.ov = ov; WB.cv = cv; WB.ctx = cv.getContext('2d');
    function fit() {
      var r = cv.getBoundingClientRect();
      var img = null;
      try { img = cv.toDataURL(); } catch (e) {}
      cv.width = Math.max(1, Math.round(r.width));
      cv.height = Math.max(1, Math.round(r.height));
      if (img) { var i2 = new Image(); i2.onload = function () { try { WB.ctx.drawImage(i2, 0, 0); } catch (e) {} }; i2.src = img; }
    }
    setTimeout(fit, 30);
    window.addEventListener('resize', fit);
    var down = false;
    function pt(ev) {
      var r = cv.getBoundingClientRect();
      var t = ev.touches ? ev.touches[0] : ev;
      return { x: (t.clientX - r.left) / r.width, y: (t.clientY - r.top) / r.height };
    }
    cv.addEventListener('pointerdown', function (ev) { ev.preventDefault(); down = true; WB.last = pt(ev); cv.setPointerCapture && cv.setPointerCapture(ev.pointerId); });
    cv.addEventListener('pointermove', function (ev) {
      if (!down) return;
      ev.preventDefault();
      var p2 = pt(ev);
      var seg = { x0: WB.last.x, y0: WB.last.y, x1: p2.x, y1: p2.y, c: WB.color, w: 3 };
      wbPaint(seg); wbSend(seg);
      WB.last = p2;
    });
    window.addEventListener('pointerup', function () { down = false; });
    cv.addEventListener('touchstart', function (ev) { ev.preventDefault(); down = true; WB.last = pt(ev); }, { passive: false });
    cv.addEventListener('touchmove', function (ev) {
      ev.preventDefault();
      if (!down) return;
      var p2 = pt(ev);
      var seg = { x0: WB.last.x, y0: WB.last.y, x1: p2.x, y1: p2.y, c: WB.color, w: 3 };
      wbPaint(seg); wbSend(seg);
      WB.last = p2;
    }, { passive: false });
    cv.addEventListener('touchend', function () { down = false; });
    WB.on = true;
    wbJoin();
    if (WB.hist.length) {
      setTimeout(function () {
        if (!WB.ctx) return;
        WB.hist.slice(-800).forEach(function (s2) { wbPaint(s2); });
      }, 120);
    }
    try { if (WB.ch) WB.ch.send({ type: 'broadcast', event: 'hello', payload: {} }); } catch (e) {}
  }

  function rrAppsClose() {
    var o = document.getElementById('rrAppsOv');
    if (o && o.parentNode) o.parentNode.removeChild(o);
    RAP.open = false; RAP.view = ''; RAP.note = '';
  }
  function rrAppsToggle() { if (RAP.open) { rrAppsClose(); return; } RAP.open = true; RAP.view = ''; RAP.note = ''; rrAppsRender(); }
  function rrAppsNote(t) { RAP.note = t; rrAppsRender(); }
  function rrAppsRender() {
    var ov = document.getElementById('rrAppsOv');
    if (!ov) {
      ov = el('div', 'rapov'); ov.id = 'rrAppsOv';
      ov.addEventListener('click', function (e) { if (e.target === ov) rrAppsClose(); });
      document.body.appendChild(ov);
    }
    ov.innerHTML = '';
    var box = el('div', 'rapbox');
    ov.appendChild(box);
    var head = el('div', 'raphead');
    head.appendChild(el('div', 'rapttl', RAP.view === 'mods' ? 'قايمة المشرفين' : RAP.view === 'block' ? 'قايمة المحظورين' : RAP.view === 'kicks' ? 'قايمة المطرودين' : 'التطبيقات والأدوات'));
    var x = el('button', 'rapx', '\u00d7');
    x.type = 'button';
    x.addEventListener('click', rrAppsClose);
    head.appendChild(x);
    box.appendChild(head);
    if (RAP.view) {
      var back = el('button', 'rapback', '\u2190 رجوع');
      back.type = 'button';
      back.addEventListener('click', function () { RAP.view = ''; RAP.note = ''; rrAppsRender(); });
      box.appendChild(back);
      var wrap = el('div', null); wrap.id = 'rapList';
      box.appendChild(wrap);
      rrAppsList(RAP.view, wrap);
      return;
    }
    var g1 = el('div', 'rapgrid');
    RAP_APPS.forEach(function (a) {
      var b = el('button', 'rapt');
      b.type = 'button';
      b.setAttribute('data-app', a.k);
      b.appendChild(el('div', 'rapic', a.ic));
      b.appendChild(el('span', null, a.n));
      b.addEventListener('click', function () { rrAppsAct(a.k); });
      g1.appendChild(b);
    });
    box.appendChild(g1);
    box.appendChild(el('div', 'rapdiv', 'أدوات'));
    var g2 = el('div', 'rapgrid');
    RAP_TOOLS.forEach(function (a) {
      var b = el('button', 'rapt');
      b.type = 'button';
      b.setAttribute('data-tool', a.k);
      var ic = el('div', 'rapic' + (a.k === 'magicmic' && RR.magic ? ' on' : ''), a.ic);
      b.appendChild(ic);
      b.appendChild(el('span', null, a.n));
      b.addEventListener('click', function () { rrAppsAct(a.k); });
      g2.appendChild(b);
    });
    box.appendChild(g2);
    if (RAP.note) box.appendChild(el('div', 'rapempty', RAP.note));
  }
  function rrAppsAct(k) {
    if (k === 'screen') { rrAppsClose(); try { vToggleShare(); } catch (e) {} return; }
    if (k === 'wb') { try { wbOpen(); } catch (e) { RAP.note = 'السبورة مش قادرة تفتح هنا.'; rrAppsRender(); } return; }
    if (k === 'mods' || k === 'block' || k === 'kicks') { RAP.view = k; RAP.note = ''; rrAppsRender(); return; }
    if (k === 'magicmic') {
      RR.magic = !RR.magic;
      try {
        if (V.local) V.local.getAudioTracks().forEach(function (t) {
          try { t.applyConstraints({ echoCancellation: true, noiseSuppression: !!RR.magic, autoGainControl: !!RR.magic }); } catch (e) {}
        });
      } catch (e) {}
      RAP.note = RR.magic ? 'المايك الذكي شغال — بيقلل الضوضاء.' : 'المايك الذكي مقفول.';
      rrAppsRender();
      return;
    }
    if (k === 'magiccam') { RAP.note = 'الكاميرا الذكية لسه مش متاحة — محتاجة معالجة صورة في المتصفح.'; rrAppsRender(); return; }
    if (k === 'ip') { RAP.note = 'حماية IP لسه مش متاحة.'; rrAppsRender(); return; }
    RAP.note = 'ده لسه مكان فاضي — هيتوصل بعدين.';
    rrAppsRender();
  }
  async function rrAppsList(kind, wrap) {
    wrap.appendChild(el('div', 'rapempty', rrTr('بنحمّل…')));
    var rows = [];
    if (kind === 'mods') {
      var r = rrRoom();
      var mems = (r && ROOM.members[r.id]) || [];
      var ids = [];
      if (r && r.owner_id) ids.push(String(r.owner_id));
      mems.forEach(function (m) { if (m.role === 'moderator' || m.role === 'cohost') ids.push(String(m.user_id)); });
      var names = {};
      try {
        if (ids.length) {
          var pr = await sb.from('profiles_public').select('id,display_name').in('id', ids);
          (pr.data || []).forEach(function (x) { names[x.id] = x.display_name; });
        }
      } catch (e) {}
      ids.forEach(function (id) {
        rows.push({ id: id, name: names[id] || ((roomWho(id) || {}).display_name) || 'عضو', tag: (r && String(r.owner_id) === id) ? 'OWNER' : 'MODERATOR' });
      });
      if (!ids.length) wrap.appendChild(el('div', 'rapempty', 'مفيش مشرفين غير مالك الغرفة.'));
    } else if (kind === 'block') {
      Object.keys(BLK || {}).forEach(function (id) {
        rows.push({ id: id, name: ((roomWho(id) || {}).display_name) || rcShortId(id), tag: 'محظور' });
      });
      if (!rows.length) wrap.appendChild(el('div', 'rapempty', 'مفيش حد محظور عندك.'));
    } else {
      rrKicksGet().forEach(function (x) { rows.push({ id: x.id, name: x.name || rcShortId(x.id), tag: rcAgo(new Date(x.at).toISOString()) }); });
      if (!rows.length) wrap.appendChild(el('div', 'rapempty', 'مفيش حد اتطرد من الغرفة دي.'));
    }
    if (!rows.length) return;
    wrap.innerHTML = '';
    rows.forEach(function (row) {
      var line = el('div', 'raprow');
      line.appendChild(el('div', 'rapnm', row.name));
      var tg = el('span', 'rrtag' + (row.tag === 'MODERATOR' ? ' mod' : ' guest'), row.tag);
      line.appendChild(tg);
      if (kind === 'block') {
        var un = el('button', 'rapback', 'شيل');
        un.type = 'button';
        un.addEventListener('click', function () { delete BLK[row.id]; rcpSave(); rcChatReset(); try { roomPageRender(); } catch (e) {} rrAppsRender(); });
        line.appendChild(un);
      }
      wrap.appendChild(line);
    });
  }
  function rcAgo(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var diff = Date.now() - d.getTime();
    if (diff < 60000) return 'دلوقتي';
    if (diff < 3600000) return 'من ' + Math.round(diff / 60000) + ' دقيقة';
    if (diff < 86400000) return 'من ' + Math.round(diff / 3600000) + ' ساعة';
    if (diff < 2592000000) return 'من ' + Math.round(diff / 86400000) + ' يوم';
    return d.toLocaleDateString('ar-EG');
  }
  function rcDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return d.toLocaleDateString('ar-EG');
  }
  function rcBtn(label, cls, fn) {
    var b = el('button', 'rcact' + (cls ? ' ' + cls : ''), label);
    b.type = 'button';
    b.addEventListener('click', function () { fn(b); });
    return b;
  }
  function rcStat(msg) {
    var st = document.getElementById('rcStat');
    if (st) st.textContent = msg || '';
  }
  function memberCardClose() {
    if (RCP.ov && RCP.ov.parentNode) RCP.ov.parentNode.removeChild(RCP.ov);
    RCP.ov = null;
    RCP.uid = null;
  }
  function rrInfoRender(ids) {
    var box = document.getElementById('rrInfo');
    if (!box) return;
    if (RS.open) { rrRoomSettings(); return; }
    var r = ROOM.openRoom || null;
    if (!r) { for (var i = 0; i < ROOM.list.length; i++) if (String(ROOM.list[i].id) === String(ROOM.open)) r = ROOM.list[i]; }
    r = r || {};
    box.innerHTML = '';
    var head = el('div', 'rctop');
    head.appendChild(el('div', 'rclangico', roomLangIcon(r.language)));
    var hw = el('div', 'rclang');
    hw.appendChild(el('span', 'rclangname', roomLangDisplay(r.language)));
    hw.appendChild(el('span', 'rclevel', roomLevelLabel(r.level)));
    hw.appendChild(el('span', r.kind === 'voice' ? 'rckind' : 'rckind off', r.kind === 'voice' ? '· ' + rrTr('صوتية') : '· ' + rrTr('نصية')));
    head.appendChild(hw);
    if (state.session && r.owner_id === state.session.user.id) {
      var gb2 = el('button', 'rcgear', '⚙');
      gb2.type = 'button';
      gb2.id = 'rrEditRoom';
      gb2.title = 'إعدادات الغرفة';
      gb2.addEventListener('click', function () { RS.open = true; rrInfoRender([]); });
      head.appendChild(gb2);
    }
    box.appendChild(head);
    box.appendChild(el('div', 'rctopic', roomLabel(r)));
    var n = (ids || []).length;
    box.appendChild(el('div', 'rrminfo', I18N.lang === 'en' ? (n + (Number(n) === 1 ? ' person in the room now' : ' people in the room now')) : (n + ' في الغرفة دلوقتي')));

  }
  function rrRoomSettings() {
    var box = document.getElementById('rrInfo');
    if (!box) return;
    var r = ROOM.openRoom || {};
    if (!r.id) { for (var i = 0; i < ROOM.list.length; i++) if (String(ROOM.list[i].id) === String(ROOM.open)) r = ROOM.list[i]; }
    box.innerHTML = '';
    box.appendChild(el('div', 'rrttl', 'تعديل الغرفة'));
    box.appendChild(el('label', null, 'اسم الغرفة'));
    var ti = document.createElement('input');
    ti.type = 'text'; ti.id = 'rsTitle'; ti.maxLength = 60; ti.value = r.title || '';
    box.appendChild(ti);
    box.appendChild(el('label', null, 'اللغة'));
    var lg = document.createElement('select');
    lg.id = 'rsLang';
    LANGS.forEach(function (x) { lg.appendChild(new Option(x, x)); });
    var curL = String(r.language || '').split(/\s*\+\s*/)[0];
    lg.value = LANGS.indexOf(curL) >= 0 ? curL : (LANGS.indexOf('Deutsch') >= 0 ? 'Deutsch' : LANGS[0]);
    box.appendChild(lg);
    box.appendChild(el('label', null, 'المستوى'));
    var lv = document.createElement('select');
    lv.id = 'rsLevel';
    RLEVELS.forEach(function (x) { lv.appendChild(new Option(x[1], x[0])); });
    lv.value = r.level || 'any';
    box.appendChild(lv);
    box.appendChild(el('label', null, 'نوع الغرفة'));
    var kd = document.createElement('select');
    kd.id = 'rsKind';
    kd.appendChild(new Option('نصية بس', 'text'));
    kd.appendChild(new Option('صوتية', 'voice'));
    kd.value = r.kind === 'voice' ? 'voice' : 'text';
    box.appendChild(kd);
    var row = el('div', 'rcacts');
    var sv = el('button', 'rcact pri', 'احفظ');
    sv.type = 'button'; sv.id = 'rsSave';
    var cn = el('button', 'rcact', 'إلغاء');
    cn.type = 'button'; cn.id = 'rsCancel';
    row.appendChild(sv); row.appendChild(cn);
    box.appendChild(row);
    var st = el('div', 'rcstat', '');
    st.id = 'rsStat';
    box.appendChild(st);
    cn.addEventListener('click', function () { RS.open = false; rrInfoRender([]); });
    sv.addEventListener('click', async function () {
      sv.disabled = true;
      st.textContent = 'بنحفظ…';
      var patch = { title: (ti.value || '').trim(), language: lg.value, level: lv.value };
      var rr = await sb.from('rooms').update(patch).eq('id', ROOM.open);
      if (rr.error) { sv.disabled = false; st.textContent = rr.error.message; return; }
      try {
        if (ROOM.openRoom && String(ROOM.openRoom.id) === String(ROOM.open)) {
          ROOM.openRoom.title = patch.title;
          ROOM.openRoom.language = patch.language;
          ROOM.openRoom.level = patch.level;
        }
        for (var li = 0; li < ROOM.list.length; li++) {
          if (String(ROOM.list[li].id) === String(ROOM.open)) {
            ROOM.list[li].title = patch.title;
            ROOM.list[li].language = patch.language;
            ROOM.list[li].level = patch.level;
          }
        }
      } catch (e) {}
      var wantKind = (kd.value === 'voice') ? 'voice' : 'text';
      var hadKind = (r.kind === 'voice') ? 'voice' : 'text';
      if (wantKind !== hadKind) {
        try { await roomSetKind(ROOM.open, wantKind); } catch (e) {}
      }
      try { await roomsLoad(); } catch (e) {}
      sv.disabled = false;
      RS.open = false;
      try { roomPageRender(); } catch (e) {}
    });
  }
  async function presenceRefresh() {
    if (!state.session || !sb) return;
    try {
      var since = new Date(Date.now() - 90000).toISOString();
      var r = await sb.from('room_members').select('room_id,user_id,last_seen').gt('last_seen', since).limit(500);
      if (r.error) return;
      var titles = {};
      try {
        var rp = await sb.from('rooms_public').select('id,title');
        (rp.data || []).forEach(function (x) { titles[x.id] = x.title; });
      } catch (e) {}
      var next = {};
      (r.data || []).forEach(function (x) {
        if (!titles[x.room_id] && ROOM.list.length) {
          for (var i = 0; i < ROOM.list.length; i++) if (ROOM.list[i].id === x.room_id) titles[x.room_id] = ROOM.list[i].title;
        }
        next[x.user_id] = { room_id: x.room_id, title: titles[x.room_id] || '', last_seen: x.last_seen };
      });
      PRES = next;
      try { renderPeople(); } catch (e) {}
    } catch (e) {}
  }
  async function memberCard(uid) {
    if (!uid || !state.session) return;
    memberCardClose();
    RCP.uid = uid;
    var me = state.session.user.id;
    var ov = el('div', 'rcov');
    ov.id = 'rcOv';
    ov.addEventListener('click', function (ev) { if (ev.target === ov) memberCardClose(); });
    var box = el('div', 'rcbox');
    box.id = 'rcBox';
    ov.appendChild(box);
    document.body.appendChild(ov);
    RCP.ov = ov;
    box.appendChild(el('div', 'rcload', 'بنحمّل الكارت…'));

    var prof = null, mem = null, stt = null, room = null;
    try { var r1 = await sb.from('profiles_public').select('id,display_name,avatar_url,bio,german_level,native_language,country,level_de,level_fr,level_es,created_at,is_admin').eq('id', uid).maybeSingle(); prof = r1.data || null; admNote([prof]); heroNote([prof]); } catch (e) {}
    try { var r2 = await sb.from('room_members').select('room_id,user_id,joined_at,last_seen,role').eq('room_id', ROOM.open).eq('user_id', uid).maybeSingle(); mem = r2.data || null; } catch (e) {}
    try { var r3 = await sb.from('profile_stats').select('followers,following,friends').eq('id', uid).maybeSingle(); stt = r3.data || null; } catch (e) {}
    try { var r4 = await sb.from('rooms').select('id,owner_id,title,kind').eq('id', ROOM.open).maybeSingle(); room = r4.data || null; } catch (e) {}
    if (!RCP.ov || RCP.uid !== uid) return;

    var p = prof || roomWho(uid) || { id: uid };
    var isMe = uid === me;
    var ownerId = room && room.owner_id;
    var iAmOwner = ownerId === me;
    var role = (mem && mem.role) || 'member';
    box.innerHTML = '';

    var head = el('div', 'rchead');
    head.appendChild(socAvatar(p.avatar_url, p.display_name || 'عضو', true, uid));
    var hw = el('div', 'rcwho');
    hw.appendChild(el('div', 'rcname', (p.display_name || 'عضو') + (isMe ? ' (انت)' : '')));
    var myRole = rrMyRole();
    var tRole = rrRole(uid);
    var roleTxt = tRole === 'owner' ? 'OWNER' : (tRole === 'moderator' ? 'MODERATOR' : (tRole === 'guest' ? 'GUEST' : 'MEMBER'));
    hw.appendChild(el('span', 'rcrole' + (tRole === 'owner' ? ' own' : ''), roleTxt));
    var idRow = el('div', 'rcid');
    idRow.appendChild(el('span', null, 'ID: ' + rcShortId(uid)));
    var cp = el('button', 'rcmini', 'انسخ');
    cp.type = 'button';
    cp.addEventListener('click', async function () {
      try { await navigator.clipboard.writeText(rcShortId(uid)); cp.textContent = 'اتنسخ'; setTimeout(function () { cp.textContent = 'انسخ'; }, 1600); }
      catch (e) { cp.textContent = 'مش قادر'; }
    });
    idRow.appendChild(cp);
    hw.appendChild(idRow);
    var lv = PRES[uid];
    if (lv && lv.room_id && String(lv.room_id) === String(ROOM.open)) hw.appendChild(el('div', 'rcpres', 'دلوقتي في الغرفة'));
    head.appendChild(hw);
    var xb = el('button', 'rcx', '×');
    xb.type = 'button';
    xb.setAttribute('aria-label', 'اقفل');
    xb.addEventListener('click', memberCardClose);
    head.appendChild(xb);
    box.appendChild(head);

    if (p.bio) box.appendChild(el('div', 'rcbio', p.bio));

    var chips = [];
    COURSE_LANGS.forEach(function (cl) { var l2 = levelOf(p, cl[0]); if (l2) chips.push({ flag: cl[2], text: cl[1] + ' ' + l2 }); });
    if (p.native_language) chips.push({ flag: LANG_FLAGS[p.native_language] || '', text: p.native_language });
    if (p.country) chips.push({ flag: countryISO(p.country), text: p.country });
    if (chips.length) {
      var cw = el('div', 'pchips');
      chips.forEach(function (t) { cw.appendChild(chipNode(t)); });
      box.appendChild(cw);
    }

    var meta = el('div', 'rcmeta');
    function mrow(k, v) {
      if (!v) return;
      var r = el('div', 'rcmrow');
      r.appendChild(el('span', 'rck', k));
      r.appendChild(el('span', 'rcv', v));
      meta.appendChild(r);
    }
    mrow('في الغرفة من', rcAgo(mem && mem.joined_at));
    mrow('عضو في الموقع من', rcDate(p.created_at));
    mrow('آخر ظهور', mem && mem.last_seen ? rcAgo(mem.last_seen) : '');
    if (stt) mrow('متابع / يتابع / صديق', (stt.followers || 0) + ' / ' + (stt.following || 0) + ' / ' + (stt.friends || 0));
    box.appendChild(meta);

    if (isMe) {
      box.appendChild(el('div', 'rcnote', 'ده انت. تعديل بياناتك من البروفايل.'));
    } else {
      var acts = el('div', 'rcacts');
      var fol = !!SOC.following[uid];
      acts.appendChild(rcBtn(fol ? 'إلغاء المتابعة' : 'متابعة', fol ? 'on' : 'pri', async function (b) {
        b.disabled = true;
        try { await toggleFollow(uid); } catch (e) {}
        var f2 = !!SOC.following[uid];
        b.textContent = f2 ? 'إلغاء المتابعة' : 'متابعة';
        b.className = 'rcact ' + (f2 ? 'on' : 'pri');
        b.disabled = false;
      }));
      acts.appendChild(rcBtn('رسالة خاصة', '', function () {
        memberCardClose();
        try { panelOpen('dms'); dmOpen(uid); } catch (e) {}
      }));
      var muted = rcMuted(uid);
      acts.appendChild(rcBtn(muted ? 'شيل الكتم' : 'اكتم', muted ? 'on' : '', function (b) {
        if (MUTE[uid]) delete MUTE[uid]; else MUTE[uid] = 1;
        rcpSave();
        rcApplyAudio(uid);
        var m2 = rcMuted(uid);
        b.textContent = m2 ? 'شيل الكتم' : 'اكتم';
        b.className = 'rcact' + (m2 ? ' on' : '');
        try { roomPageRender(); } catch (e) {}
      }));
      var blocked = rcBlocked(uid);
      acts.appendChild(rcBtn(blocked ? 'شيل الحظر' : 'احظر', blocked ? 'on' : 'warn', function (b) {
        if (!blocked && b.getAttribute('data-armed') !== '1') { b.setAttribute('data-armed', '1'); b.textContent = 'متأكد؟ اضغط تاني'; return; }
        if (BLK[uid]) delete BLK[uid]; else BLK[uid] = 1;
        rcpSave();
        rcChatReset();
        var b2 = rcBlocked(uid);
        b.textContent = b2 ? 'شيل الحظر' : 'احظر';
        b.className = 'rcact' + (b2 ? ' on' : ' warn');
        try { roomPageRender(); } catch (e) {}
        rcStat(b2 ? 'اتحظر — مش هتشوف رسايله' : 'اتشال الحظر');
      }));
      acts.appendChild(rcBtn('امسح الشات عندي', '', function () {
        ROOM.msgs = [];
        try { roomPageRender(); } catch (e) {}
        memberCardClose();
      }));
      acts.appendChild(rcBtn('إبلاغ', 'warn', async function (b) {
        if (b.getAttribute('data-armed') !== '1') { b.setAttribute('data-armed', '1'); b.textContent = 'متأكد؟ اضغط تاني'; return; }
        b.disabled = true;
        var body = 'بلاغ عن ' + (p.display_name || 'عضو') + ' (ID ' + rcShortId(uid) + ') في غرفة ' + roomLabel(room) + ' — ' + new Date().toISOString();
        var rr = await sb.from('admin_messages').insert({ user_id: me, email: (state.session.user.email || ''), body: body });
        if (rr.error) { rcStat(rr.error.message); b.disabled = false; return; }
        b.textContent = 'اتبعت';
        rcStat('وصل البلاغ للإدارة');
      }));
      var canMod = iAmOwner || myRole === 'moderator';
      var canTouch = canMod && !(tRole === 'owner') && !(tRole === 'moderator' && !iAmOwner);
      if (canTouch) {
        if (iAmOwner) acts.appendChild(rcBtn(tRole === 'moderator' ? 'شيل MODERATOR' : 'خليه MODERATOR', '', async function (b) {
          b.disabled = true;
          var nr = (tRole === 'moderator') ? 'member' : 'moderator';
          var rr = await sb.from('room_members').update({ role: nr }).eq('room_id', ROOM.open).eq('user_id', uid).select('user_id,role');
          b.disabled = false;
          if (rr.error) { rcStat(rr.error.message); return; }
          if (!rr.data || !rr.data.length) { rcStat('السيرفر رفض التغيير (مفيش صلاحية) — التغيير ماوصلش.'); return; }
          rcStat(nr === 'moderator' ? 'بقى MODERATOR' : 'بقى عضو عادي');
          try { await roomsLoad(); } catch (e) {}
          setTimeout(function () { memberCard(uid); }, 800);
        }));
        acts.appendChild(rcBtn(tRole === 'guest' ? 'شيل GUEST' : 'خليه GUEST', '', async function (b) {
          b.disabled = true;
          var nr = (tRole === 'guest') ? 'member' : 'guest';
          var rr = await sb.from('room_members').update({ role: nr }).eq('room_id', ROOM.open).eq('user_id', uid).select('user_id,role');
          b.disabled = false;
          if (rr.error) { rcStat(rr.error.message); return; }
          if (!rr.data || !rr.data.length) { rcStat('السيرفر رفض التغيير (مفيش صلاحية) — التغيير ماوصلش.'); return; }
          rcStat(nr === 'guest' ? 'بقى GUEST — مش هيعرف يفتح المايك' : 'بقى عضو عادي');
          try { await roomsLoad(); } catch (e) {}
          setTimeout(function () { memberCard(uid); }, 800);
        }));
      }
      if (iAmOwner) {
        acts.appendChild(rcBtn('اطرده', 'warn', async function (b) {
          if (b.getAttribute('data-armed') !== '1') { b.setAttribute('data-armed', '1'); b.textContent = 'متأكد؟ اضغط تاني'; return; }
          b.disabled = true;
          var rr = await sb.from('room_members').delete().eq('room_id', ROOM.open).eq('user_id', uid);
          b.disabled = false;
          if (rr.error) { rcStat(rr.error.message); return; }
          rrKicksAdd(uid, p.display_name || '');
          rcStat('اتطرد من الغرفة');
          setTimeout(function () { memberCardClose(); try { roomPageRender(); } catch (e) {} }, 900);
        }));
        acts.appendChild(rcBtn('انقل الغرفة ليه', 'warn', async function (b) {
          if (b.getAttribute('data-armed') !== '1') { b.setAttribute('data-armed', '1'); b.textContent = 'متأكد؟ اضغط تاني'; return; }
          b.disabled = true;
          await sb.from('room_members').update({ role: 'moderator' }).eq('room_id', ROOM.open).eq('user_id', me);
          await sb.from('room_members').update({ role: 'owner' }).eq('room_id', ROOM.open).eq('user_id', uid);
          var rr = await sb.from('rooms').update({ owner_id: uid }).eq('id', ROOM.open);
          b.disabled = false;
          if (rr.error) { rcStat(rr.error.message); return; }
          rcStat('الغرفة بقت باسمه');
          setTimeout(function () { memberCardClose(); try { roomPageRender(); } catch (e) {} }, 900);
        }));
      }
      box.appendChild(acts);
      if (room && room.kind === 'voice') {
        var vw = el('div', 'rcvol');
        vw.appendChild(el('span', 'rck', 'الصوت'));
        var sl = document.createElement('input');
        sl.type = 'range'; sl.min = '0'; sl.max = '100'; sl.value = String(rcVol(uid));
        var vlab = el('span', 'rcv', rcVol(uid) + '%');
        sl.addEventListener('input', function () {
          VOL[uid] = Number(sl.value);
          rcpSave();
          rcApplyAudio(uid);
          vlab.textContent = sl.value + '%';
        });
        vw.appendChild(sl);
        vw.appendChild(vlab);
        box.appendChild(vw);
      }
    }
    var stl = el('div', 'rcstat', '');
    stl.id = 'rcStat';
    box.appendChild(stl);
  }

  function roomPageMount() {
    if (document.getElementById('pageRoom')) return;
    var main = document.querySelector('main');
    if (!main) return;
    var page = document.createElement('div');
    page.className = 'page';
    page.setAttribute('data-route', 'room');
    page.id = 'pageRoom';
    var sec = document.createElement('section');
    var wrap = el('div', 'rrwrap');
    wrap.id = 'roomPageBody';
    sec.appendChild(wrap);
    page.appendChild(sec);
    main.appendChild(page);
  }

  function roomPageSkeleton() {
    var box = document.getElementById('roomPageBody');
    if (!box) return null;
    if (box.getAttribute('data-built') === '1') return box;
    box.setAttribute('data-built', '1');
    box.innerHTML = '';

    var bar = el('div', 'rrbar');
    var mic = el('button', 'rrbtn on');
    mic.type = 'button'; mic.id = 'rrMic'; mic.title = 'المايك';
    mic.innerHTML = rrIcon('mic');
    mic.addEventListener('click', async function () {
      if (!V.room) return;
      if (!V.local) { roomPageRender(); vGo(); return; }
      V.muted = !V.muted;
      V.local.getAudioTracks().forEach(function (t) { t.enabled = !V.muted; });
      roomPageRender();
      await vPublish();
      roomPageRender();
    });
    var cam = el('button', 'rrbtn');
    cam.type = 'button'; cam.id = 'rrCam'; cam.title = 'الكاميرا';
    cam.innerHTML = rrIcon('cam');
    cam.addEventListener('click', function () { vToggleCam(); });
    var mir = el('button', 'rrbtn' + (RR.mirror ? ' on' : ''), '\u21c4');
    mir.type = 'button'; mir.id = 'rrMirror'; mir.title = I18N.lang === 'en' ? 'Mirror my video' : 'مرايا';
    mir.setAttribute('data-noi18n', '1');
    mir.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); vMirrorToggle(); });
    var sh = el('button', 'rrbtn');
    sh.type = 'button'; sh.id = 'rrShare'; sh.title = 'مشاركة الشاشة';
    sh.innerHTML = rrIcon('share');
    sh.addEventListener('click', function () { vToggleShare(); });
    var lv = el('button', 'rrbtn leave');
    lv.type = 'button'; lv.id = 'rrLeave'; lv.title = 'خروج';
    lv.innerHTML = rrIcon('leave');
    lv.addEventListener('click', function () { lv.disabled = true; roomPageLeave(); });
    var ap = el('button', 'rrbtn');
    ap.type = 'button'; ap.id = 'rrApps'; ap.title = 'التطبيقات والأدوات';
    ap.textContent = '\u25a6';
    ap.addEventListener('click', function () { rrAppsToggle(); });
    bar.appendChild(mic); bar.appendChild(cam);
    bar.appendChild(mir); bar.appendChild(sh); bar.appendChild(ap); bar.appendChild(lv);

    var meta = el('div', 'rrmeta');
    var nm = el('div', 'rrname'); nm.id = 'rrName'; meta.appendChild(nm);
    var sub = el('div', 'rrmsub'); sub.id = 'rrSub'; meta.appendChild(sub);
    bar.appendChild(meta);

    var tm = el('div', 'rrtimer', '00:00');
    tm.id = 'rrTimer';
    bar.appendChild(tm);
    box.appendChild(bar);

    var rrbody = el('div', 'rrbody');
    rrbody.id = 'rrBody';
    var rrside = el('div', 'rrside');
    rrside.id = 'rrSide';
    var rrInfo = el('div', 'rrinfo');
    rrInfo.id = 'rrInfo';
    rrside.appendChild(rrInfo);
    var rrmain = el('div', 'rrmain');
    rrmain.id = 'rrMain';
    box.appendChild(rrbody);
    rrbody.appendChild(rrside);
    rrbody.appendChild(rrmain);

    var stage = el('div', 'rrstage');
    stage.id = 'rrStage';
    var big = el('div', 'rrbig');
    big.id = 'rrBig';
    stage.appendChild(big);
    var who = el('div', 'rrwho');
    who.id = 'rrWho';
    stage.appendChild(who);
    var s2 = el('div', 'rrsub');
    s2.id = 'rrSub2';
    stage.appendChild(s2);
    var act = el('div', 'rractions');
    act.id = 'rrActions';
    stage.appendChild(act);
    rrmain.appendChild(stage);

    var tiles = el('div', 'rrtiles');
    tiles.id = 'rrTiles';
    /* tiles live in the side column now */

    var chat = el('div', 'rrchat');
    var cmsgs = el('div', 'rrchatmsgs');
    cmsgs.id = 'rrChatMsgs';
    chat.appendChild(cmsgs);
    var comp = el('div', 'rrcompose');
    var ta = document.createElement('textarea');
    ta.id = 'rrInput'; ta.rows = 1; ta.placeholder = 'اكتب رسالة للغرفة…'; ta.maxLength = 2000;
    var send = el('button', 'btn primary', 'ابعت');
    send.type = 'button'; send.id = 'rrSend';
    var doSend = async function () {
      var v = (ta.value || '').trim();
      if (!v) return;
      send.disabled = true;
      var res = await roomSend(v);
      send.disabled = false;
      if (res.error) { setStatus(q('#rrStatus'), res.error, 'no'); return; }
      ta.value = '';
      ta.focus();
      roomPageRender();
    };
    send.addEventListener('click', doSend);
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); }
    });
    comp.appendChild(ta); comp.appendChild(send);
    chat.appendChild(comp);
    var st = el('div', 'status');
    st.id = 'rrStatus';
    chat.appendChild(st);
    rrside.appendChild(tiles);
    rrside.appendChild(chat);
    return box;
  }

  var RPROF = {};
  function rrProfile(id) {
    if (!id) return {};
    var p = roomWho(id);
    if (p && (p.avatar_url || p.display_name)) return p;
    if (RPROF[id]) return RPROF[id];
    if (p) return p;
    if (state.session && id === state.session.user.id) {
      return { id: id, display_name: displayName(), avatar_url: state.me && state.me.avatar_url };
    }
    return {};
  }

  async function rrHydrate(ids) {
    if (!sb) return;
    var miss = (ids || []).filter(function (id) { return id && !RPROF[id] && !((roomWho(id) || {}).avatar_url); });
    if (!miss.length) return;
    miss.forEach(function (id) { RPROF[id] = RPROF[id] || { id: id }; });
    try {
      var r = await sb.from('profiles_public').select('id,display_name,avatar_url,is_admin').in('id', miss);
      admNote(r.data); heroNote(r.data);
      (r.data || []).forEach(function (p) { RPROF[p.id] = { id: p.id, display_name: p.display_name, avatar_url: p.avatar_url }; });
      try { roomPageRender(); } catch (e) {}
    } catch (e) {}
  }

  function rrVideoFor(id) {
    if (!id) return null;
    if (state.session && id === state.session.user.id) {
      if (V.shareOn && V.share) return V.share;
      if (V.camOn && V.cam) return V.cam;
      return null;
    }
    return V.vstreams[id] || null;
  }

  function roomPresenceStart() {
    roomPresenceStop();
    if (!ROOM.open || !state.session || !sb) return;
    var uid = state.session.user.id;
    var rid = ROOM.open;
    var ch = null;
    try { ch = sb.channel('presence-room-' + rid, { config: { presence: { key: uid } } }); } catch (e) { return; }
    RR.pres = ch;
    var sync = function () {
      try { RR.presIds = ch.presenceState() || {}; } catch (e) { RR.presIds = {}; }
      roomPageRender();
    };
    ch.on('presence', { event: 'sync' }, sync)
      .on('presence', { event: 'join' }, sync)
      .on('presence', { event: 'leave' }, sync)
      .subscribe(function (status) {
        if (status === 'SUBSCRIBED') {
          RR.presOk = true;
          try { ch.track({ user_id: uid, at: Date.now() }); } catch (e) {}
          roomPageRender();
        }
      });
  }
  function roomPresenceStop() {
    var ch = RR.pres;
    RR.pres = null; RR.presIds = {}; RR.presOk = false;
    if (!ch) return;
    try { ch.untrack(); } catch (e) {}
    try { sb.removeChannel(ch); } catch (e) {}
  }
  function rrPresenceIds() { return Object.keys(RR.presIds || {}); }

  function rrShowFull(isMeActive, active, isScreen) {
    if (!active) return false;
    if (isMeActive) return !!(V.shareOn || V.camOn);
    return !!isScreen || !!V.vstreams[active];
  }

  function rrConnState() {
    if (!V.room) return 'idle';
    var ids = Object.keys(V.pcs);
    if (!ids.length) return (V.peers && V.peers.length) ? 'connecting' : 'alone';
    var anyFail = false, anyOk = false;
    ids.forEach(function (k) {
      var st = V.pcs[k].connectionState;
      if (st === 'connected') anyOk = true;
      if (st === 'failed' || st === 'disconnected' || st === 'closed') anyFail = true;
    });
    if (anyOk) return 'ok';
    return anyFail ? 'failed' : 'connecting';
  }

  function roomPageRender() {
    var box = roomPageSkeleton();
    if (!box) return;
    var me = state.session ? state.session.user.id : null;
    var room = null;
    for (var i = 0; i < ROOM.list.length; i++) if (ROOM.list[i].id === ROOM.open) room = ROOM.list[i];
    if (!room) room = ROOM.openRoom;
    var voice = !!(room && room.kind === 'voice');

    var nm = document.getElementById('rrName');
    if (nm) { var nmT = roomName(room); nm.textContent = nmT; nm.style.display = nmT ? '' : 'none'; }
    var sub = document.getElementById('rrSub');
    var liveN = room ? (ROOM.members[room.id] || []).length : 0;
    if (RR.presOk) liveN = Math.max(1, rrPresenceIds().length);
    if (sub) sub.textContent = room ? [voice ? rrTr('صوتية') : rrTr('نصية'), roomLangDisplay(room.language), rrTr(roomLevelLabel(room.level)), liveN + '/' + (room.capacity || 0)].filter(Boolean).join(' · ') : '';
    var tm = document.getElementById('rrTimer');
    if (tm) tm.textContent = rrFmt(ROOM.enteredAt ? Date.now() - ROOM.enteredAt : 0);

    var mic = document.getElementById('rrMic');
    if (mic) {
      mic.className = 'rrbtn' + (V.local ? (V.muted ? ' off' : ' on') : '');
      mic.innerHTML = rrIcon(V.muted ? 'micOff' : 'mic');
      mic.disabled = !voice;
      mic.title = !voice ? 'غرفة نصية — مفيش صوت' : (V.local ? (V.muted ? 'شغّل المايك' : 'اكتم المايك') : 'شغّل المايك');
    }
    var cam = document.getElementById('rrCam');
    if (cam) {
      cam.className = 'rrbtn' + (V.camOn ? ' on' : '');
      cam.disabled = !voice;
      cam.title = voice ? (V.camOn ? 'اقفل الكاميرا' : 'شغّل الكاميرا') : 'غرفة نصية — مفيش كاميرا';
    }
    var sh = document.getElementById('rrShare');
    if (sh) {
      sh.className = 'rrbtn' + (V.shareOn ? ' on' : '');
      sh.disabled = !voice;
      sh.title = voice ? (V.shareOn ? 'اقفل المشاركة' : 'شارك الشاشة') : 'غرفة نصية — مفيش مشاركة';
    }

    var ids = [];
    if (me) ids.push(me);
    (V.peers || []).forEach(function (p) { if (p.user_id !== me && ids.indexOf(p.user_id) < 0) ids.push(p.user_id); });
    if (voice && RR.presOk) {
      ids = [];
      if (me) ids.push(me);
      rrPresenceIds().forEach(function (k) { if (ids.indexOf(k) < 0) ids.push(k); });
    }
    if (!voice && room && ROOM.members[room.id]) {
      ids = ROOM.members[room.id].map(function (m) { return m.user_id; });
    }
    try { rrHydrate(ids); } catch (e) {}
    var active = null;
    for (var k = 0; k < ids.length; k++) if (V.speak[ids[k]]) { active = ids[k]; break; }
    if (!active) active = me || (ids[0] || null);

    var p = rrProfile(active);
    var isMeActive = active && me && active === me;
    var label = isMeActive ? 'انت' : (p.display_name || 'عضو');
    var big = document.getElementById('rrBig');
    if (big) {
      var isScreen = (isMeActive && V.shareOn) || (!isMeActive && V.vkind[active] === 'screen');
      var fsOn = rrShowFull(isMeActive, active, isScreen);
      big.className = 'rrbig' + (isScreen ? ' wide' : '') + (active && V.speak[active] ? ' speak' : '') + (fsOn ? ' fs' : '');
      var _bar = document.querySelector('#pageRoom .rrbar');
      if (_bar) {
        _bar.classList.toggle('fsbar', !!fsOn);
        document.body.style.paddingTop = fsOn ? '' : (_bar.offsetHeight + 'px');
      }
      var stream = rrVideoFor(active);
      if (stream) {
        var v = document.getElementById('rrVid');
        if (!v) {
          v = document.createElement('video');
          v.id = 'rrVid'; v.autoplay = true; v.playsInline = true;
          big.innerHTML = '';
          big.appendChild(v);
        } else if (v.parentNode !== big) {
          big.innerHTML = '';
          big.appendChild(v);
        }
        v.muted = !!isMeActive;
        try { v.classList.toggle('mirror', !!RR.mirror && !!isMeActive); } catch (e) {}
        if (RR.vidFor !== active) { try { v.srcObject = stream; } catch (e) {} RR.vidFor = active; }
        var _fab = document.getElementById('circleBtn');
        if (_fab) _fab.style.display = fsOn ? 'none' : '';
        if (fsOn && !document.getElementById('rrFsClose')) {
          var fx = el('button', 'rrfsx', '✕');
          fx.type = 'button'; fx.id = 'rrFsClose'; fx.title = 'اقفل العرض الكبير';
          fx.addEventListener('click', function () {
            if (V.shareOn) { vToggleShare(); } else if (V.camOn) { vToggleCam(); }
          });
          big.appendChild(fx);
          var fb = document.getElementById('rrFlip');
          if (!fb) {
            fb = el('button', 'rrflip' + (RR.mirror ? ' on' : ''), '\u21c4');
            fb.type = 'button'; fb.id = 'rrFlip';
            fb.title = I18N.lang === 'en' ? 'Mirror my video' : 'مرايا';
            fb.setAttribute('aria-label', 'mirror');
            fb.setAttribute('data-noi18n', '1');
            fb.addEventListener('click', function (ev) { ev.preventDefault(); ev.stopPropagation(); vMirrorToggle(); });
            big.appendChild(fb);
          } else {
            fb.className = 'rrflip' + (RR.mirror ? ' on' : '');
            fb.setAttribute('aria-pressed', RR.mirror ? 'true' : 'false');
          }
        } else if (!fsOn && document.getElementById('rrFsClose')) {
          document.getElementById('rrFsClose').remove();
        }
      } else {
        if (document.getElementById('rrVid')) { var old = document.getElementById('rrVid'); old.srcObject = null; old.remove(); }
        RR.vidFor = null;
        var img = big.querySelector('img');
        if (p.avatar_url) {
          if (!img || img.getAttribute('src') !== p.avatar_url) {
            big.innerHTML = '';
            var im = document.createElement('img');
            im.src = p.avatar_url; im.alt = '';
            big.appendChild(im);
          }
        } else {
          var initial = (label || '؟').trim().charAt(0).toUpperCase();
          if (!big.firstChild || big.firstChild.nodeType !== 3 || big.textContent !== initial) {
            big.innerHTML = '';
            big.appendChild(document.createTextNode(initial));
          }
        }
      }
    }
    var who = document.getElementById('rrWho');
    if (who) who.textContent = label;
    var s2 = document.getElementById('rrSub2');
    if (s2) {
      var txt = '';
      var conn = rrConnState();
      if (!voice) txt = 'غرفة نصية · اتكلم في الشات تحت';
      else if (conn === 'failed') txt = 'مش قادر أوصل بالصوت — الشبكة سادة الاتصال. جرّب تشغّل المايك تاني.';
      else if (conn === 'connecting') txt = 'بيتصل…';
      else if (active && V.speak[active]) txt = 'بيتكلم دلوقتي';
      else if (V.camOn || V.shareOn) txt = V.shareOn ? 'بتشارك شاشتك' : 'الكاميرا شغالة';
      else txt = V.local ? 'ساكت' : 'المايك مقفول — دوس على المايك عشان تتكلم';
      s2.textContent = txt;
      s2.className = 'rrsub' + (conn === 'failed' ? ' bad' : '');
    }

    var act = document.getElementById('rrActions');
    if (act) {
      act.innerHTML = '';
      if (voice && V.needAllow) {
        var allow = el('button', 'btn primary', 'شغّل المايك');
        allow.type = 'button'; allow.id = 'rrAllow';
        allow.addEventListener('click', function () { allow.disabled = true; vGo(); });
        act.appendChild(el('div', 'pnote', 'دي أول مرة تدخل غرفة صوتية. لما تدوس «شغّل المايك» المتصفح هيسألك تسمح بالمايك.'));
        act.appendChild(allow);
      } else if (voice && V.err) {
        act.appendChild(el('div', 'verr', V.err));
        var retry = el('button', 'btn-s', 'جرّب المايك تاني');
        retry.type = 'button'; retry.id = 'rrRetry';
        retry.addEventListener('click', function () { retry.disabled = true; vGo(); });
        act.appendChild(retry);
      }
      if (!voice) {
        var tb = el('div', 'rrtextnote');
        tb.id = 'rrTextNote';
        tb.appendChild(el('div', 'rrtexttitle', 'دي غرفة نصية — مفيش صوت ولا كاميرا فيها'));
        tb.appendChild(el('div', 'rrtextsub', 'الكلام هنا بالكتابة في الشات تحت. عشان تتكلم بالصوت، حوّلها لغرفة صوتية.'));
        act.appendChild(tb);
        if (room && me && room.owner_id === me) {
          var mk = el('button', 'btn primary', 'حوّلها لغرفة صوتية');
          mk.type = 'button'; mk.id = 'rrMakeVoice';
          mk.addEventListener('click', async function () {
            mk.disabled = true;
            mk.textContent = 'بيحوّلها…';
            await roomSetKind(room.id, 'voice');
          });
          act.appendChild(mk);
        }
      }
      if (voice && room && me && room.owner_id === me) {
        var mt = el('button', 'btn-s', rrTr('حوّلها لغرفة نصية'));
        mt.type = 'button'; mt.id = 'rrMakeText';
        mt.addEventListener('click', async function () {
          mt.disabled = true; mt.textContent = rrTr('بيحوّلها…');
          await roomSetKind(room.id, 'text');
        });
        act.appendChild(mt);
      }
      if (V.camErr) act.appendChild(el('div', 'verr', V.camErr));
      var stg = document.querySelector('#pageRoom .rrstage');
      if (stg) stg.classList.toggle('hide', !act.children.length);
    }

    if (room && room.id) rrEnsureRoles(room.id);
    var tiles = document.getElementById('rrTiles');
    if (tiles) {
      tiles.innerHTML = '';
      ids.forEach(function (id) {
        var isMe = id === me;
        var row = null;
        (V.peers || []).forEach(function (x) { if (x.user_id === id) row = x; });
        var prof = rrProfile(id);
        var t = el('div', 'rrtile' + (V.speak[id] ? ' speak' : ''));
        t.setAttribute('data-user', id);
        var tstream = rrVideoFor(id);
        if (tstream) {
          var tv = document.createElement('video');
          tv.autoplay = true; tv.playsInline = true; tv.muted = !!isMe;
          tv.className = 'rrtvid';
          try { tv.srcObject = tstream; } catch (e) {}
          t.appendChild(tv);
        } else {
          t.appendChild(socAvatar(prof.avatar_url, isMe ? (displayName() || 'انت') : prof.display_name, false, id));
        }
        t.appendChild(el('div', 'rrtname', isMe ? 'انت' : (prof.display_name || 'عضو')));
        var rtag = rrRoleTag(id);
        if (rtag) t.appendChild(el('span', 'rrtag' + rtag.c, rtag.t));
        var stt = '';
        if (voice) {
          if (isMe ? V.muted : !!(row && row.muted)) stt = 'المايك مكتوم';
          else stt = { connected: 'متصل', connecting: 'بيتصل…', failed: 'مش قادر يتصل', 'no-mic': 'من غير مايك' }[vState(id, isMe, row)] || '';
        } else {
          stt = 'في الغرفة';
        }
        t.appendChild(el('div', 'rrtst', stt));
        if (rcMuted(id)) t.classList.add('rmuted');
        t.addEventListener('click', function () { memberCard(id); });
        tiles.appendChild(t);
      });
      var seatCap = Math.min(Math.max(Number(room && room.capacity) || 4, 2), 6);
      var seatFree = Math.max(0, seatCap - ids.length);
      for (var si = 0; si < seatFree; si++) {
        var se = el('div', 'rrtile empty');
        se.appendChild(el('div', 'rrseatempty'));
        tiles.appendChild(se);
      }
    }

    rrInfoRender(ids);

    var cm = document.getElementById('rrChatMsgs');
    if (cm) {
      var have = Number(cm.getAttribute('data-count') || '0');
      if (ROOM.msgs.length < have) { cm.innerHTML = ''; have = 0; }
      for (var j = have; j < ROOM.msgs.length; j++) {
        var m = ROOM.msgs[j];
        var mu = (m.user_id !== me) && rcMuted(m.user_id);
        var b = el('div', 'dmb ' + (m.user_id === me ? 'me' : 'them') + (mu ? ' rmuted' : '') + (rcBlocked(m.user_id) ? ' rblk' : ''));
        if (m.user_id !== me) {
          var tg2 = rrRoleTag(m.user_id);
          var meta2 = el('div', 'rmeta tap');
          var who2 = roomWho(m.user_id) || {};
          var av2 = socAvatar((rrProfile(m.user_id) || {}).avatar_url, who2.display_name || 'عضو');
          av2.classList.add('avxs');
          meta2.appendChild(av2);
          meta2.appendChild(document.createTextNode((who2.display_name || 'عضو') + (tg2 ? ' · ' + tg2.t : '') + (mu ? ' · مكتوم' : '')));
          meta2.addEventListener('click', (function (u2) { return function () { memberCard(u2); }; })(m.user_id));
          b.appendChild(meta2);
        }
        b.appendChild(document.createTextNode(m.body));
        b.appendChild(el('time', null, fmtTime(m.created_at)));
        var mrole = rrMyRole();
        var canDel = (m.user_id === me) || mrole === 'owner' || mrole === 'moderator' || !!(state.me && state.me.is_admin);
        if (canDel || m.user_id !== me) {
          var mact = el('div', 'modact');
          if (canDel) {
            var dbtn = el('button', 'modbtn', '✕');
            dbtn.type = 'button';
            dbtn.title = pbEn() ? 'Delete message' : 'احذف الرسالة';
            dbtn.addEventListener('click', (function (mm, bt) {
              return function (ev) {
                ev.stopPropagation();
                if (bt.getAttribute('data-armed') !== '1') {
                  bt.setAttribute('data-armed', '1');
                  bt.classList.add('arm');
                  bt.textContent = pbEn() ? 'sure?' : 'متأكد؟';
                  return;
                }
                bt.disabled = true;
                modDelMsg(mm.id);
              };
            })(m, dbtn));
            mact.appendChild(dbtn);
          }
          if (m.user_id !== me) {
            var rbtn = el('button', 'modbtn', '⚑');
            rbtn.type = 'button';
            rbtn.title = pbEn() ? 'Report to admin' : 'بلّغ الأدمن';
            rbtn.addEventListener('click', (function (mm, bt) {
              return function (ev) {
                ev.stopPropagation();
                if (bt.getAttribute('data-armed') !== '1') {
                  bt.setAttribute('data-armed', '1');
                  bt.classList.add('arm');
                  bt.textContent = pbEn() ? 'report?' : 'بلّغ؟';
                  return;
                }
                bt.disabled = true;
                modReport(mm);
              };
            })(m, rbtn));
            mact.appendChild(rbtn);
          }
          b.appendChild(mact);
        }
        cm.appendChild(b);
      }
      if (!ROOM.msgs.length && !cm.querySelector('.pnote')) cm.appendChild(roomNote('لسه مفيش كلام. ابدأ انت.'));
      cm.setAttribute('data-count', String(ROOM.msgs.length));
      cm.scrollTop = cm.scrollHeight;
    }
  }

  function vRefreshCamCount() {
    try {
      navigator.mediaDevices.enumerateDevices().then(function (ds) {
        var n = ds.filter(function (d) { return d.kind === 'videoinput'; }).length;
        if (n !== RR.camCount) { RR.camCount = n; try { roomPageRender(); } catch (e) {} }
      });
    } catch (e) {}
  }
  function vMediaState() {
    if (V.camOn) { try { vRefreshCamCount(); } catch (e) {} }
    var kind = V.shareOn ? 'screen' : (V.camOn ? 'cam' : 'off');
    try { vSend('media', null, { kind: kind }); } catch (e) {}
    roomPageRender();
  }

  async function vAttachVideo(track, stream) {
    var ids = Object.keys(V.pcs);
    for (var i = 0; i < ids.length; i++) {
      var pc = V.pcs[ids[i]];
      var sender = null;
      pc.getSenders().forEach(function (s) { if (s.track && s.track.kind === 'video') sender = s; });
      if (sender) {
        try { await sender.replaceTrack(track); } catch (e) {}
      } else {
        try { pc.addTrack(track, stream); } catch (e) {}
        try {
          if (pc.signalingState === 'stable') {
            var o = await pc.createOffer();
            await pc.setLocalDescription(o);
            await vSend('offer', ids[i], { sdp: pc.localDescription });
          }
        } catch (e) {}
      }
    }
    RR.vidFor = null;
  }


  function vMirrorToggle() {
    RR.mirror = !RR.mirror;
    try { roomPageRender(); } catch (e) {}
    try { vMediaState(); } catch (e) {}
    try {
      var mb = document.getElementById('rrMirror');
      if (mb) { mb.className = 'rrbtn' + (RR.mirror ? ' on' : ''); mb.setAttribute('aria-pressed', RR.mirror ? 'true' : 'false'); }
      var fb = document.getElementById('rrFlip');
      if (fb) { fb.className = 'rrflip' + (RR.mirror ? ' on' : ''); fb.setAttribute('aria-pressed', RR.mirror ? 'true' : 'false'); }
      var v = document.getElementById('rrVid');
      if (v) v.classList.toggle('mirror', !!RR.mirror);
    } catch (e) {}
  }
  async function vToggleCam() {
    if (!V.room) return;
    if (rrMyRole() === 'guest') { V.camErr = 'انت ضيف في الغرفة — الكاميرا للمشرفين والأعضاء بس.'; roomPageRender(); return; }
    if (V.camOn) { vStopCam(); vMediaState(); return; }
    try {
      V.cam = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
    } catch (e) {
      V.camErr = 'المتصفح مش سامح بالكاميرا. اسمح بها من إعدادات الموقع وجرب تاني.';
      roomPageRender();
      return;
    }
    V.camErr = '';
    V.camOn = true;
    var t = V.cam.getVideoTracks()[0];
    if (t) t.onended = function () { vStopCam(); roomPageRender(); };
    try {
      var ds = await navigator.mediaDevices.enumerateDevices();
      RR.camCount = ds.filter(function (d) { return d.kind === 'videoinput'; }).length;
    } catch (e) { RR.camCount = 0; }
    await vAttachVideo(t, V.cam);
    vMediaState();
  }

  function vStopCam() {
    V.camOn = false;
    if (V.cam) { V.cam.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); V.cam = null; }
    if (!V.shareOn) {
      Object.keys(V.pcs).forEach(function (id) {
        V.pcs[id].getSenders().forEach(function (s) {
          if (s.track && s.track.kind === 'video') { try { s.replaceTrack(null); } catch (e) {} }
        });
      });
    }
    RR.vidFor = null;
  }

  async function vToggleShare() {
    if (!V.room) return;
    if (rrMyRole() === 'guest') { V.camErr = 'انت ضيف في الغرفة — مشاركة الشاشة للمشرفين والأعضاء بس.'; roomPageRender(); return; }
    if (V.shareOn) { vStopShare(); vMediaState(); return; }
    var s = null;
    try { s = await navigator.mediaDevices.getDisplayMedia({ video: true }); }
    catch (e) {
      V.camErr = 'مشاركة الشاشة اتلغت أو المتصفح رفضها.';
      roomPageRender();
      return;
    }
    V.share = s;
    V.shareOn = true;
    V.camErr = '';
    var t = s.getVideoTracks()[0];
    if (t) t.onended = function () { vStopShare(); roomPageRender(); };
    await vAttachVideo(t, s);
    vMediaState();
  }

  function vStopShare() {
    V.shareOn = false;
    if (V.share) { V.share.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} }); V.share = null; }
    var back = V.camOn && V.cam ? V.cam.getVideoTracks()[0] : null;
    Object.keys(V.pcs).forEach(function (id) {
      V.pcs[id].getSenders().forEach(function (s) {
        if (s.track && s.track.kind === 'video') { try { s.replaceTrack(back || null); } catch (e) {} }
      });
    });
    RR.vidFor = null;
  }

  async function roomPageEnter(id) {
    ROOM.view = 'room';
    ROOM.open = id;
    try { document.body.classList.add('rrpage'); } catch (e) {}
    ROOM.msgs = [];
    ROOM.enteredAt = Date.now();
    ROOM.openRoom = null;
    rrStartClock();
    if (!V.startAt) V.startAt = Date.now();
    try {
      var rr = await sb.from('rooms_public').select('id,owner_id,title,language,level,capacity,kind,created_at,members,owner_name,empty_since,keep_alive').eq('id', id).maybeSingle();
      if (rr && rr.data) ROOM.openRoom = rr.data;
    } catch (e) {}
    roomsRender();
    await roomsLoad();
    var res = await roomEnter(id);
    if (res && res.error && !state.session) { ROOM.view = 'grid'; ROOM.open = null; return; }
    if (res && res.error) {
      ROOM.view = 'grid'; ROOM.open = null; V.startAt = 0; ROOM.enteredAt = 0;
      roomHeartbeatStop();
      rrStopClock();
      location.hash = '#/rooms';
      setTimeout(function () { setStatus(q('#roomStatus'), res.error, 'no'); }, 250);
      return;
    }
    await roomsLoad();
    roomsRender();
    roomHeartbeatStart();
    roomPresenceStart();
    await rrLoadRoles(id);
    rrRoomLive(id);
    try { wbJoin(); } catch (e) {}
    vMaybeStart();
    roomPageRender();
    rrFabDock('room');
  }

  function rrRoomLive(id) {
    if (!sb) return;
    try { if (ROOM.rrChan) { sb.removeChannel(ROOM.rrChan); ROOM.rrChan = null; } } catch (e) {}
    try {
      ROOM.rrChan = sb.channel('roomlive-' + id)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: 'room_id=eq.' + id }, function () {
          rrLoadRoles(id).then(function () {
            try { roomPageRender(); } catch (e) {}
            try { rrInfoRender(rrPresenceIds()); } catch (e) {}
          });
          rrRefreshRoom(id);
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'rooms', filter: 'id=eq.' + id }, function (payload) {
          try { if (payload && payload.new) rrApplyRoom(payload.new); } catch (e) {}
          rrRefreshRoom(id);
          try { roomPageRender(); } catch (e) {}
        })
        .subscribe();
    } catch (e) {}
  }

  async function roomPageLeave() {
    var id = ROOM.open;
    rrStopClock();
    try { if (ROOM.rrChan) { sb.removeChannel(ROOM.rrChan); ROOM.rrChan = null; } } catch (e) {}
    roomHeartbeatStop();
    roomPresenceStop();
    await vStop();
    if (id && state.session) {
      try { await sb.from('room_members').update({ last_seen: new Date(0).toISOString() }).eq('room_id', id).eq('user_id', state.session.user.id); } catch (e) {}
    }
    ROOM.open = null; ROOM.msgs = []; ROOM.view = 'grid'; ROOM.menu = null; ROOM.enteredAt = 0;
    try { document.body.classList.remove('rrpage'); } catch (e) {}
    rrFabDock('page');
    try { wbLeave(); } catch (e) {}
    roomUnsubscribe();
    location.hash = '#/rooms';
  }

  window.__rrState = function () {
    return {
      room: V.room, camOn: V.camOn, shareOn: V.shareOn, muted: V.muted, local: !!V.local,
      vstreams: Object.keys(V.vstreams), streams: Object.keys(V.streams),
      peers: (V.peers || []).map(function (p) { return p.user_id; }),
      speak: Object.keys(V.speak).filter(function (k) { return V.speak[k]; }),
      pcs: Object.keys(V.pcs).map(function (k) {
        return { id: k, state: V.pcs[k].connectionState, recv: V.pcs[k].getReceivers().map(function (r) { return r.track ? r.track.kind : 'none'; }) };
      })
    };
  };

  function openRoomTab(id) {
    var url = location.origin + location.pathname + '#/room/' + id;
    var w = null;
    try { w = window.open(url, '_blank'); } catch (e) { w = null; }
    if (!w) location.href = url;
  }

  function roomPageUnloadWire() {
    if (window.__rrUnloadWired) return;
    window.__rrUnloadWired = true;
    window.addEventListener('pagehide', function () { roomHeartbeatStop(); roomPresenceStop(); roomLeaveBeacon(); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && ROOM.open && ROOM.view === 'room') { roomTouch(); }
    });
  }

  function roomRoute() {
    roomsMount();
    roomPageMount();
    roomPageUnloadWire();
    var r = routeName();
    if (r === 'room') { location.hash = '#/rooms'; return; }
    var isRoom = r.indexOf('room/') === 0;
    var pg = document.getElementById('pageRoom');
    if (pg) pg.classList.toggle('on', isRoom);
    if (!isRoom) {
      try { document.body.classList.remove('rrpage'); } catch (e) {}
      rrFabDock('page');
      document.body.style.paddingTop = '';
      if (ROOM.view === 'room') { ROOM.view = 'grid'; ROOM.open = null; }
      return;
    }
    var others = document.querySelectorAll('.page[data-route]');
    for (var i = 0; i < others.length; i++) {
      if (others[i].id !== 'pageRoom') others[i].classList.remove('on');
    }
    var fab = document.getElementById('circleBtn');
    if (fab) { fab.style.display = ''; fab.classList.add('up'); }
    var navLink = document.querySelector('#nav .inner a[data-r="rooms"]');
    if (navLink) {
      var links = document.querySelectorAll('#nav .inner a');
      for (var j = 0; j < links.length; j++) links[j].classList.remove('active');
      navLink.classList.add('active');
    }
    var id = Number(r.split('/')[1]);
    if (!id) { location.hash = '#/rooms'; return; }
    if (ROOM.view === 'room' && ROOM.open === id) { roomPageRender(); return; }
    roomPageEnter(id);
  }

  /* ---------------- rooms page + form contrast ---------------- */
  function formFixCss() {
    if (document.getElementById('formFix')) return;
    var css = [
      'html{color-scheme:dark}',
      'select,input:not([type=checkbox]):not([type=radio]):not([type=file]),textarea{background-color:#1d1815 !important;color:#f5efe9 !important;-webkit-text-fill-color:#f5efe9;border:1px solid rgba(255,255,255,.16) !important;border-radius:12px}',
      'select option,select optgroup{background-color:#1d1815 !important;color:#f5efe9 !important}',
      'select:focus,input:focus,textarea:focus{outline:none !important;border-color:#ff6a1a !important;box-shadow:0 0 0 2px rgba(255,106,26,.25)}',
      'input::placeholder,textarea::placeholder{color:rgba(245,239,233,.45) !important}',
      'input[type=file]{color:#f5efe9}',
      '.roomsbody{min-height:320px}',
      '.rpagehead{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
      '.rpagehead h2{margin:0;font-size:22px}',
      '.rlead{color:var(--muted,#9a9a9a);font-size:13px;line-height:1.7;margin:8px 0 16px}',
      '.roomsbody .rlist{max-height:none}',
      '.rchips{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 8px}',
      '.rchip{font:inherit;font-size:12px;padding:6px 10px;border-radius:999px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:#e8e0d8;cursor:pointer}',
      '.rchip.on{background:rgba(255,106,26,.18);border-color:var(--accent,#ff6a1a);color:#ffb083;font-weight:700}',
      '.rchip.ghost{background:transparent;color:#9a9a9a;border-style:dashed}',
      '.rbar{display:flex;gap:6px;margin-bottom:12px;flex-wrap:wrap}',
      '.rgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(330px,1fr));gap:18px}',
      '.rcard{position:relative;display:flex;flex-direction:column;gap:12px;padding:18px;border-radius:20px;background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.08)}',
      '.rctop{display:flex;align-items:center;gap:10px}',
      '.rclangico{width:36px;height:36px;flex:0 0 36px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(255,106,26,.16);border:1px solid rgba(255,106,26,.32);color:#ffb083;font-weight:800;font-size:17px;line-height:1}',
      '.rclang{flex:1;display:flex;align-items:baseline;gap:8px;min-width:0;flex-wrap:wrap}',
      '.rclangname{font-size:17px;font-weight:800;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.rclevel{font-size:13px;font-weight:600;font-style:italic;color:#b6aca4;background:none;border:none;padding:0;white-space:nowrap}',
      '.rckind{font-size:13px;font-weight:700;color:#9a9a9a;white-space:nowrap}',
      '.rcgear{font:inherit;font-size:19px;line-height:1;flex:0 0 auto;background:transparent;border:none;color:#9a9a9a;cursor:pointer;padding:6px;border-radius:10px}',
      '.rctopic{font-size:15px;font-weight:700;line-height:1.55;color:#ff8a3d;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;word-break:break-word}',
      '.rcseats{display:flex;gap:14px;align-items:flex-start;padding:6px 2px 2px;overflow-x:auto;scrollbar-width:none;min-height:96px}',
      '.rcseats::-webkit-scrollbar{display:none}',
      '.rcseat{flex:0 0 74px;width:74px;display:flex;flex-direction:column;align-items:center;gap:6px}',
      '.rcseat .av{width:64px;height:64px;flex:0 0 64px;font-size:23px;box-shadow:0 0 0 2px rgba(255,255,255,.08)}',
      '.rcseat .rcpe{width:64px;height:64px;flex:0 0 64px;border-radius:50%;border:1px dashed rgba(255,255,255,.2)}',
      '.rcpc{font-size:12px;color:#8f8f8f;line-height:1;display:flex;align-items:center;gap:3px}',
      '.rcjoin{margin-top:auto;display:flex;align-items:center;justify-content:center;gap:8px;font:inherit;font-weight:800;font-size:16px;padding:14px;border-radius:14px;border:1px dashed rgba(34,197,94,.55);background:rgba(34,197,94,.10);color:#7ee2a8;cursor:pointer}',
      '.rcfull{margin-top:auto;display:flex;align-items:center;justify-content:center;gap:8px;font-size:15px;font-weight:700;padding:14px;border-radius:14px;border:1px dashed rgba(255,255,255,.22);background:rgba(255,255,255,.02);color:#8a8a8a}',
      '.rcmenu{position:absolute;top:34px;left:10px;z-index:3;display:flex;gap:6px;padding:6px;border-radius:12px;background:#201a16;border:1px solid rgba(255,255,255,.12)}',
      '.rrwrap{display:flex;flex-direction:column;gap:14px;padding:0 0 30px;min-height:calc(100vh - 110px)}',
      '.rrbar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;background:rgba(20,17,16,.96);border-bottom:1px solid rgba(255,255,255,.12);border-radius:0;padding:10px 14px;width:100%;margin:0;flex:0 0 auto}',
      '.rrbar.fsbar{position:fixed;top:0;left:0;right:0;width:100%;z-index:140}',
      '@media(max-width:520px){.rgrid{grid-template-columns:1fr}.rcard{padding:16px}.rrbtn{width:52px;height:52px}}',
      '.rrbtn{width:56px;height:56px;border-radius:16px;border:1.5px solid rgba(255,255,255,.16);background:rgba(255,255,255,.06);color:#e8e0d8;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:22px}',
      '.rrbtn:hover{border-color:rgba(255,255,255,.28)}',
      '.rrbtn.on{background:rgba(255,106,26,.18);border-color:rgba(255,106,26,.55);color:#ffb083}',
      '.rrbtn.off{background:rgba(239,68,68,.18);border-color:rgba(239,68,68,.5);color:#ffb4b4}',
      '.rrbtn.leave{background:#e2453a;border-color:transparent;color:#fff}',
      '.rrmeta{margin-inline-start:auto;text-align:end;min-width:0}',
      '.av.heroring,.pbav.heroring{padding:3px}',
      '.av.heroring img,.pbav.heroring img{border-radius:50%}',
      '.heroGal{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin:10px 0}',
      '.heroSw{width:42px;height:42px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.04);cursor:pointer;padding:0;position:relative}',
      '.heroSw.on{border-color:#ff6a1a;box-shadow:0 0 0 2px rgba(255,106,26,.45)}',
      '.heroRow{display:flex;gap:8px;margin:10px 0}',
      '.heroRow input{flex:1 1 auto;min-width:0;font:inherit;font-size:.8rem;color:#f5efe9;background:#1d1815;border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:8px 10px}',
      '.rrname{font-size:15px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.rrmsub{font-size:11px;color:#9a9a9a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.rrtimer{font-variant-numeric:tabular-nums;font-size:15px;font-weight:700;color:#ffb083;background:rgba(0,0,0,.4);border:1px solid rgba(255,255,255,.1);padding:8px 12px;border-radius:12px;letter-spacing:.5px}',
      '.rrstage{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;min-height:330px;border-radius:22px;background:radial-gradient(circle at 50% 42%,rgba(255,106,26,.12),rgba(255,255,255,.02) 62%);border:1px solid rgba(255,255,255,.07);padding:22px 14px}',
      '.rrbig{width:200px;height:200px;border-radius:50%;overflow:hidden;display:flex;align-items:center;justify-content:center;background:rgba(255,106,26,.2);color:#ffb083;font-size:72px;font-weight:800;box-shadow:0 0 0 8px rgba(255,106,26,.10),0 0 44px rgba(255,106,26,.22);transition:box-shadow .18s}',
      '.rrbig.speak{box-shadow:0 0 0 10px rgba(34,197,94,.20),0 0 50px rgba(34,197,94,.28)}',
      '.rrbig.wide{width:100%;max-width:820px;height:auto;aspect-ratio:16/9;border-radius:18px;box-shadow:0 0 0 4px rgba(255,106,26,.16),0 0 40px rgba(255,106,26,.18)}',
      '.rrbig.wide video{object-fit:contain}',
      '.rrbig img{width:100%;height:100%;object-fit:cover;display:block}',
      '.rrbig video{width:100%;height:100%;object-fit:cover;display:block;background:#000}',
      '.rrwho{font-size:20px;font-weight:700;color:#fff}',
      '.rrsub{font-size:13px;color:#9a9a9a}',
      '.rrsub.bad{color:#ffb4b4}',
      '.rrbody{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;align-items:start;min-width:0;max-width:100%}',
      '#pageRoom,#pageRoomBody,.rrwrap,.rrbody>*,.rrside,.rrbody,.rrtiles,.rrinfo,.rctop,.rrchatmsgs{min-width:0;max-width:100%}',
      '#pageRoom{overflow-x:clip}',
      '#rrMain{order:1}#rrSide{order:2}',
      '@media(min-width:900px){#rrMain{order:0}#rrSide{order:0}}',
      '.rrmain{min-width:0}',
      '.rrside{display:flex;flex-direction:column;gap:8px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07);border-radius:16px;padding:10px}',
      '.rrinfo{display:flex;flex-direction:column;gap:6px;border-bottom:1px solid rgba(255,255,255,.07);padding-bottom:8px}',
      '.rrttl{font-size:15px;font-weight:800;color:#fff}',
      '.rrminfo{font-size:11.5px;color:#a99c93}',
      '.rrplist{display:flex;flex-wrap:wrap;gap:6px;margin-top:2px}',
      '.rrpchip{display:inline-flex;align-items:center;gap:6px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.10);border-radius:999px;padding:3px 8px 3px 4px;font:inherit;font-size:11.5px;color:#f3e8de;cursor:pointer}',
      '.rrpchip .av{width:20px;height:20px;font-size:10px}',
      '@media(min-width:900px){.rrbody{grid-template-columns:340px minmax(0,1fr)}.rrside{position:sticky;top:56px;height:calc(100vh - 84px)}.rrchat{flex:1;min-height:0;display:flex;flex-direction:column}.rrchatmsgs{flex:1;overflow-y:auto;max-height:none!important}.rrcompose{flex:0 0 auto}}',
      '.pres{display:flex;align-items:center;gap:5px;font-size:11px;color:#7ee0a3;margin-top:2px}',
      '.pres .pdot{width:6px;height:6px;border-radius:50%;background:#37d67a;box-shadow:0 0 0 3px rgba(55,214,122,.18)}',
      '.rmeta.tap{display:flex;align-items:center;gap:5px}',
      '.rmeta .avxs{width:18px;height:18px;flex:0 0 18px;font-size:9px}',
      '.rmeta2{cursor:pointer;text-decoration:underline dotted}',
      '.rmuted{opacity:.55;font-style:italic}',
      '.rblk{display:none!important}',
      '.rrkickov{position:fixed;inset:0;z-index:700;background:rgba(0,0,0,.88);display:flex;align-items:center;justify-content:center;padding:20px}',
      '.rrkickbox{max-width:340px;width:100%;background:#1b1512;border:1px solid rgba(255,106,26,.4);border-radius:18px;padding:22px;text-align:center;display:flex;flex-direction:column;gap:10px}',
      '.rrkickt{font-size:17px;font-weight:800;color:#ff8a3d;letter-spacing:.01em}',
      '.rrkicks{font-size:14px;color:#e7e1db}',
      '.rcov{position:fixed;inset:0;background:rgba(0,0,0,.62);z-index:400;display:flex;align-items:flex-end;justify-content:center;padding:0}',
      '.rcbox{width:100%;max-width:460px;max-height:88vh;overflow-y:auto;background:#191310;border:1px solid rgba(255,255,255,.10);border-radius:18px 18px 0 0;padding:14px;display:flex;flex-direction:column;gap:10px}',
      '@media(min-width:640px){.rcov{align-items:center}.rcbox{border-radius:18px}}',
      '.rchead{display:flex;align-items:flex-start;gap:10px}',
      '.rcwho{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;align-items:flex-start}',
      '.rcname{font-size:17px;font-weight:800;color:#fff}',
      '.rcrole{font-size:10.5px;font-weight:800;padding:2px 8px;border-radius:999px;background:rgba(255,255,255,.10);color:#f0d9c8}',
      '.rcrole.own{background:linear-gradient(135deg,#ff6a1a,#ffb066);color:#1c0f08}',
      '.rcid{display:flex;align-items:center;gap:8px;font-size:11.5px;color:#a99c93;direction:ltr}',
      '.rcx{margin-inline-start:auto;background:transparent;border:0;color:#c9bdb4;font-size:18px;cursor:pointer;line-height:1}',
      '.rcpres{font-size:11px;color:#7ee0a3}',
      '.rcbio{font-size:13px;color:#d9cec6;line-height:1.6}',
      '.rcmeta{display:flex;flex-direction:column;gap:4px;border-top:1px solid rgba(255,255,255,.07);padding-top:8px}',
      '.rcmrow{display:flex;justify-content:space-between;gap:10px;font-size:12px}',
      '.rck{color:#a99c93}.rcv{color:#f3e8de;font-weight:700}',
      '.rcacts{display:grid;grid-template-columns:1fr 1fr;gap:8px}',
      '.rcact{font:inherit;font-size:12.5px;font-weight:800;padding:10px 8px;border-radius:12px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#f3e8de;cursor:pointer}',
      '.rcact.pri{background:linear-gradient(135deg,#ff6a1a,#ffb066);color:#1c0f08;border:0}',
      '.rcact.on{background:rgba(55,214,122,.16);border-color:rgba(55,214,122,.5);color:#9ff0c1}',
      '.rcact.warn{background:rgba(255,80,80,.12);border-color:rgba(255,80,80,.4);color:#ffb4b4}',
      '.rcmini{font:inherit;font-size:10.5px;padding:2px 8px;border-radius:8px;border:1px solid rgba(255,255,255,.18);background:transparent;color:#e9ded6;cursor:pointer}',
      '.rcvol{display:flex;align-items:center;gap:8px;font-size:12px}',
      '.rcvol input[type=range]{flex:1;accent-color:#ff7a2a}',
      '.rcnote{font-size:11.5px;color:#a99c93}',
      '.rcload{font-size:12px;color:#a99c93;text-align:center;padding:14px 0}',
      '.rcstat{font-size:11.5px;color:#9ff0c1;min-height:14px}',
      '.rcempty{font-size:11px;color:#8d8d8d;margin:6px 0 2px}',
      '.rrbig.fs{position:fixed;inset:0;width:100vw;height:100vh;max-width:none;border-radius:0;background:#000;z-index:120;margin:0}',
      '.rrbig.fs video{width:100%;height:100%;object-fit:contain;border-radius:0}',
      '.rrbar{position:fixed;top:0;left:0;right:0;z-index:200}',
      '.rrfsx{position:fixed;top:86px;left:18px;z-index:130;width:58px;height:58px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(0,0,0,.72);color:#fff;font-size:26px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 20px rgba(0,0,0,.45)}',
      '.rrfsx:active{transform:scale(.95)}',
      '.rrflip{position:fixed;top:86px;left:88px;z-index:130;width:58px;height:58px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(0,0,0,.72);color:#fff;font-size:30px;line-height:1;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 20px rgba(0,0,0,.45)}',
      '.rrflip:active{transform:scale(.95)}',
      '.rrflip.on{background:rgba(255,106,26,.85);border-color:#ffb083;color:#fff}',
      '#rrVid.mirror{transform:scaleX(-1)}',
      '.rrtextnote{background:rgba(255,106,26,.10);border:1px solid rgba(255,106,26,.35);border-radius:14px;padding:14px 16px;margin:0 auto 12px;max-width:520px;text-align:center}',
      '.rrtexttitle{font-weight:700;color:#ffb27a;margin-bottom:6px}',
      '.rrtextsub{font-size:13px;color:#b9b9b9;line-height:1.7}',
      '.rckind.off{color:#8d8d8d}',
      '.rractions{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}',
      '.rrtiles{display:flex;gap:18px;overflow-x:auto;padding:6px 2px 10px;justify-content:flex-start;scrollbar-width:none}',
      '.rrtiles::-webkit-scrollbar{display:none}',
      '.rrtile{flex:0 0 94px;display:flex;flex-direction:column;align-items:center;gap:6px;padding:0;border-radius:0;background:none;border:none}',
      '.rrtile.speak .av,.rrtile.speak .rrtvid{box-shadow:0 0 0 3px rgba(34,197,94,.65)}',
      '.rrtile .av{width:88px;height:88px;flex:0 0 88px;font-size:29px;box-shadow:0 0 0 2px rgba(255,255,255,.08)}',
      '.rrseatempty{width:88px;height:88px;flex:0 0 88px;border-radius:50%;border:1px dashed rgba(255,255,255,.2)}',
      '.rrtvid{width:88px;height:88px;border-radius:50%;object-fit:cover;background:#000;display:block}',
      '.rrtname{font-size:12px;color:#f2ece6;max-width:92px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.rrtst{font-size:10px;color:#9a9a9a;text-align:center}',
      '#rrBig{display:none!important}',
      '.rrstage.hide{display:none!important}',
      '.rrstage{min-height:0!important;padding:4px 0 0}',
      '.rrtag{font-size:9px;font-weight:800;letter-spacing:.04em;padding:2px 6px;border-radius:999px;border:1px solid rgba(255,106,26,.45);color:#ffb083;background:rgba(255,106,26,.12);line-height:1.2}',
      '.rrtag.mod{border-color:rgba(96,165,250,.5);color:#93c5fd;background:rgba(96,165,250,.12)}',
      '.rrtag.guest{border-color:rgba(255,255,255,.25);color:#c9c2bb;background:rgba(255,255,255,.06)}',
      '.rapov{position:fixed;inset:0;z-index:520;background:rgba(0,0,0,.55);display:flex;align-items:flex-start;justify-content:flex-start;padding:12px}',
      '.rapbox{width:min(340px,94vw);max-height:88vh;overflow:auto;background:#15110e;border:1px solid rgba(255,255,255,.12);border-radius:18px;padding:14px}',
      '.raphead{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}',
      '.rapttl{font-size:16px;font-weight:800;color:#f2ece6}',
      '.rapx{font:inherit;font-size:22px;line-height:1;background:transparent;border:none;color:#9a9a9a;cursor:pointer;padding:2px 8px}',
      '.rapgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:12px 8px}',
      '.rapt{display:flex;flex-direction:column;align-items:center;gap:6px;background:none;border:none;color:#e7e1db;font:inherit;font-size:11px;font-weight:700;cursor:pointer;padding:4px 2px;border-radius:12px}',
      '.rapt:active{background:rgba(255,255,255,.06)}',
      '.rapic{width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:20px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.09)}',
      '.rapic.on{background:rgba(255,106,26,.18);border-color:rgba(255,106,26,.45);color:#ffb083}',
      '.rapdiv{display:flex;align-items:center;gap:10px;margin:16px 0 12px;color:#9a9a9a;font-size:13px;font-weight:700}',
      '.rapdiv:before,.rapdiv:after{content:"";flex:1;height:1px;background:rgba(255,255,255,.12)}',
      '.raprow{display:flex;align-items:center;gap:8px;padding:8px 6px;border-bottom:1px solid rgba(255,255,255,.07)}',
      '.raprow:last-child{border-bottom:none}',
      '.rapnm{flex:1;font-size:13px;color:#e7e1db;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.rapback{font:inherit;font-size:13px;font-weight:700;background:none;border:none;color:#ffb083;cursor:pointer;padding:4px 0}',
      '.rapempty{font-size:12px;color:#8a8a8a;padding:8px 2px}',
      '.wbov{position:fixed;inset:0;z-index:600;background:#0d0b09;display:flex;flex-direction:column}',
      '.wbbar{display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.1);flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}',
      '.wbbar::-webkit-scrollbar{display:none}',
      '.wbttl{font-weight:800;font-size:15px;color:#f2ece6;flex:1 1 auto;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.wbbar .wbsw,.wbbar #wbClear,.wbbar .wbx{flex:0 0 auto}',
      '.wbbar #wbClear{white-space:nowrap}',
      '.wbsw{width:26px;height:26px;border-radius:50%;border:2px solid transparent;cursor:pointer;padding:0}',
      '.wbsw.on{border-color:#fff}',
      '.wbx{font:inherit;font-size:24px;line-height:1;background:none;border:none;color:#9a9a9a;cursor:pointer;padding:0 6px}',
      '.wbcv{flex:1;width:100%;display:block;touch-action:none;background:#0d0b09;cursor:crosshair}',
      '.rrchat{border-top:1px solid rgba(255,255,255,.08);padding-top:10px;display:flex;flex-direction:column;gap:8px}',
      '.rrchatmsgs{max-height:150px;overflow:auto;display:flex;flex-direction:column;gap:6px}',
      '.rrwrap .dmb{align-self:flex-end}',
      '.rrwrap .dmb.me{align-self:flex-start}',
      '.rrcompose{display:flex;gap:8px;align-items:flex-end}',
      '.rrcompose textarea{flex:1;min-height:40px;resize:vertical}'
    ].join('\n');
    var st = document.createElement('style');
    st.id = 'formFix';
    st.textContent = css;
    document.head.appendChild(st);
  }

  function roomsMount() {
    formFixCss();
    if (!window.__roomsHook) {
      window.__roomsHook = 1;
      window.addEventListener('hashchange', function () { setTimeout(function () { roomsRoute(); roomRoute(); }, 30); });
      setTimeout(function () { roomsRoute(); roomRoute(); }, 120);
    }
    var nav = document.querySelector('#nav .inner');
    if (nav && !nav.querySelector('a[data-r="rooms"]')) {
      var a = document.createElement('a');
      a.href = '#/rooms';
      a.setAttribute('data-r', 'rooms');
      a.textContent = 'الغرف';
      var admin = document.getElementById('navAdmin');
      if (admin) nav.insertBefore(a, admin); else nav.appendChild(a);
    }
    if (!document.getElementById('pageRooms')) {
      var main = document.querySelector('main');
      if (!main) return;
      var page = document.createElement('div');
      page.className = 'page';
      page.setAttribute('data-route', 'rooms');
      page.id = 'pageRooms';
      var sec = document.createElement('section');
      var wrap = el('div', 'wrap');
      wrap.style.padding = '26px 16px 70px';
      var head = el('div', 'rpagehead');
      head.appendChild(el('h2', null, 'غرف الكلام'));
      wrap.appendChild(head);
      wrap.appendChild(el('p', 'rlead', 'غرف نصية وصوتية بالألماني. اختار اللغة والمستوى وعدد الأماكن وادخل اتكلم. الغرف الصوتية لحد 6 أشخاص.'));
      var body = el('div', 'roomsbody');
      body.id = 'roomsPageBody';
      wrap.appendChild(body);
      sec.appendChild(wrap);
      page.appendChild(sec);
      main.appendChild(page);
    }
  }

  function roomsRoute() {
    roomsMount();
    var on = routeName() === 'rooms';
    var pg = document.getElementById('pageRooms');
    if (pg) pg.classList.toggle('on', on);
    if (on) {
      var others = document.querySelectorAll('.page[data-route]');
      for (var i = 0; i < others.length; i++) {
        if (others[i].id !== 'pageRooms') others[i].classList.remove('on');
      }
    }
    var fab = document.getElementById('circleBtn');
    if (fab) { fab.style.display = ''; fab.classList.toggle('up', !!on); }
    var myLink = document.querySelector('#nav .inner a[data-r="rooms"]');
    if (myLink) {
      if (on) {
        var links = document.querySelectorAll('#nav .inner a');
        for (var j = 0; j < links.length; j++) links[j].classList.remove('active');
        myLink.classList.add('active');
      } else {
        myLink.classList.remove('active');
      }
    }
    ROOM.page = on;
    if (on) { panelCss(); roomsLiveStart(); roomsLoad(); }
    else if (V.room && routeName().indexOf('room/') !== 0) { vStop(); }
  }


  /* ---------------- language switch (AR <-> EN) ---------------- */
  var I18N = { lang: 'ar', dict: {"السبورة": "Whiteboard", "امسح الكل": "Clear all", "التطبيقات والأدوات": "Apps and tools", "يوتيوب": "YouTube", "سبوتيفاي": "Spotify", "سبورة": "Whiteboard", "مستند": "Document", "بث": "Stream", "لعبة فيديو": "Video game", "ألعاب جماعية": "Group games", "مشاهدة مع بعض": "Watch together", "أدوات": "Tools", "مايك ذكي": "Smart mic", "كاميرا ذكية": "Smart camera", "حماية IP": "IP protection", "قايمة المشرفين": "Moderators", "قايمة المحظورين": "Blocked list", "قايمة المطرودين": "Kicked list", "← رجوع": "← Back", "تعديل الغرفة": "Edit room", "مفيش حد محظور عندك.": "Nobody is blocked.", "مفيش حد اتطرد من الغرفة دي.": "Nobody has been kicked from this room.", "بنحمّل…": "Loading…", "حوّلها لغرفة نصية": "Turn it into a text room", "بيحوّلها…": "Switching…", "حوّلها لغرفة صوتية": "Switch to voice room", "الرئيسية": "Home", "الكلمات": "Words", "التجميعات": "Groups", "الأساسيات": "Basics", "الحروف": "Letters", "الأفعال": "Verbs", "القواعد": "Grammar", "الاختبار": "Quiz", "تقدمي": "Progress", "المجتمع": "Community", "الأدمن": "Admin", "المساعد": "Assistant", "بنساعدك في الألماني": "I help you with German", "بنساعدك في الفرنساوي": "I help you with French", "بنساعدك في الإسباني": "I help you with Spanish", "اسألني عن أي كلمة أو قاعدة في الكورس اللي بتتعلمه، وأنا أشرحلك بالعربي وبأمثلة من نفس اللغة.": "Ask me about any word or rule in the course you are learning, and I will explain it in Arabic with examples from that language.", "اكتب سؤالك هنا…": "Type your question here…", "سؤالك": "Your question", "ابعت": "Send", "دخول": "Sign in", "اتفرج على الكلمات": "Open the words", "كلمة من الدفتر": "word from the notebook", "حرف بالأمثلة": "letter with examples", "فعل يومي": "daily verb", "3 خطوات": "3 steps", "وضع المراجعة": "review mode", "الضمائر": "Pronouns", "مثال على كل حالة": "An example of each case", "تصريف الفعل": "Conjugation", "الحالتين": "The two cases", "النطق": "Pronunciation", "أدوات الاستفهام": "Question words", "الغرف": "Rooms", "الغرف المفتوحة": "Open rooms", "+ غرفة": "+ Room", "تحديث": "Refresh", "الأحدث": "Newest", "الكل": "All", "المتاحة فقط": "Available only", "انضم واتكلم": "Join and talk", "ادخل الغرفة": "Enter room", "انضم للشات": "Join the chat", "ادخل الشات": "Enter the chat", "الغرفة مليانة": "Room is full", "اقفل الغرفة": "Close room", "إلغاء": "Cancel", "اسم الغرفة": "Room name", "صوتية": "Voice", "نصية": "Text", "شغّل المايك": "Turn the mic on", "جرّب المايك تاني": "Try the mic again", "الكاميرا": "Camera", "المايك": "Mic", "مشاركة الشاشة": "Share screen", "خروج": "Leave", "الملف الشخصي": "Profile", "البروفايل": "Profile", "الأصدقاء": "Friends", "أصدقاء": "Friends", "الرسائل": "Messages", "احفظ": "Save", "احفظ الاسم": "Save the name", "تعديل": "Edit", "حذف": "Delete", "إرسال": "Send", "الشات العام": "Global chat", "اكتب رسالة": "Write a message", "عضو": "member", "أعضاء": "members", "فاضية": "empty", "متصل": "online", "بيتصل…": "connecting…", "المايك مكتوم": "mic muted", "ساكت": "quiet", "بيتكلم دلوقتي": "speaking now", "الكاميرا شغالة": "camera on", "بتشارك شاشتك": "sharing your screen", "انت": "you", "اقفل الكاميرا": "Turn the camera off", "شغّل الكاميرا": "Turn the camera on", "اقفل المشاركة": "Stop sharing", "شارك الشاشة": "Share the screen", "اكتم المايك": "Mute the mic", "حوّلها لغرفة صوتية": "Turn it into a voice room", "بيحوّلها…": "Converting…", "دي غرفة نصية — مفيش صوت ولا كاميرا فيها": "This is a text room — no audio or camera here", "الكلام هنا بالكتابة في الشات تحت. عشان تتكلم بالصوت، حوّلها لغرفة صوتية.": "You talk here by typing in the chat below. To talk with voice, turn it into a voice room.", "دي أول مرة تدخل غرفة صوتية. لما تدوس «شغّل المايك» المتصفح هيسألك تسمح بالمايك.": "This is your first voice room. When you press \"Turn the mic on\", the browser will ask you to allow the mic.", "المتصفح مش سامح بالمايك. اسمح بالمايك من إعدادات الموقع وجرب تاني. دلوقتي تقدر تسمع بس.": "The browser is not allowing the mic. Allow it in the site settings and try again. For now you can only listen.", "المتصفح مش سامح بالكاميرا. اسمح بها من إعدادات الموقع وجرب تاني.": "The browser is not allowing the camera. Allow it in the site settings and try again.", "مش قادر أوصل بالصوت — الشبكة سادة الاتصال. جرّب تشغّل المايك تاني.": "Cannot connect the audio — the network is blocking it. Try turning the mic on again.", "مشاركة الشاشة اتلغت أو المتصفح رفضها.": "Screen sharing was cancelled or refused by the browser.", "المايك مقفول — دوس على المايك عشان تتكلم": "Mic is off — press the mic to talk", "دي غرفة نصية: الكلام بالكتابة في الشات تحت. الصوت والكاميرا في الغرف الصوتية.": "This is a text room: you talk by typing in the chat below. Voice and camera live in voice rooms.", "غرفة نصية · اتكلم في الشات تحت": "Text room · talk in the chat below", "غرفة": "Room", "أخرى": "Other", "9 ضمائر · 3 حالات": "9 pronouns · 3 cases", "الضمير": "Pronoun", "فاعل": "subject", "مفعول به": "direct object", "مفعول تاني": "second object", "أنا": "I", "أنت": "you", "هو": "he", "هي": "she", "هو / هي (لحاجة)": "it (for a thing)", "إحنا": "we", "أنتم": "you (plural)", "هم": "they", "حضرتك (رسمي)": "you (formal)", "أنا تعبان.": "I am tired.", "هو بيحبني.": "He loves me.", "هي بتساعدني.": "She helps me.", "الحالة الأولى (Nominativ) للفاعل، والتانية (Akkusativ) للمفعول به، والتالتة (Dativ) بتيجي مع أفعال زي helfen (يساعد) وgeben (يدّي) ومع حروف زي mit وbei. لاحظ إن er بتبقى ihn / ihm، وsie (هي) بتبقى sie / ihr.": "The first case (Nominativ) is for the subject, the second (Akkusativ) for the direct object, and the third (Dativ) comes with verbs like helfen (to help) and geben (to give) and with prepositions like mit and bei. Notice that er becomes ihn / ihm, and sie (she) becomes sie / ihr.", "9 ضمائر · [[-e / -st / -t / -en]]": "9 pronouns · [[-e / -st / -t / -en]]", "النهاية": "ending", "التصريف": "conjugation", "فعل منتظم: lernen (يتعلّم)": "A regular verb: lernen (to learn)", "أنا بتعلّم ألماني.": "I am learning German.", "أنت بتتعلّم ألماني.": "You are learning German.", "هو بيتعلّم ألماني.": "He is learning German.", "هي بتتعلّم ألماني.": "She is learning German.", "إحنا بنتعلّم ألماني.": "We are learning German.", "أنتم بتتعلّموا ألماني.": "You are learning German.", "هم بيتعلّموا ألماني.": "They are learning German.", "الفعل المنتظم = جذر الفعل + النهاية: [[lern + e / st / t / en]]. er و sie و es و ihr كلهم نهايتهم [[-t]]، و wir و sie (هم) و Sie (حضرتك) نهايتهم [[-en]]. يعني [[Sie lernen Deutsch]] هي نفس صيغة «هم» بالظبط.": "A regular verb = stem + ending: [[lern + e / st / t / en]]. er, sie, es and ihr all take [[-t]], and wir, sie (they) and Sie (formal you) take [[-en]]. So [[Sie lernen Deutsch]] is exactly the same form as «they learn».", "لو الجذر خالص بـ [[t]] أو [[d]] بنزوّد [[e]] عشان النطق: [[du arbeitest]]، [[er arbeitet]]. والأفعال الشاذة بتغيّر الحرف في du و er / sie / es بس: [[fahren → du fährst]]، [[sehen → du siehst]].": "When the stem ends in [[t]] or [[d]] we add [[e]] for pronunciation: [[du arbeitest]], [[er arbeitet]]. Strong verbs change their vowel in du and er / sie / es only: [[fahren → du fährst]], [[sehen → du siehst]].", "2 حالات · [[40]] مثال": "2 cases · [[40]] examples", "**الأكوزاتيف (Akkusativ)** = المفعول به المباشر، يعني الحاجة اللي الفعل واقع عليها. أسهل طريقة تعرفه: اسأل «بيعمل إيه؟ / بيشوف إيه؟».": "**The accusative (Akkusativ)** is the direct object: the thing the verb acts on. The quickest test is to ask «doing what? / seeing what?».", "**الداتيف (Dativ)** = المفعول التاني، يعني الشخص اللي الفعل أو الحاجة بتوصله. أسهل طريقة تعرفه: اسأل «بيساعد مين؟ / بيدّي مين؟».": "**The dative (Dativ)** is the second object: the person the action or the thing reaches. The quickest test is to ask «helping whom? / giving to whom?».", "الأداة بتتغير إزاي": "How the article changes", "الاسم": "Noun", "مذكر": "masculine", "مؤنث": "feminine", "محايد": "neuter", "جمع": "plural", "في الداتيف الجمع بياخد [[n]] زيادة على الاسم نفسه: [[die Kinder]] بتبقى [[den Kindern]].": "In the dative plural the noun itself adds [[n]]: [[die Kinder]] becomes [[den Kindern]].", "أفعال بتاخد Dativ": "Verbs that take the dative", "يساعد": "to help", "<span class=\"ctag\">Dativ</span> بساعد أخويا.": "<span class=\"ctag\">Dativ</span> I help my brother.", "يشكر": "to thank", "<span class=\"ctag\">Dativ</span> بشكرك على المساعدة.": "<span class=\"ctag\">Dativ</span> I thank you for the help.", "يعجب": "to please / appeal to", "<span class=\"ctag\">Dativ</span> العربية عاجباني.": "<span class=\"ctag\">Dativ</span> I like the car.", "يكون بتاع": "to belong to", "<span class=\"ctag\">Dativ</span> الكتاب بتاع أختي.": "<span class=\"ctag\">Dativ</span> The book belongs to my sister.", "يناسب / على المقاس": "to fit / be the right size", "<span class=\"ctag\">Dativ</span> الجزم مش على مقاسي.": "<span class=\"ctag\">Dativ</span> The shoes do not fit me.", "طعمه يبقى حلو": "it should taste good", "<span class=\"ctag\">Dativ</span> القهوة عاجباني طعمها.": "<span class=\"ctag\">Dativ</span> I like the taste of the coffee.", "يردّ على": "to answer", "<span class=\"ctag\">Dativ</span> برد على المدرس.": "<span class=\"ctag\">Dativ</span> I answer the teacher.", "يهنّي": "to congratulate", "<span class=\"ctag\">Dativ</span> بنهنيك بعيد ميلادك.": "<span class=\"ctag\">Dativ</span> We congratulate you on your birthday.", "يتبع": "to follow", "<span class=\"ctag\">Dativ</span> الكلب بيتبعني.": "<span class=\"ctag\">Dativ</span> The dog follows me.", "يصدّق (شخص)": "to believe (a person)", "<span class=\"ctag\">Dativ</span> أنا مصدقك.": "<span class=\"ctag\">Dativ</span> I believe you.", "أفعال بتاخد Akkusativ": "Verbs that take the accusative", "عنده": "he has", "<span class=\"ctag\">Akkusativ</span> عندي كلب.": "<span class=\"ctag\">Akkusativ</span> I have a dog.", "يشوف": "to see", "<span class=\"ctag\">Akkusativ</span> إحنا شايفين فيلم.": "<span class=\"ctag\">Akkusativ</span> We are watching a film.", "يشتري": "to buy", "<span class=\"ctag\">Akkusativ</span> بشتري تفاحة.": "<span class=\"ctag\">Akkusativ</span> I am buying an apple.", "ياكل": "to eat", "<span class=\"ctag\">Akkusativ</span> بناكل الكيكة.": "<span class=\"ctag\">Akkusativ</span> We eat the cake.", "يشرب": "to drink", "<span class=\"ctag\">Akkusativ</span> هو بيشرب شاي.": "<span class=\"ctag\">Akkusativ</span> He is drinking tea.", "يقرا": "to read", "<span class=\"ctag\">Akkusativ</span> بقرا الكتاب.": "<span class=\"ctag\">Akkusativ</span> I read the book.", "يكتب": "to write", "<span class=\"ctag\">Akkusativ</span> بكتب جواب.": "<span class=\"ctag\">Akkusativ</span> I write a letter.", "يحتاج": "to need", "<span class=\"ctag\">Akkusativ</span> محتاج قلم.": "<span class=\"ctag\">Akkusativ</span> I need a pen.", "يلاقي": "to find", "<span class=\"ctag\">Akkusativ</span> مش لاقي المفتاح.": "<span class=\"ctag\">Akkusativ</span> I cannot find the key.", "يحب": "to love", "<span class=\"ctag\">Akkusativ</span> بحب عيلتي.": "<span class=\"ctag\">Akkusativ</span> I love my family.", "حروف جر بتجبر Akkusativ": "Prepositions that take the accusative", "<span class=\"ctag\">Akkusativ</span> من خلال / في وسط — بنمشي في الجنينة.": "<span class=\"ctag\">Akkusativ</span> through / in the middle of — we walk through the park", "<span class=\"ctag\">Akkusativ</span> لـ / عشان — الهدية دي ليك.": "<span class=\"ctag\">Akkusativ</span> for — this present is for you", "<span class=\"ctag\">Akkusativ</span> ضد — بنلعب ضد الفريق التاني.": "<span class=\"ctag\">Akkusativ</span> against — we play against the other team", "<span class=\"ctag\">Akkusativ</span> من غير — بشرب قهوة من غير سكر.": "<span class=\"ctag\">Akkusativ</span> without — I drink coffee without sugar", "<span class=\"ctag\">Akkusativ</span> حوالين / الساعة — قاعدين حوالين الترابيزة.": "<span class=\"ctag\">Akkusativ</span> around / o'clock — sitting around the table", "حروف جر بتجبر Dativ": "Prepositions that take the dative", "<span class=\"ctag\">Dativ</span> من (جوه) — أنا من مصر.": "<span class=\"ctag\">Dativ</span> from (inside) — I am from Egypt", "<span class=\"ctag\">Dativ</span> عند — ساكن عند عيلتي.": "<span class=\"ctag\">Dativ</span> at / with — I live with my family", "<span class=\"ctag\">Dativ</span> مع — بروح بالأتوبيس.": "<span class=\"ctag\">Dativ</span> with — I go by bus", "<span class=\"ctag\">Dativ</span> بعد / ناحية — بعد الأكل بنروح نتمشى.": "<span class=\"ctag\">Dativ</span> after / towards — after the meal we go for a walk", "<span class=\"ctag\">Dativ</span> من (وقت) — بتعلم ألماني من سنة.": "<span class=\"ctag\">Dativ</span> for (time) — I have been learning German for a year", "<span class=\"ctag\">Dativ</span> من (شخص) — دي هدية من والدي.": "<span class=\"ctag\">Dativ</span> from (a person) — this is a gift from my father", "<span class=\"ctag\">Dativ</span> لـ / عند — رايح عند تيتا.": "<span class=\"ctag\">Dativ</span> to / at — I am going to grandma's", "حروف بتاخد الحالتين": "Prepositions that take both cases", "[[in · auf · an · über · unter · vor · hinter · neben · zwischen]] لو فيه حركة واتجاه (رايح فين) تاخد **Akkusativ**، ولو فيه مكان ثابت (فين) تاخد **Dativ**.": "[[in · auf · an · über · unter · vor · hinter · neben · zwischen]] take the **accusative** with movement towards a place (going where), and the **dative** with a fixed place (where).", "<span class=\"ctag\">Akkusativ</span> أنا رايح المدرسة · حركة": "<span class=\"ctag\">Akkusativ</span> I am going to school · movement", "<span class=\"ctag\">Dativ</span> أنا في المدرسة · مكان ثابت": "<span class=\"ctag\">Dativ</span> I am at school · fixed place", "<span class=\"ctag\">Akkusativ</span> بحط الكتاب على الترابيزة · حركة": "<span class=\"ctag\">Akkusativ</span> I put the book on the table · movement", "<span class=\"ctag\">Dativ</span> الكتاب على الترابيزة · مكان ثابت": "<span class=\"ctag\">Dativ</span> The book is on the table · fixed place", "فعل واحد ومعاه الحالتين": "One verb, both cases", "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> بدّي الطفل الكورة": "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> I give the child the ball", "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> بهدّي أمي كتاب": "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> I give my mother a book", "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> المدرس بيشرح للعيال الجرامر": "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> The teacher explains the grammar to the children", "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> بوريك الصورة": "<span class=\"ctag\">Dativ</span> <span class=\"ctag\">Akkusativ</span> I show you the picture", "الفعل اللي بيدّي حاجة لحد بياخد الاتنين مع بعض: الشخص **Dativ** والحاجة **Akkusativ**. ولو مش متأكد من فعل، شوفه في صفحة الأفعال أو اسأل نفسك: بيوصّل حاجة لشخص؟": "A verb that gives something to someone takes both objects at once: the person in the **dative** and the thing in the **accusative**. If you are unsure about a verb, look it up on the verbs page or ask yourself: does it pass something to a person?", "12 أداة · [[44]] مثال": "12 words · [[44]] examples", "مين": "who", "مين ده؟": "Who is this?", "هو مين؟": "Who is he?", "هي مين؟": "Who is she?", "أنتم مين؟": "Who are you?", "حضرتك مين؟": "Who are you?", "إيه": "what", "بتعمل إيه؟": "What are you doing?", "أنا بعمل إيه؟": "What am I doing?", "بنعمل إيه النهاردة؟": "What are we doing today?", "أنتم بتعملوا إيه؟": "What are you doing?", "فين": "where", "بتسكن فين؟": "Where do you live?", "هو ساكن فين؟": "Where does he live?", "هي ساكنة فين؟": "Where does she live?", "إحنا فين؟": "Where are we?", "إمتى": "when", "هتيجي إمتى؟": "When will you come?", "بوصل إمتى؟": "When do I arrive?", "إحنا جايين إمتى؟": "When are we coming?", "هي جاية إمتى؟": "When is she coming?", "بيبدأ إمتى؟": "When does it start?", "ليه": "why", "بتتعلم ألماني ليه؟": "Why are you learning German?", "بنتعلم ألماني ليه؟": "Why are we learning German?", "أنتم بتتعلموا ألماني ليه؟": "Why are you learning German?", "إزاي": "how", "اسمك إيه؟": "What is your name?", "حضرتك اسمك إيه؟": "What is your name?", "أوصل لمحطة القطر إزاي؟": "How do I get to the train station?", "اسمه إيه؟": "What is his name?", "منين": "from where", "إنت منين؟": "Where are you from?", "أنتم منين؟": "Where are you from?", "حضرتك منين؟": "Where are you from?", "رايح فين": "where to", "رايح فين؟": "Where are you going?", "إحنا رايحين فين؟": "Where are we going?", "هو رايح فين؟": "Where is he going?", "أنتم رايحين فين؟": "Where are you going?", "بكام (لحاجة مش معدودة)": "how much (for things you do not count)", "ده بكام؟": "How much is this?", "معانا كام فلوس؟": "How much money do we have?", "عندكم وقت قد إيه؟": "How much time do you have?", "كام واحد (للمعدود)": "how many (for things you count)", "عندك كام طفل؟": "How many children do you have?", "بنتكلم كام لغة؟": "How many languages do we speak?", "حضرتك عندك كام طفل؟": "How many children do you have?", "أنهي": "which", "بتقرا أنهي كتاب؟": "Which book are you reading?", "بنشوف أنهي فيلم؟": "Which film are we watching?", "أنتم بتقروا أنهي كتاب؟": "Which book are you reading?", "بتاع مين": "whose", "دي شنطة مين؟": "Whose bag is this?", "معاكم كتاب مين؟": "Whose book do you have?", "ده موبايل مين؟": "Whose phone is this?", "welcher مع المذكر، welche مع المؤنث والجمع، welches مع المحايد. وwessen معناها «بتاع مين» وبعدها الاسم على طول.": "welcher for masculine, welche for feminine and plural, welches for neuter. wessen means «whose» and the noun follows it directly.", "نفس السؤال بيتصرّف مع كل ضمير: [[Was mache ich? · Was machst du? · Was macht er? · Was machen wir? · Was macht ihr? · Was machen Sie?]] — أداة الاستفهام ثابتة، والفعل هو اللي بيتغير مع الضمير.": "The same question moves across the pronouns: [[Was mache ich? · Was machst du? · Was macht er? · Was machen wir? · Was macht ihr? · Was machen Sie?]] — the question word stays fixed, the verb is what changes with the pronoun.", "الأرقام": "Numbers", "[[0 → 1.000.000]]": "[[0 → 1.000.000]]", "[[0 — 12]]": "[[0 — 12]]", "[[13 — 19]]": "[[13 — 19]]", "العشرات": "Tens", "مثال على القلب": "An example with inversion", "من 21 لفوق بيتقلب الترتيب: الوحدة الأول، بعدها [[und]] (يعني «و»)، وبعدها العشرة. فـ«واحد وعشرين» بتتقال بالعكس: واحد + و + عشرين.": "From 21 upwards the order flips: the unit first, then [[und]] («and»), then the ten. So «one and twenty» comes out backwards: one + and + twenty.", "واحد وعشرين = 21": "twenty-one = 21", "اتنين وعشرين · خمسة وتلاتين": "twenty-two · thirty-five", "المية والألف والمليون": "Hundred, thousand, million", "المية والألف بيفضلوا زي ما هما، لكن المليون اسم مؤنث.": "Hundert and Tausend stay as they are, but Million is a feminine noun.", "مليون · ملايين": "million · millions", "استخدامات كل يوم": "Everyday uses", "عندي اتنين وعشرين سنة.": "I am twenty-two years old.", "ده بخمسة يورو وخمسين.": "It is five euros fifty.", "الساعة سبعة ونص (نص الساعة التمانية).": "It is half past seven (half to eight).", "أيام الأسبوع": "Days of the week", "7 أيام + الويك إند": "7 days + the weekend", "الاثنين": "Monday", "الثلاثاء": "Tuesday", "الأربعاء": "Wednesday", "الخميس": "Thursday", "الجمعة": "Friday", "السبت": "Saturday", "الأحد": "Sunday", "الويك إند (السبت والأحد)": "the weekend (Saturday and Sunday)", "يوم معيّن ويوم متكرر": "a particular day and a repeated day", "قبل اليوم بنحط [[am]] لما نتكلم عن يوم معيّن، وبنزوّد [[s]] على اليوم لما يكون متكرر كل أسبوع.": "Before a day we use [[am]] when we mean one particular day, and we add [[s]] to the day when it repeats every week.", "يوم الاثنين عندي ألماني.": "On Monday I have German.", "كل يوم اثنين مش بشتغل.": "Every Monday I do not work.", "أيام الأسبوع كلها مذكرة وبتتكتب بحرف كبير في أولها.": "The days of the week are all masculine and take a capital letter in German.", "الاثنين · الجمعة": "Monday · Friday", "الألوان": "Colours", "[[11]] لون + [[die Farbe]]": "[[11]] colours + [[die Farbe]]", "أحمر": "red", "الطماطم حمرا.": "The tomato is red.", "أزرق": "blue", "السما زرقا.": "The sky is blue.", "أخضر": "green", "العشب أخضر.": "The grass is green.", "أصفر": "yellow", "الشمس صفرا.": "The sun is yellow.", "أسود": "black", "قطتي سودا.": "My cat is black.", "أبيض": "white", "التلج أبيض.": "The snow is white.", "رمادي": "grey", "الفيل رمادي.": "The elephant is grey.", "بني": "brown", "الترابيزة بني.": "The table is brown.", "برتقاني": "orange", "البرتقانة برتقاني.": "The orange is orange.", "وردي": "pink", "القميص وردي.": "The shirt is pink.", "بنفسجي": "purple", "الزهرة بنفسجي.": "The flower is purple.", "اللون": "colour", "بتحب أنهي لون؟": "Which colour do you like?", "اللون بعد [[sein]] بيفضل زي ما هو، لكن لو جيت قبل الاسم بياخد نهاية.": "A colour after [[sein]] stays as it is, but before a noun it takes an ending.", "العربية حمرا · العربية الحمرا": "The car is red · the red car", "تكوين الجملة": "Sentence structure", "6 قواعد": "6 rules", "الفعل في المكان التاني": "The verb in second position", "في الجملة العادية الفعل بيقعد في المكان التاني دايمًا. أول مكان ممكن يكون الفاعل أو الزمان أو أي حاجة، والفعل يجي بعدهم على طول، والفاعل يتحرك بعد الفعل لو مش في الأول.": "In a normal sentence the verb always sits in second position. The first position can be the subject, a time, or anything else; the verb follows immediately, and the subject moves behind the verb if it is not first.", "أنا بتعلم ألماني كل يوم.": "I learn German every day.", "كل يوم أنا بتعلم ألماني.": "Every day I learn German.", "السؤال اللي جوابه آه أو لأ": "Yes/no questions", "السؤال اللي جوابه آه أو لأ بيبدأ بالفعل، وبعده الفاعل. مفيش do/does زي الإنجليزي، الفعل نفسه بيروح الأول.": "A yes/no question starts with the verb, then the subject. There is no do/does as in English: the verb itself moves to the front.", "بتتعلم ألماني؟": "Are you learning German?", "هتيجي بكرة؟": "Will you come tomorrow?", "سؤال الاستفهام": "Question-word questions", "سؤال الاستفهام بيبدأ بأداة الاستفهام، وبعدها الفعل على طول، وبعدها الفاعل. نفس ترتيب الجملة العادية بس الأداة واخدة أول مكان.": "A question-word question starts with the question word, then the verb, then the subject. Same order as a normal sentence, except the question word takes first place.", "القطر بييجي إمتى؟": "When does the train come?", "النفي: nicht و kein": "Negation: nicht and kein", "[[nicht]] بتنفي الفعل أو الصفة أو اسم معاه أداة تعريف أو ضمير ملكية. [[kein]] بتيجي قبل اسم معاه [[ein]] أو من غير أداة خالص، وبتتصرف زي ein: [[kein]] للمذكر والمحايد، [[keine]] للمؤنث والجمع.": "[[nicht]] negates a verb, an adjective, or a noun with a definite article or a possessive. [[kein]] comes before a noun with [[ein]] or with no article at all, and takes the same endings as ein: [[kein]] for masculine and neuter, [[keine]] for feminine and plural.", "أنا مش فاهم ده.": "I do not understand this.", "معنديش وقت.": "I have no time.", "الترتيب: زمان، طريقة، مكان": "Order: time, manner, place", "لو الجملة فيها زمان ومكان، الترتيب المعتاد: الزمان (إمتى) الأول، بعدين الطريقة (إزاي)، بعدين المكان (فين). مش زي العربي، فخد بالك من الترتيب ده.": "When a sentence has both a time and a place, the usual order is time (when) first, then manner (how), then place (where). Arabic does not do this, so watch the order.", "أنا رايح بكرة بالأتوبيس برلين.": "Tomorrow I am going to Berlin by bus.", "هي رايحة النهاردة بسرعة البيت.": "Today she is going home quickly.", "الأفعال المنفصلة": "Separable verbs", "أفعال زي [[aufstehen]] و[[anfangen]] و[[einkaufen]] بينفصلوا: الجزء اللي بيتصرف بيقعد في المكان التاني، والباقي بيروح آخر الجملة.": "Verbs like [[aufstehen]], [[anfangen]] and [[einkaufen]] split: the part that conjugates sits in second position and the rest goes to the end of the sentence.", "بصحى الساعة سبعة.": "I wake up at seven.", "الفيلم بيبدأ الساعة تمانية.": "The film starts at eight.", "يكون": "to be", "عنده / يملك": "to have", "يمشي / يروح": "to go / to walk", "يجي": "to come", "يعمل": "to do / to make", "يتكلم": "to speak", "يشتغل": "to work", "يسكن": "to live (to reside)", "يسوق / يروح بمواصلة": "to drive / to go by vehicle", "يتعلم / يذاكر": "to learn / to study", "يفهم": "to understand", "ينام": "to sleep", "يقوم من النوم": "to get up", "يلعب": "to play", "يدي": "to give", "ياخد": "to take", "يسأل": "to ask", "يدفع": "to pay", "اسمه / يتسمى": "to be called", "يطير / يسافر بالطيارة": "to fly", "يجري / يمشي بسرعة": "to run / to walk fast", "يسمع": "to hear / to listen", "يجيب / يوصّل": "to bring", "يبيع": "to sell", "يفتح": "to open", "يقفل": "to close", "يدوّر على": "to look for", "يستنى": "to wait", "يبدأ": "to begin", "يخلص / ينتهي": "to end", "يستخدم": "to use", "يشرح": "to explain", "يتمرّن": "to practise", "يعيد / يكرر": "to repeat", "يبدأ (حاجة)": "to start (something)", "يبطّل / يوقف": "to stop", "يقدر": "can / to be able to", "لازم": "must / to have to", "عايز": "to want", "مسموح له": "may / to be allowed to", "المفروض": "should / ought to", "يحب / يعجبه": "to like", "يعرف (معلومة)": "to know (a fact)", "يبقى / يصبح": "to become", "يفضل / يقعد": "to stay", "يشيل / يلبس": "to wear / to carry", "يقابل": "to meet", "يفكر": "to think", "يعتقد / يصدّق": "to believe", "يتصل بـ": "to call (by phone)", "يتسوّق": "to shop", "يطبخ": "to cook", "عندي عربية.": "I have a car.", "أنا رايح المدرسة.": "I am going to school.", "أنا من مصر.": "I come from Egypt.", "أنا بعمل الواجب.": "I am doing the homework.", "أنا باكل تفاحة.": "I am eating an apple.", "هو بيشرب قهوة.": "He is drinking coffee.", "أنا بتكلم ألماني شوية.": "I speak a little German.", "أنا بشتغل في القاهرة.": "I work in Cairo.", "أنا ساكن في برلين.": "I live in Berlin.", "أنا بشتري عيش.": "I am buying bread.", "أنا بروح بالأتوبيس.": "I go by bus.", "هو بيقرا كتاب.": "He is reading a book.", "أنا بكتب إيميل.": "I am writing an email.", "أنا بتعلم ألماني.": "I am learning German.", "أنا مش فاهمك.": "I do not understand you.", "أنا شايف الأتوبيس.": "I see the bus.", "هو بينام ٨ ساعات.": "He sleeps eight hours.", "أنا بصحى الساعة ٧.": "I get up at seven.", "هو بيلعب كورة.": "He plays football.", "أنا محتاج مساعدة.": "I need help.", "هو بيديني الكتاب.": "He gives me the book.", "أنا باخد الأتوبيس.": "I take the bus.", "تقدر تساعدني؟": "Can you help me?", "أنا بسأل المدرس.": "I ask the teacher.", "أنا بدفع بالكارت.": "I pay by card.", "اسمي علي.": "My name is Ali.", "إحنا مسافرين ألمانيا بالطيارة.": "We are flying to Germany.", "هو بيجري كل صباح.": "He runs every morning.", "بسمع موسيقى.": "I am listening to music.", "هجيبلك قهوة.": "I will bring you a coffee.", "هو بيبيع عربيته.": "He is selling his car.", "بفتح الشباك.": "I open the window.", "المحل بيقفل الساعة تمانية.": "The shop closes at eight.", "بدوّر على مفتاحي.": "I am looking for my key.", "مش لاقي الكتاب.": "I cannot find the book.", "مستني الأتوبيس.": "I am waiting for the bus.", "الكورس بيبدأ الساعة تسعة.": "The course begins at nine.", "الحصة بتخلص الساعة عشرة.": "The lesson ends at ten.", "بستخدم الموبايل.": "I use the phone.", "المدرس بيشرح الجرامر.": "The teacher explains the grammar.", "بتمرّن ألماني كل يوم.": "I practise German every day.", "ممكن تعيدها تاني لو سمحت؟": "Could you repeat that, please?", "لو سمحت بطّل الدوشة دي.": "Please stop that noise.", "أقدر أتكلم ألماني كويس.": "I can speak German well.", "لازم أشتغل النهاردة.": "I have to work today.", "عايزين نسافر برلين.": "We want to travel to Berlin.", "مسموح أدخّن هنا؟": "May I smoke here?", "المفروض تشرب مية أكتر.": "You should drink more water.", "بحب القهوة.": "I like coffee.", "أنا مش عارف ده.": "I do not know that.", "هو هيبقى دكتور.": "He is becoming a doctor.", "هقعد في البيت النهاردة.": "I am staying at home today.", "هي لابسة جاكيت.": "She is wearing a jacket.", "هقابل أصحابي.": "I am meeting my friends.", "بفكر فيك كتير.": "I think about you often.", "أعتقد إنه جاي بعدين.": "I think he is coming later.", "هتصل بيك بكرة.": "I will call you tomorrow.", "بنتسوّق في السوبر ماركت.": "We shop at the supermarket.", "أمي بتطبخ حلو.": "My mother cooks well.", "A1 · كلمات من دفترك": "A1 · words from your notebook", "اتكلم ألماني": "Speak German", "من أول كلمة": "from the very first word", "كل كلمة بمعناها العربي ونطقها مكتوب، ودوس عليها تسمعها بصوت ألماني. ومعاهم الحروف والأفعال اليومية واختبار بيحفظ اللي بتغلط فيه.": "Every word comes with its meaning and how it sounds, and a tap plays it in a German voice. Letters, everyday verbs and a quiz that remembers what you get wrong come with it.", "ابدأ الاختبار": "Start the quiz", "إزاي تستخدمه": "How to use it", "اسمع": "Listen", "دوس على أي كلمة تسمع نطقها. المتصفح بينطق بالألماني، فلو النطق طلع غريب شوف إن في صوت ألماني متسطب على جهازك.": "Tap any word to hear it. The browser speaks with a German voice, so if it sounds odd, check that a German voice is installed on your device.", "اتمرّن": "Practise", "افتح": "Open", "، 4 اختيارات في كل سؤال، عربي وألماني. غلط؟ بيقولك الصح على طول.": ", four choices per question, Arabic and German. Wrong? It tells you the right answer straight away.", "راجع": "Review", "الكلمات اللي بتغلط فيها بتتجمع لوحدها في": "The words you get wrong collect by themselves in", "، والاختبار بيرجع لها أكتر من غيرها.": ", and the quiz comes back to them more often than the rest.", "كل موضوع في كارت لوحده: كلمات وجمل وأسئلة على نفس العنوان. دوس على أي كلمة أو جملة تسمعها.": "Each topic is its own card: words, sentences and questions on one subject. Tap any word or sentence to hear it.", "ضمائر · حالات · استفهام · أرقام · أيام · ألوان · جملة": "pronouns · cases · questions · numbers · days · colours · sentences", "الحاجات اللي بتتنسي بسرعة في مكان واحد: الضمائر والحالات (Dativ وAkkusativ) وأدوات الاستفهام والأرقام وأيام الأسبوع والألوان، وفي الآخر إزاي الجملة الألماني بتتكوّن. دوس على أي ألماني تسمعه.": "The things you forget fastest, in one place: the pronouns, the cases (Dativ and Akkusativ), the question words, the numbers, the days of the week and the colours, and at the end how a German sentence is built. Tap any German word to hear it.", "2 حالات ·": "2 cases ·", "مثال": "examples", "الأكوزاتيف (Akkusativ)": "The accusative (Akkusativ)", "= المفعول به المباشر، يعني الحاجة اللي الفعل واقع عليها. أسهل طريقة تعرفه: اسأل «بيعمل إيه؟ / بيشوف إيه؟».": "= the direct object: the thing the verb acts on. The quickest test is to ask «doing what? / seeing what?».", "الداتيف (Dativ)": "The dative (Dativ)", "= المفعول التاني، يعني الشخص اللي الفعل أو الحاجة بتوصله. أسهل طريقة تعرفه: اسأل «بيساعد مين؟ / بيدّي مين؟».": "= the second object: the person the action or the thing reaches. The quickest test is to ask «helping whom? / giving to whom?».", "في الداتيف الجمع بياخد": "In the dative plural it takes", "زيادة على الاسم نفسه:": "extra on the noun itself:", "بتبقى": "becomes", "بساعد أخويا.": "I help my brother.", "بشكرك على المساعدة.": "I thank you for the help.", "العربية عاجباني.": "I like the car.", "الكتاب بتاع أختي.": "The book belongs to my sister.", "الجزم مش على مقاسي.": "The shoes do not fit me.", "القهوة عاجباني طعمها.": "I like the taste of the coffee.", "برد على المدرس.": "I answer the teacher.", "بنهنيك بعيد ميلادك.": "We congratulate you on your birthday.", "الكلب بيتبعني.": "The dog follows me.", "أنا مصدقك.": "I believe you.", "عندي كلب.": "I have a dog.", "إحنا شايفين فيلم.": "We are watching a film.", "بشتري تفاحة.": "I am buying an apple.", "بناكل الكيكة.": "We eat the cake.", "هو بيشرب شاي.": "He is drinking tea.", "بقرا الكتاب.": "I read the book.", "بكتب جواب.": "I write a letter.", "محتاج قلم.": "I need a pen.", "مش لاقي المفتاح.": "I cannot find the key.", "بحب عيلتي.": "I love my family.", "من خلال / في وسط — بنمشي في الجنينة.": "through / in the middle of — we walk through the park", "لـ / عشان — الهدية دي ليك.": "for — this present is for you", "ضد — بنلعب ضد الفريق التاني.": "against — we play against the other team", "من غير — بشرب قهوة من غير سكر.": "without — I drink coffee without sugar", "حوالين / الساعة — قاعدين حوالين الترابيزة.": "around / o'clock — sitting around the table", "من (جوه) — أنا من مصر.": "from (inside) — I am from Egypt", "عند — ساكن عند عيلتي.": "at / with — I live with my family", "مع — بروح بالأتوبيس.": "with — I go by bus", "بعد / ناحية — بعد الأكل بنروح نتمشى.": "after / towards — after the meal we go for a walk", "من (وقت) — بتعلم ألماني من سنة.": "for (time) — I have been learning German for a year", "من (شخص) — دي هدية من والدي.": "from (a person) — this is a gift from my father", "لـ / عند — رايح عند تيتا.": "to / at — I am going to grandma's", "لو فيه حركة واتجاه (رايح فين) تاخد": "with movement towards a place (going where) it takes", "، ولو فيه مكان ثابت (فين) تاخد": ", and with a fixed place (where) it takes", "أنا رايح المدرسة · حركة": "I am going to school · movement", "أنا في المدرسة · مكان ثابت": "I am at school · fixed place", "بحط الكتاب على الترابيزة · حركة": "I put the book on the table · movement", "الكتاب على الترابيزة · مكان ثابت": "The book is on the table · fixed place", "بدّي الطفل الكورة": "I give the child the ball", "بهدّي أمي كتاب": "I give my mother a book", "المدرس بيشرح للعيال الجرامر": "The teacher explains the grammar to the children", "بوريك الصورة": "I show you the picture", "الفعل اللي بيدّي حاجة لحد بياخد الاتنين مع بعض: الشخص": "A verb that gives something to someone takes both objects at once: the person", "والحاجة": "and the thing", ". ولو مش متأكد من فعل، شوفه في صفحة الأفعال أو اسأل نفسك: بيوصّل حاجة لشخص؟": ". If you are unsure about a verb, look it up on the verbs page or ask yourself: does it pass something to a person?", "12 أداة": "12 question words", "من 21 لفوق بيتقلب الترتيب: الوحدة الأول، بعدها": "From 21 upwards the order flips: the unit first, then", "(يعني «و»)، وبعدها العشرة. فـ«واحد وعشرين» بتتقال بالعكس: واحد + و + عشرين.": "(«and»), then the ten. So «one and twenty» comes out backwards: one + and + twenty.", "قبل اليوم بنحط": "Before a day we use", "لما نتكلم عن يوم معيّن، وبنزوّد": "when we mean one particular day, and we add", "على اليوم لما يكون متكرر كل أسبوع.": "to the day when it repeats every week.", "لون +": "colours +", "اللون بعد": "A colour after", "بيفضل زي ما هو، لكن لو جيت قبل الاسم بياخد نهاية.": "stays as it is, but before a noun it takes an ending.", "بتنفي الفعل أو الصفة أو اسم معاه أداة تعريف أو ضمير ملكية.": "negates a verb, an adjective, or a noun with a definite article or a possessive.", "بتيجي قبل اسم معاه": "comes before a noun with", "أو من غير أداة خالص، وبتتصرف زي ein:": "or with no article at all, and takes the same endings as ein:", "للمذكر والمحايد،": "for masculine and neuter,", "للمؤنث والجمع.": "for feminine and plural.", "أفعال زي": "Verbs like", "بينفصلوا: الجزء اللي بيتصرف بيقعد في المكان التاني، والباقي بيروح آخر الجملة.": "split: the part that conjugates sits in second position and the rest goes to the end of the sentence.", "النطق والحروف": "Pronunciation and letters", "حرف r + الأبجدية بالأمثلة": "the letter r + the alphabet with examples", "الأفعال اليومية": "Everyday verbs", "61 فعل · مع المضارع ومثال": "61 verbs · with the present tense and an example", "القواعد هنا من A1 لحد B2، مش كل حاجة لـ C2. كل موضوع في كارت لوحده: شرح قصير بالعربي وبعده أمثلة ألماني وترجمتها.": "The grammar here runs from A1 to B2, not everything up to C2. Each topic has its own card: a short explanation and then German examples with their translation.", "4 اختيارات · الاتجاهين": "4 choices · both directions", "صح:": "Correct:", "من": "of", "دقة الجلسة:": "Session accuracy:", "متتالية:": "Streak:", "السؤال اللي بعده": "Next question", "نظرة عامة": "Overview", "بيتحفظ على جهازك": "Saved on your device", "كلمة اتجاوبت": "words answered", "الدقة": "accuracy", "كلمة محتاجة مراجعة": "words to review", "غطيت كام من الكلمات": "how much of the vocabulary you have covered", "كلمات محتاجة مراجعة": "Words to review", "من الاختبار": "from the quiz", "امسح كل التقدم": "Clear all progress", "شات مباشر": "Live chat", "ادخل عشان تشارك": "Sign in to take part", "سجّل دخولك وهتلاقي الشات شغال، وتقدر تكلم الأدمن.": "Sign in and the chat is live, so you can message the admin.", "حساب جديد": "Create an account", "اسمك": "Your name", "الإيميل": "Email", "الباسورد": "Password", "أو": "or", "كمّل بحساب جوجل": "Continue with Google", "بنجهّز الشات…": "Setting up the chat…", "ابعت": "Send", "كلم الأدمن": "Message the admin", "رسالتك بتوصل لصاحب الموقع على طول، ومحدش غيرك بيشوفها.": "Your message goes straight to the site owner, and nobody else can see it.", "رسالتك": "Your message", "ابعت للأدمن": "Send to the admin", "عشان تبعت للأدمن لازم تدخل الأول.": "You need to sign in before you can message the admin.", "ادخل من هنا": "Sign in here", "صندوق الأدمن": "Admin inbox", "رسايل المستخدمين": "User messages", "الصفحة دي للمشرف بس": "This page is for the admin only", "مفيش حاجة تتعرض هنا لو حسابك مش أدمن.": "Nothing shows here unless your account is an admin.", "الصوت من المتصفح على جهازك، وكل صفحات التعلم شغالة أوفلاين.": "The voice comes from your browser on your own device, and every learning page works offline.", "المجتمع والشات بس هما اللي بيحتاجوا نت.": "Only the community and the chat need a connection.", "التقدم بيتحفظ في المتصفح ده بس.": "Progress is saved in this browser only.", "· صح": "· correct", "آخر الحروف y z ß": "The last letters y z ß", "أداة تعريف للمؤنث": "the definite article, feminine", "أداة تعريف للمحايد": "the definite article, neuter", "أداة تعريف للمذكر": "the definite article, masculine", "أسئلة": "questions", "أمثلة: der (دِيا) – Bier (بِيا) – Wetter (فِتّا) – Uhr (أُوَه).": "Examples: der – Bier – Wetter – Uhr.", "أنا أتحدث الألمانية": "I speak German", "أنا أتعلم الألمانية": "I am learning German", "أنا أحب الألماني": "I like German", "أنا أعيش في برلين": "I live in Berlin", "أنا أكون / أنا": "I am / I", "أنا اسمي": "my name is", "أنا من …": "I am from …", "أهلاً": "hello", "أهلاً / سلام": "hello / bye", "أهلاً صاحبي": "hello, my friend", "أين": "where", "أين تسكن؟ (رسمي)": "Where do you live? (formal)", "أين تسكن؟ (غير رسمي)": "Where do you live? (informal)", "أين هي السيارة؟": "Where is the car?", "أيوه / نعم": "yes", "إلى اللقاء (رسمي)": "Goodbye (formal)", "إلى اللقاء (في التليفون)": "Goodbye (on the phone)", "اثنان": "two", "اختار الكلمة الألماني": "Choose the German word", "اختار المعنى العربي": "Choose the English meaning", "اسمع الجملة": "Listen to the sentence", "اسمع المثال": "Listen to the example", "اسمي …": "my name is …", "اكشف المعنى": "Show the meaning", "الألمانية لغة": "German is a language", "البلوفر (السويتر)": "the jumper (sweater)", "البوليس / الشرطة": "the police", "التحيات": "Greetings", "التعريف بالنفس": "Introducing yourself", "الجد (جدو)": "the grandfather (grandpa)", "الجدة": "the grandmother", "الدرس الرابع: حرف r": "Lesson four: the letter r", "الشارع": "the street", "الشمس": "the sun", "الصلصة": "the sauce", "القبلة": "the kiss", "الكلمة": "the word", "المحاضرة": "the lecture", "امرأة": "woman", "بيت": "house", "تحيات وجمل أساسية": "greetings and basic sentences", "ترابيزة / طاولة": "table", "تصبح على خير": "good night", "تفاح (جمع)": "apples (plural)", "تفاحة": "apple", "جاكيت": "jacket", "جرذ / فأر كبير": "rat", "جزيرة": "island", "جمل": "sentences", "جمل ·": "sentences ·", "جيبة": "skirt", "حديقة": "garden", "حرف r": "the letter r", "حرف y": "the letter y", "حرف z": "the letter z", "حرف ß (إس مضاعفة)": "the letter ß (double s)", "رجل": "man", "ساعة": "the clock", "سلام (بعدين)": "bye (later)", "سلام (قريب)": "see you soon", "سلام / باي": "bye", "سِنّة / ضرس": "tooth", "شكراً": "thank you", "شوية / القليل": "a little", "صباح الخير": "good morning", "صح ✅": "Correct ✅", "طائر / عصفور": "bird", "طعام / أكل": "food", "طفل": "child", "عجلة (دراجة)": "bicycle", "عربية": "car", "غلط": "Wrong", "غلط — الصح:": "Wrong. The answer:", "فم": "mouth", "في ألمانيا يتحدثون الألمانية": "In Germany they speak German", "في السيارة": "in the car", "قنديل البحر": "jellyfish", "كتاب": "book", "كلمات": "words", "كلمات الحروف A–O": "Words for the letters A–O", "كلمات الحروف P–W": "Words for the letters P–W", "كلمات وجمل الدرس الأول": "Words and sentences from lesson one", "كلمة": "word", "كلمة ·": "word ·", "لأ / لا": "no", "لسه مفيش كلمات غلط. اعمل الاختبار وأنا هجمعلك اللي محتاج مراجعة هنا.": "No wrong words yet. Take the quiz and I will gather whatever needs review here.", "ما اسمك؟ (رسمي)": "What is your name? (formal)", "ما اسمك؟ (غير رسمي)": "What is your name? (informal)", "مبنى البلدية": "the town hall", "مرحباً": "hello", "مساء الخير": "good evening", "مسابقة / اختبار قصير": "quiz", "مش راء عربية زي «ر». أمثلة: rot (روت) – rennen (رينّن).": "It is not an Arabic r. Examples: rot – rennen.", "من أين أنت؟ (رسمي)": "Where are you from? (formal)", "مواضيع ·": "topics ·", "موزة": "banana", "نهارك سعيد (تحية بالنهار)": "good day (daytime greeting)", "هتمسح كل التقدم والكلمات اللي غلطت فيها. متأكد؟": "This will clear all your progress and every word you got wrong. Are you sure?", "هذا كلام فارغ": "That is nonsense", "هل تأتي؟ / من أين أنت؟ (غير رسمي)": "Are you coming? / Where are you from? (informal)", "وأنت؟ (رسمي)": "And you? (formal)", "وأنت؟ (غير رسمي)": "And you? (informal)", "يا": "yes", "يجري": "runs", "يمكن": "maybe", "يمين": "right", "١) في أول الكلمة أو أول المقطع: بيتنطق شبه غ خفيفة من الزور.": "1) At the start of a word or a syllable: a soft sound from the back of the throat.", "٢) بعد متحرك أو في آخر الكلمة: بيتحوّل لصوت خفيف زي «أ».": "2) After a vowel or at the end of a word: it turns into a soft «a».", "٣) في نهاية الكلمة بـ -er: «ـا» خفيفة: Politiker (بوليتيكا).": "3) At the end of a word in -er: a soft «-a»: Politiker.", "٤) بعد ساكن (br, dr, gr, kr, pr): سريع: krank (كرانك).": "4) After a consonant (br, dr, gr, kr, pr): quick: krank.", "٥) الدرس بيرتّب الكلمات حسب مكان الـ r في الكلمة.": "5) The lesson groups the words by where the r sits in the word.", "شغل": "work", "كورة": "ball", "كمبيوتر": "computer", "كافيه": "café", "المدير / الشيف": "the boss / the chief", "قرية": "village", "دش": "shower", "تاريخ": "date", "آيس كريم": "ice cream", "فيل": "elephant", "ركن": "corner", "شباك": "window", "عيلة": "family", "سمكة": "fish", "فلوس": "money", "كوباية": "glass", "كلب": "dog", "إيد": "hand", "معلومة": "information", "قنفذ": "hedgehog", "سنة": "year", "ولد": "boy", "قهوة": "coffee", "قطة": "cat", "نور": "light", "مدرس": "teacher", "لمبة": "lamp", "راجل": "man", "لبن": "milk", "بحر": "sea", "ليل": "night", "مناخير": "nose", "اسم": "name", "جدة": "grandmother", "جد": "grandfather", "فاكهة": "fruit", "بيتزا": "pizza", "ورق": "paper", "بلوفر": "jumper (sweater)", "نبع / مصدر": "spring / source", "مسابقة": "quiz", "كلام فارغ": "nonsense", "عجلة": "wheel", "فاتورة": "bill", "مدرسة": "school", "شمس": "sun", "ابن": "son", "ترابيزة": "table", "شنطة": "bag", "شاي": "tea", "مترو": "underground (U-Bahn)", "حصة درس": "lesson", "بابا": "dad", "عصفور": "bird", "البياع": "shop assistant", "مياه": "water", "أسبوع": "week", "جو": "weather", "زيلوفون (آلة موسيقية)": "xylophone (a musical instrument)", "حرف نادر في الألماني، وأشهر كلمة بتبدأ بيه هي دي.": "A rare letter in German, and the best-known word that starts with it is this one.", "يوجا": "yoga", "حرف قليل، أغلب الكلمات الأجنبية اللي بتبدأ بيه.": "A rare letter too: most words that start with it are borrowed.", "قطار": "train", "وقت": "time", "طبيبة": "doctor (a woman)", "مشابه": "similar", "زيت": "oil", "النمسا": "Austria", "تمرين": "exercise", "فوق / عن": "over / about", "يترجم": "to translate", "القدم": "foot", "كبير": "big", "مفيش كلمة ألماني بتبدأ بـ ß، فدي أشهر كلمات فيها الحرف.": "No German word starts with ß, so these are the best-known words that contain it.", "أدوات التعريف": "Definite articles", "كل اسم في الألماني معاه أداة: der للمذكر، die للمؤنث، das للمحايد. الأداة جزء من الكلمة، فالأحسن تحفظها معاها من أول يوم.": "Every German noun comes with an article: der for masculine, die for feminine, das for neuter. The article is part of the word, so learn it with the noun from day one.", "الترابيزة جديدة.": "The table is new.", "الست مدرسة.": "The woman is a teacher.", "الطفل بيلعب.": "The child is playing.", "التنكير": "Indefinite articles", "ein للمذكر والمحايد، eine للمؤنث. بنستخدمها لما بنتكلم عن حاجة أول مرة أو مش محددة. وفي النفي بتبقى kein / keine.": "ein for masculine and neuter, eine for feminine. We use it for something mentioned for the first time, or not specified. In the negative it becomes kein / keine.", "دي عربية.": "This is a car.", "عندي سؤال.": "I have a question.", "هو مدرس شاطر.": "He is a good teacher.", "الجمع": "The plural", "الجمع بياخد die دايمًا. أشهر النهايات: -e و -er و -n/-en و -s، وساعات مفيش نهاية خالص مع تغيير الحرف لـ Umlaut.": "The plural always takes die. The commonest endings are -e, -er, -n/-en and -s, and sometimes there is no ending at all, just an umlaut.", "الكتاب → الكتب": "the book → the books", "الست → الستات": "the woman → the women", "العربية → العربيات": "the car → the cars", "تصريف المضارع": "Present tense conjugation", "بنشيل -en من المصدر ونحط النهاية: ich -e، du -st، er/sie/es -t، wir -en، ihr -t، sie/Sie -en. فيه أفعال بتغيّر الحرف مع du و er (sprichst، fährt).": "We drop -en from the infinitive and add the ending: ich -e, du -st, er/sie/es -t, wir -en, ihr -t, sie/Sie -en. Some verbs change their vowel with du and er (sprichst, fährt).", "أنت بتتكلم كويس.": "You speak well.", "هو رايح برلين.": "He is going to Berlin.", "ترتيب الجملة": "Word order", "في الجملة الخبرية الفعل بييجي في المكان التاني دايمًا. لو بدأت بظرف زمن، الفاعل بييجي بعد الفعل مش قبله.": "In a statement the verb always comes in second position. If you open with a time word, the subject comes after the verb, not before it.", "أنا رايح السينما النهارده.": "I am going to the cinema today.", "النهارده أنا رايح السينما.": "Today I am going to the cinema.", "يوم الاتنين هو بيشتغل.": "On Monday he works.", "النفي": "Negation", "nicht بتنفي الفعل أو الصفة أو الجملة كلها، و kein / keine بتنفي الاسم اللي كان هياخد ein.": "nicht negates a verb, an adjective or the whole sentence, and kein / keine negates the noun that would otherwise take ein.", "أنا مش بشتغل.": "I am not working.", "ده مش كتابي.": "That is not my book.", "معنديش فلوس.": "I have no money.", "السؤال": "Questions", "سؤال بـ نعم أو لا: الفعل بييجي الأول. سؤال W: كلمة السؤال الأول وبعدها الفعل على طول.": "A yes/no question: the verb comes first. A W-question: the question word first, then the verb straight after it.", "هتيجي النهارده؟": "Are you coming today?", "أنت ساكن فين؟": "Where do you live?", "الماضي التام": "The perfect tense", "haben أو sein + التصريف التالت (Partizip II). أفعال الحركة والتغيير بتاخد sein، والباقي haben. ده الزمن اللي بتستخدمه في الكلام.": "haben or sein + the past participle (Partizip II). Verbs of movement and change take sein, the rest take haben. This is the tense you use when you speak.", "أنا أكلت.": "I have eaten.", "هو راح القاهرة.": "He has gone to Cairo.", "إحنا قرينا الكتاب.": "We have read the book.", "السابقة (auf-, an-, ein-, mit-...) بتفصل وتروح آخر الجملة في المضارع والماضي البسيط، لكن بتفضل ملزوقة في الماضي التام.": "The prefix (auf-, an-, ein-, mit-...) separates and moves to the end of the sentence in the present and the simple past, but stays attached in the perfect tense.", "هو هيكلمني بكرة.": "He will call me tomorrow.", "أنا صحيت الساعة ٧.": "I woke up at seven.", "الأفعال المساعدة": "Modal verbs", "können و müssen و wollen و dürfen و sollen و mögen. الفعل التاني بيروح آخر الجملة في صيغة المصدر.": "können, müssen, wollen, dürfen, sollen and mögen. The second verb goes to the end of the sentence in the infinitive.", "أنا بعرف أطبخ كويس.": "I can cook well.", "لازم تمشي دلوقتي.": "You have to go now.", "ينفع أدخن هنا؟": "May I smoke here?", "حالة الجر": "The dative case", "الحالة التالتة للمفعول غير المباشر. الأدوات: dem، der، dem، den + n للجمع. والضمائر: mir، dir، ihm، ihr، uns، euch، ihnen.": "The third case, for the indirect object. The articles: dem, der, dem, den + n in the plural. The pronouns: mir, dir, ihm, ihr, uns, euch, ihnen.", "أنا بدي الكتاب للراجل.": "I give the book to the man.", "هي بتساعد مامتها.": "She helps her mother.", "حروف الجر المكانية": "Prepositions of place", "in، an، auf، über، unter، vor، hinter، neben، zwischen. سؤال wo (فين) → Dativ، سؤال wohin (لفين) → Akkusativ.": "in, an, auf, über, unter, vor, hinter, neben, zwischen. The question wo (where) → dative, the question wohin (where to) → accusative.", "الكتاب على الترابيزة.": "The book is on the table.", "أنا بحط الكتاب على الترابيزة.": "I put the book on the table.", "إحنا ساكنين في المدينة.": "We live in the city.", "الجملة الثانوية": "The subordinate clause", "weil و dass بيبعتوا الفعل لآخر الجملة. نفس الحكاية مع wenn و obwohl.": "weil and dass send the verb to the end of the sentence. Same with wenn and obwohl.", "بتعلم ألماني عشان بشتغل في برلين.": "I am learning German because I work in Berlin.", "أنا عارف إنه تعبان.": "I know that he is tired.", "هي مش جاية عشان معندهاش وقت.": "She is not coming because she has no time.", "المقارنة والتفضيل": "Comparison and superlative", "المقارنة: الصفة + er + als. التفضيل: am + sten أو der/die/das + ste. وفيه شواذ: gut → besser → am besten.": "Comparative: adjective + er + als. Superlative: am + sten, or der/die/das + ste. And there are irregulars: gut → besser → am besten.", "علي أطول من عمر.": "Ali is taller than Omar.", "ده أحسن مطعم.": "That is the best restaurant.", "هي بتجري أسرع مني.": "She runs faster than me.", "الماضي البسيط": "The simple past", "أكتر في الكتابة والحكي الرسمي. sein و haben و المودال بيتستخدموا في الكلام العادي كمان.": "Mostly in writing and formal speech. sein, haben and the modals are used in everyday speech too.", "أنا كنت في البيت امبارح.": "I was at home yesterday.", "هو مكانش عنده وقت.": "He had no time.", "كان لازم نستنى كتير.": "We had to wait a long time.", "المبني للمجهول": "The passive", "werden + Partizip II. المهم هو اللي بيحصل مش مين عمله.": "werden + Partizip II. What matters is what happens, not who does it.", "البيت بيتبني.": "The house is being built.", "الباب اتفتح.": "The door was opened.", "هنا بيتكلموا ألماني.": "German is spoken here.", "الجمل الوصلية": "Relative clauses", "der / die / das + نهاية حسب الجنس والحالة، والفعل بيروح آخر الجملة.": "der / die / das + an ending that follows gender and case, and the verb goes to the end of the clause.", "الراجل اللي واقف هناك ده بابا.": "The man standing over there is my father.", "الكتاب اللي بقراه حلو.": "The book I am reading is good.", "الست اللي أعرفها ساكنة هنا.": "The woman I know lives here.", "الأفعال الانعكاسية": "Reflexive verbs", "sich + الضمير الانعكاسي (mich، dich، sich...). الفعل بيرجع على الفاعل نفسه.": "sich + the reflexive pronoun (mich, dich, sich...). The action falls back on the subject itself.", "أنا مبسوط.": "I am pleased.", "هو مهتم بالمزيكا.": "He is interested in music.", "إحنا هنتقابل الساعة ٨.": "We are meeting at eight.", "نهايات الصفة": "Adjective endings", "الصفة قبل الاسم بتاخد نهاية حسب أداة التعريف والحالة. بعد ein/kein و من غير أداة النهاية بتتغير.": "An adjective before a noun takes an ending that follows the article and the case. After ein/kein, and with no article at all, the ending changes.", "ده نبيت حلو.": "That is a good wine.", "أنا شايف الراجل العجوز.": "I see the old man.", "عندها عربية جديدة.": "She has a new car.", "حروف الجر مع الجر": "Prepositions with the genitive", "wegen، trotz، während، statt + اسم في حالة الجر (des / der).": "wegen, trotz, während, statt + a noun in the genitive (des / der).", "بسبب الجو هنقعد في البيت.": "Because of the weather we are staying at home.", "رغم البرد هنتمشى.": "Despite the cold we are going for a walk.", "أثناء الحصة محدش بيتكلم في التليفون.": "During the lesson nobody talks on the phone.", "المستقبل": "The future", "werden + المصدر. وفي الكلام العادي كتير بنستخدم المضارع مع ظرف زمن.": "werden + the infinitive. In everyday speech we often use the present with a time word instead.", "هاجي بكرة.": "I will come tomorrow.", "هتمطر قريب.": "It will rain soon.", "هنعملها.": "We will do it.", "صيغة الأمر": "The imperative", "مع du بنشيل -st، مع ihr بنشيل -en، ومع Sie الفعل + Sie. الأفعال اللي بتغيّر الحرف (a → ä) بترجع لأصلها.": "With du we drop -st, with ihr we drop -en, and with Sie it is the verb + Sie. Verbs that change their vowel (a → ä) go back to the stem.", "تعال هنا!": "Come here!", "افتحوا الكتب!": "Open your books!", "لو سمحت سوق بالراحة!": "Please drive carefully!", "الشرط والتمني": "Conditional and wishes", "hätte و wäre و würde + المصدر. للطلبات المهذبة والافتراض والتمني.": "hätte, wäre and würde + the infinitive. For polite requests, hypotheses and wishes.", "عايز قهوة لو سمحت.": "I would like a coffee, please.", "لو كان عندي وقت كنت جيت.": "If I had had time, I would have come.", "ده ممكن؟": "Would that be possible?", "المبني للمجهول المتقدم": "The passive with modals", "مع المودال: muss + Partizip II + werden. وفي الماضي التام: ist gebaut worden.": "With a modal: muss + Partizip II + werden. And in the perfect: ist gebaut worden.", "المشكلة لازم تتحل.": "The problem has to be solved.", "البيت اتبني سنة ١٩٩٠.": "The house was built in 1990.", "الشغل ينفع يتعمل بكرة.": "The work can be done tomorrow.", "الجمل الوصلية مع حروف الجر": "Relative clauses with prepositions", "حرف الجر بييجي قبل الـ der / die / das: mit dem، über das، in der.": "The preposition comes before the der / die / das: mit dem, über das, in der.", "الصاحب اللي بشتغل معاه لطيف.": "The friend I work with is nice.", "الموضوع اللي بنتكلم فيه مهم.": "The topic we are talking about is important.", "المدينة اللي ساكن فيها صغيرة.": "The town I live in is small.", "الكلمات الرابطة": "Connecting words", "بتبدأ الجملة والفعل بييجي بعدها على طول، وبتوصل سبب أو نتيجة أو تناقض.": "They open the sentence and the verb follows straight after, and they join a reason, a result or a contrast.", "بتمطر، عشان كده هنقعد في البيت.": "It is raining, so we are staying at home.", "هو تعبان، ومع كده بيكمل شغل.": "He is tired, and he carries on working all the same.", "وقتي قليل، ومع ذلك هساعدك.": "I have little time, and I will help you anyway.", "المصدر مع zu": "The infinitive with zu", "um ... zu للهدف، و zu بعد أفعال زي versuchen و vergessen، وبعد الصفات.": "um ... zu for a purpose, and zu after verbs like versuchen and vergessen, and after adjectives.", "بتعلم ألماني عشان أدرس في ألمانيا.": "I am learning German in order to study in Germany.", "بحاول أنام بدري.": "I am trying to sleep early.", "مهم تتمرن كل يوم.": "It is important to practise every day.", "اسمية الأفعال": "Nominalisation", "المصدر بيتحول لاسم (das Lesen) وده بيسهل الجملة الرسمية، وكمان الصفة بتتحول لاسم (die Freiheit).": "The infinitive turns into a noun (das Lesen), which makes formal sentences easier, and an adjective turns into a noun too (die Freiheit).", "القراية ممتعة.": "Reading is enjoyable.", "بعد الأكل هنتمشى.": "After eating we will go for a walk.", "التحضير بياخد وقت طويل.": "The preparation takes a long time.", "الكلام غير المباشر": "Reported speech", "في نقل كلام حد رسميًا: er sei، er habe، er komme. أكتر في الأخبار والتقارير.": "For reporting what someone said formally: er sei, er habe, er komme. More common in news and reports.", "هو بيقول إنه تعبان.": "He says he is tired.", "هي بتقول إن معندهاش وقت.": "She says she has no time.", "المدرس بيقول إننا لازم نقرا أكتر.": "The teacher says we have to read more.", "أهلاً / مرحباً": "hello / hi", "نهارك سعيد": "good day", "إلى اللقاء": "goodbye", "لو سمحت / العفو": "please / you are welcome", "آسف / المعذرة": "sorry / excuse me", "إزيك؟": "how are you?", "سلام بعدين": "see you later", "أهلاً وسهلاً": "welcome", "صباح الخير يا مدام مولر!": "Good morning, Mrs Müller!", "أهلاً، أنا اسمي علي.": "Hello, my name is Ali.", "أنا كويس، شكراً.": "I am well, thank you.", "إلى اللقاء، لبكرة!": "Goodbye, see you tomorrow!", "آسف، أنا مش فاهم.": "Sorry, I do not understand.", "إزيك؟ (رسمي)": "How are you? (formal)", "بتتكلم ألماني؟": "Do you speak German?", "عندك كام سنة؟": "How old are you?", "الشغل": "Work", "الشغل / الوظيفة": "work / job", "العمل": "work", "المهنة": "profession", "المدرس": "the teacher", "المدرسة": "the school", "الدكتور": "the doctor", "المهندس": "the engineer", "البيّاع": "the shop assistant", "المكتب": "the office", "الزميل": "the colleague", "الشركة": "the company", "المدير": "the manager", "المرتب": "the salary", "أنا بشتغل في مكتب.": "I work in an office.", "أبويا مدرس.": "My father is a teacher.", "هي بتشتغل في شركة في برلين.": "She works at a company in Berlin.", "عندي شغل جديد.": "I have a new job.", "الشغل بيبدأ الساعة ٨.": "Work starts at eight.", "هو بيدور على وظيفة.": "He is looking for a job.", "شغلك إيه؟": "What do you do?", "بتشتغل فين؟": "Where do you work?", "بتحب تشتغل في المكتب؟": "Do you like working in the office?", "بتشتغل كام ساعة؟": "How many hours do you work?", "عندك شغل جديد؟": "Do you have a new job?", "الشغل بيبدأ إمتى؟": "When does work start?", "العيلة": "Family", "الأب / بابا": "father / dad", "الأم / ماما": "mother / mum", "الأخ": "brother", "الأخت": "sister", "الابن": "son", "البنت (الابنة)": "daughter", "الطفل": "child", "العم / الخال": "uncle", "العمة / الخالة": "aunt", "الوالدين": "parents", "الجد": "grandfather", "متجوز": "married", "عندي أخين وأخت.": "I have two brothers and a sister.", "أمي دكتورة.": "My mother is a doctor.", "أبويا بيشتغل في القاهرة.": "My father works in Cairo.", "عيلتي كبيرة.": "My family is big.", "عندها ابن وبنتين.": "She has a son and two daughters.", "جدودي ساكنين في بدر.": "My grandparents live in Badr.", "عندك إخوات؟": "Do you have brothers or sisters?", "اسم أمك إيه؟": "What is your mother's name?", "أهلك ساكنين فين؟": "Where does your family live?", "إنت متجوز؟": "Are you married?", "أخوك عنده كام سنة؟": "How old is your brother?", "الأكل": "Food", "المية": "water", "العيش": "bread", "الرز": "rice", "اللحمة": "meat", "الفرخة": "chicken", "السمك": "fish", "الجبنة": "cheese", "البيضة": "egg", "التفاحة": "apple", "القهوة": "coffee", "الشاي": "tea", "الخضار": "vegetables", "لذيذ": "delicious", "أنا بشرب قهوة باللبن.": "I drink coffee with milk.", "الأكل لذيذ جداً.": "The food is very good.", "بحب آكل رز بالفرخة.": "I like eating rice with chicken.", "هو بيشرب شاي كل صباح.": "He drinks tea every morning.", "إحنا هنطبخ النهاردة بالليل مع بعض.": "We are going to cook together tonight.", "عايز عيش لو سمحت.": "I would like bread, please.", "بتحب تاكل إيه؟": "What do you like to eat?", "بتشرب قهوة ولا شاي؟": "Do you drink coffee or tea?", "بتاكل لحمة؟": "Do you eat meat?", "تحب تشرب حاجة؟": "Would you like something to drink?", "الأكل طعمه إيه؟": "How does the food taste?", "بتطبخ كل يوم؟": "Do you cook every day?", "التسوق": "Shopping", "السوبر ماركت": "the supermarket", "المحل": "the shop", "السعر": "the price", "الفلوس": "the money", "الكاشير": "the checkout", "عربية السوبر ماركت": "the shopping trolley", "رخيص": "cheap", "غالي": "expensive", "الشنطة": "the bag", "الخصم": "the discount", "المقاس": "the size", "الفاتورة": "the bill", "أنا رايح السوبر ماركت النهاردة.": "I am going to the supermarket today.", "العيش رخيص النهاردة.": "The bread is cheap today.", "الجاكيت دي غالية أوي.": "This jacket is very expensive.", "عايز شنطة لو سمحت.": "I would like a bag, please.", "هو بيشتري كيلوين تفاح.": "He is buying two kilos of apples.", "عندك ده مقاس M؟": "Do you have this in size M?", "أقدر أدفع بالكارت؟": "Can I pay by card?", "السوبر ماركت فين؟": "Where is the supermarket?", "ده في العرض؟": "Is this on offer?", "تحب شنطة؟": "Would you like a bag?", "السفر": "Travel", "الرحلة": "the trip", "القطر": "the train", "الأتوبيس": "the bus", "الطيارة": "the plane", "محطة القطر": "the train station", "المطار": "the airport", "التذكرة": "the ticket", "الفندق": "the hotel", "الشنطة (السفر)": "the suitcase", "الأجازة": "the holiday", "يمشي / يسوق": "to go / to drive", "يطير": "to fly", "المدينة": "the city", "يوصل": "to arrive", "أنا رايح برلين بالقطر.": "I am going to Berlin by train.", "القطر بيوصل الساعة ٩.": "The train arrives at nine.", "إحنا طايرين مصر بكرة.": "We are flying to Egypt tomorrow.", "الفندق في السنتر.": "The hotel is in the centre.", "أنا اشتريت تذكرة.": "I bought a ticket.", "الرحلة بتاخد تلات ساعات.": "The journey takes three hours.", "القطر بيقوم إمتى؟": "When does the train leave?", "بتروح بالأتوبيس ولا القطر؟": "Do you go by bus or by train?", "الفندق فين؟": "Where is the hotel?", "معاك تذكرة؟": "Do you have a ticket?", "الرحلة بتاخد قد إيه؟": "How long does the journey take?", "الوقت": "Time", "الساعة (الجهاز)": "the clock", "اليوم": "the day", "الأسبوع": "the week", "الشهر": "the month", "السنة": "the year", "النهاردة": "today", "بكرة": "tomorrow", "إمبارح": "yesterday", "دلوقتي": "now", "الصبح": "the morning", "بالليل (المسا)": "the evening", "بدري": "early", "متأخر": "late", "دلوقتي الساعة ٨.": "It is eight o'clock now.", "بشتغل من ٩ لـ ٥.": "I work from nine to five.", "النهاردة الاتنين.": "Today is Monday.", "بكرة مش فاضي.": "Tomorrow I am not free.", "في الويك إند أنا في البيت.": "At the weekend I am at home.", "الكورس بيبدأ الأسبوع الجاي.": "The course starts next week.", "الساعة كام؟": "What time is it?", "الدرس بيبدأ إمتى؟": "When does the lesson start?", "إنت فاضي النهاردة؟": "Are you free today?", "النهاردة يوم إيه؟": "What day is it today?", "الساعة بقت كام؟": "What time is it now?", "بتعمل إيه في الويك إند؟": "What do you do at the weekend?", "الصحة": "Health", "دكتور الأسنان": "the dentist", "المستشفى": "the hospital", "الصيدلية": "the pharmacy", "الدوا": "the medicine", "القرص": "the tablet", "الراس": "the head", "البطن": "the stomach", "الزور": "the throat", "السخونية": "the fever", "عيان / مريض": "ill / sick", "كويس / سليم": "well / healthy", "تعبان / نعسان": "tired / sleepy", "الألم": "the pain", "أنا مش حاسس إني كويس.": "I do not feel well.", "عندي صداع.": "I have a headache.", "هو عيان وقاعد في البيت.": "He is ill and staying at home.", "هي رايحة للدكتور.": "She is going to the doctor.", "خد الدوا مرتين في اليوم.": "Take the medicine twice a day.", "أنا تعبان جداً.": "I am very tired.", "مالك؟ / إيه اللي وجعك؟": "What is wrong? / What hurts?", "عندك سخونية؟": "Do you have a fever?", "الصيدلية فين؟": "Where is the pharmacy?", "حاسس بإيه؟": "How do you feel?", "عندك ألم؟": "Do you have pain?", "معادك إمتى؟": "When is your appointment?", "البيت": "Home", "الشقة": "the flat", "الأوضة": "the room", "المطبخ": "the kitchen", "الحمام": "the bathroom", "أوضة النوم": "the bedroom", "الترابيزة": "the table", "الكرسي": "the chair", "السرير": "the bed", "الباب": "the door", "الشباك": "the window", "المفتاح": "the key", "الإيجار": "the rent", "أنا ساكن في شقة صغيرة.": "I live in a small flat.", "البيت فيه تلات أوض.": "The house has three rooms.", "المطبخ جديد.": "The kitchen is new.", "سريري مريح جداً.": "My bed is very comfortable.", "الباب مفتوح.": "The door is open.", "إحنا ساكنين في الدور التاني.": "We live on the second floor.", "ساكن فين؟": "Where do you live?", "شقتك كبيرة قد إيه؟": "How big is your flat?", "معاك مفتاح؟": "Do you have a key?", "البيت فيه كام أوضة؟": "How many rooms does the house have?", "المطبخ جديد؟": "Is the kitchen new?", "ساكن لوحدك؟": "Do you live alone?", "الاتجاهات": "Directions", "شمال": "left", "على طول / دغري": "straight on", "الناصية": "the corner", "إشارة المرور": "the traffic lights", "الميدان": "the square", "الكوبري": "the bridge", "قريب": "near", "بعيد": "far", "الخريطة": "the map", "يلف / ياخد يمين أو شمال": "to turn right or left", "الطريق": "the road", "محطة الأتوبيس": "the bus stop", "امشي على طول وبعدين يمين.": "Go straight on, then right.", "الصيدلية ورا الناصية.": "The pharmacy is round the corner.", "محطة القطر مش بعيدة من هنا.": "The train station is not far from here.", "خد شمال عند الإشارة.": "Turn left at the traffic lights.", "ده الطريق الغلط.": "That is the wrong road.", "الكوبري ورا الميدان.": "The bridge is behind the square.", "أوصل للسنتر إزاي؟": "How do I get to the centre?", "بعيد من هنا؟": "Is it far from here?", "أنا في الطريق الصح؟": "Am I on the right road?", "أقرب محطة أتوبيس فين؟": "Where is the nearest bus stop?", "لازم أخد شمال؟": "Should I turn left?", "<b>المضارع:</b> <span class=\"fv\" dir=\"ltr\">": "<b>Present tense:</b> <span class=\"fv\" dir=\"ltr\">", "الألماني — كلمات، حروف، أفعال واختبار": "German — words, letters, verbs and a quiz", "· عربي": "· Arabic", "🐢 نطق بطيء": "🐢 Slow pronunciation", "9 ضمائر ·": "9 pronouns ·", "الفعل المنتظم = جذر الفعل + النهاية:": "A regular verb = stem + ending:", ". er و sie و es و ihr كلهم نهايتهم": ". er, sie, es and ihr all take", "، و wir و sie (هم) و Sie (حضرتك) نهايتهم": ", and wir, sie (they) and Sie (formal you) take", ". يعني": ". So", "هي نفس صيغة «هم» بالظبط.": "it is exactly the same form as «they».", "لو الجذر خالص بـ": "When the stem ends in", "بنزوّد": "we add", "عشان النطق:": "for pronunciation:", "،": ",", ". والأفعال الشاذة بتغيّر الحرف في du و er / sie / es بس:": ". Strong verbs change their vowel in du and er / sie / es only:", "12 أداة ·": "12 words ·", "نفس السؤال بيتصرّف مع كل ضمير:": "The same question moves across the pronouns:", "— أداة الاستفهام ثابتة، والفعل هو اللي بيتغير مع الضمير.": "— the question word stays fixed, the verb is what changes with the pronoun.", "و": "and", "مستخدم": "user", "مش قادر يجيب الرسايل دلوقتي. جرّب تحديث الصفحة.": "Cannot load the messages right now. Try refreshing the page.", "لسه مفيش رسايل. ابدأ انت الكلام.": "No messages yet. You start the conversation.", "بنجيب الرسايل…": "Loading the messages…", "رسالة ·": "message ·", "جديدة": "new", "مفيش رسايل لسه.": "No messages yet.", "✓ مقروءة": "✓ Read", "علّم كمقروءة": "Mark as read", "اتعلّمت كمقروءة.": "Marked as read.", "اعمل حساب": "Sign up", "اعمل حساب جديد": "Create a new account", "اكتب الإيميل والباسورد.": "Enter your email and password.", "بندخل…": "Signing in…", "بنعمل الحساب…": "Creating the account…", "بعتنالك إيميل تأكيد. افتحه واضغط اللينك وبعدين ادخل.": "We sent you a confirmation email. Open it, tap the link, then sign in.", "الحساب جاهز، Welcome": "Your account is ready, welcome", "حصلت مشكلة في الاتصال. جرّب تاني.": "Something went wrong with the connection. Try again.", "مكتبة الاتصال مش محمّلة. جرّب تحديث الصفحة.": "The connection library is not loaded. Try refreshing the page.", "بنجهّز الدخول بجوجل…": "Setting up Google sign-in…", "مش قادر أبدأ الدخول بجوجل دلوقتي. جرّب تاني.": "Cannot start Google sign-in right now. Try again.", "ادخل الأول عشان تبعت.": "Sign in first to send.", "اكتب رسالتك الأول.": "Write your message first.", "بنبعت…": "Sending…", "وصلت للأدمن. شكراً!": "Sent to the admin. Thank you!", "؟": "?", "الأعضاء": "Members", "بروفايلي": "My profile", "بنجيب الأعضاء…": "Loading the members…", "ادخل الأول عشان تشوف الأعضاء وتتابعهم.": "Sign in first to see the members and follow them.", "لسه مفيش أعضاء غيرك. ابعت اللينك لحد يجي.": "No members besides you yet. Send the link to someone.", "متابع ·": "followers ·", "صديق": "friend", "متابع": "follower", "متابعة": "following", "اقبل الصداقة": "Accept the friend request", "الطلب مبعوت": "Request sent", "أضف صديق": "Add friend", "طلب الصداقة اتبعت.": "Friend request sent.", "بقيتوا أصدقاء.": "You are friends now.", "الطلب اترفض.": "Request declined.", "شلت الصداقة.": "Friend removed.", "ادخل الأول عشان تعمل بروفايل.": "Sign in first to set up your profile.", "ضيف نبذة عنك.": "Add a short bio.", "ألماني": "German", "يتابع": "follows", "شيل الصداقة": "Remove friend", "اقفل": "Close", "تعديل البروفايل": "Edit profile", "طلبات صداقة مستنية ردك": "Friend requests waiting for your answer", "اقبل": "Accept", "ارفض": "Decline", "العربية": "Arabic", "اردو": "Urdu", "غيّر الصورة": "Change the picture", "دوس على الصورة عشان تغيرها (لحد 2 ميجا)": "Tap the picture to change it (up to 2 MB)", "الصورة كبيرة، اختار صورة أصغر من 2 ميجا.": "That picture is too big. Choose one under 2 MB.", "بنرفع الصورة…": "Uploading the picture…", "اتحفظت الصورة ✓": "Picture saved ✓", "اسمك اللي بيظهر للناس": "the name people see", "الاسم قصير جدًا.": "That name is too short.", "اتحفظ الاسم ✓": "Name saved ✓", "نبذة": "Bio", "مستواك في الألماني": "Your German level", "اختار المستوى": "Choose a level", "لغتك الأم": "Your native language", "اختار اللغة": "Choose a language", "بلدك": "Your country", "اتحفظ.": "Saved.", "مش قادر أجيب لينك الصورة.": "Cannot get the picture link.", "المجتمع والرسايل": "Community and messages", "الرسايل": "Messages", "ادخل بحسابك عشان تشارك في الشات العام.": "Sign in to take part in the global chat.", "ادخل بحسابك عشان تشوف رسايلك.": "Sign in to see your messages.", "لسه مفيش أصدقاء. من كارت الأعضاء تحت، ابعت طلب صداقة، وأول ما يتقبل تقدر تتكلم هنا.": "No friends yet. From the members card below, send a friend request, and as soon as it is accepted you can talk here.", "انت:": "You:", "ابدأ الكلام": "Start the conversation", "رجوع": "Back", "لسه مفيش رسايل بينكم. اكتب أول رسالة.": "No messages between you yet. Write the first one.", "اكتب رسالة…": "Write a message…", "مبتدئ": "beginner", "متوسط": "intermediate", "متقدم": "advanced", "مش قادر أجيب الغرف دلوقتي:": "Cannot load the rooms right now:", "مثال: نتكلم ألماني A2": "Example: let us speak German A2", "نوع الغرفة": "Room type", "اللغة": "Language", "المستوى": "Level", "عدد الأماكن": "Number of places", "الغرف الصوتية لحد 6 أشخاص. أول ما تدخل غرفة صوتية المتصفح هيسألك تسمح بالمايك.": "Voice rooms take up to 6 people. When you join a voice room the browser will ask permission to use your microphone.", "اعمل الغرفة": "Create the room", "الكل (": "All (", "تصغير": "Minimise", "توسيع": "Expand", "ادخل بحسابك عشان تشوف الغرف وتدخلها.": "Sign in to see the rooms and join them.", "مفيش غرف بالفلتر ده.": "No rooms match that filter.", "مفيش غرف مفتوحة دلوقتي. اعمل غرفة وابدأ الكلام.": "No rooms are open right now. Create one and start talking.", "هتتشال دلوقتي": "closing now", "فاضية · هتتشال بعد": "empty · closes in", "دقايق لو محدش دخل": "minutes if nobody joins", "🎙 صوتية": "🎙 voice", "إعدادات الغرفة": "Room settings", "ادخل بحسابك الأول.": "Sign in first.", "مش قادر أغيّر نوع الغرفة:": "Cannot change the room type:", "ادخل بحسابك الأول": "Sign in first", "لسه مفيش كلام. ابدأ انت.": "Nothing said yet. You start.", "اكتب رسالة للغرفة…": "Write a message to the room…", "مش متاح": "not available", "اكتب اسم للغرفة (حرفين على الأقل).": "Give the room a name (at least two letters).", "الغرفة ماتعملتش، جرّب تاني.": "The room was not created. Try again.", "مش قادر يتصل": "cannot connect", "من غير مايك": "without a microphone", "دي أول مرة تدخل غرفة صوتية. لما تدوس «شغّل المايك» المتصفح هيسألك تسمح بالمايك، وافق عشان تقدر تتكلم. لو رفضت، هتسمع بس.": "This is your first time in a voice room. When you press «Turn on the mic» the browser will ask permission to use your microphone; allow it so you can speak. If you refuse, you will only listen.", "غرفة نصية — مفيش صوت": "Text room — no sound", "غرفة نصية — مفيش كاميرا": "Text room — no camera", "غرفة نصية — مفيش مشاركة": "Text room — no sharing", "اقفل العرض الكبير": "Close the full-screen view", "في الغرفة": "in the room", "غرف الكلام": "Talk rooms", "غرف نصية وصوتية بالألماني. اختار اللغة والمستوى وعدد الأماكن وادخل اتكلم. الغرف الصوتية لحد 6 أشخاص.": "Text and voice rooms in German. Choose the language, the level and the number of places, and join in. Voice rooms take up to 6 people.", "Language / اللغة": "Language", "مكتبة الاتصال مش محمّلة. اتأكد من النت وجرّب تحديث الصفحة.": "The connection library is not loaded. Check your connection and try refreshing the page."}, hide: {"هيلفن": 1, "دانكن": 1, "جفالن": 1, "جيهورن": 1, "باسن": 1, "شميكن": 1, "أنتورتن": 1, "جراتوليرن": 1, "فولجن": 1, "جلاوبن": 1, "هابن": 1, "زين": 1, "كاوفن": 1, "إسن": 1, "ترينكن": 1, "ليزن": 1, "شرايبن": 1, "براوخن": 1, "فيندن": 1, "ليبن": 1, "ڤير": 1, "ڤاس": 1, "ڤو": 1, "ڤان": 1, "ڤاروم": 1, "ڤي": 1, "ڤوهير": 1, "ڤوهين": 1, "ڤي فيل": 1, "ڤي فيله": 1, "ڤيلشر · ڤيلشه · ڤيلشِس": 1, "ڤيسن": 1, "نول": 1, "آينس": 1, "تسفاي": 1, "دراي": 1, "فير": 1, "فونف": 1, "زيكس": 1, "زيبن": 1, "أخت": 1, "نوين": 1, "تسين": 1, "إلف": 1, "تسفولف": 1, "درايتسين": 1, "فيرتسين": 1, "فونفتسين": 1, "زيكستسين": 1, "زيبتسين": 1, "أختتسين": 1, "نوينتسين": 1, "تسفانتسيخ": 1, "درايسيخ": 1, "فيرتسيخ": 1, "فونفتسيخ": 1, "زيكستسيخ": 1, "زيبتسيخ": 1, "أختتسيخ": 1, "نوينتسيخ": 1, "هوندرت": 1, "تاوزنت": 1, "آينه ميليون": 1, "مونتاج": 1, "دينستاج": 1, "ميتفوخ": 1, "دونرستاج": 1, "فرايتاج": 1, "زامستاج": 1, "زونتاج": 1, "ڤوخِنإنده": 1, "روت": 1, "بلاو": 1, "جرون": 1, "جيلب": 1, "شفارتس": 1, "فايس": 1, "جراو": 1, "براون": 1, "أورانج": 1, "روزا": 1, "ليلا": 1, "دي فاربه": 1, "آين بيسشن": 1, "أوف فيدرزين": 1, "أوف فيدرهورين": 1, "أوند دو": 1, "أوند زي": 1, "إبسيلون": 1, "إس تسيت": 1, "إم أوتو": 1, "إن دويتشلاند شبريشت مان دويتش": 1, "إيش": 1, "إيش بين": 1, "إيش شبريشه دويتش": 1, "إيش فونه إن برلين": 1, "إيش كومه أوس": 1, "إيش ليرنه دويتش": 1, "إيش ماج دويتش": 1, "إيش هايسه": 1, "بس بالد": 1, "بس شبيتر": 1, "بيجروسيجن": 1, "تسيت": 1, "تشوس": 1, "جروس زي": 1, "جوتن آبند": 1, "جوتن تاج": 1, "جوتن مورجن": 1, "جوتن ناخت": 1, "داس": 1, "داس أوتو": 1, "داس إست كفاتش": 1, "داس إسن": 1, "داس بوخ": 1, "داس راتهاوس": 1, "داس فاررات": 1, "داس فورت": 1, "داس كفيتس": 1, "داس كيند": 1, "داس هاوس": 1, "دانكه": 1, "دويتش إست آينه شبراخه": 1, "دي": 1, "دي أور": 1, "دي أوما": 1, "دي إبفل": 1, "دي إنزل": 1, "دي بانانه": 1, "دي بوليتساي": 1, "دي راتّه": 1, "دي زوسّه": 1, "دي زونّه": 1, "دي شتراسّه": 1, "دي كفالّه": 1, "دي ياكه": 1, "دير": 1, "دير أبفل": 1, "دير أوبا": 1, "دير بولوفَر": 1, "دير تسان": 1, "دير تيش": 1, "دير جارتن": 1, "دير روك": 1, "دير فوجل": 1, "دير كوس": 1, "دير موند": 1, "ديش": 1, "ريشتس": 1, "رينّن": 1, "سيرفوس": 1, "فراو": 1, "فو": 1, "فو إست داس أوتو": 1, "فو فونست دو": 1, "فو فونن زي": 1, "فوهير كومن زي": 1, "في هايست دو": 1, "في هايسن زي": 1, "فيلايشت": 1, "كومست دو": 1, "ليكسيون": 1, "مان": 1, "ماين نامه إست": 1, "ناين": 1, "هالو": 1, "آه": 1, "دي أربايت": 1, "بيه": 1, "دير بال": 1, "تسيه": 1, "دير كومبيوتر": 1, "داس كافيه": 1, "دير شيف": 1, "ديه": 1, "داس دورف": 1, "دي دوشه": 1, "داس داتوم": 1, "داس آيس": 1, "دير إلفانت": 1, "دي إيكه": 1, "إف": 1, "داس فينستر": 1, "دي فاميليه": 1, "دير فيش": 1, "جيه": 1, "داس جيلت": 1, "داس جلاس": 1, "ها": 1, "دير هوند": 1, "دي هاند": 1, "دي إنفورماتسيون": 1, "دير إيجل": 1, "يوت": 1, "داس يار": 1, "دير يونجه": 1, "كا": 1, "دير كافيه": 1, "دي كاتسه": 1, "إل": 1, "داس ليشت": 1, "دير ليرر": 1, "دي لامبه": 1, "إم": 1, "دير مان": 1, "دي ميلش": 1, "داس ميا": 1, "إن": 1, "دي ناخت": 1, "دي نازه": 1, "دير نامه": 1, "داس أوبست": 1, "دي بيتسا": 1, "داس بابير": 1, "كو": 1, "دي كفيله": 1, "دير كفاتش": 1, "إر": 1, "داس رات": 1, "دي ريشنونج": 1, "إس": 1, "دي شوله": 1, "دي زونه": 1, "دير زون": 1, "تيه": 1, "دي تاشه": 1, "دير تيه": 1, "دي أو-بان": 1, "دير أونترريشت": 1, "فاو": 1, "دير فاتر": 1, "دير فيركويفر": 1, "فيه": 1, "داس فاسر": 1, "دي فوخه": 1, "داس فيتر": 1, "إكس": 1, "داس كسيلوفون": 1, "داس يوجا": 1, "داس إبسيلون": 1, "دير تسوج": 1, "دي تسايت": 1, "آه أوملاوت": 1, "دي إرتستين": 1, "إهنليش": 1, "أوه أوملاوت": 1, "داس أول": 1, "أوستَرايش": 1, "أوفنن": 1, "أُو أوملاوت": 1, "دي أوبونج": 1, "أوبَر": 1, "أوبَرزيتسن": 1, "دي شتراسه": 1, "دير فوس": 1, "جروس": 1, "زاين": 1, "جيهن": 1, "كومن": 1, "ماخن": 1, "شبريشن": 1, "أربايتن": 1, "فونن": 1, "فارن": 1, "ليرنن": 1, "فيرشتيهن": 1, "زيهن": 1, "شلافن": 1, "أوفشتيهن": 1, "شبيلن": 1, "جيهبن": 1, "نيهمن": 1, "فراجن": 1, "بيتسالن": 1, "هايسن": 1, "فليجن": 1, "لاوفن": 1, "هورن": 1, "برينجن": 1, "فيركاوفن": 1, "إوفنن": 1, "شليسن": 1, "زوشن": 1, "فارتن": 1, "بجينن": 1, "إندن": 1, "بنوتسن": 1, "إركلهرن": 1, "أوبن": 1, "فيدرهولن": 1, "أنفانجن": 1, "أوفهورن": 1, "كونن": 1, "موسن": 1, "فولن": 1, "دورفن": 1, "زولن": 1, "موجن": 1, "فيسن": 1, "فيردن": 1, "بلايبن": 1, "تراجن": 1, "تريفن": 1, "دينكن": 1, "أنروفن": 1, "آينكاوفن": 1, "كوخن": 1, "جوتِه ناخت": 1, "بِتّه": 1, "إنتشولديجونج": 1, "في جيتس": 1, "فيلكومن": 1, "دير جوب": 1, "دير بيروف": 1, "دي ليررين": 1, "دير آرتست": 1, "دير إنجينيور": 1, "دير فيركاوفر": 1, "داس بورو": 1, "دير كوليجِه": 1, "دي فيرما": 1, "داس جِهالت": 1, "دي موتر": 1, "دير برودر": 1, "دي شفيستر": 1, "دي توختر": 1, "دير أونكل": 1, "دي تانته": 1, "دي إلترن": 1, "دير جروسفاتر": 1, "دي جروسموتر": 1, "فيرهايراتِت": 1, "داس بروت": 1, "دير رايس": 1, "داس فلايش": 1, "داس هون": 1, "دير كيزِه": 1, "داس آي": 1, "داس جيموزِه": 1, "ليكر": 1, "دير زوبرماركت": 1, "داس جِشيفت": 1, "دير برايس": 1, "داس جيلد": 1, "دي كاسِه": 1, "دير آينكاوفسفاجن": 1, "بيليش": 1, "تويَر": 1, "بيتساهلن": 1, "دي توتِه": 1, "دير رابات": 1, "دي جروسِه": 1, "دي رايزِه": 1, "دير بوس": 1, "داس فلوكتسويج": 1, "دير بان هوف": 1, "دير فلوكهافن": 1, "دي فاركارته": 1, "داس هوتيل": 1, "دير كوفر": 1, "دير أورلاوب": 1, "دي شتات": 1, "آنكومن": 1, "دير تاج": 1, "دي فوشِه": 1, "دير مونات": 1, "هويتِه": 1, "مورجن": 1, "جيسترن": 1, "يتست": 1, "دير مورجن": 1, "دير آبند": 1, "فرو": 1, "شبيت": 1, "دي جيزوندهايت": 1, "دير تسانآرتست": 1, "داس كرانكنهاوس": 1, "دي أبوتيكِه": 1, "دي ميديتسين": 1, "دي تابليتِه": 1, "دير كوبف": 1, "دير باوخ": 1, "دير هالس": 1, "داس فيبر": 1, "كرانك": 1, "جيزوند": 1, "مودِه": 1, "دي شميرتسن": 1, "دي فونونج": 1, "داس تسيمر": 1, "دي كوشِه": 1, "داس باد": 1, "داس شلافتسيمر": 1, "دير شتول": 1, "داس بيت": 1, "دي تور": 1, "دير شلوسل": 1, "دي ميتِه": 1, "دي شتراسِه": 1, "لينكس": 1, "جيرادِه آوس": 1, "دي إكِه": 1, "دي أمبل": 1, "دير بلاتس": 1, "دي بروكِه": 1, "نا": 1, "فايت": 1, "دي كارته": 1, "أببيجن": 1, "دير فيج": 1, "دي هالتيشتيلِه": 1, "ا": 1, "ي": 1, "ه": 1}, skip: '[data-noi18n],#roomMsgs,#roomChatMsgs,#chatMsgs,#dmMsgs,.rmsg,.msg' };


  /* ---- language content files: (language, block id) keyed rendering ---- */
  var LANG_FILES = { de: 'de.json', fr: 'fr.json', es: 'es.json' };
  var LANG_NAMES = { de: 'Deutsch', fr: 'Français', es: 'Español' };
  var SITE_LANG = 'de';
  try { var _sl = localStorage.getItem('dg_learn'); if (_sl && LANG_FILES[_sl]) SITE_LANG = _sl; } catch (e) {}
  try { window.dgCourseLang = function () { return SITE_LANG; }; } catch (e) {}
  var B_FILE = null, B_LOADING = false, B_AR = null;
  function bLoc(o) {
    if (o == null) return '';
    if (typeof o === 'string') return o;
    var k = I18N.lang === 'en' ? 'en' : 'ar';
    return o[k] != null && o[k] !== '' ? o[k] : (o.ar || '');
  }
  function bEsc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function bFmt(s) {
    var t = bEsc(bLoc(s));
    t = t.replace(/\[\[([\s\S]*?)\]\]/g, '<span class="iso">$1</span>');
    t = t.replace(/\*\*([\s\S]*?)\*\*/g, '<b>$1</b>');
    t = t.replace(/&lt;span class="ctag"&gt;/g, '<span class="ctag">').replace(/&lt;\/span&gt;/g, '</span>');
    return t;
  }
  var SPK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4zm12.5 3a4.5 4.5 0 0 0-2.5-4.03v8.06A4.5 4.5 0 0 0 16.5 12zM14 3.23v2.06a6.5 6.5 0 0 1 0 13.42v2.06A8.5 8.5 0 0 0 14 3.23z"/></svg>';
  function bSpk(say) {
    var s = bEsc(say || '');
    return '<button class="spk" type="button" data-say="' + s + '" aria-label="' + (I18N.lang === 'en' ? 'Listen: ' : 'اسمع ') + s + '">' + SPK_SVG + '</button>';
  }
  function bLine(p) {
    var say = p.say || p.de || '';
    return '<div class="tline" data-say="' + bEsc(say) + '">' + bSpk(say) +
      '<div class="tmeta"><div class="de">' + bFmt(p.de) + '</div><div class="tr">' + bFmt(p.tr) + '</div></div></div>';
  }
  function bPart(p) {
    var i, h;
    switch (p.type) {
      case 'note':
        return '<div class="note">' + bFmt(p.text) + '</div>';
      case 'label':
        return '<div class="tlbl">' + bFmt(p.text) + '</div>';
      case 'line':
        return bLine(p);
      case 'gex':
        return '<div class="gex" data-say="' + bEsc(p.say || p.de || '') + '"><div class="de">' + bFmt(p.de) + '</div><div class="tr">' + bFmt(p.tr) + '</div></div>';
      case 'table':
        h = '<div class="bscroll"><table class="btab' + (p.cls ? ' ' + bEsc(p.cls) : '') + '"><thead><tr>';
        for (i = 0; i < p.columns.length; i++) {
          var c = p.columns[i];
          h += '<th>' + (c.code ? '<b>' + bEsc(c.code) + '</b>' : '') + bFmt(c.label) + '</th>';
        }
        h += '</tr></thead><tbody>';
        for (i = 0; i < p.rows.length; i++) {
          var r = p.rows[i];
          h += '<tr><td class="p">' + (r.label_say ? '<span class="g" data-say="' + bEsc(r.label_say) + '">' + bFmt(r.label) + '</span>' : bFmt(r.label)) + '</td>';
          for (var j = 0; j < r.cells.length; j++) {
            var cl = r.cells[j];
            h += '<td><span class="g" data-say="' + bEsc(cl.say || cl.text) + '">' + bEsc(cl.text) + '</span></td>';
          }
          h += '</tr>';
        }
        return h + '</tbody></table></div>';
      case 'cards':
        h = '<div class="tgrid">';
        for (i = 0; i < p.items.length; i++) {
          var it = p.items[i];
          h += '<div class="wcard" data-say="' + bEsc(it.say || it.word) + '"><div class="wtop"><div class="de">' + bEsc(it.word) + '</div>' + bSpk(it.say || it.word) + '</div>';
          if (it.pron && I18N.lang !== 'en') h += '<div class="pron-line"><span class="lab">' + (I18N.lang === 'en' ? 'say it' : 'النطق') + '</span>' + bEsc(it.pron) + '</div>';
          h += '<div class="ar">' + bFmt(it.meaning) + '</div>';
          if (it.lines) for (var k = 0; k < it.lines.length; k++) h += bLine(it.lines[k]);
          h += '</div>';
        }
        return h + '</div>';
      case 'grid':
        h = '<div class="numgrid' + (p.layout === 'days' ? ' days' : '') + '">';
        for (i = 0; i < p.items.length; i++) {
          var g = p.items[i];
          h += '<div class="numcell" data-say="' + bEsc(g.say || g.word) + '">';
          if (g.num != null) h += '<b>' + bEsc(g.num) + '</b>';
          h += '<div class="de">' + bEsc(g.word) + '</div>';
          if (g.pron && I18N.lang !== 'en') h += '<div class="ar">' + bEsc(g.pron) + '</div>';
          if (p.layout === 'days') h += '<div class="ar">' + bFmt(g.meaning) + '</div>';
          h += '</div>';
        }
        return h + '</div>';
      case 'topic':
        h = '<div class="gtopic rv"><div class="gtop"><h3 class="gtitle">' + bFmt(p.title) + '</h3><span class="glvl">' + bEsc(p.level == null ? '' : p.level) + '</span></div>' +
          '<div class="gsub">' + bEsc(p.native || '') + '</div><p class="gtext">' + bFmt(p.text) + '</p>';
        if (p.lines) for (i = 0; i < p.lines.length; i++) h += bLine(p.lines[i]);
        return h + '</div>';
      default:
        return '';
    }
  }
  function bBlock(b) {
    var parts = b.parts || [], h = '', i, onlyTopics = true;
    for (i = 0; i < parts.length; i++) if (parts[i].type !== 'topic') onlyTopics = false;
    var head = '<div class="thead"><h3 class="ttitle">' + bEsc(b.title || '') + '</h3>' +
      (b.bar ? '<span class="tbar">' + bFmt(b.bar) + '</span>' : '') +
      (b.count ? '<span class="tcount">' + bFmt(b.count) + '</span>' : '') + '</div>';
    if (onlyTopics) {
      h = '<div class="tblock rv">' + head + '</div>';
      for (i = 0; i < parts.length; i++) h += bPart(parts[i]);
      return h;
    }
    h = '<div class="tblock rv">' + head;
    for (i = 0; i < parts.length; i++) h += bPart(parts[i]);
    return h + '</div>';
  }

  function i18nStyle() {
    if (document.getElementById('i18nCss')) return;
    var st = document.createElement('style');
    st.id = 'i18nCss';
    st.textContent = [
      'body.lang-en .tr,body.lang-en .ar,body.lang-en .extr,body.lang-en .forms,',
      'body.lang-en .vbody,body.lang-en .gex .tr,body.lang-en .tmeta .tr,',
      'body.lang-en .note,body.lang-en .tlbl,body.lang-en .gtext,body.lang-en .gsub,',
      'body.lang-en .pron-line,body.lang-en .bscroll,body.lang-en .gtopic,body.lang-en .wcard,',
      'body.lang-en .vcard,body.lang-en .exrow,body.lang-en .shead,body.lang-en .gnote,',
      'body.lang-en .numcell,body.lang-en .lrow,body.lang-en table.btab th,body.lang-en table.btab td.p',
      '{direction:ltr;text-align:left}',
      'body.lang-en .shead h2,body.lang-en .shead .shint,body.lang-en .thead{text-align:left}'
    ].join('');
    document.head.appendChild(st);
  }

  function verbsRender() {
    var box = document.getElementById('verblist');
    if (!box || !B_FILE || !B_FILE.verbs) return;
    var lab = I18N.lang === 'en' ? 'Present:' : 'المضارع:';
    var h = '';
    for (var i = 0; i < B_FILE.verbs.length; i++) {
      var v = B_FILE.verbs[i];
      var inf = v.inf || '';
      var mean = v[I18N.lang === 'en' ? 'en' : 'ar'] || v.ar || '';
      var exm = v[I18N.lang === 'en' ? 'exen' : 'exar'] || v.exar || '';
      h += '<div class="vcard rv" data-s="' + bEsc((inf + ' ' + (v.ar || '') + ' ' + (v.en || '') + ' ' + (v.ex || '')).toLowerCase()) + '">';
      h += '<div class="vhead"><div class="de" dir="ltr">' + bEsc(inf) + '</div>' + bSpk(inf) + '</div>';
      h += '<div class="vbody">';
      if (v.pron && I18N.lang !== 'en') h += '<div class="pron-line">' + bEsc(v.pron) + '</div>';
      h += '<div class="ar">' + bEsc(mean) + '</div></div>';
      h += '<div class="forms"><b>' + bEsc(lab) + '</b> <span class="fv" dir="ltr">' + bEsc(v.forms || '') + '</span></div>';
      if (v.ex) {
        h += '<div class="exrow">' + bSpk(v.ex) + '<div><div class="de" dir="ltr">' + bEsc(v.ex) + '</div>' +
          (exm ? '<div class="extr">' + bEsc(exm) + '</div>' : '') + '</div></div>';
      }
      h += '</div>';
    }
    box.innerHTML = h;
    var sh = document.querySelector('#verbs .shint');
    if (sh) sh.textContent = (I18N.lang === 'en' ? B_FILE.verbs.length + ' verbs' : B_FILE.verbs.length + ' فعل');
  }

  function basicsRender(lang) {
    var wrap = document.querySelector('#basics .wrap');
    if (!wrap) return;
    if (B_AR == null) B_AR = wrap.innerHTML;
    if (B_FILE) { paintBasics(wrap); try { verbsRender(); } catch (e) {} return; }
    if (B_LOADING) return;
    B_LOADING = true;
    var url = (LANG_FILES[SITE_LANG] || 'de.json');
    fetch(url, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      B_FILE = j; B_LOADING = false; try { homeTag(); } catch (e) {}; try { homeApply(); } catch (e) {}; try { if (typeof assistantApply === 'function') assistantApply(); } catch (e) {}
      try {
        (j.home || []).forEach(function (b2) { if (b2 && b2.ar && b2.en) I18N.dict[b2.ar] = b2.en; });
        if (I18N.lang === 'en') { try { i18nEl(document.body); } catch (e) {} }
      } catch (e) {} paintBasics(wrap); try { verbsRender(); } catch (e) {}
    }).catch(function (e) { B_LOADING = false; });
  }
  function paintBasics(wrap) {
    if (!B_FILE || !B_FILE.basics) return;
    var blocks = B_FILE.basics.blocks || [], h = '', i;
    for (i = 0; i < blocks.length; i++) h += bBlock(blocks[i]);
    wrap.innerHTML = h;
    wrap.setAttribute('data-rendered', '1');
    try { i18nEl(wrap); } catch (e) {}
  }

  try { window.I18N = I18N; } catch (e) {}

  function i18nApply(lang, silent) {
    I18N.lang = lang === 'en' ? 'en' : 'ar';
    try { localStorage.setItem('dg_lang', I18N.lang); } catch (e) {}
    var h = document.documentElement;
    h.setAttribute('lang', I18N.lang === 'en' ? 'en' : 'ar');
    h.setAttribute('dir', I18N.lang === 'en' ? 'ltr' : 'rtl');
    if (document.body) document.body.classList.toggle('lang-en', I18N.lang === 'en');
    try { i18nStyle(); } catch (e) {}
    i18nEl(document.body);
    var btns = document.querySelectorAll('[data-langbtn]');
    for (var i = 0; i < btns.length; i++) btns[i].textContent = I18N.lang === 'en' ? 'AR' : 'EN';
    if (!silent) {
      try { paint(); } catch (e) {}
      try { roomsRender(); } catch (e) {}
      try { roomPageRender(); } catch (e) {}
      try { i18nEl(document.body); } catch (e) {}
    }
    try { basicsRender(I18N.lang); } catch (e) {}
    try { if (window.dgDictSync) window.dgDictSync(); } catch (e) {}
    try { brandPaint(); } catch (e) {}
    try { if (PB.ready) pbPaint(); } catch (e) {}
    try { homeApply(); } catch (e) {}
    try { homeApplySoon(); } catch (e) {}
  }

  var I18N_RULES = [
    [/^المضارع:$/, 'Present tense:'],
    [/^الكل \((\d+)\)$/, 'All ($1)'],
    [/^(\d+) كلمة$/, function (m) { return m[1] === '1' ? '1 word' : m[1] + ' words'; }],
    [/^(\d+) عضو$/, function (m) { return m[1] === '1' ? '1 member' : m[1] + ' members'; }],
    [/^(\d+) مواضيع · (\d+) كلمة$/, '$1 topics · $2 words'],
    [/^(\d+) كلمة · (\d+) جمل · (\d+) أسئلة$/, '$1 words · $2 sentences · $3 questions'],
    [/^(\d+) متابع · (\d+) صديق$/, '$1 followers · $2 friends'],
    [/^(\d+) فعل · مع المضارع ومثال$/, '$1 verbs · with the present tense and an example'],
    [/^(\d+) فعل$/, '$1 verbs'],
    [/^(\d+) سؤال$/, '$1 questions'],
    [/^(\d+) جملة$/, '$1 sentences'],
    [/^(\d+) موضوع$/, '$1 topics'],
    [/^الجمع: (.+)$/, 'plural: $1'],
    [/^غلط — الصح: (.+)$/, 'Wrong. The right answer: $1'],
    [/^صح ✅$/, 'Right ✅']
  ];
  function i18nRule(s) {
    for (var i = 0; i < I18N_RULES.length; i++) {
      var r = I18N_RULES[i];
      if (r[0].test(s)) return s.replace(r[0], r[1]);
    }
    return null;
  }

  function i18nTr(s) {
    if (I18N.lang !== 'en') return s;
    if (I18N.dict[s]) return I18N.dict[s];
    var m = /^(\s*)([\s\S]*?)(\s*)$/.exec(s);
    if (m && I18N.dict[m[2]]) return m[1] + I18N.dict[m[2]] + m[3];
    if (m && m[2]) { var rv = i18nRule(m[2]); if (rv !== null) return m[1] + rv + m[3]; }
    return s;
  }
  var I18N_ORIG = new Map();
  function i18nNode(node) {
    var p = node.parentNode;
    if (!p || !p.closest) return;
    try { if (p.closest(I18N.skip)) return; } catch (e) {}
    if (I18N.lang !== 'en') {
      if (I18N_ORIG.has(node)) {
        var o = I18N_ORIG.get(node);
        if (node.nodeValue !== o) node.nodeValue = o;
      }
      return;
    }
    if (!I18N_ORIG.has(node) || (node.__i18nLast !== undefined && node.nodeValue !== node.__i18nLast)) I18N_ORIG.set(node, node.nodeValue);
    var base = I18N_ORIG.get(node);
    if (I18N.hide) {
      var hm = /^(\s*)([\s\S]*?)(\s*)$/.exec(base || '');
      if (hm && hm[2] && I18N.hide[hm[2]]) { if (node.nodeValue !== '') node.nodeValue = ''; return; }
    }
    var v = i18nTr(base);
    if (v !== node.nodeValue) node.nodeValue = v;
    node.__i18nLast = v;
  }
  function i18nEl(root) {
    if (!root) return;
    if (root.nodeType === 3) { i18nNode(root); return; }
    if (root.nodeType !== 1) return;
    var attrs = ['placeholder', 'title', 'aria-label'];
    for (var a = 0; a < attrs.length; a++) {
      var v = root.getAttribute ? root.getAttribute(attrs[a]) : null;
      if (!v) continue;
      if (I18N.lang !== 'en') {
        if (I18N_ORIG.has(root)) {
          var store0 = I18N_ORIG.get(root);
          if (store0 && store0[attrs[a]]) root.setAttribute(attrs[a], store0[attrs[a]]);
        }
        continue;
      }
      if (!I18N_ORIG.has(root)) I18N_ORIG.set(root, {});
      var store = I18N_ORIG.get(root);
      if (!store[attrs[a]]) store[attrs[a]] = v;
      var tv = i18nTr(store[attrs[a]]);
      if (tv !== root.getAttribute(attrs[a])) root.setAttribute(attrs[a], tv);
    }
    if (!root.querySelectorAll) return;
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var n = w.nextNode();
    while (n) { i18nNode(n); n = w.nextNode(); }
  }
  function i18nToggle() { i18nApply(I18N.lang === 'en' ? 'ar' : 'en'); }
  function i18nWatch() {
    if (!window.MutationObserver || I18N.obs) return;
    I18N.obs = new MutationObserver(function (list) {
      if (I18N.lang !== 'en') return;
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (m.type === 'characterData') i18nNode(m.target);
        else if (m.addedNodes) for (var j = 0; j < m.addedNodes.length; j++) i18nEl(m.addedNodes[j]);
      }
    });
    I18N.obs.observe(document.body, { childList: true, subtree: true, characterData: true });
  }


  var BRAND_UI = { ar: 'عربي', en: 'English' };
  var TITLES = {
    de: { ar: 'الألماني — كلمات، حروف، أفعال واختبار', en: 'German — words, letters, verbs and a quiz' },
    fr: { ar: 'الفرنساوي — كلمات، حروف، أفعال واختبار', en: 'French — words, letters, verbs and a quiz' },
    es: { ar: 'الإسباني — كلمات، حروف، أفعال واختبار', en: 'Spanish — words, letters, verbs and a quiz' }
  };

  var LWORD = {
    fr: [['بالألماني','بالفرنساوي'],['الألماني','الفرنساوي'],['ألماني','فرنساوي']],
    es: [['بالألماني','بالإسباني'],['الألماني','الإسباني'],['ألماني','إسباني']]
  };
  var LWORD_EN = { fr: 'French', es: 'Spanish', de: 'German' };
  var LWORD_ROOTS = ['.brand', '.gnote', '.step p', '#q'];
  var _lwOrig = null;
  function lwRoots() {
    var roots = [];
    LWORD_ROOTS.forEach(function (sel) {
      var n = document.querySelectorAll(sel);
      for (var i = 0; i < n.length; i++) if (roots.indexOf(n[i]) < 0) roots.push(n[i]);
    });
    return roots;
  }
  function lwWalk(root, fn) {
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null, false), t;
    while ((t = w.nextNode())) fn(t);
  }
  function langWordPaint() {
    var q0 = document.getElementById('q');
    if (I18N.lang === 'en') {
      if (q0) {
        if (!q0.dataset.origPh && q0.getAttribute('placeholder')) q0.dataset.origPh = q0.getAttribute('placeholder');
        q0.setAttribute('placeholder', 'Search a word or meaning in German, French or Spanish\u2026');
      }
      return;
    }
    var map = LWORD[SITE_LANG] || null;
    var sel = '.gnote, .step p';
    var nodes = document.querySelectorAll(sel);
    if (!window._lwOrig) window._lwOrig = new WeakMap();
    for (var i = 0; i < nodes.length; i++) {
      var w = document.createTreeWalker(nodes[i], NodeFilter.SHOW_TEXT, null, false), t;
      while ((t = w.nextNode())) {
        if (!window._lwOrig.has(t)) window._lwOrig.set(t, t.nodeValue);
        var v = window._lwOrig.get(t);
        if (map) map.forEach(function (m) { v = v.split(m[0]).join(m[1]); });
        if (t.nodeValue !== v) t.nodeValue = v;
      }
    }
    var q = document.getElementById('q');
    if (q) {
      if (!q.dataset.origPh && q.getAttribute('placeholder')) q.dataset.origPh = q.getAttribute('placeholder');
      var ph = q.dataset.origPh;
      if (ph) {
        if (map) map.forEach(function (m) { ph = ph.split(m[0]).join(m[1]); });
        q.setAttribute('placeholder', ph);
      }
    }
  }

  function homeResolve(root, k) {
    var parts = String(k || '').split('>'), cur = root;
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], m = /^([a-z0-9]+)(?:#([^:]+))?:nth-child\((\d+)\)$/.exec(p);
      if (!m) return null;
      if (i === 0 && cur.tagName && cur.tagName.toLowerCase() === m[1]) continue;
      var want = parseInt(m[3], 10), found = null;
      var c = cur.children[want - 1];
      if (c && c.tagName.toLowerCase() === m[1] && (!m[2] || c.id === m[2])) found = c;
      if (!found) return null;
      cur = found;
    }
    return cur;
  }

  var HOME_TAGGED = false;
  function homeTag() {
    var blocks = B_FILE && B_FILE.home;
    if (!blocks || HOME_TAGGED) return;
    var sec = document.querySelector('.page[data-route="home"]');
    if (!sec) return;
    var n = 0;
    for (var i = 0; i < blocks.length; i++) {
      var el2 = homeResolve(sec, blocks[i].k);
      if (!el2) continue;
      if (!el2.getAttribute('data-hk')) { el2.setAttribute('data-hk', 'h' + i); n++; }
    }
    if (n) HOME_TAGGED = true;
  }


  function homeApplySoon() {
    [0, 80, 250].forEach(function (ms) {
      setTimeout(function () { try { homeTag(); homeApply(); homeStatsApply(); grammarApply(); topicsApply(); wordsApply(); alphaApply(); labelsApply(); assistantApply(); try { asstBind(); } catch (e) {} if (window.dgQuizSetPool) window.dgQuizSetPool(B_FILE); } catch (e) {} }, ms);
    });
  }

  function homeStatsApply() {
    try {
      var f = B_FILE || null;
      var vb = document.querySelector('#stVerbs');
      if (vb) {
        var nv = (f && f.verbs && f.verbs.length) ? f.verbs.length : null;
        if (nv) vb.textContent = nv;
        else if (f && f.stats && f.stats.verbs) vb.textContent = f.stats.verbs;
      }
      var wb = document.querySelector('#stWords');
      if (wb) {
        var nw = document.querySelectorAll('#words .wcard').length;
        if (nw) wb.textContent = nw;
        else if (f && f.stats && f.stats.words) wb.textContent = f.stats.words;
      }
      var lb = document.querySelector('#stLetters');
      if (lb) {
        var nl = document.querySelectorAll('#alphabet .lcard').length;
        if (nl) lb.textContent = nl;
        else if (f && f.stats && f.stats.letters) lb.textContent = f.stats.letters;
      }
    } catch (e) {}
  }

  var TOPIC_SLOTS = [];

  function topicsApply() {
    var f = B_FILE || null;
    if (!f) return;
    var en = I18N.lang === 'en';
    var list = f.topics || [];
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var node = null;
      try { node = document.querySelector(String(b.k).replace(/^topics\./, '')); } catch (e) { node = null; }
      if (!node) continue;
      if (b.slot) {
        var target = node.parentNode ? node.parentNode.querySelector('.de') : null;
        if (!target) continue;
        if (target.__latOrig === undefined) { target.__latOrig = target.textContent; TOPIC_SLOTS.push(target); }
        if (b.lat) { target.textContent = b.lat; target.dir = 'ltr'; target.lang = (f.lang || 'fr'); }
        else { target.textContent = target.__latOrig; }
        continue;
      }
      var txt = (en && b.en) ? b.en : b.ar;
      if (!txt) continue;
      var tn = null;
      for (var j = 0; j < node.childNodes.length; j++) { if (node.childNodes[j].nodeType === 3) { tn = node.childNodes[j]; break; } }
      if (tn) { tn.nodeValue = txt; if (en && b.en) { try { I18N_ORIG.set(tn, b.ar); } catch (e) {} } }
      else node.textContent = txt;
    }
    var pr = document.querySelectorAll('#topics .pron-line, #topiclist .pron-line');
    for (i = 0; i < pr.length; i++) pr[i].style.display = (f.lang === 'de') ? '' : 'none';
  }

  function wordsApply() {
    var f = B_FILE || null;
    if (!f) return;
    var list = f.words || [];
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      var node = null;
      try { node = document.querySelector(String(b.k).replace(/^words\./, '')); } catch (e) { node = null; }
      if (!node) continue;
      if (node.closest && node.closest('[data-dict]')) continue;
      var target = node.parentNode ? node.parentNode.querySelector('.de') : null;
      if (!target) continue;
      if (target.closest && target.closest('[data-dict]')) continue;
      if (target.__wOrig === undefined) target.__wOrig = target.textContent;
      if (b.lat) { target.textContent = b.lat; target.dir = 'ltr'; target.lang = (f.lang || 'fr'); }
      else { target.textContent = target.__wOrig; }
    }
    var pr = document.querySelectorAll('#words .pron-line, #wordlist .pron-line');
    for (i = 0; i < pr.length; i++) pr[i].style.display = (f.lang === 'de') ? '' : 'none';
    var wc = f.wch || [];
    if (f.lang === 'de' || !wc.length) { wchRestore(); }
    else {
      for (i = 0; i < wc.length; i++) {
        var c = wc[i];
        var cn = null;
        try { cn = document.querySelector(String(c.k).replace(/^words\./, '')); } catch (e) { cn = null; }
        if (!cn || !c.t) continue;
        if (cn.closest && cn.closest('[data-dict]')) continue;
        if (cn.__wchOrig === undefined) { cn.__wchOrig = cn.textContent; WCH_NODES.push(cn); }
        cn.textContent = c.t;
      }
    }
  }

  var WCH_NODES = [];
  function wchRestore() {
    for (var i = 0; i < WCH_NODES.length; i++) {
      var n = WCH_NODES[i];
      if (n.__wchOrig !== undefined) n.textContent = n.__wchOrig;
    }
  }

  function alphaApply() {
    var f = B_FILE || null;
    if (!f) return;
    var en = I18N.lang === 'en';
    var i, j;
    var list = f.alpha || [];
    for (i = 0; i < list.length; i++) {
      var b = list[i];
      var node = null;
      try { node = document.querySelector(String(b.k).replace(/^alphabet\./, '')); } catch (e) { node = null; }
      if (!node) continue;
      var txt = (en && b.en) ? b.en : b.ar;
      if (!txt) continue;
      var tn = null;
      for (j = 0; j < node.childNodes.length; j++) { if (node.childNodes[j].nodeType === 3) { tn = node.childNodes[j]; break; } }
      if (tn) { tn.nodeValue = txt; if (en && b.en) { try { I18N_ORIG.set(tn, b.ar); } catch (e) {} } }
      else node.textContent = txt;
    }
    var ex = f.alat || [];
    for (i = 0; i < ex.length; i++) {
      var g = ex[i];
      var pn = null;
      try { pn = document.querySelector(String(g.k).replace(/^alphabet\./, '')); } catch (e) { pn = null; }
      if (!pn || !pn.parentNode) continue;
      var de = pn.parentNode.querySelector('.de');
      if (!de) continue;
      if (de.__aOrig === undefined) de.__aOrig = de.textContent;
      if (g.lat) { de.textContent = g.lat; de.dir = 'ltr'; de.lang = (f.lang || 'fr'); }
      else { de.textContent = de.__aOrig; }
    }
    var pr = document.querySelectorAll('#alphabet .pron-line');
    for (i = 0; i < pr.length; i++) pr[i].style.display = (f.lang === 'de') ? '' : 'none';
    var cards = document.querySelectorAll('#alphabet .lcard');
    for (i = 0; i < cards.length; i++) {
      var gl = cards[i].querySelector('.lgl');
      var nm = cards[i].querySelector('.lname');
      if (!gl || !nm) continue;
      if (gl.__glOrig === undefined) gl.__glOrig = gl.textContent;
      if (f.lang === 'de') { gl.textContent = gl.__glOrig; }
      else if (nm.textContent.trim()) { gl.textContent = nm.textContent.trim(); }
    }
  }

  /* ---------------- AI helper page ---------------- */
  var ASST = { msgs: [], busy: false, bound: false };
  var ASST_LINE = {
    de: '\u0628\u0646\u0633\u0627\u0639\u062f\u0643 \u0641\u064a \u0627\u0644\u0623\u0644\u0645\u0627\u0646\u064a',
    fr: '\u0628\u0646\u0633\u0627\u0639\u062f\u0643 \u0641\u064a \u0627\u0644\u0641\u0631\u0646\u0633\u0627\u0648\u064a',
    es: '\u0628\u0646\u0633\u0627\u0639\u062f\u0643 \u0641\u064a \u0627\u0644\u0625\u0633\u0628\u0627\u0646\u064a'
  };
  var ASST_LINE_EN = { de: 'I help you with German', fr: 'I help you with French', es: 'I help you with Spanish' };
  var ASST_NOTREADY_EN = 'The helper is not connected to a model yet. You can ask once the key is set; the topics and words still work.';
  var ASST_ERROR_EN = 'Something went wrong while I was preparing the reply. Try sending the question again.';
  var ASST_NOTREADY = '\u0627\u0644\u0645\u0633\u0627\u0639\u062f \u0644\u0633\u0647 \u0645\u0634 \u0645\u062a\u0648\u0635\u0651\u0644 \u0628\u0627\u0644\u0645\u0648\u062f\u064a\u0644. \u0645\u0645\u0643\u0646 \u062a\u0633\u0623\u0644 \u0628\u0639\u062f \u0645\u0627 \u064a\u062a\u0638\u0628\u0637 \u0627\u0644\u0645\u0641\u062a\u0627\u062d\u060c \u0648\u0633\u0627\u0639\u062a\u0647\u0627 \u0627\u0644\u0645\u0648\u0627\u0636\u064a\u0639 \u0648\u0627\u0644\u0643\u0644\u0645\u0627\u062a \u0644\u0633\u0647 \u0634\u063a\u0627\u0644\u0629.';
  var ASST_ERROR = '\u062d\u0635\u0644\u062a \u0645\u0634\u0643\u0644\u0629 \u0648\u0627\u0646\u0627 \u0628\u062c\u0647\u0632 \u0627\u0644\u0631\u062f. \u062c\u0631\u0651\u0628 \u062a\u0628\u0639\u062a \u0627\u0644\u0633\u0624\u0627\u0644 \u062a\u0627\u0646\u064a.';
  function asstEl(tag, cls, txt) { var n = document.createElement(tag); if (cls) n.className = cls; if (txt != null) n.textContent = txt; return n; }
  function asstEsc(v) {
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function asstInline(v) {
    var x = asstEsc(v);
    x = x.replace(/`([^`]+)`/g, function (_, c) { return '<code>' + c + '</code>'; });
    x = x.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    x = x.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    x = x.replace(/(^|[^*])\*([^*\n]+)\*/g, function (_, a, b) { return a + '<em>' + b + '</em>'; });
    x = x.replace(/(^|[^_])_([^_\n]+)_/g, function (_, a, b) { return a + '<em>' + b + '</em>'; });
    x = x.replace(/\*/g, '');
    return x;
  }
  function asstCells(row) {
    var s2 = row.replace(/^\|/, '').replace(/\|$/, '');
    var out = [], cur = '', i;
    for (i = 0; i < s2.length; i++) {
      if (s2.charAt(i) === '|') { out.push(cur); cur = ''; } else cur += s2.charAt(i);
    }
    out.push(cur);
    return out;
  }
  function asstTable(rows) {
    var body = rows.slice(1), i, cells, r;
    if (body.length && /^\s*\|?[\s:\-|]+\|?\s*$/.test(body[0])) body = body.slice(1);
    var h = '<table class="amtab"><thead><tr>';
    cells = asstCells(rows[0]);
    for (i = 0; i < cells.length; i++) h += '<th>' + asstInline(cells[i].replace(/^\s+|\s+$/g, '')) + '</th>';
    h += '</tr></thead><tbody>';
    for (r = 0; r < body.length; r++) {
      cells = asstCells(body[r]);
      h += '<tr>';
      for (i = 0; i < cells.length; i++) h += '<td>' + asstInline(cells[i].replace(/^\s+|\s+$/g, '')) + '</td>';
      h += '</tr>';
    }
    return h + '</tbody></table>';
  }
  function asstMd(src) {
    var text = String(src == null ? '' : src).replace(/\r\n?/g, '\n');
    var lines = text.split('\n');
    var html = '';
    var inList = false;
    for (var i = 0; i < lines.length; i++) {
      var trimmed = lines[i].replace(/^\s+/, '').replace(/\s+$/, '');
      if (trimmed.charAt(0) === '|' && trimmed.charAt(trimmed.length - 1) === '|') {
        var trows = [], j = i;
        while (j < lines.length) {
          var t2 = lines[j].replace(/^\s+/, '').replace(/\s+$/, '');
          if (!(t2.charAt(0) === '|' && t2.charAt(t2.length - 1) === '|')) break;
          trows.push(t2); j++;
        }
        if (trows.length > 1) {
          if (inList) { html += '</ul>'; inList = false; }
          html += asstTable(trows);
          i = j - 1;
          continue;
        }
      }
      var m = trimmed.match(/^(?:[*\-\u2022]|\d+[.)])\s+(.*)$/);
      if (m) {
        if (!inList) { html += '<ul>'; inList = true; }
        html += '<li>' + asstInline(m[1]) + '</li>';
        continue;
      }
      if (inList) { html += '</ul>'; inList = false; }
      if (!trimmed) { html += '<br>'; continue; }
      html += asstInline(trimmed) + '<br>';
    }
    if (inList) html += '</ul>';
    return html.replace(/(<br>)+$/, '');
  }
  function asstPaint() {
    var box = document.getElementById('asstMsgs');
    if (!box) return;
    box.innerHTML = '';
    for (var i = 0; i < ASST.msgs.length; i++) {
      var m = ASST.msgs[i];
      var cls = 'am ' + (m.role === 'user' ? 'me' : m.role === 'note' ? 'sys' : 'bot');
      var node = asstEl('div', cls);
      if (m.role === 'assistant') node.innerHTML = asstMd(m.text); else node.textContent = m.text;
      box.appendChild(node);
    }
    box.scrollTop = box.scrollHeight;
    var emp = document.getElementById('asstEmpty');
    if (emp) emp.style.display = ASST.msgs.length ? 'none' : '';
  }
  function asstCourse() { var f = B_FILE || null; return (f && f.lang) ? f.lang : 'de'; }
  function assistantApply() {
    var line = document.getElementById('asstCourse');
    if (!line) return;
    var en = I18N.lang === 'en';
    line.textContent = en ? (ASST_LINE_EN[asstCourse()] || ASST_LINE_EN.de) : (ASST_LINE[asstCourse()] || ASST_LINE.de);
  }
  try { window.dgAssistantApply = assistantApply; } catch (e) {}
  try {
    window.addEventListener('hashchange', function () {
      try { assistantApply(); } catch (e) {}
      setTimeout(function () { try { assistantApply(); } catch (e) {} }, 150);
    });
  } catch (e) {}
  function asstSend() {
    if (ASST.busy) return;
    var inp = document.getElementById('asstIn');
    var st = document.getElementById('asstStatus');
    if (!inp) return;
    var text = (inp.value || '').trim();
    if (!text) return;
    ASST.msgs.push({ role: 'user', text: text });
    inp.value = '';
    asstPaint();
    ASST.busy = true;
    if (st) st.textContent = '...';
    var body = { course: asstCourse(), ui: I18N.lang === 'en' ? 'en' : 'ar', messages: ASST.msgs.filter(function (m) { return m.role !== 'note'; }).map(function (m) { return { role: m.role, content: m.text }; }) };
    fetch(SUPABASE_URL + '/functions/v1/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': 'Bearer ' + SUPABASE_KEY },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { ok: r.ok, status: r.status, j: j }; }); }).then(function (res) {
      ASST.busy = false;
      if (st) st.textContent = '';
      if (res.j && res.j.reply) { ASST.msgs.push({ role: 'assistant', text: String(res.j.reply) }); }
      else if (res.j && res.j.configured === false) { ASST.msgs.push({ role: 'note', text: I18N.lang === 'en' ? ASST_NOTREADY_EN : ASST_NOTREADY }); }
      else { ASST.msgs.push({ role: 'note', text: I18N.lang === 'en' ? ASST_ERROR_EN : ASST_ERROR }); }
      asstPaint();
    }).catch(function () {
      ASST.busy = false;
      if (st) st.textContent = '';
      ASST.msgs.push({ role: 'note', text: I18N.lang === 'en' ? ASST_NOTREADY_EN : ASST_NOTREADY });
      asstPaint();
    });
  }
  function asstBind() {
    if (ASST.bound) return;
    var btn = document.getElementById('asstSend');
    var inp = document.getElementById('asstIn');
    if (!btn || !inp) return;
    ASST.bound = true;
    btn.addEventListener('click', asstSend);
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); asstSend(); } });
  }
  try { asstBind(); } catch (e) {}

  function labelsApply() {
    var f = B_FILE || null;
    var de = !f || f.lang === 'de';
    var ts = document.querySelectorAll('#topics .ttitle');
    for (var i = 0; i < ts.length; i++) ts[i].style.display = de ? '' : 'none';
  }

  var GEX_NODES = [];

  function grammarApply() {
    var f = B_FILE || null;
    if (!f) return;
    var en = I18N.lang === 'en';
    var i, j;
    if (f.grammar && f.grammar.length) {
      for (i = 0; i < f.grammar.length; i++) {
        var b = f.grammar[i];
        var node = null;
        try { node = document.querySelector(String(b.k).replace(/^grammar\./, '')); } catch (e) { node = null; }
        if (!node) continue;
        var txt = (en && b.en) ? b.en : b.ar;
        if (!txt) continue;
        var tn = null;
        for (j = 0; j < node.childNodes.length; j++) { if (node.childNodes[j].nodeType === 3) { tn = node.childNodes[j]; break; } }
        if (tn) { tn.nodeValue = txt; if (en && b.en) { try { I18N_ORIG.set(tn, b.ar); } catch (e) {} } }
        else node.textContent = txt;
      }
    }
    if (!f.gex || !f.gex.length) {
      for (i = 0; i < GEX_NODES.length; i++) {
        var rn = GEX_NODES[i];
        if (rn.__gexOrig !== undefined) rn.textContent = rn.__gexOrig;
      }
    }
    var subs = document.querySelectorAll('#glist .gsub');
    for (i = 0; i < subs.length; i++) {
      var sb = subs[i];
      if (sb.__gsubOrig === undefined) sb.__gsubOrig = sb.textContent;
      if (f.lang === 'de') { sb.textContent = sb.__gsubOrig; sb.style.display = ''; }
      else { sb.style.display = 'none'; }
    }
    var gh = f.ghint || [];
    if (f.lang !== 'de' && gh.length) {
      for (i = 0; i < gh.length; i++) {
        var he = gh[i];
        var hn = null;
        try { hn = document.querySelector(String(he.k).replace(/^grammar\./, '')); } catch (e) { hn = null; }
        if (!hn || !he.t) continue;
        var card = hn.parentNode ? hn.parentNode.parentNode : null;
        var gs = card ? card.querySelector('.gsub') : null;
        if (!gs) continue;
        gs.textContent = he.t;
        gs.style.display = '';
        gs.dir = 'ltr';
        gs.lang = (f.lang || 'fr');
      }
    }
    if (f.gex && f.gex.length) {
      for (i = 0; i < f.gex.length; i++) {
        var g = f.gex[i];
        var tr = null;
        try { tr = document.querySelector(String(g.k).replace(/^grammar\./, '')); } catch (e) { tr = null; }
        if (!tr || !tr.parentNode) continue;
        var de = tr.parentNode.querySelector('.de');
        if (!de || !g.latin) continue;
        if (de.__gexOrig === undefined) { de.__gexOrig = de.textContent; GEX_NODES.push(de); }
        de.textContent = g.latin;
        de.dir = 'ltr';
        de.lang = (f.lang || 'fr');
      }
    }
  }

  function homeApply() {
    homeStatsApply();
    var blocks = B_FILE && B_FILE.home;
    if (!blocks || !blocks.length) return;
    var sec = document.querySelector('.page[data-route="home"]');
    if (!sec) return;
    var en = I18N.lang === 'en';
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      var el2 = (b.sel ? document.querySelector(b.sel) : null) || document.querySelector('[data-hk="h' + i + '"]') || homeResolve(sec, b.k);
      if (!el2) continue;
      var txt = (en && b.en) ? b.en : b.ar;
      if (!txt) continue;
      var tn = null;
      for (var j = 0; j < el2.childNodes.length; j++) { if (el2.childNodes[j].nodeType === 3) { tn = el2.childNodes[j]; break; } }
      if (tn) { tn.nodeValue = txt; if (en && b.en) { try { I18N_ORIG.set(tn, b.ar); } catch (e) {} } }
      else el2.textContent = txt;
    }
  }

  function brandPaint() {
    var b = document.querySelector('.brand b');
    if (b) b.textContent = LANG_NAMES[SITE_LANG] || 'Deutsch';
    var sp = document.querySelector('.brand span');
    if (sp) sp.setAttribute('data-noi18n', '1');
    if (sp) sp.textContent = '\u00b7 ' + (BRAND_UI[I18N.lang === 'en' ? 'en' : 'ar']);
    var t = TITLES[SITE_LANG];
    if (t) document.title = t[I18N.lang === 'en' ? 'en' : 'ar'];
    try { langWordPaint(); } catch (e) {}
    var md = document.querySelector('meta[name="description"]');
    if (md && t) md.setAttribute('content', t[I18N.lang === 'en' ? 'en' : 'ar']);
  }


  function learnSet(lang) {
    if (!LANG_FILES[lang] || lang === SITE_LANG) { learnPaint(); return; }
    SITE_LANG = lang;
    try { localStorage.setItem('dg_learn', lang); } catch (e) {}
    B_FILE = null;
    B_AR = null;
    var wrap = document.querySelector('#basics .wrap');
    if (wrap) wrap.removeAttribute('data-rendered');
    learnPaint();
    try { if (window.dgDictSync) window.dgDictSync(); } catch (e) {}
    try { brandPaint(); } catch (e) {}
    try { homeApply(); } catch (e) {}
    try { basicsRender(I18N.lang); } catch (e) {}
    try { paint(); } catch (e) {}
    try { i18nEl(document.body); } catch (e) {}
    try { homeApplySoon(); } catch (e) {}
  }
  function learnPaint() {
    var bs = document.querySelectorAll('[data-learnbtn]');
    for (var i = 0; i < bs.length; i++) {
      bs[i].classList.toggle('on', bs[i].getAttribute('data-learnbtn') === SITE_LANG);
    }
  }
  function learnPicker() {
    var wrap = document.createElement('div');
    wrap.className = 'learnpick';
    wrap.id = 'learnPick';
    wrap.setAttribute('data-noi18n', '1');
    ['de', 'fr', 'es'].forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'learnbtn';
      b.setAttribute('data-learnbtn', k);
      b.textContent = LANG_NAMES[k];
      b.title = I18N.lang === 'en' ? 'Learning language' : 'لغة التعلّم';
      b.addEventListener('click', function () { learnSet(k); });
      wrap.appendChild(b);
    });
    return wrap;
  }
  function learnInit() {
    if (document.getElementById('learnPick')) { learnPaint(); return; }
    var host = document.querySelector('.topbar');
    var p = learnPicker();
    if (host && host.parentNode) host.insertBefore(p, host.firstChild);
    else {
      p.style.position = 'fixed'; p.style.top = '10px'; p.style.left = '70px'; p.style.zIndex = 90;
      document.body.appendChild(p);
    }
    learnPaint();
  }
  function learnStyle() {
    if (document.getElementById('learnCss')) return;
    var st = document.createElement('style');
    st.id = 'learnCss';
    st.textContent = [
      '.learnpick{display:flex;gap:4px;align-items:center;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:999px;padding:3px;margin-inline-end:8px}',
      '.learnbtn{font:inherit;font-size:.82rem;font-weight:700;color:#e9dcd2;background:transparent;border:0;border-radius:999px;padding:5px 11px;cursor:pointer;line-height:1.1}',
      '.learnbtn.on{background:linear-gradient(135deg,var(--accent),#ffb066);color:#1c0f08}',
      '@media(max-width:520px){.learnbtn{font-size:.74rem;padding:4px 8px}}'
    ].join('');
    document.head.appendChild(st);
  }
  function langButton() {
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'langBtn';
    b.className = 'langbtn';
    b.setAttribute('data-langbtn', '1');
    b.textContent = I18N.lang === 'en' ? 'AR' : 'EN';
    b.title = 'Language / اللغة';
    b.addEventListener('click', function () { i18nToggle(); });
    return b;
  }
  function i18nInit() {
    var saved = 'ar';
    try { saved = localStorage.getItem('dg_lang') === 'en' ? 'en' : 'ar'; } catch (e) {}
    i18nApply(saved, true);
    i18nWatch();
    var host = document.querySelector('.topbar') || document.querySelector('header') || document.body.firstElementChild;
    if (host && host.parentNode && !document.getElementById('langBtn')) {
      var b = langButton();
      if (host.classList && host.classList.contains('topbar')) host.insertBefore(b, host.firstChild);
      else { b.style.position = 'fixed'; b.style.top = '10px'; b.style.left = '10px'; b.style.zIndex = 90; document.body.appendChild(b); }
    }
    try { learnStyle(); learnInit(); } catch (e) {}
    try { homeTag(); } catch (e) {}
    try { brandPaint(); } catch (e) {}
  }


  /* ---------------- pinned profile bar (every page) ---------------- */
  var PB = { ready: false, menu: null };

  function pbEn() { return I18N.lang === 'en'; }
  function pbGoogle() {
    try {
      var u = state.session && state.session.user;
      var m = (u && u.user_metadata) || {};
      return m.avatar_url || m.picture || null;
    } catch (e) { return null; }
  }
  function pbUrl() {
    var mine = state.me && state.me.avatar_url;
    return mine || pbGoogle() || null;
  }
  function pbName() {
    if (!state.session) return pbEn() ? 'Sign in' : 'دخول';
    return (state.me && state.me.display_name) || displayName();
  }
  function pbStyle() {
    if (document.getElementById('pbCss')) return;
    var st = document.createElement('style');
    st.id = 'pbCss';
    st.textContent = [
      '#profBar{position:sticky;top:0;z-index:90;background:rgba(16,13,12,.9);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-bottom:1px solid rgba(255,255,255,.09)}',
      '#profBar .pbin{max-width:940px;margin:0 auto;padding:12px 16px;display:flex;align-items:center;gap:10px}',
      '#profBar .pbav.decod{overflow:visible;border-radius:26%;border-color:transparent}',
      '#heroPanel{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:14px;overflow:auto;z-index:9999}',
      '#profBar .pbav{position:relative;width:32px;height:32px;border-radius:50%;overflow:hidden;border:1.5px solid rgba(255,106,26,.6);background:#241a14;color:#f7f0ea;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:.9rem;cursor:pointer;flex:0 0 auto;padding:0;line-height:1}',
      '#profBar .pbav img{width:100%;height:100%;object-fit:cover;display:block}',
      '#profBar .pbwho{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;justify-content:center}',
      '#profBar .pbname{font-weight:700;font-size:.86rem;color:#f7f0ea;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.25}',
      '#profBar .pbbio{font-size:.72rem;color:#a99c93;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;line-height:1.2;margin-top:1px}',
      '#profBar .pbmenu textarea{font:inherit;font-size:.84rem;color:#f5efe9;background:#1d1815;border:1px solid rgba(255,255,255,.16);border-radius:10px;padding:9px 10px;resize:vertical;min-height:64px;margin:0 6px}',
      '#profBar .pbrow{display:flex;gap:6px;padding:6px 6px 2px}',
      '#profBar .pbrow button{flex:1 1 auto;border-radius:10px;padding:9px 10px;font-size:.82rem;font-weight:800;cursor:pointer;border:0}',
      '#profBar .pbsave{background:linear-gradient(135deg,#ff6a1a,#ffb066);color:#1c0f08}',
      '#profBar .pbcancel{background:rgba(255,255,255,.08);color:#f7f0ea;border:1px solid rgba(255,255,255,.16)!important}',
      '#profBar .pbedit{font:inherit;font-size:.76rem;font-weight:800;color:#1c0f08;background:linear-gradient(135deg,#ff6a1a,#ffb066);border:0;border-radius:999px;padding:6px 12px;cursor:pointer;flex:0 0 auto}',
      '#profBar .pbedit.ghost{background:rgba(255,255,255,.08);color:#f7f0ea;border:1px solid rgba(255,255,255,.16)}',
      '#profBar .pbmenu{position:absolute;top:100%;inset-inline-end:16px;margin-top:6px;background:#1b1512;border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:6px;box-shadow:0 18px 40px rgba(0,0,0,.45);display:flex;flex-direction:column;gap:2px;min-width:210px}',
      '#profBar .pbmenu button{font:inherit;font-size:.84rem;font-weight:700;color:#f3e8de;background:transparent;border:0;border-radius:10px;padding:10px 12px;text-align:start;cursor:pointer}',
      '#profBar .pbmenu button:hover{background:rgba(255,255,255,.08)}',
      '#profBar .pbstat{font-size:.74rem;color:#9d9188;padding:6px 12px;line-height:1.5}',
      '@media(max-width:520px){#profBar .pbin{padding:6px 12px;gap:8px}#profBar .pbav{width:30px;height:30px}#profBar .pbmenu{inset-inline-end:12px}}'
    ].join('');
    document.head.appendChild(st);
  }
  function pbPaint() {
    var av = document.getElementById('pbAv');
    var nm = document.getElementById('pbName');
    var ed = document.getElementById('pbEdit');
    if (!av || !nm || !ed) return;
    try { rrFabDock(ROOM.view === 'room' ? 'room' : 'page'); } catch (e) {}
    var signed = !!state.session;
    var url = pbUrl();
    var name = pbName();
    av.classList.toggle('admring', !!(state.me && state.me.is_admin));
    try {
      var hm = signed ? heroMine() : null;
      if (hm && hm.hero && state.me) { av.style.background = ''; paintHeroRing(av, state.me.id, true); }
      else {
        av.classList.remove('heroring'); av.style.background = '';
        var oldsvg = av.querySelector('.heroSvg'); if (oldsvg) oldsvg.remove();
      }
      if (signed && !document.getElementById('pbHero')) {
        var host0 = document.querySelector('#profBar .pbin');
        if (host0) {
          var hbtn = el('button', 'pbav', '★');
          hbtn.id = 'pbHero'; hbtn.type = 'button'; hbtn.title = 'هيرو';
          hbtn.addEventListener('click', function () { heroPanel(); });
          host0.appendChild(hbtn);
        }
      }
    } catch (e1) {}
    av.innerHTML = '';
    if (url) {
      var im = document.createElement('img');
      im.src = url; im.alt = '';
      av.appendChild(im);
    } else if (signed) {
      av.textContent = (name || '؟').trim().charAt(0).toUpperCase();
    } else {
      av.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#f7f0ea" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8.5" r="3.6"/><path d="M4.5 20c1.4-3.6 4.2-5.3 7.5-5.3s6.1 1.7 7.5 5.3"/></svg>';
    }
    nm.textContent = name;
    var bioEl = document.getElementById('pbBio');
    if (bioEl) {
      var bt = signed ? ((state.me && state.me.bio) || '') : '';
      bioEl.textContent = bt;
      bioEl.hidden = !bt;
    }
    ed.textContent = signed ? (pbEn() ? 'Change photo' : 'غيّر الصورة') : (pbEn() ? 'Sign in' : 'دخول');
    ed.className = 'pbedit' + (signed ? '' : ' ghost');
    ed.hidden = !signed;
    av.setAttribute('aria-label', pbEn() ? 'Profile' : 'البروفايل');
  }
  function pbCloseMenu() {
    if (PB.menu && PB.menu.parentNode) PB.menu.parentNode.removeChild(PB.menu);
    PB.menu = null;
  }
  function pbMenu() {
    var bar = document.getElementById('profBar');
    if (!bar) return;
    if (PB.menu) { pbCloseMenu(); return; }
    var m = el('div', 'pbmenu');
    m.id = 'pbMenu';
    var pick = el('button', null, pbEn() ? 'Upload a new photo' : 'ارفع صورة جديدة');
    pick.type = 'button';
    pick.addEventListener('click', function () {
      var f = document.getElementById('pbFile');
      if (f) f.click();
    });
    m.appendChild(pick);
    if (pbGoogle()) {
      var g = el('button', null, pbEn() ? 'Use my Google photo' : 'استخدم صورة جوجل');
      g.type = 'button';
      g.addEventListener('click', function () { pbUseGoogle(); });
      m.appendChild(g);
    }
    if (admIsMe()) {
      var adb = el('button', null, pbEn() ? 'Admin panel' : 'لوحة الأدمن');
      adb.type = 'button';
      adb.addEventListener('click', function () { pbCloseMenu(); admOpen(); });
      m.appendChild(adb);
    }
    var eb = el('button', null, pbEn() ? 'Edit my bio' : 'عدّل النبذة');
    eb.type = 'button';
    eb.addEventListener('click', function () { pbBioEditor(); });
    m.appendChild(eb);
    var pr = el('button', null, pbEn() ? 'Open my profile' : 'افتح البروفايل');
    pr.type = 'button';
    pr.addEventListener('click', function () {
      pbCloseMenu();
      try { openProfile(state.session && state.session.user.id); } catch (e) {}
    });
    m.appendChild(pr);
    var stat = el('div', 'pbstat', '');
    stat.id = 'pbStat';
    stat.hidden = true;
    m.appendChild(stat);
    bar.appendChild(m);
    PB.menu = m;
  }
  function pbBioEditor() {
    var m = PB.menu;
    if (!m) return;
    PB.hold = true;
    m.innerHTML = '';
    m.appendChild(el('div', 'pbstat', pbEn() ? 'Your bio (up to 300 characters)' : 'نبذتك (لحد 300 حرف)'));
    var ta = document.createElement('textarea');
    ta.id = 'pbBioInput';
    ta.rows = 3;
    ta.maxLength = 300;
    ta.value = (state.me && state.me.bio) || '';
    m.appendChild(ta);
    var row = el('div', 'pbrow');
    var save = el('button', 'pbsave', pbEn() ? 'Save' : 'احفظ');
    save.type = 'button';
    var cancel = el('button', 'pbcancel', pbEn() ? 'Cancel' : 'إلغاء');
    cancel.type = 'button';
    row.appendChild(save); row.appendChild(cancel);
    m.appendChild(row);
    var st = el('div', 'pbstat', '');
    st.id = 'pbStat';
    m.appendChild(st);
    cancel.addEventListener('click', pbCloseMenu);
    save.addEventListener('click', async function () {
      var uid = state.session && state.session.user.id;
      if (!uid) return;
      var v = (ta.value || '').trim();
      save.disabled = true;
      st.textContent = pbEn() ? 'Saving…' : 'بنحفظ…';
      var r = await sb.from('profiles').update({ bio: v || null }).eq('id', uid);
      save.disabled = false;
      if (r.error) { st.textContent = r.error.message; return; }
      if (state.me) state.me.bio = v || null;
      pbPaint();
      try { refreshPeople(); } catch (e) {}
      try { if (SOC.view && document.getElementById('pBox')) renderProfile(); } catch (e) {}
      pbCloseMenu();
    });
    try { ta.focus(); } catch (e) {}
  }

  async function pbUseGoogle() {
    var uid = state.session && state.session.user.id;
    var url = pbGoogle();
    if (!uid || !url) return;
    var stat = document.getElementById('pbStat');
    if (stat) { stat.hidden = false; stat.textContent = pbEn() ? 'Saving…' : 'بنحفظ…'; }
    var r = await sb.from('profiles').update({ avatar_url: url }).eq('id', uid);
    if (r.error) { if (stat) stat.textContent = r.error.message; return; }
    if (state.me) state.me.avatar_url = url;
    pbPaint();
    try { refreshPeople(); } catch (e) {}
    try { roomsRender(); } catch (e) {}
    try { roomPageRender(); } catch (e) {}
    pbCloseMenu();
  }
  async function pbUploadFile(file) {
    if (!file) return;
    var stat = document.getElementById('pbStat');
    if (file.size > 2 * 1024 * 1024) {
      if (stat) { stat.hidden = false; stat.textContent = pbEn() ? 'That photo is bigger than 2 MB. Pick a smaller one.' : 'الصورة أكبر من 2 ميجا، اختار صورة أصغر.'; }
      return;
    }
    if (stat) { stat.hidden = false; stat.textContent = pbEn() ? 'Uploading…' : 'بنرفع الصورة…'; }
    var r = await uploadAvatar(file);
    if (r.error) { if (stat) stat.textContent = r.error; return; }
    pbPaint();
    try { refreshPeople(); } catch (e) {}
    try { roomsRender(); } catch (e) {}
    try { roomPageRender(); } catch (e) {}
    pbCloseMenu();
  }
  function profBar() {
    if (!document.body) return;
    if (!PB.ready) {
      pbStyle();
      var bar = el('div');
      bar.id = 'profBar';
      var inner = el('div', 'pbin');
      var av = el('button', 'pbav');
      av.type = 'button'; av.id = 'pbAv';
      var who = el('div', 'pbwho');
      var nm = el('div', 'pbname');
      nm.id = 'pbName';
      var bio = el('div', 'pbbio');
      bio.id = 'pbBio';
      bio.hidden = true;
      who.appendChild(nm); who.appendChild(bio);
      var ed = el('button', 'pbedit');
      ed.type = 'button'; ed.id = 'pbEdit';
      inner.appendChild(av); inner.appendChild(who); inner.appendChild(ed);
      bar.appendChild(inner);
      document.body.insertBefore(bar, document.body.firstChild);
      var f = document.createElement('input');
      f.type = 'file'; f.accept = 'image/*'; f.id = 'pbFile'; f.style.display = 'none';
      document.body.appendChild(f);
      f.addEventListener('change', function () {
        var fl = f.files && f.files[0];
        f.value = '';
        if (fl) pbUploadFile(fl);
      });
      av.addEventListener('click', function () {
        if (!state.session) { location.hash = '#/community'; var e2 = q('#authEmail'); if (e2) e2.focus(); return; }
        pbMenu();
      });
      ed.addEventListener('click', function () {
        if (!state.session) { location.hash = '#/community'; var e3 = q('#authEmail'); if (e3) e3.focus(); return; }
        pbMenu();
      });
      document.addEventListener('click', function (ev) {
        if (PB.hold) { PB.hold = false; return; }
        if (!PB.menu) return;
        if (PB.menu.contains(ev.target) || ev.target === av || ev.target === ed || av.contains(ev.target) || ed.contains(ev.target)) return;
        pbCloseMenu();
      });
      PB.ready = true;
    }
    pbPaint();
  }
  window.dgProfBar = profBar;

  /* ================= admin: ring + panel ================= */
  function admCss() {
    if (document.getElementById('admCss')) return;
    var st = document.createElement('style');
    st.id = 'admCss';
    st.textContent = [
      '@keyframes admspin{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}',
      '.av.admring{position:relative;overflow:visible}',
      '.av.admring>img{border-radius:50%}',
      '.av.admring::after{content:"";position:absolute;inset:-3px;border-radius:50%;border:2px dashed #ff3b3b;box-shadow:0 0 7px rgba(255,59,59,.55);animation:admspin 4s linear infinite;pointer-events:none}',
      '.avxs.admring::after{inset:-2px;border-width:1.5px;animation-duration:3s}',
      '#profBar .pbav.admring{position:relative;overflow:visible}',
      '#profBar .pbav.admring>img{border-radius:50%}',
      '#profBar .pbav.admring::after{content:"";position:absolute;inset:-3px;border-radius:50%;border:2px dashed #ff3b3b;box-shadow:0 0 7px rgba(255,59,59,.55);animation:admspin 4s linear infinite;pointer-events:none}',
      '#admFab{position:fixed;left:16px;bottom:calc(88px + env(safe-area-inset-bottom,0px));z-index:96;width:48px;height:48px;border-radius:50%;border:1px solid rgba(255,59,59,.55);background:rgba(22,15,13,.94);color:#ff9b9b;font-size:21px;line-height:1;display:flex;align-items:center;justify-content:center;box-shadow:0 8px 20px rgba(0,0,0,.5);cursor:pointer}',
      '#admFab svg{width:22px;height:22px;display:block}',
      '#fabDock{display:flex;align-items:center;gap:8px;margin-inline-start:6px;flex:0 0 auto}',
      '#fabDock #circleBtn,#fabDock #admFab{position:static;width:36px;height:36px;box-shadow:none;margin:0}',
      '#fabDock #circleBtn svg{width:20px;height:20px}',
      '#fabDock #admFab svg{width:18px;height:18px}',
      '#admPanel{position:fixed;inset:0;z-index:210;background:rgba(8,6,5,.74);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);display:flex;align-items:flex-end;justify-content:center}',
      '#admPanel[hidden]{display:none}',
      '#admPanel .apbox{width:100%;max-width:740px;height:min(88vh,780px);max-height:calc(100vh - 16px);display:flex;flex-direction:column;overflow:hidden;background:#14100e;border:1px solid rgba(255,255,255,.1);border-radius:18px 18px 0 0;box-shadow:0 -12px 44px rgba(0,0,0,.65)}',
      '#admPanel .aphead{flex:0 0 auto;display:flex;align-items:center;gap:10px;padding:calc(12px + env(safe-area-inset-top,0px)) 14px 12px;border-bottom:1px solid rgba(255,255,255,.08)}',
      '#admPanel .aptitle{font-weight:800;color:#fff;flex:1;font-size:15px}',
      '#admPanel .apx{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);color:#eee;border-radius:10px;width:32px;height:32px;cursor:pointer;font-size:15px;line-height:1}',
      '#admPanel .aptabs{flex:0 0 auto;display:flex;gap:8px;padding:10px 14px 0}',
      '#admPanel .aptab{font:inherit;font-size:13px;padding:7px 14px;border-radius:999px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#ddd;cursor:pointer}',
      '#admPanel .aptab[aria-pressed="true"]{background:#ff6a1a;color:#1a0d05;border-color:#ff6a1a;font-weight:800}',
      '#admPanel .apbody{flex:1 1 auto;min-height:0;padding:12px 14px calc(28px + env(safe-area-inset-bottom,0px));overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;display:flex;flex-direction:column;gap:10px}',
      '#admPanel .apsearch{display:flex;gap:8px}',
      '#admPanel .apin{flex:1;min-width:0;font:inherit;font-size:13px;padding:8px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#f5efe9}',
      '#admPanel .aplist{display:flex;flex-direction:column;gap:10px}',
      '#admPanel .apitem{display:flex;flex-direction:column;gap:6px}',
      '#admPanel .aprow{display:flex;align-items:center;gap:10px;padding:10px;border-radius:14px;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.07)}',
      '#admPanel .apwho{flex:1;min-width:0}',
      '#admPanel .apnm{font-weight:700;color:#fff;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#admPanel .apmini{font-size:11px;color:#a99c93;margin-top:2px;white-space:normal;overflow-wrap:anywhere;line-height:1.6}',
      '#admPanel .apacts{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}',
      '#admPanel .apbtn{font:inherit;font-size:11.5px;padding:6px 10px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.05);color:#eee;cursor:pointer;white-space:nowrap}',
      '#admPanel .apbtn.dan{background:rgba(255,59,59,.16);border-color:rgba(255,59,59,.5);color:#ffb3b3}',
      '#admPanel .apbtn.good{background:rgba(46,204,113,.14);border-color:rgba(46,204,113,.45);color:#b6f0c9}',
      '#admPanel .apstat{font-size:12px;color:#ffb083;min-height:16px}',
      '#admPanel .apmem{display:flex;flex-direction:column;gap:7px;padding:9px;border-radius:12px;background:rgba(0,0,0,.28);border:1px solid rgba(255,255,255,.05)}',
      '#admPanel .apm{display:flex;align-items:center;gap:7px;font-size:12.5px;color:#e8ded6;flex-wrap:wrap}',
      '#admPanel .aptag{font-size:9.5px;font-weight:800;letter-spacing:.04em;padding:2px 7px;border-radius:999px;background:rgba(255,106,26,.2);color:#ffb083}',
      '#admPanel .apempty{font-size:12.5px;color:#a99c93;padding:14px;text-align:center}',
      '@media(min-width:700px){#admPanel{align-items:center;padding:24px}#admPanel .apbox{border-radius:18px;height:min(84vh,780px)}}',
      '#admPanel.admpage{position:static;inset:auto;background:none;-webkit-backdrop-filter:none;backdrop-filter:none;display:block;padding:0;margin:0 0 18px}',
      '#admPanel.admpage .apbox{width:100%;max-width:900px;margin:0 auto;height:auto;max-height:none;border-radius:16px;border:1px solid rgba(255,255,255,.12);box-shadow:0 10px 30px rgba(0,0,0,.45)}',
      '#admPanel.admpage .apbody{padding-bottom:14px;max-height:none;overflow:visible}',
      '#admPanel.admpage .apx{display:none}'
    ].join('\n');
    document.head.appendChild(st);
  }

  var AP = { tab: 'rooms', rooms: [], profs: [], bans: {}, members: {}, open: {}, errs: {}, q: '' };

  function admIsMe() { return !!(state.me && state.me.is_admin); }
  function apProf(uid) { for (var i = 0; i < AP.profs.length; i++) if (String(AP.profs[i].id) === String(uid)) return AP.profs[i]; return null; }
  function apName(uid) { var p = apProf(uid); return (p && (p.display_name || p.email)) || String(uid).slice(0, 8); }
  function apStat(t, bad) {
    var s = document.getElementById('apStat');
    if (!s) return;
    s.textContent = t || '';
    s.style.color = bad ? '#ffb3b3' : '#ffb083';
  }

  async function admBanMsg() {
    if (!sb || !state.session) return '';
    try {
      var r = await sb.from('bans').select('expires_at,reason').eq('user_id', state.session.user.id).maybeSingle();
      if (r.error || !r.data) return '';
      var until = r.data.expires_at ? new Date(r.data.expires_at).toLocaleString() : '';
      return pbEn()
        ? ('You are banned from posting' + (until ? ' until ' + until : ' permanently') + '.')
        : ('انت محظور من الكتابة' + (until ? ' لحد ' + until : ' بشكل دائم') + '.');
    } catch (e) { return ''; }
  }

  function admFab() {
    var old = document.getElementById('admFab');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    return;
    /* the admin panel is its own page now (#/admin), not a floating button */
    if (!admIsMe()) return;
    if (old) return;
    var b = el('button', null, '');
    b.id = 'admFab'; b.type = 'button';
    try {
      b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.4-2.9 8.3-7 9.6C7.9 19.3 5 15.4 5 11V6l7-3z"/></svg>';
    } catch (e) { b.textContent = 'ADM'; }
    b.title = pbEn() ? 'Admin panel' : 'لوحة الأدمن';
    b.addEventListener('click', admOpen);
    document.body.appendChild(b);
  }

  function admPanel() {
    admCss();
    var host = document.querySelector('.page[data-route="admin"]') || document.body;
    var p = document.getElementById('admPanel');
    if (p) {
      if (p.parentElement !== host) { if (p.parentElement) p.parentElement.removeChild(p); host.insertBefore(p, host.firstChild); }
      return p;
    }
    p = el('div'); p.id = 'admPanel'; p.hidden = true;
    var box = el('div', 'apbox');
    var head = el('div', 'aphead');
    head.appendChild(el('div', 'aptitle', pbEn() ? 'Admin panel' : 'لوحة الأدمن'));
    var x = el('button', 'apx', '✕'); x.type = 'button';
    x.addEventListener('click', function () { p.hidden = true; });
    head.appendChild(x);
    box.appendChild(head);
    var tabs = el('div', 'aptabs');
    [['rooms', pbEn() ? 'Rooms' : 'الغرف'], ['users', pbEn() ? 'Users' : 'المستخدمون'], ['accs', pbEn() ? 'Accounts' : 'الحسابات'], ['reps', pbEn() ? 'Reports' : 'البلاغات'], ['pun', pbEn() ? 'Actions' : 'العقوبات']].forEach(function (t) {
      var b = el('button', 'aptab', t[1]);
      b.type = 'button';
      b.setAttribute('data-aptab', t[0]);
      b.addEventListener('click', function () { AP.tab = t[0]; admRender(); });
      tabs.appendChild(b);
    });
    box.appendChild(tabs);
    var body = el('div', 'apbody'); body.id = 'apBody';
    box.appendChild(body);
    p.appendChild(box);
    host.insertBefore(p, host.firstChild);
    return p;
  }

  function admOpen() {
    if (!admIsMe()) return;
    var p = admPanel();
    p.hidden = false;
    p.classList.add('admpage');
    admLoad();
  }

  async function admLoad() {
    if (!sb || !admIsMe()) return;
    admRender();
    apStat(pbEn() ? 'Loading…' : 'بنجيب البيانات…');
    var errs = {};
    try {
      var r = await sb.from('rooms_public')
        .select('id,owner_id,title,language,level,capacity,kind,created_at,members,owner_name,closed_at')
        .order('created_at', { ascending: false }).limit(200);
      AP.rooms = (r.data) || [];
      if (r.error) errs.roomsErr = r.error.message;
    } catch (e) { errs.roomsErr = String(e); }
    try {
      var pr = await sb.from('profiles')
        .select('id,email,display_name,is_admin,hidden,avatar_url,created_at')
        .order('created_at', { ascending: false }).limit(300);
      AP.profs = (pr.data) || [];
      if (pr.error) errs.profsErr = pr.error.message;
    } catch (e) { errs.profsErr = String(e); }
    try {
      var bn = await sb.from('bans').select('user_id,reason,severity,expires_at,created_at').limit(200);
      AP.bans = {};
      ((bn.data) || []).forEach(function (b) { AP.bans[b.user_id] = b; });
      if (bn.error) errs.bansErr = bn.error.message;
    } catch (e) { errs.bansErr = String(e); }
    try {
      var rp = await sb.from('reports')
        .select('id,reporter,target_user,room_id,message_id,kind,snippet,status,created_at')
        .order('created_at', { ascending: false }).limit(200);
      AP.reps = (rp.data) || [];
      if (rp.error) errs.repsErr = rp.error.message;
    } catch (e) { errs.repsErr = String(e); }
    try {
      var mo = await sb.from('mod_actions')
        .select('id,user_id,action,severity,reason,snippet,room_id,message_id,until,created_at,undone_at')
        .order('created_at', { ascending: false }).limit(200);
      AP.acts = (mo.data) || [];
      if (mo.error) errs.actsErr = mo.error.message;
    } catch (e) { errs.actsErr = String(e); }
    AP.errs = errs;
    admRender();
    apStat(errs.roomsErr || errs.profsErr || errs.bansErr || '');
  }

  function admRender() {
    var p = document.getElementById('admPanel');
    if (!p) return;
    var body = document.getElementById('apBody');
    if (!body) return;
    var tabs = p.querySelectorAll('[data-aptab]');
    for (var i = 0; i < tabs.length; i++) tabs[i].setAttribute('aria-pressed', String(tabs[i].getAttribute('data-aptab') === AP.tab));
    body.innerHTML = '';
    var st = el('div', 'apstat', ''); st.id = 'apStat';
    body.appendChild(st);
    var sw = el('div', 'apsearch');
    var se = document.createElement('input');
    se.className = 'apin'; se.id = 'apQ'; se.value = AP.q || '';
    se.placeholder = AP.tab === 'rooms' ? (pbEn() ? 'Search room title or owner' : 'دوّر باسم الغرفة أو المالك') : (pbEn() ? 'Search name or email' : 'دوّر بالاسم أو الإيميل');
    se.addEventListener('input', function () { AP.q = se.value; apList(); });
    sw.appendChild(se);
    body.appendChild(sw);
    var list = el('div', 'aplist'); list.id = 'apList';
    body.appendChild(list);
    apList();
  }

  function apList() {
    var w = document.getElementById('apList');
    if (!w) return;
    w.innerHTML = '';
    var q = (AP.q || '').toLowerCase();
    if (AP.tab === 'rooms') apRooms(w, q); else if (AP.tab === 'reps') apReports(w, q); else if (AP.tab === 'pun') apPun(w, q); else if (AP.tab === 'users') apUsers(w, q); else apAccs(w, q);
  }

  var AUSERS = { rows: null, err: '', open: {}, links: {} };

  async function apUsers(w, q) {
    if (!AUSERS.rows) {
      w.appendChild(el('div', 'apempty', pbEn() ? 'Loading accounts...' : 'بنجيب الحسابات...'));
      try {
        var r0 = await sb.rpc('admin_users');
        AUSERS.rows = (r0 && r0.data) || [];
        AUSERS.err = (r0 && r0.error && r0.error.message) || '';
      } catch (e0) { AUSERS.rows = []; AUSERS.err = String(e0); }
      var w2 = document.getElementById('apList');
      if (w2 && w2 !== w) { w2.innerHTML = ''; return apUsers(w2, q); }
      w.innerHTML = '';
    }
    if (AUSERS.err) { w.appendChild(el('div', 'apempty', AUSERS.err)); return; }
    var list = (AUSERS.rows || []).filter(function (u) {
      if (!q) return true;
      return ((u.name || '') + ' ' + (u.email || '') + ' ' + u.id).toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) { w.appendChild(el('div', 'apempty', pbEn() ? 'No accounts' : 'مفيش حسابات')); return; }
    list.forEach(function (u) {
      var item = el('div', 'apitem');
      var row = el('div', 'aprow');
      var who = el('div', 'apwho');
      who.appendChild(el('div', 'apnm', (u.name || '—') + (u.is_admin ? (pbEn() ? ' · admin' : ' · أدمن') : '')));
      who.appendChild(el('div', 'apmini', 'ID: ' + u.id));
      who.appendChild(el('div', 'apmini', (pbEn() ? 'followers ' : 'متابعين ') + u.followers + ' · ' + (pbEn() ? 'follows ' : 'يتابع ') + u.following + ' · ' + (pbEn() ? 'friends ' : 'أصدقاء ') + u.friends));
      row.appendChild(who);
      var acts = el('div', 'apacts');
      var b = el('button', 'apbtn', AUSERS.open[u.id] ? (pbEn() ? 'Hide' : 'اخفي') : (pbEn() ? 'Details' : 'التفاصيل'));
      b.type = 'button';
      b.addEventListener('click', async function () {
        AUSERS.open[u.id] = !AUSERS.open[u.id];
        if (AUSERS.open[u.id] && !AUSERS.links[u.id]) {
          try { var l0 = await sb.rpc('admin_user_links', { p_user: u.id }); AUSERS.links[u.id] = (l0 && l0.data) || []; }
          catch (e1) { AUSERS.links[u.id] = []; }
        }
        apList();
      });
      acts.appendChild(b);
      row.appendChild(acts);
      item.appendChild(row);
      if (AUSERS.open[u.id]) {
        var box = el('div', 'apmem');
        var links = AUSERS.links[u.id];
        if (!links) box.appendChild(el('div', 'apmini', pbEn() ? 'Loading...' : 'بيحمّل...'));
        else {
          [['follower', pbEn() ? 'Followers' : 'متابعين'], ['following', pbEn() ? 'Follows' : 'يتابع'], ['friend', pbEn() ? 'Friends' : 'أصدقاء']].forEach(function (g) {
            var rows = links.filter(function (x) { return x.kind === g[0]; });
            var hd = el('div', 'apmini', g[1] + ' (' + rows.length + ')');
            hd.style.color = '#ffb083';
            box.appendChild(hd);
            if (!rows.length) { box.appendChild(el('div', 'apmini', pbEn() ? 'none' : 'مفيش')); return; }
            rows.forEach(function (x) {
              var line = el('div', 'apm', '');
              line.appendChild(el('span', null, x.peer_name || String(x.peer_id).slice(0, 8)));
              if (x.note === 'not_back') line.appendChild(el('span', 'aptag', pbEn() ? 'no follow back' : 'مش متبادل'));
              if (x.note === 'mutual') line.appendChild(el('span', 'aptag', pbEn() ? 'mutual' : 'متبادل'));
              box.appendChild(line);
            });
          });
        }
        item.appendChild(box);
      }
      w.appendChild(item);
    });
  }

  function apPun(w, q) {
    var list = (AP.acts || []).filter(function (a) {
      if (!q) return true;
      return ((a.reason || '') + ' ' + (a.action || '') + ' ' + (a.snippet || '')).toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) { w.appendChild(el('div', 'apempty', pbEn() ? 'No automatic actions' : 'مفيش عقوبات تلقائية')); return; }
    list.forEach(function (a) {
      var item = el('div', 'apitem');
      var row = el('div', 'aprow');
      var who = el('div', 'apwho');
      var lbl = a.action === 'ban' ? (pbEn() ? 'Ban' : 'حظر') : a.action === 'timeout' ? (pbEn() ? 'Timeout' : 'وقف مؤقت') : (pbEn() ? 'Warning' : 'تحذير');
      who.appendChild(el('div', 'apnm', lbl + (a.undone_at ? (pbEn() ? ' · undone' : ' · اتراجعت') : '') + ' · ' + apName(a.user_id)));
      var mini = (pbEn() ? 'severity ' : 'خطورة ') + a.severity + (a.room_id ? ' · #' + a.room_id : '') + (a.until ? ' · ' + new Date(a.until).toLocaleString('en-GB') : '');
      who.appendChild(el('div', 'apmini', mini));
      if (a.reason) who.appendChild(el('div', 'apmini', a.reason));
      if (a.snippet) who.appendChild(el('div', 'apmini', '«' + String(a.snippet).slice(0, 140) + '»'));
      row.appendChild(who);
      if (!a.undone_at) {
        var acts = el('div', 'apacts');
        var b = el('button', 'apbtn', pbEn() ? 'Undo' : 'تراجع');
        b.type = 'button';
        b.addEventListener('click', async function () {
          b.disabled = true;
          try { await sb.rpc('mod_undo', { p_action: a.id }); } catch (e) {}
          admLoad();
        });
        acts.appendChild(b);
        row.appendChild(acts);
      }
      item.appendChild(row);
      w.appendChild(item);
    });
  }

  function apReports(w, q) {
    var list = (AP.reps || []).filter(function (r) {
      if (!q) return true;
      return ((r.snippet || '') + ' ' + (r.kind || '') + ' #' + r.id).toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) { w.appendChild(el('div', 'apempty', pbEn() ? 'No reports' : 'مفيش بلاغات')); return; }
    list.forEach(function (r) {
      var item = el('div', 'apitem');
      var row = el('div', 'aprow');
      var who = el('div', 'apwho');
      who.appendChild(el('div', 'apnm', (r.status === 'open' ? (pbEn() ? 'Open · #' : 'مفتوح · #') : (pbEn() ? 'Closed · #' : 'مقفول · #')) + r.id));
      who.appendChild(el('div', 'apmini', (pbEn() ? 'from ' : 'من ') + apName(r.reporter) + (r.target_user ? (pbEn() ? ' · about ' : ' · عن ') + apName(r.target_user) : '') + (r.room_id ? ' · #' + r.room_id : '')));
      if (r.snippet) who.appendChild(el('div', 'apmini', '«' + String(r.snippet).slice(0, 160) + '»'));
      row.appendChild(who);
      if (r.status === 'open') {
        var acts = el('div', 'apacts');
        var bd = el('button', 'apbtn dan', pbEn() ? 'Delete msg' : 'حذف الرسالة');
        bd.type = 'button';
        bd.addEventListener('click', async function () {
          bd.disabled = true;
          if (r.message_id) { try { await sb.from('room_messages').delete().eq('id', r.message_id); } catch (e) {} }
          try { await sb.from('reports').update({ status: 'closed' }).eq('id', r.id); } catch (e) {}
          admLoad();
        });
        acts.appendChild(bd);
        var bk = el('button', 'apbtn', pbEn() ? 'Dismiss' : 'تجاهل');
        bk.type = 'button';
        bk.addEventListener('click', async function () {
          bk.disabled = true;
          try { await sb.from('reports').update({ status: 'closed' }).eq('id', r.id); } catch (e) {}
          admLoad();
        });
        acts.appendChild(bk);
        row.appendChild(acts);
      }
      item.appendChild(row);
      w.appendChild(item);
    });
  }

  function apRooms(w, q) {
    var list = (AP.rooms || []).filter(function (r) {
      if (!q) return true;
      return ((r.title || '') + ' ' + (r.owner_name || '') + ' #' + r.id).toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) { w.appendChild(el('div', 'apempty', pbEn() ? 'No rooms found' : 'مفيش غرف')); return; }
    list.forEach(function (r) {
      var item = el('div', 'apitem');
      var row = el('div', 'aprow');
      var who = el('div', 'apwho');
      who.appendChild(el('div', 'apnm', roomLabel(r) + (r.closed_at ? (pbEn() ? ' · closed' : ' · مقفولة') : '')));
      var mini = '#' + r.id + ' · ' + (r.owner_name || '?') + ' · ' + (r.members != null ? r.members : '?') + ' ' + (pbEn() ? 'members' : 'عضو');
      if (r.language) mini += ' · ' + r.language + (r.level ? ' ' + r.level : '');
      who.appendChild(el('div', 'apmini', mini));
      row.appendChild(who);
      var acts = el('div', 'apacts');
      var b1 = el('button', 'apbtn', pbEn() ? 'Members' : 'الأعضاء');
      b1.type = 'button';
      b1.addEventListener('click', function () {
        var k = 'm' + r.id;
        AP.open[k] = !AP.open[k];
        if (AP.open[k] && !AP.members[r.id]) apMembers(r.id); else apList();
      });
      acts.appendChild(b1);
      var b2 = el('button', 'apbtn', pbEn() ? 'Set owner' : 'تعيين مالك');
      b2.type = 'button';
      b2.addEventListener('click', function () {
        var k = 'o' + r.id;
        AP.open[k] = !AP.open[k];
        apList();
      });
      acts.appendChild(b2);
      row.appendChild(acts);
      item.appendChild(row);
      if (AP.open['m' + r.id]) item.appendChild(apMemberBox(r));
      if (AP.open['o' + r.id]) item.appendChild(apOwnerPicker(r));
      w.appendChild(item);
    });
  }

  function apMemberBox(r) {
    var box = el('div', 'apmem');
    var mem = AP.members[r.id];
    if (!mem) { box.appendChild(el('div', 'apmini', pbEn() ? 'Loading members…' : 'بنجيب الأعضاء…')); return box; }
    if (!mem.length) { box.appendChild(el('div', 'apmini', pbEn() ? 'No members' : 'مفيش أعضاء')); return box; }
    mem.forEach(function (m) {
      var line = el('div', 'apm');
      line.appendChild(el('span', null, apName(m.user_id)));
      if (m.role && m.role !== 'member') line.appendChild(el('span', 'aptag', String(m.role).toUpperCase()));
      var sp = el('span', null, ''); sp.style.flex = '1 1 auto';
      line.appendChild(sp);
      var kick = el('button', 'apbtn dan', pbEn() ? 'Kick' : 'كيك');
      kick.type = 'button';
      kick.addEventListener('click', function () {
        if (kick.getAttribute('data-c') === '1') { apKick(r.id, m.user_id); return; }
        kick.setAttribute('data-c', '1');
        kick.textContent = pbEn() ? 'Sure?' : 'متأكد؟';
        setTimeout(function () { kick.setAttribute('data-c', ''); kick.textContent = pbEn() ? 'Kick' : 'كيك'; }, 4000);
      });
      line.appendChild(kick);
      var own = el('button', 'apbtn', pbEn() ? 'Make owner' : 'خليه المالك');
      own.type = 'button';
      own.addEventListener('click', function () {
        if (own.getAttribute('data-c') === '1') { apOwner(r.id, m.user_id); return; }
        own.setAttribute('data-c', '1');
        own.textContent = pbEn() ? 'Sure?' : 'متأكد؟';
        setTimeout(function () { own.setAttribute('data-c', ''); own.textContent = pbEn() ? 'Make owner' : 'خليه المالك'; }, 4000);
      });
      line.appendChild(own);
      box.appendChild(line);
    });
    return box;
  }

  function apOwnerPicker(r) {
    var box = el('div', 'apmem');
    var inp = document.createElement('input');
    inp.className = 'apin'; inp.placeholder = pbEn() ? 'Find any account' : 'دوّر على أي حساب';
    box.appendChild(inp);
    var holder = el('div', 'apmem');
    box.appendChild(holder);
    function paint() {
      holder.innerHTML = '';
      var q = (inp.value || '').toLowerCase();
      var list = (AP.profs || []).filter(function (p) {
        if (!q) return true;
        return ((p.display_name || '') + ' ' + (p.email || '') + ' ' + p.id).toLowerCase().indexOf(q) >= 0;
      }).slice(0, 12);
      if (!list.length) { holder.appendChild(el('div', 'apmini', pbEn() ? 'No match' : 'مفيش نتايج')); return; }
      list.forEach(function (p) {
        var line = el('div', 'apm');
        line.appendChild(el('span', null, (p.display_name || p.email || p.id.slice(0, 8))));
        var sp = el('span', null, ''); sp.style.flex = '1 1 auto';
        line.appendChild(sp);
        var b = el('button', 'apbtn', pbEn() ? 'Make owner' : 'خليه المالك');
        b.type = 'button';
        b.addEventListener('click', function () { apOwner(r.id, p.id); });
        line.appendChild(b);
        holder.appendChild(line);
      });
    }
    inp.addEventListener('input', paint);
    paint();
    return box;
  }

  function apAccs(w, q) {
    var list = (AP.profs || []).filter(function (p) {
      if (!q) return true;
      return ((p.display_name || '') + ' ' + (p.email || '') + ' ' + p.id).toLowerCase().indexOf(q) >= 0;
    });
    if (!list.length) { w.appendChild(el('div', 'apempty', pbEn() ? 'No accounts' : 'مفيش حسابات')); return; }
    list.forEach(function (p) {
      var item = el('div', 'apitem');
      var row = el('div', 'aprow');
      row.appendChild(socAvatar(p.avatar_url, p.display_name || p.email || '؟', false, p.id));
      var who = el('div', 'apwho');
      who.appendChild(el('div', 'apnm', (p.display_name || '—') + (p.is_admin ? ' · ADMIN' : '')));
      var tags = [];
      if (p.hidden) tags.push(pbEn() ? 'hidden' : 'مخفي');
      var ban = AP.bans[p.id];
      if (ban) tags.push((pbEn() ? 'banned' : 'محظور') + (ban.expires_at ? ' → ' + new Date(ban.expires_at).toLocaleString() : (pbEn() ? ' (permanent)' : ' (دائم)')));
      var mini = el('div', 'apmini');
      if (p.email) {
        var em = el('span', null, p.email);
        em.setAttribute('dir', 'ltr');
        em.style.display = 'inline-block';
        mini.appendChild(em);
      }
      if (tags.length) {
        if (p.email) mini.appendChild(document.createTextNode(' · '));
        mini.appendChild(document.createTextNode(tags.join(' · ')));
      }
      who.appendChild(mini);
      row.appendChild(who);
      var acts = el('div', 'apacts');
      var hb = el('button', 'apbtn', p.hidden ? (pbEn() ? 'Show' : 'إظهار') : (pbEn() ? 'Hide' : 'إخفاء'));
      hb.type = 'button';
      hb.addEventListener('click', function () { apHide(p.id, !p.hidden); });
      acts.appendChild(hb);
      if (ban) {
        var ub = el('button', 'apbtn good', pbEn() ? 'Unban' : 'رفع الحظر');
        ub.type = 'button';
        ub.addEventListener('click', function () { apUnban(p.id); });
        acts.appendChild(ub);
      } else {
        var bb = el('button', 'apbtn dan', pbEn() ? 'Ban' : 'حظر');
        bb.type = 'button';
        bb.addEventListener('click', function () { AP.open['b' + p.id] = !AP.open['b' + p.id]; apList(); });
        acts.appendChild(bb);
      }
      row.appendChild(acts);
      item.appendChild(row);
      if (AP.open['b' + p.id] && !ban) item.appendChild(apBanForm(p));
      w.appendChild(item);
    });
  }

  function apBanForm(p) {
    var box = el('div', 'apmem');
    var sel = document.createElement('select');
    sel.className = 'apin';
    var opts = [[60, pbEn() ? '1 hour' : 'ساعة'], [360, pbEn() ? '6 hours' : '٦ ساعات'], [1440, pbEn() ? '1 day' : 'يوم'], [4320, pbEn() ? '3 days' : '٣ أيام'], [10080, pbEn() ? '1 week' : 'أسبوع'], [43200, pbEn() ? '30 days' : '٣٠ يوم'], [0, pbEn() ? 'Permanent' : 'دائم']];
    opts.forEach(function (o) {
      var op = document.createElement('option');
      op.value = String(o[0]); op.textContent = o[1];
      sel.appendChild(op);
    });
    box.appendChild(sel);
    var mins = document.createElement('input');
    mins.className = 'apin'; mins.type = 'number'; mins.min = '0';
    mins.placeholder = pbEn() ? 'custom minutes (optional)' : 'دقايق مخصصة (اختياري)';
    box.appendChild(mins);
    var rs = document.createElement('input');
    rs.className = 'apin';
    rs.placeholder = pbEn() ? 'reason (optional)' : 'السبب (اختياري)';
    box.appendChild(rs);
    var go = el('button', 'apbtn dan', pbEn() ? 'Apply ban' : 'نفّذ الحظر');
    go.type = 'button';
    go.addEventListener('click', function () {
      var m = Number(mins.value);
      var minutes = (mins.value !== '' && !isNaN(m) && m >= 0) ? m : Number(sel.value);
      apBan(p.id, minutes, rs.value);
    });
    box.appendChild(go);
    return box;
  }

  async function apMembers(roomId) {
    apStat(pbEn() ? 'Loading members…' : 'بنجيب الأعضاء…');
    var r = await sb.from('room_members').select('user_id,role').eq('room_id', roomId);
    AP.members[roomId] = r.error ? [] : (r.data || []);
    apList();
    apStat(r.error ? r.error.message : '', !!r.error);
  }

  async function apKick(roomId, userId) {
    apStat((pbEn() ? 'Kicking ' : 'بشيل ') + apName(userId) + '…');
    var r = await sb.from('room_members').delete().eq('room_id', roomId).eq('user_id', userId).select('user_id');
    if (r.error) { apStat(r.error.message, true); return; }
    if (!r.data || !r.data.length) { apStat(pbEn() ? 'Refused: nothing was deleted' : 'مرفوض: مفيش حاجة اتشالت', true); return; }
    apStat((pbEn() ? 'Kicked ' : 'اتشال ') + apName(userId));
    delete AP.members[roomId];
    try { roomsLoad(); } catch (e) {}
    try { roomPageRender(); } catch (e) {}
    admLoad();
  }

  async function apOwner(roomId, userId) {
    var room = null;
    for (var i = 0; i < AP.rooms.length; i++) if (String(AP.rooms[i].id) === String(roomId)) room = AP.rooms[i];
    var prev = room ? room.owner_id : null;
    apStat(pbEn() ? 'Transferring ownership…' : 'بننقل الملكية…');
    var u = await sb.from('rooms').update({ owner_id: userId }).eq('id', roomId).select('id,owner_id');
    if (u.error) { apStat(u.error.message, true); return; }
    if (!u.data || !u.data.length) { apStat(pbEn() ? 'Refused: room not updated' : 'مرفوض: الغرفة ماتغيرتش', true); return; }
    var m1 = await sb.from('room_members').update({ role: 'owner' }).eq('room_id', roomId).eq('user_id', userId).select('user_id');
    if (!m1.error && (!m1.data || !m1.data.length)) {
      var ins = await sb.from('room_members').insert({ room_id: roomId, user_id: userId, role: 'owner' }).select('user_id');
      if (ins.error) apStat(ins.error.message, true);
    } else if (m1.error) apStat(m1.error.message, true);
    if (prev && String(prev) !== String(userId)) {
      var m2 = await sb.from('room_members').update({ role: 'moderator' }).eq('room_id', roomId).eq('user_id', prev).select('user_id');
      if (m2.error) apStat(m2.error.message, true);
    }
    apStat((pbEn() ? 'Owner is now ' : 'المالك بقى ') + apName(userId));
    delete AP.members[roomId];
    try { roomsLoad(); } catch (e) {}
    try { roomPageRender(); } catch (e) {}
    admLoad();
  }

  async function apHide(userId, hide) {
    apStat(pbEn() ? 'Saving…' : 'بنحفظ…');
    var r = await sb.from('profiles').update({ hidden: hide }).eq('id', userId).select('id,hidden');
    if (r.error) { apStat(r.error.message, true); return; }
    if (!r.data || !r.data.length) { apStat(pbEn() ? 'Refused: profile not updated' : 'مرفوض: البروفايل ماتغيرش', true); return; }
    apStat(hide ? (pbEn() ? 'Hidden' : 'اتخبى') : (pbEn() ? 'Visible again' : 'بقى ظاهر'));
    admLoad();
  }

  async function apBan(userId, minutes, reason) {
    var exp = minutes > 0 ? new Date(Date.now() + minutes * 60000).toISOString() : null;
    apStat(pbEn() ? 'Applying ban…' : 'بننفّذ الحظر…');
    var r = await sb.from('bans')
      .upsert({ user_id: userId, reason: reason || null, severity: 1, expires_at: exp, created_by: state.session.user.id }, { onConflict: 'user_id' })
      .select('user_id,expires_at');
    if (r.error) { apStat(r.error.message, true); return; }
    if (!r.data || !r.data.length) { apStat(pbEn() ? 'Refused: ban not saved' : 'مرفوض: الحظر ماتسجّلش', true); return; }
    apStat((pbEn() ? 'Banned ' : 'اتحظر ') + apName(userId) + (exp ? '' : (pbEn() ? ' permanently' : ' بشكل دائم')));
    delete AP.open['b' + userId];
    admLoad();
  }

  async function apUnban(userId) {
    apStat(pbEn() ? 'Removing ban…' : 'بنشيل الحظر…');
    var r = await sb.from('bans').delete().eq('user_id', userId).select('user_id');
    if (r.error) { apStat(r.error.message, true); return; }
    if (!r.data || !r.data.length) { apStat(pbEn() ? 'Refused: nothing removed' : 'مرفوض: مفيش حاجة اتشالت', true); return; }
    apStat((pbEn() ? 'Unbanned ' : 'اتشال الحظر عن ') + apName(userId));
    admLoad();
  }

  function admBoot() {
    admCss();
    try { admFab(); } catch (e) {}
    ADM.load();
  }

  /* ---------------- boot ---------------- */
  async function boot() {
    wire();
    paint();
    try { profBar(); } catch (e) {}
    try { i18nInit(); } catch (e) {}
    onRoute();
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      setStatus(q('#authStatus'), 'مكتبة الاتصال مش محمّلة. اتأكد من النت وجرّب تحديث الصفحة.', 'no');
      return;
    }
    sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
    });
    try {
      var got = await sb.auth.getSession();
      state.session = (got.data && got.data.session) || null;
    } catch (e) { state.session = null; }
    await loadMe();
    paint();
    try { admBoot(); } catch (e) {}
    try { socialBoot(); } catch (e) {}
    if (returningFromOauth()) {
      try { history.replaceState(null, '', location.pathname + '#/community'); } catch (e) {}
    }
    onRoute();
    if (ROOM.view === 'room' && ROOM.open) setTimeout(function () { rrRolesNow(ROOM.open); }, 400);

    sb.auth.onAuthStateChange(async function (evt, s) {
      state.session = s || null;
      if (!state.session) { state.me = null; }
      else { await loadMe(); }
      paint();
      try { socialPaint(); } catch (e) {}
      if (state.session && returningFromOauth()) {
        try { history.replaceState(null, '', location.pathname + '#/community'); } catch (e) {}
      }
      onRoute();
      if (state.session && ROOM.view === 'room' && ROOM.open) setTimeout(function () { rrRolesNow(ROOM.open); }, 400);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
