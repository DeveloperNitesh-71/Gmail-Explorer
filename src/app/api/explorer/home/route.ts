import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getHomeDashboardData } from "@/lib/explorer/queries";

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const data = await getHomeDashboardData(user.id);
  return NextResponse.json({
    accountCount: data.accounts.length,
    storageSummary: data.storageSummary,
    accountBreakdowns: data.accountBreakdowns,
    fileTypeDistribution: data.fileTypeDistribution,
    categoryCounts: data.categoryCounts,
    recentFiles: data.recentFiles,
    recentlyUploadedFiles: data.recentlyUploadedFiles,
    recentEmails: data.recentEmails,
  });
}
