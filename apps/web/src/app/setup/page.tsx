import { AuthShell } from "@/components/auth/AuthShell";
import { SetupForm } from "@/components/auth/SetupForm";

export const metadata = { title: "Set up · BitOne" };

export default function SetupPage() {
  return (
    <AuthShell title="Set up BitOne" subtitle="Create the household account. You'll need the one-time code from the server log.">
      <SetupForm />
    </AuthShell>
  );
}
