# GreekYogurtOrderApp

ระบบรับและจัดการออเดอร์สำหรับร้าน Greek & More ใช้งานผ่านเบราว์เซอร์บน iPad, Android และคอมพิวเตอร์ รองรับ Firebase Authentication, Firestore real-time sync, Excel export และ JSON backup โดยไม่ใช้ Cloud Functions หรือ Firebase Storage

## ฟังก์ชันหลัก

- ล็อกอินฝั่งร้านด้วย Firebase Email/Password และตรวจสิทธิ์ Staff จาก `users/{uid}` (`role: "staff"`, `active: true`)
- รับออเดอร์หลายแก้ว เลือกช่องทางขาย (`หน้าร้าน`, `Openchat`, `Lineman`, `Grab`) ปรับราคาและกฎท็อปปิ้ง/กราโนล่าตามช่องทาง แก้ไข ทำสำเนา และปรับจำนวน
- ระบบ **Customer QR Ordering** สำหรับลูกค้าผ่าน `/order` และ `/order/status/:requestId` (Anonymous Authentication, ล็อกราคาและกฎเฉพาะหน้าร้าน, ไม่มีตัวเลือกช่องทางหรือวิธีชำระเงิน, แสดงรายการหมดและตรวจซ้ำก่อนส่ง)
- หน้าจัดการคำขอลูกค้าฝั่งร้าน (`/customer-requests`, `/customer-requests/:id`) ยืนยัน/ปฏิเสธแบบ atomic transaction พร้อมตรวจราคาและตัวเลือกซ้ำจากข้อมูล private ของร้าน และรองรับจ่ายแยกแก้ว/จ่ายผสม (`สด`, `โอน`, `โครงการ`; ห้าม `Platform` สำหรับ QR)
- ระบบ **Configurable Catalogue V3** จัดการกลุ่มตัวเลือก (`optionGroups`) และตัวเลือก (`choices`) แบบ archive-only, ค่าบวกแยกตามช่องทางขายรวม `customerQr`, และซิงก์ข้อมูลสาธารณะ (`publicProjection`) แบบ atomic
- เลือกบรรจุภัณฑ์ท็อปปิ้งต่อรายการ (`included` / `separated`) พร้อมค่าบวกตามช่องทาง และสวิตช์เปิด-ปิดระดับร้านและระดับสินค้า
- เลขคิวรายวัน `Q001` และเลขออเดอร์ `YYYYMMDD-001` สร้างด้วย Firestore transaction ภายใต้เขตเวลา `Asia/Bangkok`
- คิวเรียลไทม์ พร้อมเสียงแจ้งเตือนแบบ opt-in, พร้อมส่ง, ยกเลิก, เรียกคืนเข้าคิว และแก้ไขออเดอร์ที่ยังไม่เสร็จ
- การควบคุมเปิด-ปิดรับออเดอร์ QR ในหน้า `Settings` แบบแยกสิทธิ์ (Staff ทุกคนปิดฉุกเฉินได้; การเปิดกลับต้องมี `canManageCustomerOrdering: true` พร้อมเหตุผลและ audit log)
- ประวัติ รายงานสรุปยอดขายแยกตามช่องทางขาย/วิธีชำระเงิน/รายชั่วโมง Excel export และ JSON backup/restore v2 (รวม `optionGroups` และ `choices`)

## โครงสร้างสำคัญ

```text
src/
  components/                  Layout, ProductModal, OptionGroupManager และคอมโพเนนต์คิว/ตั้งค่า
  pages/                       หน้าจอฝั่งร้าน (12 หน้า) และฝั่งลูกค้า Customer QR (3 หน้า)
  App.tsx / CustomerOrderingApp.tsx / routes.ts  Routing และการแยก boundary ระหว่าง Staff กับ Customer QR
  store.tsx / types.ts / data.ts                 Auth, real-time state, cart state และข้อมูลเริ่มต้น
  lib.ts / orderActions.ts / history.ts / reporting.ts  กฎราคา คิว วันเวลา และรายงาน
  optionCatalogue*.ts / catalogueAdmin.ts / publicProjection.ts  Configurable Catalogue V3 และ projection
  customer*.ts / trustedCustomerConfirmation.ts  Customer QR payload, retry/lock และ trusted confirmation
  staffAuthorization.ts / staffFirestore.ts      ตรวจสิทธิ์ Staff จาก users/{uid}
  runtimeConfig*.ts / appCheck*.ts               Runtime config และ App Check bootstrap (แยก Production/UAT)
firestore.production.rules     กฎความปลอดภัยหลักของ Firestore (ผูกใน firebase.json)
firestore.indexes.json         Composite indexes สำหรับคำค้นแบบจำกัดและแบ่งหน้า
firebase.json                  Configuration หลักสำหรับ Production (ชี้ firestore.production.rules)
firebase.customer-uat.json     Configuration สำหรับ Isolated Customer QR UAT
CURRENT_STATUS.md              สถานะปฏิบัติการล่าสุดของโปรเจกต์
ROADMAP.md                     ทิศทาง ความคืบหน้า และ release gates
AGENTS.md                      กติกาการทำงานและขอบเขตความปลอดภัยสำหรับ AI agents
```

