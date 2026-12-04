"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, LockKeyhole, RefreshCw, ShieldCheck } from "lucide-react";
import { platformApi, type BackupEntry, type BackupReport } from "@/lib/platform-api";
import { Table, TableBody, TableCell, TableHead, TableHeader } from "@/components/ui/data-table";
import { TableScrollArea } from "@/components/ui/table-scroll-area";
import { EmptyState, Notice, PanelLoading, dateOnlyText, dateText, errorText, secondaryClass } from "./console-ui";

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

function Summary({ report }: { report: BackupReport }) {
  const ok = report.protected && !report.stale;
  const Icon = ok ? ShieldCheck : AlertTriangle;
  return (
    <div className={`flex items-start gap-3 rounded-2xl border p-4 ${ok ? "border-emerald-200 bg-emerald-50/60" : "border-amber-200 bg-amber-50/70"}`}>
      <Icon size={22} aria-hidden="true" className={ok ? "mt-0.5 text-emerald-600" : "mt-0.5 text-amber-600"} />
      <div className="min-w-0 space-y-1 text-sm">
        <p className="font-semibold text-slate-900">
          {!report.protected
            ? "Bucket chưa bật đủ Object Lock và versioning"
            : report.stale
              ? `Không có bản sao lưu được khóa trong ${report.staleAfterHours} giờ qua`
              : "Sao lưu đang hoạt động và được khóa"}
        </p>
        <p className="text-slate-600">
          {report.latestDatabase
            ? `Bản dữ liệu gần nhất: ${dateText(report.latestDatabase)}.`
            : "Chưa có bản dữ liệu nào được khóa."}{" "}
          Sao lưu chạy mỗi ngày lúc 02:15; bản đã khóa không thể bị xóa hoặc ghi đè trước hạn.
        </p>
        {report.stale && report.protected && (
          <p className="text-amber-800">Kiểm tra timer trên server: <code className="rounded bg-white/70 px-1">journalctl -u estude-saas-backup.service</code></p>
        )}
      </div>
    </div>
  );
}

export function BackupsPanel() {
  const [report, setReport] = useState<BackupReport | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      setReport(await platformApi.backups());
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const facts = report?.configured
    ? [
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
      {report?.configured && <Summary report={report} />}
      <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm shadow-slate-200/20" aria-busy={busy}>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 p-3">
          <div>
            <h2 className="font-bold">Bản sao lưu ngoài server</h2>
            <p className="text-xs text-slate-500">Chỉ xem. Tải về và khôi phục thực hiện trên server theo hướng dẫn vận hành.</p>
          </div>
          <button type="button" className={secondaryClass} disabled={busy} onClick={() => void load()}>
            <RefreshCw size={16} aria-hidden="true" className={busy ? "animate-spin" : ""} /> Làm mới
          </button>
        </div>
        {facts.length > 0 && (
          <dl className="grid gap-x-6 gap-y-3 border-b border-slate-100 p-4 text-sm sm:grid-cols-3 lg:grid-cols-5">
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
                  <TableHead>Thời điểm</TableHead>
                  <TableHead>Loại</TableHead>
                  <TableHead className="text-right">Kích thước</TableHead>
                  <TableHead>Khóa</TableHead>
                  <TableHead>Giữ đến</TableHead>
                </tr>
              </TableHeader>
              <TableBody>
                {report.backups.map((b) => (
                  <tr key={`${b.name}-${b.versionId ?? ""}`}>
                    <TableCell className="whitespace-nowrap">{dateText(b.createdAt)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {kindLabel[b.kind]}
                      {!b.current && <span className="ml-2 text-xs text-amber-700">(đã bị ghi đè, bản khóa vẫn còn)</span>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">{bytesText(b.size)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {b.retainUntil ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                          <LockKeyhole size={12} aria-hidden="true" /> {b.mode === "COMPLIANCE" ? "Compliance" : "Governance"}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">Không có khóa</span>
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
        {report?.configured && report.backups.length > 0 && (
          <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">
            Hiển thị {report.backups.length} bản mới nhất. Dòng &quot;Không có khóa&quot; không được tính là bản khôi phục hợp lệ.
          </p>
        )}
      </div>
    </section>
  );
}
