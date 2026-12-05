import Link from "next/link";
import { AuthShell } from "@/components/auth/AuthShell";

/** Only shown if the proxy couldn't decide where home is (the API is down). */
export default function Home() {
  return (
    <AuthShell title="BitOne" subtitle="Can't reach BitOne's API right now. Check it's running, then try again.">
      <Link href="/" className="cap text-btc hover:text-[#ffb357]">Try again →</Link>
    </AuthShell>
  );
}
