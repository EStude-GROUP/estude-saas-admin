"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { platformApi, type BackupEntry, type BackupReport } from "@/lib/platform-api";
import { Table, TableBody, TableCell, TableHead, TableHeader } from "@/components/ui/data-table";
import { TableScrollArea } from "@/components/ui/table-scroll-area";
import { Badge, EmptyState, Notice, PanelLoading, dateOnlyText, dateText, errorText, secondaryClass } from "./console-ui";

const kindLabel: Record<BackupEntry["kind"], string> = {
  database: "Dữ liệu các trường",
  roles: "Phân quyền database",
  other: "Khác",
};

export function bytesText(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toLocaleString("vi-VN", { maximumFractionDigits: unit ? 1 : 0 })} ${units[unit]}`;
}

// Only problems are surfaced; a healthy state needs no banner.
function problemText(report: BackupReport) {
  if (!report.protected) return "Bucket sao lưu chưa bật đủ Object Lock và versioning.";
  if (report.stale)
    return `Không có bản sao lưu được khóa trong ${report.staleAfterHours} giờ qua. Kiểm tra timer sao lưu trên server.`;
  return "";
}

const pageSize = 20;

export function BackupsPanel() {
  const [report, setReport] = useState<BackupReport | null>(null);
  const [page, setPage] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const sequence = useRef(0);

  const load = useCallback(async () => {
    const current = ++sequence.current;
    setBusy(true);
    setError("");
    try {
      const result = await platformApi.backups(page);
      if (current !== sequence.current) return;
      // Lifecycle may expire old versions while a later page is open.
      if (page > 0 && result.total <= page * pageSize) {
        setPage(Math.max(0, Math.ceil(result.total / pageSize) - 1));
        return;
      }
      setReport(result);
    } catch (e) {
      if (current === sequence.current) setError(errorText(e));
    } finally {
      if (current === sequence.current) setBusy(false);
    }
  }, [page]);
  useEffect(() => {
    void load();
  }, [load]);

  const facts = report?.configured
    ? [
        { label: "Bản gần nhất", value: report.latestDatabase ? dateText(report.latestDatabase) : "Chưa có" },
        { label: "Bucket", value: report.bucket ?? "—" },
        { label: "Object Lock", value: report.objectLock === "Enabled" ? "Đã bật" : "Chưa bật" },
        { label: "Versioning", value: report.versioning === "Enabled" ? "Đã bật" : "Chưa bật" },
        { label: "Số bản dữ liệu", value: String(report.databaseCount) },
        { label: "Dung lượng", value: bytesText(report.totalBytes) },
      ]
    : [];

  return (
    <section className="space-y-3">
      {error && <Notice>{error}</Notice>}
      {report?.configured && problemText(report) && <Notice>{problemText(report)}</Notice>}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm shadow-slate-200/20" aria-busy={busy}>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 p-3">
          <h2 className="font-bold">
            Bản sao lưu ngoài server{" "}
            {report?.configured && (
              <span className="ml-2 rounded-full bg-slate-100 px-2 py-1 text-xs font-medium text-slate-500">{report.total}</span>
            )}
          </h2>
          <button type="button" className={secondaryClass} disabled={busy} onClick={() => void load()}>
            <RefreshCw size={16} aria-hidden="true" className={busy ? "animate-spin" : ""} /> Làm mới
          </button>
        </div>
        {facts.length > 0 && (
          <dl className="grid gap-x-6 gap-y-3 border-b border-slate-100 p-4 text-sm sm:grid-cols-3 lg:grid-cols-6">
            {facts.map((fact) => (
              <div key={fact.label} className="min-w-0">
                <dt className="text-xs text-slate-500">{fact.label}</dt>
                <dd className="truncate font-semibold text-slate-800">{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {report?.configured && report.backups.length > 0 && (
          <TableScrollArea className="table-scroll" aria-label="Danh sách bản sao lưu">
            <Table className="min-w-[48rem]">
              <TableHeader className="normal-case tracking-normal">
                <tr>
                  <TableHead>#</TableHead>
                  <TableHead>Thời điểm</TableHead>
                  <TableHead>Loại</TableHead>
                  <TableHead className="text-right">Kích thước</TableHead>
                  <TableHead>Khóa</TableHead>
                  <TableHead>Giữ đến</TableHead>
                </tr>
              </TableHeader>
              <TableBody>
                {report.backups.map((b, index) => (
                  <tr key={`${b.name}-${b.versionId ?? ""}`} className="hover:bg-slate-50/60">
                    <TableCell className="w-14 text-center text-slate-400">{page * pageSize + index + 1}</TableCell>
                    <TableCell className="whitespace-nowrap">{dateText(b.createdAt)}</TableCell>
                    <TableCell>
                      <span className="block font-semibold">{kindLabel[b.kind]}</span>
                      {!b.current && <span className="block text-xs text-slate-500">Đã bị ghi đè, bản khóa vẫn còn</span>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right font-semibold">{bytesText(b.size)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {b.retainUntil ? (
                        <Badge status="ACTIVE" label={b.mode === "COMPLIANCE" ? "Compliance" : "Governance"} />
                      ) : (
                        <Badge status="FAILED" label="Không có khóa" />
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-slate-600">{b.retainUntil ? dateOnlyText(b.retainUntil) : "—"}</TableCell>
                  </tr>
                ))}
              </TableBody>
            </Table>
          </TableScrollArea>
        )}
        {busy && !report && <PanelLoading label="Đang đọc trạng thái sao lưu…" />}
        {report && !report.configured && (
          <EmptyState
            title="Chưa kết nối kho sao lưu"
            description="Đặt BACKUP_S3_REGION, BACKUP_S3_BUCKET và khóa IAM chỉ đọc BACKUP_READER_* cho control API để xem trạng thái tại đây."
          />
        )}
        {report?.configured && !report.backups.length && (
          <EmptyState title="Chưa có bản sao lưu" description="Bản đầu tiên xuất hiện sau lần chạy kế tiếp của timer sao lưu." />
        )}
        {report?.configured && (
          <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
            <span>
              {busy
                ? "Đang tải…"
                : report.total
                  ? `Hiển thị ${page * pageSize + 1}–${Math.min((page + 1) * pageSize, report.total)} / ${report.total} bản sao lưu`
                  : "0 bản sao lưu"}
            </span>
            <div className="flex items-center gap-2">
              <span className="mr-2 text-xs">
                Trang {page + 1} / {Math.max(1, Math.ceil(report.total / pageSize))}
              </span>
              <button className={secondaryClass} disabled={busy || page === 0} onClick={() => setPage((value) => value - 1)}>
                Trước
              </button>
              <button
                className={secondaryClass}
                disabled={busy || (page + 1) * pageSize >= report.total}
                onClick={() => setPage((value) => value + 1)}
              >
                Tiếp
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
