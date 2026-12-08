# Discussion Service

> Phạm vi hiện tại: [Academic and Discussion Scope](../../docs/academic-foundation.md).
> Không có xác thực học thuật hoặc phân hạng tri thức. Giữ câu trả lời, chọn lời giải,
> phòng, bình luận, vote và tag. Chỉ bài đăng cần admin hoặc moderator duyệt;
> bài mới hoặc sửa chờ duyệt trước khi công khai. Bình luận và đáp án không cần duyệt. AI và báo cáo chưa triển khai;
> schema/entity hiện có được giữ nguyên cho triển khai sau.

Quy tắc và kiểm thử của bản refactor: [Implementation](IMPLEMENTATION.md). Tài liệu này không triển khai RAG.
Service quản lý diễn đàn hỏi đáp, thảo luận, bình luận, bình chọn (vote) và gắn thẻ (tags) cho toàn bộ hệ thống AcaSocial.

---

## Công nghệ sử dụng

- **NestJS** — framework chính
- **PostgreSQL** — lưu trữ bài viết, bình luận, tag và vote (`discussion_db`)
- **TypeORM** — ORM để tương tác với PostgreSQL
- **GatewayAuthGuard** — xác thực qua Header do API Gateway truyền xuống (`X-User-ID`, `X-User-Role`)
- **Atomic Operations** — xử lý concurrency và race condition khi đếm lượt vote, comment, tag.

---

## Cấu trúc thư mục

```
src/
├── common/
│   ├── decorators/           # CurrentUser, Roles
│   ├── guards/               # GatewayAuthGuard, RolesGuard
│   ├── pagination/           # Utils phân trang
│   └── filters/              # (Tùy chọn) Global Exception Filter
├── discussions/
│   ├── dto/                  # Validate input (Create, Update, Accept Answer)
│   ├── entities/             # Discussion entity (bài viết / câu hỏi)
│   ├── discussions.controller.ts
│   ├── discussions.service.ts
│   └── discussions.module.ts
├── comments/
│   ├── dto/                  # Create, Update comment
│   ├── entities/             # Comment entity
│   ├── comments.controller.ts
│   ├── comments.service.ts
│   └── comments.module.ts
├── tags/
│   ├── dto/                  # Create, Update, Filter tag
│   ├── entities/             # Tag entity
│   ├── tags.controller.ts
│   ├── tags.service.ts       # Xử lý soft delete và dọn dẹp liên kết
│   └── tags.module.ts
├── votes/
│   ├── dto/                  # CastVote (upvote / downvote)
│   ├── entities/             # Vote entity (Polymorphic)
│   ├── enums/                # TargetType, VoteType
│   ├── votes.controller.ts
│   ├── votes.service.ts
│   └── votes.module.ts
├── app.module.ts
└── main.ts
```

---

## Biến môi trường

Tạo file `.env` ở thư mục gốc của service với các biến sau:

```env
# Server
PORT=8084

# PostgreSQL
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=your_db_password
DB_NAME=discussion_db
```

---

## Cài đặt và chạy

```bash
npm install
npm run start:dev
```

Service chạy tại `http://localhost:8084`. Tuy nhiên, để hoạt động chính xác các tính năng xác thực, request phải đi qua API Gateway (`http://localhost:8080`).

---

## Kiến trúc & Đặc tả (Highlight)

1. **Xác thực phi tập trung (Decentralized Auth):**
   `discussion-service` không kết nối Redis hay giải mã JWT. Nó hoàn toàn tin tưởng API Gateway. Gateway xác thực JWT và tiêm 2 headers `X-User-ID` và `X-User-Role` vào request. `GatewayAuthGuard` sẽ đọc 2 headers này để gán vào `req.user`.

2. **Toàn vẹn Dữ liệu (Data Integrity):**
   Các thay đổi nội dung, bộ đếm và sự kiện outbox cùng nằm trong transaction. Mutation khóa bài viết trước khi xử lý bình luận/vote; tag được khóa theo thứ tự ID nhất quán.

3. **Bình chọn tách bảng theo ERD:**
   `DiscussionVote` (UQ `user_id, discussion_id`) và `CommentVote` (UQ `user_id, comment_id`). `votes.service.ts` dùng một bảng chiến lược theo `ContentKind` nên không lặp logic giữa hai loại.

4. **Quản lý Xóa an toàn (Safe Soft Delete):**
   - Bài viết (`Discussion`) và bình luận (`Comment`) được **xóa mềm** (`deleted_at`). Bình luận vi phạm do người có quyền xóa tay, không có trạng thái kiểm duyệt riêng.
   - Không xóa được tag còn được bài đang hoạt động gắn (kiểm tra `DiscussionTagAssignment` thật, không chỉ tin `usage_count`).

---

