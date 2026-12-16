# AI Service

Gợi ý tag (topic) cho bài đăng dựa trên [taxonomy.json](taxonomy.json): 10 môn + 20 topic con. Cổng **8087**, chỉ gọi nội bộ.

Đổi taxonomy thì chạy lại `scripts/seed-academic.mjs` và `scripts/seed-rooms-tags.mjs` để Topic và Tag trong DB khớp
`topic_id`/`tag_id`.

## Cách hoạt động

- **Bài viết có dấu**: model embedding pre-trained `intfloat/multilingual-e5-large` (chạy offline, không gọi API ngoài)
  biến bài viết thành vector, so với **prototype** của từng tag. Prototype = trung bình embedding của mô tả tag và
  các bài đã gán nhãn của tag đó. Bài gần lớp `_none` (đời sống sinh viên) nhất thì không gán tag.
  Cosine của các tag thường sát nút nhau (chênh < 0.01), nên tag khớp `keywords` (so có dấu) được cộng
  `TAG_KEYWORD_BONUS` (0.03) khi xếp hạng; khớp cả môn lẫn topic con thì chỉ cộng cho topic con. Không có bước
  này, đổi "vẽ sequence diagram" thành "tạo sequence diagram" là bài bị gán sang Chuẩn hóa CSDL.
- **Bài viết không dấu**: embedding kém hẳn với văn bản không dấu, nên so khớp `keywords` trong taxonomy trước;
  không khớp từ khóa nào mới dùng embedding.
- Tối đa 3 tag; đã có topic con thì không trả kèm môn cha.

## Ngưỡng

Không khớp từ khóa thì chỉ gợi ý khi tag gần nhất có cosine ≥ `TAG_MIN_SIMILARITY` (mặc định 0.89) **và** gần hơn
lớp `_none`. Ngưỡng chọn bằng [ai-lab/scripts/calibrate.py](ai-lab/scripts/calibrate.py), so bài thật với 78 văn bản
gõ linh tinh (gõ phím ngẫu nhiên, âm tiết ngẫu nhiên, từ xáo trộn, 2–225 từ). Số liệu:

| Cosine cao nhất với tag | min | median | max |
|---|---|---|---|
| Bài học thuật có dấu | 0.891 | 0.925 | 0.958 |
| Bài học thuật không dấu | 0.865 | 0.895 | 0.942 |
| Văn bản linh tinh | 0.846 | 0.868 | 0.892 |

- Văn bản linh tinh: không ngưỡng có 36/78 được gợi ý tag, ngưỡng 0.89 còn 1/78 ("test test" lặp lại, cosine 0.892
  với System Test). Nâng ngưỡng lên 0.892 thì chặn được nhưng mất 1 bài học thuật có dấu, nên giữ 0.89.
  Bài có dấu: không mất gợi ý nào.
- Bài không dấu chồng lấn với văn bản linh tinh nên ngưỡng không tách được; nhánh này dựa vào từ khóa.
  Không khớp từ khóa và dưới ngưỡng thì không gợi ý (156/158 bài có gợi ý khi không ngưỡng, còn 147/158).
- Từ khóa phải đủ đặc trưng: từ 2 chữ cái (`QA`) khớp nhầm cả chuỗi gõ phím ngẫu nhiên, từ chung như `SQL`,
  `kiểm thử` kéo bài về sai tag con, nên đã bỏ khỏi tag con tương ứng.
- Nhánh từ khóa không qua ngưỡng cosine, nên bài chỉ lặp từ khóa ("csdl csdl csdl") từng được gợi ý tag. Giờ bỏ
  mọi từ khóa khỏi bài, còn dưới `TAG_MIN_CONTENT_WORDS` (3) từ khác nhau thì trả `low_confidence`. Mọi bài
  có khớp từ khóa trong `ai-lab/data` (247 bài) còn ít nhất 6 từ, nên không mất gợi ý nào; câu quá ngắn như
  "CSDL là gì" (2 từ) cũng không được gợi ý. `TAG_MIN_CONTENT_WORDS=0` để tắt.
