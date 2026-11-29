import { query, mutation, internalMutation } from "./_generated/server";
import { v } from "convex/values";
import { getActiveUser, isStaffOrAdmin } from "./authHelpers";

// Creates the signed-in user's own record on first sign-in. Identity comes from
// the verified session, never the browser, and everyone starts as an Adopter
// (self sign-up is the product: adopters browse and apply). Staff and Admin
// roles are only granted by an Admin.
export const createFromClerk = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .first();
    if (existing) return existing._id;

    return await ctx.db.insert("users", {
      clerkId: identity.subject,
      name: identity.name ?? identity.givenName ?? "User",
      email: identity.email ?? "",
      avatarUrl: identity.pictureUrl,
      role: "Adopter",
      isActive: true,
      lastLoginAt: Date.now(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  },
});

export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;

    // Returned even when deactivated, so the app can say so.
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .first();

    return user;
  },
});

export const getById = query({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const currentUser = await getActiveUser(ctx);
    if (!currentUser) return null;
    // Profiles hold contact details: yourself, or staff/Admins
    if (args.userId !== currentUser._id && !isStaffOrAdmin(currentUser)) return null;

    return await ctx.db.get(args.userId);
  },
});

export const list = query({
  args: {
    role: v.optional(v.union(v.literal("Admin"), v.literal("ShelterStaff"), v.literal("Adopter"))),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return [];

    const currentUser = await getActiveUser(ctx);
    if (!currentUser || currentUser.role !== "Admin") {
      return [];
    }

    if (args.role) {
      return await ctx.db
        .query("users")
        .withIndex("by_role", (q) => q.eq("role", args.role!))
        .collect();
    }

    return await ctx.db.query("users").order("desc").collect();
  },
});

export const update = mutation({
  args: {
    userId: v.id("users"),
    name: v.optional(v.string()),
    phone: v.optional(v.string()),
    avatarUrl: v.optional(v.string()),
    bio: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const currentUser = await getActiveUser(ctx);
    if (!currentUser) throw new Error("Not authenticated");

    const targetUser = await ctx.db.get(args.userId);
    if (!targetUser) throw new Error("User not found");

    if (currentUser._id !== args.userId && currentUser.role !== "Admin") {
      throw new Error("Forbidden: Can only update own profile");
    }

    const { userId, ...fields } = args;
    const updates: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(fields)) {
      if (val !== undefined) updates[key] = val;
    }
    updates.updatedAt = Date.now();

    await ctx.db.patch(args.userId, updates);

    await ctx.db.insert("auditLogs", {
      userId: currentUser._id,
      action: "Update",
      entityType: "users",
      entityId: args.userId,
      details: `Updated user fields: ${Object.keys(updates).join(", ")}`,
      createdAt: Date.now(),
    });
  },
});


export const remove = mutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not authenticated");

    const currentUser = await getActiveUser(ctx);
    if (!currentUser || currentUser.role !== "Admin") {
      throw new Error("Forbidden: Admin access required");
    }
    if (args.userId === currentUser._id) throw new Error("You can't deactivate yourself");

    const targetUser = await ctx.db.get(args.userId);
    if (!targetUser) throw new Error("User not found");

    await ctx.db.patch(args.userId, { isActive: false, updatedAt: Date.now() });

    await ctx.db.insert("auditLogs", {
      userId: currentUser._id,
      action: "Delete",
      entityType: "users",
      entityId: args.userId,
      details: "User deactivated",
      createdAt: Date.now(),
    });
  },
});

// Admin only: change someone's role or re-activate them. Not for yourself.
export const setRoleAndStatus = mutation({
  args: {
    userId: v.id("users"),
    role: v.optional(v.union(v.literal("Admin"), v.literal("ShelterStaff"), v.literal("Adopter"))),
    isActive: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const currentUser = await getActiveUser(ctx);
    if (!currentUser || currentUser.role !== "Admin") {
      throw new Error("Forbidden: Admin access required");
    }
    if (args.userId === currentUser._id) throw new Error("You can't change your own role or status");
    const targetUser = await ctx.db.get(args.userId);
    if (!targetUser) throw new Error("User not found");

    const updates: { role?: "Admin" | "ShelterStaff" | "Adopter"; isActive?: boolean; updatedAt: number } = { updatedAt: Date.now() };
    if (args.role !== undefined) updates.role = args.role;
    if (args.isActive !== undefined) updates.isActive = args.isActive;
    await ctx.db.patch(args.userId, updates);

    await ctx.db.insert("auditLogs", {
      userId: currentUser._id,
      action: "Update",
      entityType: "users",
      entityId: args.userId,
      details: `Admin set ${args.role !== undefined ? `role=${args.role} ` : ""}${args.isActive !== undefined ? `active=${args.isActive}` : ""}`.trim(),
      createdAt: Date.now(),
    });
  },
});

// Bootstrap the first Admin in a fresh deployment. Not callable from the
// browser; run it from the Convex CLI after that person has signed in once:
//   npx convex run users:activateAdmin '{"email":"admin@example.org"}' --prod
export const activateAdmin = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, args) => {
    const matches = (await ctx.db.query("users").take(1000)).filter(
      (u) => u.email.toLowerCase() === args.email.toLowerCase()
    );
    if (matches.length !== 1) {
      throw new Error(`Expected one user with that email, found ${matches.length}`);
    }
    await ctx.db.patch(matches[0]._id, { role: "Admin", isActive: true, updatedAt: Date.now() });
    return matches[0]._id;
  },
});
