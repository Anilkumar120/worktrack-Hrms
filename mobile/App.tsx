import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator, KeyboardAvoidingView, Platform, Pressable,
  RefreshControl, ScrollView, StatusBar, StyleSheet, Text, TextInput,
  View,
} from "react-native";
import * as Location from "expo-location";
import * as Notifications from "expo-notifications";
import { api, clearToken, getToken, registerPushToken, saveToken, unregisterPushToken } from "./src/api";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

type AnyRecord = Record<string, any>;
type TabKey = "home" | "attendance" | "leave" | "inbox" | "review" | "team" | "profile";

function indiaTodayKey() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
function dateLabel(value?: string | null) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}
function timeLabel(value?: string | null) {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}
function moneylessNumber(value: unknown) {
  const number = Number(value ?? 0);
  return Number.isFinite(number) ? String(number) : "0";
}

export default function App() {
  const [token, setToken] = useState<string | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [dashboard, setDashboard] = useState<AnyRecord | null>(null);
  const [tab, setTab] = useState<TabKey>("home");
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  const loadDashboard = useCallback(async (currentToken?: string | null) => {
    const activeToken = currentToken === undefined ? token : currentToken;
    if (!activeToken) return;
    try {
      const data = await api<AnyRecord>("/api/dashboard", {}, activeToken);
      setDashboard(data);
    } catch (error) {
      if (error instanceof Error && /unauthorized/i.test(error.message)) {
        await clearToken(); setToken(null); setDashboard(null);
      } else {
        setNotice(error instanceof Error ? error.message : "Unable to refresh dashboard.");
      }
    }
  }, [token]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const saved = await getToken();
      if (!mounted) return;
      setToken(saved);
      if (saved) {
        await loadDashboard(saved);
        await registerPushToken(saved);
      }
      if (mounted) setCheckingSession(false);
    })();
    return () => { mounted = false; };
  }, [loadDashboard]);

  useEffect(() => {
    if (!token) return;
    const received = Notifications.addNotificationReceivedListener(() => loadDashboard());
    const response = Notifications.addNotificationResponseReceivedListener((event) => {
      const target = String(event.notification.request.content.data?.screen ?? "");
      const nextTab: Record<string, TabKey> = { leave: "leave", attendance: "attendance", inbox: "inbox", approvals: "review" };
      if (nextTab[target]) setTab(nextTab[target]);
      loadDashboard();
    });
    return () => { received.remove(); response.remove(); };
  }, [token, loadDashboard]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true); await loadDashboard(); setRefreshing(false);
  }, [loadDashboard]);

  async function onLogout() {
    if (token) await unregisterPushToken(token);
    try { await api("/api/auth/logout", { method: "POST" }); } catch { /* local logout still clears this device */ }
    await clearToken(); setToken(null); setDashboard(null); setTab("home");
  }

  async function handleLogin(accessToken: string) {
    await saveToken(accessToken);
    setToken(accessToken);
    await registerPushToken(accessToken);
    await loadDashboard(accessToken);
  }

  if (checkingSession) return <LoadingScreen />;
  if (!token) return <LoginScreen onLogin={handleLogin} />;

  const role = String(dashboard?.user?.role ?? "EMPLOYEE");
  const canReview = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"].includes(role);
  const canSeeTeam = ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"].includes(role);
  const tabs: { key: TabKey; label: string }[] = [
    { key: "home", label: "Home" },
    { key: "attendance", label: "Attendance" },
    { key: "leave", label: "Leave" },
    { key: "inbox", label: "HR Inbox" },
    ...(canReview ? [{ key: "review" as const, label: "Approvals" }] : []),
    ...(canSeeTeam && (dashboard?.employees?.length ?? 0) > 0 ? [{ key: "team" as const, label: "Team" }] : []),
    { key: "profile", label: "Profile" },
  ];

  return (
    <View style={styles.app}>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.navy} />
      <View style={styles.topBar}>
        <View>
          <Text style={styles.brand}>WORKTRACK</Text>
          <Text style={styles.brandSub}>EMPLOYEE EXPERIENCE</Text>
        </View>
        <Pressable onPress={onLogout} style={styles.logoutButton}><Text style={styles.logoutText}>Sign out</Text></Pressable>
      </View>
      <View style={styles.tabRail}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabRailContent}>
          {tabs.map((item) => <Pressable key={item.key} onPress={() => { setTab(item.key); setNotice(""); }} style={[styles.tabPill, tab === item.key && styles.tabPillActive]}><Text style={[styles.tabPillText, tab === item.key && styles.tabPillTextActive]}>{item.label}</Text></Pressable>)}
        </ScrollView>
      </View>
      {notice ? <Pressable onPress={() => setNotice("")} style={styles.notice}><Text style={styles.noticeText}>{notice}  ×</Text></Pressable> : null}
      {!dashboard ? <LoadingScreen label="Loading your WorkTrack account…" /> : (
        <ScrollView
          style={styles.content}
          contentContainerStyle={styles.contentInner}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.blue} />}
          keyboardShouldPersistTaps="handled"
        >
          {tab === "home" && <HomeScreen data={dashboard} onNavigate={setTab} />}
          {tab === "attendance" && <AttendanceScreen data={dashboard} onChanged={loadDashboard} onMessage={setNotice} />}
          {tab === "leave" && <LeaveScreen data={dashboard} onChanged={loadDashboard} onMessage={setNotice} />}
          {tab === "inbox" && <InboxScreen data={dashboard} onChanged={loadDashboard} onMessage={setNotice} />}
          {tab === "review" && <ReviewScreen data={dashboard} onChanged={loadDashboard} onMessage={setNotice} />}
          {tab === "team" && <TeamScreen data={dashboard} />}
          {tab === "profile" && <ProfileScreen data={dashboard} />}
          <Text style={styles.footer}>WorkTrack HRMS · Secure company access</Text>
        </ScrollView>
      )}
    </View>
  );
}

function LoadingScreen({ label = "Preparing WorkTrack…" }: { label?: string }) {
  return <View style={styles.loading}><ActivityIndicator size="large" color={COLORS.blue} /><Text style={styles.muted}>{label}</Text></View>;
}

