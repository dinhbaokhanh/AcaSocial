// Seed ngành + môn + chủ đề cho academic_db ở môi trường dev (docker compose).
//
//   node scripts/seed-academic.mjs           # chỉ in kế hoạch, không ghi DB
//   node scripts/seed-academic.mjs --apply   # ghi vào DB
//
// Chạy trước scripts/seed-rooms-tags.mjs: script đó cần các mã ngành/môn dưới đây.
// Chạy lại nhiều lần an toàn: ngành/môn ON CONFLICT (code) DO NOTHING, dòng đã có giữ nguyên.
// Topic lấy từ services/ai-service/taxonomy.json (id = topic_id của tag), cập nhật theo id.
// Cần: container Postgres đang chạy, academic-service đã chạy migration một lần.
//
// Toàn bộ là dữ liệu MÔ PHỎNG. Bảng theo ERD: "Major", "Course", "Topic", "CourseTopic" (PascalCase, cần ngoặc kép).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    apply: { type: 'boolean', default: false },
    container: { type: 'string', default: 'acasocial-postgres' },
  },
});

// [mã, tên, mô tả]
const majors = [
  ['CNTT', 'Công nghệ thông tin', 'Lập trình, hệ thống máy tính, cơ sở dữ liệu, mạng và phát triển phần mềm.'],
  ['ATTT', 'An toàn thông tin', 'Bảo mật hệ thống, mật mã, kiểm thử xâm nhập và ứng phó sự cố.'],
  ['MKT', 'Marketing', 'Nghiên cứu thị trường, thương hiệu, truyền thông và marketing số.'],
];

const courses = [
  ['CTDL', 'Cấu trúc dữ liệu và giải thuật', 'Mảng, danh sách, cây, đồ thị, sắp xếp, tìm kiếm và độ phức tạp thuật toán.'],
  ['OOP', 'Lập trình hướng đối tượng', 'Lớp, đối tượng, đóng gói, kế thừa, đa hình và mẫu thiết kế.'],
  ['HDH', 'Hệ điều hành', 'Tiến trình, luồng, lập lịch, deadlock, quản lý bộ nhớ và hệ thống tệp.'],
  ['CSDL', 'Cơ sở dữ liệu', 'Mô hình quan hệ, SQL, chuẩn hóa, giao dịch và điều khiển đồng thời.'],
  ['MMT', 'Mạng máy tính', 'Mô hình phân tầng, địa chỉ IP, định tuyến, TCP/UDP và các giao thức ứng dụng.'],
  ['WEB', 'Lập trình Web', 'Xây dựng ứng dụng web: frontend, backend, API và triển khai.'],
  ['NMCNPM', 'Nhập môn Công nghệ Phần mềm', 'Quy trình phát triển, phân tích yêu cầu, vẽ UML, viết scenario và quản lý dự án.'],
  ['NMATTT', 'Nhập môn tin học và An toàn thông tin', 'Khái niệm an toàn thông tin, mật mã cơ bản, lỗ hổng, điểm yếu, tấn công và mã độc.'],
  ['DBCLPM', 'Đảm bảo chất lượng phần mềm', 'Quy trình QA/QC, kỹ thuật thiết kế test case, unit test và system test.'],
  ['TTTN', 'Thực tập tốt nghiệp', 'Chọn nơi thực tập, giảng viên hướng dẫn, thực hiện và báo cáo kết quả.'],
  ['MKT1', 'Marketing căn bản', 'Khái niệm marketing, phân khúc, định vị, nghiên cứu thị trường và marketing mix.'],
  ['MKT2', 'Marketing mạng xã hội', 'Chiến lược nội dung số, chỉ số tương tác và quảng cáo trên mạng xã hội.'],
];

// Môn đổi mã ở taxonomy v3: đổi tại chỗ (giữ id) để MajorCourse và room đã gắn môn cũ vẫn dùng được.
const renamedCourses = { KNPM: 'NMCNPM', MMH: 'NMATTT', KTXN: 'DBCLPM' };

// Chủ đề của taxonomy v2 không còn dùng: chuyển inactive và gỡ khỏi môn.
const retiredTopics = [
  'CHILD_CSDL_TRANSACTION', 'CHILD_KNPM_TEST', 'CHILD_KNPM_PM', 'ROOT_MMH', 'CHILD_MMH_SYMMETRIC',
  'CHILD_MMH_HASH', 'ROOT_KTXN', 'CHILD_KTXN_WEB', 'CHILD_KTXN_REPORT',
];

const taxonomy = JSON.parse(
  readFileSync(new URL('../services/ai-service/taxonomy.json', import.meta.url), 'utf8'),
);
const topicIdOf = new Map(taxonomy.tags.map((t) => [t.slug, t.topic_id]));

