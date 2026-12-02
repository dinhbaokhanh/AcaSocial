# AcaSocial

Mạng xã hội xây dựng theo kiến trúc **Microservices**, giao tiếp qua một **API Gateway** trung tâm.

---

Phạm vi học thuật và ERD: [Academic and Discussion Scope](docs/academic-foundation.md).

## Cấu trúc thư mục

```
AcaSocial/
├── gateway/
│   ├── cmd/gateway/main.go
│   ├── internal/                   # Logic nội bộ: routing, middleware, proxy, config
│   ├── gateway.json                # Khai báo toàn bộ route và backend mapping
│   ├── .env
│   └── .env.example                # Mẫu biến môi trường — copy thành .env khi setup
│
├── services/
│   ├── identity-service/           # Xác thực & quản lý người dùng (NestJS + PostgreSQL)
│   ├── academic-service/           # Chuyên ngành, chương trình, môn và topic
│   ├── discussion-service/         # Room, bài đăng, câu trả lời và kiểm duyệt nội dung
│   ├── media-service/
│   └── notification-service/       # Notification history, JetStream consumer và SSE
│
├── frontend/
├── docker-compose.yml              # Orchestrate toàn bộ stack bằng Docker
├── .env                            # Biến dùng chung cho Docker Compose (không commit)
└── .env.example                    # Mẫu biến dùng chung
```

---

## Luồng request

```
Frontend (React)
      │
      ▼  HTTP
API Gateway :8080          ← Điểm duy nhất frontend được gọi
      │
      ├── /api/auth/*   ──►  identity-service:8081
      ├── /api/users/*  ──►  identity-service:8081
      ├── /api/majors, /api/courses ──► academic-service:8086
      ├── /api/rooms, /api/discussions ──► discussion-service:8084
      ├── /api/media/*  ──►  media-service:8082
      └── /api/notifications/* ──► notification-service:8085

    Domain services publish business events vào NATS JetStream. Notification Service
    consume các subject `ac.social.>` rồi lưu notification vào PostgreSQL và đẩy
    notification realtime qua SSE.
```

> Các service **không** expose port ra ngoài; mọi service đều từ chối request thiếu `X-Internal-Token` (chỉ Gateway và service nội bộ có). Frontend chỉ gọi Gateway.
> Gateway xác thực JWT một lần, sau đó forward `X-User-ID` và `X-User-Role` vào header cho các service phía sau dùng.

---

## Yêu cầu

| Công cụ        | Phiên bản tối thiểu |
| -------------- | ------------------- |
| Go             | 1.22+               |
| Node.js        | 20+                 |
| Docker Desktop | 24+                 |
| Git            | Bất kỳ              |

---

## Cách chạy

### Chọn 1 trong 2 cách bên dưới:

---

### Cách A — Docker (khuyến nghị, chạy toàn bộ stack)

Cách này khởi động **PostgreSQL, Redis, NATS JetStream, các backend service và Gateway** trong Docker network riêng. Không cần cài Node hay Go trên máy.

**Bước 1 — Copy và điền file biến môi trường:**

```bash
# Windows (PowerShell)
.\scripts\setup.ps1

# macOS / Linux
bash scripts/setup.sh
```

Script sẽ tự tạo các file `.env` từ `.env.example`. Sau đó mở và điền các giá trị thật:

| File                                 | Cần điền                                                                    |
| ------------------------------------ | --------------------------------------------------------------------------- |
| `.env`                               | `DB_PASSWORD`, `REDIS_PASSWORD`                                             |
| `gateway/.env`                       | `JWT_SECRET`                                                                |
| `services/identity-service/.env`     | `DB_PASSWORD`, `JWT_SECRET`, `REDIS_PASSWORD`, `MAIL_PASS`, Cloudinary keys |
| `services/notification-service/.env` | `DB_PASSWORD` và thông tin NATS nếu chạy local ngoài Docker                 |

