import {
  AlertCircle,
  ChevronRight,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useMembers } from "../api/members.js";
import { canSeeFollowUps, canWriteMembers, canWriteSubscriptions } from "../auth/roles.js";
import FollowUpsShortcut from "../components/FollowUpsShortcut.jsx";
import { useSessionStore } from "../auth/sessionStore.js";
import MemberFormModal from "../components/MemberFormModal.jsx";
import {
  Button,
  EmptyState,
  Input,
  useToastStore,
} from "../components/index.js";
import { t } from "../i18n/index.js";
import { formatDateDouala, getInitials } from "../utils/format.js";
import styles from "./MembersPage.module.css";

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 250;

export default function MembersPage() {
  const user = useSessionStore((state) => state.user);
  const canWrite = canWriteMembers(user);

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  const navigate = useNavigate();
  const addToast = useToastStore((state) => state.addToast);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== next) {
          setPage(1);
        }
        return next;
      });
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [searchInput]);

  const { data, isLoading, isError, refetch } = useMembers({
    search: debouncedSearch,
    page,
  });

  const members = Array.isArray(data?.results) ? data.results : [];
  const totalCount = typeof data?.count === "number" ? data.count : members.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const showPagination = Boolean(data?.previous || data?.next || totalCount > PAGE_SIZE);

  function handleClearSearch() {
    setSearchInput("");
    setDebouncedSearch("");
    setPage(1);
  }

  function handleMemberSaved({ member, created }) {
    if (created) {
      addToast({
        title: t("members.createdToast"),
        variant: "success",
      });
    } else {
      addToast({
        title: t("members.duplicateFoundToast"),
        variant: "info",
      });
    }

    if (member?.id === undefined || member?.id === null) return;
    // A brand-new member continues straight to plan and payment (one flow);
    // an existing one opens on their profile.
    if (created && canWriteSubscriptions(user)) {
      navigate(`/payments/new?member=${member.id}`);
    } else {
      navigate(`/members/${member.id}`);
    }
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <h1 className={styles.title}>{t("members.title")}</h1>
          {!isLoading && !isError ? (
            <p className={styles.subtitle}>
              {t("members.count", { count: totalCount })}
            </p>
          ) : null}
        </div>

        {canWrite ? (
          <Button
            variant="primary"
            size="md"
            icon={<UserPlus size={18} aria-hidden="true" />}
            onClick={() => setIsCreateOpen(true)}
          >
            {t("members.newMember")}
          </Button>
        ) : null}
      </header>

      {canSeeFollowUps(user) ? <FollowUpsShortcut /> : null}

      <div className={styles.searchWrap}>
        <Input
          aria-label={t("members.searchLabel")}
          placeholder={t("members.searchPlaceholder")}
          type="search"
          inputMode="search"
          value={searchInput}
          onChange={(event) => setSearchInput(event.target.value)}
          prefix={<Search size={18} aria-hidden="true" />}
          suffix={
            searchInput ? (
              <button
                type="button"
                className={styles.clearButton}
                onClick={handleClearSearch}
                aria-label={t("members.clearSearch")}
              >
                <X size={18} aria-hidden="true" />
              </button>
            ) : null
          }
        />
      </div>

      {isLoading ? (
        <div
          className={styles.skeletonList}
          aria-busy="true"
          aria-label={t("members.loading")}
        >
          <div className={styles.skeletonCard} />
          <div className={styles.skeletonCard} />
          <div className={styles.skeletonCard} />
          <div className={styles.skeletonCard} />
        </div>
      ) : isError ? (
        <EmptyState
          icon={<AlertCircle size={24} aria-hidden="true" />}
          title={t("members.loadError")}
          description={t("errors.request_failed")}
          action={
            <Button variant="secondary" size="md" onClick={() => refetch()}>
              {t("common.retry")}
            </Button>
          }
        />
      ) : members.length === 0 ? (
        debouncedSearch ? (
          <EmptyState
            icon={<Search size={24} aria-hidden="true" />}
            title={t("members.emptySearchTitle")}
            description={t("members.emptySearchDescription")}
            action={
              <Button variant="secondary" size="md" onClick={handleClearSearch}>
                {t("members.clearSearch")}
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={<Users size={24} aria-hidden="true" />}
            title={t("members.emptyTitle")}
            description={t("members.emptyDescription")}
            action={
              canWrite ? (
                <Button
                  variant="primary"
                  size="md"
                  icon={<UserPlus size={18} aria-hidden="true" />}
                  onClick={() => setIsCreateOpen(true)}
                >
                  {t("members.newMember")}
                </Button>
              ) : null
            }
          />
        )
      ) : (
        <>
          <ul className={styles.list}>
            {members.map((member) => (
              <li key={member.id}>
                <Link to={`/members/${member.id}`} className={styles.memberLink}>
                  <div className={styles.memberRow}>
                      <div className={styles.avatar} aria-hidden="true">
                        {member.photo ? (
                          <img
                            src={member.photo}
                            alt=""
                            className={styles.avatarImage}
                          />
                        ) : (
                          getInitials(member.name)
                        )}
                      </div>

                      <div className={styles.memberInfo}>
                        <p className={styles.memberName}>{member.name}</p>
                        <p className={styles.memberMeta}>
                          <span className={styles.memberPhone}>{member.phone}</span>
                        </p>
                        <p className={styles.memberJoined}>
                          {t("members.joinedOn", {
                            date: formatDateDouala(member.created_at),
                          })}
                        </p>
                      </div>

                      <ChevronRight
                        size={18}
                        className={styles.chevron}
                        aria-hidden="true"
                      />
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          {showPagination ? (
            <nav
              className={styles.pagination}
              aria-label={t("members.title")}
            >
              <Button
                variant="secondary"
                size="md"
                disabled={!data?.previous && page <= 1}
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
              >
                {t("members.previousPage")}
              </Button>

              <span className={styles.pageIndicator}>
                {t("members.pageIndicator", { page, total: totalPages })}
              </span>

              <Button
                variant="secondary"
                size="md"
                disabled={!data?.next && page >= totalPages}
                onClick={() => setPage((prev) => prev + 1)}
              >
                {t("members.nextPage")}
              </Button>
            </nav>
          ) : null}
        </>
      )}

      {canWrite ? (
        <MemberFormModal
          open={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          mode="create"
          onSuccess={handleMemberSaved}
        />
      ) : null}
    </div>
  );
}
