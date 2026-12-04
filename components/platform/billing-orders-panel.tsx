"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { platformApi, type BillingOrder, type Plan } from "@/lib/platform-api";
import { CustomSelect } from "@/components/ui/custom-select";
import { Table, TableBody, TableCell, TableEmptyRow, TableHead, TableHeader, TableLoadingBarRow } from "@/components/ui/data-table";
import { DataTableFooter } from "@/components/ui/data-table-footer";
import { TableScrollArea } from "@/components/ui/table-scroll-area";
import { Badge, Notice, amount, dateText, errorText, secondaryClass } from "./console-ui";

const filters = [
  { value: "", label: "Tất cả" },
  { value: "PENDING", label: "Đang chờ" },
  { value: "PAID", label: "Đã thanh toán" },
  { value: "FAILED", label: "Cần xử lý" },
  { value: "CANCELLED", label: "Đã huỷ" },
  { value: "EXPIRED", label: "Hết hạn" },
];
const kindLabel = { NEW: "Mua mới", RENEW: "Gia hạn", UPGRADE: "Nâng cấp" } as const;
const cycleText = { MONTH: "Tháng", YEAR: "Năm" } as const;

export function BillingOrdersPanel() {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);
  const [orders, setOrders] = useState<BillingOrder[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [selected, setSelected] = useState<BillingOrder | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const sequence = useRef(0);
  const load = useCallback(async () => {
    const current = ++sequence.current;
    setBusy(true);
    setError("");
    try {
      const result = await platformApi.billingOrders(status, page, pageSize);
      if (current !== sequence.current) return;
      if (page > 0 && result.total <= page * pageSize) {
        setPage(Math.max(0, Math.ceil(result.total / pageSize) - 1));
        return;
      }
      setOrders(result.data);
      setTotal(result.total);
    } catch (e) {
      if (current === sequence.current) setError(errorText(e));
    } finally {
      if (current === sequence.current) setBusy(false);
    }
  }, [status, page, pageSize]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    platformApi.plans().then(setPlans).catch(() => undefined);
  }, []);

  async function open(code: number) {
    try {
      setSelected(await platformApi.billingOrder(code));
    } catch (e) {
      setError(errorText(e));
    }
  }
  async function reconcile(code: number) {
    setBusy(true);
    try {
      setSelected((await platformApi.reconcileBillingOrder(code)).data);
      await load();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }

  const planName = (code: string) => plans.find((plan) => plan.code === code)?.name ?? code;
  return (
    <section className="space-y-3">
      {error && <Notice>{error}</Notice>}
      <div className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-card" aria-busy={busy}>
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 p-3">
          <h2 className="font-bold">Danh sách đơn thanh toán</h2>
          <div className="flex flex-wrap items-center gap-2">
            <CustomSelect
              ariaLabel="Lọc theo trạng thái"
              className="w-48"
              value={status}
              onValueChange={(value) => {
                setStatus(value);
                setPage(0);
              }}
              options={filters}
            />
            <button type="button" className={secondaryClass} disabled={busy} onClick={() => void load()}>
              <RefreshCw size={16} aria-hidden="true" className={busy ? "animate-spin" : ""} /> Làm mới
            </button>
          </div>
        </div>
        <TableScrollArea className="min-h-0 shrink" aria-label="Danh sách đơn thanh toán">
          <Table className="min-w-[60rem]">
            <TableHeader className="sticky top-0 z-10 !bg-brand-600 !text-white">
              <tr>
                <TableHead className="w-14 text-center">#</TableHead>
                <TableHead>Mã đơn</TableHead>
                <TableHead>Loại</TableHead>
                <TableHead>Trường / người mua</TableHead>
                <TableHead>Gói</TableHead>
                <TableHead className="text-right">Số tiền</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>Tạo lúc</TableHead>
              </tr>
            </TableHeader>
            <TableBody>
              {busy ? <TableLoadingBarRow colSpan={8} /> : null}
              {!busy && orders.length === 0 ? (
                <TableEmptyRow colSpan={8} message="Chưa có đơn hàng. Đơn xuất hiện ở đây ngay khi khách bắt đầu thanh toán." />
              ) : (
                orders.map((o, index) => (
                  <tr
                    key={o.orderCode}
                    className="cursor-pointer transition hover:bg-slate-50/70 focus-visible:bg-blue-50 focus-visible:outline-none"
                    tabIndex={0}
                    onClick={() => void open(o.orderCode)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        void open(o.orderCode);
                      }
                    }}
                  >
                    <TableCell className="text-center text-xs text-slate-400">{page * pageSize + index + 1}</TableCell>
                    <TableCell className="whitespace-nowrap"><span className="font-mono text-xs font-semibold text-brand-700">{o.orderCode}</span></TableCell>
                    <TableCell className="whitespace-nowrap">{kindLabel[o.kind]}</TableCell>
                    <TableCell>
                      <span className="block font-bold text-slate-900">{o.schoolName ?? o.slug ?? o.contactName ?? "—"}</span>
                      <span className="block text-xs text-slate-500">{o.contactEmail}</span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <span className="font-medium">{planName(o.planCode)}</span>
                      <span className="text-slate-500"> · {cycleText[o.cycle]}</span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right font-semibold">{amount(o.amount)} ₫</TableCell>
                    <TableCell>
                      <Badge status={o.status} />
                      {o.fulfilmentStatus === "FAILED" && <span className="ml-2"><Badge status="FAILED" label="Cần xử lý" /></span>}
                      {o.status === "PAID" && o.kind === "NEW" && o.fulfilmentStatus === "NONE" && !o.slug && <span className="ml-2 text-xs text-blue-700">Chờ khách thiết lập trường</span>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-slate-600">{dateText(o.createdAt)}</TableCell>
                  </tr>
                ))
              )}
            </TableBody>
          </Table>
        </TableScrollArea>
        <DataTableFooter
          className="shrink-0 bg-white"
          rowCount={orders.length}
          totalItems={total}
          itemLabel="đơn"
          page={page + 1}
          totalPages={Math.max(1, Math.ceil(total / pageSize))}
          pageSize={pageSize}
          disabled={busy}
          onPageChange={(next) => setPage(next - 1)}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(0);
          }}
        />
      </div>
      {selected && (
        <aside className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm" aria-label={`Chi tiết đơn ${selected.orderCode}`}>
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-semibold">Đơn {selected.orderCode}</h3>
            <div className="flex gap-2">
              <button type="button" className={secondaryClass} disabled={busy} onClick={() => void reconcile(selected.orderCode)}>Đối chiếu với PayOS</button>
              <button type="button" className={secondaryClass} onClick={() => setSelected(null)}>Đóng</button>
            </div>
          </div>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
            <div><dt className="text-slate-500">Giá niêm yết</dt><dd>{amount(selected.listAmount)} ₫</dd></div>
            <div><dt className="text-slate-500">Khấu trừ nâng cấp</dt><dd>{amount(selected.creditAmount)} ₫</dd></div>
            <div><dt className="text-slate-500">Người mua</dt><dd>{selected.contactName} · {selected.contactEmail}</dd></div>
            <div><dt className="text-slate-500">Kích hoạt</dt><dd>{selected.status === "PAID" && selected.kind === "NEW" && selected.fulfilmentStatus === "NONE" && !selected.slug ? "Chờ khách thiết lập trường" : selected.fulfilmentStatus}{selected.fulfilmentError ? ` — ${selected.fulfilmentError}` : ""}</dd></div>
            {selected.paidAt && <div><dt className="text-slate-500">Thanh toán lúc</dt><dd>{dateText(selected.paidAt)}</dd></div>}
            {selected.periodEnd && <div><dt className="text-slate-500">Hiệu lực đến</dt><dd>{dateText(selected.periodEnd)}</dd></div>}
          </dl>
          {selected.fulfilmentStatus === "FAILED" && (
            <Notice>Đã nhận tiền nhưng chưa kích hoạt tự động. Xử lý thủ công (tạo trường/đổi gói trong trang Trường học) hoặc hoàn tiền qua PayOS, rồi ghi chú lại.</Notice>
          )}
          {!!selected.payments?.length && (
            <table className="w-full text-left text-xs">
              <thead className="text-slate-500"><tr><th scope="col">Nguồn</th><th scope="col">Tham chiếu</th><th scope="col">Số tiền</th><th scope="col">Kết quả</th></tr></thead>
              <tbody>
                {selected.payments.map((p) => (
                  <tr key={`${p.source}-${p.reference}`}><td>{p.source}</td><td className="font-mono">{p.reference}</td><td>{amount(p.amount)}</td><td>{p.outcome}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </aside>
      )}
    </section>
  );
}
