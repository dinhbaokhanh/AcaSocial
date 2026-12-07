# Rà soát đồ án: phần A (nội dung còn thiếu) và B (phân tích, thiết kế)

Đối chiếu bản nháp PDF với mã nguồn trên nhánh hiện tại.

Tài liệu này ghi **sự thật lấy từ code, quyết định cần chọn và dàn ý dạng gạch đầu dòng**. Đây không phải văn bản để dán vào quyển: theo góp ý 9 và 10, các đoạn văn trong đồ án phải do nhóm tự viết.

---

## B. Phân tích, thiết kế: thống nhất theo code

Phần B làm trước, vì phần yêu cầu phi chức năng và Kết luận ở A phụ thuộc vào việc luồng kiểm duyệt được mô tả đúng.

### B1. Luồng kiểm duyệt bài viết thực tế (lấy làm chuẩn)

Nguồn: `discussions/discussions.service.ts`, `moderation/moderation.service.ts`, `moderation/cases.service.ts`, `domain/discussion.constants.ts`.

**1. Khi tạo bài, trạng thái chỉ phụ thuộc cấu hình phòng, không phụ thuộc AI**

| Phòng (`review_policy`) | `moderation_status` khi tạo | Hiển thị công khai? | Có trong hàng chờ duyệt? |
|---|---|---|---|
| `direct` (đăng trực tiếp, mặc định) | `pending` | Có | Có |
| `approval` (cần duyệt trước) | `held` | Không (chỉ tác giả và staff thấy) | Có |

- Bài của Moderator/Admin luôn được xử lý như phòng đăng trực tiếp, kể cả trong phòng cần duyệt (`rooms.service.ts`: `if (isStaff(user)) return PostPermission.DIRECT`). Bài vẫn ở trạng thái `pending`, nghĩa là vẫn nằm trong hàng chờ duyệt. Quyển cần ghi rõ điểm này.
- Phòng không ở trạng thái `active` (`draft`, `read_only`, `archived`) thì không cho đăng bài (trả 403).
- `visibility` luôn được suy ra từ `moderation_status` (`visibilityOf`). Đây không phải một trạng thái độc lập. Đồ án nên ghi rõ điều này để tránh bị hỏi vì sao có 3 cột trạng thái.

**2. Bài được gửi cho AI phân tích ngầm, kết quả chỉ để tham khảo**

- Trong cùng giao dịch tạo hoặc sửa bài, hệ thống tạo `ModerationCase` (`open`) và `AIModerationJob` (`pending`). Việc này chỉ xảy ra khi đã cấu hình `STEP7_MODERATION_URL` (`queuesAnalysis`).
- Một worker trong discussion-service quét `AIModerationJob` mỗi 3 giây:
  - Nhận tác vụ bằng `FOR UPDATE SKIP LOCKED`, giữ tối đa 90 giây (lease).
  - Thử tối đa 3 lần, mỗi lần cách nhau 30 giây.
  - Bỏ qua với lỗi `STALE` nếu bài đã đổi phiên bản.
- Kết quả được lưu vào `AIModerationJob.result` (`allow` | `review` | `hide`) và bảng `ai_inference_runs` (kết quả đầy đủ dạng JSON).
- **Kết quả AI không đổi `moderation_status` của bài.** Code không có chỗ nào tự tạm giữ hay tự ẩn bài theo kết quả AI.

**3. Kiểm duyệt viên ra quyết định** (`PATCH /moderation/:type/:id`)

| Nút trên giao diện | Mã quyết định | `moderation_status` sau đó | Bắt buộc ghi lý do |
|---|---|---|---|
| Duyệt | `allow` | `approved` | Không |
| Yêu cầu sửa | `hold` | `held` (ẩn) | Có |
| Từ chối | `hide` | `hidden` (ẩn, không xóa) | Có |
| (API có, giao diện duyệt bài chưa dùng) | `delete` | bài bị xóa | Có |

- Nếu bài đang hiển thị và có bản sửa chờ duyệt:
  - "Duyệt" thay nội dung cũ bằng bản sửa.
  - "Yêu cầu sửa" hoặc "Từ chối" chỉ loại bản sửa. Bản đã đăng vẫn hiển thị và quay về `approved`.
