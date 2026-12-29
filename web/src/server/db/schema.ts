import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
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

export const webhookEvents = pgTable(
  "webhook_events",
  {
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    type: text("type").notNull(),
    receivedAt: timestamptz("received_at").notNull().defaultNow(),
    processedAt: timestamptz("processed_at"),
    payload: jsonb("payload"),
  },
  (table) => [primaryKey({ columns: [table.provider, table.eventId] })],
);

export const consents = pgTable(
  "consents",
  {
    id: uuid("id").primaryKey(),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => callParticipants.id),
    purpose: text("purpose").notNull(),
    decision: text("decision").notNull(),
    noticeVersion: text("notice_version").notNull(),
    noticeLocale: text("notice_locale").notNull(),
    adultConfirmed: boolean("adult_confirmed").notNull(),
    decidedAt: timestamptz("decided_at").notNull().defaultNow(),
  },
  (table) => [
    check(
      "consents_purpose_check",
      sql`${table.purpose} in ('recording', 'ai_training')`,
    ),
    check(
      "consents_decision_check",
      sql`${table.decision} in ('granted', 'declined', 'withdrawn')`,
    ),
    check(
      "consents_locale_check",
      sql`${table.noticeLocale} in ('en', 'hi')`,
    ),
    index("consents_participant_purpose_decided_idx").on(
      table.participantId,
      table.purpose,
      table.decidedAt.desc(),
    ),
  ],
);

export const serverRecordings = pgTable(
  "server_recordings",
  {
    id: uuid("id").primaryKey(),
    callId: uuid("call_id")
      .notNull()
      .references(() => calls.id),
    kind: text("kind").notNull(),
    egressId: text("egress_id").notNull().unique(),
    status: text("status").notNull(),
    blobPath: text("blob_path").notNull().unique(),
    startedAt: timestamptz("started_at"),
    endedAt: timestamptz("ended_at"),
    errorCode: text("error_code"),
  },
  (table) => [
    check(
      "server_recordings_kind_check",
      sql`${table.kind} in ('video', 'dual_audio')`,
    ),
    check(
      "server_recordings_status_check",
      sql`${table.status} in ('starting', 'active', 'complete', 'failed')`,
    ),
    index("server_recordings_call_idx").on(table.callId),
  ],
);

export const mediaFiles = pgTable(
  "media_files",
  {
    id: uuid("id").primaryKey(),
    callId: uuid("call_id")
      .notNull()
      .references(() => calls.id),
    participantId: uuid("participant_id").references(() => callParticipants.id),
    kind: text("kind").notNull(),
    source: text("source"),
    blobPath: text("blob_path").notNull().unique(),
    bytes: integer("bytes"),
    durationMs: integer("duration_ms"),
    sampleRate: integer("sample_rate"),
    bitDepth: integer("bit_depth"),
    sha256: text("sha256"),
    isCurrent: boolean("is_current").notNull().default(true),
  },
  (table) => [index("media_files_call_idx").on(table.callId)],
);

export const transcripts = pgTable("transcripts", {
  id: uuid("id").primaryKey(),
  callId: uuid("call_id")
    .notNull()
    .references(() => calls.id),
  version: integer("version").notNull(),
  engine: text("engine").notNull(),
  model: text("model").notNull(),
  status: text("status").notNull(),
  isCurrent: boolean("is_current").notNull().default(true),
  errorCode: text("error_code"),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
});

export const transcriptTurns = pgTable(
  "transcript_turns",
  {
    transcriptId: uuid("transcript_id")
      .notNull()
      .references(() => transcripts.id),
    idx: integer("idx").notNull(),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => callParticipants.id),
    startMs: integer("start_ms").notNull(),
    endMs: integer("end_ms").notNull(),
    text: text("text").notNull(),
    words: jsonb("words"),
    overlaps: boolean("overlaps").notNull().default(false),
  },
  (table) => [primaryKey({ columns: [table.transcriptId, table.idx] })],
);

