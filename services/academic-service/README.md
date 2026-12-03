# Academic Service

Quản lý cấu trúc học thuật `Chuyên ngành ↔ Môn học` (n-n qua `"MajorCourse"`), taxonomy chủ đề. Năm bảng theo ERD: `"Major"`, `"Course"`, `"MajorCourse"`, `"Topic"`, `"CourseTopic"` (tên bảng PascalCase, cột snake_case, ràng buộc đặt tên `PK_/FK_/UQ_/IDX_<Bảng>_<cột>`, thời gian `timestamptz`).

- Xóa ngành thì xóa liên kết ngành–môn; không xóa được môn còn thuộc ngành; không xóa được chủ đề còn chủ đề con; xóa môn/chủ đề thì xóa liên kết môn–chủ đề.
- Một chủ đề không thể là cha của chính nó hoặc của tổ tiên nó (ràng buộc CHECK + kiểm tra vòng lặp khi đổi chủ đề cha).
- Tập giá trị (`status`, `course_type`) và độ dài cột khai báo một lần ở `src/domain/academic.constants.ts`.
- Bảng hạ tầng ngoài ERD được giữ: `catalog_audits` (nhật ký tạo/sửa môn học, SQL nằm ở `src/catalog-audits.ts`).
- Migration `AcademicErd1792500000000` chép dữ liệu sang năm bảng mới và xóa phần ngoài ERD (`universities`, `training_programs`, `academic_sources`, các cột `provenance`, `source_url`, `university_id`, `official_code`). Không có `down()`, cần sao lưu DB trước khi chạy trên dữ liệu thật.

Vai trò `teacher` nhận diện giảng viên, không cấp quyền xác thực học thuật. Quyền quản lý nội dung thuộc admin/moderator hoặc owner/moderator của phòng trong discussion-service.

Service chạy ở cổng `8086`, dùng database `academic_db` và tự chạy migration khi khởi động.

```sh
npm ci
npm run build
npm run start:dev
```

Xem thiết kế nghiệp vụ, ERD và sequence diagram tại [`../../docs/academic-foundation.md`](../../docs/academic-foundation.md).