- Trước khi lưu, hệ thống kiểm tra `expectedVersion` và `expectedContent`. Nếu tác giả vừa sửa bài thì trả `409 Conflict` (ứng với ngoại lệ 10 trong kịch bản 2.2.3.2).
- Mỗi quyết định ghi 1 `ModerationReview`, đóng các `ModerationCase` đang mở, ghi `ModerationAuditLog` và phát sự kiện `discussion.moderated` để báo cho tác giả.

**4. Khi sửa bài** (`update`)

- Bài đang hiển thị, ở phòng cần duyệt (hoặc đã có bản sửa chờ): tạo `DiscussionRevision` kiểu `pending`, đặt `pending_revision = true`, `moderation_status = pending`. Bản cũ vẫn hiển thị.
- Bài đang bị ẩn (`held`/`hidden`) mà tác giả sửa: chuyển về `held` để chờ duyệt lại.
- Bài ở phòng đăng trực tiếp: sửa thẳng, chuyển về `pending` (vẫn hiển thị, vào lại hàng chờ).

**5. Bài bị báo cáo** (`moderation/cases.service.ts`)

- Báo cáo gắn vào `ModerationCase` đang mở của phiên bản bài đó, và tăng `report_count`.
- Kiểm duyệt viên nhận hồ sơ (`claimed`). Người khác không nhận được hồ sơ đó nữa.
- Kiểm duyệt viên chọn "Cho hiển thị" (`allow`) hoặc "Ẩn" (`hide`). Hồ sơ chuyển sang `resolved`.

> **Việc cần làm 1:** vẽ **biểu đồ trạng thái** của `Discussion.moderation_status` (pending, held, approved, hidden; các cạnh là tạo bài, sửa bài, allow, hold, hide) và một biểu đồ hoạt động cho luồng tạo bài → phân tích AI → duyệt. Sau đó viết lại mọi chỗ trong mục B2 theo hai hình này.

### B2. Các chỗ trong quyển phải sửa cho khớp

