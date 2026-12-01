"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import Image from "next/image";
import { ExternalLink, LoaderCircle, Save, Upload } from "lucide-react";
import { renewalPeriod } from "@/lib/console-rules";
import { useUnsavedChanges } from "@/lib/use-unsaved-changes";
import { tenantPortalUrl } from "@/lib/tenant-portal";
import { previewTenantDomains } from "@/lib/tenant-domains";
import { quotaDraft, quotaResources, parseQuotaDraft, type QuotaDraft } from "@/lib/tenant-quota";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { TenantUsagePanel } from "./tenant-usage-panel";
import { DomainProvisionPanel } from "./domain-provision-panel";
import {
  platformApi,
  type Plan,
  type Settings,
  type Subscription,
  type TenantDetail,
  type TenantProfile,
  type TenantUpdate,
  type TenantQuota,
  type Usage,
} from "@/lib/platform-api";
import {
  Badge,
  DiscardChangesDialog,
  Field,
  Modal,
  Notice,
  SuccessNotice,
  dateOnlyText,
  errorText,
  inputClass,
  primaryClass,
  secondaryClass, PanelLoading } from "./console-ui";

type Snapshot = {
  detail: TenantDetail;
  profile: TenantProfile;
  settings: Settings;
  subscription: Subscription;
  usage: Usage[];
  quota: TenantQuota;
};

// Public contact details and the sign-in ticker; only changed ones are sent.
const CONTACT_FIELDS = ["address", "phone", "loginNotice"] as const;

