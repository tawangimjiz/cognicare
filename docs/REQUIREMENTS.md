# ข้อกำหนดของระบบ CogniCare (เฟส 5)

สถานะ ณ 2026-12-10 (branch `feat/phase5-usability`) เอกสารนี้ตรงกับสิ่งที่ระบบทำจริง ณ วันนี้ ไม่ใช่เป้าหมาย

CogniCare เป็นแพลตฟอร์มเกมฝึกสมองสำหรับผู้สูงอายุไทยที่มีภาวะ MCI ระบบ**ไม่วินิจฉัย** ไม่มีค่าตัดปกติ/ผิดปกติ และใช้ดูแนวโน้มของผู้ป่วยแต่ละคนเทียบกับตัวเองเท่านั้น

## วิธีอ่าน

ค่าในคอลัมน์สถานะมี 3 แบบ

| สถานะ | ความหมาย |
|---|---|
| ทำได้แล้ว | ทำและมีหลักฐาน (โค้ด ทดสอบ หรือเอกสาร) ตามที่ระบุ |
| ทำได้บางส่วน | ทำแล้วบางส่วน ส่วนที่ขาดเขียนไว้ในคอลัมน์หลักฐาน |
| ข้อจำกัด | ทำไม่ได้หรือยังไม่ได้ตัดสิน ระบุเหตุผลไว้ |

คอลัมน์หลักฐานชี้ไปที่ไฟล์ในโปรเจกต์ เส้นทางที่ขึ้นต้นด้วย `apps/` `packages/` `scripts/` `docs/` นับจากโฟลเดอร์รากของ repo

---

## ข้อกำหนดเชิงหน้าที่ (FR)

### FR-1 เข้าระบบของผู้ป่วยและการล็อก

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| FR-1.1 | ผู้ป่วยเข้าระบบด้วย HN + PIN 4 หลัก (PIN ที่เดาง่าย เช่น 1111 ใช้ไม่ได้) | ทำได้แล้ว | `apps/api/src/patient-auth/patient-auth.service.ts`, `packages/shared/src/patient-auth.ts`, `apps/api/test/patient-auth.e2e-spec.ts` |
| FR-1.2 | ผู้ป่วยเข้าระบบด้วยบัตร QR (ใช้บัตรที่ยกเลิกแล้วไม่ได้) | ทำได้แล้ว | `apps/api/src/patient-auth/card-token.ts`, `apps/web/components/login/CardScanner.tsx`, `apps/api/test/patient-auth.e2e-spec.ts` |
| FR-1.3 | ใส่ PIN ผิดครบ 5 ครั้งถูกล็อก 15 นาที (ตั้งค่าได้ด้วย `PIN_MAX_ATTEMPTS`, `PIN_LOCK_MINUTES`) ข้อความผิดพลาดไม่บอกว่า HN หรือ PIN อันไหนผิด | ทำได้แล้ว | `apps/api/src/patient-auth/pin-lock.service.ts`, `apps/api/src/patient-auth/pin-lock.service.spec.ts` |
| FR-1.4 | แพทย์ผู้ดูแลตั้ง PIN ใหม่ ออกบัตร ยกเลิกบัตร และพิมพ์บัตรให้ผู้ป่วยได้ ผู้ดูแลที่ผูกกับผู้ป่วยทำได้ยกเว้นแก้เลข HN (เฉพาะแพทย์) | ทำได้แล้ว | `apps/api/src/patient-access/patient-access.controller.ts`, `apps/web/app/doctor/patients/[id]/access/page.tsx`, `apps/api/test/patient-access.e2e-spec.ts` |
| FR-1.5 | แพทย์เพิ่มผู้ป่วยใหม่ | ทำได้แล้ว | `apps/web/app/doctor/patients/new/page.tsx`, `apps/api/test/patient-create.e2e-spec.ts` |
| FR-1.6 | แพทย์และผู้ดูแลเข้าระบบด้วยอีเมลและรหัสผ่าน | ทำได้แล้ว | `apps/api/src/auth/auth.service.ts`, `apps/web/components/login/StaffLoginForm.tsx`, `apps/api/test/auth.e2e-spec.ts` |

### FR-2 ความยินยอม

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| FR-2.1 | ผู้ป่วยต้องยินยอมเก็บผลการเล่นก่อนจึงเล่นเกมได้ ถ้ายังไม่ยินยอม API ปฏิเสธด้วย `CONSENT_REQUIRED` และหน้าเว็บพาไปหน้ายินยอม | ทำได้แล้ว | `apps/api/src/consents/consents.service.ts`, `apps/web/components/GameEmbed.tsx`, `apps/web/app/patient/consent/page.tsx`, `apps/api/test/consents.e2e-spec.ts` |
| FR-2.2 | ความยินยอมใช้ข้อมูลแบบไม่ระบุตัวตนในงานวิจัยแยกจากข้อ FR-2.1 เป็นตัวเลือก ไม่ติ๊กไว้ก่อน และไม่ขัดขวางการเล่น | ทำได้แล้ว | `apps/web/app/patient/consent/page.tsx`, `apps/api/src/consents/consents.controller.ts` |
| FR-2.3 | ผู้ป่วยถอนความยินยอมได้เองทั้งสองแบบ ถอนความยินยอมเก็บผลเล่นไม่ได้ถอนความยินยอมงานวิจัยไปด้วย | ทำได้แล้ว | `apps/web/components/Settings.tsx`, `docs/PHASE2_FOLLOWUPS.md` (เฟส 4) |
| FR-2.4 | แพทย์บันทึกและถอนความยินยอมเก็บผลเล่นแทนผู้ป่วยได้ (เช่น ใบยินยอมกระดาษ) ส่วนความยินยอมงานวิจัยบันทึกแทนไม่ได้ | ทำได้แล้ว | `apps/api/src/consents/consents.controller.ts` (บรรทัด `patients/:id/consents`), `apps/api/src/consents/dto/consent.dto.ts` |

