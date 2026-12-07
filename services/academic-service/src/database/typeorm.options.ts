import { Course, CourseTopic, Major, MajorCourse, Topic } from '../entities';
import { AcademicFoundation1790200000000 } from '../academic.migration';
import { RemoveStaffAssignments1790800000000 } from '../remove-staff-assignments.migration';
import { PtitCatalog1790900000000 } from '../ptit-catalog.migration';
import { PtitProgramCodeNullable1791000000000 } from '../ptit-program-code.migration';
import { MajorCourses1791100000000 } from '../major-courses.migration';
import { CourseAdministration1791600000000 } from '../course-administration.migration';
import { AcademicErd1792500000000 } from './migrations/1792500000000-academic-erd.migration';
import { CourseStatusRequiresMajor1792600000000 } from './migrations/1792600000000-course-status-requires-major.migration';
import { DropNonErdColumns1792700000000 } from './migrations/1792700000000-drop-non-erd-columns.migration';

/** Danh sách entity và migration duy nhất, dùng cho ứng dụng và công cụ kiểm tra lược đồ. */
export const ENTITIES = [Major, Course, MajorCourse, Topic, CourseTopic];
export const MIGRATIONS = [
  AcademicFoundation1790200000000,
  RemoveStaffAssignments1790800000000,
  PtitCatalog1790900000000,
  PtitProgramCodeNullable1791000000000,
  MajorCourses1791100000000,
  CourseAdministration1791600000000,
  AcademicErd1792500000000,
  CourseStatusRequiresMajor1792600000000,
  DropNonErdColumns1792700000000,
];
