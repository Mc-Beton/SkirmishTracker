import { TeamPageView } from "./team-page";

export default async function TeamPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <TeamPageView id={id} />;
}
