import { useQuery } from "@tanstack/react-query";
import { getHtmlPage } from "../html-page-service";

/** Stored HTML and lock state of an HTML page; pass undefined for other pages. */
export function useHtmlPageQuery(pageId: string | undefined) {
  return useQuery({
    queryKey: ["html-page", pageId],
    queryFn: () => getHtmlPage(pageId),
    enabled: !!pageId,
  });
}
