# AcaSocial

**Diễn đàn học tập cho sinh viên, có AI gợi ý tag và hỗ trợ kiểm duyệt bài viết.**

AcaSocial tổ chức thảo luận theo ngành và môn học, để câu hỏi không bị trôi như trong nhóm chat và người đọc nhận ra được câu trả lời hữu ích. AI tham gia ở hai khâu: gợi ý tag khi soạn bài và phân tích sơ bộ nội dung cho kiểm duyệt viên. AI chỉ đề xuất, quyết định cuối cùng luôn thuộc về con người.

Đây là đồ án tốt nghiệp *"Xây dựng diễn đàn học tập thông minh hỗ trợ tự động hóa quản trị nội dung sử dụng LLM"* tại Học viện Công nghệ Bưu chính Viễn thông (PTIT), hoàn thành tháng 12/2026.

[Báo cáo đồ án (PDF)](Quy%E1%BB%83n%20%C4%91%E1%BB%93%20%C3%A1n.pdf) · [Slide bảo vệ (PPTX)](B%E1%BA%A3o%20v%E1%BB%87%20%C4%90%E1%BB%93%20%C3%A1n%20PTIT.pptx)

## Giao diện

| Phòng theo ngành và môn học | Soạn bài với AI gợi ý tag |
| --- | --- |
| ![Danh sách phòng thảo luận](docs/images/phong-thao-luan.png) | ![Màn hình tạo bài viết](docs/images/tao-bai-viet.png) |
| **Duyệt bài kèm đề xuất của AI** | **Thông báo thời gian thực** |
| ![Màn hình duyệt bài viết](docs/images/duyet-bai.png) | ![Bảng thông báo](docs/images/thong-bao.png) |

## Chức năng

| Vai trò | Có thể làm |
| --- | --- |
| Khách | Xem phòng, bài viết và bình luận; tìm bài theo tiêu đề; đăng ký tài khoản, xác thực email bằng OTP |
| Sinh viên | Đăng bài (Markdown, tệp đính kèm, tùy chọn ẩn danh), bình luận, bình chọn, báo cáo vi phạm, đánh dấu bình luận hữu ích trong bài của mình |
| Giảng viên | Như sinh viên, và đánh dấu bình luận hữu ích ở mọi bài viết |
| Kiểm duyệt viên | Duyệt bài, xử lý báo cáo, đóng/mở bài, quản lý tag, đặt chính sách đăng bài cho từng phòng |
| Quản trị viên | Như kiểm duyệt viên, và phân quyền người dùng, quản lý ngành, môn học, chủ đề, phòng thảo luận |

Mỗi phòng có thể cho bài hiển thị ngay hoặc chờ duyệt. Khi tác giả sửa một bài cần duyệt lại, bản sửa được duyệt riêng, còn bài đang công khai vẫn giữ nội dung cũ.

## Kiến trúc

```mermaid
flowchart LR
    Web["Frontend<br/>Next.js"] -->|"REST, SSE"| GW["API Gateway<br/>Go"]
    GW --> ID["Identity<br/>NestJS"]
    GW --> AC["Academic<br/>NestJS"]
    GW --> DI["Discussion<br/>NestJS"]
    GW --> ME["Media<br/>NestJS"]
    GW --> NO["Notification<br/>NestJS"]
    DI --> AI["AI<br/>FastAPI"]
    DI -->|sự kiện| NATS[("NATS JetStream")]
    NATS --> NO
    ME --> CAV["ClamAV"]
    ME --> CL["Cloudinary"]
```

Để sơ đồ dễ đọc, một số lời gọi nội bộ giữa các dịch vụ được lược bỏ. Mỗi dịch vụ nghiệp vụ có cơ sở dữ liệu PostgreSQL riêng. Gateway và Identity dùng chung Redis.