### FR-3 เกมและการบันทึกเหตุการณ์

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| FR-3.1 | เกมที่ฝังในหน้าเว็บคุยกับระบบผ่านบริดจ์ `postMessage` เจ้าของโทเค็นคือหน้าเว็บ เกมไม่เห็น JWT | ทำได้แล้ว | `docs/GAME_BRIDGE.md`, `packages/shared/src/game-bridge.ts`, `apps/web/components/GameEmbed.tsx` |
| FR-3.2 | จับผิดภาพ ส่งเหตุการณ์ระหว่างเล่นทีละเหตุการณ์ 8 ชนิด (`session_start`, `tap_hit`, `tap_miss`, `hint_used`, `idle`, `pause`, `resume`, `session_end`) ระบบรวมเป็นชุดส่งทุก 2 วินาทีหรือ 50 เหตุการณ์ | ทำได้แล้ว | `docs/GAME_BRIDGE.md`, `apps/api/src/sessions/sessions.service.ts`, `apps/api/test/sessions.e2e-spec.ts` |
| FR-3.3 | One Back ส่งผลทั้งหมดตอนจบรอบเท่านั้น (`session:end`) ไม่ส่งเหตุการณ์ระหว่างเล่น ถ้าผู้เล่นปิดเกมกลางคัน ข้อมูลรายข้อของรอบนั้นหาย ไม่มีซอร์สโค้ดของเกมนี้จึงแก้ไม่ได้ | ข้อจำกัด | `docs/unity/ONEBACK_TODO.md`, `docs/unity/ONEBACK_PAYLOAD.md`, `docs/GAME_BRIDGE.md` (หัวข้อ oneback conventions) |
| FR-3.4 | API รับข้อมูลเวลาที่เป็นทศนิยม (เช่น ค่าเฉลี่ย RT) โดยปัดเป็นมิลลิวินาทีเต็มแทนการปฏิเสธทั้งรอบ ค่าที่ไม่ใช่ตัวเลขหรือติดลบยังถูกปฏิเสธ บันทึก log เฉพาะชื่อฟิลด์และกติกาที่ไม่ผ่าน ไม่บันทึกค่า (ข้อมูลที่ผิดกติกาอื่น เช่น `spotId` เกิน 255 ยังทำให้ทั้งชุดถูกปฏิเสธ ดู FR-3.5) | ทำได้แล้ว | commit `08eb11f`, `apps/api/src/sessions/dto/session.dto.ts`, `apps/api/src/sessions/dto/session.dto.spec.ts`, `apps/api/src/main.ts` |
| FR-3.5 | รอบที่ระบบปฏิเสธ (ถูกทิ้งจากคิว) ไม่ถูกเก็บไว้ หน้าเกมแจ้งว่า "บันทึกผลรอบนี้ไม่สำเร็จ กรุณาแจ้งเจ้าหน้าที่" แทนการบอกว่าจะส่งทีหลัง | ทำได้บางส่วน | `apps/web/components/GameEmbed.tsx`, `apps/web/lib/outbox.ts` (commit `08eb11f`) ส่วนที่ขาด: ผลที่ถูกปฏิเสธกู้คืนไม่ได้ |
| FR-3.6 | One Back ส่งคะแนนด้าน (`normalized_score`) ที่คำนวณในตัวเกมด้วยสูตรที่ไม่ทราบ ทีมยังไม่ตัดสินว่าจะให้เซิร์ฟเวอร์คำนวณจากความแม่นยำแทนหรือไม่ จนกว่าจะตัดสิน การเทียบค่าฐานของคะแนนด้าน One Back ขึ้นกับสูตรของเกม | ข้อจำกัด (รอตัดสินใจ) | `docs/METRICS.md` (หัวข้อ One Back), `docs/unity/ONEBACK_PAYLOAD.md` |
| FR-3.7 | ต้องออนไลน์ตอนเริ่มรอบ (ระหว่างเล่นออฟไลน์ได้) | ทำได้แล้ว | `docs/GAME_BRIDGE.md` (ขั้นตอนที่ 2 และหัวข้อ Offline queue) |
| FR-3.8 | รอบเล่นได้สถานะ `completed`, `timed_out`, `out_of_mistakes`, `abandoned` หรือ `in_progress` | ทำได้แล้ว | `apps/api/prisma/schema.prisma`, `apps/api/src/sessions/sessions.service.ts` |

### FR-4 คิวออฟไลน์

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| FR-4.1 | ผลและเหตุการณ์ที่ส่งไม่ได้เก็บใน IndexedDB (ฐาน `cognicare` ที่เก็บ `outbox`) นานสุด 7 วัน แล้วส่งใหม่เอง | ทำได้แล้ว | `packages/shared/src/outbox.ts`, `apps/web/lib/outbox.ts`, `packages/shared/test/` |
| FR-4.2 | ส่งซ้ำแบบถอยหลัง (สูงสุด 60 วินาที) และบังคับส่งเมื่อเบราว์เซอร์กลับมาออนไลน์ ตัวส่งทำงานเฉพาะผู้ป่วยที่ล็อกอินอยู่ เครื่องที่ใช้ร่วมกันจึงไม่ส่งข้ามคน | ทำได้แล้ว | `packages/shared/src/outbox.ts` (`canFlush`, `backoffMs`), `docs/GAME_BRIDGE.md` |
| FR-4.3 | 2xx และ 409 ถือว่าสำเร็จ ข้อผิดพลาดเครือข่าย/5xx/429 ลองใหม่ 401 รอล็อกอิน 4xx อื่นถูกทิ้ง ผลปลายทางที่ถูกปฏิเสธ (4xx) แจ้งที่หน้าเกมเฉพาะเมื่อส่งตอนที่หน้าเกมเปิดอยู่ การส่งเบื้องหลังเพียงบันทึก log | ทำได้แล้ว | `packages/shared/src/outbox.ts` (`classifyResult`) |
| FR-4.4 | ฟังเหตุการณ์ `online` เฉพาะหน้าเกม หน้าอื่นอาศัยตัวตั้งเวลา (ไม่เกิน 60 วินาที) และการส่งตอนล็อกอิน | ทำได้บางส่วน | `docs/PHASE2_FOLLOWUPS.md` (ทำทีหลังได้) |
| FR-4.5 | เปิดสองแท็บแล้วสลับผู้ใช้ แท็บแรกอาจส่งคิวของผู้ป่วยเดิมด้วยโทเค็นคนใหม่จนถูกปฏิเสธและทิ้ง | ข้อจำกัด | `docs/PHASE2_FOLLOWUPS.md` (หลายแท็บบนเครื่องเดียวกัน) |