## รันในเครื่องทันที

ต้องใช้ Node.js 22+ และ pnpm (`11.7.0`)

```bash
pnpm install
pnpm dev
```

Customer QR Ordering ใช้ค่าคอนฟิกแบบ fail-closed ใน `.env.local`:

```text
VITE_APP_ENVIRONMENT=local
VITE_CUSTOMER_QR_ENABLED=false
```

- Local development: ต้องกำหนด `VITE_APP_ENVIRONMENT=local` และเลือก `VITE_CUSTOMER_QR_ENABLED` เป็น `true` หรือ `false` อย่างชัดเจน ค่าที่หายไปหรือไม่ถูกต้องจะปิด Customer QR
- Customer QR UAT: workflow กำหนด `customer-qr-uat` และ `true` พร้อม Firebase config ของ `greek-yogert-customer-uat-2026`
- Production (`greek-yogert`): เปิดใช้งาน Customer QR แล้ว โดย workflow กำหนด `VITE_APP_ENVIRONMENT=production` และ `VITE_CUSTOMER_QR_ENABLED=true` และยังมี runtime control `settings/customerOrdering` แบบ fail-closed ควบคุมการรับคำสั่งซื้อใหม่

ห้าม commit `.env.local` หรือ Firebase credentials จริง

เปิด URL ที่ Vite แสดง หากยังไม่มี `.env.local` ระบบจะเข้าโหมดทดลองและเก็บข้อมูลใน `localStorage` ใช้ `shop@example.com` / `123456` เพื่อทดลองได้ โหมดนี้ไม่ซิงก์ข้ามอุปกรณ์และไม่ควรใช้เป็นฐานข้อมูลร้านจริง

ตรวจสอบก่อนส่งขึ้นระบบ:

```bash
pnpm exec tsc -b
pnpm lint
pnpm test
pnpm build
```

(สำหรับงานที่แก้กฎความปลอดภัยหรือขอบเขตสิทธิ์ ให้รัน `pnpm test:rules` ร่วมกับ Firestore Emulator และ JDK 21+)

## ตั้งค่า Firebase (แผน Spark / free tier)