| # | Mục trong quyển | Đang viết | Sửa theo code |
|---|---|---|---|
| 1 | 2.2.1.1 (actor Member) | "Bài mới và bài vừa sửa của Member được hệ thống kiểm duyệt tự động bằng LLM" | AI chỉ phân tích và đề xuất. Quyết định do kiểm duyệt viên đưa ra |
| 2 | 2.2.1.2.2 (UC Create a post) | "bài vi phạm bị tạm giữ…; bài không kết luận được vẫn hiển thị" | Bỏ. Trạng thái do `review_policy` của phòng quyết định (bảng ở B1.1) |
| 3 | 2.2.1.2.2 (UC Edit) | "bản sửa được kiểm duyệt tự động như bài mới" | Bản sửa được gửi AI phân tích và vào hàng chờ (B1.4) |
| 4 | 2.2.1.2.4 (UC Review pending posts) | "gồm bài bị kiểm duyệt tự động tạm giữ…" và quyết định "duyệt, tạm giữ hoặc ẩn" | Hàng chờ gồm bài `pending` và `held`. Ba quyết định là Duyệt / Yêu cầu sửa / Từ chối (= allow / hold / hide). Dùng **một** bộ tên này ở mọi chỗ |
| 5 | 2.2.2.1 (UC Submit for approval) | "chuyển vào hàng chờ cùng với việc được hiển thị" | Tách 2 trường hợp: phòng đăng trực tiếp (hiển thị và vào hàng chờ) và phòng cần duyệt (ẩn và vào hàng chờ). Cân nhắc bỏ hẳn use case này, vì người dùng không thao tác gì riêng: đây là hệ quả của "Tạo bài" |
| 6 | 2.2.2.2 (UC View auto moderation result) | "kết luận, loại vi phạm, lý do, đoạn trích" | Giao diện hiện "Rủi ro thấp / Cần xem xét / Rủi ro cao", nhãn (CLEAN, OFFENSIVE, HATE, SPAM) và điểm vi phạm (Step7). Phần "loại vi phạm, lý do, đoạn trích" là của nhánh LLM dự phòng, xem B3 |
| 7 | 2.2.2.2 (UC Request for revision) | "Bài tiếp tục không hiển thị" | Đúng với bài mới. Với bản sửa của bài đang hiển thị thì bản cũ vẫn hiển thị (B1.3) |
| 8 | 2.2.3.1, hậu điều kiện và bước 12 | "gửi bài sang mô hình kiểm duyệt để phân tích" | Giữ, nhưng nói rõ là phân tích bất đồng bộ (job queue), không chặn việc đăng bài |
| 9 | 2.2.3.2, hậu điều kiện | Chỉ nêu trường hợp duyệt và từ chối | Thêm trường hợp "Yêu cầu sửa" (`held`) và trường hợp bản sửa bị loại |
| 10 | 2.2.3.2, ngoại lệ 8 | Có nút "Kiểm tra lại" | Bước 8 của kịch bản chính chưa liệt kê nút này. Thêm vào, hoặc bỏ khỏi ngoại lệ |
| 11 | 2.2.4.1 (Discussion Service) | "Khi bài viết được tạo, dịch vụ này gọi dịch vụ AI để gợi ý tag" | Gợi ý tag được gọi khi người dùng bấm nút, trước khi đăng (`POST /discussions/tag-suggestions`). Khi tạo bài, dịch vụ chỉ xếp job phân tích kiểm duyệt |
| 12 | 2.2.4.1 (AI Service) | "đầu kiểm duyệt bằng LLM, chỉ dùng khi chưa cấu hình mô hình riêng" | Xem B3: hiện nhánh này không bao giờ được gọi |
| 13 | 2.1.2.3 và 2.2.1.2.4 (quản lý tag) | Lúc ghi "thêm, sửa, xóa", lúc ghi "tạm ngừng, gộp tag trùng nghĩa" | Code chỉ có thêm / sửa (tên, mô tả) / xóa tag chưa dùng. **Bỏ "tạm ngừng" và "gộp"** |
| 14 | Hình 2.1 | Có "View reputation" và "Configure reputation rules" | Code không có chức năng điểm uy tín. **Xóa 2 use case này khỏi hình** |
| 15 | 2.1.2.1 (thông báo) | "khi có người theo dõi" | Notification-service có mẫu `user.followed`, nhưng không dịch vụ nào phát sự kiện này và không có bảng theo dõi. **Bỏ** |
| 16 | 2.1.2 và 2.2.1.2.5 (phòng) | "chỉ đọc, lưu trữ" chỉ có trong use case của Admin | Code có trạng thái phòng `draft → active → read_only → archived` (`ROOM_STATUS_TRANSITIONS`). Bổ sung vào 2.1.2.4, và nói rõ phòng `read_only` không nhận bài mới |
| 17 | 2.1.2.3 | "xem lịch sử thay đổi cấu hình" | Có (`GET /rooms/:id/policy-history`), lưu ở bảng `room_policy_audits`. Bảng này không có trong mục 2.2.6, xem B4 |
| 18 | 2.1.2.1 và Hình 2.1 | Đổi email qua OTP, quyền riêng tư, xóa tài khoản, quên mật khẩu được nêu ở 2.1.2.1 | Code có đủ (`users.controller.ts`, `auth.controller.ts`) nhưng Hình 2.1 không có. Thêm use case "Manage account", hoặc ghi rõ các chức năng này nằm trong use case nào |
| 19 | 2.1.2.1 và 2.2.1.2.2 (lý do báo cáo) | "xâm phạm quyền riêng tư" và "lộ thông tin cá nhân" | Dùng một tên. Mã trong code là `privacy` |
| 20 | 2.2.1.2.4 | Kiểm duyệt viên "đóng hoặc mở lại bài viết" | Có (`PATCH /discussions/:id/status`, `open`/`closed`), nhưng Hình 2.1 không có use case. Thêm vào |

### B3. Chỗ code và đồ án cùng phải chốt: nhánh LLM dự phòng

- `discussions.service.ts` chỉ xếp job khi `STEP7_MODERATION_URL` có giá trị (`queuesAnalysis`).
- `cases.service.ts → analyze()` lại có nhánh gọi `ai-service /internal/ai/moderate` (LLM qua `LLM_CHAT_URL`) khi **không** có `STEP7_MODERATION_URL`.

Vì vậy nhánh dự phòng không bao giờ chạy. Chọn một trong hai:

- **(a) Sửa code:** `queuesAnalysis` trả `true` khi có Step7 **hoặc** ai-service đã cấu hình LLM. Khi đó đồ án mô tả được 2 nhánh, và mục 6 ở bảng B2 phải mô tả cả hai kiểu kết quả.
- **(b) Bỏ nhánh LLM khỏi đồ án** (và nên xóa khỏi code). Chỉ mô tả mô hình Step7.

Lựa chọn này ảnh hưởng mục 1.10, 2.2.4.1 và tên đề tài ("sử dụng LLM"). Nếu Step7 là Llama đã tinh chỉnh (code ghi `modelVersion: 'step7-llama-sft'`) thì phương án (b) vẫn đúng với tên đề tài.

