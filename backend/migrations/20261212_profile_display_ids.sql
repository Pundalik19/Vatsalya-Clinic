-- Add a numeric, human-readable profile identifier without changing UUID references.
ALTER TABLE profiles
  ADD COLUMN id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT UNIQUE AFTER user_id;