function LoginScreen({ onLogin }: { onLogin: (token: string) => Promise<void> }) {
  const [step, setStep] = useState<"details" | "otp">("details");
  const [employeeId, setEmployeeId] = useState("");
  const [mobile, setMobile] = useState("");
  const [otp, setOtp] = useState("");
  const [devOtp, setDevOtp] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function requestOtp() {
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await api<AnyRecord>("/api/auth/request-otp", { method: "POST", body: JSON.stringify({ employeeId: employeeId.trim().toUpperCase(), mobile: mobile.trim() }) }, null);
      setMessage(result.message ?? "OTP sent to your registered mobile.");
      setDevOtp(result.developmentOtp ?? ""); setStep("otp");
    } catch (err) { setError(err instanceof Error ? err.message : "Could not request OTP."); }
    finally { setBusy(false); }
  }
  async function verifyOtp() {
    setBusy(true); setError("");
    try {
      const result = await api<AnyRecord>("/api/auth/verify-otp", {
        method: "POST",
        headers: { "x-worktrack-client": "mobile" },
        body: JSON.stringify({ employeeId: employeeId.trim().toUpperCase(), mobile: mobile.trim(), otp: otp.trim() }),
      }, null);
      if (!result.accessToken) throw new Error("Mobile session token was not returned. Update the WorkTrack backend first.");
      await onLogin(result.accessToken);
    } catch (err) { setError(err instanceof Error ? err.message : "OTP verification failed."); }
    finally { setBusy(false); }
  }

  return <KeyboardAvoidingView style={styles.loginRoot} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <ScrollView contentContainerStyle={styles.loginScroll} keyboardShouldPersistTaps="handled">
      <View style={styles.loginHero}>
        <View style={styles.logoMark}><Text style={styles.logoLetters}>W</Text></View>
        <Text style={styles.loginBrand}>WorkTrack</Text>
        <Text style={styles.loginTag}>EMPLOYEE EXPERIENCE PLATFORM</Text>
        <Text style={styles.loginHeadline}>Your workday,{"\n"}<Text style={styles.loginHeadlineAccent}>in one place.</Text></Text>
        <Text style={styles.loginDescription}>Attendance, leave, HR updates and your team—securely connected.</Text>
      </View>
      <View style={styles.loginCard}>
        <Text style={styles.eyebrow}>{step === "details" ? "WELCOME BACK" : "MOBILE VERIFICATION"}</Text>
        <Text style={styles.loginTitle}>{step === "details" ? "Sign in to WorkTrack" : "Enter your OTP"}</Text>
        <Text style={styles.muted}>{step === "details" ? "Use the Employee ID and mobile number registered by HR." : `Enter the six-digit code sent to ${mobile}.`}</Text>
        {step === "details" ? <>
          <Field label="Employee ID" value={employeeId} onChangeText={(v) => setEmployeeId(v.toUpperCase())} placeholder="e.g. EMP001" autoCapitalize="characters" />
          <Field label="Registered mobile number" value={mobile} onChangeText={setMobile} placeholder="10-digit mobile number" keyboardType="phone-pad" />
          <PrimaryButton label={busy ? "Sending OTP…" : "Continue with OTP"} onPress={requestOtp} disabled={busy || !employeeId.trim() || !mobile.trim()} />
        </> : <>
          <Field label="6-digit OTP" value={otp} onChangeText={(v) => setOtp(v.replace(/\D/g, "").slice(0, 6))} placeholder="000000" keyboardType="number-pad" />
          {devOtp ? <Text style={styles.devOtp}>Local development OTP: {devOtp}</Text> : null}
          <PrimaryButton label={busy ? "Verifying…" : "Verify and sign in"} onPress={verifyOtp} disabled={busy || otp.length !== 6} />
          <TextButton label="Change Employee ID or mobile" onPress={() => { setStep("details"); setOtp(""); setDevOtp(""); }} />
        </>}
        {message ? <Text style={styles.successText}>{message}</Text> : null}
        {error ? <Text style={styles.errorText}>{error}</Text> : null}
        <Text style={styles.loginFootnote}>Your company Admin/HR must activate your employee account before first login.</Text>
      </View>
    </ScrollView>
  </KeyboardAvoidingView>;
}

