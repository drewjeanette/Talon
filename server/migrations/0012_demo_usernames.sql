-- The shared demo logins use bare usernames (admin, supervisor, student)
-- instead of @tntech.edu addresses, which belonged to real university
-- mailboxes. Every other account still needs a lowercase @tntech.edu email.
DROP TRIGGER IF EXISTS users_tntech_email_insert;
DROP TRIGGER IF EXISTS users_tntech_email_update;

CREATE TRIGGER users_tntech_email_insert
BEFORE INSERT ON users
FOR EACH ROW
WHEN NEW.email NOT IN ('admin', 'supervisor', 'student')
  AND (NEW.email <> lower(trim(NEW.email)) OR substr(NEW.email, -11) <> '@tntech.edu')
BEGIN
  SELECT RAISE(ABORT, 'users.email must be a lowercase @tntech.edu address');
END;

CREATE TRIGGER users_tntech_email_update
BEFORE UPDATE OF email ON users
FOR EACH ROW
WHEN NEW.email NOT IN ('admin', 'supervisor', 'student')
  AND (NEW.email <> lower(trim(NEW.email)) OR substr(NEW.email, -11) <> '@tntech.edu')
BEGIN
  SELECT RAISE(ABORT, 'users.email must be a lowercase @tntech.edu address');
END;

-- Keep the three demo accounts; only their email addresses go away.
UPDATE users SET email = 'admin', updated_at = unixepoch() WHERE email = 'admin@tntech.edu';
UPDATE users SET email = 'supervisor', updated_at = unixepoch() WHERE email = 'supervisor@tntech.edu';
UPDATE users SET email = 'student', updated_at = unixepoch() WHERE email = 'student@tntech.edu';

-- Remove the other fictional seed accounts (made-up @tntech.edu addresses)
-- and their test records, where they exist. No-op on a fresh database.
UPDATE audit_logs SET user_id = NULL WHERE user_id IN (SELECT id FROM users WHERE email IN ('supervisor2@tntech.edu', 'sophia.wells@tntech.edu', 'robert.hale@tntech.edu', 'christopher.lane@tntech.edu', 'elizabeth.park@tntech.edu', 'william.turner@tntech.edu', 'katherine.diaz@tntech.edu', 'richard.moss@tntech.edu'));
UPDATE time_entries SET edited_by_id = NULL WHERE edited_by_id IN (SELECT id FROM users WHERE email IN ('supervisor2@tntech.edu', 'sophia.wells@tntech.edu', 'robert.hale@tntech.edu', 'christopher.lane@tntech.edu', 'elizabeth.park@tntech.edu', 'william.turner@tntech.edu', 'katherine.diaz@tntech.edu', 'richard.moss@tntech.edu'));
UPDATE time_entry_change_requests SET reviewer_id = NULL WHERE reviewer_id IN (SELECT id FROM users WHERE email IN ('supervisor2@tntech.edu', 'sophia.wells@tntech.edu', 'robert.hale@tntech.edu', 'christopher.lane@tntech.edu', 'elizabeth.park@tntech.edu', 'william.turner@tntech.edu', 'katherine.diaz@tntech.edu', 'richard.moss@tntech.edu'));
DELETE FROM time_entry_change_requests WHERE user_id IN (SELECT id FROM users WHERE email IN ('supervisor2@tntech.edu', 'sophia.wells@tntech.edu', 'robert.hale@tntech.edu', 'christopher.lane@tntech.edu', 'elizabeth.park@tntech.edu', 'william.turner@tntech.edu', 'katherine.diaz@tntech.edu', 'richard.moss@tntech.edu'));
DELETE FROM time_entries WHERE user_id IN (SELECT id FROM users WHERE email IN ('supervisor2@tntech.edu', 'sophia.wells@tntech.edu', 'robert.hale@tntech.edu', 'christopher.lane@tntech.edu', 'elizabeth.park@tntech.edu', 'william.turner@tntech.edu', 'katherine.diaz@tntech.edu', 'richard.moss@tntech.edu'));
UPDATE pay_stubs SET finalized_by_id = NULL WHERE finalized_by_id IN (SELECT id FROM users WHERE email IN ('supervisor2@tntech.edu', 'sophia.wells@tntech.edu', 'robert.hale@tntech.edu', 'christopher.lane@tntech.edu', 'elizabeth.park@tntech.edu', 'william.turner@tntech.edu', 'katherine.diaz@tntech.edu', 'richard.moss@tntech.edu'));
UPDATE pay_stubs SET reviewed_by_id = NULL WHERE reviewed_by_id IN (SELECT id FROM users WHERE email IN ('supervisor2@tntech.edu', 'sophia.wells@tntech.edu', 'robert.hale@tntech.edu', 'christopher.lane@tntech.edu', 'elizabeth.park@tntech.edu', 'william.turner@tntech.edu', 'katherine.diaz@tntech.edu', 'richard.moss@tntech.edu'));
UPDATE pay_stubs SET flagged_by_id = NULL WHERE flagged_by_id IN (SELECT id FROM users WHERE email IN ('supervisor2@tntech.edu', 'sophia.wells@tntech.edu', 'robert.hale@tntech.edu', 'christopher.lane@tntech.edu', 'elizabeth.park@tntech.edu', 'william.turner@tntech.edu', 'katherine.diaz@tntech.edu', 'richard.moss@tntech.edu'));
DELETE FROM pay_stubs WHERE user_id IN (SELECT id FROM users WHERE email IN ('supervisor2@tntech.edu', 'sophia.wells@tntech.edu', 'robert.hale@tntech.edu', 'christopher.lane@tntech.edu', 'elizabeth.park@tntech.edu', 'william.turner@tntech.edu', 'katherine.diaz@tntech.edu', 'richard.moss@tntech.edu'));
DELETE FROM report_runs WHERE requested_by_id IN (SELECT id FROM users WHERE email IN ('supervisor2@tntech.edu', 'sophia.wells@tntech.edu', 'robert.hale@tntech.edu', 'christopher.lane@tntech.edu', 'elizabeth.park@tntech.edu', 'william.turner@tntech.edu', 'katherine.diaz@tntech.edu', 'richard.moss@tntech.edu'));
UPDATE app_settings SET updated_by_id = NULL WHERE updated_by_id IN (SELECT id FROM users WHERE email IN ('supervisor2@tntech.edu', 'sophia.wells@tntech.edu', 'robert.hale@tntech.edu', 'christopher.lane@tntech.edu', 'elizabeth.park@tntech.edu', 'william.turner@tntech.edu', 'katherine.diaz@tntech.edu', 'richard.moss@tntech.edu'));
DELETE FROM users WHERE email IN ('supervisor2@tntech.edu', 'sophia.wells@tntech.edu', 'robert.hale@tntech.edu', 'christopher.lane@tntech.edu', 'elizabeth.park@tntech.edu', 'william.turner@tntech.edu', 'katherine.diaz@tntech.edu', 'richard.moss@tntech.edu');
