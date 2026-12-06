import { qaPosterKey } from "@/lib/qa";
import { qaMediaRedirect } from "@/server/qaMedia";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return qaMediaRedirect(request, (await params).id, qaPosterKey);
}