| Thành phần | Cổng | Nhiệm vụ |
| --- | --- | --- |
| [`frontend`](frontend) | 3000 | Giao diện web cho mọi vai trò |
| [`gateway`](gateway) | 8080 | Điểm vào duy nhất của API: kiểm tra JWT và vai trò, giới hạn số yêu cầu, ngắt mạch khi dịch vụ lỗi liên tục |
| [`identity-service`](services/identity-service) | 8081 | Tài khoản, OTP, đăng nhập, phân quyền |
| [`media-service`](services/media-service) | 8082 | Quét mã độc bằng ClamAV rồi lưu tệp lên Cloudinary |
| [`discussion-service`](services/discussion-service) | 8084 | Phòng, bài viết, bình luận, bình chọn, tag, kiểm duyệt |
| [`notification-service`](services/notification-service) | 8085 | Nhận sự kiện từ NATS, lưu và đẩy thông báo qua SSE |
| [`academic-service`](services/academic-service) | 8086 | Danh mục ngành, môn học, chủ đề |
| [`ai-service`](services/ai-service) | 8087 | Gợi ý tag và phân tích nội dung |

**Công nghệ:** Next.js 16, React 19, TypeScript, Go 1.25, NestJS, TypeORM, FastAPI, PyTorch, PostgreSQL 16, Redis 7, NATS JetStream, Docker Compose.

## Hai thành phần AI

### Gợi ý tag

