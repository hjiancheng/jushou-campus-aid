import { PublishClient } from "@/components/PublishClient";

export default async function NewTaskPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const params = await searchParams;
  return <PublishClient editId={params.edit ?? null} />;
}
