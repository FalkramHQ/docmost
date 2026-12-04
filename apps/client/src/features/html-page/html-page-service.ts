import api from "@/lib/api-client";
import { IPage } from "@/features/page/types/page.types";

export interface IHtmlPageContent {
  html: string;
  updatedAt: string;
  updatedById: string | null;
  lockedById: string | null;
  lockedAt: string | null;
}

// Mirrors the server limit in html-page.service.ts.
export const HTML_PAGE_MAX_BYTES = 5 * 1024 * 1024;

/** Returns a reason the file can't be uploaded as an HTML page, or null. */
export function htmlFileError(file: File): string | null {
  if (!/\.html?$/i.test(file.name)) return "Only .html or .htm files are allowed";
  if (file.size > HTML_PAGE_MAX_BYTES) return "File too large. Exceeds the 5 MB limit";
  return null;
}

export async function getHtmlPage(pageId: string): Promise<IHtmlPageContent> {
  const req = await api.post<IHtmlPageContent>("/html-pages/info", { pageId });
  return req.data;
}

export async function createHtmlPage(
  file: File,
  spaceId: string,
  parentPageId?: string,
): Promise<IPage> {
  const formData = new FormData();
  formData.append("spaceId", spaceId);
  if (parentPageId) formData.append("parentPageId", parentPageId);
  formData.append("file", file);
  const req = await api.post<IPage>("/html-pages/create", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return req.data;
}

export async function replaceHtmlPage(
  file: File,
  pageId: string,
): Promise<IHtmlPageContent> {
  const formData = new FormData();
  formData.append("pageId", pageId);
  formData.append("file", file);
  const req = await api.post<IHtmlPageContent>("/html-pages/replace", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return req.data;
}