> `JWT_SECRET` phải **giống nhau** ở `gateway/.env` và `services/identity-service/.env` — đây là key dùng để ký và xác minh JWT.
> `REDIS_PASSWORD` phải **giống nhau** ở `.env` (dùng khởi tạo Redis) và `services/identity-service/.env` (dùng kết nối Redis).

**Bước 2 — Build và chạy:**

```bash
docker compose up --build
```

Notification Service sử dụng PostgreSQL để lưu lịch sử, NATS JetStream tại
`nats:4222` để nhận event và NATS monitoring tại `http://localhost:8222`.
Các database `discussion_db`, `notification_db` và `academic_db` được tạo idempotent
bởi `scripts/init-db.sql`. Job `academic-db-init` cũng hỗ trợ volume PostgreSQL đã tồn tại.

Thiết kế domain, ERD và sequence diagram: [Academic community foundation](docs/academic-foundation.md).

**Bước 3 — Kiểm tra Gateway hoạt động:**

```bash
curl http://localhost:8080/health
# HTTP 200 khi Redis và các dịch vụ báo sẵn sàng.
```

`dependencies` hiển thị kết quả kiểm tra PostgreSQL, NATS, AI và ClamAV ở dịch vụ sử dụng chúng. HTTP `503` cho biết ít nhất một dịch vụ chưa xác nhận sẵn sàng. Trạng thái SMTP `configured` xác nhận cấu hình gửi OTP đã có. Kiểm tra gửi và nhận OTP là bước riêng.

Đối chiếu phạm vi hiện thực với backlog sản phẩm: [Feature coverage](docs/feature-coverage.md).

---

### Cách B — Chạy từng service riêng lẻ (local development)

Dùng cách này khi đang phát triển một service cụ thể và muốn hot-reload.

**Yêu cầu thêm:** PostgreSQL và Redis đang chạy trên máy (hoặc chạy riêng bằng Docker).

#### 1. Khởi động PostgreSQL + Redis bằng Docker (nếu chưa có):

```bash
docker compose up postgres redis -d
```

Nếu cần chạy notification-service local, khởi động thêm NATS:

```bash
docker compose up postgres redis nats -d
cd services/notification-service
cp .env.example .env
npm install
npm run start:dev
```

Khi chạy ngoài Docker, dùng `NATS_URL=nats://localhost:4222` và
`DB_HOST=localhost`; Compose sẽ override thành `nats://nats:4222` và `postgres`.

#### 2. Chạy identity-service:

```bash
cd services/identity-service
cp .env.example .env   # Lần đầu setup
# Điền các giá trị trong .env
npm install
npm run start:dev      # Hot-reload
```

#### 3. Chạy Gateway:

```bash
cd gateway
cp .env.example .env   # Lần đầu setup
# Điền các giá trị trong .env
# Đảm bảo IDENTITY_SERVICE_URL=http://localhost:8081
go run ./cmd/gateway
```

---

## Thêm service mới

Khi viết một service mới (ví dụ `community-service` chạy port `8082`):

**1. Tạo thư mục service:**

```
services/community-service/
├── src/
├── Dockerfile
├── .env
└── .env.example
```

**2. Thêm vào `docker-compose.yml`:**

```yaml
community-service:
  build:
    context: ./services/community-service
    dockerfile: Dockerfile
  env_file:
    - ./services/community-service/.env
  environment:
    DB_HOST: postgres
    REDIS_HOST: redis
  networks:
    - internal
  depends_on:
    postgres:
      condition: service_healthy
```

**3. Thêm biến URL vào `gateway/.env` và `gateway/.env.example`:**

```env
COMMUNITY_SERVICE_URL=http://localhost:8082
```

**4. Thêm vào `docker-compose.yml` phần `gateway.environment`:**

```yaml
COMMUNITY_SERVICE_URL: http://community-service:8082
```

**5. Khai báo routes trong `gateway/gateway.json`:**