### FR-5 ตัวชี้วัดและความยากของจับผิดภาพ

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| FR-5.1 | คำนวณตัวชี้วัดดิบจากเหตุการณ์ (เวลานิ่ง จำนวนครั้งที่นิ่ง ความเสื่อมของสมาธิ ความชันช่วงห่างระหว่างการเจอ ฯลฯ ของจับผิดภาพ และความแม่นยำ RT d' ของ One Back) เก็บเป็นค่าดิบ ไม่มีค่าตัด | ทำได้แล้ว | `docs/METRICS.md`, `packages/shared/src/attention-metrics.ts` |
| FR-5.2 | ผลรายจุดของจับผิดภาพคำนวณจากเหตุการณ์ ไม่มีตารางแยก | ทำได้แล้ว | `docs/GAME_BRIDGE.md` (หัวข้อ Spot results), `docs/METRICS.md` |
| FR-5.3 | ความยากของจุดต่างสูตร v2 เก็บใน `level_spots.difficulty_score` ลำดับด่าน 1 < 2 < 3 ถูกต้องแต่ห่างกันน้อย (ค่าเฉลี่ย 0.574 / 0.587 / 0.596) | ทำได้บางส่วน | `packages/shared/src/spot-difficulty.ts`, `docs/METRICS.md` (สูตรความยากจุดต่าง v2), `docs/PHASE2_FOLLOWUPS.md` (เฟส 3) |
| FR-5.4 | `difficulty_threshold` รายสัปดาห์: ใช้ 10 รอบล่าสุด ต้องมีอย่างน้อย 3 รอบ แต่ละช่วงความยาก 0.1 ต้องมีอย่างน้อย 5 ครั้งและหาเจอ ≥ 80% จุดที่เจอหลังกดใบ้ไม่นับว่าเจอ | ทำได้แล้ว | `apps/api/src/progress/progress.service.ts` (`difficultyThreshold`), `apps/api/test/difficulty-threshold.e2e-spec.ts`, `docs/METRICS.md` |
| FR-5.5 | One Back ยังไม่เห็นรูปแบบข้อมูลของ outcome `anticipation` / `invalidated` ตัวอ่านข้ามค่าที่ไม่รู้จัก | ข้อจำกัด | `docs/PHASE2_FOLLOWUPS.md` |
| FR-5.6 | กราฟของด้านที่ 3, 4, 6 ในข้อมูลเดโมว่าง เพราะยังไม่มีเกมไหนวัดด้านเหล่านี้ | ข้อจำกัด | `docs/PHASE2_FOLLOWUPS.md` |

### FR-6 ค่าฐาน z-score และการแจ้งเตือน

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| FR-6.1 | ค่าฐานต่อผู้ป่วยต่อ metric ใช้ `BASELINE_SESSIONS` รอบแรก (ค่าเริ่มต้น 3) นับเฉพาะ `completed`, `timed_out`, `out_of_mistakes` ใช้ SD พื้นต่ำสุดแยกตาม metric | ทำได้แล้ว | `packages/shared/src/baseline.ts`, `docs/METRICS.md` (หัวข้อค่าฐาน), `apps/api/test/baseline-trend.e2e-spec.ts` |
| FR-6.2 | z ปรับตามทิศทาง (ค่าลบ = แย่กว่าค่าฐานของตัวเอง) หน้าจอแสดงไม่เกิน ±5 | ทำได้แล้ว | `packages/shared/src/baseline.ts`, `apps/web/components/charts.tsx` |
| FR-6.3 | แจ้งเตือนเฉพาะคะแนนด้าน เมื่อต่ำหรือสูงกว่าค่าฐานติดกัน `ALERT_CONSECUTIVE` รอบ (ค่าเริ่มต้น 2 รอบ ที่ ±1.5 SD) และต้องจบที่รอบล่าสุด ถ้ากลับมาใกล้ค่าฐานแล้วการแจ้งเตือนหายไป ต่ำกว่าค่าฐานเป็นเร่งด่วน สูงกว่าเป็นไม่เร่งด่วน | ทำได้แล้ว | `apps/api/src/scoring/status.ts`, `apps/api/src/patients/patients.service.ts`, `docs/METRICS.md` (กติกาแจ้งเตือน) |
| FR-6.4 | ป้ายสถานะผู้ป่วย 4 แบบ (ยังไม่มีค่าฐาน / ใกล้เคียงค่าฐาน / ต่ำกว่าค่าฐาน ควรติดตาม / สูงกว่าค่าฐาน) | ทำได้แล้ว | `apps/api/src/scoring/status.ts`, `apps/api/src/scoring/status.spec.ts` |
| FR-6.5 | ข้อความแจ้งเตือนแสดงจำนวนรอบเป็นค่าที่ตั้งไว้ใน `ALERT_CONSECUTIVE` ไม่ใช่จำนวนรอบที่ต่ำจริง | ข้อจำกัด | `docs/PHASE2_FOLLOWUPS.md` (เฟส 4) |
| FR-6.6 | ค่าฐานอิงข้อมูลไม่กี่รอบจึงไม่นิ่ง ให้อ่านเป็นแนวโน้มคร่าว ๆ | ข้อจำกัด | `docs/METRICS.md` |
| FR-6.7 | คะแนนเกมที่ผู้ป่วยเห็นเอง (คะแนนวันนี้ ตราประทับ ปฏิทิน) นับเฉพาะรอบ `completed` รอบ `timed_out` และ `out_of_mistakes` ไม่นับ ส่วน `difficulty_threshold` และค่าฐานนับสามสถานะแรก | ทำได้แล้ว | `apps/api/src/progress/progress.service.ts` (`calendar`, `difficultyThreshold`), `apps/api/src/progress/progress.service.spec.ts` |

### FR-7 แบบประเมินทางคลินิก

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| FR-7.1 | แพทย์กรอกผลแบบประเมินที่ทำนอกระบบ (MoCA-Thai, TMSE, MMSE-Thai ล็อกคะแนนเต็ม 30 และ `other` ระบุคะแนนเต็มเอง) ระบบไม่แปลผล ไม่ใช้ตัดสินสถานะหรือแจ้งเตือน | ทำได้แล้ว | `apps/api/src/assessments/assessments.service.ts`, `apps/web/components/doctor/AssessmentsPanel.tsx`, `docs/METRICS.md` (แบบประเมินทางคลินิก) |
| FR-7.2 | ตรวจคะแนนไม่ติดลบและไม่เกินคะแนนเต็ม วันที่ไม่เป็นอนาคต หมายเหตุไม่เกิน 500 ตัวอักษร | ทำได้แล้ว | `apps/api/src/assessments/dto/`, `apps/api/src/assessments/assessments.service.spec.ts` |
| FR-7.3 | เพิ่มได้เฉพาะแพทย์ที่ดูแลผู้ป่วย ผู้ดูแลดูได้อย่างเดียว แพทย์ผู้บันทึกลบได้ภายใน 24 ชั่วโมง ไม่มีการแก้ไขรายการ | ทำได้แล้ว | `apps/api/src/assessments/assessments.controller.ts`, `apps/api/test/assessments.e2e-spec.ts` |
| FR-7.4 | รายงานแสดงวันที่ทำแบบประเมินเป็นหมุดบนกราฟคะแนนเกม | ทำได้แล้ว | `apps/web/components/doctor/report/ScoreTrend.tsx`, `apps/web/components/charts.tsx` (`TrendChart`) |

### FR-8 ส่งออกข้อมูลวิจัย

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| FR-8.1 | ส่งออก CSV แบบรหัสแฝง 2 ชุด (`sessions`, `assessments`) เฉพาะผู้ป่วยที่ยินยอมงานวิจัย | ทำได้แล้ว | `apps/api/src/research/research.service.ts`, `apps/api/src/research/research-csv.ts`, `apps/api/test/research.e2e-spec.ts` |
| FR-8.2 | เฉพาะแพทย์ที่ได้รับสิทธิ์ผ่าน CLI (`users.can_export_research`) ตรวจจากฐานข้อมูลทุกครั้ง | ทำได้แล้ว | `apps/api/src/research/research.controller.ts`, `apps/api/src/cli/user-admin.ts`, `README.md` (Research export key and permission) |
| FR-8.3 | ไฟล์ไม่มีชื่อ HN อีเมล id หมายเหตุอิสระ หรือเวลาในวัน ช่วงอายุคิด ณ วันส่งออก อายุ 90 ปีขึ้นไปรวมเป็น `90+` รอบที่ออกกลางคันส่งออกพร้อมคอลัมน์ `status` | ทำได้แล้ว | `apps/api/src/research/research-csv.spec.ts`, `docs/METRICS.md` (ส่งออกข้อมูลวิจัย) |
| FR-8.4 | ไฟล์เป็นข้อมูลแฝงนาม ไม่ใช่นิรนามสมบูรณ์ ผู้ส่งออกที่ดูแลกลุ่มเล็กอาจจับคู่ได้จากวันที่และความยาวรอบ ระบบไม่มีกลไกทางเทคนิคกัน ต้องใช้ข้อตกลงการใช้ข้อมูล | ข้อจำกัด | `docs/METRICS.md` (ข้อควรระวังเรื่องการระบุตัวตนซ้ำ), `docs/PHASE2_FOLLOWUPS.md` |
| FR-8.5 | ต้องตั้ง `RESEARCH_PSEUDONYM_KEY` ทุก environment และห้ามเปลี่ยนค่า ถ้าเปลี่ยนรหัสแฝงเปลี่ยนทั้งหมด | ทำได้บางส่วน | `README.md`, `docs/PHASE2_FOLLOWUPS.md` ส่วนที่ขาด: ต้องตั้งและสำรองกุญแจเอง |

### FR-9 บันทึกการเข้าถึง (audit)

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| FR-9.1 | บันทึกการเข้าสู่ระบบ (สำเร็จ ล้มเหลว ถูกล็อก) การดูข้อมูลผู้ป่วย การจัดการ PIN/บัตร/HN ความยินยอม การส่งออกวิจัย และแบบประเมิน รวม 23 ชนิด | ทำได้แล้ว | `apps/api/src/audit/audit-actions.ts`, `apps/api/src/audit/audit.service.ts`, `apps/api/test/audit-views.e2e-spec.ts` |
| FR-9.2 | การส่งออกวิจัยบันทึก IP ผู้ส่งออก ชุดข้อมูล จำนวนผู้ป่วยและแถว ไม่บันทึกรหัสแฝงรายคน | ทำได้แล้ว | `apps/api/src/research/research.service.ts`, `docs/METRICS.md` |
| FR-9.3 | แพทย์ดูประวัติการเข้าถึงของผู้ป่วยรายคนในหน้าจัดการการเข้าถึง | ทำได้แล้ว | `apps/web/app/doctor/patients/[id]/access/page.tsx`, `apps/api/src/patient-access/patient-access.controller.ts` (`audit`) |
| FR-9.4 | การเปลี่ยนสิทธิ์ส่งออกด้วย CLI และ CLI อื่นไม่บันทึกใน audit log | ข้อจำกัด | `docs/PHASE2_FOLLOWUPS.md` (เฟส 4), `docs/METRICS.md` |

### FR-10 หน้าจอผู้ป่วย

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| FR-10.1 | หน้าหลัก: เป้าหมายและตราประทับวันนี้ เกมวันนี้ แถบสรุปวันนี้ และเกมที่เล่นล่าสุด ส่วนปฏิทินวันที่เล่น (จุดบอกจำนวนเกมต่อวัน) อยู่หน้ารางวัล | ทำได้แล้ว | `apps/web/app/patient/page.tsx`, `apps/web/app/patient/rewards/page.tsx`, `apps/api/src/progress/progress.service.ts` |
| FR-10.2 | รายการเกมและหน้าเล่นเกม มีปุ่มกลับหน้าหลัก (`/patient`) | ทำได้แล้ว | `apps/web/app/patient/games/page.tsx`, `apps/web/app/patient/games/[id]/page.tsx`, `apps/web/components/patient/GameList.tsx` |
| FR-10.3 | หน้ารางวัล (ตราที่ได้และยังไม่ได้) ตราที่ยังไม่มีเงื่อนไขปลดล็อกแสดงเป็น "ยังไม่ได้" | ทำได้บางส่วน | `apps/web/app/patient/rewards/page.tsx`, `apps/web/lib/rewards.ts`, `docs/PHASE2_FOLLOWUPS.md` (Redesign ฝั่งผู้ป่วย) |
| FR-10.4 | ตั้งค่าเสียงในเกม ตัวอักษรขนาดใหญ่ และการแจ้งเตือน | ทำได้แล้ว | `apps/web/components/Settings.tsx`, `apps/web/app/patient/settings/page.tsx`, `apps/api/src/users/users.controller.ts` |
| FR-10.5 | ข้อความฝั่งผู้ป่วยเป็นภาษาไทยสั้น ๆ ไม่มีคำเทคนิค (`SD`, `z-score`, `DSM`, `baseline`, `session`) และไม่มีถ้อยคำเชิงวินิจฉัย | ทำได้แล้ว | `scripts/wording.test.mjs` |
| FR-10.6 | วันที่หน้าจอบางส่วนใช้เวลาของเครื่อง ไม่ใช้เวลาไทย (เช่น ระยะเกิน 7 วัน) | ข้อจำกัด | `docs/PHASE2_FOLLOWUPS.md` (ค้างไว้) |

### FR-11 หน้าจอแพทย์/ผู้ดูแลและสิทธิ์

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| FR-11.1 | บทบาท 3 แบบ: ผู้ป่วย แพทย์ ผู้ดูแล แพทย์และผู้ดูแลเห็นเฉพาะผู้ป่วยที่ผูกกันไว้ ผู้ป่วยเห็นเฉพาะข้อมูลตัวเอง หน้าเว็บส่งผู้ใช้กลับหน้าของบทบาทตัวเอง | ทำได้แล้ว | `apps/api/src/auth/roles.guard.ts`, `apps/api/src/users/access.service.ts`, `apps/web/components/AppShell.tsx` |
| FR-11.2 | หน้าหลักแพทย์: รายชื่อผู้ป่วยพร้อมป้ายสถานะ และรายละเอียดผู้ป่วยที่เลือก | ทำได้แล้ว | `apps/web/app/doctor/page.tsx`, `apps/web/components/doctor/PatientList.tsx` |
| FR-11.3 | หน้าแจ้งเตือนจัดกลุ่มตามผู้ป่วย ในการ์ดของผู้ป่วยแต่ละคนแสดงรายการต่ำกว่าค่าฐานก่อน แล้วตามด้วยสูงกว่าค่าฐาน | ทำได้แล้ว | `apps/web/components/doctor/AlertCards.tsx`, `apps/web/app/doctor/alerts/page.tsx` |
| FR-11.4 | รายงานรายผู้ป่วย: ประโยคสรุป สถานะและตัวเลขรายด้านเทียบกับตัวเอง กราฟคะแนนพร้อมหมุดแบบประเมิน แบบประเมิน และส่วนงานวิจัย (แนวโน้ม z ตัวชี้วัดย่อย เกณฑ์ความยาก) ศัพท์เฉพาะ (SD, z, MoCA) มีคำอธิบายสั้น ๆ กำกับ | ทำได้แล้ว | `apps/web/components/doctor/ReportView.tsx`, `apps/web/app/doctor/report/[patientId]/page.tsx` |
| FR-11.5 | ป้ายสถานะรอบเล่น "ยังไม่สมบูรณ์" ใช้สีกลาง ไม่ใช้สีเตือน | ทำได้แล้ว | `apps/web/app/doctor/page.tsx`, `apps/web/components/doctor/ReportView.tsx` (`cc-status` ใน `apps/web/app/globals.css`) |
| FR-11.6 | หน้าส่งออกวิจัยแสดงในเมนูเฉพาะแพทย์ที่มีสิทธิ์ | ทำได้แล้ว | `apps/web/app/doctor/research/page.tsx`, `apps/web/components/AppShell.tsx` |
| FR-11.7 | แจ้งเตือน "ไม่ได้เล่นเกม N วัน" เมื่อ N ตั้งแต่ 3 | ทำได้แล้ว | `apps/api/src/patients/patients.service.ts`, `docs/METRICS.md` |
| FR-11.8 | `/alerts` ค้นทีละผู้ป่วย และ payload ของแนวโน้มใหญ่ขึ้น ขนาดข้อมูลตอนนี้ยังไม่เป็นปัญหา | ข้อจำกัด | `docs/PHASE2_FOLLOWUPS.md` (เฟส 4 ประสิทธิภาพ) |

---

## ข้อกำหนดที่ไม่ใช่เชิงหน้าที่ (NFR)

### NFR-1 การใช้งานสำหรับผู้สูงอายุ (เกณฑ์ของคณะกรรมการ)

เกณฑ์เหล่านี้ใช้กับทั้งเกมและแดชบอร์ด

**วิธีตรวจที่ใช้**
- ความต่างสี: `scripts/contrast.test.mjs` คำนวณอัตราส่วน WCAG จากคู่สีที่ระบุไว้ (ตัวอักษร 4.5:1 ตัวอักษรใหญ่และส่วนประกอบ UI 3:1) โดยอ่านสีจาก `apps/web/app/globals.css` สีล้มเหลวจะทำให้ทดสอบไม่ผ่าน
- ศัพท์เทคนิค: `scripts/wording.test.mjs`
- ขนาดปุ่ม ขนาดตัวอักษร การล้นแนวนอน: ต้องวัดจริงทั้งหน้าด้วยเบราว์เซอร์ headless Chrome ที่ 768x1024 และ 1024x768 ได้แก่ องค์ประกอบกดได้ที่เล็กกว่า 48x48 px (ไม่นับลิงก์ในย่อหน้า) ตัวอักษรที่คำนวณได้ต่ำกว่า 18 px (ไม่นับป้ายกราฟที่ระบุไว้) และการล้นแนวนอน การวัดนี้รันแล้วเมื่อ 10 ธ.ค. 2569 ด้วย `scripts/a11y-audit.mjs` (ผลอยู่ใน NFR-1.1, NFR-1.2, NFR-1.10)

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| NFR-1.1 | พื้นที่กดทุกจุดไม่เล็กกว่า 48x48 px (ไม่นับลิงก์ในย่อหน้า) | ทำได้แล้ว | `scripts/a11y-audit.mjs` วัดเมื่อ 10 ธ.ค. 2569: ทุกหน้าของผู้ป่วย แพทย์ ผู้ดูแล หน้าแรก และหน้าเข้าสู่ระบบ ที่ 768x1024, 1024x768, 360x780 ไม่พบจุดกดที่เล็กกว่า 48 px (หน้าแรกเดิม 44 px แก้แล้วใน commit `72ba9aa`) ไม่รวมปุ่มภายในเกม Unity ดู NFR-1.8 (จับผิดภาพ) และ NFR-1.9 (One Back ปุ่มราว 46 px ไม่ผ่าน) |
| NFR-1.2 | ตัวอักษรเนื้อหาไม่เล็กกว่า 18 px ข้อยกเว้น: ป้ายแกนกราฟของแพทย์ (`data-chart-label`, 15 px ในหน่วย viewBox) และตัว "ค" ในโลโก้ (ตกแต่ง, `aria-hidden`) | ทำได้แล้ว | `scripts/a11y-audit.mjs` วัดเมื่อ 10 ธ.ค. 2569 ทุกหน้าที่ 3 ขนาดจอ ไม่พบข้อความเนื้อหาต่ำกว่า 18 px (หน้าแรกเดิม 13.6-17.6 px แก้แล้วใน commit `72ba9aa`) ป้ายกราฟที่ 360 px ดู NFR-1.3 ไม่รวมตัวอักษรภายในเกม Unity ดู NFR-1.8 และ NFR-1.9 (One Back ป้ายปุ่มราว 16 px ไม่ผ่าน) |
| NFR-1.3 | ข้อยกเว้นที่ทราบแล้ว: ป้ายในกราฟรายงานแพทย์ย่อเหลือประมาณ 7 px เมื่อหน้าจอกว้าง 360 px เพราะกราฟถูกย่อทั้งภาพ (หน้าจอแพทย์ใช้บนแท็บเล็ตขึ้นไป) | ข้อจำกัด | `apps/web/components/charts.tsx` |
| NFR-1.4 | ความต่างสี WCAG AA (ตัวอักษร 4.5:1 ตัวอักษรใหญ่และส่วนประกอบ UI/โฟกัส 3:1) | ทำได้แล้ว | `scripts/contrast.test.mjs` (รันด้วย `node --test scripts/*.test.mjs`) ครอบคลุมเฉพาะคู่สีที่ระบุในไฟล์ ไม่ครอบคลุมสีที่เขียนฝังในคอมโพเนนต์หรือรูปภาพ |
| NFR-1.5 | ภาษาไทยทั้งหมด สั้น ไม่มีศัพท์เทคนิคฝั่งผู้ป่วย หน้าจอแพทย์ใช้ศัพท์คลินิกได้โดยมีคำอธิบายกำกับ | ทำได้บางส่วน | `scripts/wording.test.mjs` ตรวจเฉพาะรายการคำที่ห้ามฝั่งผู้ป่วย ความสั้นและความเข้าใจง่ายตรวจด้วยการอ่านทบทวนเท่านั้น |
| NFR-1.6 | ฟอนต์ไทยอ่านง่ายที่เปิดใช้งานได้ฟรี: เนื้อหาใช้ IBM Plex Sans Thai Looped (OFL) หัวข้อใช้ Pridi | ทำได้แล้ว | `apps/web/app/layout.tsx` |
| NFR-1.7 | ตัวเลือก "ตัวอักษรขนาดใหญ่" ฝั่งผู้ป่วยขยายทั้งหน้า (ใช้ `zoom`) ที่ 360 px ตราประทับ 4 อันตัดบรรทัดเป็น 3+1 และ "3 จาก 9" ตัดบรรทัดในช่อง | ข้อจำกัด | `docs/PHASE2_FOLLOWUPS.md` (Redesign ฝั่งผู้ป่วย: ค้างไว้) |
| NFR-1.8 | จับผิดภาพ: UI ภาษาไทย, เวลาจำกัดด่านละ 180 วินาที (เล่นครบ 3 ด่านไม่เกิน 9 นาที), ปุ่มพัก/ตัวช่วย/วิธีเล่นไม่เล็กกว่า 48 px และเห็นภาพครบทั้งแท็บเล็ตแนวตั้งและแนวนอน | ทำได้แล้ว | repo Unity: ภาษาไทย commit `9446cf7` (`Assets/Editor/CogniCareThai.cs`), ขนาดปุ่ม 96 หน่วยและ `FitWidth` commit `4581e40` (`Assets/Scripts/UI/FitWidth.cs`, `Assets/Scripts/Editor/AutoProjectSetup.cs`), เวลา `Assets/Scripts/Data/Levels/Level1-3.asset` ตรวจจากภาพหน้าจอ 10 ธ.ค. 2569 ที่ 720x768 และ 980x576: ปุ่มพักวัดได้ราว 48 px ที่ 720x768 (คาบเส้น ผ่านเกณฑ์แต่ไม่เหลือส่วนเผื่อ) ตัวช่วยราว 50 px ภาพไม่ล้นจอ และแตะจุดต่างแล้วนับถูก (spot build `6b1fb23187b0`) |
| NFR-1.9 | One Back: ความยาวหนึ่งรอบที่สังเกตได้ประมาณ 6.5 นาที (ไม่เกิน 10 นาที) ไม่มีซอร์สจึงแก้ไขเกมไม่ได้ ข้อค้นพบด้านการใช้งานของผู้สูงอายุ (วัดที่ 720x768): ปุ่ม "ออก" "วิธีเล่น" "ธีม" "เสียง" สูงราว 46 px (ต่ำกว่า 48 px) ป้ายปุ่มราว 16 px (ต่ำกว่า 18 px) ชื่อเกม "One back task" เป็นภาษาอังกฤษ ข้อความผิดพลาดซ้อนทับปุ่มเลือกระดับ และไม่พบปุ่มหยุดพักระหว่างเล่น | ข้อจำกัด | `docs/superpowers/plans/2026-12-09-phase5-usability-doctor-redesign.md` (Task 6, เวลาที่สังเกตจากรอบจริง), `docs/unity/ONEBACK_TODO.md` (Elderly-usability findings) |
| NFR-1.10 | หน้าเว็บใช้ได้ทั้งแท็บเล็ตแนวตั้ง (768x1024) และแนวนอน (1024x768) ไม่ล้นแนวนอน | ทำได้แล้ว | `scripts/a11y-audit.mjs` วัดเมื่อ 10 ธ.ค. 2569: ไม่มีหน้าใดล้นแนวนอนที่ 768x1024, 1024x768 และ 360x780 (ตารางยาวเลื่อนในกรอบของตัวเองได้) |
| NFR-1.11 | เว็บเปลี่ยนภาษาไทย/อังกฤษได้จากทุกหน้า โดยเกมหรือฟอร์มที่ทำค้างไว้ไม่หาย | ทำได้บางส่วน | `apps/web/lib/i18n.tsx`, `apps/web/lib/en/*.json`, `scripts/i18n.test.mjs` (ตรวจว่ามีคำแปลครบ) ทดสอบสลับภาษาระหว่างเกมจับผิดภาพและฟอร์มเพิ่มผู้ป่วยเมื่อ 20 ธ.ค. 2569 ข้อจำกัด: ข้อความในตัวเกมยังเป็นภาษาไทย บัตร QR ที่พิมพ์เป็นภาษาไทยเสมอโดยตั้งใจ และตัวเลือกวันที่ใช้ภาษาของเบราว์เซอร์ |
| NFR-1.12 | มีสถานะกำลังโหลดตอนเข้า/ออกจากระบบและระหว่างรอข้อมูล ไม่มีหน้าว่าง | ทำได้แล้ว | `apps/web/components/Loading.tsx`, `apps/web/components/AppShell.tsx` บันทึกสิ่งที่อยู่บนจอตอนเข้า ออก และรีโหลดเมื่อ 20 ธ.ค. 2569 ไม่พบหน้าว่าง |

### NFR-2 ความปลอดภัยและความเป็นส่วนตัว (PDPA)

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| NFR-2.1 | เลข HN เข้ารหัส AES-256-GCM และค้นด้วยแฮช HMAC-SHA256 คนละกุญแจ (`HN_ENC_KEY`, `HN_LOOKUP_KEY`) | ทำได้แล้ว | `apps/api/src/patient-auth/hn-crypto.ts`, `apps/api/src/patient-auth/hn-crypto.spec.ts`, `README.md` (HN keys) |
| NFR-2.2 | ต้องมีความยินยอมก่อนเก็บผลการเล่น และความยินยอมงานวิจัยแยกกัน ถอนได้ | ทำได้แล้ว | ดู FR-2.1 ถึง FR-2.4 |
| NFR-2.3 | บันทึกการเข้าถึงข้อมูลผู้ป่วยและการส่งออก | ทำได้แล้ว | ดู FR-9.1 ถึง FR-9.2 |
| NFR-2.4 | ข้อมูลวิจัยใช้รหัสแฝง HMAC-SHA256 จากกุญแจ `RESEARCH_PSEUDONYM_KEY` ตัดข้อมูลระบุตัวตน และรวมกลุ่มอายุ 90+ | ทำได้แล้ว | `apps/api/src/research/research-csv.ts`, `docs/METRICS.md` |
| NFR-2.5 | ล็อก PIN ผิดซ้ำ ตอบข้อความเดียวกันเมื่อ HN ไม่มีในระบบ (ลดการเดาว่า HN ใดมีอยู่) | ทำได้แล้ว | `apps/api/src/patient-auth/patient-auth.service.ts`, `apps/api/src/patient-auth/pin-lock.service.ts` |
| NFR-2.6 | log ความผิดพลาดของข้อมูลที่ถูกปฏิเสธบันทึกเฉพาะชื่อฟิลด์และกติกา ไม่บันทึกค่า | ทำได้แล้ว | `apps/api/src/main.ts` (commit `08eb11f`) |
| NFR-2.7 | ข้อมูลส่งออกวิจัยยังเป็นข้อมูลแฝงนาม เสี่ยงระบุตัวซ้ำในกลุ่มเล็ก | ข้อจำกัด | ดู FR-8.4 |
| NFR-2.8 | ยืนยันตัวตนผู้เล่นด้วยกล้องโดยตรวจใบหน้าบนเครื่อง ภาพและลายเซ็นใบหน้าไม่ออกจากเครื่อง ส่งเฉพาะจำนวนจุดตรวจ ผู้ป่วยไม่เห็นผล | ทำได้บางส่วน | `apps/web/lib/face/*`, `apps/web/components/patient/CameraGate.tsx`, `packages/shared/src/identity.ts`, `apps/api/src/sessions/sessions.service.ts`, `apps/web/components/doctor/CameraResult.tsx`, UC-15 ทดสอบบนคอมด้วยกล้องจำลองเท่านั้น ยังไม่ได้ทดสอบกับคนจริงและ iPad เกณฑ์ความคล้าย 0.5 เป็นค่าชั่วคราว ยังไม่ป้องกันการใช้รูปถ่ายแทนคน และลายเซ็นใบหน้าในเครื่องไม่ได้เข้ารหัส ผลเทียบกับคนที่ลงทะเบียนหน้าบนเครื่องนั้น จึงควรมีผู้ดูแลหรือเจ้าหน้าที่อยู่ด้วยตอนลงทะเบียน ตอน deploy ต้องขึ้น migration และ API ก่อนเว็บ |
| NFR-2.9 | อายุโทเค็นเข้าระบบ 8 ชั่วโมง (ตั้งได้ด้วย `JWT_EXPIRES_IN`) | ทำได้แล้ว | `apps/api/src/auth/auth.module.ts` |

### NFR-3 ความน่าเชื่อถือ

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| NFR-3.1 | ข้อมูลไม่หายเมื่อเครือข่ายหลุดระหว่างเล่น ผลรอบเก็บในคิวบนเครื่องแล้วส่งทีหลัง | ทำได้บางส่วน | ดู FR-4 ส่วนที่ขาด: ผลที่ API ปฏิเสธถูกทิ้ง และ One Back ที่ปิดกลางคันไม่มีข้อมูลรายข้อ (FR-3.3, FR-3.5) |
| NFR-3.2 | ส่งซ้ำได้โดยไม่เกิดข้อมูลซ้ำ: เหตุการณ์มี `clientEventId` และข้ามตัวซ้ำในรอบเดียวกัน | ทำได้แล้ว | `apps/api/src/sessions/sessions.service.ts`, `docs/GAME_BRIDGE.md` (`POST /api/sessions/:id/events`), `apps/api/test/sessions.e2e-spec.ts` |
| NFR-3.3 | เวลาของเหตุการณ์คำนวณฝั่งเซิร์ฟเวอร์จาก `started_at + tMs` ไม่พึ่งนาฬิกาเครื่อง | ทำได้แล้ว | `docs/GAME_BRIDGE.md` |
| NFR-3.4 | `end` กับ `addEvents` ตรวจสถานะแบบ check-then-act ถ้ามีคำขอพร้อมกันอาจได้ 500 แทน 409 แต่ไม่เกิดแถวซ้ำ | ข้อจำกัด | `docs/PHASE2_FOLLOWUPS.md` |
| NFR-3.5 | API ตอบสำเร็จแต่อ่านไม่ทันใน 15 วินาที หน้าเว็บขึ้น "รอบนี้บันทึกไว้แล้ว" แทนส่ง `session:saved` ข้อมูลไม่หาย | ข้อจำกัด | `docs/PHASE2_FOLLOWUPS.md` |
| NFR-3.6 | เคยพบรอบ One Back ที่ค้าง `in_progress` หนึ่งครั้ง ยังหาสาเหตุไม่ได้ ให้เฝ้าดู | ข้อจำกัด | `docs/PHASE2_FOLLOWUPS.md` (ข้อสังเกตจากการทดสอบจริง) |

### NFR-4 ประสิทธิภาพ (บันทึกตามที่เป็นอยู่ ไม่มีเกณฑ์ตัวเลข)

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| NFR-4.1 | ผลแนวโน้มเก็บแคชใน Redis ช่วงสั้น คำขอประวัติหนึ่งครั้งโหลดทุกรอบของผู้ป่วยหนึ่งคน (เลือกคอลัมน์ `payload` เกินจำเป็น) ขนาดข้อมูลตอนนี้ยังไม่เป็นปัญหา | ทำได้บางส่วน | `apps/api/src/progress/progress.service.ts`, `docs/PHASE2_FOLLOWUPS.md` (เฟส 3 ค้างไว้) |
| NFR-4.2 | ส่งออกวิจัยสร้างไฟล์ CSV ในหน่วยความจำทั้งก้อน เหมาะกับขนาดปัจจุบัน | ข้อจำกัด | `docs/METRICS.md` (ส่งออกข้อมูลวิจัย), `apps/api/src/research/research.service.ts` |
| NFR-4.3 | build ของเกม Unity ไม่เก็บใน git โหลดผ่าน `npm run game:fetch` จาก GitHub Release | ทำได้แล้ว | `README.md` (Updating a game build), `scripts/game-fetch.mjs` |

### NFR-5 ความเข้ากันได้

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| NFR-5.1 | ใช้งานบน Chrome (เดสก์ท็อป) | ทำได้บางส่วน | พัฒนาและตรวจภาพหน้าจอด้วย headless Chrome (`docs/PHASE2_FOLLOWUPS.md`) ยังไม่มีชุดทดสอบเว็บอัตโนมัติ |
| NFR-5.2 | ใช้งานบน iPad Safari | ข้อจำกัด | ยังไม่ได้ทดสอบบนอุปกรณ์จริง ไม่มีหลักฐานการทดสอบในโปรเจกต์ |
| NFR-5.3 | เกม Unity WebGL ต้องปิดการบีบอัดไฟล์ build (Compression Format = Disabled) เพราะโฮสต์แบบ static ไม่ส่ง `Content-Encoding` | ทำได้แล้ว | `docs/GAME_BRIDGE.md` (Unity build notes) |
| NFR-5.4 | `next` อัปเกรดเป็น 16.4.6 แล้ว และ `next build` ผ่าน (ประกาศความปลอดภัยของ 16.4.3 หมดไป) | ทำได้แล้ว | commit `8932887` (อัปเกรด next เป็น 16.4.6), `README.md` (Known audit findings) |

### NFR-6 การดูแลรักษา

| รหัส | ข้อกำหนด | สถานะ | หลักฐาน |
|---|---|---|---|
| NFR-6.1 | API มี unit test (ไฟล์ `*.spec.ts` ข้างโค้ด) และ e2e test ใน `apps/api/test/` พร้อมเกณฑ์ coverage บรรทัด 80% | ทำได้แล้ว | `apps/api/src/**/*.spec.ts`, `apps/api/test/*.e2e-spec.ts`, `README.md` (Tests) |
| NFR-6.2 | ตรรกะร่วมอยู่ที่ `packages/shared` มีทดสอบบริดจ์ ส่วนสคริปต์เว็บมีทดสอบความต่างสี ศัพท์ และสคริปต์ build เกม | ทำได้แล้ว | `packages/shared/test/`, `scripts/*.test.mjs` |
| NFR-6.3 | เว็บยังไม่มีชุดทดสอบ ใช้ typecheck และภาพหน้าจอแทน | ข้อจำกัด | `docs/PHASE2_FOLLOWUPS.md` (ตรวจหน้าเว็บด้วยภาพหน้าจอ) |
| NFR-6.4 | เปลี่ยนสคีมาด้วย Prisma migration ไม่ลบข้อมูลเดิม (เช่น การย้ายคะแนนเกมเข้าด้าน DSM-5 คงจำนวนแถวเดิม) | ทำได้แล้ว | `apps/api/prisma/migrations/`, `docs/METRICS.md` (การย้ายคะแนนเดิม) |
| NFR-6.5 | `npm test` ที่ราก repo ใช้ไม่ได้บน Windows เพราะ glob ให้รัน `node --test scripts/*.test.mjs` และ `npm test -w apps/api` แยก | ข้อจำกัด | `docs/PHASE2_FOLLOWUPS.md` (ค้างจากก่อนเฟส 2) |
| NFR-6.6 | มีช่องโหว่ที่ทราบและยอมรับไว้ (`npm audit` 3 รายการ ในสายของ Prisma CLI ไม่เกี่ยวกับคำขอ) | ข้อจำกัด | `README.md` (Known audit findings) |
| NFR-6.7 | CSS รุ่นเก่าที่ยังมีอยู่และยังถูกใช้: `.card` (ใช้ใน SpotDemo) และ `.btn` `.btn-primary` `.btn-ghost` `.btn-sm` (หน้าแรกและ SpotDemo; หน้าเข้าสู่ระบบใช้ `cc-btn`) คลาสรุ่นเก่าอื่นถูกลบแล้ว | ทำได้บางส่วน | `apps/web/app/globals.css` |

---

## งานในอนาคต (ยังไม่ได้ทำ ไม่นับเป็นข้อกำหนดที่ทำแล้ว)

- **กล้องยืนยันตัวตน:** ทดสอบบน iPad กับคนจริงแล้วตั้งเกณฑ์ความคล้ายใหม่ ป้องกันการใช้รูปถ่ายแทนคน และเข้ารหัสลายเซ็นใบหน้าในเครื่อง
- **One Back:** เมื่อได้ซอร์สโค้ด ให้ส่งเหตุการณ์ระหว่างเล่น ใส่ `tMs` ส่ง `idle`/`pause`/`resume` และใช้ key ด้านใหม่ (รายการเต็มใน `docs/unity/ONEBACK_TODO.md`)
- **คะแนนด้านของ One Back:** รอตัดสินว่าให้เซิร์ฟเวอร์คำนวณจากความแม่นยำหรือใช้ค่าจากเกม
- **ทดสอบบน iPad Safari จริง** (NFR-5.2)
- **ข้อค้างอื่น ๆ:** ดู `docs/PHASE2_FOLLOWUPS.md`
