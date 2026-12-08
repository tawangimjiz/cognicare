# ตัวชี้วัดจากเหตุการณ์ระหว่างเล่น (เฟส 2)

ตัวชี้วัดทั้งหมดเป็น**ค่าดิบสำหรับดูแนวโน้ม ไม่ใช่เกณฑ์วินิจฉัย** ไม่มีค่าตัดว่าปกติหรือผิดปกติ ใช้เทียบกับค่าของผู้ป่วยคนเดียวกันในครั้งก่อน ๆ เท่านั้น

ที่มา: `packages/shared/src/attention-metrics.ts` (ฟังก์ชันบริสุทธิ์ ทดสอบด้วย `node --test`) · นิยามในฐานข้อมูล: `metric_definitions` (`kind = 'indicator'`) จาก migration `20261208100000_phase2_event_log` · API คำนวณตอน `PUT /api/sessions/:id` ใน transaction เดียวกับการบันทึกคะแนนด้าน

## การเก็บค่า

- เก็บใน `session_scores` แถวละตัวชี้วัด: ค่าดิบอยู่ที่ `raw_score`, `normalized_score` เป็น NULL, `metric_id` ชี้ `metric_definitions` (`key`, `kind = 'indicator'`, `unit`, `max_raw_score` เป็น NULL)
- ตัวที่คำนวณไม่ได้ (เงื่อนไข null ในตาราง) **ไม่ถูกเขียนเป็นแถว** (ไม่มีแถว = ไม่มีค่า ไม่ใช่ 0)
- คะแนนด้านแบบเดิมคือ `kind = 'domain_score'` ทุกที่ที่แสดงผลหรือคำนวณแนวโน้มต้องกรอง `kind = 'domain_score'` เพื่อไม่ให้ตัวชี้วัดปนเข้าไป
- จับผิดภาพ: คำนวณเฉพาะ session ที่มีเหตุการณ์ชุดใหม่ที่มี `t_ms`; นับเฉพาะ `tap_hit` / `tap_miss` (ชนิดเก่า `hit` / `miss` ไม่นับ)
- One Back: คำนวณจาก trial ใน `session:end` ดูข้อกำหนดด้านล่าง

## เวลาที่ใช้งานจริง (active time)

ตัดช่วง `pause` -> `resume` ออก; pause ที่ไม่มี resume ถือว่าพักถึงจบ **T** = `t_ms` ของ `session_end` (ถ้าไม่มีใช้ `totalDurationMs` จาก body ของ end) ลบผลรวมช่วงพัก การแบ่งครึ่ง/สามส่วนและช่วงห่างทั้งหมดใช้เวลานี้

## จับผิดภาพ (spot) ด้าน `complex_attention` สมาธิและความใส่ใจ

| key | หน่วย | นิยาม | null (ไม่มีแถว) เมื่อ |
|---|---|---|---|
| `vigilance_decrement` | `ratio` (สัดส่วน) | ความแม่นยำการแตะ hit/(hit+miss) ในครึ่งแรกของ T ลบครึ่งหลัง; บวก = แม่นลดลงช่วงหลัง | T ≤ 0 หรือครึ่งใดครึ่งหนึ่งแตะ < 2 ครั้ง |
| `inter_find_interval_slope` | `ms_per_find` (ms ต่อจุด) | ความชันกำลังสองน้อยสุดของช่วงห่างระหว่าง hit ที่ติดกัน (active ms) เทียบลำดับที่ (ช่วงแรก = เริ่ม -> hit แรก); บวก = หาช้าลงเรื่อย ๆ | hit < 3 |
| `idle_count` | `count` (ครั้ง) | จำนวนเหตุการณ์ `idle` | ไม่เคย (0 ได้) |
| `idle_total_ms` | `ms` | ผลรวม `payload.durationMs` ของ `idle` (ตัดส่วนที่ทับช่วงพักและส่วนเกิน T ทิ้ง) | ไม่เคย (0 ได้) |
| `late_miss_ratio` | `ratio` (สัดส่วน) | miss ในหนึ่งในสามสุดท้ายของ T / miss ทั้งหมด | T ≤ 0 หรือไม่มี miss |

