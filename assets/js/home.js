/* 홈 달력 — assets/data/schedule.json(공연 편성)을 먼저 그리고,
   대관 예약 현황(Apps Script: 신청 시트 + amf 캘린더 시간 일정)을 받아 공연 없는 날의 대관 가능 여부를 다시 그린다.
   일정 제목·신청자는 받지도 보이지도 않는다 — 막힌 시간만 온다. (2026-11-28 캘린더 연동) */
(function () {
  var cal = document.getElementById('amfCal'), tabsEl = document.getElementById('calTabs');
  if (!cal) return;
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  var now = new Date(Date.now() + 9 * 3600e3);              // 한국 시각
  var today = now.toISOString().slice(0, 10), thisYm = today.slice(0, 7);

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  var GAS_URL = 'https://script.google.com/macros/s/AKfycbx8dG_Th9sG_4_9G4ko7M0HMkzgHL0EExAingyVG4pchCkLK6arupzbLBWy3NuS5i8DyQ/exec';
  var SLOTS = [{ id: 'morning', name: '오전', from: 9, to: 13 }, { id: 'afternoon', name: '오후', from: 13, to: 18 }, { id: 'evening', name: '야간', from: 18, to: 22 }];
  var taken = null;                                         // {날짜: {시: 1}} — 받기 전에는 null
  function slotHours(id) {
    var s = SLOTS.filter(function (x) { return x.id === id; })[0], a = [];
    if (s) { for (var h = s.from; h < s.to; h++) a.push(h); return a; }
    return /^h\d+$/.test(id) ? [+id.slice(1)] : [];
  }
  function loadTaken() {
    var ac = window.AbortController ? new AbortController() : null, timer = ac && setTimeout(function () { ac.abort(); }, 12000);
    return fetch(GAS_URL, ac ? { signal: ac.signal } : undefined).then(function (r) { return r.json(); }).then(function (d) {
      clearTimeout(timer);
      var t = {};
      (d.reservations || []).forEach(function (x) {
        var set = t[x.date] || (t[x.date] = {});
        (x.slotIds || []).forEach(function (id) { slotHours(id).forEach(function (h) { set[h] = 1; }); });
      });
      return t;
    });
  }
  /* 공연 없는 날의 대관 표시: 비었음 / 일부(남은 시간대) / 마감 */
  function rentBody(iso, note) {
    var set = taken && taken[iso];
    if (!set || !Object.keys(set).length) return { html: '대관 가능' + (note ? '<br>' + esc(note) : ''), href: 'booking.html' };
    var free = SLOTS.filter(function (s) { for (var h = s.from; h < s.to; h++) if (set[h]) return false; return true; });
    var anyHour = false; for (var h = 9; h < 22; h++) if (!set[h]) anyHour = true;
    if (!anyHour) return { html: '대관 마감', href: '', cls: ' full' };
    return { html: '대관 일부' + (free.length ? '<br>' + free.map(function (s) { return s.name; }).join('·') : ''), href: 'booking.html', cls: ' part' };
  }

  fetch('assets/data/schedule.json', { cache: 'no-cache' })
    .then(function (r) { return r.json(); })
    .then(function (d) {
      var P = d.programs;
      var months = AMFSchedule.months(d, thisYm, 3).map(function (ym) { var x = AMFSchedule.month(d, ym); x.ym = ym; return x; });
      if (!months.length) { cal.outerHTML = '<p class="note">일정은 전화로 안내드립니다. 064-711-9263</p>'; return; }

      function render(m) {
        var y = +m.ym.slice(0, 4), mo = +m.ym.slice(5, 7);
        var first = new Date(y, mo - 1, 1).getDay(), last = new Date(y, mo, 0).getDate();
        var h = DOW.map(function (w, i) { return '<div class="hd' + (i ? '' : ' sun') + '">' + w + '</div>'; }).join('');
        for (var b = 0; b < first; b++) h += '<div class="cell empty"></div>';
        for (var dd = 1; dd <= last; dd++) {
          var wd = (first + dd - 1) % 7, iso = m.ym + '-' + pad(dd), past = iso < today;
          var ks = m.days[dd] || [], note = (m.notes || {})[dd], body = '', href = '';
          ks.forEach(function (k) {
            var p = P[k]; if (!p) return;
            var t = AMFSchedule.timesOf(m, d, dd, k);
            body += '<span class="ev ' + k + '"><b>' + esc(p.short) + '</b>' + t.join(' · ') + '</span>';
            if (!href && p.url) href = p.url;
          });
          if (!ks.length) {
            if (!past) { var rb = rentBody(iso, note); body = '<span class="ev off' + (rb.cls || '') + '">' + rb.html + '</span>'; href = rb.href; }
          }
          if (past) href = '';
          var tag = href ? 'a' : 'div';
          h += '<' + tag + (href ? ' href="' + href + '"' : '') + ' class="cell s' + wd + (past ? ' past' : '') + '">' +
               '<span class="dn">' + dd + '</span>' + body + '</' + tag + '>';
        }
        cal.innerHTML = h;
      }

      var cur = 0;
      tabsEl.innerHTML = months.map(function (m, i) {
        return '<button class="tab" type="button" role="tab" aria-selected="' + (i ? 'false' : 'true') + '" data-i="' + i + '">' + (+m.ym.slice(5, 7)) + '월</button>';
      }).join('');
      [].forEach.call(tabsEl.children, function (t) {
        t.addEventListener('click', function () {
          [].forEach.call(tabsEl.children, function (x) { x.setAttribute('aria-selected', 'false'); });
          t.setAttribute('aria-selected', 'true'); cur = +t.dataset.i; render(months[cur]);
        });
      });
      render(months[0]);
      loadTaken().then(function (t) { taken = t; render(months[cur]); }).catch(function () {});   // 못 받으면 편성만 보인다
    })
    .catch(function () { cal.outerHTML = '<p class="note">일정을 불러오지 못했습니다. 064-711-9263으로 문의해 주십시오.</p>'; });
})();
