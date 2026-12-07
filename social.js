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
        .select('id,email,display_name,is_admin')
        .eq('id', state.session.user.id)
        .maybeSingle();
      if (res.data) { state.me = res.data; return; }
      if (res.error) return;
      var email = state.session.user.email || null;
      var meta = (state.session.user.user_metadata || {});
      var ins = await sb.from('profiles').insert({
        id: state.session.user.id,
        email: email,
        display_name: meta.full_name || meta.name || (email ? email.split('@')[0] : 'مستخدم'),
      }).select('id,email,display_name,is_admin').maybeSingle();
      if (ins.data) state.me = ins.data;
    } catch (e) { /* keep going: chat still works */ }
  }

  function paint() {
    var on = !!state.session;
    var admin = !!(state.me && state.me.is_admin);

    var authCard = q('#authCard');
    if (authCard) authCard.hidden = on;
    var chatBox = q('#chatBox');
    if (chatBox) chatBox.hidden = !on;
    var dmForm = q('#dmForm');
    if (dmForm) dmForm.hidden = !on;
    var dmGate = q('#dmGate');
    if (dmGate) dmGate.hidden = on;

    var btn = q('#authBtn');
    if (btn) btn.textContent = on ? displayName() : 'دخول';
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
  function appendMsg(row, live) {
    var list = q('#chatList');
    if (!list) return;
    if (!row || row.id == null) return;
    var key = 'm' + row.id;
    if (state.seen[key]) return;
    state.seen[key] = 1;
    var empty = list.querySelector('.chatempty');
    if (empty) empty.remove();

    var mine = !!(state.session && row.user_id === state.session.user.id);
    var wrap = el('div', 'msg' + (mine ? ' mine' : ''));
    var who = el('div', 'who');
    who.appendChild(el('b', null, mine ? displayName() : (row.display_name || 'مستخدم')));
    who.appendChild(el('time', null, fmtTime(row.created_at)));
    wrap.appendChild(who);
    wrap.appendChild(el('div', 'txt', row.body));
    list.appendChild(wrap);
    if (live) list.scrollTop = list.scrollHeight;
  }

  async function loadChat() {
    if (!state.session) return;
    var res = await sb.from('chat_messages')
      .select('id,user_id,display_name,body,created_at')
      .order('created_at', { ascending: true })
      .limit(80);
    var list = q('#chatList');
    if (!list) return;
    if (res.error) {
      list.innerHTML = '';
      list.appendChild(el('div', 'chatempty', 'مش قادر يجيب الرسايل دلوقتي. جرّب تحديث الصفحة.'));
      setStatus(q('#chatStatus'), res.error.message, 'no');
      return;
    }
    list.innerHTML = '';
    state.seen = {};
    if (!res.data.length) {
      list.appendChild(el('div', 'chatempty', 'لسه مفيش رسايل. ابدأ انت الكلام.'));
    } else {
      res.data.forEach(function (r) { appendMsg(r, false); });
    }
    list.scrollTop = list.scrollHeight;
    state.chatLoaded = true;
  }

  function subscribeChat() {
    if (state.channel || !state.session) return;
    try {
      state.channel = sb.channel('chat_messages_live')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, function (p) {
          appendMsg(p.new, true);
        })
        .subscribe();
    } catch (e) { /* realtime is a bonus; the send still works */ }
  }

  function unsubscribeChat() {
    if (!state.channel) return;
    try { sb.removeChannel(state.channel); } catch (e) {}
    state.channel = null;
    state.chatLoaded = false;
    state.seen = {};
  }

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
      if (state.session) { loadChat(); subscribeChat(); }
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

    var cf = q('#chatForm');
    if (cf) cf.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var input = q('#chatInput');
      var body = (input.value || '').trim();
      var out = q('#chatStatus');
      if (!body) return;
      if (!state.session) { setStatus(out, 'ادخل الأول عشان تبعت.', 'no'); return; }
      var btn = q('#chatSend');
      btn.disabled = true;
      var res = await sb.from('chat_messages').insert({
        user_id: state.session.user.id,
        display_name: displayName(),
        body: body
      }).select('id,user_id,display_name,body,created_at').maybeSingle();
      btn.disabled = false;
      if (res.error) { setStatus(out, res.error.message, 'no'); return; }
      input.value = '';
      input.style.height = '';
      if (res.data) { appendMsg(res.data, true); }
      setStatus(out, '');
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

    var ci = q('#chatInput');
    if (ci) ci.addEventListener('input', function () {
      ci.style.height = 'auto';
      ci.style.height = Math.min(130, ci.scrollHeight) + 'px';
    });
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

  function socAvatar(url, name, big) {
    var w = el('div', 'av' + (big ? ' big' : ''));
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
      .select('id,display_name,avatar_url,bio,created_at,german_level,native_language,country')
      .order('created_at', { ascending: true })
      .limit(300);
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
    row.appendChild(socAvatar(p.avatar_url, socName(p)));
    var who = el('div', 'who');
    var nm = el('div', 'nm', socName(p));
    nm.style.cursor = 'pointer';
    nm.addEventListener('click', function () { openProfile(p.id); });
    who.appendChild(nm);
    var c = socCounts(p.id);
    var extra = [];
    if (p.german_level) extra.push(p.german_level);
    if (p.native_language) extra.push(p.native_language);
    who.appendChild(el('div', 'mini', c.followers + ' متابع · ' + c.friends + ' صديق' + (extra.length ? ' · ' + extra.join(' · ') : '')));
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
      p = { id: uid, display_name: state.me.display_name, avatar_url: state.me.avatar_url, bio: state.me.bio };
    }
    if (!p) { p = { id: uid, display_name: 'مستخدم', avatar_url: null, bio: null }; }
    box.innerHTML = '';

    var head = el('div', 'phead');
    head.appendChild(socAvatar(p.avatar_url, socName(p), true));
    var hw = el('div');
    hw.appendChild(el('div', 'nm', socName(p)));
    hw.appendChild(el('div', 'bio', p.bio || (isMe ? 'ضيف نبذة عنك.' : '')));
    var chips = [];
    if (p.german_level) chips.push('ألماني ' + p.german_level);
    if (p.native_language) chips.push(p.native_language);
    if (p.country) chips.push(p.country);
    if (chips.length) {
      var cw = el('div', 'pchips');
      chips.forEach(function (t) { cw.appendChild(el('span', 'chip', t)); });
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

    wrap.appendChild(el('label', null, 'مستواك في الألماني'));
    var ls = document.createElement('select');
    ls.id = 'profLevel';
    ls.appendChild(new Option('اختار المستوى', ''));
    LEVELS.forEach(function (lv) {
      var o = new Option(lv, lv);
      if ((p.german_level || '') === lv) o.selected = true;
      ls.appendChild(o);
    });
    wrap.appendChild(ls);

    wrap.appendChild(el('label', null, 'لغتك الأم'));
    var gs = document.createElement('select');
    gs.id = 'profLang';
    gs.appendChild(new Option('اختار اللغة', ''));
    LANGS.forEach(function (lg) {
      var o = new Option(lg, lg);
      if ((p.native_language || '') === lg) o.selected = true;
      gs.appendChild(o);
    });
    wrap.appendChild(gs);

    wrap.appendChild(el('label', null, 'بلدك'));
    var ci = document.createElement('input');
    ci.type = 'text';
    ci.id = 'profCountry';
    ci.maxLength = 40;
    ci.value = p.country || '';
    wrap.appendChild(ci);

    var row = el('div');
    row.style.display = 'flex';
    row.style.gap = '8px';
    var save = el('button', 'btn primary', 'احفظ');
    save.type = 'button';
    save.addEventListener('click', async function () {
      save.disabled = true;
      var r = await saveProfile(ni.value, bi.value, ls.value, gs.value, ci.value);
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

  async function saveProfile(name, bio, level, lang, country) {
    var uid = state.session.user.id;
    var patch = {
      display_name: (name || '').trim() || null,
      bio: (bio || '').trim() || null,
      german_level: (level || '').trim() || null,
      native_language: (lang || '').trim() || null,
      country: (country || '').trim() || null
    };
    var r = await sb.from('profiles').update(patch).eq('id', uid);
    if (r.error) return { error: r.error.message };
    if (state.me) {
      state.me.display_name = patch.display_name;
      state.me.bio = patch.bio;
      state.me.german_level = patch.german_level;
      state.me.native_language = patch.native_language;
      state.me.country = patch.country;
    }
    return {};
  }

  function socialBoot() {
    socCss();
    ensureModal();
    mountPeopleCard();
    if (state.session) refreshPeople(); else renderPeople();
  }

  function socialPaint() {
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
      '.ppane{flex:1;min-height:0;display:none;flex-direction:column;padding:10px 12px 12px}',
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
      '.dmcompose{display:flex;gap:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.08)}',
      '.dmcompose textarea{flex:1;font:inherit;font-size:14px;padding:10px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:#fff;resize:none;max-height:110px}',
      '.dmcompose button{font:inherit;font-weight:700;padding:0 16px;border-radius:12px;border:none;background:var(--accent,#ff6a1a);color:#1a0d05;cursor:pointer}',
      '#paneGlobal #chatBox{border:none;background:transparent;padding:0;height:100%;display:flex;flex-direction:column;min-height:0}',
      '#paneGlobal #chatBox[hidden]{display:none}',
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
      '.rform .row2{display:flex;gap:8px}',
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
    var t1 = el('button', 'ptab', 'الشات العام'); t1.type = 'button'; t1.id = 'tabGlobal';
    var t2 = el('button', 'ptab', 'الرسايل'); t2.type = 'button'; t2.id = 'tabDMs';
    var t3 = el('button', 'ptab', 'الغرف'); t3.type = 'button'; t3.id = 'tabRooms';
    tabs.appendChild(t1); tabs.appendChild(t2); tabs.appendChild(t3);
    var panes = el('div', 'ppanes');
    var p1 = el('div', 'ppane'); p1.id = 'paneGlobal';
    var p2 = el('div', 'ppane'); p2.id = 'paneDMs';
    var p3 = el('div', 'ppane'); p3.id = 'paneRooms';
    panes.appendChild(p1); panes.appendChild(p2); panes.appendChild(p3);
    sheet.appendChild(tabs); sheet.appendChild(panes);
    wrap.appendChild(bg); wrap.appendChild(sheet);
    document.body.appendChild(wrap);

    var chat = document.getElementById('chatBox');
    if (chat) p1.appendChild(chat);
    var note = el('div', 'pnote');
    note.id = 'globalNote';
    note.textContent = 'ادخل بحسابك عشان تشارك في الشات العام.';
    p1.appendChild(note);

    bg.addEventListener('click', panelClose);
    fab.addEventListener('click', function () { panelOpen('global'); });
    t1.addEventListener('click', function () { panelTab('global'); });
    t2.addEventListener('click', function () { panelTab('dms'); });
    t3.addEventListener('click', function () { panelClose(); location.hash = '#/rooms'; });
  }

  function panelTab(which) {
    var map = { global: ['tabGlobal', 'paneGlobal'], dms: ['tabDMs', 'paneDMs'] };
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
    panelTab(which || 'global');
    panelSync();
  }

  function panelClose() {
    var w = document.getElementById('circlePanel');
    if (w) w.hidden = true;
  }

  function panelSync() {
    var note = document.getElementById('globalNote');
    var chat = document.getElementById('chatBox');
    if (note) note.hidden = !!state.session;
    if (chat && state.session) chat.hidden = false;
  }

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
      var res = await sb.from('direct_messages').insert({ sender_id: uid, recipient_id: DM.with, body: body });
      DM.busy = false; send.disabled = false;
      if (res.error) { alert(res.error.message); return; }
      ta.value = '';
      await dmLoad();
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
  var ROOM = { list: [], mine: {}, members: {}, open: null, msgs: [], names: {}, pending: {}, chan: null, busy: false, form: false, page: false, lang: null, chipsAll: false, onlyFree: false, sortNew: true, menu: null, enteredAt: 0, loaded: false, openRoom: null, hb: null, hbAt: 0, pres: null };
  var RLEVELS = [['any', 'الكل'], ['beginner', 'مبتدئ'], ['intermediate', 'متوسط'], ['advanced', 'متقدم']];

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
      .upsert({ room_id: rid, user_id: uid, last_seen: new Date().toISOString() }, { onConflict: 'room_id,user_id' })
      .then(function (r) {
        if (r && r.error && /duplicate|conflict/i.test(r.error.message || '')) {
          sb.from('room_members').update({ last_seen: new Date().toISOString() }).eq('room_id', rid).eq('user_id', uid).then(function () {});
        }
      });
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
      fetch(url, { method: 'DELETE', keepalive: true, headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + tok, Prefer: 'return=minimal' } });
    } catch (e) {}
  }

  async function roomsMembers() {
    ROOM.members = {};
    var ids = ROOM.list.map(function (x) { return x.id; });
    if (!ids.length) return;
    var mm = await sb.from('room_members').select('room_id,user_id,last_seen').in('room_id', ids);
    var uids = {};
    var cutoff = Date.now() - PRESENCE_MS;
    ((mm.data) || []).forEach(function (x) {
      if (Date.parse(x.last_seen || 0) < cutoff) return;
      if (!ROOM.members[x.room_id]) ROOM.members[x.room_id] = [];
      ROOM.members[x.room_id].push({ user_id: x.user_id });
      uids[x.user_id] = 1;
    });
    var uk = Object.keys(uids);
    if (!uk.length) return;
    var byId = {}, fol = {};
    var pp = await sb.from('profiles_public').select('id,display_name,avatar_url').in('id', uk);
    ((pp.data) || []).forEach(function (p) { byId[p.id] = p; });
    var st = await sb.from('profile_stats').select('id,followers').in('id', uk);
    ((st.data) || []).forEach(function (x) { fol[x.id] = x.followers; });
    Object.keys(ROOM.members).forEach(function (rid) {
      ROOM.members[rid] = ROOM.members[rid].map(function (mm2) {
        var p = byId[mm2.user_id] || {};
        return { user_id: mm2.user_id, display_name: p.display_name || 'عضو', avatar_url: p.avatar_url || null, followers: fol[mm2.user_id] || 0 };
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
    var m = await sb.from('room_members').select('room_id').eq('user_id', uid);
    ROOM.mine = {};
    ((m.data) || []).forEach(function (x) { ROOM.mine[x.room_id] = true; });
    await roomsMembers();
    roomsRender();
  }

  function roomForm() {
    var f = el('div', 'rform');
    f.id = 'roomForm';
    f.appendChild(el('label', null, 'اسم الغرفة'));
    var ti = document.createElement('input');
    ti.type = 'text'; ti.id = 'roomTitle'; ti.maxLength = 60; ti.placeholder = 'مثال: نتكلم ألماني A2';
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
    lg.value = 'Deutsch';
    c2.appendChild(lg);
    c3.appendChild(el('label', null, 'المستوى'));
    var lv = document.createElement('select'); lv.id = 'roomLevel';
    RLEVELS.forEach(function (x) { lv.appendChild(new Option(x[1], x[0])); });
    c3.appendChild(lv);
    row.appendChild(c1); row.appendChild(c2); row.appendChild(c3);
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
      var res = await roomCreate(ti.value, lg.value, lv.value, cp.value, kd.value);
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
      if (ROOM.lang && (r.language || 'أخرى') !== ROOM.lang) return false;
      if (ROOM.onlyFree && (r.members || 0) >= r.capacity) return false;
      return true;
    });
    if (!ROOM.sortNew) {
      list = list.slice().sort(function (a, b) {
        var la = a.language || '', lb = b.language || '';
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

  function roomCard(r) {
    var card = el('div', 'rcard');
    card.setAttribute('data-room', String(r.id));
    var top = el('div', 'rctop');
    var lang = el('div', 'rclang');
    lang.appendChild(el('span', 'rclangname', r.language || 'أخرى'));
    lang.appendChild(el('span', 'rclevel', roomLevelLabel(r.level)));
    if (r.kind === 'voice') lang.appendChild(el('span', 'rckind', '🎙'));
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
    card.appendChild(el('div', 'rctitle', r.title));

    var people = el('div', 'rcpeople');
    var mem = (ROOM.members[r.id] || []).slice(0, 8);
    mem.forEach(function (m) {
      var t = el('div', 'rcp');
      t.title = m.display_name || '';
      t.appendChild(socAvatar(m.avatar_url, m.display_name));
      t.appendChild(el('div', 'rcpc', String(m.followers || 0)));
      people.appendChild(t);
    });
    var free = Math.max(0, (r.capacity || 0) - (r.members || 0));
    var slots = Math.min(free, 3, Math.max(0, 8 - mem.length));
    for (var i = 0; i < slots; i++) {
      var e2 = el('div', 'rcp empty');
      e2.appendChild(el('div', 'rcpe'));
      people.appendChild(e2);
    }
    card.appendChild(people);

    if (!(r.members || 0) && !r.keep_alive) {
      card.appendChild(el('div', 'rcempty', r.empty_since ? roomGoneLabel(r.empty_since) : 'فاضية'));
    }

    var full = (r.members || 0) >= r.capacity;
    if (full && !ROOM.mine[r.id]) {
      card.appendChild(el('div', 'rcfull', 'الغرفة مليانة'));
    } else {
      var jb = el('button', 'rcjoin', ROOM.mine[r.id] ? 'ادخل الغرفة' : 'انضم واتكلم');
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
      .subscribe();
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
    var t = el('div', 'nm', room ? room.title : 'غرفة');
    head.appendChild(t);
    var lv = el('button', 'btn-s', 'خروج');
    lv.type = 'button';
    lv.id = 'roomLeave';
    lv.addEventListener('click', async function () {
      lv.disabled = true;
      await vStop();
      await sb.from('room_members').delete().eq('room_id', ROOM.open).eq('user_id', uid);
      ROOM.open = null; ROOM.msgs = []; roomUnsubscribe(); roomsLoad();
    });
    head.appendChild(lv);
    box.appendChild(head);
    if (room) box.appendChild(el('div', 'rmeta', [(room.kind === 'voice' ? 'صوتية' : 'نصية'), room.language, roomLevelLabel(room.level), room.members + '/' + room.capacity].join(' · ')));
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
    if (r.error) return { error: r.error.message };
    var row = r.data && r.data[0];
    if (row) {
      var seen = false;
      for (var i = 0; i < ROOM.msgs.length; i++) if (ROOM.msgs[i].id === row.id) seen = true;
      if (!seen) { ROOM.msgs.push(row); roomsRender(); }
    }
    return {};
  }

  async function roomCreate(title, lang, level, cap, kind) {
    if (!state.session) return { error: 'ادخل بحسابك الأول' };
    var uid = state.session.user.id;
    var tt = (title || '').trim();
    if (tt.length < 2) return { error: 'اكتب اسم للغرفة (حرفين على الأقل).' };
    var r = await sb.from('rooms')
      .insert({ owner_id: uid, title: tt, language: lang, level: level, capacity: Number(cap), kind: kind === 'voice' ? 'voice' : 'text' })
      .select('id');
    if (r.error) return { error: r.error.message };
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
    var rid = V.room;
    var gen = (V.gen = (V.gen || 0) + 1);
    V.needAllow = false;
    V.err = '';
    var got = null;
    try {
      got = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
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
  var RR = { vidFor: null, clock: null };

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
    var sh = el('button', 'rrbtn');
    sh.type = 'button'; sh.id = 'rrShare'; sh.title = 'مشاركة الشاشة';
    sh.innerHTML = rrIcon('share');
    sh.addEventListener('click', function () { vToggleShare(); });
    var lv = el('button', 'rrbtn leave');
    lv.type = 'button'; lv.id = 'rrLeave'; lv.title = 'خروج';
    lv.innerHTML = rrIcon('leave');
    lv.addEventListener('click', function () { lv.disabled = true; roomPageLeave(); });
    bar.appendChild(mic); bar.appendChild(cam); bar.appendChild(sh); bar.appendChild(lv);

    var meta = el('div', 'rrmeta');
    var nm = el('div', 'rrname'); nm.id = 'rrName'; meta.appendChild(nm);
    var sub = el('div', 'rrmsub'); sub.id = 'rrSub'; meta.appendChild(sub);
    bar.appendChild(meta);

    var tm = el('div', 'rrtimer', '00:00');
    tm.id = 'rrTimer';
    bar.appendChild(tm);
    box.appendChild(bar);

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
    box.appendChild(stage);

    var tiles = el('div', 'rrtiles');
    tiles.id = 'rrTiles';
    box.appendChild(tiles);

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
    box.appendChild(chat);
    return box;
  }

  function rrProfile(id) {
    if (!id) return {};
    var p = roomWho(id);
    if (p) return p;
    if (state.session && id === state.session.user.id) {
      return { id: id, display_name: displayName(), avatar_url: state.me && state.me.avatar_url };
    }
    return {};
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
    if (nm) nm.textContent = room ? room.title : 'غرفة';
    var sub = document.getElementById('rrSub');
    var liveN = room ? (ROOM.members[room.id] || []).length : 0;
    if (sub) sub.textContent = room ? [voice ? 'صوتية' : 'نصية', room.language || '', roomLevelLabel(room.level), liveN + '/' + (room.capacity || 0)].filter(Boolean).join(' · ') : '';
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
    (V.peers || []).forEach(function (p) { if (p.user_id !== me) ids.push(p.user_id); });
    if (!voice && room && ROOM.members[room.id]) {
      ids = ROOM.members[room.id].map(function (m) { return m.id; });
    }
    var active = null;
    for (var k = 0; k < ids.length; k++) if (V.speak[ids[k]]) { active = ids[k]; break; }
    if (!active) active = me || (ids[0] || null);

    var p = rrProfile(active);
    var isMeActive = active && me && active === me;
    var label = isMeActive ? 'انت' : (p.display_name || 'عضو');
    var big = document.getElementById('rrBig');
    if (big) {
      var isScreen = (isMeActive && V.shareOn) || (!isMeActive && V.vkind[active] === 'screen');
      big.className = 'rrbig' + (isScreen ? ' wide' : '') + (active && V.speak[active] ? ' speak' : '');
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
        if (RR.vidFor !== active) { try { v.srcObject = stream; } catch (e) {} RR.vidFor = active; }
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
      if (!voice) act.appendChild(el('div', 'pnote', 'دي غرفة نصية: الكلام بالكتابة في الشات تحت. الصوت والكاميرا في الغرف الصوتية.'));
      if (V.camErr) act.appendChild(el('div', 'verr', V.camErr));
    }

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
          t.appendChild(socAvatar(prof.avatar_url, isMe ? (displayName() || 'انت') : prof.display_name));
        }
        t.appendChild(el('div', 'rrtname', isMe ? 'انت' : (prof.display_name || 'عضو')));
        var stt = '';
        if (voice) {
          if (isMe ? V.muted : !!(row && row.muted)) stt = 'المايك مكتوم';
          else stt = { connected: 'متصل', connecting: 'بيتصل…', failed: 'مش قادر يتصل', 'no-mic': 'من غير مايك' }[vState(id, isMe, row)] || '';
        } else {
          stt = 'في الغرفة';
        }
        t.appendChild(el('div', 'rrtst', stt));
        tiles.appendChild(t);
      });
    }

    var cm = document.getElementById('rrChatMsgs');
    if (cm) {
      var have = Number(cm.getAttribute('data-count') || '0');
      if (ROOM.msgs.length < have) { cm.innerHTML = ''; have = 0; }
      for (var j = have; j < ROOM.msgs.length; j++) {
        var m = ROOM.msgs[j];
        var b = el('div', 'dmb ' + (m.user_id === me ? 'me' : 'them'));
        if (m.user_id !== me) b.appendChild(el('div', 'rmeta', (roomWho(m.user_id) || {}).display_name || 'عضو'));
        b.appendChild(document.createTextNode(m.body));
        b.appendChild(el('time', null, fmtTime(m.created_at)));
        cm.appendChild(b);
      }
      if (!ROOM.msgs.length && !cm.querySelector('.pnote')) cm.appendChild(roomNote('لسه مفيش كلام. ابدأ انت.'));
      cm.setAttribute('data-count', String(ROOM.msgs.length));
      cm.scrollTop = cm.scrollHeight;
    }
  }

  function vMediaState() {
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

  async function vToggleCam() {
    if (!V.room) return;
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
    vMaybeStart();
    roomPageRender();
  }

  async function roomPageLeave() {
    var id = ROOM.open;
    rrStopClock();
    roomHeartbeatStop();
    await vStop();
    if (id && state.session) {
      try { await sb.from('room_members').delete().eq('room_id', id).eq('user_id', state.session.user.id); } catch (e) {}
    }
    ROOM.open = null; ROOM.msgs = []; ROOM.view = 'grid'; ROOM.menu = null; ROOM.enteredAt = 0;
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
    window.addEventListener('pagehide', function () { roomHeartbeatStop(); roomLeaveBeacon(); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && ROOM.open && ROOM.view === 'room') { roomTouch(); }
    });
  }

  function roomRoute() {
    roomsMount();
    roomPageMount();
    roomPageUnloadWire();
    var r = routeName();
    var isRoom = r.indexOf('room/') === 0;
    var pg = document.getElementById('pageRoom');
    if (pg) pg.classList.toggle('on', isRoom);
    if (!isRoom) {
      if (ROOM.view === 'room') { ROOM.view = 'grid'; ROOM.open = null; }
      return;
    }
    var others = document.querySelectorAll('.page[data-route]');
    for (var i = 0; i < others.length; i++) {
      if (others[i].id !== 'pageRoom') others[i].classList.remove('on');
    }
    var fab = document.getElementById('circleBtn');
    if (fab) fab.style.display = 'none';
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
      '.rgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(228px,1fr));gap:12px}',
      '.rcard{position:relative;display:flex;flex-direction:column;gap:8px;padding:12px;border-radius:16px;background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.08)}',
      '.rctop{display:flex;align-items:center;gap:6px}',
      '.rclang{flex:1;display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:#fff;min-width:0}',
      '.rclangname{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.rclevel{font-size:11px;font-weight:400;color:#ffb083;background:rgba(255,106,26,.14);border:1px solid rgba(255,106,26,.25);border-radius:999px;padding:2px 7px;white-space:nowrap}',
      '.rckind{font-size:12px}',
      '.rcgear{font:inherit;font-size:14px;line-height:1;background:transparent;border:none;color:#9a9a9a;cursor:pointer;padding:2px 4px}',
      '.rctitle{font-size:14px;color:#f2ece6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.rcpeople{display:flex;flex-wrap:wrap;gap:8px;min-height:58px;align-content:flex-start}',
      '.rcp{display:flex;flex-direction:column;align-items:center;gap:2px;width:46px}',
      '.rcp .av{width:40px;height:40px;font-size:15px}',
      '.rcpc{font-size:10px;color:#9a9a9a}',
      '.rcpe{width:40px;height:40px;border-radius:50%;border:1px dashed rgba(255,255,255,.18)}',
      '.rcjoin{margin-top:auto;font:inherit;font-weight:700;font-size:13px;padding:9px;border-radius:12px;border:1px solid rgba(34,197,94,.4);background:rgba(34,197,94,.16);color:#7ee2a8;cursor:pointer}',
      '.rcfull{margin-top:auto;text-align:center;font-size:12px;padding:9px;border-radius:12px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.03);color:#8a8a8a}',
      '.rcmenu{position:absolute;top:34px;left:10px;z-index:3;display:flex;gap:6px;padding:6px;border-radius:12px;background:#201a16;border:1px solid rgba(255,255,255,.12)}',
      '.rrwrap{display:flex;flex-direction:column;gap:14px;padding:14px 16px 30px;min-height:calc(100vh - 150px)}',
      '.rrbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.09);border-radius:18px;padding:8px 10px}',
      '.rrbtn{width:46px;height:46px;border-radius:14px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#e8e0d8;display:flex;align-items:center;justify-content:center;cursor:pointer}',
      '.rrbtn:hover{border-color:rgba(255,255,255,.28)}',
      '.rrbtn.on{background:rgba(255,106,26,.18);border-color:rgba(255,106,26,.55);color:#ffb083}',
      '.rrbtn.off{background:rgba(239,68,68,.18);border-color:rgba(239,68,68,.5);color:#ffb4b4}',
      '.rrbtn.leave{background:#e2453a;border-color:transparent;color:#fff}',
      '.rrmeta{margin-inline-start:auto;text-align:end;min-width:0}',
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
      '.rcempty{font-size:11px;color:#8d8d8d;margin:6px 0 2px}',
      '.rractions{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}',
      '.rrtiles{display:flex;gap:10px;overflow-x:auto;padding:2px 0 6px;justify-content:center}',
      '.rrtile{flex:0 0 106px;display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 8px;border-radius:16px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}',
      '.rrtile.speak{border-color:rgba(34,197,94,.55);background:rgba(34,197,94,.1);box-shadow:0 0 0 2px rgba(34,197,94,.16)}',
      '.rrtile .av{width:52px;height:52px;font-size:20px}',
      '.rrtvid{width:56px;height:56px;border-radius:50%;object-fit:cover;background:#000;display:block}',
      '.rrtname{font-size:12px;color:#f2ece6;max-width:92px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.rrtst{font-size:10px;color:#9a9a9a;text-align:center}',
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
    if (fab) fab.style.display = on ? 'none' : '';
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
    if (on) { panelCss(); roomsLoad(); }
    else if (V.room && routeName().indexOf('room/') !== 0) { vStop(); }
  }

  /* ---------------- boot ---------------- */
  async function boot() {
    wire();
    paint();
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
    try { socialBoot(); } catch (e) {}
    if (returningFromOauth()) {
      try { history.replaceState(null, '', location.pathname + '#/community'); } catch (e) {}
    }
    onRoute();

    sb.auth.onAuthStateChange(async function (evt, s) {
      state.session = s || null;
      if (!state.session) { unsubscribeChat(); state.me = null; }
      else { await loadMe(); subscribeChat(); }
      paint();
      try { socialPaint(); } catch (e) {}
      if (state.session && returningFromOauth()) {
        try { history.replaceState(null, '', location.pathname + '#/community'); } catch (e) {}
      }
      onRoute();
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
        .select('id,email,display_name,is_admin')
        .eq('id', state.session.user.id)
        .maybeSingle();
      if (res.data) { state.me = res.data; return; }
      if (res.error) return;
      var email = state.session.user.email || null;
      var meta = (state.session.user.user_metadata || {});
      var ins = await sb.from('profiles').insert({
        id: state.session.user.id,
        email: email,
        display_name: meta.full_name || meta.name || (email ? email.split('@')[0] : 'مستخدم'),
      }).select('id,email,display_name,is_admin').maybeSingle();
      if (ins.data) state.me = ins.data;
    } catch (e) { /* keep going: chat still works */ }
  }

  function paint() {
    var on = !!state.session;
    var admin = !!(state.me && state.me.is_admin);

    var authCard = q('#authCard');
    if (authCard) authCard.hidden = on;
    var chatBox = q('#chatBox');
    if (chatBox) chatBox.hidden = !on;
    var dmForm = q('#dmForm');
    if (dmForm) dmForm.hidden = !on;
    var dmGate = q('#dmGate');
    if (dmGate) dmGate.hidden = on;

    var btn = q('#authBtn');
    if (btn) btn.textContent = on ? displayName() : 'دخول';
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
  function appendMsg(row, live) {
    var list = q('#chatList');
    if (!list) return;
    if (!row || row.id == null) return;
    var key = 'm' + row.id;
    if (state.seen[key]) return;
    state.seen[key] = 1;
    var empty = list.querySelector('.chatempty');
    if (empty) empty.remove();

    var mine = !!(state.session && row.user_id === state.session.user.id);
    var wrap = el('div', 'msg' + (mine ? ' mine' : ''));
    var who = el('div', 'who');
    who.appendChild(el('b', null, mine ? displayName() : (row.display_name || 'مستخدم')));
    who.appendChild(el('time', null, fmtTime(row.created_at)));
    wrap.appendChild(who);
    wrap.appendChild(el('div', 'txt', row.body));
    list.appendChild(wrap);
    if (live) list.scrollTop = list.scrollHeight;
  }

  async function loadChat() {
    if (!state.session) return;
    var res = await sb.from('chat_messages')
      .select('id,user_id,display_name,body,created_at')
      .order('created_at', { ascending: true })
      .limit(80);
    var list = q('#chatList');
    if (!list) return;
    if (res.error) {
      list.innerHTML = '';
      list.appendChild(el('div', 'chatempty', 'مش قادر يجيب الرسايل دلوقتي. جرّب تحديث الصفحة.'));
      setStatus(q('#chatStatus'), res.error.message, 'no');
      return;
    }
    list.innerHTML = '';
    state.seen = {};
    if (!res.data.length) {
      list.appendChild(el('div', 'chatempty', 'لسه مفيش رسايل. ابدأ انت الكلام.'));
    } else {
      res.data.forEach(function (r) { appendMsg(r, false); });
    }
    list.scrollTop = list.scrollHeight;
    state.chatLoaded = true;
  }

  function subscribeChat() {
    if (state.channel || !state.session) return;
    try {
      state.channel = sb.channel('chat_messages_live')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'chat_messages' }, function (p) {
          appendMsg(p.new, true);
        })
        .subscribe();
    } catch (e) { /* realtime is a bonus; the send still works */ }
  }

  function unsubscribeChat() {
    if (!state.channel) return;
    try { sb.removeChannel(state.channel); } catch (e) {}
    state.channel = null;
    state.chatLoaded = false;
    state.seen = {};
  }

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
      if (state.session) { loadChat(); subscribeChat(); }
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

    var cf = q('#chatForm');
    if (cf) cf.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var input = q('#chatInput');
      var body = (input.value || '').trim();
      var out = q('#chatStatus');
      if (!body) return;
      if (!state.session) { setStatus(out, 'ادخل الأول عشان تبعت.', 'no'); return; }
      var btn = q('#chatSend');
      btn.disabled = true;
      var res = await sb.from('chat_messages').insert({
        user_id: state.session.user.id,
        display_name: displayName(),
        body: body
      }).select('id,user_id,display_name,body,created_at').maybeSingle();
      btn.disabled = false;
      if (res.error) { setStatus(out, res.error.message, 'no'); return; }
      input.value = '';
      input.style.height = '';
      if (res.data) { appendMsg(res.data, true); }
      setStatus(out, '');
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

    var ci = q('#chatInput');
    if (ci) ci.addEventListener('input', function () {
      ci.style.height = 'auto';
      ci.style.height = Math.min(130, ci.scrollHeight) + 'px';
    });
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

  function socAvatar(url, name, big) {
    var w = el('div', 'av' + (big ? ' big' : ''));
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
      .select('id,display_name,avatar_url,bio,created_at,german_level,native_language,country')
      .order('created_at', { ascending: true })
      .limit(300);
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
    row.appendChild(socAvatar(p.avatar_url, socName(p)));
    var who = el('div', 'who');
    var nm = el('div', 'nm', socName(p));
    nm.style.cursor = 'pointer';
    nm.addEventListener('click', function () { openProfile(p.id); });
    who.appendChild(nm);
    var c = socCounts(p.id);
    var extra = [];
    if (p.german_level) extra.push(p.german_level);
    if (p.native_language) extra.push(p.native_language);
    who.appendChild(el('div', 'mini', c.followers + ' متابع · ' + c.friends + ' صديق' + (extra.length ? ' · ' + extra.join(' · ') : '')));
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
      p = { id: uid, display_name: state.me.display_name, avatar_url: state.me.avatar_url, bio: state.me.bio };
    }
    if (!p) { p = { id: uid, display_name: 'مستخدم', avatar_url: null, bio: null }; }
    box.innerHTML = '';

    var head = el('div', 'phead');
    head.appendChild(socAvatar(p.avatar_url, socName(p), true));
    var hw = el('div');
    hw.appendChild(el('div', 'nm', socName(p)));
    hw.appendChild(el('div', 'bio', p.bio || (isMe ? 'ضيف نبذة عنك.' : '')));
    var chips = [];
    if (p.german_level) chips.push('ألماني ' + p.german_level);
    if (p.native_language) chips.push(p.native_language);
    if (p.country) chips.push(p.country);
    if (chips.length) {
      var cw = el('div', 'pchips');
      chips.forEach(function (t) { cw.appendChild(el('span', 'chip', t)); });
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

    wrap.appendChild(el('label', null, 'مستواك في الألماني'));
    var ls = document.createElement('select');
    ls.id = 'profLevel';
    ls.appendChild(new Option('اختار المستوى', ''));
    LEVELS.forEach(function (lv) {
      var o = new Option(lv, lv);
      if ((p.german_level || '') === lv) o.selected = true;
      ls.appendChild(o);
    });
    wrap.appendChild(ls);

    wrap.appendChild(el('label', null, 'لغتك الأم'));
    var gs = document.createElement('select');
    gs.id = 'profLang';
    gs.appendChild(new Option('اختار اللغة', ''));
    LANGS.forEach(function (lg) {
      var o = new Option(lg, lg);
      if ((p.native_language || '') === lg) o.selected = true;
      gs.appendChild(o);
    });
    wrap.appendChild(gs);

    wrap.appendChild(el('label', null, 'بلدك'));
    var ci = document.createElement('input');
    ci.type = 'text';
    ci.id = 'profCountry';
    ci.maxLength = 40;
    ci.value = p.country || '';
    wrap.appendChild(ci);

    var row = el('div');
    row.style.display = 'flex';
    row.style.gap = '8px';
    var save = el('button', 'btn primary', 'احفظ');
    save.type = 'button';
    save.addEventListener('click', async function () {
      save.disabled = true;
      var r = await saveProfile(ni.value, bi.value, ls.value, gs.value, ci.value);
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

  async function saveProfile(name, bio, level, lang, country) {
    var uid = state.session.user.id;
    var patch = {
      display_name: (name || '').trim() || null,
      bio: (bio || '').trim() || null,
      german_level: (level || '').trim() || null,
      native_language: (lang || '').trim() || null,
      country: (country || '').trim() || null
    };
    var r = await sb.from('profiles').update(patch).eq('id', uid);
    if (r.error) return { error: r.error.message };
    if (state.me) {
      state.me.display_name = patch.display_name;
      state.me.bio = patch.bio;
      state.me.german_level = patch.german_level;
      state.me.native_language = patch.native_language;
      state.me.country = patch.country;
    }
    return {};
  }

  function socialBoot() {
    socCss();
    ensureModal();
    mountPeopleCard();
    if (state.session) refreshPeople(); else renderPeople();
  }

  function socialPaint() {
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
      '.ppane{flex:1;min-height:0;display:none;flex-direction:column;padding:10px 12px 12px}',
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
      '.dmcompose{display:flex;gap:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.08)}',
      '.dmcompose textarea{flex:1;font:inherit;font-size:14px;padding:10px;border-radius:12px;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.12);color:#fff;resize:none;max-height:110px}',
      '.dmcompose button{font:inherit;font-weight:700;padding:0 16px;border-radius:12px;border:none;background:var(--accent,#ff6a1a);color:#1a0d05;cursor:pointer}',
      '#paneGlobal #chatBox{border:none;background:transparent;padding:0;height:100%;display:flex;flex-direction:column;min-height:0}',
      '#paneGlobal #chatBox[hidden]{display:none}',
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
      '.rform .row2{display:flex;gap:8px}',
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
    var t1 = el('button', 'ptab', 'الشات العام'); t1.type = 'button'; t1.id = 'tabGlobal';
    var t2 = el('button', 'ptab', 'الرسايل'); t2.type = 'button'; t2.id = 'tabDMs';
    var t3 = el('button', 'ptab', 'الغرف'); t3.type = 'button'; t3.id = 'tabRooms';
    tabs.appendChild(t1); tabs.appendChild(t2); tabs.appendChild(t3);
    var panes = el('div', 'ppanes');
    var p1 = el('div', 'ppane'); p1.id = 'paneGlobal';
    var p2 = el('div', 'ppane'); p2.id = 'paneDMs';
    var p3 = el('div', 'ppane'); p3.id = 'paneRooms';
    panes.appendChild(p1); panes.appendChild(p2); panes.appendChild(p3);
    sheet.appendChild(tabs); sheet.appendChild(panes);
    wrap.appendChild(bg); wrap.appendChild(sheet);
    document.body.appendChild(wrap);

    var chat = document.getElementById('chatBox');
    if (chat) p1.appendChild(chat);
    var note = el('div', 'pnote');
    note.id = 'globalNote';
    note.textContent = 'ادخل بحسابك عشان تشارك في الشات العام.';
    p1.appendChild(note);

    bg.addEventListener('click', panelClose);
    fab.addEventListener('click', function () { panelOpen('global'); });
    t1.addEventListener('click', function () { panelTab('global'); });
    t2.addEventListener('click', function () { panelTab('dms'); });
    t3.addEventListener('click', function () { panelClose(); location.hash = '#/rooms'; });
  }

  function panelTab(which) {
    var map = { global: ['tabGlobal', 'paneGlobal'], dms: ['tabDMs', 'paneDMs'] };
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
    panelTab(which || 'global');
    panelSync();
  }

  function panelClose() {
    var w = document.getElementById('circlePanel');
    if (w) w.hidden = true;
  }

  function panelSync() {
    var note = document.getElementById('globalNote');
    var chat = document.getElementById('chatBox');
    if (note) note.hidden = !!state.session;
    if (chat && state.session) chat.hidden = false;
  }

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
      var res = await sb.from('direct_messages').insert({ sender_id: uid, recipient_id: DM.with, body: body });
      DM.busy = false; send.disabled = false;
      if (res.error) { alert(res.error.message); return; }
      ta.value = '';
      await dmLoad();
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
  var ROOM = { list: [], mine: {}, members: {}, open: null, msgs: [], names: {}, pending: {}, chan: null, busy: false, form: false, page: false, lang: null, chipsAll: false, onlyFree: false, sortNew: true, menu: null };
  var RLEVELS = [['any', 'الكل'], ['beginner', 'مبتدئ'], ['intermediate', 'متوسط'], ['advanced', 'متقدم']];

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

  async function roomsMembers() {
    ROOM.members = {};
    var ids = ROOM.list.map(function (x) { return x.id; });
    if (!ids.length) return;
    var mm = await sb.from('room_members').select('room_id,user_id').in('room_id', ids);
    var uids = {};
    ((mm.data) || []).forEach(function (x) {
      if (!ROOM.members[x.room_id]) ROOM.members[x.room_id] = [];
      ROOM.members[x.room_id].push({ user_id: x.user_id });
      uids[x.user_id] = 1;
    });
    var uk = Object.keys(uids);
    if (!uk.length) return;
    var byId = {}, fol = {};
    var pp = await sb.from('profiles_public').select('id,display_name,avatar_url').in('id', uk);
    ((pp.data) || []).forEach(function (p) { byId[p.id] = p; });
    var st = await sb.from('profile_stats').select('id,followers').in('id', uk);
    ((st.data) || []).forEach(function (x) { fol[x.id] = x.followers; });
    Object.keys(ROOM.members).forEach(function (rid) {
      ROOM.members[rid] = ROOM.members[rid].map(function (mm2) {
        var p = byId[mm2.user_id] || {};
        return { user_id: mm2.user_id, display_name: p.display_name || 'عضو', avatar_url: p.avatar_url || null, followers: fol[mm2.user_id] || 0 };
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
    var m = await sb.from('room_members').select('room_id').eq('user_id', uid);
    ROOM.mine = {};
    ((m.data) || []).forEach(function (x) { ROOM.mine[x.room_id] = true; });
    await roomsMembers();
    roomsRender();
  }

  function roomForm() {
    var f = el('div', 'rform');
    f.id = 'roomForm';
    f.appendChild(el('label', null, 'اسم الغرفة'));
    var ti = document.createElement('input');
    ti.type = 'text'; ti.id = 'roomTitle'; ti.maxLength = 60; ti.placeholder = 'مثال: نتكلم ألماني A2';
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
    lg.value = 'Deutsch';
    c2.appendChild(lg);
    c3.appendChild(el('label', null, 'المستوى'));
    var lv = document.createElement('select'); lv.id = 'roomLevel';
    RLEVELS.forEach(function (x) { lv.appendChild(new Option(x[1], x[0])); });
    c3.appendChild(lv);
    row.appendChild(c1); row.appendChild(c2); row.appendChild(c3);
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
      var res = await roomCreate(ti.value, lg.value, lv.value, cp.value, kd.value);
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
      if (ROOM.lang && (r.language || 'أخرى') !== ROOM.lang) return false;
      if (ROOM.onlyFree && (r.members || 0) >= r.capacity) return false;
      return true;
    });
    if (!ROOM.sortNew) {
      list = list.slice().sort(function (a, b) {
        var la = a.language || '', lb = b.language || '';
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

  function roomCard(r) {
    var card = el('div', 'rcard');
    card.setAttribute('data-room', String(r.id));
    var top = el('div', 'rctop');
    var lang = el('div', 'rclang');
    lang.appendChild(el('span', 'rclangname', r.language || 'أخرى'));
    lang.appendChild(el('span', 'rclevel', roomLevelLabel(r.level)));
    if (r.kind === 'voice') lang.appendChild(el('span', 'rckind', '🎙'));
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
    card.appendChild(el('div', 'rctitle', r.title));

    var people = el('div', 'rcpeople');
    var mem = (ROOM.members[r.id] || []).slice(0, 8);
    mem.forEach(function (m) {
      var t = el('div', 'rcp');
      t.title = m.display_name || '';
      t.appendChild(socAvatar(m.avatar_url, m.display_name));
      t.appendChild(el('div', 'rcpc', String(m.followers || 0)));
      people.appendChild(t);
    });
    var free = Math.max(0, (r.capacity || 0) - (r.members || 0));
    var slots = Math.min(free, 3, Math.max(0, 8 - mem.length));
    for (var i = 0; i < slots; i++) {
      var e2 = el('div', 'rcp empty');
      e2.appendChild(el('div', 'rcpe'));
      people.appendChild(e2);
    }
    card.appendChild(people);

    var full = (r.members || 0) >= r.capacity;
    if (full && !ROOM.mine[r.id]) {
      card.appendChild(el('div', 'rcfull', 'الغرفة مليانة'));
    } else {
      var jb = el('button', 'rcjoin', ROOM.mine[r.id] ? 'ادخل الغرفة' : 'انضم واتكلم');
      jb.type = 'button';
      jb.setAttribute('data-join', String(r.id));
      jb.addEventListener('click', function () {
        if (!state.session) { setStatus(q('#roomStatus'), 'ادخل بحسابك الأول.', 'no'); return; }
        if (!ROOM.mine[r.id] && (r.members || 0) >= r.capacity) { jb.disabled = true; jb.textContent = 'الغرفة مليانة'; return; }
        location.hash = '#/room/' + r.id;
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
      .subscribe();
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
    var t = el('div', 'nm', room ? room.title : 'غرفة');
    head.appendChild(t);
    var lv = el('button', 'btn-s', 'خروج');
    lv.type = 'button';
    lv.id = 'roomLeave';
    lv.addEventListener('click', async function () {
      lv.disabled = true;
      await vStop();
      await sb.from('room_members').delete().eq('room_id', ROOM.open).eq('user_id', uid);
      ROOM.open = null; ROOM.msgs = []; roomUnsubscribe(); roomsLoad();
    });
    head.appendChild(lv);
    box.appendChild(head);
    if (room) box.appendChild(el('div', 'rmeta', [(room.kind === 'voice' ? 'صوتية' : 'نصية'), room.language, roomLevelLabel(room.level), room.members + '/' + room.capacity].join(' · ')));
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
    if (r.error) return { error: r.error.message };
    var row = r.data && r.data[0];
    if (row) {
      var seen = false;
      for (var i = 0; i < ROOM.msgs.length; i++) if (ROOM.msgs[i].id === row.id) seen = true;
      if (!seen) { ROOM.msgs.push(row); roomsRender(); }
    }
    return {};
  }

  async function roomCreate(title, lang, level, cap, kind) {
    if (!state.session) return { error: 'ادخل بحسابك الأول' };
    var uid = state.session.user.id;
    var tt = (title || '').trim();
    if (tt.length < 2) return { error: 'اكتب اسم للغرفة (حرفين على الأقل).' };
    var r = await sb.from('rooms')
      .insert({ owner_id: uid, title: tt, language: lang, level: level, capacity: Number(cap), kind: kind === 'voice' ? 'voice' : 'text' })
      .select('id');
    if (r.error) return { error: r.error.message };
    var id = r.data && r.data[0] && r.data[0].id;
    if (!id) return { error: 'الغرفة ماتعملتش، جرّب تاني.' };
    ROOM.form = false;
    var ins = await sb.from('room_members').insert({ room_id: id, user_id: uid });
    if (!ins.error) ROOM.mine[id] = true;
    location.hash = '#/room/' + id;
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
    V.needAllow = false;
    V.err = '';
    try {
      V.local = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
    } catch (e) {
      V.local = null;
      V.err = 'المتصفح مش سامح بالمايك. اسمح بالمايك من إعدادات الموقع وجرب تاني. دلوقتي تقدر تسمع بس.';
    }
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
    if (tm && V.startAt) tm.textContent = rrFmt(Date.now() - V.startAt);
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
    if (!room) { if (V.room) vStop(); return; }
    if (room.kind === 'voice') { if (V.room !== room.id) vStart(room.id); }
    else if (V.room) vStop();
  }


  /* ---------------- room page (its own route) ---------------- */
  var RR = { vidFor: null };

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
      V.muted = !V.muted;
      if (V.local) V.local.getAudioTracks().forEach(function (t) { t.enabled = !V.muted; });
      await vPublish();
      roomPageRender();
    });
    var cam = el('button', 'rrbtn');
    cam.type = 'button'; cam.id = 'rrCam'; cam.title = 'الكاميرا';
    cam.innerHTML = rrIcon('cam');
    cam.addEventListener('click', function () { vToggleCam(); });
    var sh = el('button', 'rrbtn');
    sh.type = 'button'; sh.id = 'rrShare'; sh.title = 'مشاركة الشاشة';
    sh.innerHTML = rrIcon('share');
    sh.addEventListener('click', function () { vToggleShare(); });
    var lv = el('button', 'rrbtn leave');
    lv.type = 'button'; lv.id = 'rrLeave'; lv.title = 'خروج';
    lv.innerHTML = rrIcon('leave');
    lv.addEventListener('click', function () { lv.disabled = true; roomPageLeave(); });
    bar.appendChild(mic); bar.appendChild(cam); bar.appendChild(sh); bar.appendChild(lv);

    var meta = el('div', 'rrmeta');
    var nm = el('div', 'rrname'); nm.id = 'rrName'; meta.appendChild(nm);
    var sub = el('div', 'rrmsub'); sub.id = 'rrSub'; meta.appendChild(sub);
    bar.appendChild(meta);

    var tm = el('div', 'rrtimer', '00:00');
    tm.id = 'rrTimer';
    bar.appendChild(tm);
    box.appendChild(bar);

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
    box.appendChild(stage);

    var tiles = el('div', 'rrtiles');
    tiles.id = 'rrTiles';
    box.appendChild(tiles);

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
    box.appendChild(chat);
    return box;
  }

  function rrProfile(id) {
    if (!id) return {};
    var p = roomWho(id);
    if (p) return p;
    if (state.session && id === state.session.user.id) {
      return { id: id, display_name: displayName(), avatar_url: state.me && state.me.avatar_url };
    }
    return {};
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

  function roomPageRender() {
    var box = roomPageSkeleton();
    if (!box) return;
    var me = state.session ? state.session.user.id : null;
    var room = null;
    for (var i = 0; i < ROOM.list.length; i++) if (ROOM.list[i].id === ROOM.open) room = ROOM.list[i];
    var voice = !!(room && room.kind === 'voice');

    var nm = document.getElementById('rrName');
    if (nm) nm.textContent = room ? room.title : 'غرفة';
    var sub = document.getElementById('rrSub');
    if (sub) sub.textContent = room ? [voice ? 'صوتية' : 'نصية', room.language || '', roomLevelLabel(room.level), (room.members || 0) + '/' + (room.capacity || 0)].filter(Boolean).join(' · ') : '';
    var tm = document.getElementById('rrTimer');
    if (tm) tm.textContent = rrFmt(V.startAt ? Date.now() - V.startAt : 0);

    var mic = document.getElementById('rrMic');
    if (mic) {
      mic.className = 'rrbtn' + (V.local ? (V.muted ? ' off' : ' on') : '');
      mic.innerHTML = rrIcon(V.muted ? 'micOff' : 'mic');
      mic.disabled = !V.local;
    }
    var cam = document.getElementById('rrCam');
    if (cam) { cam.className = 'rrbtn' + (V.camOn ? ' on' : ''); cam.disabled = !voice; }
    var sh = document.getElementById('rrShare');
    if (sh) { sh.className = 'rrbtn' + (V.shareOn ? ' on' : ''); sh.disabled = !voice; }

    var ids = [];
    if (me) ids.push(me);
    (V.peers || []).forEach(function (p) { if (p.user_id !== me) ids.push(p.user_id); });
    if (!voice && room && ROOM.members[room.id]) {
      ids = ROOM.members[room.id].map(function (m) { return m.id; });
    }
    var active = null;
    for (var k = 0; k < ids.length; k++) if (V.speak[ids[k]]) { active = ids[k]; break; }
    if (!active) active = me || (ids[0] || null);

    var p = rrProfile(active);
    var isMeActive = active && me && active === me;
    var label = isMeActive ? 'انت' : (p.display_name || 'عضو');
    var big = document.getElementById('rrBig');
    if (big) {
      var isScreen = (isMeActive && V.shareOn) || (!isMeActive && V.vkind[active] === 'screen');
      big.className = 'rrbig' + (isScreen ? ' wide' : '') + (active && V.speak[active] ? ' speak' : '');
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
        if (RR.vidFor !== active) { try { v.srcObject = stream; } catch (e) {} RR.vidFor = active; }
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
      if (!voice) txt = 'غرفة نصية · اتكلم في الشات تحت';
      else if (active && V.speak[active]) txt = 'بيتكلم دلوقتي';
      else if (V.camOn || V.shareOn) txt = V.shareOn ? 'بتشارك شاشتك' : 'الكاميرا شغالة';
      else txt = V.local ? 'ساكت' : 'من غير مايك';
      s2.textContent = txt;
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
      if (V.camErr) act.appendChild(el('div', 'verr', V.camErr));
    }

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
          t.appendChild(socAvatar(prof.avatar_url, isMe ? (displayName() || 'انت') : prof.display_name));
        }
        t.appendChild(el('div', 'rrtname', isMe ? 'انت' : (prof.display_name || 'عضو')));
        var stt = '';
        if (voice) {
          if (isMe ? V.muted : !!(row && row.muted)) stt = 'المايك مكتوم';
          else stt = { connected: 'متصل', connecting: 'بيتصل…', failed: 'مش قادر يتصل', 'no-mic': 'من غير مايك' }[vState(id, isMe, row)] || '';
        } else {
          stt = 'في الغرفة';
        }
        t.appendChild(el('div', 'rrtst', stt));
        tiles.appendChild(t);
      });
    }

    var cm = document.getElementById('rrChatMsgs');
    if (cm) {
      var have = Number(cm.getAttribute('data-count') || '0');
      if (ROOM.msgs.length < have) { cm.innerHTML = ''; have = 0; }
      for (var j = have; j < ROOM.msgs.length; j++) {
        var m = ROOM.msgs[j];
        var b = el('div', 'dmb ' + (m.user_id === me ? 'me' : 'them'));
        if (m.user_id !== me) b.appendChild(el('div', 'rmeta', (roomWho(m.user_id) || {}).display_name || 'عضو'));
        b.appendChild(document.createTextNode(m.body));
        b.appendChild(el('time', null, fmtTime(m.created_at)));
        cm.appendChild(b);
      }
      if (!ROOM.msgs.length && !cm.querySelector('.pnote')) cm.appendChild(roomNote('لسه مفيش كلام. ابدأ انت.'));
      cm.setAttribute('data-count', String(ROOM.msgs.length));
      cm.scrollTop = cm.scrollHeight;
    }
  }

  function vMediaState() {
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

  async function vToggleCam() {
    if (!V.room) return;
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
    ROOM.msgs = [];
    if (!V.startAt) V.startAt = Date.now();
    roomsRender();
    await roomsLoad();
    var res = await roomEnter(id);
    if (res && res.error) {
      ROOM.view = 'grid'; ROOM.open = null; V.startAt = 0;
      location.hash = '#/rooms';
      setTimeout(function () { setStatus(q('#roomStatus'), res.error, 'no'); }, 250);
      return;
    }
    await roomsLoad();
    roomsRender();
    vMaybeStart();
    roomPageRender();
  }

  async function roomPageLeave() {
    var id = ROOM.open;
    await vStop();
    if (id && state.session) {
      try { await sb.from('room_members').delete().eq('room_id', id).eq('user_id', state.session.user.id); } catch (e) {}
    }
    ROOM.open = null; ROOM.msgs = []; ROOM.view = 'grid'; ROOM.menu = null;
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

  function roomRoute() {
    roomsMount();
    roomPageMount();
    var r = routeName();
    var isRoom = r.indexOf('room/') === 0;
    var pg = document.getElementById('pageRoom');
    if (pg) pg.classList.toggle('on', isRoom);
    if (!isRoom) {
      if (ROOM.view === 'room') { ROOM.view = 'grid'; ROOM.open = null; }
      return;
    }
    var others = document.querySelectorAll('.page[data-route]');
    for (var i = 0; i < others.length; i++) {
      if (others[i].id !== 'pageRoom') others[i].classList.remove('on');
    }
    var fab = document.getElementById('circleBtn');
    if (fab) fab.style.display = 'none';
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
      '.rgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(228px,1fr));gap:12px}',
      '.rcard{position:relative;display:flex;flex-direction:column;gap:8px;padding:12px;border-radius:16px;background:linear-gradient(180deg,rgba(255,255,255,.055),rgba(255,255,255,.02));border:1px solid rgba(255,255,255,.08)}',
      '.rctop{display:flex;align-items:center;gap:6px}',
      '.rclang{flex:1;display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:#fff;min-width:0}',
      '.rclangname{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.rclevel{font-size:11px;font-weight:400;color:#ffb083;background:rgba(255,106,26,.14);border:1px solid rgba(255,106,26,.25);border-radius:999px;padding:2px 7px;white-space:nowrap}',
      '.rckind{font-size:12px}',
      '.rcgear{font:inherit;font-size:14px;line-height:1;background:transparent;border:none;color:#9a9a9a;cursor:pointer;padding:2px 4px}',
      '.rctitle{font-size:14px;color:#f2ece6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.rcpeople{display:flex;flex-wrap:wrap;gap:8px;min-height:58px;align-content:flex-start}',
      '.rcp{display:flex;flex-direction:column;align-items:center;gap:2px;width:46px}',
      '.rcp .av{width:40px;height:40px;font-size:15px}',
      '.rcpc{font-size:10px;color:#9a9a9a}',
      '.rcpe{width:40px;height:40px;border-radius:50%;border:1px dashed rgba(255,255,255,.18)}',
      '.rcjoin{margin-top:auto;font:inherit;font-weight:700;font-size:13px;padding:9px;border-radius:12px;border:1px solid rgba(34,197,94,.4);background:rgba(34,197,94,.16);color:#7ee2a8;cursor:pointer}',
      '.rcfull{margin-top:auto;text-align:center;font-size:12px;padding:9px;border-radius:12px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.03);color:#8a8a8a}',
      '.rcmenu{position:absolute;top:34px;left:10px;z-index:3;display:flex;gap:6px;padding:6px;border-radius:12px;background:#201a16;border:1px solid rgba(255,255,255,.12)}',
      '.rrwrap{display:flex;flex-direction:column;gap:14px;padding:14px 16px 30px;min-height:calc(100vh - 150px)}',
      '.rrbar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.09);border-radius:18px;padding:8px 10px}',
      '.rrbtn{width:46px;height:46px;border-radius:14px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#e8e0d8;display:flex;align-items:center;justify-content:center;cursor:pointer}',
      '.rrbtn:hover{border-color:rgba(255,255,255,.28)}',
      '.rrbtn.on{background:rgba(255,106,26,.18);border-color:rgba(255,106,26,.55);color:#ffb083}',
      '.rrbtn.off{background:rgba(239,68,68,.18);border-color:rgba(239,68,68,.5);color:#ffb4b4}',
      '.rrbtn.leave{background:#e2453a;border-color:transparent;color:#fff}',
      '.rrmeta{margin-inline-start:auto;text-align:end;min-width:0}',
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
      '.rractions{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}',
      '.rrtiles{display:flex;gap:10px;overflow-x:auto;padding:2px 0 6px;justify-content:center}',
      '.rrtile{flex:0 0 106px;display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 8px;border-radius:16px;background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}',
      '.rrtile.speak{border-color:rgba(34,197,94,.55);background:rgba(34,197,94,.1);box-shadow:0 0 0 2px rgba(34,197,94,.16)}',
      '.rrtile .av{width:52px;height:52px;font-size:20px}',
      '.rrtvid{width:56px;height:56px;border-radius:50%;object-fit:cover;background:#000;display:block}',
      '.rrtname{font-size:12px;color:#f2ece6;max-width:92px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.rrtst{font-size:10px;color:#9a9a9a;text-align:center}',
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
    if (fab) fab.style.display = on ? 'none' : '';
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
    if (on) { panelCss(); roomsLoad(); }
    else if (V.room && routeName().indexOf('room/') !== 0) { vStop(); }
  }

  /* ---------------- boot ---------------- */
  async function boot() {
    wire();
    paint();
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
    try { socialBoot(); } catch (e) {}
    if (returningFromOauth()) {
      try { history.replaceState(null, '', location.pathname + '#/community'); } catch (e) {}
    }
    onRoute();

    sb.auth.onAuthStateChange(async function (evt, s) {
      state.session = s || null;
      if (!state.session) { unsubscribeChat(); state.me = null; }
      else { await loadMe(); subscribeChat(); }
      paint();
      try { socialPaint(); } catch (e) {}
      if (state.session && returningFromOauth()) {
        try { history.replaceState(null, '', location.pathname + '#/community'); } catch (e) {}
      }
      onRoute();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
