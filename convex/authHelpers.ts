import type { QueryCtx, MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";

type Ctx = QueryCtx | MutationCtx;

// PawMatch access model:
// - Adopter: anyone who signs up. Browses animals and shelters (public), and
//   only sees their own applications, messages, favorites and notifications.
// - ShelterStaff: granted by an Admin (Users page or a staff assignment). Works
//   on the shelters they are actively assigned to.
// - Admin: everything.
// A user with isActive false (deactivated by an Admin) is treated like no user.

/** The signed-in user's record, only if active. Looked up by Clerk subject. */
export async function getActiveUser(ctx: Ctx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const user = await ctx.db
    .query("users")
    .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
    .first();
  if (!user || !user.isActive) return null;
  return user;
}

export function isStaffOrAdmin(user: Doc<"users">): boolean {
  return user.role === "Admin" || user.role === "ShelterStaff";
}

/** Admins manage every shelter; staff only the ones they're actively assigned to. */
export async function canManageShelter(ctx: Ctx, user: Doc<"users">, shelterId: Id<"shelters">): Promise<boolean> {
  if (user.role === "Admin") return true;
  if (user.role !== "ShelterStaff") return false;
  const assignment = await ctx.db
    .query("staffAssignments")
    .withIndex("by_userId_shelterId", (q) => q.eq("userId", user._id).eq("shelterId", shelterId))
    .first();
  return !!assignment && assignment.isActive;
}

/** Shelter ids a staff member is actively assigned to (empty for non-staff). */
export async function assignedShelterIds(ctx: Ctx, user: Doc<"users">): Promise<Set<Id<"shelters">>> {
  const ids = new Set<Id<"shelters">>();
  if (user.role !== "ShelterStaff") return ids;
  const assignments = await ctx.db
    .query("staffAssignments")
    .withIndex("by_userId", (q) => q.eq("userId", user._id))
    .collect();
  for (const a of assignments) if (a.isActive) ids.add(a.shelterId);
  return ids;
}

/** The applicant, staff of the animal's shelter, or an Admin may see an application. */
export async function canAccessApplication(ctx: Ctx, user: Doc<"users">, application: Doc<"applications">): Promise<boolean> {
  if (application.applicantId === user._id) return true;
  if (user.role === "Admin") return true;
  if (user.role !== "ShelterStaff") return false;
  const animal = await ctx.db.get(application.animalId);
  if (!animal) return false;
  return await canManageShelter(ctx, user, animal.shelterId);
}
