-- Empty MySQL schema only; no user or patient records are included.
SET FOREIGN_KEY_CHECKS=0;

CREATE TABLE `api_tokens` (
  `token_hash` char(64) NOT NULL,
  `user_id` char(36) NOT NULL,
  `expires_at` datetime NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `appointments` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `clinic_id` bigint(20) UNSIGNED NOT NULL,
  `patient_id` bigint(20) UNSIGNED NOT NULL,
  `created_by` char(36) DEFAULT NULL,
  `appointment_at` datetime NOT NULL,
  `status` enum('confirmed','completed','cancelled','no_show') NOT NULL DEFAULT 'confirmed',
  `email_reminder` tinyint(1) NOT NULL DEFAULT 0,
  `email_sent_at` datetime DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `service_type` enum('OPD','ENDOSCOPY','MINOR_S1','MAJOR_S2') NOT NULL DEFAULT 'OPD',
  `medipoly_appointment_id` varchar(64) DEFAULT NULL,
  `medipoly_patient_id` varchar(64) DEFAULT NULL,
  `medipoly_token_no` varchar(32) DEFAULT NULL,
  `medipoly_sync_status` enum('not_applicable','synced','failed') NOT NULL DEFAULT 'not_applicable',
  `medipoly_sync_message` varchar(500) DEFAULT NULL,
  `medipoly_callback_updated_at` datetime DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `appointment_blocks` (
  `id` char(36) NOT NULL,
  `clinic_id` bigint(20) UNSIGNED DEFAULT NULL,
  `starts_at` datetime NOT NULL,
  `ends_at` datetime NOT NULL,
  `reason` varchar(160) DEFAULT NULL,
  `created_by` char(36) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `appointment_email_reminders` (
  `id` char(36) NOT NULL,
  `appointment_id` bigint(20) UNSIGNED NOT NULL,
  `scheduled_for` datetime NOT NULL,
  `status` enum('pending','processing','sent','failed','cancelled') NOT NULL DEFAULT 'pending',
  `attempt_count` tinyint(3) UNSIGNED NOT NULL DEFAULT 0,
  `processing_started_at` datetime DEFAULT NULL,
  `sent_at` datetime DEFAULT NULL,
  `last_error` varchar(1000) DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `appointment_waitlist` (
  `id` char(36) NOT NULL,
  `clinic_id` bigint(20) UNSIGNED NOT NULL,
  `patient_id` bigint(20) UNSIGNED NOT NULL,
  `created_by` char(36) NOT NULL,
  `appointment_at` datetime NOT NULL,
  `service_type` enum('OPD','ENDOSCOPY','MINOR_S1','MAJOR_S2') NOT NULL DEFAULT 'OPD',
  `email_reminder` tinyint(1) NOT NULL DEFAULT 0,
  `status` enum('queued','booked','cancelled') NOT NULL DEFAULT 'queued',
  `booked_appointment_id` bigint(20) UNSIGNED DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `app_counters` (
  `counter_name` varchar(32) NOT NULL,
  `counter_value` bigint(20) UNSIGNED NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `auth_attempts` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `ip_hash` char(64) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `case_types` (
  `id` int(10) UNSIGNED NOT NULL,
  `category` enum('consultation','procedures','surgeries') NOT NULL,
  `name` varchar(120) NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `clinics` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `slug` varchar(40) NOT NULL,
  `name` varchar(120) NOT NULL,
  `address` varchar(255) NOT NULL,
  `phone` varchar(32) NOT NULL,
  `map_url` varchar(500) NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1,
  `max_daily_bookings` smallint(5) UNSIGNED NOT NULL DEFAULT 20,
  `slot_duration_minutes` tinyint(3) UNSIGNED NOT NULL DEFAULT 30,
  `appointments_per_slot` smallint(5) UNSIGNED NOT NULL DEFAULT 2,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `default_fee` decimal(12,2) NOT NULL DEFAULT 0.00,
  `default_discount_percent` decimal(5,2) NOT NULL DEFAULT 0.00,
  `doctor_percentage` decimal(5,2) NOT NULL DEFAULT 0.00
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `clinic_capacity_changes` (
  `id` char(36) NOT NULL,
  `clinic_id` bigint(20) UNSIGNED NOT NULL,
  `changed_by` char(36) NOT NULL,
  `previous_limit` smallint(5) UNSIGNED NOT NULL,
  `new_limit` smallint(5) UNSIGNED NOT NULL,
  `changed_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `clinic_schedules` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `clinic_id` bigint(20) UNSIGNED NOT NULL,
  `day_of_week` tinyint(3) UNSIGNED NOT NULL,
  `session_number` tinyint(3) UNSIGNED NOT NULL DEFAULT 1,
  `opens_at` time NOT NULL,
  `closes_at` time NOT NULL,
  `is_active` tinyint(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `contact_messages` (
  `id` char(36) NOT NULL,
  `full_name` varchar(120) NOT NULL,
  `email` varchar(190) DEFAULT NULL,
  `message` text NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `contact_message_replies` (
  `id` char(36) NOT NULL,
  `contact_message_id` char(36) NOT NULL,
  `author_id` char(36) NOT NULL,
  `message` text NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `doctor_tasks` (
  `id` char(36) NOT NULL,
  `created_by` char(36) NOT NULL,
  `title` varchar(160) NOT NULL,
  `notes` text NOT NULL,
  `due_at` datetime NOT NULL,
  `reminder_at` datetime DEFAULT NULL,
  `is_complete` tinyint(1) NOT NULL DEFAULT 0,
  `completed_at` datetime DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `expenses` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `clinic_id` bigint(20) UNSIGNED DEFAULT NULL,
  `entered_by` char(36) NOT NULL,
  `category` varchar(80) NOT NULL,
  `description` varchar(255) NOT NULL,
  `amount` decimal(12,2) NOT NULL,
  `spent_at` datetime NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `otp_challenges` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `phone` varchar(16) NOT NULL,
  `code_hash` char(64) NOT NULL,
  `expires_at` datetime NOT NULL,
  `attempts` tinyint(3) UNSIGNED NOT NULL DEFAULT 0,
  `consumed_at` datetime DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `patients` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `patient_code` varchar(24) NOT NULL,
  `owner_user_id` char(36) DEFAULT NULL,
  `created_by` char(36) DEFAULT NULL,
  `full_name` varchar(120) NOT NULL,
  `phone` varchar(32) DEFAULT NULL,
  `email` varchar(254) DEFAULT NULL,
  `relationship` varchar(80) NOT NULL DEFAULT 'self',
  `date_of_birth` date DEFAULT NULL,
  `age_years` smallint(5) UNSIGNED DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `clinic_id` bigint(20) UNSIGNED DEFAULT NULL,
  `height_cm` decimal(5,2) DEFAULT NULL,
  `weight_kg` decimal(5,2) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `patient_records` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `patient_id` bigint(20) UNSIGNED NOT NULL,
  `clinic_id` bigint(20) UNSIGNED NOT NULL,
  `case_type_id` int(10) UNSIGNED DEFAULT NULL,
  `created_by` char(36) NOT NULL,
  `visited_at` datetime NOT NULL,
  `chief_complaint` text NOT NULL,
  `history` text NOT NULL,
  `diagnosis` text NOT NULL,
  `treatment_plan` text NOT NULL,
  `clinical_notes` text NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `height_cm` decimal(5,2) DEFAULT NULL,
  `weight_kg` decimal(5,2) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `profiles` (
  `user_id` char(36) NOT NULL,
  `full_name` varchar(120) DEFAULT NULL,
  `phone` varchar(16) NOT NULL,
  `role` enum('patient','doctor','admin') NOT NULL DEFAULT 'patient',
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `password_hash` varchar(255) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `record_attachments` (
  `id` char(36) NOT NULL,
  `record_id` bigint(20) UNSIGNED NOT NULL,
  `patient_id` bigint(20) UNSIGNED NOT NULL,
  `created_by` char(36) NOT NULL,
  `object_path` varchar(255) NOT NULL,
  `file_name` varchar(255) NOT NULL,
  `mime_type` varchar(100) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `revenue_entries` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `invoice_number` varchar(24) NOT NULL,
  `clinic_id` bigint(20) UNSIGNED NOT NULL,
  `patient_id` bigint(20) UNSIGNED DEFAULT NULL,
  `record_id` bigint(20) UNSIGNED DEFAULT NULL,
  `entered_by` char(36) NOT NULL,
  `amount` decimal(12,2) NOT NULL,
  `payment_status` enum('pending','paid') NOT NULL DEFAULT 'pending',
  `payment_mode` enum('cash','online') DEFAULT NULL,
  `description` varchar(255) NOT NULL DEFAULT 'Consultation',
  `paid_at` datetime DEFAULT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp(),
  `gross_amount` decimal(12,2) NOT NULL DEFAULT 0.00,
  `discount_amount` decimal(12,2) NOT NULL DEFAULT 0.00,
  `amount_paid` decimal(12,2) NOT NULL DEFAULT 0.00,
  `balance_amount` decimal(12,2) NOT NULL DEFAULT 0.00,
  `doctor_percentage` decimal(5,2) NOT NULL DEFAULT 0.00,
  `doctor_share` decimal(12,2) NOT NULL DEFAULT 0.00,
  `payment_remarks` varchar(500) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `security_audit_events` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `actor_id` char(36) NOT NULL,
  `action` varchar(64) NOT NULL,
  `patient_id` bigint(20) UNSIGNED NOT NULL,
  `occurred_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `seminars` (
  `id` bigint(20) UNSIGNED NOT NULL,
  `title` varchar(160) NOT NULL,
  `seminar_at` datetime NOT NULL,
  `slots` smallint(5) UNSIGNED NOT NULL,
  `created_by` char(36) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE `seminar_registrations` (
  `id` char(36) NOT NULL,
  `seminar_id` bigint(20) UNSIGNED NOT NULL,
  `full_name` varchar(120) NOT NULL,
  `semester` varchar(40) NOT NULL,
  `mobile` varchar(16) NOT NULL,
  `created_at` timestamp NOT NULL DEFAULT current_timestamp()
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE `api_tokens`
  ADD PRIMARY KEY (`token_hash`),
  ADD KEY `api_tokens_expiry_idx` (`expires_at`),
  ADD KEY `api_tokens_user_fk` (`user_id`);

ALTER TABLE `appointments`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `appointments_medipoly_id_unique` (`medipoly_appointment_id`),
  ADD KEY `appointments_creator_date_idx` (`created_by`,`appointment_at`),
  ADD KEY `appointments_clinic_date_idx` (`clinic_id`,`appointment_at`),
  ADD KEY `appointments_public_slot_idx` (`tenant_id`,`clinic_id`,`appointment_at`,`status`),
  ADD KEY `appointments_patient_fk` (`patient_id`);

ALTER TABLE `appointment_blocks`
  ADD PRIMARY KEY (`id`),
  ADD KEY `appointment_blocks_window_idx` (`clinic_id`,`starts_at`,`ends_at`),
  ADD KEY `appointment_blocks_public_window_idx` (`tenant_id`,`clinic_id`,`starts_at`,`ends_at`),
  ADD KEY `appointment_blocks_creator_fk` (`created_by`);

ALTER TABLE `appointment_email_reminders`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `appointment_id` (`appointment_id`),
  ADD KEY `appointment_reminders_due_idx` (`status`,`scheduled_for`);

ALTER TABLE `appointment_waitlist`
  ADD PRIMARY KEY (`id`),
  ADD KEY `appointment_waitlist_slot_idx` (`clinic_id`,`appointment_at`,`status`,`created_at`),
  ADD KEY `appointment_waitlist_user_idx` (`created_by`,`status`,`created_at`),
  ADD KEY `appointment_waitlist_patient_fk` (`patient_id`);

ALTER TABLE `app_counters`
  ADD PRIMARY KEY (`counter_name`);

ALTER TABLE `auth_attempts`
  ADD PRIMARY KEY (`id`),
  ADD KEY `auth_attempts_ip_created_idx` (`ip_hash`,`created_at`),
  ADD KEY `auth_attempts_created_idx` (`created_at`);

ALTER TABLE `case_types`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `case_types_category_name_unique` (`category`,`name`);

ALTER TABLE `clinics`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `slug` (`slug`);

ALTER TABLE `clinic_capacity_changes`
  ADD PRIMARY KEY (`id`),
  ADD KEY `clinic_capacity_clinic_fk` (`clinic_id`),
  ADD KEY `clinic_capacity_user_fk` (`changed_by`);

ALTER TABLE `clinic_schedules`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `clinic_schedule_unique` (`clinic_id`,`day_of_week`,`session_number`),
  ADD KEY `clinic_schedules_public_day_idx` (`tenant_id`,`clinic_id`,`day_of_week`,`is_active`,`opens_at`);

ALTER TABLE `contact_messages`
  ADD PRIMARY KEY (`id`),
  ADD KEY `contact_messages_created_idx` (`created_at`);

ALTER TABLE `contact_message_replies`
  ADD PRIMARY KEY (`id`),
  ADD KEY `contact_replies_author_fk` (`author_id`),
  ADD KEY `contact_replies_message_idx` (`contact_message_id`,`created_at`);

ALTER TABLE `doctor_tasks`
  ADD PRIMARY KEY (`id`),
  ADD KEY `doctor_tasks_due_idx` (`due_at`,`is_complete`),
  ADD KEY `doctor_tasks_creator_fk` (`created_by`);

ALTER TABLE `expenses`
  ADD PRIMARY KEY (`id`),
  ADD KEY `expenses_clinic_spent_idx` (`clinic_id`,`spent_at`),
  ADD KEY `expenses_creator_fk` (`entered_by`);

ALTER TABLE `otp_challenges`
  ADD PRIMARY KEY (`id`),
  ADD KEY `otp_phone_created_idx` (`phone`,`created_at`);

ALTER TABLE `patients`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `patient_code` (`patient_code`),
  ADD KEY `patients_owner_created_idx` (`owner_user_id`,`created_at`),
  ADD KEY `patients_name_idx` (`full_name`),
  ADD KEY `patients_phone_idx` (`phone`),
  ADD KEY `patients_public_identity_idx` (`tenant_id`,`phone`,`relationship`,`full_name`),
  ADD KEY `patients_creator_fk` (`created_by`);

ALTER TABLE `patient_records`
  ADD PRIMARY KEY (`id`),
  ADD KEY `patient_records_history_idx` (`patient_id`,`visited_at`),
  ADD KEY `patient_records_clinic_fk` (`clinic_id`),
  ADD KEY `patient_records_creator_fk` (`created_by`),
  ADD KEY `patient_records_case_type_idx` (`case_type_id`,`visited_at`);

ALTER TABLE `profiles`
  ADD PRIMARY KEY (`user_id`),
  ADD UNIQUE KEY `phone` (`phone`);

ALTER TABLE `record_attachments`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `object_path` (`object_path`),
  ADD KEY `record_attachments_record_idx` (`record_id`),
  ADD KEY `record_attachments_patient_fk` (`patient_id`),
  ADD KEY `record_attachments_creator_fk` (`created_by`);

ALTER TABLE `revenue_entries`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `invoice_number` (`invoice_number`),
  ADD KEY `revenue_paid_idx` (`paid_at`),
  ADD KEY `revenue_clinic_paid_idx` (`clinic_id`,`paid_at`),
  ADD KEY `revenue_status_paid_idx` (`payment_status`,`paid_at`),
  ADD KEY `revenue_patient_fk` (`patient_id`),
  ADD KEY `revenue_record_fk` (`record_id`),
  ADD KEY `revenue_creator_fk` (`entered_by`);

ALTER TABLE `security_audit_events`
  ADD PRIMARY KEY (`id`),
  ADD KEY `security_audit_patient_idx` (`patient_id`,`occurred_at`),
  ADD KEY `security_audit_actor_fk` (`actor_id`);

ALTER TABLE `seminars`
  ADD PRIMARY KEY (`id`),
  ADD KEY `seminars_date_idx` (`seminar_at`),
  ADD KEY `seminars_creator_fk` (`created_by`);

ALTER TABLE `seminar_registrations`
  ADD PRIMARY KEY (`id`),
  ADD UNIQUE KEY `seminar_registration_mobile_unique` (`seminar_id`,`mobile`),
  ADD KEY `seminar_registrations_seminar_idx` (`seminar_id`,`created_at`);

ALTER TABLE `auth_attempts`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

ALTER TABLE `appointments`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

ALTER TABLE `case_types`
  MODIFY `id` int(10) UNSIGNED NOT NULL AUTO_INCREMENT;

ALTER TABLE `clinics`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

ALTER TABLE `clinic_schedules`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

ALTER TABLE `expenses`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

ALTER TABLE `otp_challenges`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

ALTER TABLE `patients`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

ALTER TABLE `patient_records`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

ALTER TABLE `revenue_entries`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

ALTER TABLE `security_audit_events`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

ALTER TABLE `seminars`
  MODIFY `id` bigint(20) UNSIGNED NOT NULL AUTO_INCREMENT;

ALTER TABLE `api_tokens`
  ADD CONSTRAINT `api_tokens_user_fk` FOREIGN KEY (`user_id`) REFERENCES `profiles` (`user_id`) ON DELETE CASCADE;

ALTER TABLE `appointments`
  ADD CONSTRAINT `appointments_clinic_fk` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`),
  ADD CONSTRAINT `appointments_creator_fk` FOREIGN KEY (`created_by`) REFERENCES `profiles` (`user_id`),
  ADD CONSTRAINT `appointments_patient_fk` FOREIGN KEY (`patient_id`) REFERENCES `patients` (`id`);

ALTER TABLE `appointment_blocks`
  ADD CONSTRAINT `appointment_blocks_clinic_fk` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `appointment_blocks_creator_fk` FOREIGN KEY (`created_by`) REFERENCES `profiles` (`user_id`);

ALTER TABLE `appointment_email_reminders`
  ADD CONSTRAINT `appointment_reminders_appointment_fk` FOREIGN KEY (`appointment_id`) REFERENCES `appointments` (`id`) ON DELETE CASCADE;

ALTER TABLE `appointment_waitlist`
  ADD CONSTRAINT `appointment_waitlist_clinic_fk` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`),
  ADD CONSTRAINT `appointment_waitlist_creator_fk` FOREIGN KEY (`created_by`) REFERENCES `profiles` (`user_id`),
  ADD CONSTRAINT `appointment_waitlist_patient_fk` FOREIGN KEY (`patient_id`) REFERENCES `patients` (`id`);

ALTER TABLE `clinic_capacity_changes`
  ADD CONSTRAINT `clinic_capacity_clinic_fk` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`),
  ADD CONSTRAINT `clinic_capacity_user_fk` FOREIGN KEY (`changed_by`) REFERENCES `profiles` (`user_id`);

ALTER TABLE `clinic_schedules`
  ADD CONSTRAINT `clinic_schedules_clinic_fk` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`) ON DELETE CASCADE;

ALTER TABLE `contact_message_replies`
  ADD CONSTRAINT `contact_replies_author_fk` FOREIGN KEY (`author_id`) REFERENCES `profiles` (`user_id`),
  ADD CONSTRAINT `contact_replies_message_fk` FOREIGN KEY (`contact_message_id`) REFERENCES `contact_messages` (`id`) ON DELETE CASCADE;

ALTER TABLE `doctor_tasks`
  ADD CONSTRAINT `doctor_tasks_creator_fk` FOREIGN KEY (`created_by`) REFERENCES `profiles` (`user_id`);

ALTER TABLE `expenses`
  ADD CONSTRAINT `expenses_clinic_fk` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`),
  ADD CONSTRAINT `expenses_creator_fk` FOREIGN KEY (`entered_by`) REFERENCES `profiles` (`user_id`);

ALTER TABLE `patients`
  ADD CONSTRAINT `patients_creator_fk` FOREIGN KEY (`created_by`) REFERENCES `profiles` (`user_id`),
  ADD CONSTRAINT `patients_owner_fk` FOREIGN KEY (`owner_user_id`) REFERENCES `profiles` (`user_id`) ON DELETE SET NULL;

ALTER TABLE `patient_records`
  ADD CONSTRAINT `patient_records_case_type_fk` FOREIGN KEY (`case_type_id`) REFERENCES `case_types` (`id`),
  ADD CONSTRAINT `patient_records_clinic_fk` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`),
  ADD CONSTRAINT `patient_records_creator_fk` FOREIGN KEY (`created_by`) REFERENCES `profiles` (`user_id`),
  ADD CONSTRAINT `patient_records_patient_fk` FOREIGN KEY (`patient_id`) REFERENCES `patients` (`id`) ON DELETE CASCADE;

ALTER TABLE `record_attachments`
  ADD CONSTRAINT `record_attachments_creator_fk` FOREIGN KEY (`created_by`) REFERENCES `profiles` (`user_id`),
  ADD CONSTRAINT `record_attachments_patient_fk` FOREIGN KEY (`patient_id`) REFERENCES `patients` (`id`) ON DELETE CASCADE,
  ADD CONSTRAINT `record_attachments_record_fk` FOREIGN KEY (`record_id`) REFERENCES `patient_records` (`id`) ON DELETE CASCADE;

ALTER TABLE `revenue_entries`
  ADD CONSTRAINT `revenue_clinic_fk` FOREIGN KEY (`clinic_id`) REFERENCES `clinics` (`id`),
  ADD CONSTRAINT `revenue_creator_fk` FOREIGN KEY (`entered_by`) REFERENCES `profiles` (`user_id`),
  ADD CONSTRAINT `revenue_patient_fk` FOREIGN KEY (`patient_id`) REFERENCES `patients` (`id`) ON DELETE SET NULL,
  ADD CONSTRAINT `revenue_record_fk` FOREIGN KEY (`record_id`) REFERENCES `patient_records` (`id`) ON DELETE SET NULL;

ALTER TABLE `security_audit_events`
  ADD CONSTRAINT `security_audit_actor_fk` FOREIGN KEY (`actor_id`) REFERENCES `profiles` (`user_id`),
  ADD CONSTRAINT `security_audit_patient_fk` FOREIGN KEY (`patient_id`) REFERENCES `patients` (`id`);

ALTER TABLE `seminars`
  ADD CONSTRAINT `seminars_creator_fk` FOREIGN KEY (`created_by`) REFERENCES `profiles` (`user_id`);

ALTER TABLE `seminar_registrations`
  ADD CONSTRAINT `seminar_registrations_seminar_fk` FOREIGN KEY (`seminar_id`) REFERENCES `seminars` (`id`) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS other_income_entries (
  id CHAR(36) NOT NULL PRIMARY KEY,
  entered_by CHAR(36) NOT NULL,
  source VARCHAR(80) NOT NULL,
  description VARCHAR(255) NOT NULL DEFAULT '',
  amount DECIMAL(12,2) NOT NULL,
  received_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX other_income_received_idx (received_at),
  CONSTRAINT other_income_creator_fk FOREIGN KEY (entered_by) REFERENCES profiles(user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS=1;
