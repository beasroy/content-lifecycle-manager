import { useEffect, useState, type ReactNode, type SubmitEvent } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";
import * as agenciesApi from "../api/agencies";
import * as usersApi from "../api/users";
import { AgencyCombobox } from "../components/AgencyCombobox";
import { Navbar } from "../components/Navbar";
import { PasswordInput } from "../components/PasswordInput";
import { useDebounced } from "../lib/useDebounced";
import {
  ROLES,
  isReviewerRole,
  roleLabel,
  type AdminUser,
  type Role,
} from "../types";

const USERS_PER_PAGE = 5;
const AGENCIES_SCROLL_PAGE = 12;

type AdminTab = "create" | "people";

function errorText(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback;
}

function roleTone(role: Role): string {
  switch (role) {
    case "admin":
      return "bg-ink/90 text-white";
    case "creator":
      return "bg-teal/15 text-teal";
    case "marketing_reviewer":
      return "bg-amber-100 text-amber-900";
    case "brand_reviewer":
      return "bg-sky-100 text-sky-900";
    case "compliance_reviewer":
      return "bg-emerald-100 text-emerald-900";
  }
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function AdminDashboard() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<AdminTab>("create");

  const [userPage, setUserPage] = useState(1);
  const [userSearch, setUserSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<Role | "">("");
  const debouncedUserSearch = useDebounced(userSearch, 250);

  useEffect(() => setUserPage(1), [debouncedUserSearch, roleFilter]);

  const usersQuery = useQuery({
    queryKey: ["users", userPage, debouncedUserSearch, roleFilter],
    queryFn: () =>
      usersApi.listUsers({
        page: userPage,
        limit: USERS_PER_PAGE,
        q: debouncedUserSearch,
        role: roleFilter || undefined,
      }),
    placeholderData: (prev) => prev,
    enabled: tab === "people",
  });

  // Lightweight totals for the header (page 1 is enough for `total`).
  const agencyStatsQuery = useQuery({
    queryKey: ["agencies", "stats"],
    queryFn: () => agenciesApi.listAgencies({ page: 1, limit: 1 }),
  });
  const userStatsQuery = useQuery({
    queryKey: ["users", "stats"],
    queryFn: () => usersApi.listUsers({ page: 1, limit: 1 }),
  });

  const agenciesScroll = useInfiniteQuery({
    queryKey: ["agencies", "directory"],
    queryFn: ({ pageParam }) =>
      agenciesApi.listAgencies({ page: pageParam, limit: AGENCIES_SCROLL_PAGE }),
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.page < last.totalPages ? last.page + 1 : undefined,
    enabled: tab === "create",
  });

  const users = usersQuery.data?.data ?? [];
  const userTotal = usersQuery.data?.total ?? userStatsQuery.data?.total ?? 0;
  const userTotalPages = usersQuery.data?.totalPages ?? 1;
  const agencyTotal = agencyStatsQuery.data?.total ?? 0;
  const agencyRows = agenciesScroll.data?.pages.flatMap((p) => p.data) ?? [];

  const refreshUsers = () => {
    void qc.invalidateQueries({ queryKey: ["users"] });
  };
  const refreshAgencies = () => {
    void qc.invalidateQueries({ queryKey: ["agencies"] });
  };

  return (
    <div className="flex min-h-screen flex-col bg-[radial-gradient(ellipse_80%_50%_at_0%_0%,rgba(31,111,91,0.08),transparent),radial-gradient(ellipse_60%_40%_at_100%_0%,rgba(16,35,28,0.05),transparent),var(--color-paper)]">
      <Navbar variant="app" />
      <main className="mx-auto w-full max-w-6xl px-5 pt-8 pb-16">
        <header className="mb-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-teal">
              Operations
            </p>
            <h1 className="mt-1 font-display text-3xl tracking-tight text-ink sm:text-4xl">
              Admin
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-soft">
              Manage agencies and accounts. Admins cannot approve or reject content —
              that separation keeps the review stages meaningful.
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-2 sm:min-w-[200px]">
            <Stat label="Users" value={userStatsQuery.data?.total ?? userTotal} loading={userStatsQuery.isPending} />
            <Stat label="Agencies" value={agencyTotal} loading={agencyStatsQuery.isPending} />
          </dl>
        </header>

        <div
          role="tablist"
          aria-label="Admin sections"
          className="mb-6 inline-flex rounded-full border border-line bg-white/80 p-1 shadow-[var(--shadow-panel)]"
        >
          <TabButton active={tab === "create"} onClick={() => setTab("create")}>
            Create
          </TabButton>
          <TabButton active={tab === "people"} onClick={() => setTab("people")}>
            People & roles
          </TabButton>
        </div>

        {tab === "create" && (
          <div className="grid items-start gap-6 lg:grid-cols-2">
            <section className="overflow-hidden rounded-3xl border border-line bg-white/90 shadow-[var(--shadow-panel)]">
              <div className="border-b border-line px-5 py-4">
                <h2 className="font-display text-xl tracking-tight text-ink">Create agency</h2>
                <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                  Reviewers belong to an agency; each campaign is routed to one.
                </p>
              </div>
              <div className="px-5 py-4">
                <CreateAgencyForm onCreated={refreshAgencies} />

                <h3 className="mb-2 mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-ink-soft">
                  Directory · {agencyTotal} total
                </h3>

                {agenciesScroll.isPending && (
                  <p className="text-sm text-ink-soft">Loading agencies…</p>
                )}
                {agenciesScroll.isError && (
                  <p className="text-sm text-danger">
                    {errorText(agenciesScroll.error, "Failed to load agencies")}
                  </p>
                )}
                {agenciesScroll.isSuccess && agencyRows.length === 0 && (
                  <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-sm text-ink-soft">
                    No agencies yet — add one above.
                  </p>
                )}

                <ul
                  className="flex max-h-80 flex-col gap-2 overflow-y-auto pr-1"
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    if (
                      el.scrollTop + el.clientHeight >= el.scrollHeight - 48 &&
                      agenciesScroll.hasNextPage &&
                      !agenciesScroll.isFetchingNextPage
                    ) {
                      void agenciesScroll.fetchNextPage();
                    }
                  }}
                >
                  {agencyRows.map((a) => (
                    <li
                      key={a.id}
                      className="flex items-center gap-3 rounded-2xl bg-mist/70 px-3 py-2.5"
                    >
                      <span
                        className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-teal/15 text-xs font-bold text-teal"
                        aria-hidden
                      >
                        {initials(a.name) || "A"}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink">{a.name}</p>
                        <p className="text-xs text-ink-soft">#{a.id}</p>
                      </div>
                    </li>
                  ))}
                  {agenciesScroll.isFetchingNextPage && (
                    <li className="py-2 text-center text-xs text-ink-soft">Loading more…</li>
                  )}
                </ul>
              </div>
            </section>

            <section className="overflow-hidden rounded-3xl border border-line bg-white/90 shadow-[var(--shadow-panel)]">
              <div className="border-b border-line px-5 py-4">
                <h2 className="font-display text-xl tracking-tight text-ink">Create user</h2>
                <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                  Self-signup creates creators only — reviewers and admins are made here.
                </p>
              </div>
              <div className="px-5 py-5">
                <CreateUserForm
                  onCreated={() => {
                    refreshUsers();
                    setTab("people");
                  }}
                />
              </div>
            </section>
          </div>
        )}

        {tab === "people" && (
          <section className="min-w-0 rounded-3xl border border-line bg-white/90 shadow-[var(--shadow-panel)]">
            <div className="border-b border-line px-5 py-4 sm:px-6">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-display text-xl tracking-tight text-ink">
                  People, roles & agencies
                </h2>
                <span className="text-xs font-medium text-ink-soft">{userTotal} total</span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-ink-soft">
                Change roles and agency assignments inline. Reviewers need an agency to act.
              </p>

              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Search name or email…"
                  aria-label="Search users"
                  className="field-input py-1.5 text-sm sm:flex-1"
                />
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as Role | "")}
                  aria-label="Filter by role"
                  className="field-input py-1.5 text-sm sm:w-44"
                >
                  <option value="">All roles</option>
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {roleLabel(r)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="px-2 py-2 sm:px-3 sm:py-3">
              {usersQuery.isPending && (
                <p className="px-3 py-4 text-sm text-ink-soft">Loading users…</p>
              )}
              {usersQuery.isError && (
                <p className="px-3 py-4 text-sm text-danger">
                  {errorText(usersQuery.error, "Failed to load users")}
                </p>
              )}
              {usersQuery.isSuccess && users.length === 0 && (
                <p className="m-3 rounded-2xl border border-dashed border-line px-4 py-8 text-center text-sm text-ink-soft">
                  No users match these filters.
                </p>
              )}

              {users.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] border-collapse text-sm">
                    <thead>
                      <tr className="text-left text-[0.7rem] uppercase tracking-[0.12em] text-ink-soft">
                        <th className="px-3 py-3 font-semibold">Person</th>
                        <th className="px-3 py-3 font-semibold">Role</th>
                        <th className="px-3 py-3 font-semibold">Agency</th>
                      </tr>
                    </thead>
                    <tbody>
                      {users.map((u) => (
                        <UserRow key={u.id} user={u} onDone={refreshUsers} />
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {(userTotal > 0 || usersQuery.isFetching) && (
              <div className="border-t border-line px-5 py-3 sm:px-6">
                <Pager
                  page={userPage}
                  pageSize={USERS_PER_PAGE}
                  totalPages={Math.max(userTotalPages, 1)}
                  total={userTotal}
                  label="users"
                  busy={usersQuery.isFetching}
                  onChange={setUserPage}
                />
              </div>
            )}
          </section>
        )}

        {user && (
          <p className="mt-8 text-center text-xs text-ink-soft">
            Signed in as {user.email}
          </p>
        )}
      </main>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: Readonly<{ active: boolean; onClick: () => void; children: ReactNode }>) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
        active ? "bg-ink text-white" : "text-ink-soft hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function Stat({
  label,
  value,
  loading,
}: Readonly<{
  label: string;
  value: number;
  loading?: boolean;
}>) {
  return (
    <div className="rounded-2xl border border-line bg-white/80 px-3 py-2.5 shadow-[var(--shadow-panel)]">
      <dt className="text-[0.65rem] font-semibold uppercase tracking-[0.12em] text-ink-soft">
        {label}
      </dt>
      <dd className="mt-0.5 font-display text-2xl tracking-tight text-ink">
        {loading ? "—" : value}
      </dd>
    </div>
  );
}

