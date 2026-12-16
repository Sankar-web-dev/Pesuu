import * as SQLite from 'expo-sqlite';
import {
  AchievementItem,
  Conversation,
  FeedbackReport,
  NotificationItem,
  UserSelf,
} from '@/types/api';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('speakmate.db');
      await runMigrations(db);
      return db;
    })();
  }
  return dbPromise;
}

async function runMigrations(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const row = await db.getFirstAsync<{ version: number }>(
    'SELECT MAX(version) as version FROM schema_migrations'
  );
  const currentVersion = row?.version ?? 0;

  if (currentVersion < 1) {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS cached_profile (
        id TEXT PRIMARY KEY,
        user_id TEXT UNIQUE NOT NULL,
        name TEXT NOT NULL,
        username TEXT NOT NULL,
        email TEXT NOT NULL,
        avatar TEXT,
        proficiency_level TEXT,
        communication_goals TEXT NOT NULL DEFAULT '[]',
        profile_json TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cached_conversations (
        id TEXT PRIMARY KEY,
        creator_id TEXT NOT NULL,
        participant_id TEXT,
        title TEXT NOT NULL,
        topic TEXT NOT NULL,
        scheduled_at TEXT NOT NULL,
        duration_seconds INTEGER NOT NULL,
        status TEXT NOT NULL,
        raw_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_cached_conv_sched ON cached_conversations(scheduled_at);
      CREATE INDEX IF NOT EXISTS idx_cached_conv_status ON cached_conversations(status);

      CREATE TABLE IF NOT EXISTS feedback_reports (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        overall_score INTEGER,
        grammar_score INTEGER,
        vocabulary_score INTEGER,
        fluency_score INTEGER,
        sentence_formation_score INTEGER,
        english_usage_score INTEGER,
        speaking_duration REAL DEFAULT 0,
        words_per_minute REAL DEFAULT 0,
        total_words INTEGER DEFAULT 0,
        filler_word_count INTEGER DEFAULT 0,
        transcript TEXT NOT NULL DEFAULT '',
        report_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_reports_user ON feedback_reports(user_id, created_at);

      CREATE TABLE IF NOT EXISTS practice_history (
        id TEXT PRIMARY KEY,
        conversation_id TEXT NOT NULL,
        practice_date TEXT NOT NULL,
        duration_seconds INTEGER NOT NULL DEFAULT 0,
        speaking_duration REAL NOT NULL DEFAULT 0,
        overall_score INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_practice_date ON practice_history(practice_date);

      CREATE TABLE IF NOT EXISTS achievements (
        id TEXT PRIMARY KEY,
        achievement_type TEXT UNIQUE NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        unlocked_at TEXT
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        notification_type TEXT NOT NULL,
        reference_id TEXT,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_notif_created ON notifications(created_at);

      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sync_metadata (
        entity_type TEXT PRIMARY KEY,
        last_synced_at TEXT NOT NULL
      );

      INSERT INTO schema_migrations (version, applied_at) VALUES (1, datetime('now'));
    `);
  }
}

export async function getSetting(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = ?',
    [key]
  );
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, value]
  );
}

export async function cacheUserProfile(user: UserSelf): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO cached_profile (id, user_id, name, username, email, avatar, proficiency_level, communication_goals, profile_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       name = excluded.name,
       username = excluded.username,
       email = excluded.email,
       avatar = excluded.avatar,
       proficiency_level = excluded.proficiency_level,
       communication_goals = excluded.communication_goals,
       profile_json = excluded.profile_json,
       updated_at = excluded.updated_at`,
    [
      user.id,
      user.id,
      user.full_name,
      user.username,
      user.email,
      user.avatar_url ?? 'avatar_1',
      user.proficiency_level ?? '',
      JSON.stringify(user.communication_goals ?? []),
      JSON.stringify(user),
      user.updated_at,
    ]
  );
}

export async function getCachedUserProfile(userId?: string): Promise<UserSelf | null> {
  const db = await getDb();
  const row = userId
    ? await db.getFirstAsync<{ profile_json: string }>(
        'SELECT profile_json FROM cached_profile WHERE user_id = ?',
        [userId]
      )
    : await db.getFirstAsync<{ profile_json: string }>(
        'SELECT profile_json FROM cached_profile ORDER BY updated_at DESC LIMIT 1'
      );
  if (!row) return null;
  try {
    return JSON.parse(row.profile_json) as UserSelf;
  } catch {
    return null;
  }
}

export async function cacheConversations(items: Conversation[]): Promise<void> {
  const db = await getDb();
  for (const conv of items) {
    await db.runAsync(
      `INSERT INTO cached_conversations (id, creator_id, participant_id, title, topic, scheduled_at, duration_seconds, status, raw_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         participant_id = excluded.participant_id,
         title = excluded.title,
         topic = excluded.topic,
         scheduled_at = excluded.scheduled_at,
         duration_seconds = excluded.duration_seconds,
         status = excluded.status,
         raw_json = excluded.raw_json,
         updated_at = excluded.updated_at`,
      [
        conv.id,
        conv.creator_id,
        conv.accepted_by_id ?? null,
        conv.title,
        conv.topic,
        conv.scheduled_at,
        conv.duration_seconds,
        conv.status,
        JSON.stringify(conv),
        conv.created_at,
        conv.updated_at,
      ]
    );
  }
  await setSyncTimestamp('conversations');
}

export async function getCachedConversations(): Promise<Conversation[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ raw_json: string }>(
    'SELECT raw_json FROM cached_conversations ORDER BY scheduled_at DESC'
  );
  return rows
    .map((r) => {
      try {
        return JSON.parse(r.raw_json) as Conversation;
      } catch {
        return null;
      }
    })
    .filter((x): x is Conversation => x !== null);
}

export async function cacheFeedbackReports(reports: FeedbackReport[]): Promise<void> {
  const db = await getDb();
  for (const rep of reports) {
    await db.runAsync(
      `INSERT INTO feedback_reports (
         id, conversation_id, user_id, overall_score,
         grammar_score, vocabulary_score, fluency_score, sentence_formation_score, english_usage_score,
         speaking_duration, words_per_minute, total_words, filler_word_count,
         transcript, report_json, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         overall_score = excluded.overall_score,
         grammar_score = excluded.grammar_score,
         vocabulary_score = excluded.vocabulary_score,
         fluency_score = excluded.fluency_score,
         sentence_formation_score = excluded.sentence_formation_score,
         english_usage_score = excluded.english_usage_score,
         speaking_duration = excluded.speaking_duration,
         words_per_minute = excluded.words_per_minute,
         total_words = excluded.total_words,
         filler_word_count = excluded.filler_word_count,
         transcript = excluded.transcript,
         report_json = excluded.report_json,
         updated_at = excluded.updated_at`,
      [
        rep.id,
        rep.conversation_id,
        rep.user_id,
        rep.overall_score ?? null,
        rep.scores?.grammar ?? null,
        rep.scores?.vocabulary ?? null,
        rep.scores?.fluency ?? null,
        rep.scores?.sentence_formation ?? null,
        rep.scores?.english_usage ?? null,
        rep.metrics?.speaking_duration_seconds ?? 0,
        rep.metrics?.words_per_minute ?? 0,
        rep.metrics?.total_words ?? 0,
        rep.metrics?.filler_word_count ?? 0,
        rep.transcript ?? '',
        JSON.stringify(rep),
        rep.created_at,
        rep.updated_at,
      ]
    );

    await db.runAsync(
      `INSERT INTO practice_history (id, conversation_id, practice_date, duration_seconds, speaking_duration, overall_score)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         duration_seconds = excluded.duration_seconds,
         speaking_duration = excluded.speaking_duration,
         overall_score = excluded.overall_score`,
      [
        rep.session_id,
        rep.conversation_id,
        rep.created_at.slice(0, 10),
        Math.round(rep.metrics?.session_duration_seconds ?? 0),
        rep.metrics?.speaking_duration_seconds ?? 0,
        rep.overall_score ?? null,
      ]
    );
  }
  await setSyncTimestamp('feedback_reports');
}

export async function getCachedFeedbackReports(userId: string): Promise<FeedbackReport[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ report_json: string }>(
    'SELECT report_json FROM feedback_reports WHERE user_id = ? ORDER BY created_at DESC',
    [userId]
  );
  return rows
    .map((r) => {
      try {
        return JSON.parse(r.report_json) as FeedbackReport;
      } catch {
        return null;
      }
    })
    .filter((x): x is FeedbackReport => x !== null);
}

export async function getCachedFeedbackReportById(
  reportId: string,
  userId: string
): Promise<FeedbackReport | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ report_json: string }>(
    'SELECT report_json FROM feedback_reports WHERE (id = ? OR session_id = ?) AND user_id = ?',
    [reportId, reportId, userId]
  );
  if (!row) return null;
  try {
    return JSON.parse(row.report_json) as FeedbackReport;
  } catch {
    return null;
  }
}

export async function cacheAchievements(items: AchievementItem[]): Promise<void> {
  const db = await getDb();
  for (const item of items) {
    await db.runAsync(
      `INSERT INTO achievements (id, achievement_type, title, description, unlocked_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(achievement_type) DO UPDATE SET
         title = excluded.title,
         description = excluded.description,
         unlocked_at = excluded.unlocked_at`,
      [item.type, item.type, item.title, item.description, item.unlocked_at ?? null]
    );
  }
  await setSyncTimestamp('achievements');
}

export async function getCachedAchievements(): Promise<AchievementItem[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    achievement_type: string;
    title: string;
    description: string;
    unlocked_at: string | null;
  }>('SELECT achievement_type, title, description, unlocked_at FROM achievements');
  return rows.map((r) => ({
    type: r.achievement_type,
    title: r.title,
    description: r.description,
    unlocked: Boolean(r.unlocked_at),
    unlocked_at: r.unlocked_at,
  }));
}

