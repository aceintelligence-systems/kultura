"use client";

import React from "react";
import { useAuthorization } from "@/context/authorization-context";
import { AppPermission } from "@/lib/permissions";
import { ShieldAlert } from "lucide-react";

interface PermissionGateProps {
  permission: AppPermission;
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

export function PermissionGate({ permission, children, fallback }: PermissionGateProps) {
  const { can } = useAuthorization();

  if (!can(permission)) {
    return fallback ? <>{fallback}</> : null;
  }

  return <>{children}</>;
}

export function AccessDeniedView({
  title = "Access Denied",
  message = "You do not have permission to view or manage this administrative resource.",
}: {
  title?: string;
  message?: string;
}) {
  return (
    <div
      role="alert"
      aria-live="polite"
      className="flex flex-col items-center justify-center min-h-[400px] p-8 text-center"
    >
      <div
        className="w-12 h-12 rounded-xl border flex items-center justify-center mb-4"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
          color: "var(--accent-warm)",
        }}
      >
        <ShieldAlert className="w-6 h-6" aria-hidden="true" />
      </div>
      <span className="editorial-eyebrow mb-2">Restricted Resource</span>
      <h3 className="editorial-display text-2xl mb-2">{title}</h3>
      <p className="editorial-lead text-[0.9375rem] max-w-md">{message}</p>
    </div>
  );
}