### B4. Thiết kế dữ liệu liên quan trực tiếp đến luồng trên

- **`ModerationCase`:** code có cột `status varchar(20)` (open, claimed, resolved). **Không** có cột `policy_version`: cột này nằm ở `AIModerationJob`. Sửa Bảng 2.2.6.24 và thêm `policy_version` vào Bảng 2.2.6.25.
- **Bảng có trong code nhưng chưa có trong mục 2.2.6:**
  - `ai_inference_runs` (kết quả AI đầy đủ)
  - `room_policy_audits` (lịch sử cấu hình phòng)
  - bảng outbox (sự kiện chờ đẩy lên NATS)
  - bảng alias ẩn danh (`anonymous-alias.entity.ts`)
  - `inbox_event` của notification-service (chống xử lý trùng)
  
  Mỗi bảng chỉ cần một dòng trong bảng tổng quan và một câu nêu lý do tồn tại. Hai bảng outbox và `inbox_event` chính là bằng chứng cho câu "mỗi sự kiện chỉ được xử lý một lần" ở 2.2.4.1.
- **`ContentReport`:** code ghi lý do vào đầu cột `details` (`report-details.ts`, comment "ERD không có cột riêng"). Nên thêm cột `reason`, cả trong ERD lẫn code. Nếu giữ nguyên thì phải giải thích cách lọc theo lý do. Hội đồng dễ hỏi chỗ này.
- **Cột trùng:**
  - `AIModerationJob` có `case_id` và `moderation_case_id`. Code ghi cả hai cùng giá trị ("giữ đúng ERD").
  - `ModerationCase` có `entity_id` và `discussion_id`.
  
  Nên bỏ cột thừa trong ERD rồi sửa code theo, hoặc ít nhất giải thích vì sao giữ.

---

## A. Nội dung còn thiếu

### A1. Sắp lại Chương 2 cho khớp đoạn mở đầu

Đoạn mở đầu Chương 2 nói có 3 mục và có biểu đồ tuần tự, biểu đồ hoạt động. Đề xuất cấu trúc:

- **2.1 Xác định yêu cầu:** mô tả bài toán, vai trò, yêu cầu nghiệp vụ (giữ như 2.1 hiện tại) và thêm **2.1.3 Yêu cầu phi chức năng** (A2).
- **2.2 Phân tích:** use case tổng quan và chi tiết, kịch bản, **biểu đồ hoạt động** tạo bài và duyệt bài, **biểu đồ trạng thái** bài viết (B1).
- **2.3 Thiết kế:** kiến trúc, biểu đồ lớp chi tiết, cơ sở dữ liệu, **biểu đồ tuần tự** cho 2 chức năng đã đặc tả (tạo bài: frontend → gateway → discussion → DB, outbox → NATS → notification → SSE; duyệt bài: kiểm tra phiên bản → review → audit → sự kiện).

### A2. Yêu cầu phi chức năng: chỉ ghi những gì code chứng minh được

Mỗi dòng nên có: yêu cầu → cách hệ thống đáp ứng → cách kiểm chứng ở Chương 3.

| Nhóm | Yêu cầu (có thể đo hoặc kiểm tra) | Bằng chứng trong code |
|---|---|---|
| Bảo mật | Mật khẩu lưu dạng băm | `bcrypt`, cost 10 (`identity-service/src/users/users.service.ts`) |
| Bảo mật | Dịch vụ chỉ nhận request từ gateway hoặc dịch vụ nội bộ | `X-Internal-Token` + `internal-token.guard.ts`; dịch vụ không mở cổng ra ngoài |
| Bảo mật | Token đã đăng xuất không dùng lại được | Danh sách thu hồi trong Redis (gateway) |
| Bảo mật | Chống dò OTP và spam gửi mail | OTP sống 300 giây, chờ 60 giây giữa các lần gửi (`auth.service.ts`) |
| Bảo mật | Giới hạn số request theo IP | `gateway/internal/middleware/ratelimit.go` (ghi đúng số request mỗi phút theo cấu hình) |
| Bảo mật | Tệp tải lên ≤ 10 MB, được quét mã độc | `MAX_FILE_SIZE_BYTES` (media-service), ClamAV |
| Tin cậy | Mất kết nối tới AI không làm hỏng việc đăng bài | Job queue tách khỏi request, thử lại 3 lần, lease 90 giây (`moderation.config.ts`) |
| Tin cậy | Không mất sự kiện khi notification-service dừng | Outbox + JetStream (at-least-once) + `inbox_event` |
| Tin cậy | Dịch vụ lỗi liên tục không kéo theo gateway | Circuit breaker (`sony/gobreaker`, `gateway/internal/proxy/reverse_proxy.go`) |
| Toàn vẹn | Hai kiểm duyệt viên không ghi đè quyết định của nhau; không duyệt nhầm bản cũ | Khóa bản ghi + kiểm tra `expectedVersion`/`expectedContent` → 409 |
| Hiệu năng | (cần đo) thời gian phản hồi API đọc bài, thời gian phân tích AI | Có log `durationMs` của từng job AI. Đo ở Chương 3 rồi mới ghi số vào đây |

