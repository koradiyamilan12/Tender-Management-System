"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, UserCheck, UserX } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import {
  AccessDeniedState,
  Button,
  ErrorState,
  PageHeader,
  Panel,
  StatusBadge,
} from "@/components/common";
import { TableRowsSkeleton } from "@/components/loading/Skeletons";
import { RhfInput, RhfSelect } from "@/components/forms/RhfFields";
import { useModuleRecords } from "@/hooks/useDbQueries";
import { apiGet, apiPatch, apiPost } from "@/lib/api/client";
import { useAppStore } from "@/store/useAppStore";
import type { Role, Supervisor } from "@/types/domain";
import { dateTime } from "@/utils/format";

interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  supervisorId: string | null;
  isDemo: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

const createSchema = z.object({
  name: z.string().trim().min(2, "Name is required"),
  email: z.string().trim().email("Valid email required"),
  password: z
    .string()
    .min(8, "At least 8 characters")
    .regex(/[A-Za-z]/, "Must include a letter")
    .regex(/\d/, "Must include a number"),
  role: z.enum(["Administrator", "Supervisor", "Viewer"]),
  supervisorId: z.string().optional(),
});

type CreateValues = z.infer<typeof createSchema>;

export function UsersManagementView() {
  const currentUser = useAppStore((s) => s.user);
  const { data: supervisors } = useModuleRecords<Supervisor>("supervisors");
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  const methods = useForm<CreateValues>({
    resolver: zodResolver(createSchema),
    defaultValues: { name: "", email: "", password: "", role: "Supervisor", supervisorId: "" },
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiGet<{ items: ManagedUser[] }>("/api/users");
      setUsers(res.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load user accounts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentUser?.role === "Administrator") {
      void load();
    } else {
      setLoading(false);
    }
  }, [currentUser?.role, load]);

  if (currentUser?.role !== "Administrator") {
    return (
      <>
        <PageHeader title="Users & Roles" description="Administrator access required." />
        <Panel>
          <AccessDeniedState
            title="Administrators only"
            message="Only administrators can view or manage user accounts and roles."
          />
        </Panel>
      </>
    );
  }

  const handleCreate = async (values: CreateValues) => {
    try {
      await apiPost("/api/users", {
        ...values,
        supervisorId: values.supervisorId || null,
      });
      toast.success("User account created.");
      methods.reset();
      setCreateOpen(false);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create user.");
    }
  };

  const toggleActive = async (u: ManagedUser) => {
    try {
      await apiPatch(`/api/users/${u.id}`, { isActive: !u.isActive });
      toast.success(u.isActive ? `${u.name} deactivated.` : `${u.name} reactivated.`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed.");
    }
  };

  const changeRole = async (u: ManagedUser, role: Role) => {
    try {
      await apiPatch(`/api/users/${u.id}`, { role });
      toast.success(`${u.name} role updated to ${role}.`);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Role update failed.");
    }
  };

  return (
    <>
      <PageHeader
        title="Users & Roles"
        description="Create accounts, assign roles, and activate or deactivate users."
        actions={
          <Button variant="primary" onClick={() => setCreateOpen(true)}>
            <Plus /> Add User
          </Button>
        }
      />

      {createOpen ? (
        <Panel
          title="Add User"
          subtitle="Create a sign-in account. Share the temporary password with the user securely."
        >
          <FormProvider {...methods}>
            <form onSubmit={methods.handleSubmit(handleCreate)} noValidate className="space-y-4">
              <div className="form-grid two">
                <RhfInput name="name" label="Full Name" required />
                <RhfInput name="email" label="Email Address" type="email" required />
                <RhfInput name="password" label="Temporary Password" type="password" required />
                <RhfSelect
                  name="role"
                  label="Role"
                  required
                  options={[
                    { value: "Administrator", label: "Administrator" },
                    { value: "Supervisor", label: "Supervisor" },
                    { value: "Viewer", label: "Viewer" },
                  ]}
                />
                <RhfSelect
                  name="supervisorId"
                  label="Linked Supervisor (optional)"
                  options={supervisors.map((s) => ({
                    value: s.id,
                    label: `${s.supervisorId} — ${s.name}`,
                  }))}
                />
              </div>
              <div className="form-actions">
                <Button type="button" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="primary" loading={methods.formState.isSubmitting}>
                  Create Account
                </Button>
              </div>
            </form>
          </FormProvider>
        </Panel>
      ) : (
      <Panel
        title="User Accounts"
        subtitle={`${users.length} account${users.length === 1 ? "" : "s"} in this organization`}
      >
        {error && (
          <div className="mb-4 rounded-[12px] border border-[var(--border)] bg-[var(--card)]">
            <ErrorState title="Could not load user accounts" message={error} onRetry={() => void load()} />
          </div>
        )}
        {loading && users.length === 0 ? (
          <TableRowsSkeleton rows={5} cols={5} />
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name &amp; Email</th>
                  <th>Role</th>
                  <th>Status</th>
                  <th>Last Sign-In</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <strong className="block">{u.name}</strong>
                      <span className="small muted font-mono">{u.email}</span>
                    </td>
                    <td>
                      <select
                        className="select"
                        style={{ minHeight: 36, width: 165 }}
                        aria-label={`Role for ${u.name}`}
                        value={u.role}
                        disabled={u.id === currentUser.id}
                        onChange={(e) => void changeRole(u, e.target.value as Role)}
                      >
                        <option value="Administrator">Administrator</option>
                        <option value="Supervisor">Supervisor</option>
                        <option value="Viewer">Viewer</option>
                      </select>
                    </td>
                    <td>
                      <StatusBadge status={u.isActive ? "Active" : "Inactive"} />
                      {u.isDemo && <span className="badge draft ml-1.5">Demo</span>}
                    </td>
                    <td>{u.lastLoginAt ? dateTime(u.lastLoginAt) : "Never"}</td>
                    <td>
                      <Button
                        className="sm"
                        variant={u.isActive ? "secondary" : "primary"}
                        disabled={u.id === currentUser.id}
                        onClick={() => void toggleActive(u)}
                      >
                        {u.isActive ? (
                          <>
                            <UserX size={16} /> Deactivate
                          </>
                        ) : (
                          <>
                            <UserCheck size={16} /> Reactivate
                          </>
                        )}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      )}

      <Panel title="What Each Role Can Do" className="mt-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-[15.5px]">
          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface-elevated)] p-5">
            <strong className="block text-[16px] text-[var(--foreground)]">Administrator</strong>
            <p className="muted m-0 mt-1.5 leading-relaxed">
              Full access: manage all records, approve workflow stages, verify payments, view activity history, create backups, and manage users.
            </p>
          </div>
          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface-elevated)] p-5">
            <strong className="block text-[16px] text-[var(--foreground)]">Supervisor</strong>
            <p className="muted m-0 mt-1.5 leading-relaxed">
              View tenders, submit daily site reports, update assigned work orders and completions, and upload site documents. Cannot approve stages or delete records.
            </p>
          </div>
          <div className="rounded-[12px] border border-[var(--border)] bg-[var(--surface-elevated)] p-5">
            <strong className="block text-[16px] text-[var(--foreground)]">Viewer</strong>
            <p className="muted m-0 mt-1.5 leading-relaxed">
              Read-only access to tenders, reports, the calendar, payments, and documents. Cannot create or change anything.
            </p>
          </div>
        </div>
      </Panel>

    </>
  );
}