function HomeScreen({ data, onNavigate }: { data: AnyRecord; onNavigate: (tab: TabKey) => void }) {
  const user = data.user ?? {};
  const attendance = data.todayAttendance;
  const balance = data.leaveBalance ?? {};
  const milestones = data.milestones ?? [];
  const availableLeaves = ["PL", "RH", "FL", "COMP_OFF"].filter((key) => Number(balance[key] ?? 0) > 0);
  const roleLabel = String(user.role ?? "EMPLOYEE").replaceAll("_", " ");
  return <>
    <View style={styles.greetingRow}>
      <View style={{ flex: 1 }}><Text style={styles.eyebrow}>YOUR WORKSPACE</Text><Text style={styles.pageTitle}>Hello, {user.name?.split(" ")[0] ?? "there"}</Text><Text style={styles.muted}>{user.designation ?? roleLabel} · {user.department ?? "WorkTrack"}</Text></View>
      <View style={styles.avatar}><Text style={styles.avatarText}>{String(user.name ?? "W").split(" ").map((p: string) => p[0]).slice(0, 2).join("").toUpperCase()}</Text></View>
    </View>
    <View style={styles.attendanceHero}>
      <View style={styles.heroTop}><Text style={styles.heroLabel}>TODAY'S ATTENDANCE</Text><Text style={styles.statusBadge}>{attendance?.status?.replaceAll("_", " ") ?? "NOT STARTED"}</Text></View>
      <Text style={styles.heroTime}>{timeLabel(attendance?.checkIn)}</Text>
      <Text style={styles.heroSub}>Check-in time</Text>
      <View style={styles.heroDivider} />
      <View style={styles.heroMetrics}>
        <View><Text style={styles.heroMetricValue}>{timeLabel(attendance?.checkOut)}</Text><Text style={styles.heroMetricLabel}>Check-out</Text></View>
        <View><Text style={styles.heroMetricValue}>{attendance?.earlyCheckout ? "Yes" : attendance?.checkOut ? "No" : "—"}</Text><Text style={styles.heroMetricLabel}>Early checkout</Text></View>
      </View>
      <PrimaryButton label="Open attendance" onPress={() => onNavigate("attendance")} />
    </View>
    <SectionTitle title="Your overview" subtitle={data.roleStats?.scopeLabel ?? "My account"} />
    <View style={styles.statGrid}>
      <StatCard label="Present days" value={moneylessNumber(data.stats?.monthAttendanceCount)} detail="This month" />
      <StatCard label="Absent days" value={moneylessNumber(data.stats?.monthAbsenceCount)} detail="This month" />
      <StatCard label="Pending leave" value={moneylessNumber(data.stats?.pendingLeaveCount)} detail="Your requests" />
      <StatCard label="Leave days used" value={moneylessNumber(data.stats?.monthLeaveDays)} detail="This month" />
    </View>
    {availableLeaves.length ? <>
      <SectionTitle title="Available leave balance" subtitle="Only eligible leave types are shown" />
      <View style={styles.balanceRow}>{availableLeaves.map((key) => <View key={key} style={styles.balanceCard}><Text style={styles.balanceValue}>{balance[key]}</Text><Text style={styles.balanceLabel}>{key.replace("COMP_OFF", "COMP-OFF")}</Text></View>)}</View>
    </> : <View style={styles.infoCard}><Text style={styles.cardTitle}>No leave balance available yet</Text><Text style={styles.muted}>Your leave options will appear here when you meet the eligibility rules and your balance is credited.</Text></View>}
    <SectionTitle title="Company milestones" subtitle="Birthdays, work anniversaries and upcoming events" />
    {milestones.length ? milestones.slice(0, 8).map((item: AnyRecord, index: number) => <View style={styles.listCard} key={`${item.id ?? item.employeeId}-${index}`}><View style={styles.milestoneIcon}><Text>{item.type === "BIRTHDAY" ? "🎂" : item.type === "WORK_ANNIVERSARY" ? "🎉" : "🏅"}</Text></View><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{item.name}</Text><Text style={styles.muted}>{String(item.type ?? "Milestone").replaceAll("_", " ")} · {dateLabel(item.date)}</Text></View><Text style={styles.milestoneDays}>{item.daysAway === 0 ? "Today" : `${item.daysAway}d`}</Text></View>) : <EmptyState title="No upcoming milestones" body="Upcoming company celebrations will appear here." />}
    {data.roleStats && ["SUPER_ADMIN", "ADMIN", "HR", "MANAGER"].includes(user.role) ? <>
      <SectionTitle title="Role dashboard" subtitle={data.roleStats.scopeLabel} />
      <View style={styles.statGrid}><StatCard label="Employees" value={moneylessNumber(data.roleStats.activeEmployees)} detail="In your access scope" /><StatCard label="Present today" value={moneylessNumber(data.roleStats.presentToday)} detail="Within your scope" /><StatCard label="Absent today" value={moneylessNumber(data.roleStats.absentToday)} detail="Marked absent" /><StatCard label="Pending reviews" value={moneylessNumber(data.roleStats.pendingReviews)} detail="Needs attention" /></View>
      <PrimaryButton label="Review pending requests" onPress={() => onNavigate("review")} />
    </> : null}
  </>;
}

function AttendanceScreen({ data, onChanged, onMessage }: { data: AnyRecord; onChanged: (token?: string | null) => Promise<void>; onMessage: (message: string) => void }) {
  const today = data.todayAttendance;
  const records = data.attendance ?? [];
  const [busy, setBusy] = useState(false);
  const [correctionTime, setCorrectionTime] = useState("");
  const [correctionKind, setCorrectionKind] = useState<"checkin" | "checkout">("checkout");
  const [reason, setReason] = useState("");

  async function mark(action: "check-in" | "check-out") {
    setBusy(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error("Location permission is required to record attendance.");
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const result = await api<AnyRecord>("/api/attendance", { method: "POST", body: JSON.stringify({ action, lat: position.coords.latitude, lng: position.coords.longitude }) });
      onMessage(`${action === "check-in" ? "Check-in" : "Check-out"} recorded. Office distance: ${result.distanceMeters} m.`);
      await onChanged();
    } catch (error) { onMessage(error instanceof Error ? error.message : "Attendance could not be recorded."); }
    finally { setBusy(false); }
  }
  async function submitCorrection() {
    if (!today?.id || !correctionTime || reason.trim().length < 5) return onMessage("Enter a corrected time and a reason of at least 5 characters.");
    setBusy(true);
    try {
      const key = correctionKind === "checkin" ? "requestedCheckInAt" : "requestedCheckOutAt";
      await api("/api/attendance/correction", { method: "POST", body: JSON.stringify({ attendanceId: today.id, [key]: `${indiaTodayKey()}T${correctionTime}`, reason }) });
      setCorrectionTime(""); setReason(""); onMessage("Attendance correction request sent to your approver."); await onChanged();
    } catch (error) { onMessage(error instanceof Error ? error.message : "Correction request failed."); }
    finally { setBusy(false); }
  }

  return <>
    <PageHeading title="Attendance" subtitle="Office attendance is verified against the configured GPS radius." />
    <View style={styles.attendanceHero}>
      <Text style={styles.heroLabel}>TODAY · {dateLabel(today?.workDate ?? new Date().toISOString())}</Text>
      <Text style={styles.heroTime}>{today?.checkIn ? timeLabel(today.checkIn) : "Not checked in"}</Text>
      <Text style={styles.heroSub}>Check-in</Text>
      <View style={styles.heroMetrics}><View><Text style={styles.heroMetricValue}>{timeLabel(today?.checkOut)}</Text><Text style={styles.heroMetricLabel}>Check-out</Text></View><View><Text style={styles.heroMetricValue}>{today?.status?.replaceAll("_", " ") ?? "Pending"}</Text><Text style={styles.heroMetricLabel}>Status</Text></View></View>
      <View style={styles.buttonRow}>
        <View style={{ flex: 1 }}><PrimaryButton label={busy ? "Please wait…" : "Start day"} onPress={() => mark("check-in")} disabled={busy || !!today?.checkIn} /></View>
        <View style={{ flex: 1 }}><SecondaryButton label={busy ? "Please wait…" : "End day"} onPress={() => mark("check-out")} disabled={busy || !today?.checkIn || !!today?.checkOut} /></View>
      </View>
      <Text style={styles.heroFootnote}>Location is requested only when you tap Start day or End day.</Text>
    </View>
    <SectionTitle title="Request attendance correction" subtitle="Use this if you accidentally checked out or your time needs correction." />
    <View style={styles.formCard}>
      <View style={styles.segmentRow}><Segment label="Correct check-in" active={correctionKind === "checkin"} onPress={() => setCorrectionKind("checkin")} /><Segment label="Correct check-out" active={correctionKind === "checkout"} onPress={() => setCorrectionKind("checkout")} /></View>
      <Field label="Correct time (24-hour, HH:MM)" value={correctionTime} onChangeText={setCorrectionTime} placeholder="17:55" />
      <Field label="Reason" value={reason} onChangeText={setReason} placeholder="Explain what needs to be corrected" multiline />
      <PrimaryButton label="Send correction request" onPress={submitCorrection} disabled={busy} />
    </View>
    <SectionTitle title="Recent attendance" subtitle="Latest records available to your role" />
    {records.slice(0, 30).map((record: AnyRecord) => <View style={styles.listCard} key={record.id}><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{dateLabel(record.workDate)}</Text><Text style={styles.muted}>In {timeLabel(record.checkIn)} · Out {timeLabel(record.checkOut)}</Text></View><StatusPill value={record.status} /></View>)}
    {!records.length ? <EmptyState title="No attendance history yet" body="Your attendance records will appear here after check-in." /> : null}
  </>;
}

