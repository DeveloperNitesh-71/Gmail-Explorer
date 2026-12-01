import type { NextRequest } from "next/server";
import { authenticateApiV1Request, jsonApiV1 } from "@/lib/api/v1-auth";
import { queryV1Files } from "@/lib/api/v1-queries";

export async function GET(request: NextRequest) {
  const auth = await authenticateApiV1Request(request, "read:files");
  if (!auth.ok) return auth.response;

  const result = await queryV1Files(auth.ctx.userId, request, [
    "document",
    "google_native",
  ]);
  return jsonApiV1(auth.ctx, result);
}
