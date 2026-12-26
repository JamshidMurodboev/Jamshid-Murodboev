"use client";
import { useEffect, useRef, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { formatCurrency } from "@/lib/utils";
import { Users, TrendingUp, CreditCard, AlertCircle, Trophy } from "lucide-react";
import { PieChart, Pie, Cell, Legend, Tooltip, ResponsiveContainer } from "recharts";
import { useLanguage } from "@/context/lang-context";

interface BatchRevenue {
  id: string; name: string; status: string;
  studentCount: number; due: number; collected: number;
  outstanding: number; rate: number | null;
}

interface DashboardData {
  totalStudents: number;
  totalDue: number;
  totalCollected: number;
  outstanding: number;
  paymentStatusBreakdown: { paid: number; pending: number; overdue: number };
  winRate: number | null;
  studentsWithResult: number;
  won: number;
  packageBreakdown: Record<string, number>;
  batchRevenue: BatchRevenue[];
}

const PIE_COLORS = ["#6366f1", "#8b5cf6", "#a78bfa", "#c4b5fd", "#ddd6fe"];

export function DashboardClient() {
  const [data, setData] = useState<DashboardData | null>(null);
  const { t } = useLanguage();

  useEffect(() => {
    fetch("/api/dashboard").then((r) => r.json()).then(setData).catch(console.error);
  }, []);

  if (!data) return <DashboardSkeleton />;

  const collectionPct = data.totalDue > 0
    ? Math.round((data.totalCollected / data.totalDue) * 100)
    : 0;

  const packageChartData = Object.entries(data.packageBreakdown).map(([name, value]) => ({ name, value }));

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t.dashboard.title}</h1>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard
          title={t.dashboard.totalStudents}
          value={data.totalStudents.toString()}
          icon={<Users className="h-4 w-4" />}
          color="blue"
        />
        <StatCard
          title={t.dashboard.revenueCollected}
          value={formatCurrency(data.totalCollected)}
          sub={t.dashboard.billed_pct(collectionPct, formatCurrency(data.totalDue))}
          icon={<TrendingUp className="h-4 w-4" />}
          color="green"
        />
        <StatCard
          title={t.dashboard.outstanding}
          value={formatCurrency(data.outstanding)}
          sub={t.dashboard.paymentsDue}
          icon={<CreditCard className="h-4 w-4" />}
          color={data.outstanding > 0 ? "red" : "green"}
          highlight={data.outstanding > 0}
        />
        <StatCard
          title={t.dashboard.winRate}
          value={data.winRate !== null ? `${data.winRate}%` : "—"}
          sub={data.studentsWithResult > 0
            ? `${data.won} of ${data.studentsWithResult} results`
            : t.dashboard.noResultsYet}
          icon={<Trophy className="h-4 w-4" />}
          color="purple"
        />
      </div>

      {data.paymentStatusBreakdown.overdue > 0 && (
        <div className="flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span dangerouslySetInnerHTML={{
            __html: t.dashboard.overdueAlert(data.paymentStatusBreakdown.overdue)
          }} />
        </div>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{t.dashboard.revenueByBatch}</CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {data.batchRevenue.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-muted-foreground">{t.dashboard.noBatchesYet}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead>{t.dashboard.batch}</TableHead>
                  <TableHead className="text-right hidden sm:table-cell">{t.dashboard.students}</TableHead>
                  <TableHead className="text-right hidden md:table-cell">{t.dashboard.billed}</TableHead>
                  <TableHead className="text-right">{t.dashboard.collected}</TableHead>
                  <TableHead className="text-right">{t.dashboard.outstanding}</TableHead>
                  <TableHead className="text-right">{t.dashboard.rate}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.batchRevenue.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium">{b.name}</span>
                        <Badge variant={b.status === "ACTIVE" ? "default" : "secondary"} className="text-xs">
                          {b.status === "ACTIVE" ? t.common.active : t.common.inactive}
                        </Badge>
                      </div>
                    </TableCell>
                    <TableCell className="text-right hidden sm:table-cell">{b.studentCount}</TableCell>
                    <TableCell className="text-right hidden md:table-cell">{b.due > 0 ? formatCurrency(b.due) : "—"}</TableCell>
                    <TableCell className="text-right text-green-600 dark:text-green-400 font-medium">
                      {b.collected > 0 ? formatCurrency(b.collected) : "—"}
                    </TableCell>
                    <TableCell className={`text-right font-medium ${b.outstanding > 0 ? "text-red-600 dark:text-red-400" : "text-muted-foreground"}`}>
                      {b.outstanding > 0 ? formatCurrency(b.outstanding) : "—"}
                    </TableCell>
                    <TableCell className="text-right">
                      {b.rate !== null ? (
                        <span className={`text-xs font-semibold px-1.5 py-0.5 rounded ${
                          b.rate === 100 ? "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400" :
                          b.rate >= 75 ? "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400" :
                          b.rate >= 50 ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400" :
                          "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400"
                        }`}>{b.rate}%</span>
                      ) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
                <TableRow className="border-t-2 bg-muted/20 font-semibold">
                  <TableCell>{t.common.total}</TableCell>
                  <TableCell className="text-right hidden sm:table-cell">{data.totalStudents}</TableCell>
                  <TableCell className="text-right hidden md:table-cell">{formatCurrency(data.totalDue)}</TableCell>
                  <TableCell className="text-right text-green-600 dark:text-green-400">{formatCurrency(data.totalCollected)}</TableCell>
                  <TableCell className={`text-right ${data.outstanding > 0 ? "text-red-600 dark:text-red-400" : ""}`}>
                    {data.outstanding > 0 ? formatCurrency(data.outstanding) : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    {data.totalDue > 0 ? (
                      <span className="text-xs font-semibold">{collectionPct}%</span>
                    ) : "—"}
                  </TableCell>
                </TableRow>
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {packageChartData.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">{t.dashboard.studentsByPackage}</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie
                  data={packageChartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={85}
                  paddingAngle={3}
                  dataKey="value"
                >
                  {packageChartData.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: "hsl(var(--card))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: "6px",
                    fontSize: "12px",
                  }}
                />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: "12px" }} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function useCountUp(target: number, duration = 600) {
  const [display, setDisplay] = useState(0);
  const rafRef = useRef<number>(0);
  useEffect(() => {
    if (target === 0) { setDisplay(0); return; }
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(eased * target));
      if (progress < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [target, duration]);
  return display;
}

function StatCard({ title, value, sub, icon, highlight, color }: {
  title: string; value: string; sub?: string; icon: React.ReactNode;
  highlight?: boolean; color?: "blue" | "green" | "red" | "purple";
}) {
  const iconBg = {
    blue: "bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400",
    green: "bg-green-100 text-green-600 dark:bg-green-900/30 dark:text-green-400",
    red: "bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400",
    purple: "bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400",
  }[color ?? "blue"];

  // Extract leading number for count-up, keep suffix (e.g. "%" or currency symbol+commas)
  const numMatch = value.match(/^([^\d]*)(\d[\d\s,.]*)(.*)$/);
  const rawNum = numMatch ? parseFloat(numMatch[2].replace(/[\s,.]/g, "")) : null;
  const animated = useCountUp(rawNum ?? 0);
  const displayValue = rawNum !== null
    ? value.replace(numMatch![2], animated.toLocaleString())
    : value;

  return (
    <Card className={`hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 ${highlight ? "border-destructive/50" : ""}`}>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
        <span className={`rounded-lg p-2 ${iconBg}`}>{icon}</span>
      </CardHeader>
      <CardContent>
        <p className={`text-2xl font-bold count-up ${highlight ? "text-red-600 dark:text-red-400" : ""}`}>{displayValue}</p>
        {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <Skeleton className="h-8 w-32" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[...Array(4)].map((_, i) => (
          <Card key={i}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-8 w-8 rounded-lg" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-8 w-24" />
              <Skeleton className="mt-2 h-3 w-32" />
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader><Skeleton className="h-5 w-36" /></CardHeader>
        <CardContent className="space-y-2">
          {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}
        </CardContent>
      </Card>
    </div>
  );
}
