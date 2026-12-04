import { useQuery } from "@tanstack/react-query";
import { Loader, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { getHtmlPage } from "../html-page-service";
import { HtmlFrame } from "./html-frame";

interface HtmlPageViewProps {
  pageId: string;
  title: string;
}

export function HtmlPageView({ pageId, title }: HtmlPageViewProps) {
  const { t } = useTranslation();
  const { data, isPending, error } = useQuery({
    queryKey: ["html-page", pageId],
    queryFn: () => getHtmlPage(pageId),
  });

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