const q = (v) => `'${String(v).replaceAll("'", "''")}'`;
const id = (key) => {
  const h = createHash('sha1').update(`acasocial-seed:${key}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

function psql(sql) {
  const r = spawnSync(
    'docker',
    ['exec', '-i', values.container, 'sh', '-c', `psql -X -q -tA -F '|' -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d academic_db`],
    { input: sql, encoding: 'utf8' },
  );
  if (r.status !== 0) throw new Error(`psql academic_db lỗi:\n${r.stderr || r.error}`);
  return r.stdout.trim().split('\n').filter(Boolean).map((line) => line.split('|'));
}

const codesIn = (table) => new Set(psql(`SELECT code FROM ${table} WHERE code IS NOT NULL;`).map(([code]) => code));
const missing = (rows, existing) => rows.map(([code]) => code).filter((code) => !existing.has(code));

const existingCourses = codesIn('"Course"');
const renames = Object.entries(renamedCourses).filter(([from, to]) => existingCourses.has(from) && !existingCourses.has(to));
const newMajors = missing(majors, codesIn('"Major"'));
const newCourses = missing(courses, existingCourses).filter((code) => !renames.some(([, to]) => to === code));
if (!values.apply) {
  console.log('Kế hoạch (chưa ghi DB, thêm --apply để ghi):', {
    majors: newMajors, courses: newCourses, renames: renames.map(([from, to]) => `${from} -> ${to}`),
    topics: taxonomy.tags.length, retiredTopics: retiredTopics.length,
  });
  process.exit(0);
}

const sql = ['BEGIN;'];
const courseByCode = new Map(courses.map(([code, name, description]) => [code, { name, description }]));
for (const [from, to] of renames)
  sql.push(`UPDATE "Course" SET code = ${q(to)}, name = ${q(courseByCode.get(to).name)},
      description = ${q(courseByCode.get(to).description)}, metadata_version = metadata_version + 1, updated_at = now()
    WHERE code = ${q(from)};`);
// Khóa id giữ như seed cũ (majors:/courses:) để chạy lại không sinh id khác cho cùng mã.
for (const [table, key, rows] of [['"Major"', 'majors', majors], ['"Course"', 'courses', courses]])
  for (const [code, name, description] of rows)
    sql.push(`INSERT INTO ${table} (id, code, name, description)
      VALUES (${q(id(`${key}:${code}`))}, ${q(code)}, ${q(name)}, ${q(description)})
      ON CONFLICT (code) DO NOTHING;`);

// Topic theo taxonomy (môn đứng trước chủ đề con nên parent luôn có trước). Cập nhật theo id:
// chủ đề đổi tên ở v3 (vd. TCP & Tắc nghẽn -> Tầng Giao vận) giữ id cũ.
for (const t of taxonomy.tags) {
  sql.push(`INSERT INTO "Topic" (id, code, name, description, keywords, parent_topic_id, status)
      VALUES (${q(t.topic_id)}, ${q(t.topic_code)}, ${q(t.name)}, ${q(t.description)}, ${q(JSON.stringify(t.keywords))}::jsonb,
        ${t.parent ? q(topicIdOf.get(t.parent)) : 'NULL'}, 'active')
      ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name, description = EXCLUDED.description,
        keywords = EXCLUDED.keywords, parent_topic_id = EXCLUDED.parent_topic_id, status = 'active', updated_at = now();`);
  sql.push(`INSERT INTO "CourseTopic" (id, course_id, topic_id)
      SELECT ${q(id(`course-topic:${t.course_code}:${t.topic_code}`))}, id, ${q(t.topic_id)} FROM "Course" WHERE code = ${q(t.course_code)}
      ON CONFLICT (course_id, topic_id) DO NOTHING;`);
}
const retired = retiredTopics.map(q).join(', ');
sql.push(`DELETE FROM "CourseTopic" WHERE topic_id IN (SELECT id FROM "Topic" WHERE code IN (${retired}));`);
sql.push(`UPDATE "Topic" SET status = 'inactive', updated_at = now() WHERE code IN (${retired}) AND status <> 'inactive';`);
sql.push('COMMIT;');
psql(sql.join('\n'));

const [[majorCount, courseCount, topicCount]] = psql(`SELECT (SELECT count(*) FROM "Major"), (SELECT count(*) FROM "Course"),
  (SELECT count(*) FROM "Topic" WHERE status = 'active');`);
console.log(`Đã seed. Thêm ${newMajors.length} ngành, ${newCourses.length} môn, đổi mã ${renames.length} môn. `
  + `Hiện có ${majorCount} ngành, ${courseCount} môn, ${topicCount} chủ đề đang dùng.`);
