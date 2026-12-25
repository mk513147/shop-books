-- 0022_whatsapp_report_recipients
--
-- Monthly reports can also go to a WhatsApp number. A recipient (and each delivery) has exactly one
-- address: an e-mail address or a phone number in international form (+919876543210).
-- Additive: existing rows keep their e-mail address and stay valid; no row is changed.

ALTER TABLE report_recipients
  ALTER COLUMN email DROP NOT NULL,
  ADD COLUMN phone text,
  ADD CONSTRAINT report_recipients_phone_valid CHECK (phone IS NULL OR phone ~ '^\+[1-9][0-9]{7,14}$'),
  ADD CONSTRAINT report_recipients_one_address CHECK (num_nonnulls(email, phone) = 1);

-- No duplicate ACTIVE numbers (same rule as for e-mail addresses).
CREATE UNIQUE INDEX report_recipients_active_phone_unique ON report_recipients (phone) WHERE is_active;

ALTER TABLE report_deliveries
  ALTER COLUMN recipient_email DROP NOT NULL,
  ADD COLUMN recipient_phone text,
  ADD CONSTRAINT report_deliveries_one_address CHECK (num_nonnulls(recipient_email, recipient_phone) = 1),
  ADD CONSTRAINT report_deliveries_unique_phone UNIQUE (job_id, recipient_phone);

-- As in 0009, but the address may now be NULL (IS DISTINCT FROM) and covers the phone number.
CREATE OR REPLACE FUNCTION guard_report_delivery_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status IN ('sent', 'simulated') AND NEW.status <> OLD.status THEN
    RAISE EXCEPTION 'a delivered report cannot change state again' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.job_id <> OLD.job_id
     OR NEW.recipient_email IS DISTINCT FROM OLD.recipient_email
     OR NEW.recipient_phone IS DISTINCT FROM OLD.recipient_phone THEN
    RAISE EXCEPTION 'delivery job and recipient are fixed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
