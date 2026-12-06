-- ==========================================================
-- LớpHọc Số - Cơ sở dữ liệu MySQL / MariaDB (phpMyAdmin / XAMPP)
-- Mã hóa: UTF-8 (utf8mb4_unicode_ci)
-- ==========================================================

CREATE DATABASE IF NOT EXISTS `lophoc_so`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `lophoc_so`;

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS `classes` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(120) NOT NULL,
  `description` TEXT NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_classes_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `users` (
  `id` VARCHAR(64) NOT NULL,
  `username` VARCHAR(64) NOT NULL,
  `full_name` VARCHAR(160) NOT NULL,
  `role` ENUM('teacher', 'student') NOT NULL,
  `class_id` VARCHAR(64) NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  KEY `idx_users_role_class` (`role`, `class_id`),
  CONSTRAINT `fk_users_class`
    FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`)
    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `assignments` (
  `id` VARCHAR(64) NOT NULL,
  `class_id` VARCHAR(64) NOT NULL,
  `teacher_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(255) NOT NULL,
  `instructions` TEXT NOT NULL,
  `mode` ENUM('homework', 'practice', 'exam') NOT NULL DEFAULT 'homework',
  `images_json` LONGTEXT NOT NULL,
  `documents_json` LONGTEXT NOT NULL,
  `matrix_json` LONGTEXT NULL,
  `generated_questions_json` LONGTEXT NULL,
  `blocks_json` LONGTEXT NOT NULL,
  `answer_key_json` LONGTEXT NOT NULL,
  `available_from` BIGINT NOT NULL,
  `available_until` BIGINT NOT NULL,
  `duration_minutes` INT NOT NULL,
  `show_answers_after_submit` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_assignments_class` (`class_id`),
  CONSTRAINT `fk_assignments_class`
    FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_assignments_teacher`
    FOREIGN KEY (`teacher_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `question_bank` (
  `id` VARCHAR(64) NOT NULL,
  `teacher_id` VARCHAR(64) NULL,
  `subject` VARCHAR(120) NOT NULL DEFAULT 'Tiếng Anh',
  `topic` VARCHAR(160) NOT NULL,
  `level` ENUM('nb', 'th', 'vd', 'vdc') NOT NULL DEFAULT 'nb',
  `type` ENUM('mcq', 'tf4') NOT NULL DEFAULT 'mcq',
  `prompt` TEXT NOT NULL,
  `options_json` LONGTEXT NULL,
  `statements_json` LONGTEXT NULL,
  `answer_json` LONGTEXT NOT NULL,
  `created_at` BIGINT NOT NULL,
  `image` VARCHAR(80) NULL,
  `code` VARCHAR(60) NULL,
  `explanation` TEXT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_qbank_topic_level_type` (`topic`, `level`, `type`),
  KEY `idx_qbank_code` (`code`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `exam_presets` (
  `id` VARCHAR(64) NOT NULL,
  `teacher_id` VARCHAR(64) NULL,
  `name` VARCHAR(160) NOT NULL,
  `code` VARCHAR(60) NOT NULL DEFAULT '',
  `matrix_json` LONGTEXT NOT NULL,
  `created_at` BIGINT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `submissions` (
  `id` VARCHAR(64) NOT NULL,
  `assignment_id` VARCHAR(64) NOT NULL,
  `student_id` VARCHAR(64) NOT NULL,
  `started_at` BIGINT NOT NULL,
  `effective_deadline` BIGINT NOT NULL,
  `submitted_at` BIGINT NULL,
  `auto_submitted` TINYINT(1) NOT NULL DEFAULT 0,
  `answers_json` LONGTEXT NOT NULL,
  `score` DOUBLE NULL,
  `max_score` DOUBLE NULL,
  `attempt_count` INT NOT NULL DEFAULT 1,
  `best_score` DOUBLE NULL,
  `detail_json` LONGTEXT NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_submissions_assignment_student` (`assignment_id`, `student_id`),
  KEY `idx_submissions_assignment` (`assignment_id`),
  KEY `idx_submissions_student` (`student_id`),
  CONSTRAINT `fk_submissions_assignment`
    FOREIGN KEY (`assignment_id`) REFERENCES `assignments` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_submissions_student`
    FOREIGN KEY (`student_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `chat_messages` (
  `id` VARCHAR(64) NOT NULL,
  `room_type` ENUM('class', 'direct') NOT NULL,
  `class_id` VARCHAR(64) NULL,
  `student_id` VARCHAR(64) NULL,
  `sender_id` VARCHAR(64) NOT NULL,
  `content` TEXT NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_chat_class` (`room_type`, `class_id`, `created_at`),
  KEY `idx_chat_direct` (`room_type`, `student_id`, `created_at`),
  CONSTRAINT `fk_chat_class`
    FOREIGN KEY (`class_id`) REFERENCES `classes` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_chat_student`
    FOREIGN KEY (`student_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE,
  CONSTRAINT `fk_chat_sender`
    FOREIGN KEY (`sender_id`) REFERENCES `users` (`id`)
    ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;

INSERT IGNORE INTO `classes` (`id`, `name`, `description`, `created_at`) VALUES
  ('cls-10a1', '10A1 - Tiếng Anh Nền Tảng', 'Lớp rèn luyện Grammar, Vocabulary và Đọc hiểu Tiếng Anh', UNIX_TIMESTAMP() * 1000),
  ('cls-10a2', '10A2 - Tiếng Anh Giao Tiếp', 'Lớp Tiếng Anh giao tiếp & luyện đề trắc nghiệm', UNIX_TIMESTAMP() * 1000);

INSERT IGNORE INTO `question_bank` (`id`, `teacher_id`, `subject`, `topic`, `level`, `type`, `prompt`, `options_json`, `statements_json`, `answer_json`, `created_at`) VALUES
  ('seed-eng-gram-nb-1', NULL, 'Tiếng Anh', 'Grammar & Tenses', 'nb', 'mcq', 'She usually _______ to the library after school to review her English lessons.', '{"A":"goes","B":"go","C":"is going","D":"went"}', NULL, '"A"', 1795865000000),
  ('seed-eng-gram-nb-2', NULL, 'Tiếng Anh', 'Grammar & Tenses', 'nb', 'mcq', 'Look at those dark clouds! It _______ rain heavily in a few minutes.', '{"A":"is going to","B":"will be","C":"rained","D":"rains"}', NULL, '"A"', 1795865000000),
  ('seed-eng-gram-nb-3', NULL, 'Tiếng Anh', 'Grammar & Tenses', 'nb', 'mcq', 'My father _______ in this international company since 2015.', '{"A":"has worked","B":"worked","C":"works","D":"is working"}', NULL, '"A"', 1795865000000),
  ('seed-eng-gram-nb-4', NULL, 'Tiếng Anh', 'Grammar & Tenses', 'nb', 'mcq', 'While I _______ dinner last night, my best friend called me from Hanoi.', '{"A":"was cooking","B":"cooked","C":"am cooking","D":"have cooked"}', NULL, '"A"', 1795865000000),
  ('seed-eng-gram-th-1', NULL, 'Tiếng Anh', 'Grammar & Tenses', 'th', 'mcq', 'By the time we arrived at the cinema, the movie _______ for fifteen minutes.', '{"A":"had already started","B":"already started","C":"has already started","D":"was starting"}', NULL, '"A"', 1795865000000),
  ('seed-eng-gram-th-2', NULL, 'Tiếng Anh', 'Grammar & Tenses', 'th', 'mcq', 'Neither the teacher nor the students _______ satisfied with the noisy classroom yesterday.', '{"A":"were","B":"was","C":"are","D":"is"}', NULL, '"A"', 1795865000000),
  ('seed-eng-gram-vd-1', NULL, 'Tiếng Anh', 'Grammar & Tenses', 'vd', 'mcq', 'Hardly _______ the station when the last train to Da Nang pulled away.', '{"A":"had they reached","B":"they had reached","C":"did they reach","D":"they reached"}', NULL, '"A"', 1795865000000),
  ('seed-eng-gram-vdc-1', NULL, 'Tiếng Anh', 'Grammar & Tenses', 'vdc', 'mcq', 'It is imperative that every participant _______ the safety guidelines before entering the lab.', '{"A":"follow","B":"follows","C":"followed","D":"will follow"}', NULL, '"A"', 1795865000000),
  ('seed-eng-gram-tf-1', NULL, 'Tiếng Anh', 'Grammar & Tenses', 'th', 'tf4', 'Determine whether each sentence below is grammatically CORRECT (Đúng) or INCORRECT (Sai):', NULL, '{"a":"She has been learning English for five years.","b":"If I would have enough money, I would buy a new laptop.","c":"The number of students attending the workshop is increasing steadily.","d":"He suggested to go for a walk along the river after lunch."}', '{"a":true,"b":false,"c":true,"d":false}', 1795865000000),
  ('seed-eng-gram-tf-2', NULL, 'Tiếng Anh', 'Grammar & Tenses', 'vd', 'tf4', 'Check the accuracy of Passive Voice & Verb Tense usage in the following four sentences:', NULL, '{"a":"The new bridge will be completed by the end of next year.","b":"English is speaking in many countries around the world.","c":"Had she studied harder, she would have passed the scholarship exam.","d":"I look forward to hearing from you soon."}', '{"a":true,"b":false,"c":true,"d":true}', 1795865000000),
  ('seed-eng-vocab-nb-1', NULL, 'Tiếng Anh', 'Vocabulary & Collocations', 'nb', 'mcq', 'You should _______ attention to the pronunciation of new words when practicing speaking.', '{"A":"pay","B":"make","C":"do","D":"take"}', NULL, '"A"', 1795865000000),
  ('seed-eng-vocab-nb-2', NULL, 'Tiếng Anh', 'Vocabulary & Collocations', 'nb', 'mcq', 'Online learning platforms provide students with _______ access to thousands of video lessons.', '{"A":"convenient","B":"convenience","C":"conveniently","D":"inconvenience"}', NULL, '"A"', 1795865000000),
  ('seed-eng-vocab-nb-3', NULL, 'Tiếng Anh', 'Vocabulary & Collocations', 'nb', 'mcq', 'Please remember to _______ off the lights before leaving the classroom.', '{"A":"turn","B":"take","C":"put","D":"get"}', NULL, '"A"', 1795865000000),
  ('seed-eng-vocab-th-1', NULL, 'Tiếng Anh', 'Vocabulary & Collocations', 'th', 'mcq', 'Many young graduates find it challenging to _______ a balance between work and personal life.', '{"A":"strike","B":"hit","C":"beat","D":"break"}', NULL, '"A"', 1795865000000),
  ('seed-eng-vocab-th-2', NULL, 'Tiếng Anh', 'Vocabulary & Collocations', 'th', 'mcq', 'Choose the word CLOSEST in meaning to the underlined word: "The festival is held *annually* in spring."', '{"A":"every year","B":"every month","C":"once in a decade","D":"rarely"}', NULL, '"A"', 1795865000000),
  ('seed-eng-vocab-vd-1', NULL, 'Tiếng Anh', 'Vocabulary & Collocations', 'vd', 'mcq', 'Choose the word OPPOSITE in meaning: "We must *preserve* our cultural heritage for future generations."', '{"A":"destroy","B":"protect","C":"maintain","D":"promote"}', NULL, '"A"', 1795865000000),
  ('seed-eng-vocab-vdc-1', NULL, 'Tiếng Anh', 'Vocabulary & Collocations', 'vdc', 'mcq', 'After weeks of intensive negotiation, both teams finally found _______ ground to launch the project.', '{"A":"common","B":"mutual","C":"ordinary","D":"average"}', NULL, '"A"', 1795865000000),
  ('seed-eng-vocab-tf-1', NULL, 'Tiếng Anh', 'Vocabulary & Collocations', 'th', 'tf4', 'Decide whether each English collocation or phrasal verb statement is TRUE (Đúng) or FALSE (Sai):', NULL, '{"a":"The collocation \\"make a decision\\" is natural in standard English.","b":"\\"Do a mistake\\" is the correct collocation when someone errs.","c":"\\"Look up a word\\" means searching for its meaning in a dictionary.","d":"\\"Take part in\\" has the same meaning as \\"participate in\\"."}', '{"a":true,"b":false,"c":true,"d":true}', 1795865000000),
  ('seed-eng-comm-nb-1', NULL, 'Tiếng Anh', 'Communication & Everyday English', 'nb', 'mcq', 'Lan: "Thank you very much for helping me with my English presentation." — Minh: "_______"', '{"A":"You''re welcome!","B":"Yes, I''d love to.","C":"Good luck!","D":"It doesn''t matter at all, sorry."}', NULL, '"A"', 1795865000000),
  ('seed-eng-comm-nb-2', NULL, 'Tiếng Anh', 'Communication & Everyday English', 'nb', 'mcq', 'David: "Would you like a cup of green tea?" — Anna: "_______"', '{"A":"Yes, please. That sounds lovely.","B":"No, I am not.","C":"Yes, I do.","D":"I like tea yesterday."}', NULL, '"A"', 1795865000000),
  ('seed-eng-comm-nb-3', NULL, 'Tiếng Anh', 'Communication & Everyday English', 'nb', 'mcq', 'Nam: "Congratulations on winning the first prize in the English Speaking Contest!" — Hoa: "_______"', '{"A":"That''s very kind of you. Thank you!","B":"Same to you!","C":"What a pity!","D":"Never mind."}', NULL, '"A"', 1795865000000),
  ('seed-eng-comm-th-1', NULL, 'Tiếng Anh', 'Communication & Everyday English', 'th', 'mcq', 'Student: "Do you mind if I open the window for some fresh air?" — Teacher: "_______"', '{"A":"Not at all. Please go ahead.","B":"Yes, I''d love to.","C":"No, thank you.","D":"Yes, please do."}', NULL, '"A"', 1795865000000),
  ('seed-eng-comm-th-2', NULL, 'Tiếng Anh', 'Communication & Everyday English', 'th', 'mcq', 'Mai: "I think volunteering helps teenagers develop communication skills." — Tuan: "_______. It also teaches teamwork."', '{"A":"I completely agree with you","B":"That sounds terrible","C":"I hope not","D":"I have no idea what you did"}', NULL, '"A"', 1795865000000),
  ('seed-eng-comm-vd-1', NULL, 'Tiếng Anh', 'Communication & Everyday English', 'vd', 'mcq', 'Lisa: "How about organizing an English book club this weekend?" — Kevin: "_______"', '{"A":"Count me in! That''s a brilliant idea.","B":"I don''t mind reading yesterday.","C":"Thank you for your advice.","D":"By bus, usually."}', NULL, '"A"', 1795865000000),
  ('seed-eng-sent-nb-1', NULL, 'Tiếng Anh', 'Sentence Transformation & Clauses', 'nb', 'mcq', 'The girl _______ won the national essay competition is my classmate.', '{"A":"who","B":"which","C":"whose","D":"whom"}', NULL, '"A"', 1795865000000),
  ('seed-eng-sent-th-1', NULL, 'Tiếng Anh', 'Sentence Transformation & Clauses', 'th', 'mcq', '"I am preparing for my IELTS test now," said Minh. -> Minh said that _______.', '{"A":"he was preparing for his IELTS test then","B":"he is preparing for his IELTS test now","C":"I was preparing for my IELTS test then","D":"he prepared for his IELTS test now"}', NULL, '"A"', 1795865000000),
  ('seed-eng-sent-th-2', NULL, 'Tiếng Anh', 'Sentence Transformation & Clauses', 'th', 'mcq', '_______ the heavy rain, the outdoor cultural exchange took place as planned.', '{"A":"Despite","B":"Although","C":"Because","D":"Even though"}', NULL, '"A"', 1795865000000),
  ('seed-eng-sent-vd-1', NULL, 'Tiếng Anh', 'Sentence Transformation & Clauses', 'vd', 'mcq', 'She started working as an English translator three years ago. -> Which sentence is closest in meaning?', '{"A":"She has worked as an English translator for three years.","B":"She worked as an English translator since three years.","C":"She has not worked as an English translator for three years.","D":"It is three years since she stops working as a translator."}', NULL, '"A"', 1795865000000),
  ('seed-eng-sent-vdc-1', NULL, 'Tiếng Anh', 'Sentence Transformation & Clauses', 'vdc', 'mcq', 'Tom did not revise the grammar notes, so he struggled with the test. -> Combine the sentences:', '{"A":"If Tom had revised the grammar notes, he would not have struggled with the test.","B":"If Tom revised the grammar notes, he would not struggle with the test.","C":"Unless Tom had revised the grammar notes, he would have struggled.","D":"Provided Tom revises the notes, he wouldn’t have struggled."}', NULL, '"A"', 1795865000000),
  ('seed-eng-sent-tf-1', NULL, 'Tiếng Anh', 'Sentence Transformation & Clauses', 'vd', 'tf4', 'Evaluate the correctness of the relative clauses and connectors below:', NULL, '{"a":"The village where I grew up is famous for traditional silk weaving.","b":"That is the dictionary which I borrowed it from the school library.","c":"Despite being tired, she finished writing her English report.","d":"The more you practice speaking, the more confident you become."}', '{"a":true,"b":false,"c":true,"d":true}', 1795865000000),
  ('seed-eng-sent-tf-2', NULL, 'Tiếng Anh', 'Sentence Transformation & Clauses', 'vdc', 'tf4', 'Check whether each reported speech or inversion rewrite keeps the exact meaning:', NULL, '{"a":"\\"Don''t forget to submit your homework,\\" she told me. -> She reminded me to submit my homework.","b":"\\"Why don''t we practice together?\\" -> He suggested practicing together.","c":"Never I have seen such a well-organized English club.","d":"Only after checking the rubric did the students begin writing."}', '{"a":true,"b":true,"c":false,"d":true}', 1795865000000),
  ('seed-eng-read-nb-1', NULL, 'Tiếng Anh', 'Reading Comprehension', 'nb', 'mcq', 'Read the short notice: "Library Quiet Zone: Please keep phones on silent and avoid group discussions inside Room 204." What is prohibited in Room 204?', '{"A":"Talking loudly in groups","B":"Reading printed textbooks","C":"Using silent laptops","D":"Borrowing English novels"}', NULL, '"A"', 1795865000000),
  ('seed-eng-read-th-1', NULL, 'Tiếng Anh', 'Reading Comprehension', 'th', 'mcq', 'Passage: "Digital flashcards use spaced repetition, showing tricky vocabulary right before learners forget it, which boosts long-term retention." Why are digital flashcards effective?', '{"A":"They review difficult words at optimal intervals before memory fades.","B":"They replace the need to read any English articles.","C":"They automatically translate whole books into Vietnamese.","D":"They only show easy words that learners already know."}', NULL, '"A"', 1795865000000),
  ('seed-eng-read-vd-1', NULL, 'Tiếng Anh', 'Reading Comprehension', 'vd', 'mcq', 'Passage: "Although machine translation tools can convey general meaning quickly, nuanced idioms and cultural humor still require human judgment." What does the author imply?', '{"A":"Human translators remain essential for subtle cultural expressions.","B":"Machine translation cannot translate any simple sentences.","C":"Idioms should be removed from modern English.","D":"Translators will soon stop using technology completely."}', NULL, '"A"', 1795865000000),
  ('seed-eng-read-vdc-1', NULL, 'Tiếng Anh', 'Reading Comprehension', 'vdc', 'mcq', 'Passage: "Consistent daily exposure—even 15 minutes of active listening—outperforms cramming three hours once a week because neural pathways strengthen through frequency." Which title best fits this excerpt?', '{"A":"Why Daily Consistency Beats Weekend Cramming","B":"The History of Language Laboratories","C":"Three Hours of Grammar Drills Every Sunday","D":"Why Listening Is Harder Than Writing"}', NULL, '"A"', 1795865000000),
  ('seed-eng-read-tf-1', NULL, 'Tiếng Anh', 'Reading Comprehension', 'vd', 'tf4', 'Read: "Ecotourism encourages travelers to respect local nature and support community-owned homestays. Unlike mass tourism, it limits visitor numbers to protect fragile ecosystems." Decide True/False:', NULL, '{"a":"Ecotourism promotes respect for the natural environment.","b":"Local homestays can benefit economically from ecotourism.","c":"Ecotourism tries to maximize crowd size at fragile sites.","d":"Mass tourism and ecotourism follow identical visitor limits."}', '{"a":true,"b":true,"c":false,"d":false}', 1795865000000),
  ('seed-eng-read-tf-2', NULL, 'Tiếng Anh', 'Reading Comprehension', 'vdc', 'tf4', 'Read: "Bilingual speakers often switch smoothly between two languages. Research suggests managing two vocabularies exercises executive control, improving focus during complex tasks." Decide True/False:', NULL, '{"a":"Bilingual speakers use executive control when managing two vocabularies.","b":"Switching between two languages weakens concentration on complex tasks.","c":"Studies indicate potential cognitive focus benefits from bilingualism.","d":"Bilingualism prevents people from learning new words."}', '{"a":true,"b":false,"c":true,"d":false}', 1795865000000);


-- Thú cưng học tập (web cũng tự tạo 2 bảng này nếu chưa có)
CREATE TABLE IF NOT EXISTS `pets` (
  `student_id` VARCHAR(64) NOT NULL,
  `species` VARCHAR(20) NOT NULL,
  `nickname` VARCHAR(40) NOT NULL,
  `xp` INT NOT NULL DEFAULT 0,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`student_id`),
  CONSTRAINT `fk_pets_student` FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pet_xp_log` (
  `id` VARCHAR(64) NOT NULL,
  `student_id` VARCHAR(64) NOT NULL,
  `ref_key` VARCHAR(120) NOT NULL,
  `xp` INT NOT NULL,
  `reason` VARCHAR(255) NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_pet_xp_ref` (`student_id`, `ref_key`),
  KEY `idx_pet_xp_student` (`student_id`),
  CONSTRAINT `fk_pet_xp_student` FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Cài đặt hệ thống: bật/tắt học sinh tự đăng ký (web cũng tự tạo nếu chưa có)
CREATE TABLE IF NOT EXISTS `app_settings` (
  `k` VARCHAR(64) NOT NULL,
  `v` TEXT NOT NULL,
  PRIMARY KEY (`k`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Giới hạn đăng nhập sai (trang web cũng tự tạo bảng này nếu chưa có)
CREATE TABLE IF NOT EXISTS `login_attempts` (
  `k` VARCHAR(190) NOT NULL,
  `ts` BIGINT NOT NULL,
  KEY `idx_login_attempts_k` (`k`, `ts`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Thông báo lớp, đánh dấu đã xem, nhận xét bài nộp (trang web cũng tự tạo nếu chưa có)
CREATE TABLE IF NOT EXISTS `announcements` (
  `id` VARCHAR(64) NOT NULL,
  `class_id` VARCHAR(64) NULL,
  `teacher_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(200) NOT NULL,
  `body` TEXT NOT NULL,
  `pinned` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_ann_class` (`class_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `user_seen` (
  `user_id` VARCHAR(64) NOT NULL,
  `k` VARCHAR(32) NOT NULL,
  `ts` BIGINT NOT NULL,
  PRIMARY KEY (`user_id`, `k`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `submission_feedback` (
  `submission_id` VARCHAR(64) NOT NULL,
  `teacher_id` VARCHAR(64) NOT NULL,
  `comment` TEXT NOT NULL,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`submission_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Học tiếng Anh vui: bộ từ vựng, tiến độ ôn tập, chuỗi ngày học (trang web cũng tự tạo nếu chưa có)
CREATE TABLE IF NOT EXISTS `vocab_sets` (
  `id` VARCHAR(64) NOT NULL,
  `teacher_id` VARCHAR(64) NULL,
  `class_id` VARCHAR(64) NULL,
  `title` VARCHAR(160) NOT NULL,
  `topic` VARCHAR(255) NOT NULL DEFAULT '',
  `emoji` VARCHAR(16) NOT NULL DEFAULT '📘',
  `part_name` VARCHAR(120) NOT NULL DEFAULT '',
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_vsets_class` (`class_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tiến độ bản đồ luyện từ: bài (node) nào của bộ từ nào học sinh đã xong, bao nhiêu sao
CREATE TABLE IF NOT EXISTS `path_progress` (
  `student_id` VARCHAR(64) NOT NULL,
  `set_id` VARCHAR(64) NOT NULL,
  `node` INT NOT NULL,
  `stars` INT NOT NULL DEFAULT 1,
  `best_acc` INT NOT NULL DEFAULT 0,
  `plays` INT NOT NULL DEFAULT 1,
  `last_at` BIGINT NOT NULL,
  PRIMARY KEY (`student_id`, `set_id`, `node`),
  KEY `idx_path_student` (`student_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vocab_words` (
  `id` VARCHAR(64) NOT NULL,
  `set_id` VARCHAR(64) NOT NULL,
  `word` VARCHAR(120) NOT NULL,
  `ipa` VARCHAR(120) NOT NULL DEFAULT '',
  `meaning` VARCHAR(255) NOT NULL,
  `example` VARCHAR(500) NOT NULL DEFAULT '',
  `sort_order` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_vwords_set` (`set_id`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `vocab_progress` (
  `student_id` VARCHAR(64) NOT NULL,
  `word_id` VARCHAR(64) NOT NULL,
  `box` INT NOT NULL DEFAULT 0,
  `due_at` BIGINT NOT NULL,
  `correct_count` INT NOT NULL DEFAULT 0,
  `wrong_count` INT NOT NULL DEFAULT 0,
  `last_at` BIGINT NOT NULL,
  PRIMARY KEY (`student_id`, `word_id`),
  KEY `idx_vprog_due` (`student_id`, `due_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `learn_days` (
  `student_id` VARCHAR(64) NOT NULL,
  `day` VARCHAR(10) NOT NULL,
  `xp` INT NOT NULL DEFAULT 0,
  `lessons` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`student_id`, `day`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `learn_profile` (
  `student_id` VARCHAR(64) NOT NULL,
  `daily_goal` INT NOT NULL DEFAULT 20,
  `updated_at` BIGINT NOT NULL,
  PRIMARY KEY (`student_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===== Phần thưởng: xu, cửa hàng, huy hiệu, đóng băng chuỗi =====
CREATE TABLE IF NOT EXISTS `coin_log` (
  `id` VARCHAR(64) NOT NULL,
  `student_id` VARCHAR(64) NOT NULL,
  `ref_key` VARCHAR(120) NOT NULL,
  `coins` INT NOT NULL,
  `reason` VARCHAR(255) NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_coin_ref` (`student_id`, `ref_key`),
  CONSTRAINT `fk_coin_student` FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `shop_owned` (
  `student_id` VARCHAR(64) NOT NULL,
  `item_id` VARCHAR(40) NOT NULL,
  `qty` INT NOT NULL DEFAULT 1,
  `equipped` TINYINT NOT NULL DEFAULT 0,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`student_id`, `item_id`),
  CONSTRAINT `fk_shop_student` FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `badges_earned` (
  `student_id` VARCHAR(64) NOT NULL,
  `badge_id` VARCHAR(40) NOT NULL,
  `created_at` BIGINT NOT NULL,
  `seen` TINYINT NOT NULL DEFAULT 0,
  PRIMARY KEY (`student_id`, `badge_id`),
  CONSTRAINT `fk_badge_student` FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `streak_freezes` (
  `student_id` VARCHAR(64) NOT NULL,
  `day` VARCHAR(10) NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`student_id`, `day`),
  CONSTRAINT `fk_freeze_student` FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Trò chơi cả lớp (kiểu Kahoot)
CREATE TABLE IF NOT EXISTS `games` (
  `id` VARCHAR(64) NOT NULL,
  `pin` VARCHAR(8) NOT NULL,
  `teacher_id` VARCHAR(64) NOT NULL,
  `class_id` VARCHAR(64) NULL,
  `title` VARCHAR(200) NOT NULL,
  `source` VARCHAR(200) NOT NULL,
  `questions_json` MEDIUMTEXT NOT NULL,
  `seconds` INT NOT NULL DEFAULT 20,
  `state` VARCHAR(12) NOT NULL DEFAULT 'lobby',
  `q_index` INT NOT NULL DEFAULT -1,
  `q_started_at` BIGINT NOT NULL DEFAULT 0,
  `rewarded` TINYINT NOT NULL DEFAULT 0,
  `created_at` BIGINT NOT NULL,
  `ended_at` BIGINT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_games_pin` (`pin`),
  CONSTRAINT `fk_games_teacher` FOREIGN KEY (`teacher_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `game_players` (
  `id` VARCHAR(64) NOT NULL,
  `game_id` VARCHAR(64) NOT NULL,
  `student_id` VARCHAR(64) NOT NULL,
  `score` INT NOT NULL DEFAULT 0,
  `streak` INT NOT NULL DEFAULT 0,
  `correct` INT NOT NULL DEFAULT 0,
  `xp` INT NOT NULL DEFAULT 0,
  `coins` INT NOT NULL DEFAULT 0,
  `joined_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_game_player` (`game_id`, `student_id`),
  CONSTRAINT `fk_gp_game` FOREIGN KEY (`game_id`) REFERENCES `games` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_gp_student` FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `game_answers` (
  `game_id` VARCHAR(64) NOT NULL,
  `player_id` VARCHAR(64) NOT NULL,
  `q_index` INT NOT NULL,
  `choice` INT NOT NULL,
  `correct` TINYINT NOT NULL,
  `points` INT NOT NULL,
  `ms` INT NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`game_id`, `player_id`, `q_index`),
  CONSTRAINT `fk_ga_game` FOREIGN KEY (`game_id`) REFERENCES `games` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Truyện đọc & hội thoại
CREATE TABLE IF NOT EXISTS `stories` (
  `id` VARCHAR(64) NOT NULL,
  `teacher_id` VARCHAR(64) NULL,
  `class_id` VARCHAR(64) NULL,
  `title` VARCHAR(160) NOT NULL,
  `emoji` VARCHAR(16) NOT NULL DEFAULT '📖',
  `level` VARCHAR(4) NOT NULL DEFAULT 'A1',
  `kind` VARCHAR(10) NOT NULL DEFAULT 'story',
  `summary` VARCHAR(255) NOT NULL DEFAULT '',
  `lines_json` MEDIUMTEXT NOT NULL,
  `words_json` TEXT NOT NULL,
  `questions_json` TEXT NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_stories_class` (`class_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `story_reads` (
  `student_id` VARCHAR(64) NOT NULL,
  `story_id` VARCHAR(64) NOT NULL,
  `best` INT NOT NULL DEFAULT 0,
  `total` INT NOT NULL DEFAULT 0,
  `times` INT NOT NULL DEFAULT 0,
  `last_at` BIGINT NOT NULL,
  PRIMARY KEY (`student_id`, `story_id`),
  CONSTRAINT `fk_sreads_student` FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Nhiệm vụ hằng ngày (tự tạo khi chạy lần đầu, có sẵn ở đây để cài đặt thủ công)
CREATE TABLE IF NOT EXISTS `quest_day` (
  `student_id` VARCHAR(64) NOT NULL,
  `day` VARCHAR(10) NOT NULL,
  `slot` TINYINT NOT NULL,
  `quest_id` VARCHAR(30) NOT NULL,
  `claimed_at` BIGINT NULL,
  PRIMARY KEY (`student_id`, `day`, `slot`),
  CONSTRAINT `fk_qday_student` FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `quest_events` (
  `student_id` VARCHAR(64) NOT NULL,
  `day` VARCHAR(10) NOT NULL,
  `kind` VARCHAR(20) NOT NULL,
  `n` INT NOT NULL DEFAULT 0,
  PRIMARY KEY (`student_id`, `day`, `kind`),
  CONSTRAINT `fk_qev_student` FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Pokémon: bộ sưu tập, trứng ấp bằng XP, Pokédex (tự tạo khi chạy lần đầu, có sẵn ở đây để cài đặt thủ công)
CREATE TABLE IF NOT EXISTS `pokemon_box` (
  `id` VARCHAR(64) NOT NULL,
  `student_id` VARCHAR(64) NOT NULL,
  `dex` INT NOT NULL,
  `shiny` TINYINT NOT NULL DEFAULT 0,
  `mega` INT NOT NULL DEFAULT 0,
  `nickname` VARCHAR(40) NOT NULL DEFAULT '',
  `is_partner` TINYINT NOT NULL DEFAULT 0,
  `source` VARCHAR(16) NOT NULL DEFAULT '',
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_pkbox_student` (`student_id`),
  CONSTRAINT `fk_pkbox_student` FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pokemon_eggs` (
  `id` VARCHAR(64) NOT NULL,
  `student_id` VARCHAR(64) NOT NULL,
  `tier` VARCHAR(12) NOT NULL,
  `need_xp` INT NOT NULL,
  `progress` INT NOT NULL DEFAULT 0,
  `xp_mark` INT NULL,
  `status` VARCHAR(12) NOT NULL DEFAULT 'bag',
  `box_id` VARCHAR(64) NULL,
  `created_at` BIGINT NOT NULL,
  `hatched_at` BIGINT NULL,
  PRIMARY KEY (`id`),
  KEY `idx_pkegg_student` (`student_id`),
  CONSTRAINT `fk_pkegg_student` FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `pokedex_seen` (
  `student_id` VARCHAR(64) NOT NULL,
  `dex` INT NOT NULL,
  `created_at` BIGINT NOT NULL,
  PRIMARY KEY (`student_id`, `dex`),
  CONSTRAINT `fk_pkseen_student` FOREIGN KEY (`student_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