function LeaveScreen({ data, onChanged, onMessage }: { data: AnyRecord; onChanged: (token?: string | null) => Promise<void>; onMessage: (message: string) => void }) {
  const balance = data.leaveBalance ?? {};
  const eligible = data.leaveEligibility ?? {};
  const options = [
    { value: "PL", label: "Privilege Leave", available: eligible.plEligible && Number(balance.PL ?? 0) > 0 },
    { value: "RH", label: "Restricted Holiday", available: eligible.rhEligible && Number(balance.RH ?? 0) > 0 },
    { value: "FL", label: data.leavePolicy?.flLabel ?? "Festival / Floating Leave", available: Number(balance.FL ?? 0) > 0 },
    { value: "COMP_OFF", label: "Compensatory Off", available: Number(balance.COMP_OFF ?? 0) > 0 },
  ].filter((item) => item.available);
  const [type, setType] = useState(options[0]?.value ?? "PL");
  const [startDate, setStartDate] = useState(indiaTodayKey());
  const [endDate, setEndDate] = useState(indiaTodayKey());
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const leaves = data.myLeaves ?? [];

  async function submit() {
    setBusy(true);
    try {
      await api("/api/leave", { method: "POST", body: JSON.stringify({ type, startDate, endDate, reason }) });
      setReason(""); onMessage("Leave request submitted successfully."); await onChanged();
    } catch (error) { onMessage(error instanceof Error ? error.message : "Leave request failed."); }
    finally { setBusy(false); }
  }

  return <>
    <PageHeading title="Leave management" subtitle="Apply for eligible leave and follow each request." />
    <SectionTitle title="Your leave balance" subtitle="Only eligible leave types are shown" />
    <View style={styles.balanceRow}>{options.length ? options.map((item) => <View style={styles.balanceCard} key={item.value}><Text style={styles.balanceValue}>{balance[item.value]}</Text><Text style={styles.balanceLabel}>{item.value.replace("COMP_OFF", "COMP-OFF")}</Text></View>) : <Text style={styles.muted}>No leave balance is currently available.</Text>}</View>
    <View style={styles.formCard}>
      <Text style={styles.cardTitle}>Apply for leave</Text>
      {options.length ? <View style={styles.leaveTypeWrap}>{options.map((item) => <Segment key={item.value} label={item.value} active={type === item.value} onPress={() => setType(item.value)} />)}</View> : <Text style={styles.muted}>Your available leave balances are not yet credited. Contact HR for your policy details.</Text>}
      <Field label="Start date (YYYY-MM-DD)" value={startDate} onChangeText={setStartDate} placeholder="2026-12-20" />
      <Field label="End date (YYYY-MM-DD)" value={endDate} onChangeText={setEndDate} placeholder="2026-12-20" />
      <Field label="Reason" value={reason} onChangeText={setReason} placeholder="Please provide a reason" multiline />
      <PrimaryButton label={busy ? "Submitting…" : "Submit leave request"} onPress={submit} disabled={busy || !options.length || reason.trim().length < 5} />
    </View>
    <SectionTitle title="My leave requests" subtitle="Pending, approved and rejected applications" />
    {leaves.map((item: AnyRecord) => <View style={styles.listCard} key={item.id}><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{item.type.replace("COMP_OFF", "COMP-OFF")} · {item.days} day(s)</Text><Text style={styles.muted}>{dateLabel(item.startDate)} – {dateLabel(item.endDate)}</Text><Text style={styles.smallMuted}>{item.reason}</Text>{item.reviewerRemark ? <Text style={styles.smallMuted}>Review: {item.reviewerRemark}</Text> : null}</View><StatusPill value={item.status} /></View>)}
    {!leaves.length ? <EmptyState title="No leave applications" body="Your submitted leave requests will be shown here." /> : null}
  </>;
}

