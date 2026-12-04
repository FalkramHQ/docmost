import { useRef } from "react";
import { useAtom } from "jotai";
import { useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { notifications } from "@mantine/notifications";
import { useQueryClient } from "@tanstack/react-query";
import { treeDataAtom } from "@/features/page/tree/atoms/tree-data-atom.ts";
import { treeModel } from "@/features/page/tree/model/tree-model";
import { spaceRoots, updateSpaceRoots } from "@/features/page/tree/utils/utils.ts";
import type { SpaceTreeNode } from "@/features/page/tree/types.ts";
import { useQueryEmit } from "@/features/websocket/use-query-emit.ts";
import { buildPageUrl } from "@/features/page/page.utils.ts";
import { createHtmlPage, htmlFileError, replaceHtmlPage } from "../html-page-service";

/**
 * A hidden file input for .html files. Render `input` outside any Menu.Dropdown:
 * the dropdown unmounts when it closes, which would drop the change event.
 */
export function useHtmlFilePicker(onFile: (file: File) => void) {
  const { t } = useTranslation();
  const ref = useRef<HTMLInputElement>(null);
  const input = (
    <input
      ref={ref}
      type="file"
      accept=".html,.htm,text/html"
      hidden
      aria-label={t("Choose {{format}} file", { format: "HTML" })}
      onChange={(e) => {
        const file = e.currentTarget.files?.[0];
        e.currentTarget.value = "";
        if (!file) return;
        const error = htmlFileError(file);
        if (error) {
          notifications.show({ color: "red", message: t(error) });
          return;
        }
        onFile(file);
      }}
    />
  );
  return { open: () => ref.current?.click(), input };
}

function showError(err: any, fallback: string) {
  notifications.show({
    color: "red",
    message: err?.response?.data?.message || fallback,
  });
}

/** "Replace HTML" on an HTML page: uploads a new file and refreshes the view. */
export function useReplaceHtml(pageId: string | undefined) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  return useHtmlFilePicker(async (file) => {
    if (!pageId) return;
    try {
      const content = await replaceHtmlPage(file, pageId);
      queryClient.setQueryData(["html-page", pageId], content);
      notifications.show({ message: t("HTML replaced") });
    } catch (err) {
      showError(err, t("Failed to replace HTML"));
    }
  });
}

/** "Add HTML page from file" under a sidebar tree node. */
export function useCreateHtmlChild(parent: SpaceTreeNode) {
  const { t } = useTranslation();
  const { spaceSlug } = useParams();
  const navigate = useNavigate();
  const emit = useQueryEmit();
  const [data, setData] = useAtom(treeDataAtom);

  return useHtmlFilePicker(async (file) => {
    try {
      const page = await createHtmlPage(file, parent.spaceId, parent.id);
      const index =
        treeModel.find(spaceRoots(data, parent.spaceId), parent.id)?.children
          ?.length ?? 0;
      const node: SpaceTreeNode = {
        id: page.id,
        slugId: page.slugId,
        name: page.title,
        position: page.position,
        spaceId: page.spaceId,
        parentPageId: page.parentPageId,
        icon: page.icon,
        hasChildren: false,
        canEdit: true,
        children: [],
      };
      setData((prev) =>
        updateSpaceRoots(prev, parent.spaceId, (roots) =>
          treeModel.insert(roots, parent.id, node, index),
        ),
      );
      setTimeout(() => {
        emit({
          operation: "addTreeNode",
          spaceId: parent.spaceId,
          payload: { parentId: parent.id, index, data: node },
        });
      }, 50);
      navigate(buildPageUrl(spaceSlug, page.slugId, page.title));
    } catch (err) {
      showError(err, t("Failed to create HTML page"));
    }
  });
}
