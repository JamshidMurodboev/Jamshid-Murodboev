"use client";
import {
  useEffect, useState, useRef, useCallback, useTransition,
} from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Plus, Pencil, Trash2, Download, AlertTriangle } from "lucide-react";
import { useLanguage } from "@/context/lang-context";
import {
  exportCsv, exportExcel, exportPng, exportPdf,
  MarkValue, ExportLesson, ExportStudent, ExportMark,
  ICON, ICON_COLOR, lessonTitle,
} from "@/lib/attendance-export";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Lesson {
  id: string; number: number; title: string | null; order: number;
  hasAttendance: boolean; assignmentCount: number;
  dueDate?: string | null; dueDate2?: string | null; dueDate3?: string | null;
  assignmentTitle?: string | null; assignmentTitle2?: string | null; assignmentTitle3?: string | null;
}
interface Student {
  id: string;
  fullName: string;
  degree?: string | null;
  packageName?: string | null;
}
interface MarkRecord {
  id?: string;
  lessonId: string;
  studentId: string;
  attendance: MarkValue;
  assignment: MarkValue;
  assignment2: MarkValue;
  assignment3: MarkValue;
}

type MarkField = "attendance" | "assignment" | "assignment2" | "assignment3";

const DEGREE_ORDER: Record<string, number> = { BACHELOR: 0, MASTER: 1, PHD: 2, EXCHANGE: 3 };

function degreeOrder(d?: string | null) {
  return DEGREE_ORDER[d ?? ""] ?? 4;
}

function markKey(lessonId: string, studentId: string) {
  return `${lessonId}-${studentId}`;
}

// ─── Cell component ───────────────────────────────────────────────────────────

function MarkCell({
  value, isAdmin, pending, onClick, onKeyDown, tabIndex, dataCell,
}: {
  value: MarkValue; isAdmin: boolean; pending: boolean;
  onClick: () => void; onKeyDown: (e: React.KeyboardEvent) => void;
  tabIndex: number; dataCell: string;
}) {
  const { t, lang } = useLanguage();
  const icon = value ? ICON[value] : null;
  const color = value ? ICON_COLOR[value] : null;
  const base = "inline-flex h-7 w-7 items-center justify-center rounded-md text-sm font-bold select-none transition-all";
  const interactive = isAdmin
    ? "cursor-pointer hover:ring-2 hover:ring-offset-1 hover:ring-primary/40 focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-primary"
    : "cursor-default";
  return (
    <td className="border border-border/40 text-center px-1 py-1" style={{ minWidth: 40 }}>
      <button
        type="button"
        className={`${base} ${interactive} ${pending ? "opacity-50" : ""}`}
        style={icon ? { background: `${color}20`, color: color!, border: `1.5px solid ${color}50` } : { border: "1.5px solid transparent" }}
        onClick={isAdmin ? onClick : undefined}
        onKeyDown={isAdmin ? onKeyDown : undefined}
        tabIndex={isAdmin ? tabIndex : -1}
        data-cell={dataCell}
        aria-label={value ? t.attendance[`mark${value.charAt(0).toUpperCase()}${value.slice(1)}` as "markDone"] : t.attendance.markEmpty}
      >
        {icon ?? <span className="text-muted-foreground/30 text-xs">·</span>}
      </button>
    </td>
  );
}

// ─── Warning list ─────────────────────────────────────────────────────────────

