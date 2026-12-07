import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Button,
  Group,
  Loader,
  Modal,
  ScrollArea,
  Text,
  UnstyledButton,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import { CustomAvatar } from "@/components/ui/custom-avatar.tsx";
import { formattedDate } from "@/lib/time";
import classes from "@/features/page-history/components/css/history.module.css";
import {
  getHtmlVersion,
  getHtmlVersions,
  restoreHtmlVersion,
} from "../html-page-service";
import { HtmlFrame } from "./html-frame";

interface HtmlHistoryModalProps {
  pageId: string;
  pageTitle: string;
  opened: boolean;
  onClose: () => void;
  readOnly?: boolean;
}

/** Earlier versions of an HTML page: list, sandboxed preview, restore. */
export function HtmlHistoryModal({
  pageId,
  pageTitle,
  opened,
  onClose,
  readOnly,
}: HtmlHistoryModalProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [activeId, setActiveId] = useState<string | null>(null);

  const versions = useQuery({
    queryKey: ["html-page-versions", pageId],
    queryFn: () => getHtmlVersions(pageId),
    enabled: opened,
  });
  const preview = useQuery({
    queryKey: ["html-page-version", pageId, activeId],
    queryFn: () => getHtmlVersion(pageId, activeId),
    enabled: opened && !!activeId,
  });

  // Select the newest version on open, and again after a restore changes the list.
  useEffect(() => {
    const list = versions.data;
    if (list && !list.some((v) => v.id === activeId)) {
      setActiveId(list[0]?.id ?? null);
    }
  }, [versions.data, activeId]);

  const confirmRestore = () =>
    modals.openConfirmModal({
      title: t("Please confirm your action"),
      children: (
        <Text size="sm">
          {t(
            "Restore this version? The current HTML is kept as an earlier version.",
          )}
        </Text>
      ),
      centered: true,
      // Above the history modal (both default to 200, and this one mounts first).
      zIndex: 300,
      labels: { confirm: t("Restore"), cancel: t("Cancel") },
      onConfirm: async () => {
        try {
          const content = await restoreHtmlVersion(pageId, activeId);
          queryClient.setQueryData(["html-page", pageId], content);
          await queryClient.invalidateQueries({
            queryKey: ["html-page-versions", pageId],
          });
          notifications.show({ message: t("Successfully restored") });
          onClose();
        } catch (err: any) {
          notifications.show({
            color: "red",
            message: err?.response?.data?.message || t("Failed to restore"),
          });
        }
      },
    });

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      size="90%"
      title={t("Page history")}
      padding={0}
      styles={{ header: { paddingInline: 16 } }}
    >
      {versions.isPending ? (
        <Loader size="sm" m="md" />
      ) : !versions.data?.length ? (
        <Text c="dimmed" p="md">
          {t("No page history saved yet.")}
        </Text>
      ) : (
        <div className={classes.sidebarFlex}>
          <nav className={classes.sidebar}>
            <ScrollArea className={classes.sidebarMain}>
              {versions.data.map((v) => (
                <div
                  key={v.id}
                  className={clsx(classes.history, {
                    [classes.active]: v.id === activeId,
                  })}
                >
                  <UnstyledButton
                    p="xs"
                    className={classes.historyButton}
                    onClick={() => setActiveId(v.id)}
                    aria-current={v.id === activeId}
                  >
                    <Text size="sm">{formattedDate(new Date(v.createdAt))}</Text>
                    <Group gap={6} wrap="nowrap" mt={4}>
                      <CustomAvatar
                        size="sm"
                        avatarUrl={v.createdByAvatarUrl}
                        name={v.createdByName}
                      />
                      <Text size="sm" c="dimmed" lineClamp={1}>
                        {v.createdByName}
                      </Text>
                    </Group>
                  </UnstyledButton>
                </div>
              ))}
            </ScrollArea>
            {!readOnly && (
              <Button mt="sm" disabled={!activeId} onClick={confirmRestore}>
                {t("Restore")}
              </Button>
            )}
          </nav>
          <ScrollArea style={{ flex: 1 }} p="md">
            {preview.data ? (
              <HtmlFrame html={preview.data.html} title={pageTitle} />
            ) : (
              <Loader size="sm" />
            )}
          </ScrollArea>
        </div>
      )}
    </Modal>
  );
}
