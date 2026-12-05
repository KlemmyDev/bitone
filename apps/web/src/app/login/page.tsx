import { Suspense } from "react";
import { AuthShell } from "@/components/auth/AuthShell";
import { LoginForm } from "@/components/auth/LoginForm";

export const metadata = { title: "Sign in · BitOne" };

export default function LoginPage() {
  return (
    <AuthShell title="Sign in" subtitle="Use a passkey on this device, or your backup password.">
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