function InboxScreen({ data, onChanged, onMessage }: { data: AnyRecord; onChanged: (token?: string | null) => Promise<void>; onMessage: (message: string) => void }) {
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("General");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const tickets = data.myTickets ?? [];
  async function createTicket() {
    setBusy(true);
    try {
      await api("/api/support", { method: "POST", body: JSON.stringify({ subject, category, message }) });
      setSubject(""); setMessage(""); onMessage("Your HR support request has been sent."); await onChanged();
    } catch (error) { onMessage(error instanceof Error ? error.message : "Could not send your message."); }
    finally { setBusy(false); }
  }
  return <>
    <PageHeading title="HR inbox" subtitle="Send an HR query and follow replies from your company team." />
    <View style={styles.formCard}>
      <Text style={styles.cardTitle}>New HR message</Text>
      <Field label="Subject" value={subject} onChangeText={setSubject} placeholder="e.g. Attendance correction" />
      <Field label="Category" value={category} onChangeText={setCategory} placeholder="Leave / Attendance / Payroll / General" />
      <Field label="Message and reason" value={message} onChangeText={setMessage} placeholder="Describe the issue in detail" multiline />
      <PrimaryButton label={busy ? "Sending…" : "Send to HR"} onPress={createTicket} disabled={busy || subject.trim().length < 3 || message.trim().length < 5} />
    </View>
    <SectionTitle title="Previous conversations" />
    {tickets.map((ticket: AnyRecord) => <View style={styles.listCard} key={ticket.id}><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{ticket.subject}</Text><Text style={styles.muted}>{ticket.category} · Updated {dateLabel(ticket.updatedAt)}</Text><Text style={styles.smallMuted}>{ticket.message}</Text>{(ticket.messages ?? []).map((reply: AnyRecord) => <Text key={reply.id} style={styles.smallMuted}>{reply.user?.name ?? "HR"}: {reply.message}</Text>)}</View><StatusPill value={ticket.status} /></View>)}
    {!tickets.length ? <EmptyState title="Your HR inbox is clear" body="Messages you send to HR and their replies will appear here." /> : null}
  </>;
}

function ReviewScreen({ data, onChanged, onMessage }: { data: AnyRecord; onChanged: (token?: string | null) => Promise<void>; onMessage: (message: string) => void }) {
  const [remarks, setRemarks] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState("");
  const leaves = data.pendingLeaves ?? [];
  const corrections = data.pendingCorrections ?? [];
  async function decide(kind: "leave" | "correction", id: string, decision: "APPROVED" | "REJECTED") {
    const remark = (remarks[id] ?? "").trim();
    if (!remark) return onMessage("A reviewer remark is required before approval or rejection.");
    setBusyId(id);
    try {
      const path = kind === "leave" ? `/api/leave/${id}/decision` : `/api/attendance/correction/${id}/decision`;
      await api(path, { method: "POST", body: JSON.stringify({ decision, remark }) });
      setRemarks((current) => ({ ...current, [id]: "" })); onMessage(`Request ${decision.toLowerCase()}.`); await onChanged();
    } catch (error) { onMessage(error instanceof Error ? error.message : "Review action failed."); }
    finally { setBusyId(""); }
  }
  return <>
    <PageHeading title="Approvals" subtitle="Requests are limited to employees within your assigned or authorized scope." />
    <SectionTitle title="Leave and OD requests" subtitle={`${leaves.length} pending`} />
    {leaves.map((item: AnyRecord) => <View style={styles.reviewCard} key={item.id}><Text style={styles.cardTitle}>{item.user?.name} · {item.user?.employeeId}</Text><Text style={styles.muted}>{item.type} · {item.days} day(s) · {dateLabel(item.startDate)} to {dateLabel(item.endDate)}</Text><Text style={styles.smallMuted}>{item.reason}</Text><Field label="Reviewer remark (required)" value={remarks[item.id] ?? ""} onChangeText={(v) => setRemarks((cur) => ({ ...cur, [item.id]: v }))} placeholder="Enter approval/rejection reason" multiline /><View style={styles.buttonRow}><View style={{ flex: 1 }}><PrimaryButton label={busyId === item.id ? "Saving…" : "Approve"} onPress={() => decide("leave", item.id, "APPROVED")} disabled={!!busyId} /></View><View style={{ flex: 1 }}><DangerButton label="Reject" onPress={() => decide("leave", item.id, "REJECTED")} disabled={!!busyId} /></View></View></View>)}
    {!leaves.length ? <EmptyState title="No pending leave requests" body="New team requests will appear here." /> : null}
    <SectionTitle title="Attendance corrections" subtitle={`${corrections.length} pending`} />
    {corrections.map((item: AnyRecord) => <View style={styles.reviewCard} key={item.id}><Text style={styles.cardTitle}>{item.user?.name} · {item.user?.employeeId}</Text><Text style={styles.muted}>Attendance date: {dateLabel(item.attendance?.workDate)}</Text><Text style={styles.smallMuted}>Requested check-in: {item.requestedCheckInAt ? timeLabel(item.requestedCheckInAt) : "—"} · Check-out: {item.requestedCheckOutAt ? timeLabel(item.requestedCheckOutAt) : "—"}</Text><Text style={styles.smallMuted}>{item.reason}</Text><Field label="Reviewer remark (required)" value={remarks[item.id] ?? ""} onChangeText={(v) => setRemarks((cur) => ({ ...cur, [item.id]: v }))} placeholder="Enter approval/rejection reason" multiline /><View style={styles.buttonRow}><View style={{ flex: 1 }}><PrimaryButton label="Approve" onPress={() => decide("correction", item.id, "APPROVED")} disabled={!!busyId} /></View><View style={{ flex: 1 }}><DangerButton label="Reject" onPress={() => decide("correction", item.id, "REJECTED")} disabled={!!busyId} /></View></View></View>)}
    {!corrections.length ? <EmptyState title="No attendance corrections" body="Pending corrections from your assigned employees will appear here." /> : null}
  </>;
}