export const shareLinks = pgTable(
  "share_links",
  {
    id: uuid("id").primaryKey(),
    callId: uuid("call_id")
      .notNull()
      .references(() => calls.id),
    createdBy: text("created_by")
      .notNull()
      .references(() => users.id),
    tokenHash: text("token_hash").notNull().unique(),
    includeVideo: boolean("include_video").notNull().default(false),
    includeAudio: boolean("include_audio").notNull().default(true),
    includeTranscript: boolean("include_transcript").notNull().default(true),
    allowDownload: boolean("allow_download").notNull().default(false),
    expiresAt: timestamptz("expires_at").notNull(),
    revokedAt: timestamptz("revoked_at"),
    viewCount: integer("view_count").notNull().default(0),
    lastViewedAt: timestamptz("last_viewed_at"),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
  },
  (table) => [index("share_links_call_idx").on(table.callId)],
);

export const captureTakes = pgTable(
  "capture_takes",
  {
    id: uuid("id").primaryKey(),
    participantId: uuid("participant_id")
      .notNull()
      .references(() => callParticipants.id),
    takeNo: integer("take_no").notNull(),
    sampleRate: integer("sample_rate").notNull(),
    sampleFormat: text("sample_format").notNull(),
    startedAt: timestamptz("started_at").notNull().defaultNow(),
    finalChunkCount: integer("final_chunk_count"),
    finalFrameCount: integer("final_frame_count"),
    status: text("status").notNull(),
  },
  (table) => [
    unique("capture_takes_participant_take_uidx").on(
      table.participantId,
      table.takeNo,
    ),
    check(
      "capture_takes_status_check",
      sql`${table.status} in ('open', 'closed', 'complete', 'incomplete')`,
    ),
  ],
);

export const captureChunks = pgTable(
  "capture_chunks",
  {
    takeId: uuid("take_id")
      .notNull()
      .references(() => captureTakes.id),
    seq: integer("seq").notNull(),
    firstFrame: bigint("first_frame", { mode: "number" }).notNull(),
    frameCount: integer("frame_count").notNull(),
    bytes: integer("bytes").notNull(),
    sha256: text("sha256").notNull(),
    blobPath: text("blob_path").notNull(),
    confirmedAt: timestamptz("confirmed_at"),
  },
  (table) => [primaryKey({ columns: [table.takeId, table.seq] })],
);

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").primaryKey(),
    callId: uuid("call_id")
      .notNull()
      .references(() => calls.id),
    step: text("step").notNull(),
    status: text("status").notNull(),
    runNo: integer("run_no").notNull().default(1),
    attempts: integer("attempts").notNull().default(0),
    runAfter: timestamptz("run_after").notNull().defaultNow(),
    leaseUntil: timestamptz("lease_until"),
    errorCode: text("error_code"),
    traceId: text("trace_id"),
    startedAt: timestamptz("started_at"),
    finishedAt: timestamptz("finished_at"),
  },
  (table) => [
    unique("jobs_call_step_uidx").on(table.callId, table.step),
    check(
      "jobs_step_check",
      sql`${table.step} in ('assemble', 'align', 'analyse', 'publish_audio', 'transcribe', 'package', 'denoise')`,
    ),
    check(
      "jobs_status_check",
      sql`${table.status} in ('queued', 'running', 'done', 'failed')`,
    ),
  ],
);

export const qualityReports = pgTable("quality_reports", {
  participantId: uuid("participant_id")
    .primaryKey()
    .references(() => callParticipants.id),
  grade: text("grade").notNull(),
  reasons: text("reasons").array().notNull().default(sql`'{}'::text[]`),
  speechMs: integer("speech_ms"),
  snrDb: integer("snr_db"),
  clippedRatio: integer("clipped_ratio"),
  loudnessLufs: integer("loudness_lufs"),
  bandwidthHz: integer("bandwidth_hz"),
  dropoutMs: integer("dropout_ms"),
  bleedDb: integer("bleed_db"),
  alignErrorMs: integer("align_error_ms"),
  squim: jsonb("squim"),
  analyserVersion: text("analyser_version").notNull(),
  createdAt: timestamptz("created_at").notNull().defaultNow(),
});
