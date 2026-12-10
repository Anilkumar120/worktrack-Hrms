"use client";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Activity,
  ArrowDownToLine,
  ArrowUpRight,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  FileHeart,
  FileText,
  FolderOpen,
  HeartPulse,
  LoaderCircle,
  Plus,
  Search,
  ShieldCheck,
  Stethoscope,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";

type AnyRecord = Record<string, any>;
type Props = {
  initialUser: AnyRecord;
  initialData: AnyRecord;
  onNavigate: (tab: string) => void;
};
const todayKey = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
const dateLabel = (value?: string | Date | null) => {
  if (!value) return "—";

  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
};
const statusClass = (status: string) =>
  status === "APPROVED"
    ? "status-green"
    : status === "REJECTED"
      ? "status-red"
      : "status-amber";
const typeLabel: Record<string, string> = {
  TOUR_OD: "Tour / Official Duty",
  COMP_OFF_EARN: "Comp-off earning request",
  ATTENDANCE_REGULARIZE: "Attendance regularization",
  LWP_F_REGULARIZE: "LWP-F attendance regularization",
  PL_F_REGULARIZE: "PL-F attendance regularization",
};
const resourceLabel: Record<string, string> = {
  LIBRARY: "Library",
  POLICY: "Policy",
  FORM: "Form",
  EVENT: "Upcoming event",
  HOLIDAY_CALENDAR: "Holiday calendar",
  PAYROLL_LINK: "Payroll portal",
  MEDICLAIM_INFO: "Mediclaim information",
};