function TeamScreen({ data }: { data: AnyRecord }) {
  const employees = data.employees ?? [];
  return <>
    <PageHeading title="My team" subtitle="Employee visibility is restricted by your role and reporting relationships." />
    <View style={styles.statGrid}><StatCard label="Employees visible" value={String(employees.length)} detail={data.roleStats?.scopeLabel ?? "Assigned scope"} /><StatCard label="Pending approvals" value={String(data.roleStats?.pendingReviews ?? 0)} detail="Leave and attendance" /></View>
    {employees.map((person: AnyRecord) => <View style={styles.listCard} key={person.id}><View style={styles.avatarSmall}><Text style={styles.avatarTextSmall}>{String(person.name ?? "?").slice(0, 1).toUpperCase()}</Text></View><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{person.name}</Text><Text style={styles.muted}>{person.employeeId} · {person.designation ?? person.role}</Text><Text style={styles.smallMuted}>{person.department ?? "No department"} · {person.employmentStatus ?? "ACTIVE"}</Text></View><StatusPill value={person.isActive ? "ACTIVE" : "INACTIVE"} /></View>)}
    {!employees.length ? <EmptyState title="No employees in this view" body="Your role may not have access to employee directory records." /> : null}
  </>;
}

function ProfileScreen({ data }: { data: AnyRecord }) {
  const profile = data.profile ?? data.user ?? {};
  const fields = [
    ["Employee ID", profile.employeeId], ["Full name", profile.name], ["Mobile", profile.mobile], ["Email", profile.email],
    ["Role", String(profile.role ?? "").replaceAll("_", " ")], ["Designation", profile.designation], ["Department", profile.department],
    ["Joining date", dateLabel(profile.joiningDate)], ["Date of birth", dateLabel(profile.dateOfBirth)], ["Employment status", profile.employmentStatus],
    ["UAN", profile.uan], ["ESI number", profile.esiNumber], ["PAN", profile.panMasked], ["Aadhaar", profile.aadhaarMasked], ["Bank account", profile.bankAccountMasked], ["IFSC", profile.ifscCode],
  ];
  return <>
    <PageHeading title="My profile" subtitle="Personal and employment information provided to HR." />
    <View style={styles.profileHero}><View style={styles.avatarLarge}><Text style={styles.avatarTextLarge}>{String(profile.name ?? "W").split(" ").map((p: string) => p[0]).slice(0, 2).join("").toUpperCase()}</Text></View><Text style={styles.profileName}>{profile.name}</Text><Text style={styles.muted}>{profile.designation ?? profile.role} · {profile.employeeId}</Text></View>
    <View style={styles.formCard}>{fields.filter(([, value]) => value !== null && value !== undefined && value !== "").map(([label, value]) => <View style={styles.profileField} key={String(label)}><Text style={styles.profileLabel}>{label}</Text><Text style={styles.profileValue}>{String(value)}</Text></View>)}</View>
    <SectionTitle title="My documents" />
    {(data.profileDocuments ?? []).map((doc: AnyRecord) => <View style={styles.listCard} key={doc.id}><View style={{ flex: 1 }}><Text style={styles.cardTitle}>{doc.originalName}</Text><Text style={styles.muted}>{doc.category} · {dateLabel(doc.createdAt)}</Text></View><Text style={styles.smallMuted}>{Math.round((doc.sizeBytes ?? 0) / 1024)} KB</Text></View>)}
    {!data.profileDocuments?.length ? <EmptyState title="No documents listed" body="HR-managed employee documents will be listed here." /> : null}
  </>;
}

