import { getTranslations } from "next-intl/server";
import { ManageCosts } from "./manage-costs";

export async function generateMetadata() {
  const t = await getTranslations("costs");
  return { title: t("title") };
}

export default function ManageCostsPage() {
  return <ManageCosts />;
}
