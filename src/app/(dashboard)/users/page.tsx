"use client";

export const dynamic = "force-dynamic";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";

export default function UsersPage() {
  const currentUser = useQuery(api.users.getCurrentUser);
  const users = useQuery(api.users.list, {});
  const setRoleAndStatus = useMutation(api.users.setRoleAndStatus);
  const [error, setError] = useState<string | null>(null);

  const change = async (
    userId: Id<"users">,
    updates: { role?: "Admin" | "ShelterStaff" | "Adopter"; isActive?: boolean }
  ) => {
    setError(null);
    try {
      await setRoleAndStatus({ userId, ...updates });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update user");
    }
  };

  if (currentUser === undefined || users === undefined) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!currentUser || currentUser.role !== "Admin") {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">Access denied. Admin only.</p>
      </div>
    );
  }

  const roleColor = (role: string) => {
    switch (role) {
      case "Admin": return "destructive";
      case "ShelterStaff": return "default";
      case "Adopter": return "secondary";
      default: return "outline";
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Users</h1>
        <p className="text-muted-foreground">
          Anyone who signs up is an Adopter. Give shelter staff the ShelterStaff role here (and assign them to a shelter).
        </p>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Joined</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {(users ?? []).map((user: any) => (
            <TableRow key={user._id}>
              <TableCell className="font-medium">{user.name}</TableCell>
              <TableCell>{user.email}</TableCell>
              <TableCell>
                {user._id === currentUser._id ? (
                  <Badge variant={roleColor(user.role) as any}>{user.role}</Badge>
                ) : (
                  <select
                    aria-label={`Role for ${user.name}`}
                    className="h-8 rounded-md border bg-background px-2 text-sm"
                    value={user.role}
                    onChange={(e) => change(user._id, { role: e.target.value as "Admin" | "ShelterStaff" | "Adopter" })}
                  >
                    <option value="Adopter">Adopter</option>
                    <option value="ShelterStaff">ShelterStaff</option>
                    <option value="Admin">Admin</option>
                  </select>
                )}
              </TableCell>
              <TableCell>
                <div className="flex items-center gap-2">
                  <Badge variant={user.isActive ? "default" : "secondary"}>
                    {user.isActive ? "Active" : "Inactive"}
                  </Badge>
                  {user._id !== currentUser._id && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => change(user._id, { isActive: !user.isActive })}
                    >
                      {user.isActive ? "Deactivate" : "Activate"}
                    </Button>
                  )}
                </div>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {new Date(user.createdAt).toLocaleDateString()}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