- Không dùng ngưỡng theo độ dài bài: cosine của văn bản linh tinh không tăng theo độ dài (0.85–0.89 từ 2 đến 225 từ).
  Yếu tố quyết định là bài có dấu hay không.
- Tag phụ (`related`): tối đa `TAG_MAX_RELATED` (2) tag cách tag chính ≤ `TAG_RELATED_MAX_GAP` (0.005), cũng phải qua
  ngưỡng. Không có tag chính thì không có tag phụ. Trước đây luôn trả 5 tag cao nhất, chỉ 19/538 tag phụ đúng; giờ 6/19.
  Muốn tắt hẳn: `TAG_MAX_RELATED=0`.
- `TAG_KEYWORD_BONUS` chọn trên dev với prototype chỉ tính từ train (nhãn micro-F1 dev: 0.58 không cộng, 0.76 ở
  0.02, 0.80 từ 0.03 trở lên). Văn bản linh tinh vẫn 1/78 được gợi ý. `TAG_KEYWORD_BONUS=0` để tắt.

## API

`POST /internal/ai/tag`, header `X-Internal-Token: <INTERNAL_SERVICE_TOKEN>`

```json
{ "title": "Banker tính sao", "content": "Mình không hiểu cách tính Need trong giải thuật Banker..." }
```

```json
{
  "status": "ok",
  "tags": [
    { "slug": "deadlock", "name": "Deadlock", "level": "topic", "tagId": "dddddddd-...-000000000001",
      "topicId": "7a5b5c9c-...", "score": 0.8777, "source": "keyword" }
  ],
  "related": [],
  "model": "intfloat/multilingual-e5-large"
}
```

`status`: `ok` (có gợi ý), `low_confidence` (nội dung không đủ rõ, vd. gõ linh tinh), `off_topic` (không thuộc môn
chuyên ngành); hai trường hợp sau thì `tags` và `related` rỗng. `score` là độ tương đồng cosine với prototype, không
phải xác suất.
`GET /health` trả `{"status": "ok"}` khi model đã nạp xong (mất khoảng 30–60 giây lúc khởi động).

## Kiểm duyệt Step 7

Docker Compose nạp mô hình Step 7 từ `app/content_moderation/model` cùng mô hình gợi ý tag. `discussion-service` gọi
`POST /internal/ai/moderate` với header `X-Internal-Token`. Worker xử lý hàng đợi PostgreSQL `step7.jobs`
trong `ai_db` bằng tài khoản riêng `ai_user` theo mặc định. Cấu hình kết nối nằm trong `STEP7_DB_NAME`,
`STEP7_DB_USERNAME` và `STEP7_DB_PASSWORD` ở `.env` gốc. Job `ai-db-init` tạo database và tài khoản trước
khi AI Service khởi động. Discussion Service lưu bản kết quả dùng cho màn hình duyệt trong
`discussion_db.ai_inference_runs`. `GET /internal/ai/moderate/health` kiểm tra worker và kết nối PostgreSQL.

Step 7 kết hợp nhãn từ checkpoint với bộ phân loại văn bản đã huấn luyện trong
`app/content_moderation/model/classification_head.npz`. Kết quả lưu điểm phân loại trong
`classification_scores` và SHA-256 bộ phân loại trong `classifier_sha256`. Điểm
`violation_score` và quyết định chuyển người duyệt tiếp tục dùng đầu ra checkpoint và các quy tắc kiểm duyệt.

Để huấn luyện lại bộ phân loại từ thư mục `services/ai-service`, dùng ZIP chứa `data_train.csv`
với nhãn `CLEAN`, `OFFENSIVE`, `HATE` và `SPAM`. Dùng `--exclude-csv` để loại các bài AcaSocial
đã dành cho đánh giá khỏi dữ liệu huấn luyện.

