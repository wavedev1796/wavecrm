import type { UserRole } from "@wave/shared";
import { logout } from "@/features/auth/actions";
import { AppShell } from "@/components/layout/app-shell";
import { authenticatedApi } from "@/lib/authenticated-api";
import { currentUser } from "@/lib/server-data";

type CurrentUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
};

export default async function DashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = (await currentUser()) as CurrentUser | null;
  const [sales, forecastResponse] = user
    ? await Promise.all([authenticatedApi("/analytics/goals"), authenticatedApi("/analytics/forecast")])
    : [null, null];
  const salesData = sales?.ok
    ? ((await sales.json()) as {
        rows?: {
          userId: string;
          goalAmount: string | null;
          wonSubtotal: string;
          progressPercent: number | null;
        }[];
      })
    : null;
  const forecastData = forecastResponse?.ok
    ? ((await forecastResponse.json()) as { weightedForecast?: string })
    : null;
  const goalAmount =
    salesData?.rows?.reduce(
      (sum, row) => sum + Number(row.goalAmount ?? 0),
      0,
    ) ?? 0;
  const wonAmount =
    salesData?.rows?.reduce((sum, row) => sum + Number(row.wonSubtotal), 0) ??
    0;
  const salesSummary = user
    ? {
        goal: goalAmount > 0 ? goalAmount.toFixed(2) : null,
        won: wonAmount.toFixed(2),
        progress:
          goalAmount > 0
            ? Number(((wonAmount / goalAmount) * 100).toFixed(2))
            : null,
        forecast: forecastData?.weightedForecast ?? null,
      }
    : undefined;
  return (
    <AppShell user={user} logoutAction={logout} salesSummary={salesSummary}>
      {children}
    </AppShell>
  );
}
