// Seed tag + room cho môi trường dev (docker compose).
//
//   node scripts/seed-rooms-tags.mjs           # chỉ in kế hoạch, không ghi DB
//   node scripts/seed-rooms-tags.mjs --apply   # ghi vào DB
//
// Chạy lại nhiều lần an toàn: id room sinh tất định, tag cập nhật theo tên (UQ_Tag_name).
// Cần: container Postgres đang chạy, academic_db đã có "Major"/"Course" (scripts/seed-academic.mjs), identity DB có một admin.
//
// - academic_db."MajorCourse": gán môn vào ngành (MÔ PHỎNG).
// - discussion_db."Tag": 30 nhãn trong services/ai-service/taxonomy.json + tag Marketing.
//   Tag của taxonomy v2 không còn dùng bị xóa nếu chưa bài nào gắn; còn bài gắn thì giữ và in cảnh báo.
// - discussion_db."DiscussionRoom" (+ DiscussionRoomConfig, RoomAcademicBinding): 1 room/ngành, 1 room con/môn, 1 diễn đàn chung.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';

const { values } = parseArgs({
  options: {
    apply: { type: 'boolean', default: false },
    container: { type: 'string', default: 'acasocial-postgres' },
    'identity-db': { type: 'string', default: 'db' },
  },
});

// [mã môn, học kỳ gợi ý, tín chỉ, loại]
const majorCourses = {
  CNTT: [
    ['CTDL', 3, 3, 'required'], ['OOP', 3, 3, 'required'], ['HDH', 4, 3, 'required'],
    ['CSDL', 4, 3, 'required'], ['MMT', 4, 3, 'required'], ['WEB', 5, 3, 'required'],
    ['NMCNPM', 5, 3, 'required'], ['NMATTT', 5, 3, 'elective'], ['DBCLPM', 6, 3, 'required'],
    ['TTTN', 8, 6, 'required'],
  ],
  ATTT: [
    ['HDH', 3, 3, 'required'], ['MMT', 3, 3, 'required'], ['CSDL', 3, 3, 'elective'],
    ['NMATTT', 4, 3, 'required'], ['DBCLPM', 6, 3, 'elective'], ['TTTN', 8, 6, 'required'],
  ],
  MKT: [['MKT1', 2, 3, 'required'], ['MKT2', 5, 3, 'elective'], ['TTTN', 8, 6, 'required']],
};

// Môn đổi mã ở taxonomy v3 (scripts/seed-academic.mjs): id room vẫn sinh từ mã cũ để giữ room đã có.
const legacyRoomCode = { NMCNPM: 'KNPM', NMATTT: 'MMH', DBCLPM: 'KTXN' };

// Tag của taxonomy v2 không còn trong taxonomy v3 (Giao dịch & Đồng thời, Kiểm thử phần mềm, Quản lý dự án IT,
// Mật mã đối xứng, Hàm băm & MAC, An toàn ứng dụng web, Pentest & Báo cáo, Mật mã học cơ sở, Kiểm thử xâm nhập).
const retiredTagIds = ['006', '013', '014', '015', '016', '017', '018', '029', '030']
  .map((n) => `dddddddd-0004-4001-8001-000000000${n}`);

// Marketing nằm ngoài phạm vi taxonomy của ai-service nhưng room Marketing vẫn cần tag để đăng bài.
const extraTags = [
  { slug: 'marketing-can-ban', name: 'Marketing căn bản', tag_id: 'dddddddd-0004-4001-8001-000000000031',
    description: 'Khái niệm marketing, phân khúc, định vị, nghiên cứu thị trường, marketing mix.' },
  { slug: 'marketing-mang-xa-hoi', name: 'Marketing mạng xã hội', tag_id: 'dddddddd-0004-4001-8001-000000000032',
    description: 'Chiến lược nội dung số, chỉ số tương tác (reach, engagement), quảng cáo trên mạng xã hội.' },
];

const forumRoom = {
  key: 'goc-sinh-vien', name: 'Góc sinh viên',
  description: 'Trao đổi chung ngoài học phần: đời sống sinh viên, kinh nghiệm học tập, sự kiện.',
};