```json
{
  "endpoint": "/api/posts",
  "method": "GET",
  "auth_required": true,
  "backend": [{ "host": ["${COMMUNITY_SERVICE_URL}"], "url_pattern": "/posts" }]
}
```

> Gateway tự động expand `${COMMUNITY_SERVICE_URL}` từ biến môi trường khi khởi động.

---

## Các service không cần tự xác thực JWT

Gateway đã xác thực token trước khi forward request. Các service phía sau chỉ cần đọc header:

```typescript
// NestJS — đọc user từ header do Gateway inject
@Get('posts')
getPosts(@Headers('x-user-id') userId: string) {
  // userId là ID của user đã đăng nhập, được Gateway xác minh và inject
  return this.postsService.getByUser(userId);
}
```

---

## Notification, NATS và SSE

### Flow

```text
  Discussion/Identity/...  
                │ publish business event
                ▼
          NATS JetStream
          stream: ACASOCIAL_EVENTS
          subject: ac.social.>
                │ durable consumer: notification-service
                ▼
       Notification Service :8085
          │                 │
          │                 └── SSE /api/notifications/stream
          └── PostgreSQL: notification_db
```

Domain service là nơi quyết định business event có xảy ra hay không. Ví dụ
`discussion-service` publish `discussion.created` và `comment.created`; notification-service consume
event, xác định recipient, tạo notification và xử lý delivery realtime.

Event envelope chuẩn:

```json
{
  "eventId": "evt_123",
  "eventType": "comment.created",
  "data": {
    "actorId": "user-a",
    "recipientId": "user-b",
    "discussionId": "discussion-1",
    "commentId": "comment-1"
  }
}
```

Consumer ACK sau khi xử lý thành công. `eventId` được lưu trong
`inbox_events` để event gửi lại theo cơ chế at-least-once không tạo notification
trùng.

### API qua Gateway

| Method  | Route                          | Mục đích                           |
| ------- | ------------------------------ | ---------------------------------- |
| `GET`   | `/api/notifications`           | Lấy lịch sử notification của user  |
| `PATCH` | `/api/notifications/{id}/read` | Đánh dấu đã đọc                    |
| `GET`   | `/api/notifications/stream`    | Nhận notification realtime qua SSE |

Gateway xác thực JWT và forward `X-User-ID`; notification-service dùng header
này để xác định user. Frontend không cần gọi trực tiếp service nội bộ.

### Kiểm tra bài viết với mô hình Bước 7 trên Windows

1. Giữ dịch vụ Bước 7 chạy trên máy Windows và kiểm tra
   `Invoke-RestMethod http://127.0.0.1:8000/api/v1/health`. Dùng dữ liệu thử nghiệm khi chạy local.
2. Thêm `STEP7_MODERATION_URL=http://host.docker.internal:8000` vào `.env` ở thư mục gốc
   AcaSocial, rồi chạy lệnh sau trong PowerShell.

   ```powershell
   docker compose up -d --build discussion-service
   docker compose exec discussion-service node -e "fetch(process.env.STEP7_MODERATION_URL + '/api/v1/health', {signal: AbortSignal.timeout(5000)}).then(r => { if (!r.ok) throw Error(r.status); return r.text(); }).then(console.log).catch(e => { console.error(e.message); process.exitCode = 1; })"
   ```

   Khi chạy `discussion-service` trực tiếp trên Windows, dùng `STEP7_MODERATION_URL=http://127.0.0.1:8000`.
   Worker kiểm duyệt gọi Bước 7 qua URL này. Gợi ý tag khi soạn bài tiếp tục gọi
   `/internal/ai/tag` qua `AI_SERVICE_URL` và dùng mô hình embedding của `ai-service`.
3. Mở frontend AcaSocial và đăng một bài trong room thử nghiệm. Đăng nhập với vai trò
   kiểm duyệt viên và mở `/moderation`. Cột danh sách tự cập nhật khi bài đang được
   phân tích. Khi hoàn tất, cột hiển thị nhãn `CLEAN`, `OFFENSIVE`, `HATE` hoặc `SPAM`.
   Chọn bài để xem điểm rủi ro và đề xuất xử lý.

