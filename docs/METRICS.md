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

## ผลต่อจุดของจับผิดภาพ (คำนวณจากเหตุการณ์ ไม่เก็บตาราง)

ต่อ session และ `spotId` (0-based ตรงกับ `level_spots.spot_index`):
- `found` = มี `tap_hit` ของ `spotId` นั้น
- `hint_used` = มี `hint_used` ของ `spotId` นั้น
- `found_at_ms` = active time (ตัดช่วงพักเหมือนด้านบน) ของ `tap_hit` แรกของจุดนั้น
- session ที่ไม่มีเหตุการณ์สตรีม (ไม่มี `t_ms`) ไม่นำมาคิด

## `difficulty_threshold` (ระดับความยากที่หาเจอได้สม่ำเสมอ)

ค่าความยากสูงสุดที่ผู้ป่วยหาจุดต่างเจอได้อย่างน้อย 80% โดยไม่ใช้ตัวช่วย เป็น**ค่าดิบสำหรับดูแนวโน้ม ไม่ใช่เกณฑ์วินิจฉัย**

- **ข้อมูลเข้า:** session spot ที่จบแล้วด้วยสถานะ `completed`, `timed_out` หรือ `out_of_mistakes` (ไม่นับ `abandoned`) และมีเหตุการณ์สตรีม ล่าสุด `WINDOW_SESSIONS` = 10 รอบ ณ วันที่ประเมิน; ต้องนับ `timed_out`/`out_of_mistakes` เพราะในเกมนี้ `completed` แปลว่าหาเจอครบทุกจุด รอบที่ผู้ป่วยหาจุดยากไม่เจอจึงจบด้วยสองสถานะนี้ ถ้าตัดออกค่าจะสูงเกินจริง; `abandoned` คือออกกลางคัน ไม่ได้สะท้อนความสามารถ; แต่ละ attempt = (จุด, หาเจอโดยไม่ใช้ตัวช่วยของจุดนั้นหรือไม่) ใช้ `difficulty_score` v2 ของจุด
- **แบ่งช่วง:** ความกว้าง `BAND` = 0.1 บนช่วง [0,1]
- **ค่า:** ขอบบนของช่วงสูงสุดที่มี attempt >= `MIN_ATTEMPTS` (5) และอัตราหาเจอ >= `FOUND_RATE` (0.8); เป็น null ถ้าไม่มีช่วงใดผ่าน หรือมี session < `MIN_SESSIONS` (3)
- **อนุกรมรายสัปดาห์:** หนึ่งจุดต่อสัปดาห์ (จันทร์ เวลา Asia/Bangkok) ตั้งแต่ session แรกที่เข้าเกณฑ์ถึงวันนี้ ประเมิน ณ สิ้นสัปดาห์นั้นจาก 10 รอบล่าสุด (`sessions` = จำนวนรอบในหน้าต่าง); สัปดาห์ที่ไม่มี session ของตัวเองเป็นช่องว่าง (threshold null, `sessions` = 0) ไม่ยกค่าสัปดาห์ก่อนมา; null = ช่องว่างในกราฟ ไม่ใช่ 0

| ค่าคงที่ | ค่า |
|---|---|
| `WINDOW_SESSIONS` | 10 |
| `MIN_SESSIONS` | 3 |
| `BAND` | 0.1 |
| `MIN_ATTEMPTS` | 5 |
| `FOUND_RATE` | 0.8 |

## สูตรความยากจุดต่าง v2 (`level_spots.difficulty_score`)

ทุกพจน์ normalise เป็น [0,1] (สูง = ยาก) น้ำหนักตั้งต้น:

`D_v2 = 0.30*(H_local/8) + 0.15*(1 - min(rms/0.5, 1)) + 0.05*(H_global/8) + 0.25*(1 - min(dE/50, 1)) + 0.25*NMI`

dE = CIEDE2000 เฉลี่ยใน patch (Lab), NMI = MI_corrected / min(H(A), H(B)) จาก 2-D histogram 256 bin (เป็น 1 เมื่อ entropy เป็น 0 ทั้งสองฝั่ง, 0 เมื่อเป็น 0 ฝั่งเดียว) คอลัมน์ `level_spots.mutual_info` เก็บค่า **corrected** (`mutual_info_corrected` ใน `level_spots.json`) = max(MI ดิบ - baseline, 0) โดย baseline = ค่าเฉลี่ย MI(A, shuffle(B)) จากการสลับพิกเซล 10 ครั้ง (seed คงที่, 256 bin) เพื่อหัก bias ของ histogram v1 คงสูตรเดิมไว้เทียบ รายละเอียดและวิธีรันดู `README_entropy.md` ใน repo Unity

**ข้อจำกัดที่ต้องบอกตรง ๆ:** ลำดับ L1 < L2 < L3 เป็นจริงใน v2 เท่านั้น และห่างกันน้อย; ที่ 256 bin มีชุดน้ำหนักเพียง 59.6% ที่ยังได้ L1 < L2 < L3 และถ้าใช้เฉพาะพจน์สองภาพ (dE, MI) L1 จะถูกจัดว่ายากสุด ค่านี้จึงเป็นดัชนีเชิงสัมพัทธ์ ไม่ใช่การวัดความยากสัมบูรณ์
