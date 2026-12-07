"use client";

import React from "react";
import type { User } from "@/types/auth";

interface SettingsProfileTabProps {
  currentUser: User | null;
  avatarUrl: string;
  onChangeAvatarUrl: (value: string) => void;
  designation: string;
  onChangeDesignation: (value: string) => void;
  bio: string;
  onChangeBio: (value: string) => void;
  savingProfile: boolean;
  profileSuccessMsg: string;
  onSubmit: (e: React.FormEvent) => void;
}

export function SettingsProfileTab({
  currentUser,
  avatarUrl,
  onChangeAvatarUrl,
  designation,
  onChangeDesignation,
  bio,
  onChangeBio,
  savingProfile,
  profileSuccessMsg,
  onSubmit,
}: SettingsProfileTabProps) {
  return (
    <div className="p-6 rounded-xl border bg-[var(--bg-surface)] border-[var(--border-subtle)] space-y-6">
      <div>
        <h2 className="editorial-display text-2xl">Public Profile &amp; Designation</h2>
        <p className="text-xs text-[var(--text-muted)] mt-1">
          Customize how your account appears in team threads and system logs
        </p>
      </div>

      {profileSuccessMsg && (
        <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-500 text-xs">
          {profileSuccessMsg}
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-4 max-w-xl">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-full overflow-hidden border border-[var(--border-strong)] bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] flex-shrink-0">
            {avatarUrl ? (
              <img
                src={avatarUrl}
                alt="Avatar"
                className="w-full h-full object-cover"
                onError={() => onChangeAvatarUrl("")}
              />
            ) : (
              <span className="text-lg font-mono font-medium uppercase">
                {currentUser?.username?.charAt(0) || "U"}
              </span>
            )}
          </div>
          <div className="flex-1">
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Avatar Image URL
            </label>
            <input
              type="url"
              value={avatarUrl}
              onChange={(e) => onChangeAvatarUrl(e.target.value)}
              placeholder="https://images.unsplash.com/photo-..."
              className="w-full text-xs px-3 py-2 rounded-lg border bg-[var(--bg-canvas)] border-[var(--border-strong)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-warm)]"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Username</label>
            <input
              type="text"
              disabled
              value={currentUser?.username || ""}
              className="w-full text-xs px-3 py-2 rounded-lg border bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] cursor-not-allowed"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">Email</label>
            <input
              type="email"
              disabled
              value={currentUser?.email || ""}
              className="w-full text-xs px-3 py-2 rounded-lg border bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-muted)] cursor-not-allowed"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
            Professional Designation / Role
          </label>
          <input
            type="text"
            value={designation}
            onChange={(e) => onChangeDesignation(e.target.value)}
            placeholder="e.g. Senior AI Engineer, Research Scientist"
            className="w-full text-xs px-3 py-2 rounded-lg border bg-[var(--bg-canvas)] border-[var(--border-strong)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-warm)]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
            Bio / Profile Description
          </label>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => onChangeBio(e.target.value)}
            placeholder="Write a brief bio about your work, preferred models, or research..."
            className="w-full text-xs px-3 py-2 rounded-lg border bg-[var(--bg-canvas)] border-[var(--border-strong)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-warm)]"
          />
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={savingProfile}
            className="px-4 py-2 rounded-lg bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] hover:opacity-90 text-xs font-medium transition disabled:opacity-50 cursor-pointer"
          >
            {savingProfile ? "Saving Profile..." : "Save Profile Changes"}
          </button>
        </div>
      </form>
    </div>
  );
}
