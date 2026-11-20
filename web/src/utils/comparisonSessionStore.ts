import type { ComparisonSession } from "../types/comparisonSession";
import { createComparisonSession } from "../types/comparisonSession";
import { markUserDataInitialized } from "../services/appBackup";

const STORAGE_KEY = "finance-comparison-sessions";

function readAll(): ComparisonSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ComparisonSession[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(sessions: ComparisonSession[]): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions));
  if (sessions.length > 0) markUserDataInitialized();
}

export function loadComparisonSessions(): ComparisonSession[] {
  return readAll().sort(
    (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
  );
}

export function loadComparisonSession(id: string): ComparisonSession | null {
  return readAll().find((s) => s.id === id) ?? null;
}

export function saveComparisonSession(session: ComparisonSession): void {
  const all = readAll();
  const idx = all.findIndex((s) => s.id === session.id);
  const updated = { ...session, updatedAt: new Date().toISOString() };
  if (idx >= 0) {
    all[idx] = updated;
  } else {
    all.unshift(updated);
  }
  writeAll(all);
}

export function deleteComparisonSession(id: string): void {
  writeAll(readAll().filter((s) => s.id !== id));
}

export function createAndSaveSession(name: string): ComparisonSession {
  const session = createComparisonSession(name);
  saveComparisonSession(session);
  return session;
}

export function ensureDefaultSession(): ComparisonSession {
  const existing = loadComparisonSessions();
  if (existing.length > 0) return existing[0]!;
  return createAndSaveSession("Моё первое сравнение");
}
