import { prisma } from "../db/prisma";

// Round-robin assignment: pick the active sales rep on this brand who currently
// has the fewest assigned leads for that brand. This self-balances without
// needing a separate rotation cursor to persist.
export async function pickAssignee(brandId: string): Promise<string | null> {
  const brand = await prisma.brand.findUnique({ where: { id: brandId } });
  if (!brand || brand.assignmentStrategy !== "ROUND_ROBIN") return null;

  const members = await prisma.brandUser.findMany({
    where: { brandId, user: { active: true } },
    include: { user: true },
  });
  if (members.length === 0) return null;

  const counts = await prisma.lead.groupBy({
    by: ["assignedUserId"],
    where: { brandId, assignedUserId: { in: members.map((m) => m.userId) } },
    _count: { assignedUserId: true },
  });
  const countMap = new Map(counts.map((c) => [c.assignedUserId as string, c._count.assignedUserId]));

  let best = members[0].userId;
  let bestCount = countMap.get(best) ?? 0;
  for (const member of members.slice(1)) {
    const count = countMap.get(member.userId) ?? 0;
    if (count < bestCount) {
      best = member.userId;
      bestCount = count;
    }
  }
  return best;
}
