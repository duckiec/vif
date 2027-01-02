import { buttonVariants, Card } from "@vif/ui/server";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { InviteForm } from "@/components/auth/invite-form";
import { apiRequest } from "@/lib/api";

interface InvitePreviewResponse {
  email: string | null;
  username: string | null;
  name: string;
  role: string;
  venueName: string | null;
  tenantName: string;
  expiresAt: string;
}

interface ProblemBody {
  code?: string;
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("inviteTitle") };
}

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const tAuth = await getTranslations("auth");
  const response = await apiRequest(`/v1/auth/invites/${encodeURIComponent(token)}`);

  if (response.ok) {
    const preview = (await response.json()) as InvitePreviewResponse;
    return <InviteForm token={token} preview={preview} />;
  }

  let code: string | undefined;
  try {
    code = ((await response.json()) as ProblemBody).code;
  } catch {
    code = undefined;
  }
  const used = code === "invite_used";
  const expired = code === "invite_expired";
  const title = used
    ? tAuth("inviteUsedTitle")
    : expired
      ? tAuth("inviteExpiredTitle")
      : tAuth("inviteInvalidTitle");
  const body = used
    ? tAuth("inviteUsedBody")
    : expired
      ? tAuth("inviteExpiredBody")
      : tAuth("inviteInvalidBody");

  return (
    <Card padding="lg" className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
      <p className="text-md text-ink-2">{body}</p>
      <Link href="/login" className={buttonVariants({ variant: "secondary", size: "lg" })}>
        {tAuth("inviteBackToLogin")}
      </Link>
    </Card>
  );
}