## Thiết kế Cơ sở dữ liệu (bám sát ERD)

Lược đồ do migration quản lý (`src/database/`), **không dùng synchronize** (`DB_SYNCHRONIZE=false`). Quy ước theo ERD: **tên bảng PascalCase** (`"DiscussionRoom"`), **tên cột snake_case**; ràng buộc đặt tên tường minh `PK_/FK_/UQ_/IDX_<Bảng>_<cột>`; thời gian dùng `timestamptz`.

| Nhóm | Bảng |
| --- | --- |
| Phòng | `DiscussionRoom`, `DiscussionRoomConfig` (`creating_policy`, `review_policy`; UQ `discussion_room_id`), `DiscussionRoomConfigAudit`, `RoomAcademicBinding` |
| Bài viết | `Discussion`, `DiscussionRevision` (UQ `discussion_id, content_version`), `DiscussionMedia` |
| Bình luận | `Comment`, `CommentRevision`, `CommentHelpfulMark` (UQ `comment_id, marker_id`) |
| Tag | `Tag` (UQ `name`), `DiscussionTagAssignment` (nguồn `user`/`ai`, trạng thái `assigned`/`suggested`/`accepted`/`rejected`) |
| Bình chọn | `DiscussionVote`, `CommentVote` |
| Kiểm duyệt | `ModerationCase`, `AIModerationJob`, `ContentReport`, `ModerationReview`, `ModerationAudit` |

Bảng hạ tầng ngoài ERD được giữ lại: `discussion_outbox`, `anonymous_aliases`, `ai_inference_runs` (kết quả AI đầy đủ), `catalog_audits`. Mọi câu SQL thô tới các bảng này nằm trong một file trợ giúp duy nhất cho mỗi bảng (`common/infra-audit.ts`, `moderation/ai-inference-runs.ts`, `events/outbox.service.ts`).

Một số điểm cần biết:
- `Discussion.visibility` là boolean, luôn suy ra từ `moderation_status` (`pending`/`approved` → hiển thị; `held`/`hidden` → ẩn) qua `visibilityOf()`.
- Bản sửa chờ duyệt là một `DiscussionRevision` có `revision_type = 'pending'`; `Discussion.pending_revision` là cờ boolean. Tag đề xuất của bản sửa là các `DiscussionTagAssignment` trạng thái `suggested`.
- ERD không có cột lý do báo cáo nên lý do được ghi ở đầu `ContentReport.details` dạng `[spam] mô tả` (`moderation/report-details.ts`).
- Tác giả bài viết chỉ đánh dấu hữu ích một bình luận mỗi bài; giảng viên không giới hạn.
- Kiểm duyệt viên không xóa bài, chỉ `allow`/`hold`/`hide`.

## Chống viết cứng (hard-code)

- Mọi tập giá trị (trạng thái, vai trò, loại phòng, quyết định kiểm duyệt…) khai báo **một lần** trong `src/domain/*` dạng `as const` + kiểu `ValueOf`; DTO dùng `@IsIn(valuesOf(X))`. Cột DB là `varchar`, không dùng ENUM của Postgres.
- Giới hạn độ dài/số lượng nằm ở `src/domain/content-limits.ts`.
- Tham số vận hành kiểm duyệt (chu kỳ worker, số lần thử, lease, giới hạn báo cáo, kích thước trang, URL AI…) ở `src/config/moderation.config.ts`, ghi đè được bằng biến môi trường (xem `.env.example`).
- Migration là ảnh chụp cố định: chỉ dùng giá trị literal, không import hằng số.

---

## Nghiệp vụ Hoạt động (Business Logic)

### 1. Nghiệp vụ Câu hỏi và Câu trả lời (Q&A)
- **Ràng buộc loại bài:** Tính năng "Chấp nhận câu trả lời" (Accepted Answer) **chỉ dành riêng** cho bài viết có `post_type = QUESTION`.
- **Phân quyền duyệt:** Chỉ duy nhất tác giả (`author_id`) của câu hỏi mới có quyền click chọn một bình luận làm câu trả lời đúng (Admin hay Moderator không được phép làm thay).
- **Tự động hóa:** Khi một câu trả lời được chọn, trạng thái của bài viết tự động chuyển từ `OPEN` sang `SOLVED`.

### 2. Nghiệp vụ Bình chọn (Voting Toggle Logic)
Service xử lý 3 kịch bản vote thông minh:
1. **Lần đầu vote:** User chọn Upvote -> Tạo bản ghi, tăng `upvote_count` của bài viết lên 1.
2. **Hủy vote (Bấm lại nút cũ):** User đang Upvote, bấm Upvote lần nữa -> Xóa bản ghi vote, giảm `upvote_count` của bài viết đi 1.
3. **Đảo chiều vote:** User đang Upvote, chuyển sang bấm Downvote -> Cập nhật bản ghi thành downvote, **giảm `upvote_count` đi 1 và tăng `downvote_count` lên 1** trong cùng một transaction.