function UserRow({
  user,
  onDone,
}: Readonly<{
  user: AdminUser;
  onDone: () => void;
}>) {
  return (
    <tr className="border-t border-line/70 transition hover:bg-mist/40">
      <td className="px-3 py-3.5">
        <div className="flex items-center gap-3">
          <span
            className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-ink/[0.06] text-xs font-bold text-ink-soft"
            aria-hidden
          >
            {initials(user.name)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-semibold text-ink">{user.name}</p>
            <p className="truncate text-xs text-ink-soft">{user.email}</p>
          </div>
        </div>
      </td>
      <td className="px-3 py-3.5 align-middle">
        <RoleSelect userId={user.id} role={user.role} onDone={onDone} />
      </td>
      <td className="px-3 py-3.5 align-middle">
        {isReviewerRole(user.role) ? (
          <AssignAgency
            userId={user.id}
            agencyId={user.agencyId}
            agencyName={user.agencyName}
            onDone={onDone}
          />
        ) : (
          <span className="text-xs text-ink-soft" title="Only reviewers are agency-scoped">
            Not agency-scoped
          </span>
        )}
      </td>
    </tr>
  );
}

function CreateAgencyForm({ onCreated }: Readonly<{ onCreated: () => void }>) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: agenciesApi.createAgency,
    onSuccess: () => {
      setName("");
      setError(null);
      onCreated();
    },
    onError: (err) => setError(errorText(err, "Could not create agency")),
  });

  function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!name.trim()) return;
    mutation.mutate(name.trim());
  }

  return (
    <form onSubmit={onSubmit} className="mb-4">
      <label className="mb-1.5 block text-xs font-medium text-ink-soft">Agency name</label>
      <div className="flex gap-2">
        <input
          type="text"
          placeholder="e.g. Northwind Review"
          maxLength={120}
          required
          className="field-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          type="submit"
          className="btn shrink-0 rounded-xl bg-ink px-4 text-white hover:bg-teal"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Adding…" : "Add"}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </form>
  );
}