Không ghi các yêu cầu chưa đo được, như "chịu tải cao" hay "mở rộng tốt". Nếu muốn nhắc tới thì đưa vào phần hạn chế hoặc hướng phát triển.

### A3. Rủi ro dùng để giải thích các lựa chọn (góp ý 2)

Hội đồng sẽ hỏi các câu dưới đây. Câu trả lời nên nằm sẵn trong quyển: đoạn mở đầu Chương 1 hoặc một mục "Lý do lựa chọn giải pháp".

| Câu hỏi | Ý cần trả lời (nhóm tự viết thành văn) |
|---|---|
| Vì sao kiểm duyệt bằng AI mà không tự ẩn bài? | LLM có thể sai (đã nêu ở 1.10). Dữ liệu tiếng Việt và từ ngữ học thuật dễ bị gán nhầm là vi phạm. Vì vậy AI chỉ đề xuất, con người quyết định. Đây vừa là lựa chọn thiết kế, vừa là hạn chế: chưa đo tỉ lệ sai, nên chưa dám tự động hóa |
| Vì sao phân tích AI chạy bất đồng bộ? | Mỗi lần gọi mô hình mất vài giây và có thể lỗi. Không để người đăng bài phải chờ |
| Vì sao dùng microservice cho đồ án 2 người? | Nhóm phải tự trả lời trung thực. Ví dụ: dịch vụ AI dùng Python, phần còn lại dùng Node.js, nên đằng nào cũng phải tách tiến trình. Nên thừa nhận chi phí của lựa chọn này: nhiều cơ sở dữ liệu, eventual consistency, nhiều container. Nếu lý do là để học kiến trúc thì cứ ghi vậy |
| Vì sao Gateway viết bằng Go? | Gateway dùng `net/http/httputil.ReverseProxy` trong thư viện chuẩn và chạy thành một tệp thực thi. Cần nêu đã cân nhắc phương án nào khác (NestJS, Nginx, Kong) |
| Vì sao NATS mà không dùng Kafka hay RabbitMQ? | Chỉ cần 1 luồng sự kiện (discussion → notification), cần lưu lại để không mất, chạy được bằng một container. Kafka nặng hơn mức cần |
| Vì sao SSE mà không dùng WebSocket? | Thông báo chỉ đi một chiều từ server xuống. SSE đi qua gateway HTTP sẵn có và tự kết nối lại |
| Rủi ro phụ thuộc bên ngoài | Cloudinary (hạn mức gói miễn phí), dịch vụ Step7 (không chạy được thì không có đề xuất AI, nhưng đăng bài vẫn bình thường) |

### A4. Mục về mô hình kiểm duyệt đã tinh chỉnh (đang thiếu hoàn toàn)

Repo chỉ cho thấy phía gọi mô hình:

- Dịch vụ Step7 chạy ngoài docker-compose, cấu hình qua `STEP7_MODERATION_URL`.
- Giao tiếp kiểu job: `POST /api/v1/moderate` rồi hỏi lại `GET /api/v1/moderate/:id` mỗi 200 ms, timeout 35 giây.
- Nhãn: `CLEAN`, `OFFENSIVE`, `HATE`, `SPAM`. Có điểm từng nhãn, `violation_score` và `route` (`low_risk`, `review`, `review_high`).
- Có 2 luật bổ sung (`direct_insult_rule`, `repetition_rule`) có thể ghi đè nhãn của mô hình.
- `modelVersion = 'step7-llama-sft'`. Nội dung được cắt ở 20.000 ký tự.

**Nhóm cần tự bổ sung**, vì code không có các thông tin này:

