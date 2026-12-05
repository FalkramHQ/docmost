import { ActionIcon, Group, Menu, Text, ThemeIcon, Tooltip } from "@mantine/core";
import {
  IconArrowRight,
  IconArrowsHorizontal,
  IconDots,
  IconEye,
  IconEyeOff,
  IconFileCode,
  IconFileExport,
  IconHistory,
  IconLink,
  IconLock,
  IconLockOpen,
  IconList,
  IconMarkdown,
  IconMessage,
  IconPaperclip,
  IconPresentation,
  IconPrinter,
  IconStar,
  IconStarFilled,
  IconTrash,
  IconWifiOff,
} from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import type { Content } from "@tiptap/react";
import { useAsideTriggerProps } from "@/hooks/use-toggle-aside.tsx";
import { useAtom, useAtomValue } from "jotai";
import { historyAtoms } from "@/features/page-history/atoms/history-atoms.ts";
import { useDisclosure, useHotkeys } from "@mantine/hooks";
import { useClipboard } from "@/hooks/use-clipboard";
import { useParams } from "react-router-dom";
import { usePageQuery } from "@/features/page/queries/page-query.ts";
import { buildPageUrl } from "@/features/page/page.utils.ts";
import { notifications } from "@mantine/notifications";
import { getAppUrl } from "@/lib/config.ts";
import { extractPageSlugId } from "@/lib";
import { useTreeMutation } from "@/features/page/tree/hooks/use-tree-mutation.ts";
import { useDeletePageModal } from "@/features/page/hooks/use-delete-page-modal.tsx";
import { PageWidthToggle } from "@/features/user/components/page-width-pref.tsx";
import { Trans, useTranslation } from "react-i18next";
import ExportModal from "@/components/common/export-modal";
import { getPageHTML, htmlToMarkdown } from "@docmost/editor-ext";
import {
  pageEditorAtom,
  yjsConnectionStatusAtom,
  yjsSyncedAtom,
} from "@/features/editor/atoms/editor-atoms.ts";
import { formattedDate } from "@/lib/time.ts";
import { PageEditModeToggle } from "@/features/user/components/page-state-pref.tsx";
import MovePageModal from "@/features/page/components/move-page-modal.tsx";
import PageAttachmentsModal from "@/features/attachments/components/page-attachments-modal.tsx";
import PresentationModal from "@/features/editor/components/presentation/presentation-modal.tsx";
import { useReplaceHtml } from "@/features/html-page/hooks/use-html-upload";
import { HtmlHistoryModal } from "@/features/html-page/components/html-history-modal";
import { useHtmlPageQuery } from "@/features/html-page/hooks/use-html-page-query";
import { setHtmlPageLock } from "@/features/html-page/html-page-service";
import { useQueryClient } from "@tanstack/react-query";
import { useTimeAgo } from "@/hooks/use-time-ago.tsx";
import { PageShareModal } from "@/ee/page-permission";
import {
  PageVerificationMenuItem,
  PageVerificationModal,
} from "@/ee/page-verification";
import {
  useFavoriteIds,
  useAddFavoriteMutation,
  useRemoveFavoriteMutation,
} from "@/features/favorite/queries/favorite-query";
import {
  useWatchStatusQuery,
  useWatchPageMutation,
  useUnwatchPageMutation,
} from "@/features/page/queries/watcher-query";
import { useExportDisabled } from "@/ee/security/hooks/use-export-disabled.ts";
import { usePrintBlockReason } from "@/ee/security/hooks/use-disable-print.ts";

interface PageHeaderMenuProps {
  readOnly?: boolean;
}
export default function PageHeaderMenu({ readOnly }: PageHeaderMenuProps) {
  const { t } = useTranslation();
  const commentsTriggerProps = useAsideTriggerProps("comments");
  const tocTriggerProps = useAsideTriggerProps("toc");
  const { pageSlug } = useParams();
  const { data: page } = usePageQuery({
    pageId: extractPageSlugId(pageSlug),
  });
  const isDeleted = !!page?.deletedAt;
  const isHtml = page?.format === "html";

  useHotkeys(
    [
      [
        "mod+F",
        (keyboardEvent) => {
          // keepMounted modals (page import) stay in the DOM while closed
          const modalOpen = Array.from(
            document.querySelectorAll('[aria-modal="true"]'),
          ).some((modal) => modal.getClientRects().length > 0);
          if (modalOpen) return;
          keyboardEvent.preventDefault();
          const event = new CustomEvent("openFindDialogFromEditor", {});
          document.dispatchEvent(event);
        },
        { preventDefault: false },
      ],
      [
        "Escape",
        () => {
          const event = new CustomEvent("closeFindDialogFromEditor", {});
          document.dispatchEvent(event);
        },
        { preventDefault: false },
      ],
    ],
    [],
  );

  if (isDeleted) {
    return null;
  }

  return (
    <>
      <ConnectionWarning />

      {!readOnly && !page?.isBase && !isHtml && (
        <PageEditModeToggle pageId={page?.id} />
      )}

      <PageShareModal readOnly={readOnly} />

      {!isHtml && (
        <Tooltip label={t("Comments")} openDelay={250} withArrow>
          <ActionIcon
            variant="subtle"
            color="dark"
            aria-label={t("Comments")}
            {...commentsTriggerProps}
          >
            <IconMessage size={20} stroke={2} />
          </ActionIcon>
        </Tooltip>
      )}

      {!page?.isBase && !isHtml && (
        <Tooltip label={t("Table of contents")} openDelay={250} withArrow>
          <ActionIcon
            variant="subtle"
            color="dark"
            aria-label={t("Table of contents")}
            {...tocTriggerProps}
          >
            <IconList size={20} stroke={2} />
          </ActionIcon>
        </Tooltip>
      )}

      <PageActionMenu readOnly={readOnly} />
    </>
  );
}