export async function cacheNotifications(items: NotificationItem[]): Promise<void> {
  const db = await getDb();
  for (const n of items) {
    await db.runAsync(
      `INSERT INTO notifications (id, title, message, notification_type, reference_id, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET is_read = excluded.is_read`,
      [n.id, n.title, n.message, n.type, n.reference_id ?? null, n.is_read ? 1 : 0, n.created_at]
    );
  }
}

export async function getCachedNotifications(): Promise<NotificationItem[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    title: string;
    message: string;
    notification_type: string;
    reference_id: string | null;
    is_read: number;
    created_at: string;
  }>('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 100');
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    message: r.message,
    type: r.notification_type,
    reference_id: r.reference_id,
    is_read: Boolean(r.is_read),
    created_at: r.created_at,
  }));
}

export async function setSyncTimestamp(entityType: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO sync_metadata (entity_type, last_synced_at) VALUES (?, datetime('now'))
     ON CONFLICT(entity_type) DO UPDATE SET last_synced_at = excluded.last_synced_at`,
    [entityType]
  );
}

export async function getCachedProgressStats(userId: string) {
  const db = await getDb();
  const reports = await getCachedFeedbackReports(userId);
  const scored = reports.filter((r) => typeof r.overall_score === 'number');
  const avg =
    scored.length > 0
      ? Math.round(
          (scored.reduce((acc, r) => acc + (r.overall_score ?? 0), 0) / scored.length) * 10
        ) / 10
      : null;
  const totalPracticeMin =
    Math.round(
      (reports.reduce((acc, r) => acc + (r.metrics?.session_duration_seconds ?? 0), 0) / 60) * 10
    ) / 10;
  const totalSpeakingMin =
    Math.round(
      (reports.reduce((acc, r) => acc + (r.metrics?.speaking_duration_seconds ?? 0), 0) / 60) * 10
    ) / 10;

  return {
    total_conversations: reports.length,
    total_practice_minutes: totalPracticeMin,
    total_speaking_minutes: totalSpeakingMin,
    average_score: avg,
    recent_score: scored[0]?.overall_score ?? null,
    highest_score: scored.length > 0 ? Math.max(...scored.map((s) => s.overall_score ?? 0)) : null,
  };
}

export async function clearAccountCachedData(): Promise<void> {
  const db = await getDb();
  await db.execAsync(`
    DELETE FROM cached_profile;
    DELETE FROM cached_conversations;
    DELETE FROM feedback_reports;
    DELETE FROM practice_history;
    DELETE FROM achievements;
    DELETE FROM notifications;
    DELETE FROM sync_metadata;
  `);
}
