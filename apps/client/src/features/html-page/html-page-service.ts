import api from "@/lib/api-client";
import { IPage } from "@/features/page/types/page.types";

export interface IHtmlPageContent {
  html: string;
  updatedAt: string;
  updatedById: string | null;
  lockedById: string | null;
  lockedAt: string | null;
  /** The current user may lock/unlock: creator or admin. */
  canManageLock: boolean;
}

/** Locked, and this user isn't one of those still allowed to change it. */
export function isLockedForUser(content?: IHtmlPageContent): boolean {
  return !!content?.lockedById && !content.canManageLock;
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

export interface IHtmlPageVersion {
  id: string;
  createdAt: string;
  createdById: string | null;
  createdByName: string | null;
  createdByAvatarUrl: string | null;
}

export async function getHtmlVersions(pageId: string): Promise<IHtmlPageVersion[]> {
  const req = await api.post<IHtmlPageVersion[]>("/html-pages/versions", { pageId });
  return req.data;
}

export async function getHtmlVersion(
  pageId: string,
  versionId: string,
): Promise<{ id: string; html: string; createdAt: string }> {
  const req = await api.post("/html-pages/version", { pageId, versionId });
  return req.data;
}

export async function restoreHtmlVersion(
  pageId: string,
  versionId: string,
): Promise<IHtmlPageContent> {
  const req = await api.post<IHtmlPageContent>("/html-pages/restore", {
    pageId,
    versionId,
  });
  return req.data;
}

export async function setHtmlPageLock(
  pageId: string,
  locked: boolean,
): Promise<IHtmlPageContent> {
  const req = await api.post<IHtmlPageContent>(
    locked ? "/html-pages/lock" : "/html-pages/unlock",
    { pageId },
  );
  return req.data;
}
