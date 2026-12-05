<?php
/**
 * Plugin Name: Planer Testzugang
 * Description: Nur Testserver. „Authorization: Bearer <LAGER_TEST_TOKEN>“ meldet den Administrator „claude-test“ an
 *              (REST-API und wp-login.php), wie der Testmodus des Lager-Servers. Ohne PL_TEST_TOKEN (≥ 32 Zeichen) wirkungslos.
 */
if (!defined('ABSPATH')) exit;

function pl_test_token_ok() {
  static $ok = null;
  if ($ok !== null) return $ok;
  $soll = getenv('PL_TEST_TOKEN');
  $h = $_SERVER['HTTP_AUTHORIZATION'] ?? ($_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '');
  if ($h === '' && function_exists('getallheaders')) {
    foreach (getallheaders() as $k => $v) if (strcasecmp($k, 'Authorization') === 0) $h = $v;
  }
  $ok = is_string($soll) && strlen($soll) >= 32 && preg_match('/^Bearer\s+(\S+)$/i', (string) $h, $m) === 1 && hash_equals($soll, $m[1]);
  return $ok;
}

function pl_test_benutzer_id() {
  $u = get_user_by('login', 'claude-test');
  return $u ? (int) $u->ID : 0;
}

// Ein angemeldeter Benutzer (Cookie, Anwendungspasswort) geht immer vor.
add_filter('determine_current_user', function ($id) {
  if ($id) return $id;
  return pl_test_token_ok() ? (pl_test_benutzer_id() ?: $id) : $id;
}, 30);

// Browser (z. B. Playwright über einen Proxy, der den Token setzt): wp-login.php meldet direkt an.
add_action('login_init', function () {
  if (!pl_test_token_ok() || !($id = pl_test_benutzer_id())) return;
  if (isset($_GET['action']) && $_GET['action'] === 'logout') return;
  wp_set_auth_cookie($id, false, is_ssl());
  wp_safe_redirect(!empty($_GET['redirect_to']) ? wp_unslash($_GET['redirect_to']) : admin_url());
  exit;
});
