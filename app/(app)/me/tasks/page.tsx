import { MyTasksClient } from "@/components/MyTasksClient";

export default async function MyTasksPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const params = await searchParams;
  return <MyTasksClient initialTab={params.tab ?? "published"} />;
}