```bash
python ai-lab/scripts/train_moderation_classifier.py /path/to/dataset.zip --exclude-csv /path/to/holdout.csv --model-dir /path/to/unpacked-model --output-dir /path/to/candidate
```

### Kiểm thử hồi quy kiểm duyệt

Từ thư mục gốc của dự án, chấm bộ ca hồi quy trên checkpoint trong container AI đang chạy bằng PowerShell.

```powershell
$OutputEncoding = [Text.UTF8Encoding]::new()
Get-Content -Raw -Encoding UTF8 services/ai-service/tests/evaluate_content_moderation.py |
  docker compose exec -T ai-service python -B -
```

Thêm `--strict` sau dấu `-` cuối lệnh để trả mã lỗi khi có ca trượt.
[Kết quả mốc](tests/content_moderation_baseline.json) ghi lại checkpoint, ngưỡng và kết quả trước khi chỉnh chính sách.

### Hiệu chỉnh ngưỡng kiểm duyệt

Chuẩn bị CSV có các cột `split,label,title,content`. Dùng `validation` để chọn ngưỡng và `test` để đo lại.
Nhãn hợp lệ là `CLEAN`, `OFFENSIVE`, `HATE`, `SPAM`, `THREAT` và `PRIVACY`. Có thể thêm cột `group`
để đặt các biến thể của cùng một bài vào chung một tập.

Từ thư mục `services/ai-service`, chạy script với checkpoint đã giải nén.

```bash
python ai-lab/scripts/calibrate_moderation.py /path/to/labeled.csv --model-dir /path/to/model
```

Báo cáo so sánh số bài hợp lệ bị gắn cờ và số vi phạm bỏ sót ở từng nhóm. `candidate_for_shadow`
bằng `true` khi ngưỡng thử nghiệm giảm gắn cờ nhầm trên tập `test` và giữ được số ca phát hiện của
từng nhóm vi phạm. Dùng báo cáo cùng thông tin về số lượng và nguồn mẫu trước khi chọn ngưỡng thử nghiệm.

Đặt JSON `candidate_thresholds` từ báo cáo vào `STEP7_SHADOW_THRESHOLDS` để chấm song song trong AI Service.
Kết quả chính tiếp tục dùng ngưỡng hiện tại. Kết quả so sánh được lưu ở `step7.shadow` trong
`ai_inference_runs.raw_result`, cùng SHA-256 checkpoint, ngưỡng và lý do của mỗi kết quả.

## Chạy local

```bash
pip install -r requirements.txt
python -m app.build_prototypes          # chỉ cần chạy lại khi đổi taxonomy.json hoặc dữ liệu gán nhãn
INTERNAL_SERVICE_TOKEN=dev uvicorn app.main:app --port 8087
```

## Đánh giá

Thư mục [ai-lab/](ai-lab/) chứa dữ liệu, các baseline và script đánh giá. Kết quả trên `test_external`
(78 bài do người khác viết, không dùng để tính prototype):

| | Đúng môn | Nhãn micro-F1 | Lạc đề F1 |
|---|---|---|---|
| Bài có dấu | 0.92 | 0.78 | 0.91 |
| Bài không dấu | 0.76 | 0.68 | 0.50 |

Với prototype chỉ tính từ train (không thấy dev/test), cộng điểm từ khóa nâng nhãn micro-F1 bài có dấu trên test từ
0.61 lên 0.76, trên test_external từ 0.60 lên 0.73.

Bộ test_external phân bố không đều, một số chủ đề con có rất ít bài kiểm tra ngoài (Viết Scenario: 0, Vẽ UML,
Lập trình SQL: 1, Tấn công & mã độc: 0). Dữ liệu gán nhãn (`raw.jsonl`, 242 bài) có 7–11 bài cho mỗi chủ đề này.

Chạy lại: `python ai-lab/scripts/eval_service.py`. Lưu ý: cấu hình được chọn sau khi đã xem kết quả trên
`test_external`, nên các số trên có thể hơi lạc quan; bài thật thu thập sau này nên dùng làm bộ kiểm tra cuối.
