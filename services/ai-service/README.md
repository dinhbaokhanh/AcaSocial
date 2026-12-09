# AI Service

Gợi ý tag (topic) cho bài đăng dựa trên [taxonomy.json](taxonomy.json): 10 môn + 20 topic con. Cổng **8087**, chỉ gọi nội bộ.

Taxonomy v3 (2026-12-09) thay so với v2: CSDL có Lập trình SQL (thay Giao dịch & Đồng thời); Mạng máy tính có
Tầng Giao vận, Tầng Mạng (giữ id của TCP & Tắc nghẽn, Địa chỉ IP); Nhập môn CNPM (thay Kỹ nghệ phần mềm) có Vẽ UML,
Viết Scenario; Nhập môn tin học và ATTT (thay Mật mã học cơ sở) có Lỗ hổng & điểm yếu, Tấn công & mã độc; Đảm bảo
chất lượng phần mềm (thay Kiểm thử xâm nhập) có System Test, Unit Test. Đổi taxonomy thì chạy lại
`scripts/seed-academic.mjs` và `scripts/seed-rooms-tags.mjs` để Topic và Tag trong DB khớp `topic_id`/`tag_id`.

## Cách hoạt động

- **Bài viết có dấu**: model embedding pre-trained `intfloat/multilingual-e5-large` (chạy offline, không gọi API ngoài)
  biến bài viết thành vector, so với **prototype** của từng tag. Prototype = trung bình embedding của mô tả tag và
  các bài đã gán nhãn của tag đó. Bài gần lớp `_none` (đời sống sinh viên) nhất thì không gán tag.
- **Bài viết không dấu**: embedding kém hẳn với văn bản không dấu, nên so khớp `keywords` trong taxonomy trước;
  không khớp từ khóa nào mới dùng embedding.
- Tối đa 3 tag; đã có topic con thì không trả kèm môn cha.

## Ngưỡng

Không khớp từ khóa thì chỉ gợi ý khi tag gần nhất có cosine ≥ `TAG_MIN_SIMILARITY` (mặc định 0.89) **và** gần hơn
lớp `_none`. Ngưỡng chọn bằng [ai-lab/scripts/calibrate.py](ai-lab/scripts/calibrate.py), so bài thật với 78 văn bản
gõ linh tinh (gõ phím ngẫu nhiên, âm tiết ngẫu nhiên, từ xáo trộn, 2–225 từ). Số liệu của taxonomy v3:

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
- Không dùng ngưỡng theo độ dài bài: cosine của văn bản linh tinh không tăng theo độ dài (0.85–0.89 từ 2 đến 225 từ).
  Yếu tố quyết định là bài có dấu hay không.
- Tag phụ (`related`): tối đa `TAG_MAX_RELATED` (2) tag cách tag chính ≤ `TAG_RELATED_MAX_GAP` (0.005), cũng phải qua
  ngưỡng. Không có tag chính thì không có tag phụ. Trước đây luôn trả 5 tag cao nhất, chỉ 19/538 tag phụ đúng; giờ 9/38.
  Muốn tắt hẳn: `TAG_MAX_RELATED=0`.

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
| Bài có dấu | 0.85 | 0.74 | 0.91 |
| Bài không dấu | 0.76 | 0.68 | 0.50 |

Bộ test_external được gán nhãn lại theo taxonomy v3 nhưng không thêm bài mới, nên các chủ đề mới có rất ít bài kiểm
tra ngoài (Viết Scenario: 0, Vẽ UML, Lập trình SQL: 1, Tấn công & mã độc: 0). Dữ liệu gán nhãn (`raw.jsonl`, 242 bài)
có 7–11 bài cho mỗi chủ đề mới.

Chạy lại: `python ai-lab/scripts/eval_service.py`. Lưu ý: cấu hình được chọn sau khi đã xem kết quả trên
`test_external`, nên các số trên có thể hơi lạc quan; bài thật thu thập sau này nên dùng làm bộ kiểm tra cuối.
