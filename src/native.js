/* Native layer for the iOS / Android app (Capacitor).
   Only runs inside the installed app; the web version ignores this file. */
(function () {
  const C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform()) return;

  const platform = C.getPlatform(); // 'ios' | 'android'
  document.documentElement.classList.add('native'); // hides web-only things such as the "get the app" links
  try { console.log('QD headers ' + JSON.stringify((C.PluginHeaders || []).map((h) => h.name))); } catch (e) {}
  const LN = C.registerPlugin('LocalNotifications');
  const WB = C.registerPlugin('WidgetBridge');
  // Android draws edge-to-edge: colour the strips behind the status and navigation bars like the page
  if (platform === 'android') {
    const bars = () => {
      try {
        let hex = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toLowerCase();
        if (/^#[0-9a-f]{3}$/.test(hex)) hex = '#' + [...hex.slice(1)].map(x => x + x).join('');
        if (!/^#[0-9a-f]{6}$/.test(hex)) return;
        const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
        WB.setBars({ color: hex, dark: (0.299 * r + 0.587 * g + 0.114 * b) < 140 }).catch(() => {});
      } catch (e) {}
    };
    new MutationObserver(bars).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bars); else setTimeout(bars, 0);
  }
  const AppP = C.registerPlugin('App');
  const store = {
    get(k, d) { try { const v = localStorage.getItem('qr_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('qr_' + k, JSON.stringify(v)); } catch (e) {} },
  };
  const toast = (m) => { try { window.Q && Q.toast(m); } catch (e) {} };

  /* ---------------- Azan notifications ---------------- */
  const DAYS_AHEAD = 12;          // 12 days x 5 prayers = 60 (iOS allows 64 pending)
  // one Android channel per sound (a channel's sound can't change once created)
  const SOUNDS = {
    builtin: { ch: 'azan', name: 'Azan', file: 'azan_short.wav' },
    mecca:   { ch: 'azan_mecca', name: 'Azan (Mecca)', file: 'azan_mecca_short.wav' },
    medina:  { ch: 'azan_medina', name: 'Azan (Medina)', file: 'azan_medina_short.wav' },
    moazenzadeh: { ch: 'azan_moazenzadeh', name: 'Azan (Moazenzadeh)', file: 'azan_moazenzadeh_short.wav' },
    kazemzadeh: { ch: 'azan_kazemzadeh', name: 'Azan (Kazemzadeh)', file: 'azan_kazemzadeh_short.wav' },
    aghati_1: { ch: 'azan_aghati_1', name: 'Azan (Aghati (1))', file: 'azan_aghati_1_short.wav' },
    aghati_2: { ch: 'azan_aghati_2', name: 'Azan (Aghati (2))', file: 'azan_aghati_2_short.wav' },
    rezaeian: { ch: 'azan_rezaeian', name: 'Azan (Rezaeian)', file: 'azan_rezaeian_short.wav' },
    moazenzadeh_2: { ch: 'azan_moazenzadeh_2', name: 'Azan (Moazenzadeh 2)', file: 'azan_moazenzadeh_2_short.wav' },
    abdulbasit: { ch: 'azan_abdulbasit', name: 'Azan (Abdul Basit)', file: 'azan_abdulbasit_short.wav' },
  };
  const soundFor = (k) => SOUNDS[(window.QX && QX.slotFor(k))] || SOUNDS.builtin;
  // user prefs: sound on/off, vibrate on/off (Android: one channel per sound x vibration, since channels can't change)
  // alarm: ring as an iOS alarm (also on silent, repeats until stopped). Off by default: the azan plays once as a notification.
  const prefs = () => ({ sound: store.get('alertSound', true), vib: store.get('alertVib', true), alarm: store.get('alertAlarm', false) });
  function alertFor(k) {
    const { sound, vib } = prefs();
    if (sound) { const s = soundFor(k); return { file: s.file, ch: `${s.ch}_v${vib ? 1 : 0}` }; }
    // no azan: a silent sound still lets iPhone vibrate; Android uses a silent channel with/without vibration
    if (vib) return { file: 'silent.wav', ch: 'silent_v1' };
    return { file: platform === 'android' ? 'silent.wav' : null, ch: 'silent_v0' };
  }
  let alertsOn = store.get('nativeAlerts', false);

  async function ensureChannel() {
    if (platform !== 'android') return;
    try {
      for (const old of ['azan', 'azan_mecca', 'azan_medina', 'prayer_chime']) { try { await LN.deleteChannel({ id: old }); } catch (e) {} }
      const list = [...Object.values(SOUNDS), { ch: 'silent', name: 'Prayer time (silent)', file: 'silent.wav' }];
      for (const s of list) for (const v of [1, 0]) {
        await LN.createChannel({ id: `${s.ch}_v${v}`, name: `${s.name}${v ? '' : ' · no vibration'}`,
          description: 'Prayer time alerts', importance: 5, visibility: 1, vibration: !!v, sound: s.file });
      }
    } catch (e) { console.warn('channel', e); }
  }

  // iOS 26+: azan as a real alarm (AlarmKit) so it rings on silent. null = not available
  let alarmState = null;
  async function alarmReady(ask) {
    if (platform !== 'ios' || !WB.alarmStatus) return false;
    try {
      let s = await WB.alarmStatus();
      if (!s.supported) return false;
      if (s.state === 'prompt' && ask) s = await WB.alarmRequest();
      alarmState = s.state;
      return s.state === 'granted';
    } catch (e) { console.warn('alarm', e); return false; }
  }
  async function cancelAll() {
    if (platform === 'ios') { try { await WB.alarmSchedule({ items: [] }); } catch (e) {} }
    try {
      const p = await LN.getPending();
      if (p && p.notifications && p.notifications.length)
        await LN.cancel({ notifications: p.notifications.map((n) => ({ id: n.id })) });
    } catch (e) { console.warn('cancel', e); }
  }

  let schedQ = Promise.resolve();
  function schedule() { const r = schedQ.then(scheduleNow, scheduleNow); schedQ = r.catch(() => {}); return r; }
  async function scheduleNow() {
    const QX = window.QX;
    if (!QX) return;
    await cancelAll();
    if (!alertsOn || !QX.LOC) return;
    await ensureChannel();
    const now = Date.now(), list = [], seen = new Set();
    for (let d = 0; d < DAYS_AHEAD; d++) {
      const T = QX.timesFor(QX.LOC, new Date(now + d * 864e5));
      QX.PR.forEach(([k, n, u, main], i) => {
        if (!main || !QX.ALERTS[k] || !T[k]) return;
        const at = T[k].getTime();
        if (at <= now + 5000 || seen.has(at)) return;
        seen.add(at);
        list.push({
          id: d * 10 + i + 1,
          title: `${n} · ${u}`,
          body: `It's time for ${n} prayer — ${QX.LOC.name}` + (platform === 'ios' ? '. Tap to hear the full azan' : ''),
          schedule: { at: new Date(at), allowWhileIdle: true },
          ...(alertFor(k).file ? { sound: alertFor(k).file } : {}),
          channelId: alertFor(k).ch,
          extra: { k, n },
        });
      });
    }
    // Sound on + alarms allowed (iOS 26+): ring like an alarm, even on silent — next 7 days
    if (prefs().sound && prefs().alarm && await alarmReady(false)) {
      const items = list.filter((n) => n.schedule.at.getTime() < now + 7 * 864e5)
        .map((n) => ({ at: n.schedule.at.getTime(), title: n.title, sound: soundFor(n.extra.k).file }));
      try {
        const r = await WB.alarmSchedule({ items });
        if (r && r.scheduled && r.scheduled >= items.length) {
          // alarms cover the next 7 days; normal notifications cover days 8-12 so alerts don't stop if the app isn't opened
          lastMode = 'alarm'; lastAlarms = items.length;
          const cut = now + 7 * 864e5;
          // alarm days: also a silent notification at the same moment so it shows in Notification Center
          const quiet = list.filter((n) => n.schedule.at.getTime() < cut)
            .map((n) => ({ ...n, sound: 'silent.wav', extra: { ...n.extra, companion: true } }));
          const rest = list.filter((n) => n.schedule.at.getTime() >= cut);
          if (quiet.length || rest.length) { try { await LN.schedule({ notifications: [...quiet, ...rest] }); } catch (e) { console.warn('schedule', e); } }
          return;
        }
      } catch (e) { console.warn('alarms', e); }
      try { await WB.alarmSchedule({ items: [] }); } catch (e) {}   // partial/failed: clear, use notifications
    }
    lastMode = 'notif'; lastAlarms = 0;
    if (list.length) {
      try { await LN.schedule({ notifications: list }); } catch (e) { lastErr = String((e && e.message) || e); console.warn('schedule', e); }
    }
  }
  let lastMode = '', lastAlarms = 0, lastErr = '';

  // What's actually set up on this phone (shown on the Prayer screen)
  async function alertStatus() {
    const out = { on: alertsOn, perm: '', exact: '', pending: 0, alarms: lastAlarms, mode: lastMode, next: null, err: lastErr, loc: !!(window.QX && QX.LOC) };
    try { out.perm = (await LN.checkPermissions()).display; } catch (e) {}
    if (platform === 'android' && LN.checkExactNotificationSetting) { try { out.exact = (await LN.checkExactNotificationSetting()).exact_alarm; } catch (e) {} }
    try {
      const p = await LN.getPending(); const ns = (p && p.notifications) || [];
      out.pending = ns.length;
      const ts = ns.map((n) => new Date((n.schedule && n.schedule.at) || 0).getTime()).filter((t) => t > Date.now()).sort((a, b) => a - b);
      if (ts.length) out.next = ts[0];
    } catch (e) {}
    return out;
  }

  // Fire one alert in 10 seconds with the Fajr azan, to check sound/permissions
  async function testAlert() {
    try {
      let p = await LN.checkPermissions();
      if (p.display !== 'granted') p = await LN.requestPermissions();
      if (p.display !== 'granted') { toast('Notifications are blocked — allow them in Settings'); return false; }
      await ensureChannel();
      const a = alertFor('fajr');
      await LN.schedule({ notifications: [{ id: 999, title: 'Test · Fajr azan', body: 'If you see this, azan alerts work on this phone.',
        schedule: { at: new Date(Date.now() + 10000), allowWhileIdle: true }, ...(a.file ? { sound: a.file } : {}), channelId: a.ch, extra: { k: 'fajr', n: 'Fajr' } }] });
      toast('Test alert in 10 seconds — lock your phone now');
      return true;
    } catch (e) { toast('Test failed: ' + ((e && e.message) || e)); return false; }
  }

  async function toggleAlerts() {
    if (alertsOn) {
      alertsOn = false; store.set('nativeAlerts', false); await cancelAll();
      toast('Azan notifications off'); return;
    }
    try {
      let p = await LN.checkPermissions();
      if (p.display !== 'granted') p = await LN.requestPermissions();
      if (p.display !== 'granted') { toast('Please allow notifications in Settings to get the azan'); return; }
      if (platform === 'android' && LN.checkExactNotificationSetting) {
        try {
          const ex = await LN.checkExactNotificationSetting();
          if (ex && ex.exact_alarm !== 'granted') {
            toast('Allow “Alarms & reminders” so the azan rings on time');
            await LN.changeExactNotificationSetting();
          }
        } catch (e) {}
      }
    } catch (e) { console.warn('perm', e); }
    alertsOn = true; store.set('nativeAlerts', true);
    if (prefs().alarm) await alarmReady(true);
    await ensureChannel();
    await schedule();
    toast('Azan notifications on');
  }

  /* ---------------- Widgets (iOS WidgetKit / Android AppWidget) ---------------- */
  function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function widgetPayload() {
    const QX = window.QX, Q = window.Q;
    const now = new Date(), prayers = [], seen = new Set();
    if (QX.LOC) {
      for (let d = 0; d < 3; d++) {
        const T = QX.timesFor(QX.LOC, new Date(now.getTime() + d * 864e5));
        QX.PR.forEach(([k, n, u, main]) => {
          if (!main || !T[k]) return;
          const t = T[k].getTime();
          if (seen.has(t)) return; seen.add(t);
          prayers.push({ k, n, u, t });
        });
      }
      prayers.sort((a, b) => a.t - b.t);
    }
    const ayahs = [];
    for (let i = 0; i < 8; i++) {
      const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
      const idx = Math.floor(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()) / 864e5) % QX.DAILY.length;
      const [s, a, b] = QX.DAILY[idx];
      const vs = []; for (let v = a; v <= b; v++) vs.push(v);
      ayahs.push({
        d: ymd(dt),
        ref: `${Q.META[s - 1][1]} ${s}:${a}${b > a ? '–' + b : ''}`,
        ar: vs.map((v) => Q.WU[s - 1][v - 1]).join(' ۝ '),
        en: vs.map((v) => Q.EN[s - 1][v - 1]).join(' '),
        s, a,
      });
    }
    let hijri = '';
    try { const h = QX.hijriToday(); if (h) hijri = QX.hijriStr(h); } catch (e) {}
    // Islamic calendar for the date and calendar widgets: from the 1st of this Hijri month to 45 days ahead
    const cal = [];
    try {
      const short = (t) => t.split('\n')[0].replace(/\s*[–-]\s*\(.*$/, '').replace(/\s*[–-]\s*the \d+\w* Holy Imam.*$/i, '')
        .replace(/\((a\.s|s\.a|sawaw|s\.a\.w\.a)\.?\)/g, ' ($1)').replace(/\(sawaw\)/, '(s.a.w.a.)').replace(/\s+/g, ' ').trim();
      const h0 = QX.hijriOf(now);
      if (h0) {
        const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (h0.d - 1));
        for (let i = 0; i < h0.d - 1 + 46; i++) {
          const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i), h = QX.hijriOf(dt);
          if (!h) break;
          const ev = QX.eventsOn(h).map((e) => [e[1], short(e[2])]);
          cal.push({ d: ymd(dt), hd: h.d, hm: h.m, hy: h.y, w: dt.getDay(), ev });
        }
      }
    } catch (e) {}
    const pd = QX.prayedToday ? QX.prayedToday() : [];
    return { v: 2, loc: QX.LOC ? QX.LOC.name : '', updated: now.getTime(), prayers, ayahs, hijri,
      months: QX.HM, cal, prayed: { d: ymd(now), k: pd } };
  }
  async function updateWidgets() {
    if (!window.QX || !window.Q) return;
    try { await WB.update({ data: JSON.stringify(widgetPayload()) }); } catch (e) { console.warn('widget', e); }
  }

  /* ---------------- Live Qibla compass ---------------- */
  let stopCompass = null;
  let appBuild = '';
  try { AppP.getInfo().then((i) => { appBuild = i.version + ' (' + i.build + ')'; }).catch(() => {}); } catch (e) {}
  async function startCompass(bearing, facing) {
    const status = () => document.getElementById('qStatus');
    const diag = { src: '', n: 0, err: '', acc: null, tru: null }; const t0 = Date.now();
    const showDiag = () => {
      let el = document.getElementById('qDiag');
      const card = status() && status().parentNode;
      if (!el && card) { el = document.createElement('div'); el.id = 'qDiag'; el.style.cssText = 'font-size:11px;color:var(--muted);margin-top:10px;font-family:ui-monospace,monospace'; card.appendChild(el); }
      if (el) el.style.display = (diag.err || (diag.n === 0 && Date.now() - t0 > 4000)) ? '' : 'none';
      if (el) el.textContent = `${platform} ${appBuild} · ${diag.src || '…'} · readings ${diag.n}` + (diag.acc != null ? ` · ±${Math.round(diag.acc)}°` : '') + (diag.tru != null ? (diag.tru ? ' · true N' : ' · magnetic N') : '') + (diag.err ? ` · ${diag.err}` : '');
    };
    const diagTimer = setInterval(() => { if (!document.getElementById('qStatus')) clearInterval(diagTimer); else showDiag(); }, 500);
    const rose = () => document.getElementById('roseAll');
    if (stopCompass) stopCompass();
    const btn = document.getElementById('qStart'); if (btn) btn.hidden = true;
    let shown = null, got = false;
    const show = (h) => {
      const r = rose(), st = status();
      if (!r || !st) { stop(); return; }
      got = true;
      // unwrap so the dial never spins the long way round
      if (shown == null) shown = -h; else { let d = (-h - shown) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; shown += d; }
      r.style.transform = `rotate(${shown}deg)`;
      const diff = ((bearing - h + 540) % 360) - 180;
      const ok = Math.abs(diff) < 5;
      st.classList.toggle('ok', ok);
      st.textContent = ok ? '✓ You are facing ' + (facing || 'the Qibla') : `Turn ${diff > 0 ? 'right' : 'left'} ${Math.round(Math.abs(diff))}°`;
      const dial = document.getElementById('qDial');
      if (dial && dial.classList.contains('aligned') !== ok) {
        dial.classList.toggle('aligned', ok);
        if (ok && navigator.vibrate) try { navigator.vibrate(40); } catch (e) {}
      }
    };
    let stop = () => {};
    const onHash = () => stop();
    window.addEventListener('hashchange', onHash);

    if (platform === 'ios') {
      // iOS: read the heading from Core Location (works without any web permission prompt)
      let sub = null;
      try {
        diag.src = 'native';
        sub = await WB.addListener('heading', (d) => { diag.n++; if (d) { diag.acc = d.acc; diag.tru = d.true; } if (d && typeof d.h === 'number') show(d.h); });
        await WB.startHeading();
      } catch (e) {
        diag.err = String((e && e.message) || e).slice(0, 80);
        if (sub) sub.remove();
        status().textContent = 'Compass not available on this device.';
        const rb = document.getElementById('qStart'); if (rb) rb.hidden = false;
        window.removeEventListener('hashchange', onHash); return;
      }
      // fallback: if Core Location sends nothing within 3 s, also listen to the web view's compass events
      const onO = (e) => { if (typeof e.webkitCompassHeading === 'number') { diag.n++; diag.src = 'native+web'; show(e.webkitCompassHeading); } };
      setTimeout(async () => {
        if (got || !document.getElementById('qStatus')) return;
        try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) { const r = await DeviceOrientationEvent.requestPermission(); if (r !== 'granted') diag.err = 'motion permission: ' + r; } } catch (e) { diag.err = 'motion: ' + String((e && e.message) || e).slice(0, 60); }
        window.addEventListener('deviceorientation', onO);
      }, 3000);
      stop = () => { try { sub && sub.remove(); WB.stopHeading(); } catch (e) {} window.removeEventListener('deviceorientation', onO); window.removeEventListener('hashchange', onHash); stopCompass = null; };
    } else {
      const onO = (e) => {
        let h = null;
        if (typeof e.webkitCompassHeading === 'number') h = e.webkitCompassHeading;
        else if (e.absolute !== false && typeof e.alpha === 'number') h = (360 - e.alpha) % 360;
        if (h == null) return;
        const so = (screen.orientation && screen.orientation.angle) || window.orientation || 0;
        show((h + so + 360) % 360);
      };
      const ev = ('ondeviceorientationabsolute' in window) ? 'deviceorientationabsolute' : 'deviceorientation';
      window.addEventListener(ev, onO);
      stop = () => { window.removeEventListener(ev, onO); window.removeEventListener('hashchange', onHash); stopCompass = null; };
    }
    stopCompass = () => stop();
    setTimeout(() => { if (!got && status()) status().textContent = 'No compass reading yet — move your phone in a figure-8 to calibrate it.'; }, 4000);
  }

  /* ---------------- App lifecycle ---------------- */
  async function refresh() { await schedule(); await updateWidgets(); }

  async function getLocation() {
    if (platform === 'ios') return await WB.getLocation();
    return await new Promise((res, rej) => navigator.geolocation.getCurrentPosition(
      (p) => res({ lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }), rej,
      { enableHighAccuracy: false, timeout: 20000, maximumAge: 600000 }));
  }

  async function setPref(key, val) { store.set(key, val); if (key === 'alertAlarm' && val) await alarmReady(true); await schedule(); }

  // Home-screen icon follows the theme (iOS alternate icons; maroon = main icon)
  async function setIcon(theme) {
    if (platform !== 'ios') return;
    const name = !theme || theme === 'sky' ? '' : 'AppIcon-' + theme[0].toUpperCase() + theme.slice(1);
    try { await WB.setIcon({ name }); } catch (e) { console.warn('icon', e); }
  }

  /* ---------------- Offline Quran recitation ----------------
     Surah audio is saved on the device (not in iCloud backups) and played from there.
     Anything played online is saved automatically (if enabled); "Download all" saves the rest. */
  const FS = C.registerPlugin('Filesystem');
  const DIR = platform === 'ios' ? 'LIBRARY_NO_CLOUD' : 'DATA';
  const AUD_DIR = 'quran-audio';
  let audBase = null;                                  // native file URI of AUD_DIR
  const audIdx = store.get('offAud', {});              // key -> bytes
  const audKey = (url) => String(url).replace(/^https?:\/\/[^/]+\/[^/]+\/audio\//, '').replace(/[^A-Za-z0-9._-]/g, '_');
  const saving = {};
  let bulk = null;                                     // {done,total,stop}
  const audReady = (async () => {
    try { await FS.mkdir({ path: AUD_DIR, directory: DIR, recursive: true }); } catch (e) {}
    try { audBase = (await FS.getUri({ path: AUD_DIR, directory: DIR })).uri; } catch (e) { audBase = null; }
  })();
  const b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
  async function audSave(url) {
    const k = audKey(url);
    if (audIdx[k] || saving[k]) return saving[k];
    return (saving[k] = (async () => {
      await audReady;
      const r = await fetch(url, { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const blob = await r.blob();
      const tmp = AUD_DIR + '/' + k + '.part', CH = 1536 * 1024;   // write in chunks to keep memory low
      for (let o = 0; o < blob.size; o += CH) {
        const data = await b64(blob.slice(o, o + CH));
        if (o === 0) await FS.writeFile({ path: tmp, data, directory: DIR, recursive: true });
        else await FS.appendFile({ path: tmp, data, directory: DIR });
      }
      try { await FS.deleteFile({ path: AUD_DIR + '/' + k, directory: DIR }); } catch (e) {}
      await FS.rename({ from: tmp, to: AUD_DIR + '/' + k, directory: DIR, toDirectory: DIR });
      audIdx[k] = blob.size; store.set('offAud', audIdx);
    })().finally(() => { delete saving[k]; }));
  }
  const audio = {
    local(url) { const k = audKey(url); return audIdx[k] && audBase ? C.convertFileSrc(audBase + '/' + k) : null; },
    has(url) { return !!audIdx[audKey(url)]; },
    autoOn: () => store.get('audAuto', true),
    setAuto(v) { store.set('audAuto', !!v); },
    played(url) { if (audio.autoOn()) audSave(url).catch(() => {}); },
    forget(url) { const k = audKey(url); delete audIdx[k]; store.set('offAud', audIdx); },
    stats(urls) {
      const ks = urls ? urls.map(audKey) : Object.keys(audIdx);
      let n = 0, bytes = 0; ks.forEach((k) => { if (audIdx[k]) { n++; bytes += audIdx[k]; } });
      return { n, total: ks.length, mb: Math.round(bytes / 1048576) };
    },
    busy: () => bulk && { done: bulk.done, total: bulk.total },
    async downloadAll(urls, onProgress) {
      if (bulk) return;
      const todo = urls.filter((u) => !audIdx[audKey(u)]);
      bulk = { done: 0, total: todo.length, stop: false, failed: 0 };
      const b = bulk; onProgress && onProgress(b);
      let i = 0;
      const worker = async () => {
        while (!b.stop && i < todo.length) {
          const u = todo[i++];
          try { await audSave(u); } catch (e) { b.failed++; }
          b.done++; onProgress && onProgress(b);
        }
      };
      await Promise.all([worker(), worker()]);
      bulk = null; onProgress && onProgress(Object.assign(b, { finished: true }));
    },
    stop() { if (bulk) bulk.stop = true; },
    async removeAll(urls) {
      await audReady;
      const ks = urls ? urls.map(audKey) : Object.keys(audIdx);
      for (const k of ks) { if (!audIdx[k]) continue; try { await FS.deleteFile({ path: AUD_DIR + '/' + k, directory: DIR }); } catch (e) {} delete audIdx[k]; }
      store.set('offAud', audIdx);
    },
  };

  /* ---------------- First launch: ask for every permission the app uses, in one go ---------------- */
  // A short explanation, then one "Continue" button that brings up the system prompts (the user can still say no to each).
  function needsWelcome() { return !store.get('permsAsked', false); }
  function welcome() {
    if (document.getElementById('qdWelcome')) return;
    const ios = platform === 'ios';
    const row = (ic, t, s) => `<div style="display:flex;gap:12px;align-items:flex-start;text-align:left;margin:12px 0"><span style="font-size:24px;line-height:1">${ic}</span><span><b style="display:block;font-size:15.5px;color:var(--ink)">${t}</b><small style="color:var(--muted);font-size:13px;line-height:1.4">${s}</small></span></div>`;
    const w = document.createElement('div');
    w.id = 'qdWelcome';
    w.setAttribute('role', 'dialog'); w.setAttribute('aria-label', 'Set up Quran & Duas');
    w.style.cssText = 'position:fixed;inset:0;z-index:100;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center';
    w.innerHTML = `<div style="background:var(--card);color:var(--ink);width:100%;max-width:520px;border-radius:22px 22px 0 0;padding:22px 22px calc(22px + env(safe-area-inset-bottom));box-shadow:0 -8px 30px rgba(0,0,0,.2)">
      <div style="text-align:center;font-family:'Noto Nastaliq Urdu',serif;font-size:22px;color:var(--accent)">بِسْمِ اللّٰهِ</div>
      <h2 style="text-align:center;margin:6px 0 4px;font-size:21px">Welcome to Quran &amp; Duas</h2>
      <p style="text-align:center;color:var(--muted);margin:0 0 6px;font-size:14px">To work fully, the app will ask for:</p>
      ${row('📍', 'Location', 'Sets your prayer times and the Qibla direction for where you are.')}
      ${row('🔔', 'Notifications' + (ios ? ' & alarms' : ''), 'Plays the azan at each prayer time.')}
      ${ios ? row('🧭', 'Motion & orientation', 'Lets the Qibla compass turn with your phone.') : ''}
      <p style="color:var(--muted);font-size:12.5px;margin:10px 0 14px;text-align:center">You can change any of these later in Settings.</p>
      <button id="qdWelcomeGo" style="width:100%;min-height:50px;border-radius:14px;background:var(--fill,var(--accent));color:#fff;font-size:16px;font-weight:600">Continue</button></div>`;
    document.body.appendChild(w);
    document.getElementById('qdWelcomeGo').onclick = async () => {
      const b = document.getElementById('qdWelcomeGo'); b.disabled = true; b.textContent = 'Setting up…';
      store.set('permsAsked', true); store.set('autoAsked', true);
      // motion must be asked straight from the tap
      let mo = null;
      try { if (ios && typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) mo = DeviceOrientationEvent.requestPermission().catch(() => null); } catch (e) {}
      try { await mo; } catch (e) {}
      try { if (window.QX && QX.locateMe) await QX.locateMe(true); } catch (e) {}
      try { if (!alertsOn) await toggleAlerts(); } catch (e) {}
      w.remove();
    };
  }

  // People who set the app up before alarms existed: ask for the alarm permission once, so the azan can ring on silent.
  async function askAlarmOnce() {
    if (platform !== 'ios' || !alertsOn || !prefs().alarm || store.get('alarmAsked', false)) return;
    try {
      if (!WB.alarmStatus) return;
      const s = await WB.alarmStatus();
      if (!s.supported || s.state !== 'prompt') return;
      store.set('alarmAsked', true);
      if (await alarmReady(true)) await schedule();
    } catch (e) {}
  }

  /* ---------------- iOS: ask for an App Store rating now and then ---------------- */
  // iOS shows the system rating pop-up at most three times a year and decides itself whether to show it.
  // We only ask after the app has been opened on 5 different days, at least 3 days after the first launch, once per app version.
  const Review = C.registerPlugin('InAppReview');
  async function maybeAskReview() {
    if (platform !== 'ios') return;
    try {
      const today = new Date().toDateString();
      let first = store.get('firstOpen', 0); if (!first) { first = Date.now(); store.set('firstOpen', first); }
      const days = store.get('openDays', []);
      if (days[days.length - 1] !== today) { days.push(today); store.set('openDays', days.slice(-30)); }
      let ver = ''; try { ver = (await AppP.getInfo()).version || ''; } catch (e) {}
      if (store.get('reviewAsked', null) === ver) return;
      if (days.length < 5 || Date.now() - first < 3 * 864e5) return;
      if (needsWelcome() || document.getElementById('qdWelcome')) return;
      setTimeout(() => {
        if (document.hidden) return;
        Review.requestReview().then(() => store.set('reviewAsked', ver)).catch(() => {});
      }, 20000);
    } catch (e) {}
  }

  window.NH = { widgets: updateWidgets, setPref, alertsOn: () => alertsOn, toggleAlerts, alertStatus, testAlert, refresh, startCompass, getLocation, platform, setIcon, audio };

  try {
    LN.addListener('localNotificationReceived', (n) => {
      const x = (n && n.extra) || {};
      if (x.n && !x.companion && window.QX) QX.playAlert(x.n, x.k);   // app is open: play the full chosen azan (not when the alarm already rings)
    });
    LN.addListener('localNotificationActionPerformed', (a) => {
      const x = (a && a.notification && a.notification.extra) || {};
      location.hash = 'prayer';
      if (x.n && window.QX) setTimeout(() => QX.playAlert(x.n, x.k), 400);
    });
  } catch (e) {}
  try {
    AppP.addListener('appStateChange', (s) => { if (s && s.isActive) { refresh(); window.QX && QX.autoLocate && QX.autoLocate(true); } });
    AppP.addListener('backButton', () => {
      const h = location.hash.replace('#', '');
      if (h && h !== 'today') history.back(); else AppP.exitApp();
    });
  } catch (e) {}

  setTimeout(() => { try { WB.stopHeading().then(() => console.log('QD WB ok')).catch((e) => console.log('QD WB fail ' + ((e && e.message) || e))); } catch (e) { console.log('QD WB throw ' + e); } }, 1500);
  const boot = () => setTimeout(async () => { await ensureChannel(); refresh(); if (needsWelcome()) welcome(); else { askAlarmOnce(); window.QX && QX.autoLocate && QX.autoLocate(false); maybeAskReview(); } }, 800);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