1. สร้างโปรเจกต์ที่ [Firebase Console](https://console.firebase.google.com/)
2. เปิด **Authentication > Sign-in method > Email/Password** (สำหรับ Staff) และ **Anonymous** (สำหรับลูกค้า `/order`)
3. เปิด **Firestore Database** และเลือก location ใกล้ผู้ใช้ เช่น `asia-southeast1`
4. เพิ่ม Web app ใน Project settings แล้วคัดลอกค่า config
5. คัดลอก `.env.example` เป็น `.env.local` และใส่ค่าทั้งหมด
6. คัดลอก `.firebaserc.example` เป็น `.firebaserc` แล้วเปลี่ยน project id
7. สร้างบัญชี Staff ใน **Authentication > Users** (อย่าใส่รหัสผ่านจริงใน source code) และกำหนดสิทธิ์ที่ `users/{uid}` ด้วย `role: "staff"` และ `active: true` (เพิ่ม `canManageCustomerOrdering: true` เฉพาะบัญชีที่ได้รับอนุญาตให้เปิดรับ Customer QR กลับ; client ไม่สามารถสร้างหรือแก้เอกสารสิทธิ์เองได้)
8. deploy rules และ indexes ด้วยไฟล์หลัก (`firebase.json` ชี้ไปที่ `firestore.production.rules` และ `firestore.indexes.json` แล้ว ไม่ได้ใช้ `firestore.rules` รุ่นเก่า):

```bash
pnpm dlx firebase-tools deploy --only firestore:rules,firestore:indexes
```

## Data model

- `products/{productId}`: ราคา กฎตามช่องทาง สถานะ รายละเอียด และการผูก `optionGroupAssignments`
- `optionGroups/{groupId}` และ `optionGroups/{groupId}/choices/{choiceId}`: ข้อมูล Configurable Catalogue V3 ฝั่งร้าน (private)
- `publicMenu/{productId}`, `publicOptionGroups/{groupId}`, `publicSettings/*` (`toppingAvailability`, `customerOrdering`, `customerRequestPolicy`): ข้อมูล projection สาธารณะที่ปลอดภัยสำหรับลูกค้า (Anonymous read-only)
- `customerOrderRequests/{requestId}` (พร้อม subcollections `items/{itemId}` และ `itemGroups/{groupId}`): คำขอสั่งซื้อจากลูกค้า
- `orders/{YYYYMMDD-sequence}`: snapshot รายการสินค้า ราคา ลูกค้า ช่องทาง การชำระ สถานะ และเวลา ISO
- `counters/{YYYY-MM-DD}`: sequence ล่าสุด ใช้ transaction กันเลขคิวชนกัน
- `settings/*` (`toppingAvailability`, `customerOrdering`): สถานะของหมดและสวิตช์เปิด-ปิดรับคำสั่งซื้อ QR
- `customerOrderingAuditEvents/{eventId}` และ `publicProjectionControl/current`: บันทึก audit และ metadata ของ projection
- `users/{uid}`: เอกสารสิทธิ์ Staff (`role`, `active`, `canManageCustomerOrdering`)

รายการสินค้า (`orderItems`) ฝังเป็น snapshot ใน order เพื่อให้ประวัติยังคงราคา/ชื่อ ณ เวลาขาย และทำให้การอ่านคิวครั้งเดียวจบ เหมาะกับปริมาณร้านขนาดเล็ก

## Deploy Hosting

```bash
pnpm build
pnpm dlx firebase-tools deploy --only hosting
```

Firebase Hosting จะใช้ `dist/` และ rewrite ทุก route กลับ `index.html`

## Deploy ผ่าน GitHub Actions (อัปเกรดเป็น Node 24-native แล้ว)

Workflow ทั้งหมดใน `.github/workflows/` ใช้ GitHub Actions เวอร์ชันที่รองรับ Node.js 24 แบบ native และเป็น manual-only เพื่อความปลอดภัย:

- `Deploy Greek & More to Firebase` (`deploy-firebase.yml`): deploy **Hosting-only** ขึ้น `greek-yogert` (`VITE_APP_ENVIRONMENT=production`, `VITE_CUSTOMER_QR_ENABLED=true`)
- `Deploy Production Firestore Rules` (`deploy-production-firestore-rules.yml`): deploy **firestore:rules-only** ขึ้น `greek-yogert` โดยต้องระบุ exact 40-char approved SHA และคำยืนยัน
- Workflow ฝั่ง UAT (`deploy-customer-qr-uat.yml`, `project-customer-qr-uat-public-data.yml` ฯลฯ): แยกเป้าหมายไปที่ `greek-yogert-customer-uat-2026` เท่านั้น

ดูรายละเอียดขั้นตอนเพิ่มเติมใน [DEPLOYMENT_BROWSER.md](./DEPLOYMENT_BROWSER.md), [CURRENT_STATUS.md](./CURRENT_STATUS.md) และ [AGENTS.md](./AGENTS.md)

## ขั้นตอนใช้งานร้านที่แนะนำ

1. ทดสอบบัญชี Staff บน iPad/มือถือ/คอมพิวเตอร์ และทดสอบเส้นทางลูกค้า `/order`
2. เปิดเสียงแจ้งเตือนจากหน้าคิวหนึ่งครั้งต่ออุปกรณ์ (ข้อจำกัด autoplay ของเบราว์เซอร์)
3. ทดลองสั่ง/แก้ไข/ยกเลิก/เรียกคืน ยืนยันคำขอ QR และตรวจยอดรายงาน
4. ดาวน์โหลด JSON backup v2 เป็นประจำ เช่น หลังปิดร้านทุกวัน

## ข้อจำกัดปัจจุบัน

- โหมด Firebase ต้องมีอินเทอร์เน็ต; Firestore SDK อาจ cache ข้อมูล แต่แอปยังไม่ได้แสดงสถานะ offline/conflict โดยเฉพาะ
- เสียงต้องได้รับการแตะเปิดจากผู้ใช้บนแต่ละอุปกรณ์
- การ import JSON จำนวนมากทำแบบตรงไปตรงมา เหมาะกับร้านขนาดเล็ก หากข้อมูลโตมากควรแบ่ง batch
- สิทธิ์การเข้าถึงเป็นแบบ role-based ตาม `users/{uid}`: ต้องไม่ใช่ Anonymous และมี `role == "staff"` กับ `active == true`; Staff ทุกคนปิดรับ Customer QR ฉุกเฉินได้ แต่การเปิดกลับต้องมี `canManageCustomerOrdering: true` ส่วนลูกค้า Anonymous อ่านได้เฉพาะเมนู/สถานะสาธารณะและคำขอของตนเองเท่านั้น
- โปรเจกต์ยังคงใช้แผน Spark โดยไม่ใช้ Cloud Functions หรือ Firebase Storage (รูปภาพสินค้าและ Production App Check ถูกเลื่อนไว้จนกว่าจะได้รับอนุมัติแยกต่างหาก)
