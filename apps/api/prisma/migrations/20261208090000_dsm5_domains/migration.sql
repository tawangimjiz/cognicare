-- DSM-5 domain rename (data only; domain ids unchanged)
UPDATE "cognitive_domains" SET "key" = 'complex_attention', "name_th" = 'สมาธิและความใส่ใจ' WHERE "domain_id" = 1;
UPDATE "cognitive_domains" SET "key" = 'executive_function', "name_th" = 'การคิดวางแผนและความจำขณะทำงาน' WHERE "domain_id" = 2;
UPDATE "cognitive_domains" SET "key" = 'perceptual_motor', "name_th" = 'การรับรู้มิติและการเคลื่อนไหว' WHERE "domain_id" = 3;
UPDATE "cognitive_domains" SET "key" = 'language', "name_th" = 'ภาษา' WHERE "domain_id" = 4;
UPDATE "cognitive_domains" SET "key" = 'learning_memory', "name_th" = 'การเรียนรู้และความจำ' WHERE "domain_id" = 5;
UPDATE "cognitive_domains" SET "key" = 'social_cognition', "name_th" = 'การรับรู้ทางสังคม' WHERE "domain_id" = 6;
