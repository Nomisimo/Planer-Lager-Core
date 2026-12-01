-- HANDY-07: Handy-Scanner pro Benutzer freischalten (Admin in Verwaltung → Benutzer). Admins dürfen immer.
ALTER TABLE benutzer ADD COLUMN handy_scanner boolean NOT NULL DEFAULT false;
