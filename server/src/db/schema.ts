//Drizzle (mysql2) schema for the Campaign Review & Approval System


import {
  mysqlTable,
  int,
  varchar,
  text,
  mysqlEnum,
  timestamp,
  char,
  index,
  uniqueIndex,
  type AnyMySqlColumn,
} from "drizzle-orm/mysql-core";
import {
  ROLES,
  CONTENT_TYPES,
  CONTENT_STATUSES,
  APPROVAL_ACTIONS,
  MEDIA_TYPES,
  MEDIA_STATUSES,
} from "./constants";

// -- agencies -------------------------------------------------------------
// External review agencies. A brand_reviewer/compliance_reviewer belongs to
// one agency (users.agency_id); a campaign is routed to one agency
// (content.agency_id) at creation time, and only that agency's reviewers
// may act on it (or its ads) at either review stage.
export const agencies = mysqlTable("agencies", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 120 }).notNull().unique(),
  createdAt: timestamp("created_at").defaultNow(),
});

// -- users --------------------------------------------------------------------
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  email: varchar("email", { length: 190 }).notNull().unique(),
  passwordHash: varchar("password_hash", { length: 255 }).notNull(),
  role: mysqlEnum("role", ROLES).notNull(),
  // set only for brand_reviewer/compliance_reviewer; null for creator/admin
  agencyId: int("agency_id").references(() => agencies.id),
  createdAt: timestamp("created_at").defaultNow(),
});

// -- content: campaigns (parent) + ads (child) via self-referential parent_id --
export const content = mysqlTable(
  "content",
  {
    id: int("id").autoincrement().primaryKey(),
    type: mysqlEnum("type", CONTENT_TYPES).notNull(),
    // self-reference: campaign => null, ad => campaign id
    parentId: int("parent_id").references((): AnyMySqlColumn => content.id),
    title: varchar("title", { length: 200 }).notNull(),
    body: text("body"),
    status: mysqlEnum("status", CONTENT_STATUSES).notNull().default("DRAFT"),
    // doubles as the optimistic-concurrency token
    currentVersion: int("current_version").notNull().default(1),
    createdBy: int("created_by")
      .notNull()
      .references(() => users.id),
    // set at campaign creation, copied onto its ads; routes review to one agency
    agencyId: int("agency_id")
      .notNull()
      .references(() => agencies.id),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow().onUpdateNow(),
  },
  (t) => [
    index("idx_content_parent").on(t.parentId),
    index("idx_content_status").on(t.status),
    index("idx_content_agency").on(t.agencyId),
  ]
);

// -- media: live, editable attachments on an AD (mutable only in DRAFT) -------
// storage_key + status are the S3 seam (NULL / 'ready' today).
export const media = mysqlTable(
  "media",
  {
    id: int("id").autoincrement().primaryKey(),
    contentId: int("content_id")
      .notNull()
      .references(() => content.id),
    mediaType: mysqlEnum("media_type", MEDIA_TYPES).notNull(),
    url: varchar("url", { length: 500 }).notNull(),
    storageKey: varchar("storage_key", { length: 500 }), // SEAM
    status: mysqlEnum("status", MEDIA_STATUSES).notNull().default("ready"),
    position: int("position").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [index("idx_media_content").on(t.contentId)]
);

// -- approval_history: immutable audit log, one row per transition -----------
export const approvalHistory = mysqlTable(
  "approval_history",
  {
    id: int("id").autoincrement().primaryKey(),
    contentId: int("content_id")
      .notNull()
      .references(() => content.id),
    actorId: int("actor_id")
      .notNull()
      .references(() => users.id),
    action: mysqlEnum("action", APPROVAL_ACTIONS).notNull(),
    fromState: varchar("from_state", { length: 40 }).notNull(),
    toState: varchar("to_state", { length: 40 }).notNull(),
    stage: varchar("stage", { length: 40 }), // 'brand' | 'compliance' | null for submit
    comment: text("comment"), // required on reject (enforce in app layer)
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [index("idx_hist_content").on(t.contentId)]
);

// -- content_versions: append-only snapshot per submit ------------------------
// payload_hash = SHA-256 of canonical (title + body + media set) — powers no-op guard.
export const contentVersions = mysqlTable(
  "content_versions",
  {
    id: int("id").autoincrement().primaryKey(),
    contentId: int("content_id")
      .notNull()
      .references(() => content.id),
    versionNo: int("version_no").notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    body: text("body"),
    payloadHash: char("payload_hash", { length: 64 }).notNull(),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_content_version").on(t.contentId, t.versionNo),
    index("idx_ver_content").on(t.contentId),
  ]
);

// -- content_version_media: media frozen INTO a version 
export const contentVersionMedia = mysqlTable(
  "content_version_media",
  {
    id: int("id").autoincrement().primaryKey(),
    versionId: int("version_id")
      .notNull()
      .references(() => contentVersions.id),
    mediaType: mysqlEnum("media_type", MEDIA_TYPES).notNull(),
    url: varchar("url", { length: 500 }).notNull(),
    storageKey: varchar("storage_key", { length: 500 }), // frozen S3 key (SEAM)
    position: int("position").notNull().default(0),
  },
  (t) => [index("idx_vermedia_version").on(t.versionId)]
);