function CreateUserForm({ onCreated }: Readonly<{ onCreated: () => void }>) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("creator");
  const [agencyId, setAgencyId] = useState<number | "">("");
  const [agencyName, setAgencyName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const needsAgency = isReviewerRole(role);

  const mutation = useMutation({
    mutationFn: usersApi.createUser,
    onSuccess: () => {
      setName("");
      setEmail("");
      setPassword("");
      setRole("creator");
      setAgencyId("");
      setAgencyName(null);
      setError(null);
      onCreated();
    },
    onError: (err) => setError(errorText(err, "Could not create user")),
  });

  function onSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    const payload: Parameters<typeof usersApi.createUser>[0] = {
      name: name.trim(),
      email: email.trim(),
      password,
      role,
    };
    if (needsAgency) {
      if (agencyId === "") {
        setError("Reviewers need an agency");
        return;
      }
      payload.agencyId = agencyId;
    }
    mutation.mutate(payload);
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-ink-soft">Name</span>
          <input
            type="text"
            placeholder="Full name"
            required
            className="field-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-ink-soft">Email</span>
          <input
            type="email"
            placeholder="name@company.com"
            required
            className="field-input"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <div>
          <span className="mb-1.5 block text-xs font-medium text-ink-soft">Password</span>
          <PasswordInput
            bare
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            placeholder="Min 8 characters"
            minLength={8}
          />
        </div>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-ink-soft">Role</span>
          <select
            className="field-input"
            value={role}
            onChange={(e) => {
              const next = e.target.value as Role;
              setRole(next);
              if (!isReviewerRole(next)) {
                setAgencyId("");
                setAgencyName(null);
              }
            }}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {roleLabel(r)}
              </option>
            ))}
          </select>
        </label>

        {needsAgency && (
          <div className="sm:col-span-2">
            <span className="mb-1.5 block text-xs font-medium text-ink-soft">Agency</span>
            <AgencyCombobox
              value={agencyId === "" ? null : agencyId}
              valueName={agencyName}
              placeholder="Search and select an agency"
              onSelect={(id) => {
                setAgencyId(id);
                setError(null);
              }}
              onSelectName={setAgencyName}
            />
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button
          type="submit"
          className="btn rounded-full bg-ink px-5 text-white hover:bg-teal"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Creating…" : "Create user"}
        </button>
        <span
          className={`rounded-full px-2.5 py-1 text-[0.7rem] font-semibold ${roleTone(role)}`}
        >
          {roleLabel(role)}
        </span>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
    </form>
  );
}