Bài viết được chuyển thành vector bằng mô hình có sẵn [`multilingual-e5-large`](https://huggingface.co/intfloat/multilingual-e5-large), rồi so với vector đại diện (prototype) của 30 tag, gồm 10 môn học và 20 chủ đề. Điểm này được kết hợp với so khớp từ khóa. Nội dung lạc đề hoặc gõ linh tinh thì hệ thống không gợi ý.

Kết quả trên 78 bài do người ngoài nhóm viết:

| Loại bài | Đúng môn | Micro-F1 theo tag |
| --- | --- | --- |
| Có dấu | 0,92 | 0,78 |
| Không dấu | 0,76 | 0,68 |

### Hỗ trợ kiểm duyệt

Nhóm huấn luyện từ đầu một mô hình kiến trúc Llama khoảng 26,8 triệu tham số trên 48.274 mẫu tiếng Việt, với bốn nhãn `CLEAN`, `OFFENSIVE`, `HATE` và `SPAM`. Dữ liệu chủ yếu lấy từ hai bộ công khai ViHSD và ViSpamReviews.

Từ kết quả của mô hình và một số quy tắc bổ sung, bài viết được xếp vào một trong ba mức: *Hợp lệ*, *Cần xem xét* hoặc *Rủi ro cao*. Hệ thống không tự ẩn bài dựa trên kết quả này.

Kết quả của mô hình Llama trên 5.011 mẫu kiểm thử công khai:

| Chỉ số | Giá trị |
| --- | --- |
| Bài vi phạm được đánh dấu để xem xét (recall) | 83,68% |
| Bài hợp lệ bị đánh dấu nhầm | 29,07% |
| Macro-F1 khi phân loại bốn nhãn | 0,5544 |

Mô hình phù hợp để sàng lọc hơn là gán đúng loại vi phạm. Các ngưỡng của cả hai thành phần được chọn sau khi đã xem kết quả trên tập đánh giá, nên những con số trên có phần lạc quan. Phương pháp và phân tích lỗi nằm ở chương 3 của báo cáo; cách chạy lại đánh giá nằm ở [README của ai-service](services/ai-service/README.md).

## Chạy thử trên máy

### Yêu cầu

- Docker và Docker Compose
- Node.js 20 trở lên
- Một tài khoản SMTP để gửi OTP, ví dụ Gmail với [mật khẩu ứng dụng](https://support.google.com/accounts/answer/185833)
- Một tài khoản [Cloudinary](https://cloudinary.com) nếu muốn tải tệp lên

### 1. Tạo các tệp cấu hình

```bash
git clone https://github.com/dinhbaokhanh/AcaSocial.git
cd AcaSocial
bash scripts/setup.sh
```

Trên Windows, thay lệnh cuối bằng `.\scripts\setup.ps1`. Script tạo các tệp `.env` từ mẫu và không ghi đè tệp đã có. Sau đó điền các giá trị sau:

| Tệp | Biến cần điền |
| --- | --- |
| `.env` | `DB_PASSWORD`, `REDIS_PASSWORD`, `INTERNAL_SERVICE_TOKEN`, `STEP7_DB_PASSWORD` |
| `gateway/.env` | `JWT_SECRET` |
| `services/identity-service/.env` | `JWT_SECRET` (giống hệt của gateway), `MAIL_USER`, `MAIL_PASS`, `MAIL_FROM` |
| `services/discussion-service/.env` | `ANONYMOUS_ALIAS_SECRET` |
| `services/media-service/.env` | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` |

Khi chạy bằng Docker Compose, mật khẩu cơ sở dữ liệu, Redis và token nội bộ của các dịch vụ được lấy từ `.env` ở thư mục gốc.

> [!IMPORTANT]
> Khi cài mới, đổi `STEP7_DB_NAME=ai_db` trong `.env` ở thư mục gốc thành tên khác, ví dụ `STEP7_DB_NAME=step7_db`. Script khởi tạo hiện tạo sẵn `ai_db` với chủ sở hữu không phải `ai_user`, khiến `ai-db-init` báo lỗi và backend không khởi động đủ.

### 2. Chạy backend

```bash
docker compose up --build -d
```

Lần build đầu khá lâu vì phải tải mô hình `multilingual-e5-large` (hơn 2 GB) và PyTorch. Kiểm tra Gateway tại <http://localhost:8080/health>.

### 3. Chạy frontend

```bash
cd frontend
npm install
npm run dev
```

Mở <http://localhost:3000>.

### 4. Tạo quản trị viên và dữ liệu mẫu

Đăng ký một tài khoản trên giao diện và xác thực OTP. Sau đó mở PostgreSQL (thay `postgres` và `db` nếu bạn đã đổi `DB_USERNAME` và `DB_NAME`):

```bash
docker exec -it acasocial-postgres psql -U postgres -d db
```

Cấp quyền quản trị cho tài khoản đó, rồi đăng xuất và đăng nhập lại:

```sql
UPDATE "User" SET role = 'admin' WHERE email = 'email-cua-ban@example.com';
```

Từ thư mục gốc của dự án, tạo ngành, môn học, tag và phòng thảo luận mẫu theo đúng thứ tự:

```bash
node scripts/seed-academic.mjs --apply
node scripts/seed-rooms-tags.mjs --apply
```

Bỏ `--apply` để xem trước mà không ghi dữ liệu. Cả hai script mặc định đăng nhập PostgreSQL trong container `acasocial-postgres`.

### Kiểm thử

Bộ kiểm thử tự động hiện có thuộc về `ai-service`:

```bash
cd services/ai-service
pip install -r requirements.txt
python -m unittest discover -s tests
```

## Cấu trúc thư mục

```text
AcaSocial/
├── frontend/            Ứng dụng web Next.js
├── gateway/             API Gateway viết bằng Go
├── services/            Sáu dịch vụ nghiệp vụ
│   └── ai-service/
│       ├── app/         API, bộ gợi ý tag và mô hình kiểm duyệt
│       └── ai-lab/      Dữ liệu gợi ý tag và script đánh giá
├── scripts/             Script cài đặt và tạo dữ liệu mẫu
├── docs/images/         Ảnh giao diện
└── docker-compose.yml
```

## Hạn chế

- Hệ thống mới chạy với dữ liệu mô phỏng, chưa có người dùng thật, chưa kiểm thử tải và chưa triển khai thực tế.
- Gợi ý tag kém chính xác hơn với bài viết không dấu; mô hình kiểm duyệt chưa được đánh giá riêng trên dạng bài này.
- Mô hình kiểm duyệt nhận diện kém lớp `OFFENSIVE` và có ít dữ liệu huấn luyện thuộc ngữ cảnh học thuật.
- Tìm kiếm chỉ áp dụng cho tiêu đề; bình luận chưa được báo cáo hay kiểm duyệt.
- Hàng chờ duyệt chưa được sắp xếp theo mức rủi ro.

## Nhóm thực hiện

- **Đinh Bảo Khánh** ([@dinhbaokhanh](https://github.com/dinhbaokhanh))
- **Trần Thành Trung** ([@Ch1ckengang](https://github.com/Ch1ckengang))

Giảng viên hướng dẫn: **TS. Đỗ Thị Bích Ngọc**. Nhóm xin cảm ơn cô đã đồng hành và góp ý trong suốt quá trình thực hiện đồ án.

Nhóm có sử dụng công cụ AI (Claude và Codex) khi phát triển; phạm vi sử dụng được khai báo trong phụ lục của báo cáo.
