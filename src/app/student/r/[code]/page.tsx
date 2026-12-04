import { StudentApp } from "@/components/student/StudentApp";

export default async function LoginLink({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <StudentApp loginCode={code} />;
}