function RoleSelect({
  userId,
  role,
  onDone,
}: Readonly<{ userId: number; role: Role; onDone: () => void }>) {
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (next: Role) => usersApi.updateUserRole(userId, next),
    onSuccess: () => {
      setError(null);
      onDone();
    },
    onError: (err) => setError(errorText(err, "Update failed")),
  });

  return (
    <div className="flex min-w-[9.5rem] flex-col gap-1">
      <div className="relative">
        <span
          className={`pointer-events-none absolute top-1/2 left-2 z-10 -translate-y-1/2 rounded-full px-1.5 py-0.5 text-[0.65rem] font-bold ${roleTone(role)}`}
          aria-hidden
        >
          {roleLabel(role).slice(0, 1)}
        </span>
        <select
          aria-label="Role"
          className="field-input py-1.5 pr-7 pl-9 text-sm"
          value={role}
          disabled={mutation.isPending}
          onChange={(e) => mutation.mutate(e.target.value as Role)}
        >
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {roleLabel(r)}
            </option>
          ))}
        </select>
      </div>
      {error && <span className="text-xs text-danger">{error}</span>}
    </div>
  );
}

function AssignAgency({
  userId,
  agencyId,
  agencyName,
  onDone,
}: Readonly<{
  userId: number;
  agencyId: number | null;
  agencyName: string | null;
  onDone: () => void;
}>) {
  // Keep the label responsive while the users list refetches after a save.
  const [displayName, setDisplayName] = useState(agencyName);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDisplayName(agencyName);
  }, [agencyId, agencyName]);

  const mutation = useMutation({
    mutationFn: (next: number) => usersApi.updateUserAgency(userId, next),
    onSuccess: () => {
      setError(null);
      onDone();
    },
    onError: (err) => setError(errorText(err, "Update failed")),
  });

  return (
    <div className="flex min-w-[10rem] flex-col gap-1">
      <AgencyCombobox
        value={agencyId}
        valueName={displayName}
        saving={mutation.isPending}
        onSelect={(next) => mutation.mutate(next)}
        onSelectName={setDisplayName}
        placeholder="Unassigned"
      />
      {error && <span className="text-xs text-danger">{error}</span>}
    </div>
  );
}

function Pager({
  page,
  pageSize,
  totalPages,
  total,
  label,
  busy,
  onChange,
}: Readonly<{
  page: number;
  pageSize: number;
  totalPages: number;
  total: number;
  label: string;
  busy?: boolean;
  onChange: (next: number) => void;
}>) {
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const canPrev = page > 1;
  const canNext = page < totalPages;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-ink-soft">
        {total === 0 ? (
          <>No {label}</>
        ) : (
          <>
            Showing <span className="font-semibold text-ink">{from}–{to}</span> of{" "}
            <span className="font-semibold text-ink">{total}</span> {label}
          </>
        )}
        {busy && <span className="ml-2 opacity-70">updating…</span>}
      </p>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange(page - 1)}
          disabled={!canPrev}
          className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink transition hover:bg-mist disabled:cursor-not-allowed disabled:opacity-40"
        >
          ← Prev
        </button>
        <span className="min-w-[4.5rem] text-center text-xs font-semibold text-ink">
          {page} / {totalPages}
        </span>
        <button
          type="button"
          onClick={() => onChange(page + 1)}
          disabled={!canNext}
          className="rounded-lg border border-line px-2.5 py-1.5 text-xs font-semibold text-ink transition hover:bg-mist disabled:cursor-not-allowed disabled:opacity-40"
        >
          Next →
        </button>
      </div>
    </div>
  );
}
