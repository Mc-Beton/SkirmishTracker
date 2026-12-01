import { getTranslations } from "next-intl/server";
import { ManageFeedback } from "./manage-feedback";

export async function generateMetadata() {
  const t = await getTranslations("feedback.admin");
  return { title: t("title") };
}

export default function ManageFeedbackPage() {
  return <ManageFeedback />;
}