`idle`: `tMs` = เวลาเริ่มช่วงไม่ขยับ, `data.durationMs` = ความยาวทั้งช่วง (>= `idleMs` = 10 000 ms); ตัวจับหยุดนับตอนพัก

## One Back (oneback) ด้าน `executive_function` การคิดวางแผนและความจำขณะทำงาน

หมายเหตุ: คะแนนด้านของ One Back (เกมส่ง `focus`) ลงที่ `complex_attention` แต่ตัวชี้วัดดิบด้านล่างเก็บใต้ `executive_function` (`domain_id` = 2) ตาม `metric_definitions`; การกรองตามด้านจึงเห็นสองส่วนนี้คนละด้าน

| key | หน่วย | นิยาม | null (ไม่มีแถว) เมื่อ |
|---|---|---|---|
| `oneback_accuracy` | `ratio` (สัดส่วน) | trial ที่ตอบถูก (correct) / trial ทั้งหมด | ไม่มี trial |
| `oneback_mean_rt_ms` | `ms` | ค่าเฉลี่ย `reactionTimeMs` ของ trial ที่ตอบถูกและมี RT | ไม่มี trial ที่ตอบถูกและมี RT |
| `oneback_hit_rate` | `ratio` (สัดส่วน) | ตอบในข้อเป้าหมาย / ข้อเป้าหมาย | ไม่มีข้อเป้าหมาย |
| `oneback_false_alarm_rate` | `ratio` (สัดส่วน) | ตอบในข้อไม่ใช่เป้าหมาย / ข้อไม่ใช่เป้าหมาย | ไม่มีข้อไม่ใช่เป้าหมาย |
| `oneback_d_prime` | `z` | z(H) - z(F) ด้วย log-linear correction: H=(hit+0.5)/(target+1), F=(fa+0.5)/(nontarget+1) | ไม่มีข้อเป้าหมายหรือไม่ใช่เป้าหมาย |

ข้อกำหนด trial ของ One Back (รูปแบบจริงเป็น snake_case ดู `docs/unity/ONEBACK_PAYLOAD.md`):
- **ไม่นับ** trial ที่ไม่ตอบ (omission, `player_answer = null`), trial ฝึก (`is_practice = true`) และ trial ที่ฟิลด์ไม่ครบ ตรงกับ `valid_trials` ของเกมเอง
- `isTarget` = `is_target`; `responded` = `player_answer == 'yes'`; `correct` = `outcome` เป็น `hit` หรือ `correct_rejection`; RT = `reactionTimeMs` ของเหตุการณ์ ถ้าไม่มี (หรือติดลบ) ใช้ `payload.reactionTimeMs` แทน
- รูปแบบ camelCase เดิม (`isTarget`, `correct`, `responded?`) ที่ mock ส่งยังรับได้

## ข้อควรระวังในการตีความ

- `inter_find_interval_slope` มีแนวโน้มเป็น**บวกตามธรรมชาติ** (จุดที่หาง่ายถูกเจอก่อน) จึงควรดูเทียบ baseline ของผู้ป่วยคนเดียวกัน ไม่ใช่ค่าสัมบูรณ์
- ค่าจาก session สั้นหรือแตะน้อยไม่เสถียร (จึงมีเงื่อนไข null) และเกมคนละเกมไม่ควรเทียบกันโดยตรง
- เฟส 2 เก็บค่าดิบเท่านั้น (ไม่มี z-score ต่อ baseline หรือการแจ้งเตือน เป็นงานเฟสถัดไป)
- ตรวจแล้ว end-to-end เมื่อ 2026-12-08 ด้วยการเล่นจับผิดภาพจริง: 14 เหตุการณ์ ครบ 8 ชนิด และคำนวณตัวชี้วัดด้วยมือตรงกับที่ระบบเก็บ
