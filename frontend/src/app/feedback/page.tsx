import { getTranslations } from "next-intl/server";
import { MyFeedback } from "./my-feedback";

export async function generateMetadata() {
  const t = await getTranslations("feedback.mine");
  return { title: t("title") };
}

export default function MyFeedbackPage() {
  return <MyFeedback />;
}
