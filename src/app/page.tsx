import { CrmDashboard } from "@/components/CrmDashboard";
import { getDashboardData } from "@/lib/crm-service";

export const revalidate = 60;

export default async function HomePage() {
  let initialData = null;
  try {
    initialData = await getDashboardData();
  } catch (error) {
    console.error("SSG initial dashboard load failed:", error);
  }

  return <CrmDashboard initialData={initialData} />;
}