1. Mô hình gốc (bản Llama nào, bao nhiêu tham số) và lý do chọn.
2. Bộ dữ liệu: nguồn, số mẫu mỗi nhãn, cách gán nhãn, cách chia train/val/test.
3. Phương pháp tinh chỉnh (SFT đầy đủ hay LoRA/QLoRA), siêu tham số chính, phần cứng dùng.
4. Kết quả: precision, recall, F1 từng nhãn trên tập test; ngưỡng chia `route`; thời gian suy luận (`inference_ms`).
5. Vai trò của 2 luật bổ sung, và kết quả khi có luật so với khi không có.
6. Mô hình được triển khai ở đâu: phải xuất hiện trong Hình 2.4.

Mục 1.x trong Chương 1 cần giới thiệu kỹ thuật tinh chỉnh (SFT, LoRA nếu có dùng). Chương 3 trình bày kết quả đánh giá.

Gợi ý tag cũng có số liệu sẵn trong `services/ai-service/README.md` (e5-large + prototype, ngưỡng cosine 0.89, F1 trên 78 bài ngoài). Nên đưa vào Chương 3, kèm lưu ý trung thực mà README đã ghi: ngưỡng được chọn sau khi đã xem tập test nên số có thể hơi lạc quan. Việc ghi rõ lưu ý này làm đánh giá đáng tin hơn.

Sửa luôn mục 1.9: Sentence Transformers được dùng cho **gợi ý tag**, không dùng cho tìm kiếm (tìm kiếm là `ILIKE` theo tiêu đề).

### A5. Đoạn mở đầu Chương 1 (góp ý 4)

Thay đoạn "Hệ thống phần mềm hiện đại đòi hỏi…" bằng một bảng hoặc danh sách: **thành phần → công nghệ → lý do (dẫn sang A3)**. Ví dụ các dòng:

- Giao diện web → Next.js
- API Gateway → Go
- Dịch vụ nghiệp vụ → NestJS + TypeORM
- Gợi ý tag → FastAPI + Sentence Transformers (multilingual-e5-large)
- Kiểm duyệt → mô hình Llama đã tinh chỉnh (Step7)
- Dữ liệu → PostgreSQL (mỗi dịch vụ một CSDL)
- Dữ liệu tạm có hạn → Redis
- Sự kiện → NATS JetStream
- Thông báo → SSE
- Tệp → Cloudinary + ClamAV
- Triển khai → Docker Compose

Chương 1 còn thiếu TypeORM và JWT, dù hai thứ này được nhắc ở Chương 2.

### A6. Dàn ý Kết luận (góp ý 1)

**1. Đã tìm hiểu và làm được**

- *Kiến thức:* kiến trúc microservice và giao tiếp sự kiện (outbox, at-least-once, idempotent consumer); tinh chỉnh LLM cho phân loại nội dung tiếng Việt; embedding cho gợi ý tag.
- *Đặc tả, phân tích, thiết kế:* số use case, số kịch bản, số biểu đồ; thiết kế CSDL cho 5 dịch vụ (số bảng).
- *Sản phẩm:* liệt kê các nhóm chức năng đã chạy được, kèm số liệu đánh giá ở Chương 3.

**2. Hạn chế** (ghi trung thực, lấy từ code)

- Kiểm duyệt AI chỉ đề xuất, chưa có số liệu đủ để tự động hóa. Chỉ phân tích bài viết, chưa phân tích bình luận (`review` chỉ nhận `discussion`) và tệp đính kèm.
- Tìm kiếm chỉ theo tiêu đề (`ILIKE`).
- Gợi ý tag kém với bài không dấu (F1 lạc đề 0.53).
- Docker Compose chạy trên một máy, chưa đo tải.
- Dữ liệu thảo luận là dữ liệu mô phỏng.
- Phần chưa làm được như dự kiến (điểm uy tín, theo dõi người dùng) thì ghi ở đây, không vẽ trong use case.

**3. Hướng phát triển:** mỗi ý nên gắn với một hạn chế ở trên.

### A7. Việc nhỏ

- Điền danh mục thuật ngữ (gợi ý: LLM, SFT, LoRA, JWT, OTP, SSE, CDN, ACID, MVCC, outbox, idempotent, eventual consistency, embedding). Thêm mục lục, danh mục hình, danh mục bảng.
- Dẫn [9] trong mục 1.8 (SSE). Dẫn [12] trong mục 1.9 hoặc 1.10, hoặc bỏ khỏi danh mục.
