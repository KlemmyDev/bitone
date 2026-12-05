import { AuthShell } from "@/components/auth/AuthShell";
import { FirstVaultForm } from "@/components/FirstVaultForm";

export const metadata = { title: "Your first vault · BitOne" };

export default function WelcomePage() {
  return (
    <AuthShell
      title="Create your first vault"
      subtitle="A vault groups the hardware wallets and exchange accounts you want to watch together, like a family's savings or a business treasury. You can add more later."
    >
      <FirstVaultForm />
    </AuthShell>
  );
}
