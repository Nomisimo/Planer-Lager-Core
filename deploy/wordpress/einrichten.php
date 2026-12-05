<?php
// Läuft per PHP-CLI im WordPress-Container (deploy/oracle/server.sh), nie über das Web.
//   php einrichten.php installieren   – einmalig installieren (Admin-Passwort über stdin), Einstellungen setzen, claude-test anlegen
//   php einrichten.php passwort       – neues Passwort (stdin) für „admin“ setzen
// Gibt nie Passwörter aus.
if (PHP_SAPI !== 'cli') exit(1);
$modus = $argv[1] ?? 'installieren';
$pw = trim((string) fgets(STDIN));
if (strlen($pw) < 16) { fwrite(STDERR, "Passwort fehlt (stdin)\n"); exit(1); }
$_SERVER['HTTP_HOST'] = parse_url(getenv('PL_WP_URL'), PHP_URL_HOST);
$_SERVER['HTTPS'] = 'on';
define('WP_INSTALLING', true);
require '/var/www/html/wordpress/wp-load.php';
require_once ABSPATH . 'wp-admin/includes/upgrade.php';
require_once ABSPATH . 'wp-includes/pluggable.php';

if ($modus === 'passwort') {
  $u = get_user_by('login', 'admin');
  if (!$u) { fwrite(STDERR, "Benutzer admin fehlt\n"); exit(1); }
  wp_set_password($pw, $u->ID);
  echo "Passwort für admin neu gesetzt.\n";
  exit(0);
}

if (!is_blog_installed()) {
  wp_install('Scrollplaner Test', 'admin', 'admin@example.com', false, '', $pw, 'de_DE');
  echo "WordPress installiert.\n";
} else {
  echo "WordPress war schon installiert.\n";
}
update_option('blog_public', '0');                 // Suchmaschinen aussperren
update_option('permalink_structure', '/%postname%/');
update_option('timezone_string', 'Europe/Berlin');
update_option('date_format', 'd.m.Y');

if (!get_user_by('login', 'claude-test')) {
  wp_insert_user(['user_login' => 'claude-test', 'user_pass' => wp_generate_password(40, true, true),
    'user_email' => 'claude-test@example.com', 'display_name' => 'Claude (Testzugang)', 'role' => 'administrator']);
  echo "Benutzer claude-test angelegt.\n";
}

// Deutsche Oberfläche (nicht kritisch, braucht Netz zu wordpress.org)
if (get_option('WPLANG') !== 'de_DE' || !file_exists(WP_LANG_DIR . '/de_DE.mo')) {
  require_once ABSPATH . 'wp-admin/includes/translation-install.php';
  require_once ABSPATH . 'wp-admin/includes/file.php';
  $sprache = wp_download_language_pack('de_DE');
  if ($sprache) { update_option('WPLANG', $sprache); echo "Sprache: $sprache\n"; } else { echo "Sprachpaket nicht geladen (egal).\n"; }
}
echo "WordPress-Version: " . get_bloginfo('version') . "\n";
