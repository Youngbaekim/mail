/**
 * YB-Mail 열쇠 교환소 (Google Apps Script 웹 앱)
 * - 브라우저·안드로이드의 YB-Mail이 Google 로그인 코드를 갱신 열쇠로 바꾸고, 1시간마다 새 접근 토큰을 받을 때 사용
 * - 클라이언트 보안 비밀은 이 스크립트의 '스크립트 속성'에만 보관 (코드에는 없음)
 * - 갱신 열쇠·토큰은 여기에 저장하지 않음 (요청을 Google에 전달만 함)
 *
 * 설정: 프로젝트 설정(⚙) → 스크립트 속성 → CLIENT_ID, CLIENT_SECRET 추가
 * 배포: 배포 → 새 배포 → 유형 '웹 앱' → 실행 사용자 '나' · 액세스 권한 '모든 사용자'
 */
var ALLOWED_REDIRECTS = ['https://youngbaekim.github.io/mail/oauth.html'];

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (x) { return out_({ error: 'bad_request' }); }
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('CLIENT_ID'), secret = props.getProperty('CLIENT_SECRET');
  if (req.op === 'ping') return out_({ ok: true, configured: !!(id && secret) });
  if (!id || !secret) return out_({ error: 'relay_not_configured' });
  var payload;
  if (req.op === 'exchange') {
    if (ALLOWED_REDIRECTS.indexOf(req.redirect_uri) < 0) return out_({ error: 'bad_redirect' });
    payload = { grant_type: 'authorization_code', code: req.code, redirect_uri: req.redirect_uri, client_id: id, client_secret: secret };
    if (req.code_verifier) payload.code_verifier = req.code_verifier;
  } else if (req.op === 'refresh') {
    if (!req.refresh_token) return out_({ error: 'bad_request' });
    payload = { grant_type: 'refresh_token', refresh_token: req.refresh_token, client_id: id, client_secret: secret };
  } else {
    return out_({ error: 'bad_op' });
  }
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', { method: 'post', payload: payload, muteHttpExceptions: true });
  var j;
  try { j = JSON.parse(r.getContentText()); } catch (x) { j = { error: 'bad_response' }; }
  delete j.id_token;
  return out_(j);
}

function doGet() { return out_({ ok: true, service: 'YB-Mail token relay' }); }

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
