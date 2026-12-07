"use client";

import React, { useState, useEffect, useCallback } from "react";
import { fetchUsersApi, createUserApi, deleteUserApi, updateUserPasswordApi } from "@/lib/api";
import type { User, CreateUserPayload } from "@/types/auth";

export function useUsersManagement(isAdmin: boolean, currentUserId?: string) {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [resetTargetUser, setResetTargetUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [formData, setFormData] = useState<CreateUserPayload>({
    username: "",
    email: "",
    password: "",
    role: "user",
  });
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadUsers = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setUsers(await fetchUsersApi());
    } catch (err) {
      console.error("Failed to load users:", err);
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    if (!formData.username.trim() || !formData.password.trim()) {
      setFormError("UserID/Username and Password are required.");
      return;
    }
    setIsSubmitting(true);
    setFormError(null);
    setFormSuccess(null);
    try {
      const payload: CreateUserPayload = {
        username: formData.username.trim(),
        email: formData.email.trim() || `${formData.username.trim().toLowerCase()}@kultura.local`,
        password: formData.password,
        role: formData.role,
      };
      const created = await createUserApi(payload);
      setFormSuccess(`User '${created.username}' created successfully!`);
      setFormData({ username: "", email: "", password: "", role: "user" });
      loadUsers();
      setTimeout(() => {
        setIsCreateOpen(false);
        setFormSuccess(null);
      }, 1000);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Failed to create user.");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleDeleteUser(userToDelete: User) {
    if (userToDelete.id === currentUserId) {
      alert("You cannot delete your own logged-in account.");
      return;
    }
    const confirmed = window.confirm(
      `Are you sure you want to delete user '${userToDelete.username}'? All their private chat sessions and query data will be permanently wiped.`
    );
    if (!confirmed) return;
    try {
      await deleteUserApi(userToDelete.id);
      setUsers((prev) => prev.filter((u) => u.id !== userToDelete.id));
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to delete user");
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTargetUser || !newPassword.trim()) return;
    try {
      await updateUserPasswordApi(resetTargetUser.id, newPassword.trim());
      alert(`Password for user '${resetTargetUser.username}' updated successfully.`);
      setResetTargetUser(null);
      setNewPassword("");
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Failed to update password");
    }
  }

  const filteredUsers = users.filter(
    (u) =>
      u.username.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase())
  );

  return {
    users, filteredUsers, loading, search, setSearch,
    isCreateOpen, setIsCreateOpen, resetTargetUser, setResetTargetUser,
    newPassword, setNewPassword, showPassword, setShowPassword,
    formData, setFormData, formError, formSuccess, isSubmitting,
    handleCreateUser, handleDeleteUser, handleResetPassword,
  };
}
