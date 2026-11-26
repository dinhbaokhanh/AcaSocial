# Quản trị room và môn học

## Sử dụng

- Đăng nhập tài khoản admin, mở **Quản lý room** (`/admin/rooms`) hoặc **Quản lý môn học** (`/admin/courses`) ở thanh điều hướng.
- Tạo môn → gắn môn vào ngành nếu cần → tạo room môn thuộc room ngành tương ứng. Môn học không tự tạo room. Chỉ quản trị viên tạo room.
- Sửa tên/mô tả giữ nguyên mã môn, slug room, loại room và binding học thuật. Khi nhận lỗi dữ liệu đã thay đổi, tải lại trước khi sửa tiếp.
- Trong bảng **Trạng thái**, nhập lý do rồi chuyển room sang chỉ đọc, lưu trữ hoặc mở hoạt động trở lại. Room con không tự đóng theo room cha.
- `/rooms` cho phép tra cứu cả room chỉ đọc/lưu trữ; `/rooms/{id}` giữ đường đọc nội dung cũ. Không có chức năng xóa room/môn học.

## Quyền trong room

Hệ thống không có thành viên room. Mọi room công khai với người dùng đã đăng nhập. Mỗi room có hai thiết lập do kiểm duyệt viên hoặc quản trị viên cấu hình tại `/moderation/rooms`:

- **Ai được đăng bài** (`posting_policy`): `anyone` (mọi người dùng) hoặc `staff_only` (chỉ kiểm duyệt viên và quản trị viên, dùng cho room thông báo).
- **Duyệt bài mới** (`review_policy`): `direct` (hiển thị ngay) hoặc `approval` (chờ kiểm duyệt viên chấp nhận).

Mỗi lần thay đổi được ghi vào `room_policy_audits`. Chức năng lập lịch ngừng hoạt động room đã được bỏ; migration `DiscussionOnly1792200000000` xóa các bảng `room_memberships`, `room_lifecycle_schedules`, `room_notification_deliveries`.

## Triển khai

1. Backup DB và kiểm tra migrations trên staging trước.
2. Build/restart `academic-service`, `discussion-service`, `notification-service`, `gamification-service`; migrations mới tự chạy theo cấu hình hiện có.
3. Restart gateway để nạp các route mới, rồi build/restart frontend.
4. Kiểm tra thêm/sửa bằng admin, thử bằng tài khoản thường và thử đọc một room lưu trữ.

`PATCH /api/courses/{id}` và API sửa room yêu cầu `expectedVersion` lấy từ `metadataVersion` của bản ghi đã tải. API sửa môn chỉ nhận tên/mô tả. API status room yêu cầu admin, `expectedVersion`, `reason`.

Nếu rollback ứng dụng, giữ các bảng/cột bổ sung và audit, không chạy down migration trên dữ liệu đang dùng.

## Kiểm tra build

Tại thư mục gốc, sau khi cài dependency của các package:

```powershell
npm --prefix services/academic-service run build
npm --prefix services/discussion-service run build
npm --prefix services/notification-service run build
npm --prefix frontend run build
```

## Giới hạn cần theo dõi

- Chống tạo canonical room trùng dùng PostgreSQL advisory transaction lock theo loại/ngữ cảnh và kiểm tra lại sau lock. Binding kế thừa của forum/event khiến không thể đặt unique đơn giản lên `major_id`/`major_course_id`; mọi đường tạo canonical mới phải dùng cùng khóa. Không tự sửa dữ liệu trùng đã tồn tại.
- Không bổ sung xóa dữ liệu hoặc dọn media. Xóa sau N ngày cần quyết định riêng của giảng viên và kế hoạch lưu giữ/phục hồi.