Hệ thống tự đưa bài mới và phiên bản sửa vào hàng chờ. Bước 7 phân tích tiêu đề và phần đầu
nội dung trong giới hạn ngữ cảnh của mô hình. Room quyết định cách hiển thị bài trong khi
chờ duyệt. Kiểm duyệt viên quyết định duyệt hoặc ẩn bài.

### Test frontend và SSE

Frontend tải 30 thông báo gần nhất sau khi đăng nhập/khôi phục session, cập nhật
qua SSE và lưu trạng thái đã đọc qua API. Sao chép `frontend/.env.example` sang
`frontend/.env.local` nếu chưa có:

```env
NEXT_PUBLIC_API_URL=http://localhost:8080
NEXT_PUBLIC_NOTIFICATION_STREAM_URL=http://localhost:8080/api/notifications/stream
```

SSE dùng `fetch` với Bearer header qua Gateway. Khi mất kết nối, frontend thử
lại sau 3 giây và tải lại lịch sử; logout/đổi tài khoản hủy stream cũ.
Tạo discussion thông báo cho tác giả; comment từ người khác thông báo cho tác
giả bài viết. Comment của chính tác giả không tạo thông báo.

Hướng dẫn chạy, regression test bằng Chrome và kiểm tra NATS redelivery:
[Notification Service](services/notification-service/README.md#kiểm-thử).

### Publish event mẫu

Khi NATS đang chạy, publish JSON sau vào subject `ac.social.mention.created` bằng
NATS CLI hoặc một NATS client:

```json
{
  "eventId": "evt-demo-001",
  "eventType": "mention.created",
  "data": {
    "recipientId": "<user-id>",
    "actorId": "<actor-user-id>",
    "actorName": "Nam"
  }
}
```

Sau đó gọi `GET /api/notifications` bằng cùng user để kiểm tra notification đã
được lưu.

Chi tiết cấu hình và API nằm tại
`services/notification-service/README.md`.

---

## Tính năng cần phát triển thêm

### Gamification (điểm uy tín và huy hiệu)

Phiên bản gamification đầu tiên (`gamification-service`, trang "Điểm uy tín và huy hiệu", trang
admin "Cấu hình Gamification" và các trigger điểm uy tín trong `discussion_db`) đã được **gỡ bỏ hoàn
toàn** vì trải nghiệm chưa hấp dẫn. Mã nguồn cũ vẫn còn trong lịch sử git (commit trước khi gỡ) để
tham khảo khi thiết kế lại.

Khi phát triển lại, nên cân nhắc:

- **Mục tiêu rõ ràng**: thưởng cho hành vi học thuật có giá trị (câu trả lời được giảng viên/tác giả
  đánh dấu hữu ích, chia sẻ tài liệu), thay vì chỉ đếm upvote và số bài đăng.
- **Phản hồi tức thì và dễ thấy**: hiển thị tiến độ ngay trong bài viết/bình luận, không chỉ ở một
  trang riêng.
- **Huy hiệu theo môn học/chuyên ngành** và mốc thành tựu có ý nghĩa, thay vì ngưỡng điểm chung chung.
- **Thử thách theo tuần/học kỳ, chuỗi hoạt động (streak), bảng xếp hạng theo lớp/môn** — có tùy chọn
  ẩn để tránh áp lực cạnh tranh.
- **Kiến trúc đơn giản hơn**: bắt đầu từ các event đã có trên NATS (`comment.marked_helpful`,
  `discussion.created`, `comment.created`) thay vì snapshot bằng trigger PostgreSQL.

Lưu ý khi triển khai lại: migration `RemoveReputation1792300000000` của discussion-service đã xóa các
bảng `reputation_*`; database `gamification_db` cũ (nếu có) không còn được dùng và có thể xóa thủ công.
