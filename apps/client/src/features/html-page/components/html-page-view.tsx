import { Loader, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useHtmlPageQuery } from "../hooks/use-html-page-query";
import { HtmlFrame } from "./html-frame";

interface HtmlPageViewProps {
  pageId: string;
  title: string;
}

export function HtmlPageView({ pageId, title }: HtmlPageViewProps) {
  const { t } = useTranslation();
  const { data, isPending, error } = useHtmlPageQuery(pageId);

  if (isPending) return <Loader size="sm" m="md" />;
  if (error || !data) {
    return (
      <Text c="dimmed" m="md">
        {t("Failed to load page. An error occurred.")}
      </Text>
    );
  }

  return <HtmlFrame html={data.html} title={title} />;
}
