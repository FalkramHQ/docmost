import api from "@/lib/api-client";

export interface IHtmlPageContent {
  html: string;
  updatedAt: string;
  updatedById: string | null;
  lockedById: string | null;
  lockedAt: string | null;
}

export async function getHtmlPage(pageId: string): Promise<IHtmlPageContent> {
  const req = await api.post<IHtmlPageContent>("/html-pages/info", { pageId });
  return req.data;
}
