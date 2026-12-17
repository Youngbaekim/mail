// YB-Mail 설정값
// CLIENT_ID: Google Cloud 콘솔 → Google 인증 플랫폼 → 클라이언트에서 만든 "웹 애플리케이션" OAuth 클라이언트 ID
//  - 비밀번호가 아닌 공개 식별값이므로 공개 저장소에 넣어도 됩니다(승인된 주소에서만 동작).
//  - 비워 두면 앱 첫 화면에서 직접 붙여넣을 수 있습니다(그 기기에만 저장).
export const CLIENT_ID = '464114113553-h7i144oehp2besm28qk56cvjjsk8lt0r.apps.googleusercontent.com';

// 읽기·보관·라벨 변경·보내기·임시 저장 권한 (영구 삭제는 불가 → 삭제는 휴지통 이동)
// + 필터 설정 권한(보낸 사람 차단)
export const SCOPES = 'https://www.googleapis.com/auth/gmail.modify https://www.googleapis.com/auth/gmail.settings.basic';

// 주소록 검색 권한 (읽기 전용, 선택) — 내 연락처 · 기타 연락처 · 학교 디렉터리
// 메일 권한과 따로 동의받음(없어도 메일은 그대로 동작)
export const PEOPLE_SCOPES = [
  'https://www.googleapis.com/auth/contacts.readonly',
  'https://www.googleapis.com/auth/contacts.other.readonly',
  'https://www.googleapis.com/auth/directory.readonly',
];

// 계정 표시 색 (추가 순서대로)
export const ACCOUNT_COLORS = ['#2f6fd6', '#d9822b', '#2a9d6a', '#a24fc4'];

// 웹(브라우저·안드로이드)에서 연결을 계속 유지하기 위한 '열쇠 교환소' (Google Apps Script 웹 앱 주소)
//  - 비밀값(클라이언트 보안 비밀)은 Apps Script의 스크립트 속성에만 보관 → 여기에는 주소만 (공개돼도 무방)
//  - 비워 두면 ⚙ → 연결 유지 설정에서 기기별로 넣을 수 있음. 둘 다 없으면 예전처럼 1시간마다 연결
export const TOKEN_RELAY = 'https://script.google.com/macros/s/AKfycbyUsa4pnbtduOvIpI07yr8xwIA3ZKcoVXJQcLhNDGFJFlli7vh31XyyxvPEg1bDaLNW/exec';
// 로그인 후 돌아올 주소: 실제 서비스에서는 https://youngbaekim.github.io/mail/oauth.html (Google 콘솔 '승인된 리디렉션 URI'에 등록)
export const OAUTH_REDIRECT = typeof location !== 'undefined' ? `${location.origin}${import.meta.env.BASE_URL}oauth.html` : '';
