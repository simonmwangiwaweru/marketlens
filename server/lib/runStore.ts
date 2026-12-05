import fs from "node:fs";
import path from "node:path";
import type {
  AgentError,
  AgentTrace,
  Claim,
  FinalReport,
  MarketAnalysisInput,
  ReportSkeleton,
  ResearchPlan,
  VerificationSummary,
} from "../schemas/index.ts";
import { logger } from "./logger.ts";

export interface StoredRunRecord {
  runId: string;
  reportId: string;
  createdAt: string;
  status: ReportSkeleton["status"];
  input: MarketAnalysisInput;
  plan: ResearchPlan | null;
  claims: Claim[];
  sections: ReportSkeleton["sections"];
  gaps: ReportSkeleton["gaps"];
  summary: VerificationSummary | null;
  finalReport?: FinalReport | null;
  report?: ReportSkeleton;
  agentErrors: AgentError[];
  trace: AgentTrace[];
}

const MAX_STORED_RUNS = 100;
const DATA_DIR = path.resolve(
  process.env.DATA_DIR?.trim() ||
    (process.env.VERCEL
      ? "/tmp/marketlens-data"
      : path.resolve(process.cwd(), "data"))
);
const RUNS_FILE_PATH = path.join(DATA_DIR, "runs.json");
const FIRESTORE_PROJECT_ID = process.env.FIRESTORE_PROJECT_ID?.trim() || "";
const FIRESTORE_ACCESS_TOKEN = process.env.FIRESTORE_ACCESS_TOKEN?.trim() || "";

const runStore = new Map<string, StoredRunRecord>();
let initialized = false;

function ensureDataDir(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function hydrateFromDisk(): void {
  if (initialized) return;
  initialized = true;

  try {
    ensureDataDir();
    if (!fs.existsSync(RUNS_FILE_PATH)) {
      return;
    }
    const raw = fs.readFileSync(RUNS_FILE_PATH, "utf8");
    if (!raw.trim()) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return;

    for (const item of parsed) {
      if (item && typeof item === "object" && typeof (item as StoredRunRecord).runId === "string") {
        const rec = item as StoredRunRecord;
        runStore.set(rec.runId, rec);
      }
    }
    logger.info("runStore", "Hydrated persisted runs from disk", {
      count: runStore.size,
      file: RUNS_FILE_PATH,
    });
  } catch (err) {
    logger.warn("runStore", "Failed to read persisted runs file; starting clean", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

function persistToDisk(): void {
  try {
    ensureDataDir();
    const records = Array.from(runStore.values());
    const tmpPath = `${RUNS_FILE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(records, null, 2), "utf8");
    fs.renameSync(tmpPath, RUNS_FILE_PATH);
  } catch (err) {
    logger.warn("runStore", "Failed to persist runs to disk", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function persistToFirestoreIfConfigured(record: StoredRunRecord): Promise<void> {
  if (!FIRESTORE_PROJECT_ID || !FIRESTORE_ACCESS_TOKEN) {
    return;
  }

  try {
    const docUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      FIRESTORE_PROJECT_ID
    )}/databases/(default)/documents/marketlens_runs/${encodeURIComponent(
      record.runId
    )}`;

    const res = await fetch(docUrl, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${FIRESTORE_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        fields: {
          runId: { stringValue: record.runId },
          reportId: { stringValue: record.reportId },
          createdAt: { stringValue: record.createdAt },
          status: { stringValue: record.status },
          payloadJson: { stringValue: JSON.stringify(record) },
        },
      }),
    });

    if (!res.ok) {
      logger.warn("runStore", "Firestore mirror write returned non-OK status", {
        status: res.status,
        runId: record.runId,
      });
    }
  } catch (err) {
    logger.warn("runStore", "Firestore mirror write failed", {
      runId: record.runId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export function getPersistenceBackendInfo(): {
  primary: "firestore" | "json_file";
  dataDir: string;
} {
  return {
    primary: FIRESTORE_PROJECT_ID && FIRESTORE_ACCESS_TOKEN ? "firestore" : "json_file",
    dataDir: DATA_DIR,
  };
}

export function saveRunRecord(record: StoredRunRecord): void {
  hydrateFromDisk();

  if (runStore.has(record.runId)) {
    runStore.delete(record.runId);
  }
  runStore.set(record.runId, record);

  if (runStore.size > MAX_STORED_RUNS) {
    const oldestKey = runStore.keys().next().value;
    if (oldestKey) {
      runStore.delete(oldestKey);
    }
  }

  persistToDisk();
  void persistToFirestoreIfConfigured(record);
}

export function getRunRecord(runId: string): StoredRunRecord | undefined {
  hydrateFromDisk();
  return runStore.get(runId);
}

export function listRunRecords(): StoredRunRecord[] {
  hydrateFromDisk();
  return Array.from(runStore.values()).reverse();
}