async function api(path: string, method = "GET", body?: AnyRecord) {
  const response = await fetch(path, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

export default function HRPortal({
  initialUser,
  initialData,
  onNavigate,
}: Props) {
  const [data, setData] = useState<AnyRecord | null>(null);
  const [requests, setRequests] = useState<AnyRecord[]>([]);
  const [mediclaim, setMediclaim] = useState<AnyRecord[]>([]);
  const [attendanceCorrections, setAttendanceCorrections] = useState<
    AnyRecord[]
  >([]);
  const [leaveBalance, setLeaveBalance] = useState<AnyRecord>(
    initialData?.leaveBalance || {},
  );
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [search, setSearch] = useState("");
  const [requestForm, setRequestForm] = useState({
    type: "TOUR_OD",
    startDate: todayKey(),
    endDate: todayKey(),
    requestedCheckInAt: "",
    requestedCheckOutAt: "",
    reason: "",
  });
  const [requestRemarks, setRequestRemarks] = useState<Record<string, string>>(
    {},
  );
  const [resourceForm, setResourceForm] = useState({
    type: "POLICY",
    title: "",
    description: "",
    body: "",
    url: "",
    startsAt: "",
    endsAt: "",
  });
  const [mediclaimForm, setMediclaimForm] = useState({
    userId: "",
    insurer: "",
    policyNumber: "",
    coverageAmount: "",
    validFrom: "",
    validUntil: "",
    dependents: "",
    remarks: "",
  });
  const [medicalFile, setMedicalFile] = useState<File | null>(null);
  const [resourceFile, setResourceFile] = useState<File | null>(null);
  const [showResourceForm, setShowResourceForm] = useState(false);
  const [showMediclaimForm, setShowMediclaimForm] = useState(false);

  const hr = ["SUPER_ADMIN", "ADMIN", "HR"].includes(initialUser.role);
  const manager = initialUser.role === "MANAGER";
  const canReview = hr || manager;
  const employeeMatches = useMemo(
    () =>
      (data?.employees || []).filter((employee: AnyRecord) => {
        const q = search.trim().toLowerCase();
        return (
          !q ||
          [
            employee.name,
            employee.employeeId,
            employee.department,
            employee.designation,
            employee.mobile,
          ].some((value) =>
            String(value || "")
              .toLowerCase()
              .includes(q),
          )
        );
      }),
    [data?.employees, search],
  );
  const resourcesByType = (type: string) =>
    (data?.resources || []).filter((item: AnyRecord) => item.type === type);
  const myRequests = (requests || []).filter(
    (item) => item.userId === initialUser.id,
  );
  const reviewRequests = (requests || []).filter(
    (item) =>
      item.status === "PENDING" &&
      item.userId !== initialUser.id &&
      !(manager && item.type === "COMP_OFF_EARN"),
  );

  async function refresh() {
    const [portal, requestData, mediclaimData, correctionData, dashboardData] =
      await Promise.all([
        api("/api/hr-portal"),
        api("/api/hr-portal/requests"),
        api("/api/hr-portal/mediclaim"),
        api("/api/attendance/correction"),
        api("/api/dashboard"),
      ]);
    setData(portal);
    setRequests(requestData.requests || []);
    setMediclaim(mediclaimData.records || []);
    setAttendanceCorrections(correctionData.corrections || []);
    setLeaveBalance(dashboardData.leaveBalance || {});
    if (!mediclaimForm.userId && portal.employees?.[0]?.id)
      setMediclaimForm((old) => ({ ...old, userId: portal.employees[0].id }));
  }
  useEffect(() => {
    refresh().catch((error) =>
      setNotice({ type: "error", text: error.message }),
    );
  }, []);

  async function submitRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await api("/api/hr-portal/requests", "POST", requestForm);
      await refresh();
      setRequestForm((old) => ({ ...old, reason: "" }));
      setNotice({
        type: "success",
        text: "Request submitted to your reporting manager.",
      });
    } catch (error) {
      setNotice({
        type: "error",
        text:
          error instanceof Error ? error.message : "Unable to submit request.",
      });
    } finally {
      setBusy(false);
    }
  }
  async function reviewRequest(id: string, status: "APPROVED" | "REJECTED") {
    const remark = (requestRemarks[id] || "").trim();
    if (remark.length < 3) {
      setNotice({
        type: "error",
        text: "Please enter a review remark of at least 3 characters.",
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      await api("/api/hr-portal/requests", "PATCH", {
        id,
        status,
        reviewerRemark: remark,
      });
      await refresh();
      setNotice({ type: "success", text: `Request ${status.toLowerCase()}.` });
    } catch (error) {
      setNotice({
        type: "error",
        text:
          error instanceof Error ? error.message : "Unable to review request.",
      });
    } finally {
      setBusy(false);
    }
  }
  async function publishResource(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const form = new FormData();
      for (const [key, value] of Object.entries(resourceForm))
        form.append(key, String(value));
      if (resourceFile) form.append("file", resourceFile);
      const response = await fetch("/api/hr-portal/resources", {
        method: "POST",
        body: form,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(result.error || "Unable to publish item.");
      await refresh();
      setResourceForm({
        type: "POLICY",
        title: "",
        description: "",
        body: "",
        url: "",
        startsAt: "",
        endsAt: "",
      });
      setResourceFile(null);
      setShowResourceForm(false);
      setNotice({ type: "success", text: "HR portal item published." });
    } catch (error) {
      setNotice({
        type: "error",
        text:
          error instanceof Error ? error.message : "Unable to publish item.",
      });
    } finally {
      setBusy(false);
    }
  }
  async function toggleResource(item: AnyRecord) {
    setBusy(true);
    try {
      await api("/api/hr-portal/resources", "PATCH", {
        id: item.id,
        isActive: !item.isActive,
      });
      await refresh();
      setNotice({
        type: "success",
        text: item.isActive
          ? "Resource hidden from employees."
          : "Resource published.",
      });
    } catch (error) {
      setNotice({
        type: "error",
        text:
          error instanceof Error ? error.message : "Unable to update resource.",
      });
    } finally {
      setBusy(false);
    }
  }
  async function saveMediclaim(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      await api("/api/hr-portal/mediclaim", "POST", mediclaimForm);
      await refresh();
      setMediclaimForm((old) => ({
        ...old,
        insurer: "",
        policyNumber: "",
        coverageAmount: "",
        validFrom: "",
        validUntil: "",
        dependents: "",
        remarks: "",
      }));
      setShowMediclaimForm(false);
      setNotice({ type: "success", text: "Mediclaim record saved securely." });
    } catch (error) {
      setNotice({
        type: "error",
        text:
          error instanceof Error ? error.message : "Unable to save Mediclaim.",
      });
    } finally {
      setBusy(false);
    }
  }
  async function uploadMedicalCertificate(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();
    if (!medicalFile) {
      setNotice({ type: "error", text: "Choose a medical certificate first." });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const form = new FormData();
      form.append("file", medicalFile);
      form.append("category", "MEDICAL_CERTIFICATE");
      form.append("userId", initialUser.id);
      const response = await fetch("/api/documents", {
        method: "POST",
        body: form,
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Upload failed.");
      setMedicalFile(null);
      setNotice({
        type: "success",
        text: "Medical certificate uploaded to your private employee record.",
      });
    } catch (error) {
      setNotice({
        type: "error",
        text:
          error instanceof Error
            ? error.message
            : "Unable to upload certificate.",
      });
    } finally {
      setBusy(false);
    }
  }

  type PortalShortcut = {
    title: string;
    description: string;
    icon: LucideIcon;
    action?: () => void;
    href?: string;
  };

  const shortcuts: PortalShortcut[] = [
    {
      title: "Attendance Management System (AMS)",
      description: "Daily attendance, check-in/out and correction requests.",
      icon: Activity,
      action: () => onNavigate("Attendance"),
    },
    {
      title: "Apply Leave / RH / PL / FL / Comp-off",
      description:
        "Apply for eligible leave types and review available balances.",
      icon: CalendarDays,
      action: () => onNavigate("Leave"),
    },
    {
      title: "E-Separation",
      description: "Submit resignation and follow notice-period review.",
      icon: BriefcaseBusiness,
      action: () => onNavigate("Employment"),
    },
    {
      title: "Employee Search",
      description: "Search employee ID, name, department or designation.",
      icon: Search,
      action: () =>
        document
          .getElementById("employee-search")
          ?.scrollIntoView({ behavior: "smooth" }),
    },
    {
      title: "Library",
      description: "Company documents, manuals and shared resources.",
      icon: BookOpen,
      action: () =>
        document
          .getElementById("library-section")
          ?.scrollIntoView({ behavior: "smooth" }),
    },
    {
      title: "Mediclaim",
      description: "View health insurance policy information assigned by HR.",
      icon: HeartPulse,
      action: () =>
        document
          .getElementById("mediclaim-section")
          ?.scrollIntoView({ behavior: "smooth" }),
    },
    {
      title: "My Profile",
      description:
        "Review your personal, bank, statutory and document details.",
      icon: Users,
      action: () => onNavigate("Employment"),
    },
    {
      title: "My Team",
      description: "View employees assigned to your reporting structure.",
      icon: Users,
      action: () =>
        document
          .getElementById("reporting-section")
          ?.scrollIntoView({ behavior: "smooth" }),
    },
    {
      title: "QTL Holiday List - 2026",
      description: "Open the holiday calendar PDF shared in the source portal.",
      icon: CalendarDays,
      href: "https://epulse.infotelconnect.com/MASTER_FILES/Holiday%20Calender%20-%202026.pdf",
    },
    {
      title: "QTL Payroll Portal",
      description:
        "Open the external payroll service (separate sign-in may be required).",
      icon: Wallet,
      href: "https://hrpay4u.infotelconnect.com/",
    },
    {
      title: "Upcoming Events",
      description: "Company activities and event announcements.",
      icon: CalendarDays,
      action: () =>
        document
          .getElementById("events-section")
          ?.scrollIntoView({ behavior: "smooth" }),
    },
    {
      title: "Request Status Report",
      description:
        "Track leave, tour, OD and attendance regularization requests.",
      icon: ClipboardList,
      action: () =>
        document
          .getElementById("request-status-section")
          ?.scrollIntoView({ behavior: "smooth" }),
    },
    {
      title: "Medical Certificate Upload",
      description:
        "Upload a medical certificate to your secure employee record.",
      icon: Stethoscope,
      action: () =>
        document
          .getElementById("medical-certificate-section")
          ?.scrollIntoView({ behavior: "smooth" }),
    },
    {
      title: "Regularize Attendance",
      description: "Request attendance time or LWP-F / PL-F status correction.",
      icon: CheckCircle2,
      action: () =>
        document
          .getElementById("regularize-section")
          ?.scrollIntoView({ behavior: "smooth" }),
    },
    {
      title: "Reporting Matrix",
      description: "View the assigned manager and permitted team structure.",
      icon: Users,
      action: () =>
        document
          .getElementById("reporting-section")
          ?.scrollIntoView({ behavior: "smooth" }),
    },
    {
      title: "View Policy & Forms",
      description: "Current HR policies, forms and employee notices.",
      icon: FileText,
      action: () =>
        document
          .getElementById("policy-section")
          ?.scrollIntoView({ behavior: "smooth" }),
    },
  ];

  return (
    <div className="hr-portal-wrap">
      <div className="section-intro">
        <div>
          <h2>HR self-service portal</h2>
          <p>
            Employee services, company information, requests and HR resources in
            one place.
          </p>
        </div>
        <button
          className="secondary-btn"
          onClick={() =>
            refresh().catch((e) =>
              setNotice({ type: "error", text: e.message }),
            )
          }
        >
          <LoaderCircle size={15} /> Refresh
        </button>
      </div>
      {notice && (
        <div className={`toast ${notice.type}`}>
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)}>
            <X size={15} />
          </button>
        </div>
      )}

      <section className="portal-shortcuts">
        {shortcuts
          .filter(
            (item) =>
              (item.title !== "Employee Search" || hr) &&
              (item.title !== "My Team" || manager || hr),
          )
          .map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.title}
                type="button"
                className="portal-shortcut"
                onClick={() => {
                  if (item.action) {
                    item.action();
                    return;
                  }

                  if (item.href) {
                    window.open(item.href, "_blank", "noopener,noreferrer");
                  }
                }}
              >
                <span className="portal-shortcut-icon">
                  <Icon size={19} />
                </span>
                <span className="portal-shortcut-copy">
                  <strong>{item.title}</strong>
                  <small>{item.description}</small>
                </span>
                {item.href ? (
                  <ArrowUpRight size={16} />
                ) : (
                  <ArrowDownToLine size={15} />
                )}
              </button>
            );
          })}
      </section>

      <section className="portal-balance-strip">
        {[
          { key: "FL", label: "FL Balance" },
          { key: "PL", label: "PL Balance" },
          { key: "RH", label: "RH Balance" },
        ].map((item) => (
          <div className="portal-balance-card" key={item.key}>
            <span>{item.label}</span>
            <strong>
              {Number(leaveBalance?.[item.key] ?? 0)
                .toFixed(2)
                .replace(/\.00$/, "")}
            </strong>
            <small>available days</small>
          </div>
        ))}
        <div className="portal-balance-note">
          <strong>Leave encashment</strong>
          <span>
            Maximum encashment: 30 days at separation, subject to HR
            verification and full-and-final settlement rules.
          </span>
        </div>
      </section>

      <div className="portal-columns">
        <section className="panel form-panel" id="regularize-section">
          <div className="panel-header">
            <div className="panel-icon">
              <ClipboardList size={18} />
            </div>
            <div className="panel-heading">
              <h3>Apply / Regularize</h3>
              <p>
                Tour / OD, Comp-off earning, attendance time correction and
                LWP-F / PL-F status regularization
              </p>
            </div>
          </div>
          <form className="form-grid portal-form" onSubmit={submitRequest}>
            <label>
              Request type
              <select
                value={requestForm.type}
                onChange={(e) =>
                  setRequestForm({ ...requestForm, type: e.target.value })
                }
              >
                <option value="TOUR_OD">Tour / Official Duty (OD)</option>
                <option value="COMP_OFF_EARN">Comp-off earning request</option>
                <option value="ATTENDANCE_REGULARIZE">
                  Regularize attendance
                </option>
                <option value="LWP_F_REGULARIZE">
                  Regularize LWP-F attendance
                </option>
                <option value="PL_F_REGULARIZE">
                  Regularize PL-F attendance
                </option>
              </select>
            </label>
            <label>
              Worked / leave from
              <input
                type="date"
                required
                value={requestForm.startDate}
                onChange={(event) => {
                  const nextStartDate = event.currentTarget.value;
                  setRequestForm((current) => ({
                    ...current,
                    startDate: nextStartDate,
                    endDate:
                      current.endDate < nextStartDate
                        ? nextStartDate
                        : current.endDate,
                  }));
                }}
              />
            </label>
            <label>
              To date
              <input
                type="date"
                min={requestForm.startDate}
                required
                value={requestForm.endDate}
                onChange={(e) =>
                  setRequestForm({ ...requestForm, endDate: e.target.value })
                }
              />
            </label>
            {requestForm.type === "ATTENDANCE_REGULARIZE" && (
              <>
                <label>
                  Requested check-in
                  <input
                    type="datetime-local"
                    required
                    value={requestForm.requestedCheckInAt}
                    onChange={(e) =>
                      setRequestForm({
                        ...requestForm,
                        requestedCheckInAt: e.target.value,
                      })
                    }
                  />
                </label>
                <label>
                  Requested check-out
                  <input
                    type="datetime-local"
                    required
                    value={requestForm.requestedCheckOutAt}
                    onChange={(e) =>
                      setRequestForm({
                        ...requestForm,
                        requestedCheckOutAt: e.target.value,
                      })
                    }
                  />
                </label>
              </>
            )}
            <label className="span-all">
              Reason / details
              <textarea
                required
                minLength={5}
                rows={3}
                value={requestForm.reason}
                onChange={(e) =>
                  setRequestForm({ ...requestForm, reason: e.target.value })
                }
                placeholder="Enter date/time details and reason for your request."
              />
            </label>
            <div className="span-all form-actions">
              <button className="primary-btn compact" disabled={busy}>
                Submit request <Check size={15} />
              </button>
            </div>
          </form>
        </section>

        <section className="panel form-panel" id="medical-certificate-section">
          <div className="panel-header">
            <div className="panel-icon">
              <Stethoscope size={18} />
            </div>
            <div className="panel-heading">
              <h3>Medical certificate upload</h3>
              <p>Upload a PDF or image to your private employee documents.</p>
            </div>
          </div>
          <form
            className="form-grid portal-form"
            onSubmit={uploadMedicalCertificate}
          >
            <label className="span-all">
              Medical certificate
              <input
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                onChange={(e) => setMedicalFile(e.target.files?.[0] || null)}
                required
              />
            </label>
            <div className="span-all form-actions">
              <button
                className="primary-btn compact"
                disabled={busy || !medicalFile}
              >
                Upload certificate <ArrowDownToLine size={15} />
              </button>
            </div>
          </form>
          <p className="portal-footnote">
            Only HR/Admin-authorized users can access employee document records.
          </p>
        </section>
      </div>

      <section className="panel table-panel" id="request-status-section">
        <div className="panel-header">
          <div className="panel-icon">
            <ClipboardList size={18} />
          </div>
          <div className="panel-heading">
            <h3>Request status report</h3>
            <p>
              Your submitted requests and their latest manager/HR decisions.
            </p>
          </div>
        </div>
        <div className="responsive-table">
          <table>
            <thead>
              <tr>
                <th>REQUEST</th>
                <th>DATE</th>
                <th>REASON</th>
                <th>STATUS</th>
                <th>REVIEW REMARK</th>
              </tr>
            </thead>
            <tbody>
              {myRequests.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{typeLabel[item.type] || item.type}</strong>
                  </td>
                  <td>
                    {dateLabel(item.startDate)}
                    {item.endDate && item.endDate !== item.startDate && (
                      <small className="table-sub">
                        to {dateLabel(item.endDate)}
                      </small>
                    )}
                  </td>
                  <td className="reason-cell">{item.reason}</td>
                  <td>
                    <span className={`status-pill ${statusClass(item.status)}`}>
                      {item.status}
                    </span>
                  </td>
                  <td>{item.reviewerRemark || "Awaiting review"}</td>
                </tr>
              ))}
              {!myRequests.length && (
                <tr>
                  <td colSpan={5} className="empty-cell">
                    No tour, OD or attendance service requests have been
                    submitted yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel table-panel">
        <div className="panel-header">
          <div className="panel-icon">
            <Activity size={18} />
          </div>
          <div className="panel-heading">
            <h3>Leave & attendance correction status</h3>
            <p>
              Existing leave applications and attendance correction requests.
            </p>
          </div>
        </div>
        <div className="responsive-table">
          <table>
            <thead>
              <tr>
                <th>TYPE</th>
                <th>DATE</th>
                <th>REASON</th>
                <th>STATUS</th>
                <th>REMARK</th>
              </tr>
            </thead>
            <tbody>
              {(initialData?.myLeaves || []).map((item: AnyRecord) => (
                <tr key={`leave-${item.id}`}>
                  <td>
                    <strong>{item.type} leave</strong>
                  </td>
                  <td>
                    {dateLabel(item.startDate)}
                    {item.endDate && (
                      <small className="table-sub">
                        to {dateLabel(item.endDate)}
                      </small>
                    )}
                  </td>
                  <td className="reason-cell">{item.reason}</td>
                  <td>
                    <span className={`status-pill ${statusClass(item.status)}`}>
                      {item.status}
                    </span>
                  </td>
                  <td>{item.reviewerRemark || "Awaiting review"}</td>
                </tr>
              ))}
              {attendanceCorrections
                .filter((item) => item.userId === initialUser.id)
                .map((item) => (
                  <tr key={`correction-${item.id}`}>
                    <td>
                      <strong>Attendance correction</strong>
                    </td>
                    <td>{dateLabel(item.attendance?.workDate)}</td>
                    <td className="reason-cell">{item.reason}</td>
                    <td>
                      <span
                        className={`status-pill ${statusClass(item.status)}`}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td>{item.reviewerRemark || "Awaiting review"}</td>
                  </tr>
                ))}
              {!(initialData?.myLeaves || []).length &&
                !attendanceCorrections.some(
                  (item) => item.userId === initialUser.id,
                ) && (
                  <tr>
                    <td colSpan={5} className="empty-cell">
                      No leave or attendance correction requests found.
                    </td>
                  </tr>
                )}
            </tbody>
          </table>
        </div>
      </section>

      {canReview && (
        <section className="panel table-panel">
          <div className="panel-header">
            <div className="panel-icon">
              <ShieldCheck size={18} />
            </div>
            <div className="panel-heading">
              <h3>Pending team requests</h3>
              <p>
                {manager
                  ? "Requests submitted by employees assigned to you."
                  : "Requests awaiting HR/Admin decision."}
              </p>
            </div>
          </div>
          <div className="portal-review-list">
            {reviewRequests.map((item) => (
              <div className="portal-review-item" key={item.id}>
                <div className="portal-review-top">
                  <div>
                    <strong>
                      {item.user?.name || "Employee"} ·{" "}
                      {item.user?.employeeId || ""}
                    </strong>
                    <p>
                      {typeLabel[item.type] || item.type} ·{" "}
                      {dateLabel(item.startDate)}
                      {item.endDate && ` to ${dateLabel(item.endDate)}`}
                    </p>
                    <small>{item.reason}</small>
                  </div>
                  <span className="status-pill status-amber">PENDING</span>
                </div>
                <div className="approval-actions">
                  <input
                    placeholder="Manager / HR remark (required)"
                    value={requestRemarks[item.id] || ""}
                    onChange={(e) =>
                      setRequestRemarks({
                        ...requestRemarks,
                        [item.id]: e.target.value,
                      })
                    }
                  />
                  <button
                    className="approve-btn"
                    disabled={busy}
                    onClick={() => reviewRequest(item.id, "APPROVED")}
                  >
                    Approve
                  </button>
                  <button
                    className="reject-btn"
                    disabled={busy}
                    onClick={() => reviewRequest(item.id, "REJECTED")}
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
            {!reviewRequests.length && (
              <div className="empty-cell">No pending service requests.</div>
            )}
          </div>
        </section>
      )}

      <section className="panel form-panel" id="mediclaim-section">
        <div className="panel-header">
          <div className="panel-icon">
            <FileHeart size={18} />
          </div>
          <div className="panel-heading">
            <h3>Mediclaim</h3>
            <p>Health insurance policy records allocated to employees.</p>
          </div>
          {hr && (
            <button
              className="secondary-btn"
              onClick={() => setShowMediclaimForm(!showMediclaimForm)}
            >
              <Plus size={15} /> Add policy
            </button>
          )}
        </div>
        {showMediclaimForm && hr && (
          <form className="form-grid portal-form" onSubmit={saveMediclaim}>
            <label>
              Employee
              <select
                required
                value={mediclaimForm.userId}
                onChange={(e) =>
                  setMediclaimForm({ ...mediclaimForm, userId: e.target.value })
                }
              >
                {(data?.employees || []).map((employee: AnyRecord) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.employeeId} · {employee.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Insurer / provider
              <input
                required
                value={mediclaimForm.insurer}
                onChange={(e) =>
                  setMediclaimForm({
                    ...mediclaimForm,
                    insurer: e.target.value,
                  })
                }
              />
            </label>
            <label>
              Policy number
              <input
                value={mediclaimForm.policyNumber}
                onChange={(e) =>
                  setMediclaimForm({
                    ...mediclaimForm,
                    policyNumber: e.target.value,
                  })
                }
              />
            </label>
            <label>
              Coverage amount (₹)
              <input
                type="number"
                min="0"
                value={mediclaimForm.coverageAmount}
                onChange={(e) =>
                  setMediclaimForm({
                    ...mediclaimForm,
                    coverageAmount: e.target.value,
                  })
                }
              />
            </label>
            <label>
              Valid from
              <input
                type="date"
                value={mediclaimForm.validFrom}
                onChange={(e) =>
                  setMediclaimForm({
                    ...mediclaimForm,
                    validFrom: e.target.value,
                  })
                }
              />
            </label>
            <label>
              Valid until
              <input
                type="date"
                value={mediclaimForm.validUntil}
                onChange={(e) =>
                  setMediclaimForm({
                    ...mediclaimForm,
                    validUntil: e.target.value,
                  })
                }
              />
            </label>
            <label>
              Covered dependents
              <input
                value={mediclaimForm.dependents}
                onChange={(e) =>
                  setMediclaimForm({
                    ...mediclaimForm,
                    dependents: e.target.value,
                  })
                }
              />
            </label>
            <label>
              Remarks
              <input
                value={mediclaimForm.remarks}
                onChange={(e) =>
                  setMediclaimForm({
                    ...mediclaimForm,
                    remarks: e.target.value,
                  })
                }
              />
            </label>
            <div className="span-all form-actions">
              <button className="primary-btn compact" disabled={busy}>
                Save Mediclaim <Check size={15} />
              </button>
            </div>
          </form>
        )}
        <div className="responsive-table">
          <table>
            <thead>
              <tr>
                <th>EMPLOYEE</th>
                <th>INSURER</th>
                <th>POLICY NO.</th>
                <th>COVERAGE</th>
                <th>VALID UNTIL</th>
              </tr>
            </thead>
            <tbody>
              {mediclaim.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.user?.name || "My policy"}</strong>
                    <small className="table-sub">
                      {item.user?.employeeId || ""}
                    </small>
                  </td>
                  <td>{item.insurer}</td>
                  <td>{item.policyNumberMasked || "Not added"}</td>
                  <td>
                    {item.coverageAmount
                      ? `₹${Number(item.coverageAmount).toLocaleString("en-IN")}`
                      : "—"}
                  </td>
                  <td>{dateLabel(item.validUntil)}</td>
                </tr>
              ))}
              {!mediclaim.length && (
                <tr>
                  <td colSpan={5} className="empty-cell">
                    No Mediclaim record has been assigned yet. Contact HR for
                    policy details.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel table-panel" id="reporting-section">
        <div className="panel-header">
          <div className="panel-icon">
            <Users size={18} />
          </div>
          <div className="panel-heading">
            <h3>
              {manager ? "My Team" : "Reporting matrix / Employee search"}
            </h3>
            <p>
              {hr
                ? "Search employee profiles and reporting-manager assignments."
                : manager
                  ? "Employees currently reporting to you."
                  : "Your reporting manager is assigned by HR."}
            </p>
          </div>
        </div>
        {data?.currentManager && (
          <div className="portal-my-manager">
            Your reporting manager: <strong>{data.currentManager.name}</strong>{" "}
            · {data.currentManager.employeeId}
          </div>
        )}
        {hr || manager ? (
          <>
            <div className="portal-search" id="employee-search">
              <Search size={17} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search employee ID, name, mobile, department..."
              />
            </div>
            <div className="responsive-table">
              <table>
                <thead>
                  <tr>
                    <th>EMPLOYEE</th>
                    <th>DEPARTMENT</th>
                    <th>DESIGNATION</th>
                    <th>REPORTS TO</th>
                    <th>CONTACT</th>
                  </tr>
                </thead>
                <tbody>
                  {employeeMatches.map((employee: AnyRecord) => (
                    <tr key={employee.id}>
                      <td>
                        <strong>{employee.name}</strong>
                        <small className="table-sub">
                          {employee.employeeId}
                        </small>
                      </td>
                      <td>{employee.department || "—"}</td>
                      <td>{employee.designation || "—"}</td>
                      <td>{employee.manager?.name || "Not assigned"}</td>
                      <td>{hr ? employee.mobile : "Hidden"}</td>
                    </tr>
                  ))}
                  {!employeeMatches.length && (
                    <tr>
                      <td colSpan={5} className="empty-cell">
                        No employees match this search.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="portal-footnote">
            Your reporting manager information is managed by HR. The complete
            employee directory is restricted to authorized HR/Admin and assigned
            Managers.
          </p>
        )}
      </section>

      {hr && (
        <section className="panel form-panel">
          <div className="panel-header">
            <div className="panel-icon">
              <FolderOpen size={18} />
            </div>
            <div className="panel-heading">
              <h3>Manage Library, Policy, Forms & Events</h3>
              <p>
                Publish employee-facing documents, HR policy notes, upcoming
                events and service links.
              </p>
            </div>
            <button
              className="secondary-btn"
              onClick={() => setShowResourceForm(!showResourceForm)}
            >
              <Plus size={15} /> Add item
            </button>
          </div>
          {showResourceForm && (
            <form className="form-grid portal-form" onSubmit={publishResource}>
              <label>
                Category
                <select
                  value={resourceForm.type}
                  onChange={(e) =>
                    setResourceForm({ ...resourceForm, type: e.target.value })
                  }
                >
                  <option value="LIBRARY">Library</option>
                  <option value="POLICY">Policy</option>
                  <option value="FORM">Form</option>
                  <option value="EVENT">Upcoming event</option>
                  <option value="HOLIDAY_CALENDAR">
                    Holiday calendar document
                  </option>
                  <option value="PAYROLL_LINK">Payroll portal link</option>
                  <option value="MEDICLAIM_INFO">Mediclaim information</option>
                </select>
              </label>
              <label>
                Title
                <input
                  required
                  value={resourceForm.title}
                  onChange={(e) =>
                    setResourceForm({ ...resourceForm, title: e.target.value })
                  }
                />
              </label>
              <label>
                External URL (optional)
                <input
                  type="url"
                  placeholder="https://..."
                  value={resourceForm.url}
                  onChange={(e) =>
                    setResourceForm({ ...resourceForm, url: e.target.value })
                  }
                />
              </label>
              <label>
                Upload document (PDF / image / DOCX)
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(e) => setResourceFile(e.target.files?.[0] || null)}
                />
              </label>
              <label>
                Description
                <input
                  value={resourceForm.description}
                  onChange={(e) =>
                    setResourceForm({
                      ...resourceForm,
                      description: e.target.value,
                    })
                  }
                />
              </label>
              {resourceForm.type === "EVENT" && (
                <>
                  <label>
                    Starts at
                    <input
                      type="datetime-local"
                      value={resourceForm.startsAt}
                      onChange={(e) =>
                        setResourceForm({
                          ...resourceForm,
                          startsAt: e.target.value,
                        })
                      }
                    />
                  </label>
                  <label>
                    Ends at
                    <input
                      type="datetime-local"
                      value={resourceForm.endsAt}
                      onChange={(e) =>
                        setResourceForm({
                          ...resourceForm,
                          endsAt: e.target.value,
                        })
                      }
                    />
                  </label>
                </>
              )}
              <label className="span-all">
                Content / policy text
                <textarea
                  rows={3}
                  value={resourceForm.body}
                  onChange={(e) =>
                    setResourceForm({ ...resourceForm, body: e.target.value })
                  }
                  placeholder="Optional policy text, form guidance or event details."
                />
              </label>
              <div className="span-all form-actions">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => setShowResourceForm(false)}
                >
                  Cancel
                </button>
                <button className="primary-btn compact" disabled={busy}>
                  Publish item <Check size={15} />
                </button>
              </div>
            </form>
          )}
          <div className="portal-resource-admin">
            {(data?.resources || []).map((item: AnyRecord) => (
              <div key={item.id} className="portal-resource-row">
                <div>
                  <strong>{item.title}</strong>
                  <small>
                    {resourceLabel[item.type] || item.type} ·{" "}
                    {item.isActive ? "Published" : "Hidden"}
                    {item.originalName ? ` · ${item.originalName}` : ""}
                  </small>
                </div>
                {item.downloadUrl && (
                  <a className="portal-file-link" href={item.downloadUrl}>
                    Download
                  </a>
                )}
                <button
                  className="small-action"
                  disabled={busy}
                  onClick={() => toggleResource(item)}
                >
                  {item.isActive ? "Hide" : "Publish"}
                </button>
              </div>
            ))}
            {!data?.resources?.length && (
              <p className="portal-footnote">No HR resources published yet.</p>
            )}
          </div>
        </section>
      )}

      <section className="panel form-panel" id="library-section">
        <div className="panel-header">
          <div className="panel-icon">
            <BookOpen size={18} />
          </div>
          <div className="panel-heading">
            <h3>Library</h3>
            <p>Company reading material and HR resources.</p>
          </div>
        </div>
        <ResourceList
          items={resourcesByType("LIBRARY")}
          empty="No library items have been published."
        />
      </section>
      <section className="panel form-panel" id="policy-section">
        <div className="panel-header">
          <div className="panel-icon">
            <FileText size={18} />
          </div>
          <div className="panel-heading">
            <h3>View Policy & Forms</h3>
            <p>Company policies, employee forms and notices.</p>
          </div>
        </div>
        <ResourceList
          items={[
            ...resourcesByType("POLICY"),
            ...resourcesByType("FORM"),
            ...resourcesByType("MEDICLAIM_INFO"),
          ]}
          empty="HR has not published policies or forms yet."
        />
      </section>
      <section className="panel form-panel" id="events-section">
        <div className="panel-header">
          <div className="panel-icon">
            <CalendarDays size={18} />
          </div>
          <div className="panel-heading">
            <h3>Upcoming Events</h3>
            <p>Events and announcements published by HR.</p>
          </div>
        </div>
        <ResourceList
          items={resourcesByType("EVENT")}
          empty="No upcoming events have been published."
        />
      </section>
      <section className="panel table-panel">
        <div className="panel-header">
          <div className="panel-icon">
            <CalendarDays size={18} />
          </div>
          <div className="panel-heading">
            <h3>Company holiday list</h3>
            <p>
              Public holidays, festivals and restricted holiday options entered
              by HR.
            </p>
          </div>
        </div>
        <div className="responsive-table">
          <table>
            <thead>
              <tr>
                <th>HOLIDAY</th>
                <th>DATE</th>
                <th>TYPE</th>
              </tr>
            </thead>
            <tbody>
              {(data?.holidays || []).map((item: AnyRecord) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.name}</strong>
                  </td>
                  <td>{dateLabel(item.date)}</td>
                  <td>{String(item.category).replaceAll("_", " ")}</td>
                </tr>
              ))}
              {!data?.holidays?.length && (
                <tr>
                  <td colSpan={3} className="empty-cell">
                    HR has not published holiday dates yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <div className="portal-note">
        <ShieldCheck size={16} />
        <span>
          Leave application balances (FL / PL / RH) remain in the Leave section.
          The source portal states a maximum leave encashment of 30 days at
          separation; this WorkTrack build displays that as a policy reference
          only. Actual encashment must be calculated and approved by HR during
          full-and-final settlement.
        </span>
      </div>
    </div>
  );
}

function ResourceList({ items, empty }: { items: AnyRecord[]; empty: string }) {
  return (
    <div className="portal-resource-list">
      {items.map((item) => (
        <article key={item.id} className="portal-resource-card">
          <div>
            <strong>{item.title}</strong>
            <p>
              {item.description ||
                item.body ||
                "Company resource shared by HR."}
            </p>
            {item.startsAt && (
              <small>
                {dateLabel(item.startsAt)}
                {item.endsAt ? ` – ${dateLabel(item.endsAt)}` : ""}
              </small>
            )}
          </div>
          {item.downloadUrl && (
            <a href={item.downloadUrl}>
              Download <ArrowDownToLine size={14} />
            </a>
          )}
          {item.url && (
            <a href={item.url} target="_blank" rel="noreferrer">
              Open <ArrowUpRight size={14} />
            </a>
          )}
        </article>
      ))}
      {!items.length && <p className="portal-footnote">{empty}</p>}
    </div>
  );
}
