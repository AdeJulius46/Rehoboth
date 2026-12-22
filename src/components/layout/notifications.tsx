import { Bell } from "lucide-react";

import { NotificationsMenu } from "@/components/layout/notifications-menu";
import { getNotifications } from "@/features/notifications/queries";

/** Fetches and renders the bell. Rendered inside <Suspense> so the page doesn't wait for it. */
export async function Notifications() {
  return <NotificationsMenu notifications={await getNotifications()} />;
}

/** Shown in the bell's place for the moment before its data arrives. */
export function NotificationsPlaceholder() {
  return (
    <span
      aria-hidden
      className="relative flex size-9 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground opacity-60"
    >
      <Bell className="size-4.5" />
    </span>
  );
}
