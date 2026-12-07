"use client";

import { useAuth } from "@/context/auth-context";
import { Users, UserPlus, ShieldAlert, Search, ArrowLeft } from "lucide-react";
import { useUsersManagement } from "@/hooks/use-users-management";
import { UsersTable } from "./users-table";
import { CreateUserModal, ResetPasswordModal } from "./users-modals";

export function UsersManagementView({ onClose }: { onClose: () => void }) {
  const { user: currentUser, isAdmin, openAuthModal } = useAuth();
  const state = useUsersManagement(isAdmin, currentUser?.id);

  return (
    <div className="flex-1 flex flex-col h-full bg-[var(--bg-canvas)] text-[var(--text-primary)] overflow-y-auto">
      <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-shell)]">
        <div className="flex items-center gap-3.5">
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
            title="Back to Chat"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="w-10 h-10 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent-warm)]">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <p className="editorial-eyebrow mb-0.5">Admin Area</p>
            <h1 className="editorial-display text-2xl">User Management &amp; Access Control</h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Create and manage isolated user accounts (UserID + Password). Each user’s queries and session history are strictly private.
            </p>
          </div>
        </div>

        {isAdmin && (
          <button
            onClick={() => state.setIsCreateOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-90 transition cursor-pointer"
          >
            <UserPlus className="w-4 h-4" /> Create New User
          </button>
        )}
      </div>

      {!isAdmin ? (
        <div className="m-6 p-8 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-center max-w-xl mx-auto space-y-4">
          <div className="w-12 h-12 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-strong)] text-[var(--accent-warm)] flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h2 className="editorial-display text-2xl">Administrator Privileges Required</h2>
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            You are currently browsing as a standard user or unauthenticated guest. Sign in with the system administrator credentials configured in your{" "}
            <code className="text-[var(--accent-warm)] bg-[var(--bg-elevated)] px-1 py-0.5 rounded">.env</code> (
            <code className="text-[var(--text-primary)]">ADMIN_ID</code> &amp;{" "}
            <code className="text-[var(--text-primary)]">ADMIN_PASS</code>) to create and manage accounts.
          </p>
          <button
            onClick={openAuthModal}
            className="px-5 py-2.5 rounded-lg text-xs font-medium bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-90 transition cursor-pointer"
          >
            Sign In as Admin
          </button>
        </div>
      ) : (
        <div className="p-6 max-w-6xl w-full mx-auto space-y-6">
          <div className="flex flex-col sm:flex-row gap-4 justify-between items-stretch sm:items-center">
            <div className="flex items-center gap-3">
              <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-4 py-2.5 rounded-lg flex items-center gap-3 text-xs">
                <span className="text-[var(--text-muted)]">Total Users:</span>
                <span className="font-mono font-medium text-[var(--text-primary)] text-sm">{state.users.length}</span>
              </div>
              <div className="bg-[var(--bg-surface)] border border-[var(--border-subtle)] px-4 py-2.5 rounded-lg flex items-center gap-3 text-xs">
                <span className="text-[var(--text-muted)]">Isolated Sessions:</span>
                <span className="font-mono font-medium text-emerald-500 text-sm">
                  {state.users.reduce((acc, u) => acc + (u.sessions_count || 0), 0)}
                </span>
              </div>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
              <input
                type="text"
                value={state.search}
                onChange={(e) => state.setSearch(e.target.value)}
                placeholder="Search user or email..."
                className="w-full bg-[var(--bg-surface)] border border-[var(--border-strong)] focus:border-[var(--accent-warm)] rounded-lg pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition"
              />
            </div>
          </div>

          <UsersTable
            users={state.filteredUsers}
            loading={state.loading}
            currentUserId={currentUser?.id}
            onResetPassword={(u) => {
              state.setResetTargetUser(u);
              state.setNewPassword("");
            }}
            onDeleteUser={state.handleDeleteUser}
          />
        </div>
      )}

      <CreateUserModal
        isOpen={state.isCreateOpen}
        onClose={() => state.setIsCreateOpen(false)}
        formData={state.formData}
        onChangeForm={state.setFormData}
        showPassword={state.showPassword}
        onTogglePassword={() => state.setShowPassword((p) => !p)}
        formError={state.formError}
        formSuccess={state.formSuccess}
        isSubmitting={state.isSubmitting}
        onSubmit={state.handleCreateUser}
      />

      <ResetPasswordModal
        user={state.resetTargetUser}
        newPassword={state.newPassword}
        onChangePassword={state.setNewPassword}
        onClose={() => state.setResetTargetUser(null)}
        onSubmit={state.handleResetPassword}
      />
    </div>
  );
}
