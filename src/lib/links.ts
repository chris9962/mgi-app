const studentOrigin = () =>
  (process.env.STUDENT_ORIGIN ?? "https://bank.mgst.com.vn").replace(/\/+$/, "");

export const studentLink = (schoolId: string) => `${studentOrigin()}/t/${schoolId}`;

export const classLink = (classId: string) => `${studentOrigin()}/c/${classId}`;

export const studentLoginLink = (code: string) => `${studentOrigin()}/r/${code}`;