const taxonomy = JSON.parse(
  readFileSync(new URL('../services/ai-service/taxonomy.json', import.meta.url), 'utf8'),
);
const tags = [...taxonomy.tags, ...extraTags];
const missing = tags.filter((t) => !t.tag_id).map((t) => t.slug);
if (missing.length) throw new Error(`taxonomy.json thiếu tag_id: ${missing.join(', ')}`);

const q = (v) => (v === null || v === undefined ? 'NULL' : `'${String(v).replaceAll("'", "''")}'`);
const id = (key) => {
  const h = createHash('sha1').update(`acasocial-seed:${key}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

function psql(db, sql) {
  const r = spawnSync(
    'docker',
    ['exec', '-i', values.container, 'sh', '-c', `psql -X -q -tA -F '|' -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d ${db}`],
    { input: sql, encoding: 'utf8' },
  );
  if (r.status !== 0) throw new Error(`psql ${db} lỗi:\n${r.stderr || r.error}`);
  return r.stdout.trim().split('\n').filter(Boolean).map((line) => line.split('|'));
}

// ---- Đọc dữ liệu tham chiếu ----
const [[adminId] = []] = psql(
  values['identity-db'],
  `SELECT id FROM "User" WHERE role = 'admin' AND deleted_at IS NULL ORDER BY created_at LIMIT 1;`,
);
if (!adminId) throw new Error('Không tìm thấy tài khoản admin trong identity DB');

const majors = new Map(psql('academic_db', 'SELECT code, id, name FROM "Major";').map(([c, i, n]) => [c, { id: i, name: n }]));
const courses = new Map(psql('academic_db', 'SELECT code, id, name FROM "Course" WHERE code IS NOT NULL;').map(([c, i, n]) => [c, { id: i, name: n }]));
for (const [major, list] of Object.entries(majorCourses)) {
  if (!majors.has(major)) throw new Error(`academic_db thiếu ngành ${major}`);
  for (const [course] of list) if (!courses.has(course)) throw new Error(`academic_db thiếu môn ${course}`);
}

// ---- academic_db: "MajorCourse" ----
const academicSql = ['BEGIN;'];
for (const [major, list] of Object.entries(majorCourses))
  list.forEach(([course, semester, credits, type]) =>
    academicSql.push(`INSERT INTO "MajorCourse" (id, major_id, course_id, course_type, recommended_semester, credits)
      VALUES (${q(id(`major-course:${major}:${course}`))}, ${q(majors.get(major).id)}, ${q(courses.get(course).id)},
        ${q(type)}, ${semester}, ${credits})
      ON CONFLICT (major_id, course_id) DO NOTHING;`));
academicSql.push('COMMIT;');

const plan = {
  majorCourses: Object.values(majorCourses).flat().length,
  tags: tags.length,
  rooms: Object.keys(majorCourses).length + Object.values(majorCourses).flat().length + 1,
};
if (!values.apply) {
  console.log('Kế hoạch (chưa ghi DB, thêm --apply để ghi):', plan);
  console.log(`Owner các room: admin ${adminId}`);
  process.exit(0);
}
psql('academic_db', academicSql.join('\n'));

// Đọc lại id thật: major_course có thể đã tồn tại từ trước với id khác.
const mcIds = new Map(
  psql('academic_db', `SELECT m.code, c.code, mc.id FROM "MajorCourse" mc
    JOIN "Major" m ON m.id = mc.major_id JOIN "Course" c ON c.id = mc.course_id;`).map(([m, c, i]) => [`${m}:${c}`, i]),
);

// ---- discussion_db: Tag + DiscussionRoom (bảng theo ERD) ----
const sql = ['BEGIN;'];
// Tag đổi tên ở taxonomy v3 nhưng giữ id (vd. TCP & Tắc nghẽn -> Tầng Giao vận): đổi tên theo id, bài đã gắn giữ nguyên.
for (const t of tags)
  sql.push(`UPDATE "Tag" SET name = ${q(t.name)}, description = ${q(t.description)}, updated_at = now()
    WHERE id = ${q(t.tag_id)} AND name <> ${q(t.name)} AND NOT EXISTS (SELECT 1 FROM "Tag" WHERE name = ${q(t.name)});`);
sql.push(`DELETE FROM "Tag" WHERE id IN (${retiredTagIds.map(q).join(', ')})
  AND NOT EXISTS (SELECT 1 FROM "DiscussionTagAssignment" a WHERE a.tag_id = "Tag".id);`);
// Seed cũ dùng id kiểu dddddddd-0004-0001-0001-… (version 0, bị @IsUUID từ chối):
// đổi sang id trong taxonomy cho những tag chưa được bài viết nào gắn.
for (const t of tags)
  sql.push(`UPDATE "Tag" SET id = ${q(t.tag_id)} WHERE name = ${q(t.name)} AND id <> ${q(t.tag_id)}
    AND NOT EXISTS (SELECT 1 FROM "DiscussionTagAssignment" a WHERE a.tag_id = "Tag".id);`);
for (const t of tags)
  sql.push(`INSERT INTO "Tag" (id, name, description, usage_count)
    VALUES (${q(t.tag_id)}, ${q(t.name)}, ${q(t.description)}, 0)
    ON CONFLICT (name) DO UPDATE SET description = EXCLUDED.description, updated_at = now();`);

// id phòng sinh tất định từ khóa (trùng id seed cũ, migration AlignErd giữ nguyên id) nên chạy lại an toàn.
function room({ key, name, description, type, parent = null }, binding) {
  const roomId = q(id(`room:${key}`));
  sql.push(`INSERT INTO "DiscussionRoom" (id, name, description, room_type, status, created_by, parent_discussion_room_id)
    VALUES (${roomId}, ${q(name)}, ${q(description)}, ${q(type)}, 'active', ${q(adminId)}, ${parent ? q(id(`room:${parent}`)) : 'NULL'})
    ON CONFLICT (id) DO NOTHING;`);
  sql.push(`INSERT INTO "DiscussionRoomConfig" (id, discussion_room_id, creating_policy, review_policy)
    SELECT ${q(id(`room-config:${key}`))}, ${roomId}, 'anyone', 'direct'
    WHERE NOT EXISTS (SELECT 1 FROM "DiscussionRoomConfig" WHERE discussion_room_id = ${roomId});`);
  if (binding)
    sql.push(`INSERT INTO "RoomAcademicBinding" (id, discussion_room_id, major_id, major_course_id)
      VALUES (${q(id(`binding:${key}`))}, ${roomId}, ${q(binding.majorId)}, ${q(binding.majorCourseId)})
      ON CONFLICT (discussion_room_id) DO NOTHING;`);
}

for (const [majorCode, list] of Object.entries(majorCourses)) {
  const major = majors.get(majorCode);
  const majorKey = majorCode.toLowerCase();
  room({ key: majorKey, name: major.name, type: 'major',
    description: `Không gian trao đổi học tập chung của ngành ${major.name}.` },
  { majorId: major.id, majorCourseId: null });
  for (const [courseCode] of list) {
    const course = courses.get(courseCode);
    const key = `${majorKey}-${(legacyRoomCode[courseCode] ?? courseCode).toLowerCase()}`;
    const name = `${course.name} · ${majorCode}`;
    const description = `Hỏi đáp và thảo luận học phần ${course.name} của ngành ${major.name}.`;
    room({ key, name, type: 'course', parent: majorKey, description },
      { majorId: major.id, majorCourseId: mcIds.get(`${majorCode}:${courseCode}`) });
    if (legacyRoomCode[courseCode])
      sql.push(`UPDATE "DiscussionRoom" SET name = ${q(name)}, description = ${q(description)}, updated_at = now()
        WHERE id = ${q(id(`room:${key}`))} AND name <> ${q(name)};`);
  }
}
room({ ...forumRoom, type: 'forum' }, null);
sql.push('COMMIT;');
psql('discussion_db', sql.join('\n'));

const [[roomCount, tagCount]] = psql('discussion_db', 'SELECT (SELECT count(*) FROM "DiscussionRoom"), (SELECT count(*) FROM "Tag");');
console.log(`Đã seed. Hiện có ${roomCount} room, ${tagCount} tag, ${mcIds.size} major_course.`);
const kept = psql('discussion_db', `SELECT name FROM "Tag" WHERE id IN (${retiredTagIds.map(q).join(', ')}) ORDER BY name;`);
if (kept.length)
  console.warn(`Giữ ${kept.length} tag v2 vì đã có bài gắn (AI không còn gợi ý): ${kept.map(([n]) => n).join(', ')}`);