interface PageActionMenuProps {
  readOnly?: boolean;
}
function PageActionMenu({ readOnly }: PageActionMenuProps) {
  const { t } = useTranslation();
  const [, setHistoryModalOpen] = useAtom(historyAtoms);
  const clipboard = useClipboard({ timeout: 500 });
  const { pageSlug, spaceSlug } = useParams();
  const { data: page, isLoading } = usePageQuery({
    pageId: extractPageSlugId(pageSlug),
  });
  const { exportDisabled, exportDisabledLabel } = useExportDisabled(
    page?.space?.slug,
  );
  // also set by bases and synced blocks embedded from other spaces
  const printBlockReason = usePrintBlockReason();
  const { openDeleteModal } = useDeletePageModal();
  const { handleDelete } = useTreeMutation(page?.spaceId ?? "");
  const [exportOpened, { open: openExportModal, close: closeExportModal }] =
    useDisclosure(false);
  const [
    movePageModalOpened,
    { open: openMovePageModal, close: closeMoveSpaceModal },
  ] = useDisclosure(false);
  const [
    verificationOpened,
    { open: openVerificationModal, close: closeVerificationModal },
  ] = useDisclosure(false);
  const [
    attachmentsOpened,
    { open: openAttachmentsModal, close: closeAttachmentsModal },
  ] = useDisclosure(false);
  const [
    presentationOpened,
    { open: openPresentationModal, close: closePresentationModal },
  ] = useDisclosure(false);
  const [pageEditor] = useAtom(pageEditorAtom);
  const pageUpdatedAt = useTimeAgo(page?.updatedAt);
  const favoriteIds = useFavoriteIds("page", page?.spaceId);
  const addFavoriteMutation = useAddFavoriteMutation();
  const removeFavoriteMutation = useRemoveFavoriteMutation();
  const isFavorited = page?.id ? favoriteIds.has(page.id) : false;
  const isHtml = page?.format === "html";
  const replaceHtml = useReplaceHtml(isHtml ? page?.id : undefined);
  const [htmlHistoryOpened, htmlHistory] = useDisclosure(false);
  const queryClient = useQueryClient();
  const { data: htmlContent } = useHtmlPageQuery(isHtml ? page?.id : undefined);
  const htmlLocked = !!htmlContent?.lockedById;

  const toggleHtmlLock = async () => {
    try {
      const content = await setHtmlPageLock(page.id, !htmlLocked);
      queryClient.setQueryData(["html-page", page.id], content);
      notifications.show({
        message: htmlLocked ? t("Page unlocked") : t("Page locked"),
      });
    } catch (err: any) {
      notifications.show({
        color: "red",
        message: err?.response?.data?.message || t("Failed to update lock"),
      });
    }
  };
  const { data: watchStatus } = useWatchStatusQuery(page?.id);
  const watchPage = useWatchPageMutation();
  const unwatchPage = useUnwatchPageMutation();

  const handleCopyLink = () => {
    const pageUrl =
      getAppUrl() + buildPageUrl(spaceSlug, page.slugId, page.title);

    clipboard.copy(pageUrl);
    notifications.show({ message: t("Link copied") });
  };

  const handleCopyAsMarkdown = () => {
    if (!pageEditor || pageEditor.isDestroyed) return;
    const html = getPageHTML(pageEditor);
    const markdown = htmlToMarkdown(html);
    const title = page?.title ? `# ${page.title}\n\n` : "";
    clipboard.copy(`${title}${markdown}`);
    notifications.show({ message: t("Copied") });
  };

  const handlePrint = () => {
    setTimeout(() => {
      window.print();
    }, 250);
  };

  const openHistoryModal = () => {
    setHistoryModalOpen(true);
  };

  const handleDeletePage = () => {
    openDeleteModal({ onConfirm: () => handleDelete(page.id) });
  };

  const yjsSynced = useAtomValue(yjsSyncedAtom);
  const [presentationContent, setPresentationContent] = useState<Content>(null);

  const handleOpenPresentation = () => {
    const liveContent =
      yjsSynced && pageEditor && !pageEditor.isDestroyed
        ? pageEditor.getJSON()
        : null;
    setPresentationContent(liveContent ?? page?.content ?? null);
    openPresentationModal();
  };

  const handleToggleFavorite = () => {
    if (!page?.id) return;
    const params = { type: "page" as const, pageId: page.id };
    if (isFavorited) {
      removeFavoriteMutation.mutate(params);
    } else {
      addFavoriteMutation.mutate(params);
    }
  };

  return (
    <>
      {htmlLocked && (
        <Tooltip
          label={t("Locked. Only the author and admins can change this page.")}
          withArrow
        >
          <ThemeIcon
            variant="default"
            role="status"
            aria-label={t("Page locked")}
            style={{ border: "none" }}
          >
            <IconLock size={18} />
          </ThemeIcon>
        </Tooltip>
      )}

      <Menu
        shadow="xl"
        position="bottom-end"
        offset={20}
        width={230}
        withArrow
        arrowPosition="center"
      >
        <Menu.Target>
          <ActionIcon
            variant="subtle"
            color="dark"
            aria-label={t("Page actions")}
          >
            <IconDots size={20} />
          </ActionIcon>
        </Menu.Target>

        <Menu.Dropdown>
          <Menu.Item
            leftSection={<IconLink size={16} />}
            onClick={handleCopyLink}
          >
            {t("Copy link")}
          </Menu.Item>

          {!page?.isBase && !isHtml && (
            <Tooltip
              label={exportDisabledLabel}
              disabled={!exportDisabled}
              position="left"
              withArrow
            >
              <Menu.Item
                leftSection={<IconMarkdown size={16} />}
                onClick={exportDisabled ? undefined : handleCopyAsMarkdown}
                data-disabled={exportDisabled || undefined}
                aria-disabled={exportDisabled || undefined}
              >
                {t("Copy as Markdown")}
              </Menu.Item>
            </Tooltip>
          )}

          <Menu.Item
            leftSection={
              isFavorited ? (
                <IconStarFilled size={16} color="var(--mantine-color-yellow-5)" />
              ) : (
                <IconStar size={16} />
              )
            }
            onClick={handleToggleFavorite}
          >
            {isFavorited ? t("Remove from favorites") : t("Add to favorites")}
          </Menu.Item>

          {watchStatus?.watching ? (
            <Menu.Item
              leftSection={<IconEyeOff size={16} />}
              onClick={() => unwatchPage.mutate(page.id)}
            >
              {t("Stop watching")}
            </Menu.Item>
          ) : (
            <Menu.Item
              leftSection={<IconEye size={16} />}
              onClick={() => watchPage.mutate(page.id)}
            >
              {t("Watch page")}
            </Menu.Item>
          )}

          {!page?.isBase && !isHtml && <Menu.Divider />}

          {!page?.isBase && !isHtml && (
            <Menu.Item leftSection={<IconArrowsHorizontal size={16} />}>
              <Group wrap="nowrap">
                <PageWidthToggle label={t("Full width")} />
              </Group>
            </Menu.Item>
          )}

          {!page?.isBase && (
            <Menu.Item
              leftSection={<IconHistory size={16} />}
              onClick={isHtml ? htmlHistory.open : openHistoryModal}
            >
              {t("Page history")}
            </Menu.Item>
          )}

          {!page?.isBase && !isHtml && (
            <Menu.Item
              leftSection={<IconPaperclip size={16} />}
              onClick={openAttachmentsModal}
            >
              {t("Attachments")}
            </Menu.Item>
          )}

          {!page?.isBase && !isHtml && (
            <Menu.Item
              leftSection={<IconPresentation size={16} />}
              onClick={handleOpenPresentation}
            >
              {t("Presentation mode")}
            </Menu.Item>
          )}

          {!readOnly && !page?.isBase && !isHtml && (
            <PageVerificationMenuItem
              pageId={page?.id}
              onClick={openVerificationModal}
            />
          )}

          <Menu.Divider />

          {!readOnly && isHtml && (
            <Menu.Item
              leftSection={<IconFileCode size={16} />}
              onClick={replaceHtml.open}
            >
              {t("Replace HTML")}
            </Menu.Item>
          )}

          {!readOnly && isHtml && htmlContent?.canManageLock && (
            <Menu.Item
              leftSection={
                htmlLocked ? <IconLockOpen size={16} /> : <IconLock size={16} />
              }
              onClick={toggleHtmlLock}
            >
              {htmlLocked ? t("Unlock page") : t("Lock page")}
            </Menu.Item>
          )}

          {!readOnly && (
            <Menu.Item
              leftSection={<IconArrowRight size={16} />}
              onClick={openMovePageModal}
            >
              {t("Move")}
            </Menu.Item>
          )}

          <Tooltip
            label={exportDisabledLabel}
            disabled={!exportDisabled}
            position="left"
            withArrow
          >
            <Menu.Item
              leftSection={<IconFileExport size={16} />}
              onClick={exportDisabled ? undefined : openExportModal}
              data-disabled={exportDisabled || undefined}
              aria-disabled={exportDisabled || undefined}
            >
              {t("Export")}
            </Menu.Item>
          </Tooltip>

          <Tooltip
            label={printBlockReason}
            disabled={!printBlockReason}
            position="left"
            withArrow
          >
            <Menu.Item
              leftSection={<IconPrinter size={16} />}
              onClick={printBlockReason ? undefined : handlePrint}
              data-disabled={printBlockReason ? true : undefined}
              aria-disabled={printBlockReason ? true : undefined}
            >
              {t("Print PDF")}
            </Menu.Item>
          </Tooltip>

          {!readOnly && (
            <>
              <Menu.Divider />
              <Menu.Item
                color={"red"}
                leftSection={<IconTrash size={16} />}
                onClick={handleDeletePage}
              >
                {t("Move to trash")}
              </Menu.Item>
            </>
          )}

          <Menu.Divider />

          <>
            <Group px="sm" wrap="nowrap" style={{ cursor: "pointer" }}>
              <Tooltip
                label={
                  page.lastUpdatedBy
                    ? t("Edited by {{name}} {{time}}", {
                        name: page.lastUpdatedBy.name,
                        time: pageUpdatedAt,
                      })
                    : t("Updated {{date}}", { date: pageUpdatedAt })
                }
                position="left-start"
              >
                <div style={{ width: 210 }}>
                  <Text size="xs" c="dimmed" truncate="end">
                    {t("Word count: {{wordCount}}", {
                      wordCount: pageEditor?.storage?.characterCount?.words(),
                    })}
                  </Text>

                  <Text size="xs" c="dimmed" lineClamp={1}>
                    <Trans
                      defaults="Created by: <b>{{creatorName}}</b>"
                      values={{ creatorName: page?.creator?.name }}
                      components={{ b: <Text span fw={500} /> }}
                    />
                  </Text>
                  <Text size="xs" c="dimmed" truncate="end">
                    {t("Created at: {{time}}", {
                      time: formattedDate(page.createdAt),
                    })}
                  </Text>
                </div>
              </Tooltip>
            </Group>
          </>
        </Menu.Dropdown>
      </Menu>

      {replaceHtml.input}

      {isHtml && (
        <HtmlHistoryModal
          pageId={page.id}
          pageTitle={page.title}
          opened={htmlHistoryOpened}
          onClose={htmlHistory.close}
          readOnly={readOnly}
        />
      )}

      <ExportModal
        type="page"
        id={page.id}
        open={exportOpened}
        onClose={closeExportModal}
      />

      <MovePageModal
        pageId={page.id}
        slugId={page.slugId}
        currentSpaceSlug={spaceSlug}
        onClose={closeMoveSpaceModal}
        open={movePageModalOpened}
      />

      <PageVerificationModal
        pageId={page.id}
        opened={verificationOpened}
        onClose={closeVerificationModal}
      />

      <PageAttachmentsModal
        pageId={page.id}
        readOnly={readOnly}
        open={attachmentsOpened}
        onClose={closeAttachmentsModal}
      />

      <PresentationModal
        pageId={page.id}
        title={page.title}
        content={presentationContent}
        opened={presentationOpened}
        onClose={closePresentationModal}
      />
    </>
  );
}

function ConnectionWarning() {
  const { t } = useTranslation();
  const yjsConnectionStatus = useAtomValue(yjsConnectionStatusAtom);
  const [showWarning, setShowWarning] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const isDisconnected = ["disconnected", "connecting"].includes(
      yjsConnectionStatus,
    );

    if (isDisconnected) {
      if (!timeoutRef.current) {
        timeoutRef.current = setTimeout(() => setShowWarning(true), 5000);
      }
    } else {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      setShowWarning(false);
    }
  }, [yjsConnectionStatus]);

  // Cleanup only on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  if (!showWarning) return null;

  return (
    <Tooltip
      label={t("Real-time editor connection lost. Retrying...")}
      openDelay={250}
      withArrow
    >
      <ThemeIcon
        variant="default"
        c="red"
        role="status"
        aria-label={t("Real-time editor connection lost. Retrying...")}
        style={{ border: "none" }}
      >
        <IconWifiOff size={20} stroke={2} />
      </ThemeIcon>
    </Tooltip>
  );
}
