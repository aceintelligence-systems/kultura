"use client";

import React, { useState, useEffect } from "react";
import type { User, ApiKey, UserUsage } from "@/types/auth";
import {
  fetchApiKeysApi,
  createApiKeyApi,
  revokeApiKeyApi,
  updateUserProfileApi,
  fetchMyUsageApi,
} from "@/lib/api";

export function useUserSettings(currentUser: User | null, onUserUpdated?: (updated: User) => void) {
  const [bio, setBio] = useState(currentUser?.bio || "");
  const [designation, setDesignation] = useState(currentUser?.designation || "");
  const [avatarUrl, setAvatarUrl] = useState(currentUser?.avatar_url || "");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSuccessMsg, setProfileSuccessMsg] = useState("");

  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [newKeyName, setNewKeyName] = useState("");
  const [newKeyBudget, setNewKeyBudget] = useState("");
  const [createdRawKey, setCreatedRawKey] = useState<string | null>(null);
  const [creatingKey, setCreatingKey] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [usage, setUsage] = useState<UserUsage | null>(null);
  const [loadingUsage, setLoadingUsage] = useState(false);

  useEffect(() => {
    if (currentUser) {
      setBio(currentUser.bio || "");
      setDesignation(currentUser.designation || "");
      setAvatarUrl(currentUser.avatar_url || "");
    }
  }, [currentUser]);

  const loadApiKeys = async () => {
    try {
      setApiKeys(await fetchApiKeysApi());
    } catch (err) {
      console.warn("Failed to load API keys:", err);
    }
  };

  const loadUsage = async () => {
    setLoadingUsage(true);
    try {
      setUsage(await fetchMyUsageApi());
    } catch (err) {
      console.warn("Failed to load usage:", err);
    } finally {
      setLoadingUsage(false);
    }
  };

  useEffect(() => {
    loadApiKeys();
    loadUsage();
  }, []);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSuccessMsg("");
    try {
      const updated = await updateUserProfileApi({
        bio: bio.trim() || null,
        designation: designation.trim() || null,
        avatar_url: avatarUrl.trim() || null,
      });
      onUserUpdated?.(updated);
      setProfileSuccessMsg("Profile updated successfully!");
      setTimeout(() => setProfileSuccessMsg(""), 3500);
    } catch (err: unknown) {
      alert(`Error updating profile: ${err instanceof Error ? err.message : "Unknown error"}`);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKeyName.trim()) return;
    setCreatingKey(true);
    try {
      const parsedBudget = parseFloat(newKeyBudget);
      const budget = !Number.isNaN(parsedBudget) && parsedBudget > 0 ? parsedBudget : null;
      const res = await createApiKeyApi(newKeyName.trim(), budget);
      setCreatedRawKey(res.raw_key);
      setNewKeyName("");
      setNewKeyBudget("");
      setApiKeys((prev) => [res.api_key, ...prev]);
      loadUsage();
    } catch (err: unknown) {
      alert(`Failed to create API key: ${err instanceof Error ? err.message : "Unknown error"}`);
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeApiKey = async (keyId: string) => {
    if (!confirm("Are you sure you want to revoke this API key? Applications using it will lose access immediately.")) return;
    try {
      await revokeApiKeyApi(keyId);
      setApiKeys((prev) => prev.filter((k) => k.id !== keyId));
      loadUsage();
    } catch (err: unknown) {
      alert(`Failed to revoke key: ${err instanceof Error ? err.message : "Unknown error"}`);
    }
  };

  const handleCopy = (text: string, isSnippet = false) => {
    if (!navigator.clipboard?.writeText) return;
    navigator.clipboard
      .writeText(text)
      .then(() => {
        if (isSnippet) {
          setCopiedSnippet(true);
          setTimeout(() => setCopiedSnippet(false), 2000);
        } else {
          setCopiedKey(true);
          setTimeout(() => setCopiedKey(false), 2000);
        }
      })
      .catch(() => {});
  };

  return {
    bio, setBio, designation, setDesignation, avatarUrl, setAvatarUrl,
    savingProfile, profileSuccessMsg, handleSaveProfile,
    apiKeys, newKeyName, setNewKeyName, newKeyBudget, setNewKeyBudget,
    createdRawKey, setCreatedRawKey, creatingKey, handleCreateApiKey, handleRevokeApiKey,
    copiedKey, copiedSnippet, handleCopy, usage, loadingUsage, loadUsage,
  };
}
