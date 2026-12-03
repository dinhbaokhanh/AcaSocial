/**
 * Mỗi tập giá trị nghiệp vụ được khai báo đúng một lần dưới dạng object `as const`.
 * Entity, DTO, service và câu truy vấn đều tham chiếu tới object đó thay vì viết chuỗi trực tiếp.
 * Cột trong DB vẫn là varchar đúng như ERD (không dùng kiểu ENUM của PostgreSQL).
 */
export type ValueOf<T> = T[keyof T];

export function valuesOf<T extends Record<string, string>>(
  values: T,
): ValueOf<T>[] {
  return Object.values(values) as ValueOf<T>[];
}

export function isOneOf<T extends string>(
  list: readonly T[],
  value: unknown,
): value is T {
  return (
    typeof value === 'string' && (list as readonly string[]).includes(value)
  );
}
