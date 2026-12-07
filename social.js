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
      .select('id,display_name,avatar_url,bio,created_at')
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
    who.appendChild(el('div', 'mini', c.followers + ' متابع · ' + c.friends + ' صديق'));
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

    if (isMe) box.appendChild(profileEditor(p));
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

  function profileEditor(p) {
    var wrap = el('div', 'pedit');
    var up = el('label', null, 'صورة البروفايل (حتى 2 ميجا)');
    var file = document.createElement('input');
    file.type = 'file'; file.accept = 'image/*'; file.id = 'avatarInput';
    file.style.display = 'none';
    var pick = el('button', 'btn-s', 'اختار صورة');
    pick.type = 'button';
    pick.addEventListener('click', function () { file.click(); });
    file.addEventListener('change', async function () {
      var f = file.files && file.files[0];
      if (!f) return;
      if (f.size > 2 * 1024 * 1024) { setStatus(q('#profileStatus'), 'الصورة كبيرة، اختار صورة أصغر من 2 ميجا.', 'no'); return; }
      setStatus(q('#profileStatus'), 'بنرفع الصورة…');
      var r = await uploadAvatar(f);
      if (r.error) { setStatus(q('#profileStatus'), r.error, 'no'); return; }
      setStatus(q('#profileStatus'), 'الصورة اتغيرت.', 'ok');
      await refreshPeople();
      renderProfile();
    });
    wrap.appendChild(up);
    wrap.appendChild(pick);
    wrap.appendChild(file);

    var nl = el('label', null, 'اسمك');
    var ni = document.createElement('input');
    ni.type = 'text'; ni.id = 'profName'; ni.maxLength = 40; ni.value = p.display_name || '';
    wrap.appendChild(nl); wrap.appendChild(ni);

    var bl = el('label', null, 'نبذة');
    var bi = document.createElement('textarea');
    bi.id = 'profBio'; bi.rows = 3; bi.maxLength = 300; bi.value = p.bio || '';
    wrap.appendChild(bl); wrap.appendChild(bi);

    var save = el('button', 'btn primary', 'احفظ');
    save.type = 'button';
    save.addEventListener('click', async function () {
      save.disabled = true;
      var r = await saveProfile(ni.value, bi.value);
      save.disabled = false;
      if (r.error) { setStatus(q('#profileStatus'), r.error, 'no'); return; }
      setStatus(q('#profileStatus'), 'اتحفظ.', 'ok');
      await refreshPeople();
      renderProfile();
    });
    wrap.appendChild(save);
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

  async function saveProfile(name, bio) {
    var uid = state.session.user.id;
    var patch = { display_name: (name || '').trim() || null, bio: (bio || '').trim() || null };
    var r = await sb.from('profiles').update(patch).eq('id', uid);
    if (r.error) return { error: r.error.message };
    if (state.me) { state.me.display_name = patch.display_name; state.me.bio = patch.bio; }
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
      '.pnote{color:var(--muted,#9a9a9a);font-size:13px;line-height:1.6;padding:8px 2px}'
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
    tabs.appendChild(t1); tabs.appendChild(t2);
    var panes = el('div', 'ppanes');
    var p1 = el('div', 'ppane'); p1.id = 'paneGlobal';
    var p2 = el('div', 'ppane'); p2.id = 'paneDMs';
    panes.appendChild(p1); panes.appendChild(p2);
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
  }

  function panelTab(which) {
    var t1 = document.getElementById('tabGlobal'), t2 = document.getElementById('tabDMs');
    var p1 = document.getElementById('paneGlobal'), p2 = document.getElementById('paneDMs');
    if (!t1 || !t2 || !p1 || !p2) return;
    var global = which === 'global';
    t1.setAttribute('aria-pressed', String(global));
    t2.setAttribute('aria-pressed', String(!global));
    p1.classList.toggle('on', global);
    p2.classList.toggle('on', !global);
    if (!global) { dmLoad(); dmSubscribe(); }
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
  socialPaint = function () { _socPaint(); panelPaint(); };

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
