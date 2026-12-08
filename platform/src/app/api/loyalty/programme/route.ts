import { NextResponse, type NextRequest } from "next/server";
import { getSettings } from "@/lib/loyalty";
import { route } from "@/lib/http";
import { listRewards } from "@/lib/services/rewards";

/** The public website (sportive-hub.com) reads this to show the live programme on its Rewards page. */
const WEBSITE_ORIGINS = new Set(["https://sportive-hub.com", "https://www.sportive-hub.com"]);

function corsHeaders(request: NextRequest): Record<string, string> {
  const origin = request.headers.get("origin");
  const headers: Record<string, string> = { Vary: "Origin", "Cache-Control": "public, max-age=300" };
  if (origin && WEBSITE_ORIGINS.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET";
  }
  return headers;
}

/**
 * GET /api/loyalty/programme — the Rewards programme as the public sees it: points per session,
 * tier thresholds and bonuses, the stamp card, referral and welcome points, and the active rewards.
 * No member data; nothing that isn't already shown to anyone who joins.
 */
export const GET = route(async (request: NextRequest) => {
  const [settings, rewards] = await Promise.all([getSettings(), listRewards({ includeInactive: false })]);
  const stampReward = settings.stampRewardId ? rewards.find((r) => r.id === settings.stampRewardId) : undefined;
  return NextResponse.json(
    {
      sessionPoints: settings.sessionPoints,
      welcomePoints: settings.welcomePoints,
      referralPoints: settings.referralPoints,
      referralTrigger: settings.referralTrigger,
      silverMin: settings.silverMin,
      goldMin: settings.goldMin,
      silverBonusPercent: settings.silverBonusPercent,
      goldBonusPercent: settings.goldBonusPercent,
      stampCardSize: settings.stampCardSize,
      stampReward: stampReward?.name ?? null,
      rewards: rewards.map((r) => ({ name: r.name, description: r.description, cost: r.cost, minTier: r.minTier })),
    },
    { headers: corsHeaders(request) },
  );
});

export function OPTIONS(request: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(request) });
}