function PageHeading({ title, subtitle }: { title: string; subtitle: string }) { return <View style={styles.pageHeading}><Text style={styles.pageTitle}>{title}</Text><Text style={styles.muted}>{subtitle}</Text></View>; }
function SectionTitle({ title, subtitle }: { title: string; subtitle?: string }) { return <View style={styles.sectionTitle}><Text style={styles.sectionTitleText}>{title}</Text>{subtitle ? <Text style={styles.smallMuted}>{subtitle}</Text> : null}</View>; }
function StatCard({ label, value, detail }: { label: string; value: string; detail: string }) { return <View style={styles.statCard}><Text style={styles.statValue}>{value}</Text><Text style={styles.statLabel}>{label}</Text><Text style={styles.smallMuted}>{detail}</Text></View>; }
function Field(props: { label: string; value: string; onChangeText: (v: string) => void; placeholder?: string; multiline?: boolean; keyboardType?: any; autoCapitalize?: any }) {
  return <View style={styles.fieldWrap}><Text style={styles.fieldLabel}>{props.label}</Text><TextInput value={props.value} onChangeText={props.onChangeText} placeholder={props.placeholder} placeholderTextColor={COLORS.mutedLight} multiline={props.multiline} keyboardType={props.keyboardType ?? "default"} autoCapitalize={props.autoCapitalize ?? "sentences"} style={[styles.input, props.multiline && styles.textArea]} textAlignVertical={props.multiline ? "top" : "center"} /></View>;
}
function PrimaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) { return <Pressable onPress={onPress} disabled={disabled} style={[styles.primaryButton, disabled && styles.buttonDisabled]}><Text style={styles.primaryButtonText}>{label}</Text></Pressable>; }
function SecondaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) { return <Pressable onPress={onPress} disabled={disabled} style={[styles.secondaryButton, disabled && styles.buttonDisabled]}><Text style={styles.secondaryButtonText}>{label}</Text></Pressable>; }
function DangerButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) { return <Pressable onPress={onPress} disabled={disabled} style={[styles.dangerButton, disabled && styles.buttonDisabled]}><Text style={styles.dangerButtonText}>{label}</Text></Pressable>; }
function TextButton({ label, onPress }: { label: string; onPress: () => void }) { return <Pressable onPress={onPress} style={styles.textButton}><Text style={styles.textButtonLabel}>{label}</Text></Pressable>; }
function Segment({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) { return <Pressable onPress={onPress} style={[styles.segment, active && styles.segmentActive]}><Text style={[styles.segmentText, active && styles.segmentTextActive]}>{label}</Text></Pressable>; }
function StatusPill({ value }: { value: string }) { const label = String(value ?? "UNKNOWN").replaceAll("_", " "); const tone = ["APPROVED", "PRESENT", "ACTIVE"].includes(value) ? styles.statusGood : ["REJECTED", "ABSENT", "INACTIVE"].includes(value) ? styles.statusBad : styles.statusPending; return <View style={[styles.statusPill, tone]}><Text style={styles.statusPillText}>{label}</Text></View>; }
function EmptyState({ title, body }: { title: string; body: string }) { return <View style={styles.emptyState}><Text style={styles.emptyTitle}>{title}</Text><Text style={styles.muted}>{body}</Text></View>; }

const COLORS = { navy: "#0B2F55", navy2: "#123F6D", blue: "#3984E8", pale: "#EAF2FC", background: "#F4F7FB", white: "#FFFFFF", text: "#142D45", muted: "#718198", mutedLight: "#A1ADBC", line: "#E5EBF2", green: "#117A54", red: "#B43B46", amber: "#946200" };
const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: COLORS.background },
  topBar: { backgroundColor: COLORS.navy, paddingHorizontal: 20, paddingTop: Platform.OS === "android" ? 16 : 54, paddingBottom: 15, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { color: COLORS.white, fontSize: 18, letterSpacing: 2.5, fontWeight: "900" }, brandSub: { color: "#AAC5E1", fontSize: 8, fontWeight: "700", letterSpacing: 2, marginTop: 2 },
  logoutButton: { borderWidth: 1, borderColor: "#547492", borderRadius: 18, paddingHorizontal: 13, paddingVertical: 8 }, logoutText: { color: COLORS.white, fontSize: 12, fontWeight: "700" },
  tabRail: { backgroundColor: COLORS.white, borderBottomWidth: 1, borderColor: COLORS.line }, tabRailContent: { paddingHorizontal: 14, paddingVertical: 10, gap: 8 }, tabPill: { borderRadius: 18, paddingHorizontal: 13, paddingVertical: 8, backgroundColor: "#F1F4F8" }, tabPillActive: { backgroundColor: COLORS.navy }, tabPillText: { color: COLORS.muted, fontSize: 12, fontWeight: "700" }, tabPillTextActive: { color: COLORS.white },
  notice: { backgroundColor: "#FFF3D8", paddingHorizontal: 18, paddingVertical: 10 }, noticeText: { color: COLORS.amber, fontSize: 12, fontWeight: "600" },
  content: { flex: 1 }, contentInner: { padding: 18, paddingBottom: 36 }, footer: { textAlign: "center", color: COLORS.mutedLight, fontSize: 10, marginTop: 28, marginBottom: 8 },
  loading: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: COLORS.background, gap: 12 }, muted: { color: COLORS.muted, fontSize: 12, lineHeight: 18 }, smallMuted: { color: COLORS.muted, fontSize: 10, lineHeight: 15, marginTop: 3 }, eyebrow: { color: COLORS.blue, fontSize: 9, fontWeight: "900", letterSpacing: 1.6, marginBottom: 6 },
  greetingRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }, pageTitle: { color: COLORS.text, fontSize: 25, lineHeight: 32, fontWeight: "900", letterSpacing: -0.6 }, pageHeading: { marginBottom: 18 }, avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: COLORS.pale, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#D6E5F8" }, avatarText: { color: COLORS.navy, fontSize: 15, fontWeight: "900" },
  attendanceHero: { borderRadius: 20, padding: 19, backgroundColor: COLORS.navy, marginBottom: 20, overflow: "hidden" }, heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, heroLabel: { color: "#BCD0E4", fontSize: 9, fontWeight: "900", letterSpacing: 1.5 }, statusBadge: { color: "#E6F0FB", backgroundColor: "#315777", borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, fontSize: 9, overflow: "hidden", fontWeight: "800" }, heroTime: { color: COLORS.white, fontSize: 39, fontWeight: "900", marginTop: 12, letterSpacing: -1 }, heroSub: { color: "#B5CBE0", fontSize: 11, marginTop: -2 }, heroDivider: { height: 1, backgroundColor: "#345675", marginVertical: 16 }, heroMetrics: { flexDirection: "row", justifyContent: "space-between", marginBottom: 17 }, heroMetricValue: { color: COLORS.white, fontSize: 17, fontWeight: "800" }, heroMetricLabel: { color: "#B5CBE0", fontSize: 10, marginTop: 3 }, heroFootnote: { color: "#B5CBE0", fontSize: 9, marginTop: 10, lineHeight: 14 },
  sectionTitle: { marginTop: 10, marginBottom: 11 }, sectionTitleText: { color: COLORS.text, fontSize: 16, fontWeight: "900" }, statGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 17 }, statCard: { width: "48%", flexGrow: 1, borderRadius: 14, padding: 14, backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.line }, statValue: { color: COLORS.navy, fontSize: 25, fontWeight: "900" }, statLabel: { color: COLORS.text, fontSize: 11, fontWeight: "800", marginTop: 4 },
  balanceRow: { flexDirection: "row", flexWrap: "wrap", gap: 9, marginBottom: 16 }, balanceCard: { backgroundColor: COLORS.white, borderWidth: 1, borderColor: COLORS.line, borderRadius: 13, paddingVertical: 13, paddingHorizontal: 15, minWidth: 82, flexGrow: 1 }, balanceValue: { color: COLORS.navy, fontSize: 22, fontWeight: "900" }, balanceLabel: { color: COLORS.muted, fontSize: 10, fontWeight: "800", marginTop: 3 },
  listCard: { flexDirection: "row", alignItems: "center", gap: 11, backgroundColor: COLORS.white, borderRadius: 13, padding: 13, borderWidth: 1, borderColor: COLORS.line, marginBottom: 8 }, cardTitle: { color: COLORS.text, fontSize: 12, fontWeight: "800" }, milestoneIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: COLORS.pale, alignItems: "center", justifyContent: "center" }, milestoneDays: { color: COLORS.blue, fontSize: 11, fontWeight: "900" }, infoCard: { backgroundColor: COLORS.white, borderRadius: 13, padding: 15, borderWidth: 1, borderColor: COLORS.line, marginBottom: 16, gap: 6 },
  primaryButton: { backgroundColor: COLORS.blue, paddingVertical: 13, paddingHorizontal: 16, borderRadius: 12, alignItems: "center", justifyContent: "center", marginTop: 8 }, primaryButtonText: { color: COLORS.white, fontSize: 12, fontWeight: "900" }, secondaryButton: { backgroundColor: COLORS.white, borderColor: "#B8CDE3", borderWidth: 1, paddingVertical: 13, paddingHorizontal: 16, borderRadius: 12, alignItems: "center", justifyContent: "center", marginTop: 8 }, secondaryButtonText: { color: COLORS.navy, fontSize: 12, fontWeight: "900" }, dangerButton: { backgroundColor: "#FFF0F0", borderColor: "#F1D1D3", borderWidth: 1, paddingVertical: 13, paddingHorizontal: 16, borderRadius: 12, alignItems: "center", justifyContent: "center", marginTop: 8 }, dangerButtonText: { color: COLORS.red, fontSize: 12, fontWeight: "900" }, buttonDisabled: { opacity: 0.45 }, buttonRow: { flexDirection: "row", gap: 9, marginTop: 3 },
  formCard: { backgroundColor: COLORS.white, borderRadius: 16, padding: 15, borderWidth: 1, borderColor: COLORS.line, marginBottom: 18 }, fieldWrap: { marginTop: 12 }, fieldLabel: { color: COLORS.text, fontSize: 10, fontWeight: "800", marginBottom: 6 }, input: { backgroundColor: "#FAFBFD", borderWidth: 1, borderColor: COLORS.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 11, color: COLORS.text, fontSize: 13, minHeight: 43 }, textArea: { minHeight: 90, paddingTop: 11 }, segmentRow: { flexDirection: "row", gap: 7, marginBottom: 4 }, leaveTypeWrap: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 12 }, segment: { borderRadius: 9, backgroundColor: "#F0F3F7", paddingHorizontal: 10, paddingVertical: 9 }, segmentActive: { backgroundColor: COLORS.navy }, segmentText: { color: COLORS.muted, fontWeight: "800", fontSize: 10 }, segmentTextActive: { color: COLORS.white },
  statusPill: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 20, alignSelf: "center" }, statusGood: { backgroundColor: "#E3F5EC" }, statusBad: { backgroundColor: "#FCE8E9" }, statusPending: { backgroundColor: "#FFF2D9" }, statusPillText: { color: COLORS.text, fontSize: 8, fontWeight: "900" }, emptyState: { backgroundColor: COLORS.white, borderRadius: 13, padding: 18, alignItems: "center", borderColor: COLORS.line, borderWidth: 1, marginBottom: 14, gap: 6 }, emptyTitle: { color: COLORS.text, fontSize: 12, fontWeight: "900" },
  reviewCard: { backgroundColor: COLORS.white, padding: 14, borderRadius: 14, borderColor: COLORS.line, borderWidth: 1, marginBottom: 10 }, avatarSmall: { width: 34, height: 34, borderRadius: 17, backgroundColor: COLORS.pale, alignItems: "center", justifyContent: "center" }, avatarTextSmall: { color: COLORS.navy, fontSize: 13, fontWeight: "900" }, profileHero: { alignItems: "center", backgroundColor: COLORS.white, borderRadius: 16, padding: 20, borderWidth: 1, borderColor: COLORS.line, marginBottom: 12 }, avatarLarge: { width: 70, height: 70, borderRadius: 35, backgroundColor: COLORS.pale, alignItems: "center", justifyContent: "center", marginBottom: 10 }, avatarTextLarge: { color: COLORS.navy, fontWeight: "900", fontSize: 24 }, profileName: { color: COLORS.text, fontSize: 17, fontWeight: "900", marginBottom: 4 }, profileField: { paddingVertical: 10, borderBottomWidth: 1, borderColor: COLORS.line }, profileLabel: { color: COLORS.muted, fontSize: 9, fontWeight: "800", marginBottom: 4 }, profileValue: { color: COLORS.text, fontSize: 12, fontWeight: "700" },
  loginRoot: { flex: 1, backgroundColor: COLORS.background }, loginScroll: { flexGrow: 1, padding: 19, justifyContent: "center" }, loginHero: { backgroundColor: COLORS.navy, borderRadius: 20, padding: 22, marginBottom: 15 }, logoMark: { width: 43, height: 43, borderRadius: 14, backgroundColor: COLORS.blue, alignItems: "center", justifyContent: "center", marginBottom: 13 }, logoLetters: { color: COLORS.white, fontSize: 25, fontWeight: "900" }, loginBrand: { color: COLORS.white, fontSize: 21, fontWeight: "900", letterSpacing: 1 }, loginTag: { color: "#9FBDD9", fontSize: 8, fontWeight: "900", letterSpacing: 1.7, marginTop: 3 }, loginHeadline: { color: COLORS.white, fontSize: 30, fontWeight: "900", marginTop: 25, lineHeight: 34 }, loginHeadlineAccent: { color: "#77B1FF" }, loginDescription: { color: "#C1D4E7", fontSize: 12, lineHeight: 19, marginTop: 10, maxWidth: 250 }, loginCard: { backgroundColor: COLORS.white, borderRadius: 20, padding: 20, borderWidth: 1, borderColor: COLORS.line }, loginTitle: { color: COLORS.text, fontSize: 21, fontWeight: "900", marginBottom: 6 }, devOtp: { color: COLORS.green, fontSize: 11, fontWeight: "900", marginTop: 10 }, successText: { color: COLORS.green, fontSize: 11, marginTop: 12 }, errorText: { color: COLORS.red, fontSize: 11, marginTop: 12 }, textButton: { paddingVertical: 13, alignItems: "center" }, textButtonLabel: { color: COLORS.blue, fontSize: 11, fontWeight: "800" }, loginFootnote: { color: COLORS.muted, fontSize: 9, lineHeight: 14, borderTopWidth: 1, borderColor: COLORS.line, paddingTop: 13, marginTop: 15 },
});
