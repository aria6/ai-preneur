-- Social Media Manager AIgent gets its own permissions (it used pm_hq.view / pm_hq.manage).
-- Rows are inserted here so deploys that only run migrations have them; `pnpm db:seed`
-- keeps category/description in sync afterwards. Roles that could reach the page through
-- PM HQ keep that access, so nobody loses it on upgrade.
INSERT INTO "permissions" ("key", "category", "description") VALUES
  ('social.manager.view', 'Social Media AIgency', 'Melihat campaign, strategi, kalender konten, video, dan hasil review.'),
  ('social.manager.manage', 'Social Media AIgency', 'Menyetujui strategi dan kalender, mereview konten, membuat video, dan menghubungkan akun campaign.')
ON CONFLICT ("key") DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT "role_id", 'social.manager.view' FROM "role_permissions" WHERE "permission_key" = 'pm_hq.view'
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "role_permissions" ("role_id", "permission_key")
SELECT "role_id", 'social.manager.manage' FROM "role_permissions" WHERE "permission_key" = 'pm_hq.manage'
ON CONFLICT DO NOTHING;
