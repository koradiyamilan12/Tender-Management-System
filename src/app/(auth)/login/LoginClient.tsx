"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  EyeOff,
  HardHat,
  LockKeyhole,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FormProvider, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/common/button";
import { Checkbox } from "@/components/common/checkbox";
import { apiPost, ApiClientError } from "@/lib/api/client";
import { useAppStore, type SessionUser } from "@/store/useAppStore";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address"),
  password: z.string().min(1, "Password is required"),
  remember: z.boolean(),
});

type LoginValues = z.infer<typeof loginSchema>;

function getLoginDestination(): string {
  if (typeof window === "undefined") return "/dashboard";
  const raw = new URLSearchParams(window.location.search).get("from") || "/dashboard";
  return raw.startsWith("/") && !raw.startsWith("//") ? raw : "/dashboard";
}

export function LoginClient() {
  const router = useRouter();
  const hydrated = useAppStore((s) => s.hydrated);
  const user = useAppStore((s) => s.user);
  const demoMode = useAppStore((s) => s.demoMode);
  const setSessionUser = useAppStore((s) => s.setSessionUser);
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (hydrated && user) {
      router.replace(getLoginDestination());
    }
  }, [hydrated, user, router]);

  const methods = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
      remember: true,
    },
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = methods;

  const onSubmit = async (values: LoginValues) => {
    setServerError(null);
    try {
      const res = await apiPost<{
        user: SessionUser;
        csrfToken: string;
        expiresAt: string;
      }>("/api/auth/login", values);
      setSessionUser(res.user, res.csrfToken);
      toast.success(`Welcome back, ${res.user.name}.`);
      router.replace(getLoginDestination());
    } catch (error) {
      const message =
        error instanceof ApiClientError
          ? error.message
          : "Unable to sign in right now. Please try again.";
      setServerError(message);
      toast.error(message);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[var(--background)] lg:grid-cols-[1.08fr_0.92fr]">
      {/* Left Enterprise Identity Panel — Neutral Black Vercel-Inspired */}
      <section className="hidden flex-col justify-between border-r border-[#262626] bg-[#0A0A0A] p-12 text-[#FAFAFA] lg:flex">
        <div className="flex items-center gap-3.5">
          <span className="flex h-11 w-11 items-center justify-center rounded-[11px] bg-[#2563EB] text-white">
            <Building2 size={24} />
          </span>
          <div className="leading-tight">
            <strong className="block text-[18px] font-bold tracking-tight text-[#FAFAFA]">
              TenderFlow
            </strong>
            <span className="block text-[14.5px] text-[#A3A3A3]">
              Government Tender &amp; Project Management
            </span>
          </div>
        </div>

        <div className="max-w-lg">
          <span className="inline-flex items-center rounded-full border border-[#2A2A2A] bg-[#171717] px-3.5 py-1.5 text-[14px] font-medium uppercase tracking-wider text-[#60A5FA]">
            Government Tender Management
          </span>
          <h1 className="mt-5 text-[38px] font-bold leading-[1.15] tracking-[-0.03em] text-[#FAFAFA]">
            Manage tenders from registration to completion.
          </h1>
          <p className="mt-4 text-[16.5px] leading-relaxed text-[#D4D4D4]">
            Register tenders, verify payments, approve each stage, issue work
            orders, and track daily site progress — all in one secure workspace.
          </p>
          <div className="mt-8 grid grid-cols-3 gap-3.5">
            <div className="raised-box raised-box-dark rounded-[12px] border border-[#2A2A2A] bg-[#111111] p-4">
              <ClipboardCheck size={24} className="text-[#60A5FA]" />
              <strong className="mt-2.5 block text-[15.5px] font-semibold text-[#FAFAFA]">
                9-Step Workflow
              </strong>
              <span className="mt-1 block text-[14px] text-[#A3A3A3]">
                Clear approval steps
              </span>
            </div>
            <div className="raised-box raised-box-dark rounded-[12px] border border-[#2A2A2A] bg-[#111111] p-4">
              <HardHat size={24} className="text-[#4ADE80]" />
              <strong className="mt-2.5 block text-[15.5px] font-semibold text-[#FAFAFA]">
                Site Tracking
              </strong>
              <span className="mt-1 block text-[14px] text-[#A3A3A3]">
                Daily progress reports
              </span>
            </div>
            <div className="raised-box raised-box-dark rounded-[12px] border border-[#2A2A2A] bg-[#111111] p-4">
              <CheckCircle2 size={24} className="text-[#C4B5FD]" />
              <strong className="mt-2.5 block text-[15.5px] font-semibold text-[#FAFAFA]">
                Secure Storage
              </strong>
              <span className="mt-1 block text-[14px] text-[#A3A3A3]">
                Your data stays private
              </span>
            </div>
          </div>
        </div>

        <p className="text-[14.5px] text-[#A3A3A3]">
          Authorized personnel only. Sign-ins and decisions are recorded in the activity history.
        </p>
      </section>

      {/* Right Sign-in Form */}
      <main className="flex items-center justify-center p-5 sm:p-10">
        <div className="raised-box w-full max-w-[460px] rounded-[20px] border border-[var(--border)] bg-[var(--card)] p-7 shadow-[var(--shadow-md)] sm:p-9">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <span className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[var(--primary)] text-white">
              <Building2 size={22} />
            </span>
            <div>
              <strong className="block text-[17px] font-bold">TenderFlow</strong>
              <span className="block text-[14px] text-[var(--muted-foreground)]">
                Tender &amp; Project Management
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[var(--primary-soft)] text-[var(--primary)]">
              <ShieldCheck size={22} />
            </span>
            <div>
              <h2 className="m-0 text-[24px] font-bold tracking-tight text-[var(--foreground)]">
                Sign in to TenderFlow
              </h2>
              <p className="m-0 mt-0.5 text-[16px] text-[var(--muted-foreground)]">
                Sign in with your work account
              </p>
            </div>
          </div>

          {serverError && (
            <div
              role="alert"
              className="raised-box raised-box-danger mt-5 rounded-[10px] border border-[var(--danger-border)] bg-[var(--danger-soft)] px-3.5 py-2.5 text-[15.5px] font-medium text-[var(--danger-fg)]"
            >
              {serverError}
            </div>
          )}

          <FormProvider {...methods}>
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-4">
              <div className="field">
                <label htmlFor="login-email">
                  Email address <span className="required">*</span>
                </label>
                <div className="relative">
                  <Mail
                    size={18}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]"
                    aria-hidden="true"
                  />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    placeholder="name@department.gov.in"
                    className="input with-leading-icon"
                    aria-invalid={Boolean(errors.email) || undefined}
                    {...register("email")}
                  />
                </div>
                {errors.email && (
                  <div className="field-error" role="alert">{errors.email.message}</div>
                )}
              </div>

              <div className="field">
                <label htmlFor="login-password">
                  Password <span className="required">*</span>
                </label>
                <div className="relative">
                  <LockKeyhole
                    size={18}
                    className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]"
                    aria-hidden="true"
                  />
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    className="input with-leading-icon with-trailing-icon"
                    aria-invalid={Boolean(errors.password) || undefined}
                    {...register("password")}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="compact-icon absolute right-1 top-1/2 -translate-y-1/2"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {errors.password && (
                  <div className="field-error" role="alert">{errors.password.message}</div>
                )}
              </div>

              <label className="remember">
                <Checkbox {...register("remember")} />
                Keep me signed in on this device (30 days)
              </label>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                loading={isSubmitting}
                loadingText="Signing in…"
                className="w-full"
              >
                Sign in
                <ArrowRight size={18} />
              </Button>
            </form>
          </FormProvider>

          {demoMode && (
            <div className="raised-box mt-6 rounded-[10px] border border-[var(--border)] bg-[var(--muted)] p-4 text-[14.5px] text-[var(--muted-foreground)]">
              <strong className="block text-[var(--foreground)]">Demo Mode Active</strong>
              <span className="mt-1 block">
                This is a demonstration environment. Use the demo account provided
                by your administrator. Demo accounts are disabled in production.
              </span>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
