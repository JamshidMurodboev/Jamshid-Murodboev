"use client";
import { useEffect, useState } from "react";
import { AttendanceTable } from "./attendance-table";
import { useLanguage } from "@/context/lang-context";

interface Batch {
  id: string;
  name: string;
  status: "ACTIVE" | "CLOSED";
  maxMissed: number;
  maxExcused: number;
  noteText: string | null;
}

interface AttendanceClientProps {
  isAdmin: boolean;
  initialBatchId?: string;
}

export function AttendanceClient({ isAdmin, initialBatchId }: AttendanceClientProps) {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [selectedId, setSelectedId] = useState<string>(initialBatchId ?? "");
  const [loading, setLoading] = useState(true);
  const { t } = useLanguage();

  useEffect(() => {
    fetch("/api/batches")
      .then((r) => r.ok ? r.json() : [])
      .then((data: Batch[]) => {
        const list = Array.isArray(data) ? data : [];
        setBatches(list);
        if (!selectedId && list.length > 0) {
          const active = list.find((b) => b.status === "ACTIVE") ?? list[0];
          setSelectedId(active.id);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const selected = batches.find((b) => b.id === selectedId);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t.attendance.title}</h1>
        {!loading && batches.length > 0 && (
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="flex h-9 rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm w-full sm:w-auto sm:min-w-[200px]"
          >
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} {b.status === "CLOSED" ? `(${t.batches.closedBatches.toLowerCase()})` : ""}
              </option>
            ))}
          </select>
        )}
      </div>

      {loading && (
        <div className="text-sm text-muted-foreground">{t.common.loading}</div>
      )}

      {!loading && batches.length === 0 && (
        <div className="text-sm text-muted-foreground">{t.batches.noBatches}</div>
      )}

      {!loading && selected && (
        <AttendanceTable
          key={selected.id}
          batchId={selected.id}
          batchName={selected.name}
          isAdmin={isAdmin}
          maxMissed={selected.maxMissed}
          maxExcused={selected.maxExcused}
          noteText={selected.noteText}
        />
      )}
    </div>
  );
}
