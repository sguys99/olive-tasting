/* 대기 표시 시안 공용: 테마, 서체, 운영 화면 골격. 시안 파일은 window.VARIANT로 바뀌는 부분만 넘긴다
 * 상태(?state=): idle = PIN 입력 전, checking = PIN 확인 중, refresh = 새로 고침 중. ?theme=light|dark, ?shot(상태 고르기 숨김), ?static(움직임 멈춤)
 * 참석자는 가짜 이름 (목 API 시드와 같은 값) */
(function () {
  var h = document.documentElement, q = new URLSearchParams(location.search);
  h.setAttribute('data-theme', q.get('theme') === 'light' ? 'light' : 'dark');
  if (q.has('shot')) h.classList.add('is-shot');
  if (q.has('static')) h.classList.add('is-static');
  var b = /\/design\/mockups\//.test(location.pathname) ? '../../../public/fonts/' : '../../fonts/';
  var css = '@font-face{font-family:"Bricolage Grotesque";font-weight:300 500;font-stretch:85% 90%;font-display:swap;src:url(' + b + 'bricolage-grotesque.woff2) format("woff2");unicode-range:U+20-7E,U+A0,U+B0,U+B7,U+D7,U+2013-2014,U+2018-2019,U+201C-201D,U+2026}';
  [300, 400, 500].forEach(function (w) {
    css += '@font-face{font-family:"Tasting KR";font-weight:' + w + ';font-display:swap;src:url(' + b + 'tasting-kr-' + w + '.woff2) format("woff2")}';
  });
  var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
  addEventListener('load', function () {
    var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = b + 'plex-kr/plex-kr.css'; document.head.appendChild(l);
  });
})();

var PEOPLE = [
  ['18:47', '홍길동', '0001', '18:52 활동', '마침'],
  ['18:48', '김철수', '0002', '18:56 활동', '마침'],
  ['18:49', '이영희', '0003', '19:00 활동', '5/6'],
  ['18:50', '박영수', '0004', '19:04 활동', '4/6'],
  ['18:51', '최순자', '0005', '19:09 활동', '6/6'],
  ['18:52', '정다운', '0006', '19:13 활동', '3/6'],
  ['18:53', '한별', '0007', '19:17 활동', '2/6']
];

function renderMock() {
  var V = window.VARIANT;
  var state = new URLSearchParams(location.search).get('state') || V.defaultState;
  var page = document.getElementById('page');
  var top = '<header class="top"><span class="when en">12.8 PICB</span><span class="theme">밝게</span></header>';

  var body;
  if (state === 'refresh') {
    body = listView(V.fresh(true));
  } else if (state === 'checking' && V.checkingScreen) {
    body = V.checkingScreen();
  } else {
    body = pinView(state === 'checking' ? V.pinButton(true) : V.pinButton(false), state === 'checking');
  }
  page.innerHTML = top + body;

  var tabs = ['시음', '코스', '결과', '내 기록', '운영'];
  document.getElementById('tab').innerHTML = '<ol>' + tabs.map(function (t, i) {
    return '<li class="' + (i === 4 ? 'on' : '') + '">' + t + (i === 2 ? '<small>오일 3종 뒤</small>' : '') + '</li>';
  }).join('') + '</ol>';

  var links = [['idle', 'PIN 입력'], ['checking', 'PIN 확인 중'], ['refresh', '새로 고침 중']];
  document.getElementById('states').innerHTML = links.map(function (l) {
    return '<a href="?state=' + l[0] + '"' + (l[0] === state ? ' aria-current="true"' : '') + '>' + l[1] + '</a>';
  }).join('');
}

function pinView(button, checking) {
  return '<form class="pin" onsubmit="return false">' +
    '<h1>관리자 PIN</h1><p class="lead">운영 화면은 PIN을 한 번 더 확인합니다</p>' +
    '<label for="pin">PIN</label><input id="pin" class="pin-input" type="password" value="' + (checking ? '0000' : '') + '"' + (checking ? ' readonly' : '') + '>' +
    '<p class="pin-msg" role="status"></p>' + button +
    '<p class="pin-note">이 창을 닫기 전까지는 다시 묻지 않습니다</p></form>';
}

function listView(fresh) {
  return '<section class="head"><h1>12명 입장</h1>' +
    '<p class="note">예약 명단이 아직 없어 입장한 사람만 보입니다.</p>' + fresh +
    '<p class="filters"><b>모두 12</b><span>진행 3</span><span>마침 9</span></p>' +
    '<p class="cols"><span>입장</span><span>이름</span><span>기록</span></p><ul>' +
    PEOPLE.map(function (p) {
      return '<li class="row"><span class="t">' + p[0] + '</span><span><span class="n">' + p[1] + '<span>' + p[2] + '</span></span><br><span class="s">' + p[3] + '</span></span><span class="p">' + p[4] + '</span></li>';
    }).join('') + '</ul></section>';
}

addEventListener('DOMContentLoaded', renderMock);