### 3. Nghiệp vụ Quản lý Thẻ (Tags)
- **Định danh:** Tag định danh bằng `id`, tên là duy nhất (`UQ_Tag_name`); ERD không có slug nên route giao diện dùng id.
- **Safe Delete:** Admin không thể xóa một Tag đang được bài còn hoạt động gắn; API trả `400 Bad Request`.

---

## Luồng Hoạt động Tiêu biểu (Operational Flow)

### Ví dụ: Luồng User tạo mới một Thảo luận
```text
┌─────────────┐     1. POST /api/discussions         ┌───────────────┐
│             │  ──────────────────────────────────> │               │
│             │  Header: Authorization: Bearer <JWT> │  API Gateway  │
│   Client    │  Body: { "title": "Hỏi đáp", ... }   │  (Port 8080)  │
│ (React/Web) │                                      └───────┬───────┘
│             │                                              │ 2. Giải mã JWT & Check CORS/Rate Limit
│             │                                              │ 3. Inject Header: X-User-ID, X-User-Role
│             │     5. Trả về thông tin Bài viết             ▼
│             │  <────────────────────────────────── ┌───────────────┐
│             │     { "id": "uuid", "title": ... }   │  Discussion   │
│             │  ──────────────────────────────────> │    Service    │
└─────────────┘                                      └───────────────┘
                                                       4. Xử lý Logic:
                                                       - Đọc X-User-ID qua GatewayAuthGuard
                                                       - Kiểm tra danh sách Tag tồn tại không
                                                       - Tăng usage_count cho các Tag được chọn
                                                       - Lưu bản ghi vào PostgreSQL
```

---

## API Endpoints

*(Tất cả endpoint dưới đây đều được expose qua Gateway)*

### 1. Thảo luận (Discussions)
| Method | Endpoint | Auth Required | Mô tả |
|--------|----------|---------------|-------|
| GET | `/api/discussions` | Public | Lấy danh sách bài viết (hỗ trợ phân trang, lọc theo loại, tag) |
| GET | `/api/discussions/:id` | Public | Xem chi tiết bài viết (kèm tags) |
| POST | `/api/discussions` | Yes | Tạo bài viết hoặc câu hỏi mới |
| PATCH | `/api/discussions/:id` | Yes | Cập nhật bài viết (Chủ bài viết hoặc Admin/Mod) |
| DELETE | `/api/discussions/:id` | Yes | Xóa mềm bài viết (Chủ bài viết hoặc Admin/Mod) |
| PATCH | `/api/discussions/:id/accept` | Yes | Chọn 1 comment làm câu trả lời đúng (Chỉ tác giả) |
| DELETE | `/api/discussions/:id/accept`| Yes | Hủy chọn câu trả lời đúng (Chỉ tác giả) |

### 2. Bình luận (Comments)
| Method | Endpoint | Auth Required | Mô tả |
|--------|----------|---------------|-------|
| GET | `/api/discussions/:id/comments` | Public | Lấy danh sách bình luận của bài viết |
| POST | `/api/discussions/:id/comments` | Yes | Thêm bình luận vào bài viết |
| PATCH | `/api/comments/:id` | Yes | Sửa bình luận (Chủ bình luận hoặc Admin/Mod) |
| DELETE | `/api/comments/:id` | Yes | Xóa mềm bình luận (Chủ bình luận hoặc Admin/Mod) |

### 3. Bình chọn (Votes)
| Method | Endpoint | Auth Required | Mô tả |
|--------|----------|---------------|-------|
| POST | `/api/discussions/:id/vote` | Yes | Upvote/Downvote bài viết |
| DELETE | `/api/discussions/:id/vote` | Yes | Hủy bỏ Vote trên bài viết |
| POST | `/api/comments/:id/vote` | Yes | Upvote/Downvote bình luận |
| DELETE | `/api/comments/:id/vote` | Yes | Hủy bỏ Vote trên bình luận |

### 4. Tags
| Method | Endpoint | Auth Required | Mô tả |
|--------|----------|---------------|-------|
| GET | `/api/tags` | Public | Lấy danh sách Tag (Sắp xếp trending) |
| GET | `/api/tags/:id` | Public | Xem chi tiết 1 Tag |
| POST | `/api/tags` | Admin/Mod | Tạo Tag mới |
| PATCH | `/api/tags/:id` | Admin/Mod | Cập nhật tên/mô tả Tag |
| DELETE | `/api/tags/:id` | Admin/Mod | Xóa Tag (Bị chặn nếu Tag đang được sử dụng) |