function WarningList({
  students, lessons, marks, maxMissed, maxExcused,
}: {
  students: Student[]; lessons: Lesson[];
  marks: Map<string, MarkRecord>;
  maxMissed: number; maxExcused: number;
}) {
  const { t, lang } = useLanguage();
  interface Entry {
    student: Student;
    type: "missed" | "excused";
    lessonTitles: string[];
    isExpel: boolean;
  }

  const entries: Entry[] = [];
  for (const s of students) {
    const missedLessons: string[] = [];
    const excusedLessons: string[] = [];
    for (const l of lessons) {
      const m = marks.get(markKey(l.id, s.id));
      const fields: MarkField[] = [];
      if (l.hasAttendance !== false) fields.push("attendance");
      if ((l.assignmentCount ?? 1) >= 1) fields.push("assignment");
      if ((l.assignmentCount ?? 1) >= 2) fields.push("assignment2");
      if ((l.assignmentCount ?? 1) >= 3) fields.push("assignment3");
      const missedF = fields.filter((f) => m?.[f] === "missed");
      const excusedF = fields.filter((f) => m?.[f] === "excused");
      function wlLabel(f: MarkField) { return f === "attendance" ? "Davomat" : f === "assignment" ? "Topshiriq" : f === "assignment2" ? "Topshiriq 2" : "Topshiriq 3"; }
      if (missedF.length > 0) missedLessons.push(`${lessonTitle(l, lang)} (${missedF.map(wlLabel).join(", ")})`);
      if (excusedF.length > 0) excusedLessons.push(`${lessonTitle(l, lang)} (${excusedF.map(wlLabel).join(", ")})`);
    }
    const mc = missedLessons.length;
    const ec = excusedLessons.length;
    const expelMissed = mc >= maxMissed;
    const expelExcused = ec >= maxExcused;
    if (mc > 0) {
      entries.push({ student: s, type: "missed", lessonTitles: missedLessons, isExpel: expelMissed });
    }
    if (ec > 0) {
      entries.push({ student: s, type: "excused", lessonTitles: excusedLessons, isExpel: expelExcused });
    }
  }

  if (entries.length === 0) return null;

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">{t.attendance.warningSectionTitle}</h3>
      <div className="rounded-md border overflow-x-auto">
        <table className="text-sm w-full">
          <thead>
            <tr className="bg-amber-50 dark:bg-amber-950/20 border-b text-left">
              <th className="px-3 py-2 font-medium w-6">#</th>
              <th className="px-3 py-2 font-medium">{t.attendance.warningColStudent}</th>
              <th className="px-3 py-2 font-medium">{t.attendance.warningColType}</th>
              <th className="px-3 py-2 font-medium">{t.attendance.warningColLessons}</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry, i) => (
              <tr key={`${entry.student.id}-${entry.type}`} className={i % 2 === 0 ? "bg-background" : "bg-muted/20"}>
                <td className="px-3 py-2 text-muted-foreground text-xs">{i + 1}</td>
                <td className="px-3 py-2 font-medium">
                  {entry.student.fullName}
                  {entry.isExpel && (
                    <Badge variant="destructive" className="ml-2 text-xs px-1.5 py-0">
                      {t.attendance.expelBadge}
                    </Badge>
                  )}
                </td>
                <td className="px-3 py-2">
                  {entry.type === "missed" ? (
                    <span className="font-bold text-[#d64545]">✕</span>
                  ) : (
                    <span className="font-bold text-[#e0a526]">!</span>
                  )}
                </td>
                <td className="px-3 py-2 text-muted-foreground">
                  {entry.lessonTitles.join(", ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ─── Export layout ────────────────────────────────────────────────────────────

function ExportLayout({
  lessons, students, marks, batchName, maxMissed, maxExcused, noteText,
}: {
  lessons: Lesson[]; students: Student[];
  marks: Map<string, MarkRecord>; batchName: string;
  maxMissed: number; maxExcused: number; noteText?: string | null;
}) {
  const { t, lang } = useLanguage();
  const note = noteText ?? t.attendance.noteDefault(maxMissed, maxExcused);
  const HEADER_BG = "#4f5d3a";
  const HEADER_FG = "#ffffff";

  function lFields(l: Lesson): MarkField[] {
    const f: MarkField[] = [];
    if (l.hasAttendance !== false) f.push("attendance");
    const ac = l.assignmentCount ?? 1;
    if (ac >= 1) f.push("assignment");
    if (ac >= 2) f.push("assignment2");
    if (ac >= 3) f.push("assignment3");
    return f;
  }

  function studentCounts(s: Student) {
    let missed = 0, excused = 0;
    for (const l of lessons) {
      const m = marks.get(markKey(l.id, s.id));
      for (const f of lFields(l)) {
        if (m?.[f] === "missed") missed++;
        if (m?.[f] === "excused") excused++;
      }
    }
    return { missed, excused };
  }

  return (
    <div style={{ width: 1600, background: "#faf7f2", color: "#1a1a1a", fontFamily: "'Segoe UI', Arial, sans-serif", padding: "30px 36px 48px", boxSizing: "border-box" }}>
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 26, fontWeight: 700, color: "#1a1a1a" }}>{t.attendance.title}</div>
        <div style={{ fontSize: 17, color: "#555", marginTop: 4 }}>{batchName}</div>
      </div>
      <div>
        <table style={{ borderCollapse: "collapse", width: "100%", background: "#fff", borderRadius: 8, boxShadow: "0 2px 16px rgba(0,0,0,0.10)", fontSize: 16 }}>
          <thead>
            <tr>
              <th rowSpan={2} style={{ background: HEADER_BG, color: HEADER_FG, padding: "8px 10px", textAlign: "center", border: "1px solid rgba(255,255,255,0.15)", width: 42 }}>№</th>
              <th rowSpan={2} style={{ background: HEADER_BG, color: HEADER_FG, padding: "8px 12px", textAlign: "left", border: "1px solid rgba(255,255,255,0.15)", minWidth: 200 }}>{t.attendance.colName}</th>
              {lessons.map((l) => (
                <th key={l.id} colSpan={lFields(l).length || 1} style={{ background: HEADER_BG, color: HEADER_FG, padding: "8px 4px", textAlign: "center", border: "1px solid rgba(255,255,255,0.15)" }}>{lessonTitle(l, lang)}</th>
              ))}
            </tr>
            <tr>
              {lessons.map((l) =>
                lFields(l).map((field) => (
                  <th key={`${l.id}-${field}`} style={{ background: HEADER_BG, color: HEADER_FG, padding: "5px 4px", textAlign: "center", fontSize: 12, border: "1px solid rgba(255,255,255,0.15)" }}>
                    {field === "attendance" ? "D" : field === "assignment" ? "T" : field === "assignment2" ? "T2" : "T3"}
                  </th>
                ))
              )}
            </tr>
          </thead>
          <tbody>
            {students.map((s, i) => {
              const { missed, excused } = studentCounts(s);
              const expel = missed >= maxMissed || excused >= maxExcused;
              const warn = !expel && (missed === maxMissed - 1 || excused === maxExcused - 1);
              const rowBg = expel ? "#FEF2F2" : warn ? "#FFFBEB" : i % 2 === 0 ? "#fff" : "#f9f9f6";
              return (
                <tr key={s.id} style={{ background: rowBg }}>
                  <td style={{ textAlign: "center", padding: "6px", border: "1px solid #e5e5e5", color: "#666", fontSize: 15 }}>{i + 1}</td>
                  <td style={{ padding: "6px 10px", border: "1px solid #e5e5e5", fontWeight: 500 }}>
                    {s.fullName}
                    {expel && <span style={{ marginLeft: 6, fontSize: 13, color: "#d64545", fontWeight: 700 }}>⚠ {t.attendance.expelBadge}</span>}
                    {warn && <span style={{ marginLeft: 6, fontSize: 13, color: "#e0a526", fontWeight: 700 }}>! {t.attendance.warningBadge}</span>}
                  </td>
                  {lessons.map((l) => {
                    const m = marks.get(markKey(l.id, s.id));
                    return lFields(l).map((field) => {
                      const v = m?.[field] ?? null;
                      return <td key={`${l.id}-${field}`} style={{ textAlign: "center", padding: "5px 2px", border: "1px solid #e5e5e5", color: v ? ICON_COLOR[v] : "#ccc", fontWeight: 700, fontSize: 16 }}>{v ? ICON[v] : "·"}</td>;
                    });
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 14 }}>
        <div style={{ display: "flex", gap: 20, fontSize: 14, color: "#444" }}>
          {(["done", "missed", "excused"] as const).map((v) => (
            <span key={v} style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <span style={{ display: "inline-flex", width: 22, height: 22, alignItems: "center", justifyContent: "center", borderRadius: 4, background: `${ICON_COLOR[v]}20`, color: ICON_COLOR[v], fontWeight: 700, fontSize: 15, border: `1.5px solid ${ICON_COLOR[v]}50` }}>{ICON[v]}</span>
              {v === "done" ? t.attendance.legendDone : v === "missed" ? t.attendance.legendMissed : t.attendance.legendExcused}
            </span>
          ))}
        </div>
        <div style={{ fontSize: 14, color: "#888", fontStyle: "italic" }}>Jamshid.bilan</div>
      </div>
      <div style={{ marginTop: 10, background: "#FEF2F2", border: "1.5px solid #d64545", borderRadius: 8, padding: "8px 14px", fontSize: 14, color: "#b91c1c", fontWeight: 500 }}>
        {note}
      </div>
      <ExportWarningList students={students} lessons={lessons} marks={marks} maxMissed={maxMissed} maxExcused={maxExcused} />
    </div>
  );
}

function ExportWarningList({ students, lessons, marks, maxMissed, maxExcused }: {
  students: Student[]; lessons: Lesson[];
  marks: Map<string, MarkRecord>; maxMissed: number; maxExcused: number;
}) {
  const { t, lang } = useLanguage();
  const entries: { name: string; type: "missed" | "excused"; lessons: string[]; expel: boolean }[] = [];
  function ewlFields(l: Lesson): MarkField[] {
    const f: MarkField[] = [];
    if (l.hasAttendance !== false) f.push("attendance");
    const ac = l.assignmentCount ?? 1;
    if (ac >= 1) f.push("assignment");
    if (ac >= 2) f.push("assignment2");
    if (ac >= 3) f.push("assignment3");
    return f;
  }
  for (const s of students) {
    const ml: string[] = [], el: string[] = [];
    for (const l of lessons) {
      const m = marks.get(markKey(l.id, s.id));
      const fields = ewlFields(l);
      function ewlLabel(f: MarkField) { return f === "attendance" ? "Davomat" : f === "assignment" ? "Topshiriq" : f === "assignment2" ? "Topshiriq 2" : "Topshiriq 3"; }
      const mf = fields.filter((f) => m?.[f] === "missed");
      const ef = fields.filter((f) => m?.[f] === "excused");
      if (mf.length > 0) ml.push(`${lessonTitle(l, lang)} (${mf.map(ewlLabel).join(", ")})`);
      if (ef.length > 0) el.push(`${lessonTitle(l, lang)} (${ef.map(ewlLabel).join(", ")})`);
    }
    if (ml.length > 0) entries.push({ name: s.fullName, type: "missed", lessons: ml, expel: ml.length >= maxMissed });
    if (el.length > 0) entries.push({ name: s.fullName, type: "excused", lessons: el, expel: el.length >= maxExcused });
  }
  if (entries.length === 0) return null;
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6, color: "#1a1a1a", marginTop: 12 }}>{t.attendance.warningSectionTitle}</div>
      <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
        <thead>
          <tr style={{ background: "#FFFBEB" }}>
            <th style={{ border: "1px solid #e5e5e5", padding: "4px 8px", textAlign: "center", width: 28 }}>#</th>
            <th style={{ border: "1px solid #e5e5e5", padding: "4px 10px", textAlign: "left", minWidth: 160 }}>{t.attendance.warningColStudent}</th>
            <th style={{ border: "1px solid #e5e5e5", padding: "4px 8px", textAlign: "center", width: 40 }}>{t.attendance.warningColType}</th>
            <th style={{ border: "1px solid #e5e5e5", padding: "4px 10px", textAlign: "left" }}>{t.attendance.warningColLessons}</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((e, i) => (
            <tr key={i} style={{ background: i % 2 === 0 ? "#fff" : "#fafafa" }}>
              <td style={{ border: "1px solid #e5e5e5", padding: "3px 8px", textAlign: "center", color: "#888" }}>{i + 1}</td>
              <td style={{ border: "1px solid #e5e5e5", padding: "3px 10px", fontWeight: 600 }}>
                {e.name}{e.expel ? " ⚠" : ""}
              </td>
              <td style={{ border: "1px solid #e5e5e5", padding: "3px 8px", textAlign: "center", fontWeight: 700, color: e.type === "missed" ? "#d64545" : "#e0a526" }}>
                {e.type === "missed" ? "✕" : "!"}
              </td>
              <td style={{ border: "1px solid #e5e5e5", padding: "3px 10px", color: "#555" }}>{e.lessons.join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

interface Props {
  batchId: string;
  batchName: string;
  isAdmin: boolean;
  maxMissed?: number;
  maxExcused?: number;
  noteText?: string | null;
}

export function AttendanceTable({
  batchId, batchName, isAdmin,
  maxMissed = 3, maxExcused = 4, noteText,
}: Props) {
  const { toast } = useToast();
  const { t, lang } = useLanguage();

  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [marks, setMarks] = useState<Map<string, MarkRecord>>(new Map());
  const [loading, setLoading] = useState(true);
  const [pendingCells, setPendingCells] = useState<Set<string>>(new Set());

  const [editLesson, setEditLesson] = useState<Lesson | null>(null);
  const [deleteLessonId, setDeleteLessonId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDueDate, setEditDueDate] = useState("");
  const [editDueDate2, setEditDueDate2] = useState("");
  const [editDueDate3, setEditDueDate3] = useState("");
  const [editAssignmentTitle, setEditAssignmentTitle] = useState("");
  const [editAssignmentTitle2, setEditAssignmentTitle2] = useState("");
  const [editAssignmentTitle3, setEditAssignmentTitle3] = useState("");

  // Add lesson dialog
  const [addOpen, setAddOpen] = useState(false);
  const [addTitle, setAddTitle] = useState("");
  const [addHasAttendance, setAddHasAttendance] = useState(true);
  const [addAssignmentCount, setAddAssignmentCount] = useState(1);
  const [addDueDate, setAddDueDate] = useState("");
  const [addDueDate2, setAddDueDate2] = useState("");
  const [addDueDate3, setAddDueDate3] = useState("");
  const [addAssignmentTitle, setAddAssignmentTitle] = useState("");
  const [addAssignmentTitle2, setAddAssignmentTitle2] = useState("");
  const [addAssignmentTitle3, setAddAssignmentTitle3] = useState("");

  const [exporting, setExporting] = useState(false);
  const [captureMode, setCaptureMode] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  const [markDialog, setMarkDialog] = useState<{
    lessonId: string; studentId: string; field: MarkField;
    studentName: string; lessonName: string;
    selectedValue: MarkValue;
  } | null>(null);

  const [, startTransition] = useTransition();

  // ── Load data ──────────────────────────────────────────────────────────────

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [lessonsRes, marksRes, studentsRes] = await Promise.all([
        fetch(`/api/attendance/lessons?batchId=${batchId}`).then((r) => r.json()),
        fetch(`/api/attendance/marks?batchId=${batchId}`).then((r) => r.json()),
        fetch(`/api/students?batchId=${batchId}`).then((r) => r.json()),
      ]);
      setLessons(Array.isArray(lessonsRes) ? lessonsRes : []);

      if (Array.isArray(studentsRes)) {
        const filtered = (studentsRes as {
          id: string; fullName: string;
          degree?: string | null;
          package?: { name: string } | null;
        }[])
          .filter((s) => !/vip/i.test(s.package?.name ?? ""))
          .sort((a, b) => degreeOrder(a.degree) - degreeOrder(b.degree))
          .map((s) => ({ id: s.id, fullName: s.fullName, degree: s.degree, packageName: s.package?.name }));
        setStudents(filtered);
      } else {
        setStudents([]);
      }

      const map = new Map<string, MarkRecord>();
      if (Array.isArray(marksRes)) {
        for (const m of marksRes) map.set(markKey(m.lessonId, m.studentId), {
          ...m,
          assignment2: m.assignment2 ?? null,
          assignment3: m.assignment3 ?? null,
        });
      }
      setMarks(map);
    } catch {
      toast({ title: t.attendance.loadError, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  }, [batchId, toast]);

  useEffect(() => { load(); }, [load]);

  // ── Add lesson ─────────────────────────────────────────────────────────────

  function openAddLesson() {
    setAddTitle("");
    setAddHasAttendance(true);
    setAddAssignmentCount(1);
    setAddDueDate("");
    setAddDueDate2("");
    setAddDueDate3("");
    setAddAssignmentTitle("");
    setAddAssignmentTitle2("");
    setAddAssignmentTitle3("");
    setAddOpen(true);
  }

  async function addLesson() {
    try {
      const res = await fetch("/api/attendance/lessons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          batchId,
          title: addTitle || null,
          hasAttendance: addHasAttendance,
          assignmentCount: addAssignmentCount,
          dueDate: addDueDate || null,
          dueDate2: addAssignmentCount >= 2 ? (addDueDate2 || null) : null,
          dueDate3: addAssignmentCount >= 3 ? (addDueDate3 || null) : null,
          assignmentTitle: addAssignmentCount >= 1 ? (addAssignmentTitle || null) : null,
          assignmentTitle2: addAssignmentCount >= 2 ? (addAssignmentTitle2 || null) : null,
          assignmentTitle3: addAssignmentCount >= 3 ? (addAssignmentTitle3 || null) : null,
        }),
      });
      if (!res.ok) throw new Error();
      const lesson = await res.json();
      setLessons((prev) => [...prev, lesson]);
      setAddOpen(false);
    } catch {
      toast({ title: t.attendance.saveError, variant: "destructive" });
    }
  }

  // ── Edit lesson ────────────────────────────────────────────────────────────

  async function saveLesson() {
    if (!editLesson) return;
    try {
      const res = await fetch(`/api/attendance/lessons/${editLesson.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: editTitle || null,
          dueDate: editDueDate || null,
          dueDate2: editDueDate2 || null,
          dueDate3: editDueDate3 || null,
          assignmentTitle: editAssignmentTitle || null,
          assignmentTitle2: editAssignmentTitle2 || null,
          assignmentTitle3: editAssignmentTitle3 || null,
        }),
      });
      if (!res.ok) throw new Error();
      const updated = await res.json();
      setLessons((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
      setEditLesson(null);
    } catch {
      toast({ title: t.attendance.saveError, variant: "destructive" });
    }
  }

  // ── Delete lesson ──────────────────────────────────────────────────────────

  async function deleteLesson(id: string) {
    try {
      const res = await fetch(`/api/attendance/lessons/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setLessons((prev) => prev.filter((l) => l.id !== id));
      setDeleteLessonId(null);
    } catch {
      toast({ title: t.attendance.saveError, variant: "destructive" });
    }
  }

  // ── Open mark picker ────────────────────────────────────────────────────────

  function openMarkPicker(lessonId: string, studentId: string, field: MarkField) {
    if (!isAdmin) return;
    const key = markKey(lessonId, studentId);
    const currentValue = marks.get(key)?.[field] ?? null;
    const student = students.find((s) => s.id === studentId);
    const lesson = lessons.find((l) => l.id === lessonId);
    setMarkDialog({
      lessonId, studentId, field,
      studentName: student?.fullName ?? "",
      lessonName: `${lessonTitle(lesson ?? { id: "", number: 0, title: null, order: 0 }, lang)} — ${field === "attendance" ? t.attendance.colAttendance : t.attendance.colAssignment}`,
      selectedValue: currentValue,
    });
  }

  function applyMark() {
    if (!markDialog) return;
    const { lessonId, studentId, field, selectedValue: newValue } = markDialog;
    setMarkDialog(null);
    const key = markKey(lessonId, studentId);
    const current = marks.get(key);

    startTransition(() => {
      setMarks((prev) => {
        const next = new Map(prev);
        const existing = next.get(key);
        next.set(key, {
          lessonId, studentId,
          attendance: existing?.attendance ?? null,
          assignment: existing?.assignment ?? null,
          assignment2: existing?.assignment2 ?? null,
          assignment3: existing?.assignment3 ?? null,
          ...existing,
          [field]: newValue,
        });
        return next;
      });
    });

    const cellKey = `${key}-${field}`;
    setPendingCells((p) => new Set(p).add(cellKey));

    fetch("/api/attendance/marks", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lessonId, studentId,
        attendance: field === "attendance" ? newValue : (current?.attendance ?? null),
        assignment: field === "assignment" ? newValue : (current?.assignment ?? null),
        assignment2: field === "assignment2" ? newValue : (current?.assignment2 ?? null),
        assignment3: field === "assignment3" ? newValue : (current?.assignment3 ?? null),
      }),
    })
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((saved: MarkRecord) => {
        setMarks((prev) => { const next = new Map(prev); next.set(key, saved); return next; });
      })
      .catch(() => {
        startTransition(() => {
          setMarks((prev) => {
            const next = new Map(prev);
            const existing = next.get(key);
            if (existing) next.set(key, { ...existing, [field]: current?.[field] ?? null });
            return next;
          });
        });
        toast({ title: t.attendance.saveError, variant: "destructive" });
      })
      .finally(() => {
        setPendingCells((p) => { const next = new Set(p); next.delete(cellKey); return next; });
      });
  }

  // ── Cycle (keyboard) — still available for arrow-key nav ───────────────────

  function cycleMark(lessonId: string, studentId: string, field: MarkField) {
    openMarkPicker(lessonId, studentId, field);
  }

  // ── Keyboard navigation ────────────────────────────────────────────────────

  function handleCellKeyDown(
    e: React.KeyboardEvent, lessonId: string, studentId: string, field: MarkField,
    lessonIdx: number, studentIdx: number
  ) {
    if (e.key === " " || e.key === "Enter") { e.preventDefault(); cycleMark(lessonId, studentId, field); return; }
    const totalCols = lessons.length * 2;
    const colIdx = lessonIdx * 2 + (field === "attendance" ? 0 : 1);
    let nextLesson = lessonIdx, nextField: MarkField = field, nextStudent = studentIdx;
    if (e.key === "ArrowRight") {
      const nc = colIdx + 1;
      if (nc < totalCols) { nextLesson = Math.floor(nc / 2); nextField = nc % 2 === 0 ? "attendance" : "assignment"; }
    } else if (e.key === "ArrowLeft") {
      const nc = colIdx - 1;
      if (nc >= 0) { nextLesson = Math.floor(nc / 2); nextField = nc % 2 === 0 ? "attendance" : "assignment"; }
    } else if (e.key === "ArrowDown") {
      nextStudent = Math.min(studentIdx + 1, students.length - 1);
    } else if (e.key === "ArrowUp") {
      nextStudent = Math.max(studentIdx - 1, 0);
    } else return;
    e.preventDefault();
    const target = document.querySelector(`[data-cell="${lessons[nextLesson]?.id}-${students[nextStudent]?.id}-${nextField}"]`) as HTMLElement | null;
    target?.focus();
  }

  // ── Per-lesson field list ──────────────────────────────────────────────────

  function lessonFields(l: Lesson): MarkField[] {
    const fields: MarkField[] = [];
    if (l.hasAttendance) fields.push("attendance");
    if (l.assignmentCount >= 1) fields.push("assignment");
    if (l.assignmentCount >= 2) fields.push("assignment2");
    if (l.assignmentCount >= 3) fields.push("assignment3");
    return fields;
  }

  function fieldLabel(field: MarkField): string {
    if (field === "attendance") return t.attendance.colAttendance;
    return t.attendance.colAssignment + (field === "assignment2" ? " 2" : field === "assignment3" ? " 3" : "");
  }

  // ── Per-student rule counts ────────────────────────────────────────────────

  function studentStatus(s: Student) {
    let missed = 0, excused = 0;
    for (const l of lessons) {
      const m = marks.get(markKey(l.id, s.id));
      for (const f of lessonFields(l)) {
        if (m?.[f] === "missed") missed++;
        if (m?.[f] === "excused") excused++;
      }
    }
    const expel = missed >= maxMissed || excused >= maxExcused;
    const warn = !expel && (missed === maxMissed - 1 || excused === maxExcused - 1);
    return { expel, warn };
  }

  // ── Export ─────────────────────────────────────────────────────────────────

  function buildExportData() {
    const exportLessons: ExportLesson[] = lessons.map((l) => ({ id: l.id, number: l.number, title: l.title }));
    const exportStudents: ExportStudent[] = students.map((s) => ({ id: s.id, fullName: s.fullName }));
    const exportMarks = new Map<string, ExportMark>();
    marks.forEach((v, k) => { exportMarks.set(k, v); });
    return { batchName, lessons: exportLessons, students: exportStudents, marks: exportMarks, maxMissed, maxExcused, noteText, lang };
  }

  async function handleExport(type: "png" | "pdf" | "excel" | "csv") {
    setExporting(true);
    try {
      if (type === "csv") { exportCsv(buildExportData()); return; }
      if (type === "excel") { await exportExcel(buildExportData()); return; }
      if ((type === "png" || type === "pdf") && exportRef.current) {
        const el = exportRef.current;
        // Switch from fixed to absolute so the browser paints the full element
        // width regardless of viewport size. Fixed elements are clipped to the
        // viewport by the browser's paint engine, so wide tables get cut off.
        // Absolute elements are part of document layout and always fully painted.
        // A full-screen overlay (z-index 99999) hides the flicker from the user.
        el.style.position = "absolute";
        el.style.top = `${window.scrollY}px`;
        el.style.left = "0";
        el.style.zIndex = "99998";
        setCaptureMode(true);
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        try {
          if (type === "png") await exportPng(el);
          else await exportPdf(el);
        } finally {
          el.style.position = "fixed";
          el.style.top = "0";
          el.style.left = "-9999px";
          el.style.zIndex = "1";
          setCaptureMode(false);
        }
      }
    } catch {
      toast({ title: t.attendance.saveError, variant: "destructive" });
    } finally {
      setExporting(false);
    }
  }

  const note = noteText ?? t.attendance.noteDefault(maxMissed, maxExcused);

  if (loading) return <AttendanceSkeleton />;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="text-base font-semibold">{t.attendance.title}</h2>
          <p className="text-sm text-muted-foreground">{batchName}</p>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <Button size="sm" variant="outline" onClick={openAddLesson}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />{t.attendance.addLesson}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" variant="outline" disabled={exporting || students.length === 0}>
                <Download className="mr-1.5 h-3.5 w-3.5" />
                {exporting ? t.attendance.exporting : t.attendance.exportMenu}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => handleExport("png")}>{t.attendance.exportPng}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleExport("pdf")}>{t.attendance.exportPdf}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleExport("excel")}>{t.attendance.exportExcel}</DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleExport("csv")}>{t.attendance.exportCsv}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {lessons.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed py-16 text-center">
          <p className="text-sm text-muted-foreground">{t.attendance.noLessons}</p>
          {isAdmin && (
            <Button size="sm" variant="outline" className="mt-4" onClick={openAddLesson}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />{t.attendance.addLesson}
            </Button>
          )}
        </div>
      ) : (
        <>
          {/* Overdue suggestion banner */}
          {(() => {
            const now = new Date();
            const overdueLessons = lessons.filter((l) => {
              const fields: { field: MarkField; due: string | null | undefined }[] = [];
              if (l.assignmentCount >= 1) fields.push({ field: "assignment", due: l.dueDate });
              if (l.assignmentCount >= 2) fields.push({ field: "assignment2", due: l.dueDate2 });
              if (l.assignmentCount >= 3) fields.push({ field: "assignment3", due: l.dueDate3 });
              return fields.some(({ field, due }) => {
                if (!due) return false;
                const deadline = new Date(due);
                deadline.setHours(23, 59, 59, 999);
                if (deadline >= now) return false;
                return students.some((s) => !marks.get(markKey(l.id, s.id))?.[field]);
              });
            });
            if (overdueLessons.length === 0) return null;
            return (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/50 bg-amber-50 dark:bg-amber-950/20 px-4 py-3 text-sm text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
                <span>
                  <span className="font-medium">Muddati o&apos;tgan topshiriqlar:</span>{" "}
                  {overdueLessons.map((l) => lessonTitle(l, lang)).join(", ")} — ba&apos;zi talabalar uchun baho kiritilmagan. Belgilashni ko&apos;rib chiqing.
                </span>
              </div>
            );
          })()}

          {/* Scrollable table */}
          <div className="overflow-auto rounded-lg border">
            <table className="border-collapse text-sm" style={{ minWidth: "100%" }}>
              <thead>
                <tr>
                  <th rowSpan={2} className="sticky left-0 z-20 bg-[#4f5d3a] text-white border border-white/20 text-center px-2 py-2" style={{ minWidth: 36 }}>
                    {t.attendance.colNum}
                  </th>
                  <th rowSpan={2} className="sticky left-9 z-20 bg-[#4f5d3a] text-white border border-white/20 text-left px-3 py-2" style={{ minWidth: 160 }}>
                    {t.attendance.colName}
                  </th>
                  {lessons.map((l) => {
                    const cols = lessonFields(l).length;
                    return (
                      <th key={l.id} colSpan={cols || 1} className="bg-[#4f5d3a] text-white border border-white/20 text-center px-2 py-2 whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1">
                          <span>{lessonTitle(l, lang)}</span>
                          {isAdmin && (
                            <div className="flex gap-0.5 ml-1">
                              <button type="button" className="rounded p-0.5 hover:bg-white/20 transition-colors" onClick={() => { setEditLesson(l); setEditTitle(l.title ?? ""); setEditDueDate(l.dueDate ? l.dueDate.slice(0, 10) : ""); setEditDueDate2(l.dueDate2 ? l.dueDate2.slice(0, 10) : ""); setEditDueDate3(l.dueDate3 ? l.dueDate3.slice(0, 10) : ""); setEditAssignmentTitle(l.assignmentTitle ?? ""); setEditAssignmentTitle2(l.assignmentTitle2 ?? ""); setEditAssignmentTitle3(l.assignmentTitle3 ?? ""); }}>
                                <Pencil className="h-3 w-3" />
                              </button>
                              <button type="button" className="rounded p-0.5 hover:bg-white/20 transition-colors text-red-300" onClick={() => setDeleteLessonId(l.id)}>
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          )}
                        </div>
                      </th>
                    );
                  })}
                </tr>
                <tr>
                  {lessons.map((l) =>
                    lessonFields(l).map((field) => {
                      const due = field === "attendance" ? null
                        : field === "assignment" ? l.dueDate
                        : field === "assignment2" ? l.dueDate2
                        : l.dueDate3;
                      const dueStr = due ? new Date(due).toLocaleDateString("uz-UZ", { day: "2-digit", month: "short" }) : null;
                      return (
                        <th key={`${l.id}-${field}`} className="bg-[#4f5d3a] text-white border border-white/20 text-center px-1 py-1 text-xs font-normal" style={{ minWidth: 40 }}>
                          <div>{fieldLabel(field)}</div>
                          {dueStr && <div className="text-white/60 font-normal" style={{ fontSize: 10 }}>{dueStr}</div>}
                        </th>
                      );
                    })
                  )}
                </tr>
              </thead>
              <tbody>
                {students.map((s, si) => {
                  const { expel, warn } = studentStatus(s);
                  return (
                    <tr key={s.id} className={expel ? "bg-red-50 dark:bg-red-950/20" : warn ? "bg-amber-50 dark:bg-amber-950/20" : si % 2 === 0 ? "bg-background" : "bg-muted/30"}>
                      <td className="sticky left-0 z-10 border border-border/40 text-center px-2 py-1.5 text-muted-foreground text-xs font-medium bg-inherit">
                        {si + 1}
                      </td>
                      <td className="sticky left-9 z-10 border border-border/40 px-3 py-1.5 font-medium whitespace-nowrap bg-inherit" style={{ minWidth: 160 }}>
                        <div className="flex items-center gap-2">
                          {s.fullName}
                          {expel && (
                            <Badge variant="destructive" className="text-xs px-1.5 py-0 shrink-0">
                              <AlertTriangle className="h-3 w-3 mr-1" />{t.attendance.expelBadge}
                            </Badge>
                          )}
                          {warn && (
                            <Badge className="text-xs px-1.5 py-0 shrink-0 bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border-amber-300">
                              <AlertTriangle className="h-3 w-3 mr-1" />{t.attendance.warningBadge}
                            </Badge>
                          )}
                        </div>
                      </td>
                      {lessons.map((l, li) => {
                        const m = marks.get(markKey(l.id, s.id));
                        const fields = lessonFields(l);
                        return fields.map((field, fi) => (
                          <MarkCell
                            key={`${l.id}-${s.id}-${field}`}
                            value={m?.[field] ?? null}
                            isAdmin={isAdmin}
                            pending={pendingCells.has(`${markKey(l.id, s.id)}-${field}`)}
                            onClick={() => cycleMark(l.id, s.id, field)}
                            onKeyDown={(e) => handleCellKeyDown(e, l.id, s.id, field, li, si)}
                            tabIndex={si * lessons.length * 4 + li * 4 + fi}
                            dataCell={`${l.id}-${s.id}-${field}`}
                          />
                        ));
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Legend */}
          <div className="flex flex-wrap gap-4 text-sm">
            {(["done", "missed", "excused"] as const).map((v) => (
              <span key={v} className="flex items-center gap-1.5">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded font-bold text-xs" style={{ background: `${ICON_COLOR[v]}20`, color: ICON_COLOR[v], border: `1.5px solid ${ICON_COLOR[v]}50` }}>
                  {ICON[v]}
                </span>
                <span className="text-muted-foreground">
                  {v === "done" ? t.attendance.legendDone : v === "missed" ? t.attendance.legendMissed : t.attendance.legendExcused}
                </span>
              </span>
            ))}
          </div>

          {/* Eslatma */}
          <div className="flex items-start gap-2 rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{note}</span>
          </div>

          {/* Warning list */}
          <WarningList
            students={students}
            lessons={lessons}
            marks={marks}
            maxMissed={maxMissed}
            maxExcused={maxExcused}
          />
        </>
      )}

      {/* Full-screen overlay: covers the export element while it's in-viewport during capture */}
      {captureMode && (
        <div aria-hidden="true" style={{ position: "fixed", inset: 0, background: "#000", zIndex: 99999, pointerEvents: "none" }} />
      )}

      {/* Export layout — moved on-screen during capture, hidden behind overlay */}
      <div ref={exportRef} aria-hidden="true" style={{ position: "fixed", top: 0, left: "-9999px", width: 1920, pointerEvents: "none", fontFamily: "'Segoe UI', Arial, sans-serif", zIndex: 1 }}>
        <ExportLayout lessons={lessons} students={students} marks={marks} batchName={batchName} maxMissed={maxMissed} maxExcused={maxExcused} noteText={noteText} />
      </div>

      {/* Mark picker dialog */}
      <Dialog open={!!markDialog} onOpenChange={(o) => !o && setMarkDialog(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{t.attendance.confirmTitle}</DialogTitle>
            {markDialog && (
              <p className="text-sm text-muted-foreground pt-1">
                <span className="font-medium text-foreground">{markDialog.studentName}</span>
                {" · "}{markDialog.lessonName}
              </p>
            )}
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2 py-2">
            {([
              { value: "done" as MarkValue, label: t.attendance.markDone, color: "#3aa655" },
              { value: "missed" as MarkValue, label: t.attendance.markMissed, color: "#d64545" },
              { value: "excused" as MarkValue, label: t.attendance.markExcused, color: "#e0a526" },
              { value: null as MarkValue, label: t.attendance.markEmpty, color: "#888" },
            ] as { value: MarkValue; label: string; color: string }[]).map(({ value, label, color }) => {
              const selected = markDialog?.selectedValue === value;
              return (
                <button
                  key={String(value)}
                  type="button"
                  onClick={() => setMarkDialog((d) => d ? { ...d, selectedValue: value } : d)}
                  className="flex items-center gap-2 rounded-lg border px-3 py-2.5 text-sm transition-all text-left"
                  style={selected ? { borderColor: color, background: `${color}15`, color } : { borderColor: "transparent", background: "var(--muted)", color: "var(--muted-foreground)" }}
                >
                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded font-bold text-xs"
                    style={value ? { background: `${color}20`, color, border: `1.5px solid ${color}50` } : { background: "var(--muted)", border: "1.5px solid var(--border)" }}>
                    {value ? ICON[value] : "·"}
                  </span>
                  <span className="leading-tight">{label}</span>
                </button>
              );
            })}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMarkDialog(null)}>{t.attendance.cancel}</Button>
            <Button onClick={applyMark}>{t.attendance.save}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add lesson dialog */}
      <Dialog open={addOpen} onOpenChange={(o) => !o && setAddOpen(false)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>{t.attendance.addLesson}</DialogTitle></DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="add-lesson-title">{t.attendance.lessonTitle}</Label>
              <Input
                id="add-lesson-title"
                value={addTitle}
                onChange={(e) => setAddTitle(e.target.value)}
                placeholder={t.attendance.lessonDefault(lessons.length + 1)}
              />
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setAddHasAttendance((v) => !v)}
                className={`flex h-6 w-11 items-center rounded-full transition-colors ${addHasAttendance ? "bg-primary" : "bg-muted"}`}
              >
                <span className={`mx-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${addHasAttendance ? "translate-x-5" : "translate-x-0"}`} />
              </button>
              <Label className="cursor-pointer" onClick={() => setAddHasAttendance((v) => !v)}>{t.attendance.colAttendance}</Label>
            </div>
            <div className="space-y-2">
              <Label>{t.attendance.colAssignment}</Label>
              <div className="flex gap-2">
                {[0, 1, 2, 3].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setAddAssignmentCount(n)}
                    className={`flex-1 rounded-md border py-2 text-sm font-medium transition-colors ${addAssignmentCount === n ? "bg-primary text-primary-foreground border-primary" : "bg-background border-border hover:bg-muted"}`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">0 — {t.attendance.colAssignment.toLowerCase()} yo&apos;q</p>
            </div>
            {addAssignmentCount >= 1 && (
              <div className="space-y-2">
                <Label>{addAssignmentCount > 1 ? "Topshiriq 1" : "Topshiriq"}</Label>
                <Input placeholder="Sarlavha (ixtiyoriy)" value={addAssignmentTitle} onChange={(e) => setAddAssignmentTitle(e.target.value)} />
                <Input id="add-due-date" type="date" value={addDueDate} onChange={(e) => setAddDueDate(e.target.value)} />
              </div>
            )}
            {addAssignmentCount >= 2 && (
              <div className="space-y-2">
                <Label>Topshiriq 2</Label>
                <Input placeholder="Sarlavha (ixtiyoriy)" value={addAssignmentTitle2} onChange={(e) => setAddAssignmentTitle2(e.target.value)} />
                <Input id="add-due-date2" type="date" value={addDueDate2} onChange={(e) => setAddDueDate2(e.target.value)} />
              </div>
            )}
            {addAssignmentCount >= 3 && (
              <div className="space-y-2">
                <Label>Topshiriq 3</Label>
                <Input placeholder="Sarlavha (ixtiyoriy)" value={addAssignmentTitle3} onChange={(e) => setAddAssignmentTitle3(e.target.value)} />
                <Input id="add-due-date3" type="date" value={addDueDate3} onChange={(e) => setAddDueDate3(e.target.value)} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)}>{t.attendance.cancel}</Button>
            <Button onClick={addLesson}>{t.attendance.save}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit lesson dialog */}
      <Dialog open={!!editLesson} onOpenChange={(o) => !o && setEditLesson(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>{t.attendance.editLesson}</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-2">
              <Label htmlFor="lesson-title">{t.attendance.lessonTitle}</Label>
              <Input id="lesson-title" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder={editLesson ? t.attendance.lessonDefault(editLesson.number) : ""} />
            </div>
            {(editLesson?.assignmentCount ?? 0) >= 1 && (
              <div className="space-y-2">
                <Label>{(editLesson?.assignmentCount ?? 1) > 1 ? "Topshiriq 1" : "Topshiriq"}</Label>
                <Input placeholder="Sarlavha (ixtiyoriy)" value={editAssignmentTitle} onChange={(e) => setEditAssignmentTitle(e.target.value)} />
                <Input id="edit-due-date" type="date" value={editDueDate} onChange={(e) => setEditDueDate(e.target.value)} />
              </div>
            )}
            {(editLesson?.assignmentCount ?? 0) >= 2 && (
              <div className="space-y-2">
                <Label>Topshiriq 2</Label>
                <Input placeholder="Sarlavha (ixtiyoriy)" value={editAssignmentTitle2} onChange={(e) => setEditAssignmentTitle2(e.target.value)} />
                <Input id="edit-due-date2" type="date" value={editDueDate2} onChange={(e) => setEditDueDate2(e.target.value)} />
              </div>
            )}
            {(editLesson?.assignmentCount ?? 0) >= 3 && (
              <div className="space-y-2">
                <Label>Topshiriq 3</Label>
                <Input placeholder="Sarlavha (ixtiyoriy)" value={editAssignmentTitle3} onChange={(e) => setEditAssignmentTitle3(e.target.value)} />
                <Input id="edit-due-date3" type="date" value={editDueDate3} onChange={(e) => setEditDueDate3(e.target.value)} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditLesson(null)}>{t.attendance.cancel}</Button>
            <Button onClick={saveLesson}>{t.attendance.save}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete lesson alert */}
      <AlertDialog open={!!deleteLessonId} onOpenChange={(o) => !o && setDeleteLessonId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.attendance.deleteConfirm}</AlertDialogTitle>
            <AlertDialogDescription>Bu darsga tegishli barcha belgilar o&apos;chiriladi. Bu amalni bekor qilib bo&apos;lmaydi.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.attendance.cancel}</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteLessonId && deleteLesson(deleteLessonId)} className="bg-destructive text-destructive-foreground">
              {t.attendance.delete}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function AttendanceSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="space-y-1.5">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-36" />
        </div>
        <Skeleton className="h-9 w-32" />
      </div>
      <div className="rounded-lg border overflow-hidden">
        <div className="bg-[#4f5d3a] p-3 flex gap-4">
          {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-4 w-16 bg-white/20" />)}
        </div>
        {[...Array(5)].map((_, i) => (
          <div key={i} className="flex gap-4 p-3 border-t">
            <Skeleton className="h-4 w-6" />
            <Skeleton className="h-4 w-32" />
            {[...Array(4)].map((_, j) => <Skeleton key={j} className="h-4 w-8" />)}
          </div>
        ))}
      </div>
    </div>
  );
}
