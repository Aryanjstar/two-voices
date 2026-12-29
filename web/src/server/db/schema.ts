import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const timestamptz = (name: string) =>
  timestamp(name, { withTimezone: true, mode: "date" });

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
  updatedAt: timestamptz("updated_at").notNull().defaultNow(),
});

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamptz("access_token_expires_at"),
    refreshTokenExpiresAt: timestamptz("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
    updatedAt: timestamptz("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("accounts_provider_account_uidx").on(
      table.providerId,
      table.accountId,
    ),
    index("accounts_user_id_idx").on(table.userId),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamptz("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
    updatedAt: timestamptz("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (table) => [index("sessions_user_id_idx").on(table.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamptz("expires_at").notNull(),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
    updatedAt: timestamptz("updated_at").notNull().defaultNow(),
  },
  (table) => [index("verifications_identifier_idx").on(table.identifier)],
);

export const rateLimits = pgTable("rate_limits", {
  id: text("id").primaryKey(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const calls = pgTable(
  "calls",
  {
    id: uuid("id").primaryKey(),
    hostUserId: text("host_user_id")
      .notNull()
      .references(() => users.id),
    title: text("title").notNull(),
    kind: text("kind").notNull(),
    language: text("language").notNull(),
    topic: text("topic"),
    keyWords: text("key_words").array().notNull().default(sql`'{}'::text[]`),
    inviteCode: text("invite_code").notNull().unique(),
    inviteExpiresAt: timestamptz("invite_expires_at").notNull(),
    roomName: text("room_name").notNull().unique(),
    status: text("status").notNull(),
    recordingStatus: text("recording_status").notNull(),
    startedAt: timestamptz("started_at"),
    endedAt: timestamptz("ended_at"),
    endReason: text("end_reason"),
    purgeAfter: timestamptz("purge_after"),
    deletedAt: timestamptz("deleted_at"),
    purgedAt: timestamptz("purged_at"),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
    updatedAt: timestamptz("updated_at").notNull().defaultNow(),
  },
  (table) => [
    check("calls_title_len", sql`char_length(${table.title}) between 1 and 120`),
    check("calls_kind_check", sql`${table.kind} in ('sample', 'interview')`),
    check(
      "calls_language_check",
      sql`${table.language} in ('hi', 'hinglish', 'en')`,
    ),
    check(
      "calls_topic_len",
      sql`${table.topic} is null or char_length(${table.topic}) <= 300`,
    ),
    check(
      "calls_status_check",
      sql`${table.status} in ('open', 'live', 'ended', 'cancelled', 'expired')`,
    ),
    check(
      "calls_recording_status_check",
      sql`${table.recordingStatus} in ('none', 'starting', 'recording', 'uploading', 'processing', 'ready', 'partial', 'failed', 'discarded')`,
    ),
    check(
      "calls_end_reason_check",
      sql`${table.endReason} is null or ${table.endReason} in ('host_ended', 'both_left', 'time_limit', 'error')`,
    ),
    index("calls_host_created_idx").on(
      table.hostUserId,
      table.createdAt.desc(),
    ),
    index("calls_recording_status_updated_idx").on(
      table.recordingStatus,
      table.updatedAt,
    ),
    index("calls_purge_after_idx")
      .on(table.purgeAfter)
      .where(sql`${table.purgedAt} is null`),
  ],
);

export const callParticipants = pgTable(
  "call_participants",
  {
    id: uuid("id").primaryKey(),
    callId: uuid("call_id")
      .notNull()
      .references(() => calls.id),
    userId: text("user_id")
      .notNull()
      .references(() => users.id),
    seat: text("seat").notNull(),
    displayName: text("display_name").notNull(),
    captureMode: text("capture_mode"),
    clientInfo: jsonb("client_info"),
    firstJoinedAt: timestamptz("first_joined_at"),
    lastLeftAt: timestamptz("last_left_at"),
    lastSeenAt: timestamptz("last_seen_at"),
  },
  (table) => [
    unique("call_participants_call_user_uidx").on(table.callId, table.userId),
    unique("call_participants_call_seat_uidx").on(table.callId, table.seat),
    check("call_participants_seat_check", sql`${table.seat} in ('a', 'b')`),
    check(
      "call_participants_capture_mode_check",
      sql`${table.captureMode} is null or ${table.captureMode} in ('studio', 'standard')`,
    ),
    index("call_participants_user_call_idx").on(table.userId, table.callId),
  ],
);

export const callEvents = pgTable(
  "call_events",
  {
    id: uuid("id").primaryKey(),
    callId: uuid("call_id")
      .notNull()
      .references(() => calls.id),
    actorParticipantId: uuid("actor_participant_id").references(
      () => callParticipants.id,
    ),
    type: text("type").notNull(),
    occurredAt: timestamptz("occurred_at").notNull().defaultNow(),
    traceId: text("trace_id"),
    data: jsonb("data"),
  },
  (table) => [index("call_events_call_occurred_idx").on(table.callId, table.occurredAt)],
);
