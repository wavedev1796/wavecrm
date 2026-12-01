import { ClipboardList, Mail, MessageCircle, Phone, Video } from "lucide-react";
import type { ActivityType } from "@wave/shared";

export function ActivityTypeIcon({ type }: { type: ActivityType }) {
  const Icon = type === "CALL" ? Phone : type === "EMAIL" ? Mail : type === "MEETING" ? Video : type === "WHATSAPP" ? MessageCircle : ClipboardList;
  return <Icon aria-hidden className="activity-kind-icon" />;
}
