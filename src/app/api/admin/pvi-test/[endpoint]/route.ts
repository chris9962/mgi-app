import { forwardToPviTest } from "@/server/pvi/testProxy";

// Không dùng requireApi: máy gọi là script, không có phiên đăng nhập. Token nằm ở header.
export async function POST(
  request: Request,
  { params }: { params: Promise<{ endpoint: string }> },
) {
  return forwardToPviTest(request, (await params).endpoint);
}
