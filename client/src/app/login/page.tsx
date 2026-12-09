"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import { LoginShowcase } from "@/components/login/login-showcase";
import { LoginForm } from "@/components/login/login-form";

export default function LoginPage() {
  const router = useRouter();
  const { isAuthenticated, loading } = useAuth();

  useEffect(() => {
    if (!loading && isAuthenticated) {
      router.replace("/");
    }
  }, [loading, isAuthenticated, router]);

  return (
    <main className="h-svh w-full overflow-hidden bg-[#F7F7F5] p-3 lg:p-4">
      <div className="h-full w-full overflow-hidden rounded-2xl bg-white grid grid-cols-1 lg:grid-cols-2 border border-black/[0.04]">
        <LoginShowcase />
        <LoginForm />
      </div>
    </main>
  );
}