// Covers are camera photos; shrink them in the browser so the settings request
// stays small. The API re-encodes again and enforces its own limits.
const COVER_MAX_SIDE = 1600;
async function coverDataUrl(file: File) {
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error("Không đọc được ảnh bìa."); }
  const scale = Math.min(1, COVER_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Trình duyệt không xử lý được ảnh bìa.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const data = canvas.toDataURL("image/jpeg", 0.82);
  if (!data.startsWith("data:image/jpeg;base64,") || data.length > 1_400_000)
    throw new Error("Ảnh bìa quá lớn sau khi nén. Hãy chọn ảnh khác.");
  return data;
}
export function TenantPanel({
  id,
  plans,
  close,
  updated,
}: {
  id: string;
  plans: Plan[];
  close: () => void;
  updated: () => void;
}) {
  const formId = useId();
  const logoInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState<Snapshot | null>(null);
  const [profile, setProfile] = useState<TenantProfile | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [sub, setSub] = useState<Subscription | null>(null);
  const [quota,setQuota] = useState<QuotaDraft>(quotaDraft({}));
  const [status, setStatus] = useState("");
  const [renew, setRenew] = useState(false),
    [periodStart, setPeriodStart] = useState(""),
    [periodEnd, setPeriodEnd] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true);
  const [error, setError] = useState(""),
    [success, setSuccess] = useState("");
  const [conflict, setConflict] = useState(false);
  const [committed, setCommitted] = useState(false);
  const [confirmReload, setConfirmReload] = useState(false);
  const load = useCallback(async () => {
    const [detail, schoolProfile, branding, subscription, usage, allowance] =
      await Promise.all([
        platformApi.tenant(id),
        platformApi.tenantProfile(id),
        platformApi.settings(id),
        platformApi.subscription(id),
        platformApi.usage(id),
        platformApi.quota(id),
      ]);
    setSaved({
      detail,
      profile: schoolProfile,
      settings: branding,
      subscription,
      usage,
      quota: allowance,
    });
    setProfile(schoolProfile);
    setSettings(branding);
    setSub(subscription);
    setQuota(quotaDraft(allowance.additional));
    setStatus(detail.tenant.status);
    setRenew(false);
    setPeriodStart("");
    setPeriodEnd("");
    setConfirmed(false);
    setConflict(false);
    setCommitted(false);
  }, [id]);
  useEffect(() => {
    let active = true;
    void load()
      .catch((e) => {
        if (active) setError(errorText(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [load]);
  const profileDirty =
    !!profile &&
    !!saved &&
    (profile.name !== saved.profile.name ||
      profile.slug !== saved.profile.slug ||
      profile.baseDomain !== saved.profile.baseDomain);
  const settingsDirty =
    !!settings &&
    !!saved &&
    (settings.displayName !== saved.settings.displayName ||
      settings.primaryColor !== saved.settings.primaryColor ||
      (settings.logoDataUrl ?? "") !== (saved.settings.logoDataUrl ?? "") ||
      (settings.coverDataUrl ?? "") !== (saved.settings.coverDataUrl ?? "") ||
      CONTACT_FIELDS.some((key) => (settings[key] ?? "") !== (saved.settings[key] ?? "")));
  const subDirty =
    !!sub &&
    !!saved &&
    sub.status !== saved.subscription.status;
  const statusDirty = !!saved && status !== saved.detail.tenant.status;
  const quotaDirty = !!saved && quotaResources.some(resource => quota[resource] !== quotaDraft(saved.quota.additional)[resource]);
  const addressDirty =
    !!profile &&
    !!saved &&
    (profile.slug !== saved.profile.slug ||
      profile.baseDomain !== saved.profile.baseDomain ||
      (profileDirty && saved.detail.domains.some(domain =>
        !previewTenantDomains(profile.slug, profile.baseDomain).some(next => next.hostname === domain.hostname))));
  const dirty =
    profileDirty || settingsDirty || subDirty || statusDirty || renew || quotaDirty;
  useUnsavedChanges((dirty && !committed) || busy);
  async function selectLogo(file?: File) {
    if (!file || busy || !settings) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 512 * 1024 || file.size === 0) {
      setError("Chọn ảnh PNG, JPG hoặc WebP, tối đa 512 KB.");
      return;
    }
    setBusy(true); setError(""); setSuccess("");
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("Không đọc được ảnh logo."));
        reader.readAsDataURL(file);
      });
      setSettings((current) => current ? { ...current, logoDataUrl: data } : current);
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }
  async function selectCover(file?: File) {
    if (!file || busy || !settings) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024 || file.size === 0) {
      setError("Chọn ảnh bìa PNG, JPG hoặc WebP, tối đa 10 MB.");
      return;
    }
    setBusy(true); setError(""); setSuccess("");
    try {
      const data = await coverDataUrl(file);
      setSettings((current) => current ? { ...current, coverDataUrl: data } : current);
    } catch (cause) { setError(errorText(cause)); }
    finally { setBusy(false); }
  }
  async function reload() {
    setBusy(true);
    setError("");
    try {
      await load();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (
      !saved ||
      !profile ||
      !settings ||
      !sub ||
      !dirty ||
      busy ||
      committed ||
      conflict
    )
      return;
    if ((addressDirty || statusDirty) && !confirmed) return;
    const changes: TenantUpdate = {};
    if (quotaDirty) {
      try { changes.quota = {additional:parseQuotaDraft(quota),expectedRevision:saved.quota.revision}; }
      catch(cause) { setError(errorText(cause)); return; }
    }
    if (profileDirty)
      changes.profile = {
        name: profile.name,
        slug: profile.slug,
        baseDomain: profile.baseDomain,
        expectedRevision: saved.profile.revision,
      };
    if (settingsDirty)
      changes.settings = {
        displayName: settings.displayName,
        primaryColor: settings.primaryColor,
        expectedRevision: saved.settings.revision,
        ...((settings.logoDataUrl ?? "") !== (saved.settings.logoDataUrl ?? "") ? {logoDataUrl: settings.logoDataUrl ?? ""} : {}),
        ...((settings.coverDataUrl ?? "") !== (saved.settings.coverDataUrl ?? "") ? {coverDataUrl: settings.coverDataUrl ?? ""} : {}),
        ...Object.fromEntries(CONTACT_FIELDS.filter((key) => (settings[key] ?? "") !== (saved.settings[key] ?? "")).map((key) => [key, (settings[key] ?? "").trim()])),
      };
    if (subDirty)
      changes.subscription = {
        planId: saved.subscription.planId,
        status: sub.status,
        expectedRevision: saved.subscription.revision,
      };
    if (statusDirty)
      changes.status = { status, expectedStatus: saved.detail.tenant.status };
    if (renew) {
      try {
        changes.renewal = {
          ...renewalPeriod(
            periodStart,
            periodEnd,
            saved.subscription.periodEnd,
          ),
          expectedRevision: saved.subscription.revision,
        };
      } catch (cause) {
        setError(errorText(cause));
        return;
      }
    }
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      await platformApi.updateTenant(id, changes);
    } catch (e) {
      setError(errorText(e));
      if (e instanceof Error && "status" in e && e.status === 409)
        setConflict(true);
      setBusy(false);
      return;
    }
    // Once committed, a failed refresh must not invite resubmission of a saved edit.
    setCommitted(true);
    updated();
    try {
      await load();
      setSuccess("Đã lưu tất cả thay đổi của trường.");
    } catch {
      setError(
        "Đã lưu thay đổi nhưng chưa tải được dữ liệu mới. Vui lòng tải lại thông tin.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (loading)
    return (
      <Modal title="Quản lý trường" close={close}>
        <PanelLoading label="Đang tải thông tin trường…" />
      </Modal>
    );
  if (!saved || !profile || !settings || !sub)
    return (
      <Modal title="Quản lý trường" close={close}>
        <Notice>{error || "Không tải được trường."}</Notice>
        <button
          className={secondaryClass}
          onClick={() => void reload()}
          disabled={busy}
        >
          Tải lại thông tin
        </button>
      </Modal>
    );
  const { detail, usage } = saved;
  const plan = plans.find((p) => p.id === sub.planId);
  const expired =
    new Date(saved.subscription.periodEnd).getTime() <= Date.now();
  return [
    <Modal
      key="tenant"
      hidden={confirmReload}
      title={detail.tenant.name}
      titleBadge={<Badge status={detail.tenant.status} />}
      size="wide"
      close={close}
      confirmDiscard={dirty && !committed}
      closeDisabled={busy || confirmReload}
      footer={(requestClose) => (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span role="status" className="text-xs text-slate-500">
            {busy
                ? "Đang lưu thay đổi…"
                : dirty && !committed
                  ? "Có thay đổi chưa lưu"
                  : committed
                    ? "Thay đổi đã được lưu"
                    : "Chưa có thay đổi"}
          </span>
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              className={secondaryClass}
              disabled={busy}
              onClick={requestClose}
            >
              Hủy
            </button>
            <button
              form={formId}
              type="submit"
              disabled={busy || !dirty || conflict || committed}
              className={primaryClass}
            >
              {busy ? (
                <LoaderCircle size={16} className="animate-spin" />
              ) : (
                <Save size={16} />
              )}
              {busy ? "Đang lưu…" : "Lưu thay đổi"}
            </button>
          </div>
        </div>
      )}
    >
      <form
        id={formId}
        onSubmit={submit}
        onChange={() => {
          setConflict(false);
          setSuccess("");
        }}
        className="space-y-6"
      >
        {error && <Notice>{error}</Notice>}
        {(conflict || committed) && (
          <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p>
              {conflict
                ? "Chưa lưu thay đổi nào. Dữ liệu có thể đã được cập nhật, địa chỉ bị trùng hoặc gói chưa đáp ứng hạn mức. Bản nháp của bạn vẫn được giữ; có thể tiếp tục kiểm tra hoặc tải lại dữ liệu mới nhất."
                : "Thay đổi đã được lưu. Tải lại thông tin để tiếp tục chỉnh sửa."}
            </p>
            <button
              type="button"
              className={secondaryClass}
              onClick={() => {
                if (dirty && !committed) setConfirmReload(true);
                else void reload();
              }}
              disabled={busy}
            >
              Tải lại thông tin
            </button>
          </div>
        )}
        {success && <SuccessNotice>{success}</SuccessNotice>}
        <fieldset
          disabled={busy || committed}
          className="min-w-0 space-y-6"
        >
          <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-8">
            <div className="min-w-0 space-y-6">
              <section className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/50 p-4 sm:p-5">
                <div className="flex items-center gap-1">
                  <h3 className="font-bold">Thông tin trường</h3>
                  <InfoTooltip label="Giải thích: Thông tin trường" content="Tên trường dùng trong danh sách quản trị SaaS; tên trên cổng trường được chỉnh tại mục Nhận diện trường." />
                </div>
                <Field label="Tên trường">
                  <input
                    value={profile.name}
                    onChange={(e) =>
                      setProfile({ ...profile, name: e.target.value })
                    }
                    required
                    minLength={2}
                    maxLength={150}
                    className={inputClass}
                  />
                </Field>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Subdomain của trường" hint="Subdomain gồm 3–50 chữ thường, số hoặc dấu gạch ngang.">
                    <input
                      value={profile.slug}
                      onChange={(e) => {
                        setProfile({ ...profile, slug: e.target.value });
                        setConfirmed(false);
                      }}
                      required
                      minLength={3}
                      maxLength={50}
                      pattern="[a-z][a-z0-9\-]{1,48}[a-z0-9]"
                      autoCapitalize="none"
                      spellCheck={false}
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Tên miền gốc" hint="Tên miền gốc không kèm giao thức, cổng hoặc đường dẫn.">
                    <input
                      value={profile.baseDomain}
                      onChange={(e) => {
                        setProfile({
                          ...profile,
                          baseDomain: e.target.value,
                        });
                        setConfirmed(false);
                      }}
                      required
                      maxLength={253}
                      autoCapitalize="none"
                      spellCheck={false}
                      className={inputClass}
                    />
                  </Field>
                </div>
                <div className="space-y-1 rounded-xl border border-slate-200 bg-white p-3">
                  <p className="mb-2 text-xs font-semibold">
                    Địa chỉ sau khi lưu
                  </p>
                  {previewTenantDomains(profile.slug, profile.baseDomain).map(
                    (domain) => (
                      <p
                        key={domain.id}
                        className="break-all font-mono text-xs leading-5 text-slate-500"
                      >
                        {domain.hostname}
                      </p>
                    ),
                  )}
                </div>
                <Field label="Trạng thái trường">
                  <select
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value);
                      setConfirmed(false);
                    }}
                    className={inputClass}
                  >
                    <option value="ACTIVE">Hoạt động</option>
                    <option value="SUSPENDED">Tạm khóa</option>
                  </select>
                </Field>
              </section>
              <section className="space-y-3">
                <h3 className="font-bold">Địa chỉ truy cập hiện tại</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {detail.domains.map((domain) => (
                    <a
                      key={domain.hostname}
                      href={tenantPortalUrl(domain.hostname)}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs text-blue-600"
                    >
                      <span className="truncate">{domain.hostname}</span>
                      <ExternalLink size={13} className="shrink-0" />
                    </a>
                  ))}
                </div>
              </section>
            </div>
            <div className="min-w-0 space-y-6">
              <section className="space-y-4">
                <h3 className="font-bold">Nhận diện trường</h3>
                <Field label="Tên hiển thị">
                  <input
                    value={settings.displayName}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        displayName: e.target.value,
                      })
                    }
                    required
                    minLength={2}
                    maxLength={150}
                    className={inputClass}
                  />
                </Field>
                <Field label="Logo trường" hint="PNG, JPG hoặc WebP, tối đa 512 KB.">
                  <div className="flex flex-wrap items-center gap-4">
                    {settings.logoDataUrl ? <Image unoptimized src={settings.logoDataUrl} alt="Logo trường" width={80} height={80} className="size-20 rounded-xl border border-slate-200 bg-white p-1 object-contain" /> : <div className="grid size-20 place-items-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-500">Chưa có logo</div>}
                    <div className="min-w-0 flex-1 space-y-2">
                      <input
                        ref={logoInput}
                        type="file"
                        aria-label="Chọn logo trường"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          void selectLogo(file);
                        }}
                      />
                      <button
                        type="button"
                        className={secondaryClass}
                        onClick={() => logoInput.current?.click()}
                      >
                        <Upload className="size-4" aria-hidden="true" />
                        {settings.logoDataUrl ? "Thay logo" : "Tải logo lên"}
                      </button>
                      {settings.logoDataUrl ? <button type="button" className="text-sm font-semibold text-rose-700" onClick={() => setSettings({ ...settings, logoDataUrl: "" })}>Gỡ logo</button> : null}
                    </div>
                  </div>
                </Field>
                <Field label="Ảnh bìa trường" hint="Hiện phía sau phần đầu trang đăng nhập. Ảnh ngang, tự thu nhỏ còn tối đa 1600px.">
                  <div className="space-y-3">
                    {settings.coverDataUrl ? <Image unoptimized src={settings.coverDataUrl} alt="Ảnh bìa trường" width={320} height={160} className="aspect-[2/1] w-full max-w-sm rounded-xl border border-slate-200 object-cover" /> : <div className="grid aspect-[2/1] w-full max-w-sm place-items-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-500">Chưa có ảnh bìa</div>}
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        ref={coverInput}
                        type="file"
                        aria-label="Chọn ảnh bìa trường"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          void selectCover(file);
                        }}
                      />
                      <button
                        type="button"
                        className={secondaryClass}
                        onClick={() => coverInput.current?.click()}
                      >
                        <Upload className="size-4" aria-hidden="true" />
                        {settings.coverDataUrl ? "Thay ảnh bìa" : "Tải ảnh bìa lên"}
                      </button>
                      {settings.coverDataUrl ? <button type="button" className="text-sm font-semibold text-rose-700" onClick={() => setSettings({ ...settings, coverDataUrl: "" })}>Gỡ ảnh bìa</button> : null}
                    </div>
                  </div>
                </Field>
                <Field label="Địa chỉ" hint="Hiện ở trang đăng nhập giáo viên, học sinh, phụ huynh.">
                  <input
                    value={settings.address ?? ""}
                    onChange={(e) => setSettings({ ...settings, address: e.target.value })}
                    maxLength={255}
                    placeholder="VD: 12 Lê Lợi, Quy Nhơn, Gia Lai"
                    className={inputClass}
                  />
                </Field>
                <Field label="Số điện thoại">
                  <input
                    type="tel"
                    value={settings.phone ?? ""}
                    onChange={(e) => setSettings({ ...settings, phone: e.target.value })}
                    maxLength={30}
                    pattern="[0-9+()\-. ]*"
                    title="Chỉ gồm số, dấu cách và + ( ) - ."
                    placeholder="VD: 0256 3822 123"
                    className={inputClass}
                  />
                </Field>
                <Field label="Thông báo trang đăng nhập" hint="Chạy liên tục ở cuối trang đăng nhập. Để trống để ẩn. Tối đa 500 ký tự.">
                  <textarea
                    value={settings.loginNotice ?? ""}
                    onChange={(e) => setSettings({ ...settings, loginNotice: e.target.value })}
                    maxLength={500}
                    rows={3}
                    placeholder="VD: Học sinh nghỉ lễ Quốc khánh từ 1/9 đến hết 2/9."
                    className={inputClass}
                  />
                </Field>
                <Field label="Màu thương hiệu">
                  <input
                    type="color"
                    value={settings.primaryColor}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        primaryColor: e.target.value,
                      })
                    }
                    className="h-10 w-20 rounded-lg border border-slate-200"
                  />
                </Field>
              </section>
              <section className="space-y-4 border-t border-slate-100 pt-5">
                <h3 className="font-bold">Gói đăng ký</h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Gói dịch vụ" hint="Không thể đổi hoặc nâng cấp gói trực tiếp tại đây. Gói chỉ thay đổi qua quy trình đăng ký và thanh toán.">
                    <input
                      aria-label="Gói dịch vụ hiện tại"
                      value={plans.find((item) => item.id === saved.subscription.planId)?.name || "Gói hiện tại chưa tải được"}
                      readOnly
                      className={`${inputClass} bg-slate-50 text-slate-600`}
                    />
                  </Field>
                  <Field label="Trạng thái đăng ký">
                    <select
                      value={sub.status}
                      onChange={(e) =>
                        setSub({ ...sub, status: e.target.value })
                      }
                      disabled={renew}
                      className={inputClass}
                    >
                      <option value="TRIAL">Dùng thử</option>
                      <option value="ACTIVE">Hoạt động</option>
                      <option value="SUSPENDED">Tạm khóa</option>
                      <option value="EXPIRED">Hết hạn</option>
                    </select>
                  </Field>
                </div>
                <p className="text-xs text-slate-500">
                  Kỳ hiện tại: {dateOnlyText(saved.subscription.periodStart)} —{" "}
                  {dateOnlyText(saved.subscription.periodEnd)}
                </p>
                {expired && (
                  <div className="space-y-3 rounded-xl bg-slate-50 p-4">
                    <div className="flex items-center gap-1">
                    <label className="flex items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        checked={renew}
                        onChange={(e) => {
                          setRenew(e.target.checked);
                          setSub({
                            ...sub,
                            status: e.target.checked
                              ? "ACTIVE"
                              : saved.subscription.status,
                          });
                        }}
                      />
                      Gia hạn kỳ sử dụng
                    </label>
                      <InfoTooltip label="Giải thích: Gia hạn kỳ sử dụng" content="Kỳ mới sẽ có trạng thái Hoạt động sau khi lưu." />
                    </div>
                    {renew && (
                      <>
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Field label="Ngày bắt đầu kỳ mới">
                            <input
                              type="date"
                              required
                              value={periodStart}
                              onChange={(e) => setPeriodStart(e.target.value)}
                              className={inputClass}
                            />
                          </Field>
                          <Field label="Ngày kết thúc kỳ mới">
                            <input
                              type="date"
                              required
                              min={periodStart || undefined}
                              value={periodEnd}
                              onChange={(e) => setPeriodEnd(e.target.value)}
                              className={inputClass}
                            />
                          </Field>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </section>
            </div>
          </div>
          <TenantUsagePanel usage={usage} currentLimits={saved.quota.limits} plan={plan} draft={quota}
            onChange={(resource, value) => setQuota(current => ({ ...current, [resource]: value }))} />
          {(addressDirty || statusDirty) && (
            <section className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
              <h3 className="font-semibold">Xác nhận thay đổi quan trọng</h3>
              {addressDirty && (
                <p>
                  Cả bốn địa chỉ cũ sẽ ngừng truy cập sau khi lưu. Người dùng
                  cần mở địa chỉ mới và đăng nhập lại. Dữ liệu học tập được giữ
                  nguyên. Hệ thống sẽ tự thiết lập DNS và HTTPS nếu đã bật kết nối Cloudflare và Vercel. Địa chỉ mới cần đợi thiết lập hoàn tất.
                </p>
              )}
              {statusDirty && (
                <p>
                  {status === "SUSPENDED"
                    ? "Trường sẽ bị tạm khóa, người dùng không thể truy cập cho đến khi được mở lại."
                    : "Trường sẽ được mở lại quyền truy cập sau khi lưu."}
                </p>
              )}
              <label className="flex items-start gap-2 font-medium">
                <input
                  type="checkbox"
                  required
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-1.5 h-4 w-4 shrink-0"
                />
                Tôi xác nhận thay đổi địa chỉ hoặc trạng thái trường
              </label>
            </section>
          )}
        </fieldset>
      </form>
      <DomainProvisionPanel key={`domains-${saved.profile.revision}`} id={id} disabled={busy || (dirty && !committed)} onChanged={reload} />
    </Modal>,
    confirmReload && (
      <DiscardChangesDialog
        key="discard"
        cancel={() => setConfirmReload(false)}
        discard={() => {
          setConfirmReload(false);
          void reload();
        }}
      />
    ),
  ];
}
