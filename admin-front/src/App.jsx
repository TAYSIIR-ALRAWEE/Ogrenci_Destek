import { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Area, AreaChart
} from "recharts";
import Departments from "./Departments";
import { useAuth } from "./AuthContext";
import UserAvatar from "./UserAvatar";
import ProfileModal from "./ProfileModal";
import AdminUserProfileModal from "./AdminUserProfileModal";
import myLogo from './assets/hero.png';


// ─── Tasarım Belirteçleri ────────────────────────────────────────────────────────────
const C = {
  bg: "#F7F8FA",
  surface: "#FFFFFF",
  sidebar: "#FFFFFF",
  border: "#EAECF0",
  accent: "#5B6AF0",
  accentLight: "#EEF0FD",
  accentMid: "#8B96F5",
  text: "#111827",
  textMid: "#6B7280",
  textLight: "#9CA3AF",
  open: { bg: "#FFF4E5", text: "#B45309" },
  closed: { bg: "#ECFDF5", text: "#065F46" },
  progress: { bg: "#EFF6FF", text: "#1D4ED8" },
};

// ─── API ──────────────────────────────────────────────────────────────────────
const API = "http://localhost:8000/api/v1/web-admin";
function getAuthHeaders() {
  const t = localStorage.getItem("hd_token");
  return t ? { "Authorization": `Bearer ${t}` } : {};
}
async function apiFetch(path) {
  const res = await fetch(`${API}${path}`, { headers: getAuthHeaders() });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}



// ─── Yardımcı İşlevler ────────────────────────────────────────────────────────────────
function fmtDate(iso) {
  return new Date(iso).toLocaleDateString("tr-TR", { day: "2-digit", month: "short", year: "numeric" });
}

// Ensure a UTC datetime string (possibly without 'Z' suffix, as returned by SQLAlchemy/PostgreSQL)
// is always parsed as UTC, not as browser-local time.
// For example: "2026-05-28T16:18:00" → treated as UTC → displayed as 19:18 in UTC+3.
function toUtcDate(iso) {
  if (!iso) return null;
  // If the string has no timezone indicator, append 'Z' to mark it as UTC.
  const normalized = /[Zz]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : iso + "Z";
  const d = new Date(normalized);
  return isNaN(d.getTime()) ? null : d;
}

function fmtDateOnly(iso) {
  if (!iso) return "—";
  const d = toUtcDate(iso);
  if (!d) return "—";
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}.${month}.${year}`;
}

function formatTimeOnly(iso) {
  if (!iso) return "--:--";
  const d = toUtcDate(iso);
  if (!d) return "--:--";
  const hr = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${hr}:${min}`;
}

function fmtDateTimeFull(iso) {
  if (!iso) return "—";
  const d = toUtcDate(iso);
  if (!d) return "—";
  const dateStr = d.toLocaleDateString("tr-TR", { day: "2-digit", month: "long", year: "numeric" });
  const hr = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${dateStr} - ${hr}:${min}`;
}

function StatusChip({ status }) {
  const map = {
    open: { label: "Açık", ...C.open },
    closed: { label: "Kapalı", ...C.closed },
    in_progress: { label: "İşlemde", ...C.progress },
  };
  const s = map[status] || { label: status, bg: C.border, text: C.textMid };
  return (
    <span style={{
      background: s.bg, color: s.text,
      padding: "3px 10px", borderRadius: 20,
      fontSize: 12, fontWeight: 600, letterSpacing: "0.02em", whiteSpace: "nowrap",
    }}>{s.label}</span>
  );
}

function Shimmer({ w = "100%", h = 16 }) {
  return (
    <div style={{
      width: w, height: h, borderRadius: 6,
      background: "linear-gradient(90deg,#F0F0F0 25%,#E0E0E0 50%,#F0F0F0 75%)",
      backgroundSize: "200% 100%", animation: "shimmer 1.4s infinite",
    }} />
  );
}

// ─── İkonlar ────────────────────────────────────────────────────────────────────
const Icon = {
  dashboard: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" /><rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" /></svg>,
  tickets: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>,
  users: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" /></svg>,
  departments: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M3 21h18" /><path d="M5 21V5a2 2 0 012-2h10a2 2 0 012 2v16" /><path d="M9 21v-4a2 2 0 012-2h2a2 2 0 012 2v4" /><path d="M9 7h6" /><path d="M9 11h6" /></svg>,
  settings: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" /></svg>,
  search: <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" /></svg>,
  bell: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 01-3.46 0" /></svg>,
  students: <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M12 14l9-5-9-5-9 5 9 5z" /><path d="M12 14l6.16-3.422a12.083 12.083 0 01.665 6.479A11.952 11.952 0 0012 20.055a11.952 11.952 0 00-6.824-2.998 12.078 12.078 0 01.665-6.479L12 14z" /></svg>,
  staff: <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" /></svg>,
  openT: <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /><path d="M12 8v4l3 3" /></svg>,
  closedT: <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 11-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" /></svg>,
  xmark: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" /></svg>,
  check: <svg width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12" /></svg>,
};

// ─── Gezinti Yapılandırması ───────────────────────────────────────────────────────────────
const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: Icon.dashboard },
  { id: "tickets", label: "Talepler", icon: Icon.tickets },
  { id: "kullaniciler", label: "Kullanıcılar", icon: Icon.users },
  { id: "departmanlar", label: "Departmanlar", icon: Icon.departments },
  { id: "ayarlar", label: "Ayarlar", icon: Icon.settings },
];

// ─── Talep Detayı Modalı ───────────────────────────────────────────────────────
function TicketModal({ ticket, onClose, onMarkClosed }) {
  const [messages, setMessages] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messageError, setMessageError] = useState(false);
  const messageContainerRef = useRef(null);

  // Listen to WebSocket broadcasts for new incoming/outgoing messages
  useEffect(() => {
    if (!ticket) return;
    const handleWsMessage = (e) => {
      const incomingData = e.detail;
      if (incomingData && incomingData.type === "NEW_MESSAGE" && incomingData.ticket_id === ticket.id) {
        setMessages(prevMessages => {
          // Avoid duplicate messages
          if (prevMessages.some(m => m.id === incomingData.message.id)) {
            return prevMessages;
          }
          return [...prevMessages, incomingData.message];
        });
      }
    };
    window.addEventListener("ws_message", handleWsMessage);
    return () => window.removeEventListener("ws_message", handleWsMessage);
  }, [ticket?.id]);

  // Smooth auto-scroll behavior to scroll down to the latest message
  useEffect(() => {
    if (messageContainerRef.current) {
      messageContainerRef.current.scrollTo({
        top: messageContainerRef.current.scrollHeight,
        behavior: "smooth"
      });
    }
  }, [messages]);

  // Handle both ISO datetime string and simple HH:MM time payload format
  function formatMessageTime(dateStr) {
    if (!dateStr) return "";
    if (typeof dateStr === "string" && dateStr.length === 5 && dateStr.includes(":")) {
      return dateStr;
    }
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
    } catch {
      return dateStr;
    }
  }

  useEffect(() => {
    if (!ticket) return;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ticket, onClose]);

  // Talep açıldığında mesajları getir
  useEffect(() => {
    if (!ticket) return;
    setLoadingMessages(true);
    setMessageError(false);

    axios
      .get(`${API}/tickets/${ticket.id}/messages`, { headers: getAuthHeaders() })
      .then(res => {
        setMessages(res.data || []);
        setLoadingMessages(false);
      })
      .catch(() => {
        setMessageError(true);
        setLoadingMessages(false);
        setMessages([]);
      });
  }, [ticket?.id]);

  if (!ticket) return null;

  const isClosed = ticket.status === "closed";

  // Calculate response time
  function calculateResponseTime() {
    if (!messages || messages.length === 0) return "Henüz yanıtlanmadı";

    // İlk PERSONEL_ÖĞRENCİ mesajını bul
    const staffResponse = messages.find(msg => msg.direction === "STAFF_TO_STUDENT");
    if (!staffResponse) return "Henüz yanıtlanmadı";

    const createdTime = new Date(ticket.created_at).getTime();
    const responseTime = new Date(staffResponse.created_at).getTime();
    const diffMs = responseTime - createdTime;

    // Okunabilir formata dönüştür (Türkçe)
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffDays > 0) {
      const remainingHours = diffHours % 24;
      return remainingHours > 0
        ? `${diffDays} Gün ${remainingHours} Saat`
        : `${diffDays} Gün`;
    } else if (diffHours > 0) {
      const remainingMins = diffMins % 60;
      return remainingMins > 0
        ? `${diffHours} Saat ${remainingMins} Dakika`
        : `${diffHours} Saat`;
    } else {
      return `${diffMins} Dakika`;
    }
  }

  function DetailRow({ label, children }) {
    return (
      <div style={{ padding: "14px 0", borderBottom: `1px solid ${C.border}` }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: C.textLight, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 5 }}>
          {label}
        </div>
        <div style={{ fontSize: 14, color: C.text, fontWeight: 500 }}>{children}</div>
      </div>
    );
  }

  return (
    // Arka plan
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: "fixed", inset: 0,
        background: "rgba(17,24,39,0.4)",
        backdropFilter: "blur(3px)",
        display: "flex", alignItems: "center", justifyContent: "center",
        zIndex: 100, animation: "fadeIn 0.15s ease",
      }}
    >
      {/* Panel */}
      <div style={{
        background: C.surface, borderRadius: 18,
        width: "100%", maxWidth: 520, margin: "0 16px",
        maxHeight: "90vh",
        boxShadow: "0 24px 64px rgba(0,0,0,0.18), 0 0 0 1px rgba(0,0,0,0.04)",
        display: "flex", flexDirection: "column",
        animation: "slideUp 0.2s ease", overflow: "hidden",
      }}>

        {/* Başlık */}
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "20px 24px", borderBottom: `1px solid ${C.border}`,
        }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: C.text, letterSpacing: "-0.01em" }}>
              Talep Detayı
            </div>
            <div style={{ fontSize: 12, color: C.textMid, marginTop: 2 }}>Talep #{ticket.id}</div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8,
              padding: "6px", cursor: "pointer", color: C.textMid,
              display: "flex", alignItems: "center", transition: "all 0.15s",
            }}
            onMouseEnter={e => e.currentTarget.style.background = C.border}
            onMouseLeave={e => e.currentTarget.style.background = C.bg}
          >
            {Icon.xmark}
          </button>
        </div>

        {/* Gövde */}
        <div style={{ padding: "20px 24px", flex: 1, overflowY: "auto" }}>
          <DetailRow label="Durum"><StatusChip status={ticket.status} /></DetailRow>
          <DetailRow label="Öğrenci">{ticket.student_display_name || "—"}</DetailRow>
          <DetailRow label="Konu">{ticket.subject || "—"}</DetailRow>
          <DetailRow label="Sorumlu Personel">
            <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {ticket.assigned_staff_name || "Atanmadı"}
              {ticket.escalation_level > 1 && (
                <span style={{
                  fontSize: 11, fontWeight: 700,
                  color: "#EA580C",
                  background: "#FFF7ED",
                  border: "1px solid #FED7AA",
                  borderRadius: 6,
                  padding: "1px 7px",
                  letterSpacing: "0.02em",
                }}>⚠️ Admin Yönlendirmesi</span>
              )}
            </span>
          </DetailRow>
          <DetailRow label="Oluşturulma Tarihi">{fmtDateTimeFull(ticket.created_at)}</DetailRow>
          <DetailRow label="Kapanış Tarihi ve Saati">
            {ticket.status === "closed" ? fmtDateTimeFull(ticket.closed_at) : "Henüz kapatılmadı"}
          </DetailRow>
          <DetailRow label="Yanıt Süresi">{calculateResponseTime()}</DetailRow>

          {/* CSAT Değerlendirme Bölümü */}
          {ticket.rating && (
            <div style={{
              background: "#FFFBEB",
              border: "1px solid #FEF3C7",
              borderRadius: 12,
              padding: "16px",
              marginTop: 16,
              marginBottom: 16,
            }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#D97706", textTransform: "uppercase", letterSpacing: "0.06em", marginBottom: 6 }}>
                ÖĞRENCİ GERİ BİLDİRİMİ (CSAT)
              </div>
              <div style={{ fontSize: 18, color: "#F59E0B", marginBottom: ticket.rating_comment ? 10 : 0 }}>
                {"⭐️".repeat(ticket.rating)}
              </div>
              {ticket.rating_comment && (
                <div style={{
                  background: "#FFF",
                  border: "1px solid #F3F4F6",
                  borderRadius: 8,
                  padding: "10px 12px",
                  fontSize: 13,
                  color: C.textMid,
                  fontStyle: "italic",
                  lineHeight: 1.4,
                }}>
                  "{ticket.rating_comment}"
                </div>
              )}
            </div>
          )}

          {/* Mesajlar Bölümü */}
          <div style={{ marginTop: 28, paddingTop: 20, borderTop: `1px solid ${C.border}` }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: C.textLight, textTransform: "uppercase", letterSpacing: "0.07em", marginBottom: 12 }}>
              Mesaj Geçmişi
            </div>

            {loadingMessages ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {[1, 2, 3].map(i => (
                  <Shimmer key={i} h={40} w="100%" />
                ))}
              </div>
            ) : messageError ? (
              <div style={{ padding: 12, background: C.bg, borderRadius: 8, color: C.textMid, fontSize: 12, textAlign: "center" }}>
                Mesajlar yüklenemedi
              </div>
            ) : messages.length === 0 ? (
              <div style={{ padding: 12, background: C.bg, borderRadius: 8, color: C.textMid, fontSize: 12, textAlign: "center" }}>
                Henüz mesaj yok
              </div>
            ) : (
              <div
                ref={messageContainerRef}
                style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 300, overflowY: "auto" }}
              >
                {/* Deduplicate by id before rendering */}
                {messages
                  .filter((msg, idx, arr) => arr.findIndex(m => m.id === msg.id) === idx)
                  .map(msg => {
                    // DB returns lowercase direction strings ("student_to_bot", "staff_to_student")
                    const dir = (msg.direction || "").toLowerCase();
                    const isStudent = dir === "student_to_bot" || dir === "student_to_staff";
                    const label = isStudent ? "Öğrenci" : "Destek";
                    return (
                      <div
                        key={msg.id}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: isStudent ? "flex-start" : "flex-end",
                        }}
                      >
                        {/* Sender label */}
                        <div style={{
                          fontSize: 10, fontWeight: 700,
                          color: isStudent ? C.textMid : C.accent,
                          textTransform: "uppercase", letterSpacing: "0.05em",
                          marginBottom: 3,
                        }}>
                          {label}
                        </div>
                        <div
                          style={{
                            maxWidth: "75%",
                            padding: "10px 12px",
                            borderRadius: isStudent ? "4px 12px 12px 12px" : "12px 4px 12px 12px",
                            background: isStudent ? "#F3F4F6" : C.accent,
                            color: isStudent ? "#1F2937" : "#fff",
                            fontSize: 13,
                            lineHeight: 1.55,
                            wordBreak: "break-word",
                            boxShadow: "0 1px 3px rgba(0,0,0,0.06)",
                          }}
                        >
                          {msg.text}
                          <div style={{ fontSize: 10, marginTop: 5, opacity: 0.65, textAlign: "right" }}>
                            {formatMessageTime(msg.created_at)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>

        {/* Alt Kısım */}
        <div style={{
          display: "flex", gap: 10, justifyContent: "flex-end",
          padding: "16px 24px", borderTop: `1px solid ${C.border}`,
          background: C.bg,
        }}>
          {/* Cancel */}
          <button
            onClick={onClose}
            style={{
              padding: "9px 20px", borderRadius: 9,
              border: `1px solid ${C.border}`, background: C.surface,
              color: C.textMid, fontSize: 13, fontWeight: 600, cursor: "pointer",
              transition: "all 0.15s",
            }}
            onMouseEnter={e => e.currentTarget.style.background = C.border}
            onMouseLeave={e => e.currentTarget.style.background = C.surface}
          >
            İptal
          </button>

          {/* Mark as closed */}
          <button
            onClick={() => onMarkClosed(ticket)}
            disabled={isClosed}
            style={{
              padding: "9px 20px", borderRadius: 9, border: "none",
              background: isClosed ? "#D1D5DB" : C.accent,
              color: isClosed ? C.textLight : "#fff",
              fontSize: 13, fontWeight: 600,
              cursor: isClosed ? "not-allowed" : "pointer",
              display: "flex", alignItems: "center", gap: 7,
              transition: "background 0.15s",
              opacity: isClosed ? 0.75 : 1,
            }}
            onMouseEnter={e => { if (!isClosed) e.currentTarget.style.background = "#4757D4"; }}
            onMouseLeave={e => { if (!isClosed) e.currentTarget.style.background = C.accent; }}
          >
            {Icon.check}
            {isClosed ? "Zaten Kapalı" : "Kapalı Olarak İşaretle"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Yan Menü ──────────────────────────────────────────────────────────────────
function Sidebar({ currentView, onNavigate, user, onOpenProfile }) {
  const role = user?.role || "staff";
  const filteredNavItems = NAV_ITEMS.filter(item => {
    // Staff can see dashboard, tickets, and departmanlar (read-only)
    // Only admin sees kullaniciler and ayarlar
    if (role === "staff" && ["kullaniciler", "ayarlar"].includes(item.id)) {
      return false;
    }
    return true;
  });

  return (
    <aside style={{
      width: 220, minHeight: "100vh", background: C.sidebar,
      borderRight: `1px solid ${C.border}`,
      display: "flex", flexDirection: "column", flexShrink: 0,
    }}>
      <div style={{ padding: "28px 24px 20px", borderBottom: `1px solid ${C.border}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{
            width: 32, height: 32, background: "transparent",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            <img src={myLogo} alt="Logo" style={{ width: "32px", height: "32px", objectFit: "contain" }} />
          </div>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.text, letterSpacing: "-0.01em" }}>Helpdesk</div>
            <div style={{ fontSize: 10, color: C.textLight, fontWeight: 500 }}>Admin Panel</div>
          </div>
        </div>
      </div>

      <nav style={{ padding: "16px 12px", flex: 1 }}>
        <div style={{ fontSize: 10, fontWeight: 600, color: C.textLight, letterSpacing: "0.08em", padding: "0 12px 8px", textTransform: "uppercase" }}>
          Ana Menü
        </div>
        {filteredNavItems.map(item => {
          const active = currentView === item.id;
          return (
            <div
              key={item.id}
              onClick={() => onNavigate(item.id)}
              style={{
                display: "flex", alignItems: "center", gap: 10,
                padding: "9px 12px", borderRadius: 8, marginBottom: 2,
                cursor: "pointer",
                background: active ? C.accentLight : "transparent",
                color: active ? C.accent : C.textMid,
                fontWeight: active ? 600 : 400,
                fontSize: 13.5, transition: "all 0.15s",
                userSelect: "none",
              }}
              onMouseEnter={e => { if (!active) e.currentTarget.style.background = C.bg; }}
              onMouseLeave={e => { if (!active) e.currentTarget.style.background = "transparent"; }}
            >
              {item.icon}
              {item.label}
            </div>
          );
        })}
      </nav>

      <div
        onClick={onOpenProfile}
        style={{
          margin: 12,
          padding: "10px 12px",
          background: C.bg,
          borderRadius: 10,
          display: "flex",
          alignItems: "center",
          gap: 10,
          cursor: "pointer",
          transition: "all 0.15s ease",
          border: `1px solid transparent`,
        }}
        onMouseEnter={e => {
          e.currentTarget.style.background = C.accentLight;
          e.currentTarget.style.borderColor = "rgba(91, 106, 240, 0.15)";
        }}
        onMouseLeave={e => {
          e.currentTarget.style.background = C.bg;
          e.currentTarget.style.borderColor = "transparent";
        }}
      >
        <UserAvatar user={user} size={30} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: C.text, textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }} title={user?.name}>
            {user?.name || "Kullanıcı"}
          </div>
          <div style={{ fontSize: 10, color: C.textLight, fontWeight: 500 }}>
            {role === "admin" ? "Süper Yönetici" : "Destek Personeli"}
          </div>
        </div>
      </div>
    </aside>
  );
}

// ─── Üst Menü ───────────────────────────────────────────────────────────────────
function Topbar({ onNavigate, onSelectTicket, wsStatus, wsAlertSignal, onLogout, user, onOpenProfile }) {
  const [alerts, setAlerts] = useState([]);
  const [showDropdown, setShowDropdown] = useState(false);

  const fetchAlerts = useCallback(() => {
    fetch(`${API}/alerts`, { headers: getAuthHeaders() })
      .then(res => {
        if (!res.ok) throw new Error("API error");
        return res.json();
      })
      .then(data => {
        setAlerts(data || []);
      })
      .catch(err => {
        console.error("Failed to fetch alerts:", err);
      });
  }, []);

  useEffect(() => {
    fetchAlerts();
    // Fallback poll: her 60 saniyede bir — WS push zaten çoğu güncelleyi tetikler
    const interval = setInterval(fetchAlerts, 60000);
    return () => clearInterval(interval);
  }, [fetchAlerts]);

  // WS alert sinyali değişince bildirimleri yeniden çek
  useEffect(() => {
    if (wsAlertSignal > 0) fetchAlerts();
  }, [wsAlertSignal, fetchAlerts]);


  // Mark a single alert as read
  const handleAlertClick = async (alert) => {
    try {
      if (!alert.is_read) {
        // Optimistically mark single alert as read in UI
        setAlerts(prev => prev.map(a => a.id === alert.id ? { ...a, is_read: true } : a));
        await fetch(`${API}/alerts/${alert.id}/read`, {
          method: "PUT",
          headers: getAuthHeaders(),
        });
        fetchAlerts();
      }
      setShowDropdown(false);

      if (alert.ticket_id && onSelectTicket) {
        // Fetch full ticket details and open it
        const ticketRes = await fetch(`${API}/tickets/${alert.ticket_id}`, { headers: getAuthHeaders() });
        if (ticketRes.ok) {
          const ticketData = await ticketRes.json();
          onSelectTicket(ticketData);
        } else {
          // Fallback to placeholder if full fetch fails
          onSelectTicket({ id: alert.ticket_id, subject: `Talep #${alert.ticket_id}` });
        }
      }
    } catch (err) {
      console.error("Error reading alert:", err);
      fetchAlerts();
    }
  };

  // Mark all as read
  const handleMarkAllRead = async () => {
    try {
      // Optimistically update the UI state instantly
      setAlerts(prevAlerts => prevAlerts.map(a => ({ ...a, is_read: true })));

      await fetch(`${API}/alerts/mark-all-read`, {
        method: "PUT",
        headers: getAuthHeaders(),
      });
      fetchAlerts();
    } catch (err) {
      console.error("Error marking all read:", err);
      fetchAlerts();
    }
  };

  const unreadCount = alerts.filter(a => !a.is_read).length;

  return (
    <header style={{
      height: 60, background: C.surface, borderBottom: `1px solid ${C.border}`,
      display: "flex", alignItems: "center", padding: "0 28px", gap: 16,
      position: "sticky", top: 0, zIndex: 10,
    }}>
      <div style={{ flex: 1 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, background: C.bg, borderRadius: 8, padding: "7px 12px", maxWidth: 280, border: `1px solid ${C.border}` }}>
          <span style={{ color: C.textLight }}>{Icon.search}</span>
          <input placeholder="Ara…" style={{ border: "none", background: "transparent", outline: "none", fontSize: 13, color: C.text, width: "100%", fontFamily: "inherit" }} />
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 16, position: "relative" }}>
        {/* Live WS Status Dot */}
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: C.textMid }}>
          {wsStatus === "open" && (
            <>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#10B981", display: "inline-block", boxShadow: "0 0 0 2px #D1FAE5", animation: "pulse 2s infinite" }} />
              Canlı
            </>
          )}
          {wsStatus === "connecting" && (
            <>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#F59E0B", display: "inline-block", boxShadow: "0 0 0 2px #FEF3C7" }} />
              Bağlanıyor…
            </>
          )}
          {wsStatus === "closed" && (
            <>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#EF4444", display: "inline-block", boxShadow: "0 0 0 2px #FEE2E2" }} />
              Bağlantı Kesildi
            </>
          )}
        </div>

        {/* Notification Bell Container */}
        <div style={{ position: "relative" }}>
          <button
            onClick={() => setShowDropdown(prev => !prev)}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: showDropdown ? C.accent : C.textMid,
              position: "relative",
              padding: 6,
              borderRadius: "50%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "all 0.2s ease",
            }}
            onMouseEnter={e => e.currentTarget.style.background = C.bg}
            onMouseLeave={e => e.currentTarget.style.background = "none"}
          >
            {Icon.bell}
            {unreadCount > 0 && (
              <span style={{
                position: "absolute",
                top: 4,
                right: 4,
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: C.accent,
                boxShadow: `0 0 0 2px ${C.surface}`,
              }} />
            )}
          </button>

          {/* Dropdown Menu */}
          {showDropdown && (
            <div style={{
              position: "absolute",
              top: "100%",
              right: 0,
              marginTop: 8,
              width: 340,
              background: C.surface,
              border: `1px solid ${C.border}`,
              borderRadius: 12,
              boxShadow: "0 10px 25px -5px rgba(0,0,0,0.1), 0 8px 10px -6px rgba(0,0,0,0.1)",
              zIndex: 100,
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }}>
              {/* Header */}
              <div style={{
                padding: "12px 16px",
                borderBottom: `1px solid ${C.border}`,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                background: C.bg,
              }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>Sistem Bildirimleri</span>
                {unreadCount > 0 && (
                  <span style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: C.accent,
                    background: C.accentLight,
                    padding: "2px 8px",
                    borderRadius: 10
                  }}>
                    {unreadCount} Yeni
                  </span>
                )}
              </div>

              {/* Alerts List */}
              <div style={{ maxHeight: 280, overflowY: "auto" }}>
                {alerts.length === 0 ? (
                  <div style={{ padding: "30px 16px", textAlign: "center", color: C.textLight }}>
                    <div style={{ fontSize: 24, marginBottom: 8 }}>🔔</div>
                    <div style={{ fontSize: 12, fontWeight: 500 }}>Herhangi bir bildirim yok.</div>
                  </div>
                ) : (
                  alerts.map((alert) => {
                    const ignoredStaff = alert.ignored_by_staff || [];
                    const staffText = ignoredStaff.length > 0 ? ignoredStaff.join(", ") : "Temsilciler";
                    return (
                      <div
                        key={alert.id}
                        onClick={() => handleAlertClick(alert)}
                        style={{
                          padding: "12px 16px",
                          borderBottom: `1px solid ${C.border}`,
                          cursor: "pointer",
                          background: alert.is_read ? "transparent" : C.accentLight + "20",
                          transition: "background 0.15s ease",
                          display: "flex",
                          gap: 10,
                          alignItems: "flex-start",
                        }}
                        onMouseEnter={e => e.currentTarget.style.background = C.bg}
                        onMouseLeave={e => e.currentTarget.style.background = alert.is_read ? "transparent" : C.accentLight + "20"}
                      >
                        {/* Status Dot */}
                        {!alert.is_read && (
                          <span style={{
                            width: 6,
                            height: 6,
                            borderRadius: "50%",
                            background: C.accent,
                            marginTop: 6,
                            flexShrink: 0
                          }} />
                        )}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 3 }}>
                            <span style={{ fontSize: 12, fontWeight: 700, color: C.text }}>Talep #{alert.ticket_id}</span>
                            <span style={{ fontSize: 10, color: C.textLight }}>{new Date(alert.created_at).toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })}</span>
                          </div>
                          <p style={{
                            fontSize: 12,
                            color: C.textMid,
                            margin: "2px 0",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}>
                            {alert.message_snippet}
                          </p>
                          {ignoredStaff.length > 0 ? (
                            <span style={{ fontSize: 10.5, color: C.accent, display: "block", marginTop: 4, fontWeight: 600 }}>
                              ⚠️ {staffText} tarafından yanıtlanmadı
                            </span>
                          ) : (
                            <span style={{ fontSize: 10.5, color: "#10B981", display: "block", marginTop: 4, fontWeight: 600 }}>
                              💬 Yeni Talep / Mesaj Girişi
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Footer */}
              <div style={{
                padding: "8px 16px",
                borderTop: `1px solid ${C.border}`,
                display: "flex",
                justifyContent: "center",
                background: C.surface,
              }}>
                <button
                  onClick={handleMarkAllRead}
                  disabled={unreadCount === 0}
                  style={{
                    border: "none",
                    background: "none",
                    color: unreadCount === 0 ? C.textLight : C.accent,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: unreadCount === 0 ? "default" : "pointer",
                    transition: "color 0.15s ease",
                  }}
                  onMouseEnter={e => { if (unreadCount > 0) e.currentTarget.style.textDecoration = "underline"; }}
                  onMouseLeave={e => { e.currentTarget.style.textDecoration = "none"; }}
                >
                  Tümünü Okundu İşaretle
                </button>
              </div>
            </div>
          )}
        </div>

        {/* User avatar + Logout */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div
            onClick={onOpenProfile}
            style={{
              display: "flex",
              alignItems: "center",
              cursor: "pointer",
              transition: "transform 0.15s ease",
            }}
            onMouseEnter={e => e.currentTarget.style.transform = "scale(1.05)"}
            onMouseLeave={e => e.currentTarget.style.transform = "scale(1)"}
          >
            <UserAvatar user={user} size={32} />
          </div>
          <button
            onClick={onLogout}
            title="Çıkış Yap"
            style={{
              background: "#FEF2F2", border: "1px solid #FECACA",
              borderRadius: 8, padding: "6px 12px",
              fontSize: 12, fontWeight: 600, color: "#DC2626",
              cursor: "pointer", transition: "all 0.15s", fontFamily: "inherit",
            }}
            onMouseEnter={e => { e.currentTarget.style.background = "#FEE2E2"; }}
            onMouseLeave={e => { e.currentTarget.style.background = "#FEF2F2"; }}
          >
            Çıkış Yap
          </button>
        </div>
      </div>
    </header>
  );
}

// ─── Stat Card ────────────────────────────────────────────────────────────────
function StatCard({ label, value, icon, delta, accent }) {
  const bg = accent || C.accent;
  return (
    <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, padding: "22px 24px", flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 14, transition: "box-shadow 0.2s" }}
      onMouseEnter={e => e.currentTarget.style.boxShadow = "0 4px 20px rgba(0,0,0,0.07)"}
      onMouseLeave={e => e.currentTarget.style.boxShadow = "none"}
    >
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 500, color: C.textMid, marginBottom: 8, letterSpacing: "0.01em" }}>{label}</div>
          <div style={{ fontSize: 30, fontWeight: 700, color: C.text, lineHeight: 1, letterSpacing: "-0.02em" }}>
            {value ?? <Shimmer w={80} h={32} />}
          </div>
        </div>
        <div style={{ width: 40, height: 40, borderRadius: 10, background: bg + "18", display: "flex", alignItems: "center", justifyContent: "center", color: bg }}>{icon}</div>
      </div>
      {delta !== undefined && (
        <div style={{ fontSize: 12, color: C.textLight }}>
          <span style={{ color: "#10B981", fontWeight: 600 }}>↑ {delta}</span> bu ay
        </div>
      )}
    </div>
  );
}

// ─── Chart Tooltip ────────────────────────────────────────────────────────────
function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 14px", boxShadow: "0 4px 16px rgba(0,0,0,0.08)", fontSize: 13 }}>
      <div style={{ fontWeight: 600, color: C.text, marginBottom: 6 }}>{label}</div>
      {payload.map(p => (
        <div key={p.name} style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 3 }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: p.color, display: "inline-block" }} />
          <span style={{ color: C.textMid }}>{p.name === "open" ? "Açık" : "Kapalı"}:</span>
          <span style={{ fontWeight: 600, color: C.text }}>{p.value}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Paylaşılan Talepler Tablosu ─────────────────────────────────────────────────
function TicketsTable({ tickets, onRowClick, limit }) {
  const rows = limit ? tickets?.slice(0, limit) : tickets;
  return (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr style={{ background: C.bg }}>
          {["ID", "Öğrenci", "Konu", "Personel", "Tarih", "Durum", "Değerlendirme"].map(h => (
            <th key={h} style={{ padding: "10px 20px", textAlign: "left", fontSize: 11, fontWeight: 600, color: C.textLight, letterSpacing: "0.06em", textTransform: "uppercase" }}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows
          ? rows.map(t => (
            <tr
              key={t.id}
              onClick={() => onRowClick(t)}
              style={{ borderTop: `1px solid ${C.border}`, cursor: "pointer", transition: "background 0.13s" }}
              onMouseEnter={e => e.currentTarget.style.background = C.bg}
              onMouseLeave={e => e.currentTarget.style.background = "transparent"}
            >
              <td style={{ padding: "13px 20px", fontSize: 13, color: C.textMid, fontWeight: 500 }}>#{t.id}</td>
              <td style={{ padding: "13px 20px", fontSize: 13, color: C.text, fontWeight: 500 }}>{t.student_display_name || "—"}</td>
              <td style={{ padding: "13px 20px", fontSize: 13, color: C.text, maxWidth: 200 }}>
                <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{t.subject || "—"}</div>
              </td>
              {/* PERSONEL column */}
              <td style={{ padding: "13px 20px", fontSize: 13, color: C.text, whiteSpace: "nowrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                  <span>{t.assigned_staff_name || <span style={{ color: C.textLight }}>Atanmadı</span>}</span>
                  {t.escalation_level > 1 && (
                    <span style={{
                      fontSize: 10, fontWeight: 700,
                      color: "#EA580C",
                      background: "#FFF7ED",
                      border: "1px solid #FED7AA",
                      borderRadius: 5,
                      padding: "1px 5px",
                    }}>2. Sıra</span>
                  )}
                </div>
              </td>
              <td style={{ padding: "13px 20px" }}>
                <div>
                  <span style={{ display: "block", fontSize: 13, color: C.text }}>{fmtDateOnly(t.created_at)}</span>
                  <span style={{ display: "block", fontSize: 11, color: C.textLight, marginTop: 2 }}>
                    Açılış: {formatTimeOnly(t.created_at)} | Kapanış: {t.status === "closed" ? formatTimeOnly(t.closed_at) : '--:--'}
                  </span>
                </div>
              </td>
              <td style={{ padding: "13px 20px" }}><StatusChip status={t.status} /></td>
              <td style={{ padding: "13px 20px", fontSize: 13, color: "#F59E0B", whiteSpace: "nowrap" }}>
                {t.rating ? "⭐️".repeat(t.rating) : "—"}
              </td>
            </tr>
          ))
          : Array.from({ length: 5 }).map((_, i) => (
            <tr key={i} style={{ borderTop: `1px solid ${C.border}` }}>
              {[40, 90, 160, 90, 80, 60, 70].map((w, c) => (
                <td key={c} style={{ padding: "14px 20px" }}><Shimmer h={14} w={w} /></td>
              ))}
            </tr>
          ))
        }
      </tbody>
    </table>
  );
}


// ─── Add Staff Modal ───────────────────────────────────────────────────────────
function AddStaffModal({ isOpen, onClose, onSubmit, isLoading }) {
  const [formData, setFormData] = useState({ name: "", email: "", password: "", telegram_id: "", role: "staff" });
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    if (!isOpen) {
      setFormData({ name: "", email: "", password: "", telegram_id: "", role: "staff" });
    }
  }, [isOpen]);

  const handleSubmit = () => {
    setError("");
    if (!formData.name || !formData.email || !formData.password) {
      setError("Lütfen tüm alanları doldurunuz.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      setError("Geçerli bir e-posta adresi girin.");
      return;
    }
    if (formData.password.length < 6) {
      setError("Şifre en az 6 karakter olmalıdır.");
      return;
    }
    onSubmit({
      name: formData.name,
      email: formData.email,
      password: formData.password,
      role: formData.role,
      // Only include telegram_id if the user actually typed something
      ...(formData.telegram_id.trim() ? { telegram_id: formData.telegram_id.trim() } : {}),
    });
  };

  if (!isOpen) return null;

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: "fixed", inset: 0,
        background: "rgba(17,24,39,0.4)",
        backdropFilter: "blur(3px)",
        display: "flex", alignItems: "center", justifyContent: "center",
        zIndex: 100, animation: "fadeIn 0.15s ease",
      }}
    >
      <div style={{
        background: C.surface, borderRadius: 18,
        width: "100%", maxWidth: 420, margin: "0 16px",
        boxShadow: "0 24px 64px rgba(0,0,0,0.18), 0 0 0 1px rgba(0,0,0,0.04)",
        display: "flex", flexDirection: "column",
        animation: "slideUp 0.2s ease", overflow: "hidden",
      }}>
        {/* Header */}
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "20px 24px", borderBottom: `1px solid ${C.border}`,
        }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: C.text, letterSpacing: "-0.01em" }}>
              Yeni Personel Ekle
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isLoading}
            style={{
              background: C.bg, border: `1px solid ${C.border}`, borderRadius: 8,
              padding: "6px", cursor: isLoading ? "not-allowed" : "pointer", color: C.textMid,
              display: "flex", alignItems: "center", transition: "all 0.15s",
              opacity: isLoading ? 0.5 : 1,
            }}
            onMouseEnter={e => { if (!isLoading) e.currentTarget.style.background = C.border; }}
            onMouseLeave={e => { if (!isLoading) e.currentTarget.style.background = C.bg; }}
          >
            {Icon.xmark}
          </button>
        </div>

        {/* Gövde */}
        <div style={{ padding: "20px 24px" }}>
          {/* İsim */}
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: C.textLight, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              İsim Soyad
            </label>
            <input
              type="text"
              placeholder="Ahmet Yılmaz"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              disabled={isLoading}
              style={{
                width: "100%", padding: "10px 12px", borderRadius: 8,
                border: `1px solid ${C.border}`, background: C.surface,
                fontSize: 14, color: C.text, fontFamily: "inherit",
                outline: "none", transition: "border 0.15s",
                opacity: isLoading ? 0.6 : 1,
                boxSizing: "border-box"
              }}
              onFocus={e => e.target.style.borderColor = C.accent}
              onBlur={e => e.target.style.borderColor = C.border}
            />
          </div>

          {/* E-posta */}
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: C.textLight, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              E-posta Adresi
            </label>
            <input
              type="email"
              placeholder="personel@universite.edu.tr"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              disabled={isLoading}
              style={{
                width: "100%", padding: "10px 12px", borderRadius: 8,
                border: `1px solid ${C.border}`, background: C.surface,
                fontSize: 14, color: C.text, fontFamily: "inherit",
                outline: "none", transition: "border 0.15s",
                opacity: isLoading ? 0.6 : 1,
                boxSizing: "border-box"
              }}
              onFocus={e => e.target.style.borderColor = C.accent}
              onBlur={e => e.target.style.borderColor = C.border}
            />
          </div>

          {/* Şifre */}
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: C.textLight, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Şifre
            </label>
            <input
              type="password"
              placeholder="En az 6 karakter"
              value={formData.password}
              onChange={(e) => setFormData({ ...formData, password: e.target.value })}
              disabled={isLoading}
              style={{
                width: "100%", padding: "10px 12px", borderRadius: 8,
                border: `1px solid ${C.border}`, background: C.surface,
                fontSize: 14, color: C.text, fontFamily: "inherit",
                outline: "none", transition: "border 0.15s",
                opacity: isLoading ? 0.6 : 1,
                boxSizing: "border-box"
              }}
              onFocus={e => e.target.style.borderColor = C.accent}
              onBlur={e => e.target.style.borderColor = C.border}
            />
          </div>

          {/* Telegram ID */}
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: C.textLight, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Telegram ID <span style={{ fontWeight: 400, textTransform: "none", fontSize: 11, color: C.textLight }}>(Opsiyonel / Bot İçin)</span>
            </label>
            <input
              type="text"
              placeholder="Örn: 123456789"
              value={formData.telegram_id}
              onChange={(e) => setFormData({ ...formData, telegram_id: e.target.value })}
              disabled={isLoading}
              style={{
                width: "100%", padding: "10px 12px", borderRadius: 8,
                border: `1px solid ${C.border}`, background: C.surface,
                fontSize: 14, color: C.text, fontFamily: "inherit",
                outline: "none", transition: "border 0.15s",
                opacity: isLoading ? 0.6 : 1,
                boxSizing: "border-box"
              }}
              onFocus={e => e.target.style.borderColor = C.accent}
              onBlur={e => e.target.style.borderColor = C.border}
            />
            <div style={{ fontSize: 11, color: C.textLight, marginTop: 4 }}>
              Personelin Telegram bot üzerindeki Chat ID'si. Veri izolasyonu için kullanılır.
            </div>
          </div>

          {/* Rol Seçimi */}
          <div style={{ marginBottom: 8 }}>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: C.textLight, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Rol Seçimi
            </label>
            <select
              value={formData.role}
              onChange={(e) => setFormData({ ...formData, role: e.target.value })}
              disabled={isLoading}
              style={{
                width: "100%", padding: "10px 12px", borderRadius: 8,
                border: `1px solid ${C.border}`, background: C.surface,
                fontSize: 14, color: C.text, fontFamily: "inherit",
                outline: "none", transition: "border 0.15s",
                opacity: isLoading ? 0.6 : 1,
                cursor: "pointer", boxSizing: "border-box"
              }}
              onFocus={e => e.target.style.borderColor = C.accent}
              onBlur={e => e.target.style.borderColor = C.border}
            >
              <option value="admin">Süper Yönetici (Admin)</option>
              <option value="staff">Destek Personeli (Staff)</option>
            </select>
          </div>
        </div>

        {/* Inline error */}
        {error && (
          <div style={{
            margin: "0 24px 12px",
            padding: "8px 12px", borderRadius: 6,
            background: "#FEE2E2", border: "1px solid #FECACA",
            color: "#DC2626", fontSize: 12, fontWeight: 500,
          }}>
            {error}
          </div>
        )}

        {/* Footer */}
        <div style={{
          display: "flex", gap: 10, justifyContent: "flex-end",
          padding: "16px 24px", borderTop: `1px solid ${C.border}`,
          background: C.bg,
        }}>
          <button
            onClick={onClose}
            disabled={isLoading}
            style={{
              padding: "9px 20px", borderRadius: 9,
              border: `1px solid ${C.border}`, background: C.surface,
              color: C.textMid, fontSize: 13, fontWeight: 600, cursor: isLoading ? "not-allowed" : "pointer",
              transition: "all 0.15s",
              opacity: isLoading ? 0.6 : 1,
            }}
            onMouseEnter={e => { if (!isLoading) e.currentTarget.style.background = C.border; }}
            onMouseLeave={e => { if (!isLoading) e.currentTarget.style.background = C.surface; }}
          >
            İptal
          </button>

          <button
            onClick={handleSubmit}
            disabled={isLoading}
            style={{
              padding: "9px 20px", borderRadius: 9, border: "none",
              background: isLoading ? "#D1D5DB" : C.accent,
              color: isLoading ? C.textLight : "#fff",
              fontSize: 13, fontWeight: 600,
              cursor: isLoading ? "not-allowed" : "pointer",
              display: "flex", alignItems: "center", gap: 7,
              transition: "background 0.15s",
              opacity: isLoading ? 0.75 : 1,
            }}
            onMouseEnter={e => { if (!isLoading) e.currentTarget.style.background = "#4757D4"; }}
            onMouseLeave={e => { if (!isLoading) e.currentTarget.style.background = C.accent; }}
          >
            {Icon.check}
            {isLoading ? "Kaydediliyor..." : "Kaydet"}
          </button>
        </div>
      </div>
    </div>
  );
}


// ─── Edit Staff Modal ──────────────────────────────────────────────────────────
function EditStaffModal({ isOpen, onClose, onSubmit, isLoading, user, departments }) {
  const [displayName, setDisplayName] = useState("");
  const [selectedDeptIds, setSelectedDeptIds] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    setError("");
    if (isOpen && user) {
      setDisplayName(user.display_name || "");
      setSelectedDeptIds(user.departments ? user.departments.map(d => d.id) : []);
    } else {
      setDisplayName("");
      setSelectedDeptIds([]);
    }
  }, [isOpen, user]);

  if (!isOpen || !user) return null;

  const handleToggleDept = (id) => {
    setSelectedDeptIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = () => {
    setError("");
    if (!displayName.trim()) {
      setError("Lütfen isim alanını doldurunuz.");
      return;
    }
    onSubmit({
      display_name: displayName,
      department_ids: selectedDeptIds
    });
  };

  return (
    <div
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      style={{
        position: "fixed", inset: 0,
        background: "rgba(17,24,39,0.4)",
        backdropFilter: "blur(3px)",
        display: "flex", alignItems: "center", justifyContent: "center",
        zIndex: 100, animation: "fadeIn 0.15s ease",
      }}
    >
      <div style={{
        background: C.surface, borderRadius: 18,
        width: "100%", maxWidth: 450, margin: "0 16px",
        boxShadow: "0 24px 64px rgba(0,0,0,0.18), 0 0 0 1px rgba(0,0,0,0.04)",
        display: "flex", flexDirection: "column",
        animation: "slideUp 0.2s ease", overflow: "hidden",
      }}>
        {/* Header */}
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "20px 24px", borderBottom: `1px solid ${C.border}`,
        }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: C.text, letterSpacing: "-0.01em" }}>
              Personel Düzenle
            </div>
            <div style={{ fontSize: 12, color: C.textLight, marginTop: 2 }}>
              #{user.id} — Telegram Chat ID: {user.telegram_chat_id}
            </div>
          </div>
          <button
            onClick={onClose}
            style={{ border: "none", background: "none", cursor: "pointer", color: C.textMid, padding: 4 }}
          >
            {Icon.close}
          </button>
        </div>

        {/* Content */}
        <div style={{ padding: 24, display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Display Name */}
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: C.textLight, marginBottom: 6, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              İsim Soyad
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              disabled={isLoading}
              style={{
                width: "100%", padding: "10px 12px", borderRadius: 8,
                border: `1px solid ${C.border}`, background: C.surface,
                fontSize: 14, color: C.text, fontFamily: "inherit",
                outline: "none", transition: "border 0.15s",
                opacity: isLoading ? 0.6 : 1,
                boxSizing: "border-box"
              }}
              onFocus={e => e.target.style.borderColor = C.accent}
              onBlur={e => e.target.style.borderColor = C.border}
            />
          </div>

          {/* Görev Departmanları */}
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: C.textLight, marginBottom: 8, textTransform: "uppercase", letterSpacing: "0.06em" }}>
              Görev Departmanları
            </label>
            <div style={{
              display: "flex", flexDirection: "column", gap: 10,
              maxHeight: 180, overflowY: "auto", padding: "12px 14px",
              borderRadius: 10, border: `1px solid ${C.border}`,
              background: C.bg
            }}>
              {Array.isArray(departments) && departments.length > 0 ? (
                departments.map(dept => {
                  const isChecked = selectedDeptIds.includes(dept.id);
                  return (
                    <label key={dept.id} style={{
                      display: "flex", alignItems: "center", gap: 10,
                      cursor: isLoading ? "not-allowed" : "pointer",
                      fontSize: 13, fontWeight: 500, color: C.text,
                      userSelect: "none"
                    }}>
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={isLoading}
                        onChange={() => handleToggleDept(dept.id)}
                        style={{
                          width: 16, height: 16, accentColor: C.accent,
                          cursor: "pointer"
                        }}
                      />
                      <span>{dept.name}</span>
                    </label>
                  );
                })
              ) : (
                <div style={{ color: C.textLight, fontSize: 12, textAlign: "center", padding: "12px 0" }}>
                  Kayıtlı departman bulunamadı.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Inline error */}
        {error && (
          <div style={{
            margin: "0 24px 12px",
            padding: "8px 12px", borderRadius: 6,
            background: "#FEE2E2", border: "1px solid #FECACA",
            color: "#DC2626", fontSize: 12, fontWeight: 500,
          }}>
            {error}
          </div>
        )}

        {/* Footer */}
        <div style={{
          display: "flex", gap: 10, justifyContent: "flex-end",
          padding: "16px 24px", borderTop: `1px solid ${C.border}`,
          background: C.bg,
        }}>
          <button
            onClick={onClose}
            disabled={isLoading}
            style={{
              padding: "9px 20px", borderRadius: 9,
              border: `1px solid ${C.border}`, background: C.surface,
              color: C.textMid, fontSize: 13, fontWeight: 600, cursor: isLoading ? "not-allowed" : "pointer",
              transition: "all 0.15s",
              opacity: isLoading ? 0.6 : 1,
            }}
            onMouseEnter={e => { if (!isLoading) e.currentTarget.style.background = C.border; }}
            onMouseLeave={e => { if (!isLoading) e.currentTarget.style.background = C.surface; }}
          >
            İptal
          </button>

          <button
            onClick={handleSubmit}
            disabled={isLoading}
            style={{
              padding: "9px 20px", borderRadius: 9, border: "none",
              background: isLoading ? "#D1D5DB" : C.accent,
              color: isLoading ? C.textLight : "#fff",
              fontSize: 13, fontWeight: 600,
              cursor: isLoading ? "not-allowed" : "pointer",
              display: "flex", alignItems: "center", gap: 7,
              transition: "background 0.15s",
              opacity: isLoading ? 0.75 : 1,
            }}
            onMouseEnter={e => { if (!isLoading) e.currentTarget.style.background = "#4757D4"; }}
            onMouseLeave={e => { if (!isLoading) e.currentTarget.style.background = C.accent; }}
          >
            {Icon.check}
            {isLoading ? "Kaydediliyor..." : "Kaydet"}
          </button>
        </div>
      </div>
    </div>
  );
}


// ─── Kullanıcılar Görünümü ───────────────────────────────────────────────────────
function UsersView({ users, departments, onAddStaffClick, onEditStaffClick, onDelete, onToggleBan, onDemote, onPromote, onViewProfile }) {
  const [viewType, setViewType] = useState("staff"); // "staff", "students", or "banned"

  // Safe filtering by role and ban status (case-insensitive)
  const staffUsers = users?.filter(u => u.role?.toLowerCase() === "staff") || [];
  const studentUsers = users?.filter(u => u.role?.toLowerCase() === "student" && u.is_banned !== true) || [];
  const bannedUsers = users?.filter(u => u.is_banned === true) || [];

  // Action Button Helper
  function ActionButton({ label, color, onClick }) {
    const isDelete = color === "#EF4444";
    return (
      <button
        onClick={(e) => {
          e.stopPropagation();
          onClick(e);
        }}
        style={{
          background: isDelete ? "#FEE2E2" : color === "#10B981" ? "#ECFDF5" : "#EEF0FD",
          color: isDelete ? "#DC2626" : color === "#10B981" ? "#059669" : C.accent,
          border: "none",
          borderRadius: 6,
          padding: "5px 10px",
          fontSize: 10,
          fontWeight: 600,
          cursor: "pointer",
          transition: "all 0.15s",
          whiteSpace: "nowrap",
        }}
        onMouseEnter={e => {
          e.currentTarget.style.opacity = "0.8";
        }}
        onMouseLeave={e => {
          e.currentTarget.style.opacity = "1";
        }}
      >
        {label}
      </button>
    );
  }

  // Staff Table - Personel
  const staffTable = (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr style={{ background: C.bg }}>
          {["ID", "İsim", "Departman", "Telegram Chat ID", "Kayıt Tarihi", ""].map(h => (
            <th key={h} style={{ padding: "10px 20px", textAlign: h === "" ? "center" : "left", fontSize: 11, fontWeight: 600, color: C.textLight, letterSpacing: "0.06em", textTransform: "uppercase" }}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {staffUsers
          ? staffUsers.map(u => (
            <tr
              key={u.id}
              onClick={() => onViewProfile && onViewProfile(u)}
              style={{ borderTop: `1px solid ${C.border}`, transition: "background 0.13s", cursor: "pointer" }}
              onMouseEnter={e => e.currentTarget.style.background = C.bg}
              onMouseLeave={e => e.currentTarget.style.background = "transparent"}
            >
              <td style={{ padding: "13px 20px", fontSize: 13, color: C.textMid, fontWeight: 500 }}>#{u.id}</td>
              <td style={{ padding: "13px 20px", fontSize: 13, color: C.text, fontWeight: 600 }}>{u.display_name || "—"}</td>
              <td style={{ padding: "13px 20px", fontSize: 13, color: C.text, fontWeight: 500 }}>
                {(u.departments && u.departments.length > 0)
                  ? u.departments.map(d => d.name).join(", ")
                  : <span style={{ color: C.textLight }}>—</span>
                }
              </td>
              <td style={{ padding: "13px 20px", fontSize: 13, color: C.textMid, fontWeight: 500 }}>{u.telegram_chat_id}</td>
              <td style={{ padding: "13px 20px", fontSize: 12, color: C.textMid, whiteSpace: "nowrap" }}>{fmtDate(u.created_at)}</td>
              <td style={{ padding: "13px 20px", textAlign: "center", display: "flex", gap: 6, justifyContent: "center", flexWrap: "wrap" }}>
                <ActionButton label="Profil" color="#8B5CF6" onClick={() => onViewProfile && onViewProfile(u)} />
                <ActionButton label="Düzenle" color={C.accent} onClick={() => onEditStaffClick(u)} />
                <ActionButton label="Öğrenci Yap" color="#10B981" onClick={(e) => { e.stopPropagation(); onDemote(u); }} />
                <ActionButton label="Sil" color="#EF4444" onClick={() => onDelete(u)} />
              </td>
            </tr>
          ))
          : Array.from({ length: 5 }).map((_, i) => (
            <tr key={i} style={{ borderTop: `1px solid ${C.border}` }}>
              {[60, 100, 100, 120, 80].map((w, c) => (
                <td key={c} style={{ padding: "14px 20px" }}><Shimmer h={14} w={w} /></td>
              ))}
            </tr>
          ))
        }
      </tbody>
    </table>
  );

  // Students Table - Active Students
  const studentsTable = (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr style={{ background: C.bg }}>
          {["ID", "İsim", "Telegram Chat ID", "Kayıt Tarihi", ""].map(h => (
            <th key={h} style={{ padding: "10px 20px", textAlign: h === "" ? "center" : "left", fontSize: 11, fontWeight: 600, color: C.textLight, letterSpacing: "0.06em", textTransform: "uppercase" }}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {studentUsers
          ? studentUsers.map(u => (
            <tr
              key={u.id}
              style={{ borderTop: `1px solid ${C.border}`, transition: "background 0.13s" }}
              onMouseEnter={e => e.currentTarget.style.background = C.bg}
              onMouseLeave={e => e.currentTarget.style.background = "transparent"}
            >
              <td style={{ padding: "13px 20px", fontSize: 13, color: C.textMid, fontWeight: 500 }}>#{u.id}</td>
              <td style={{ padding: "13px 20px", fontSize: 13, color: C.text, fontWeight: 500 }}>{u.display_name || "—"}</td>
              <td style={{ padding: "13px 20px", fontSize: 13, color: C.textMid, fontWeight: 500 }}>{u.telegram_chat_id}</td>
              <td style={{ padding: "13px 20px", fontSize: 12, color: C.textMid, whiteSpace: "nowrap" }}>{fmtDate(u.created_at)}</td>
              <td style={{ padding: "13px 20px", textAlign: "center", display: "flex", gap: 6, justifyContent: "center", flexWrap: "wrap" }}>
                <ActionButton label="Personel Yap" color={C.accent} onClick={() => onPromote(u)} />
                <ActionButton label="Engelle" color="#F59E0B" onClick={() => onToggleBan(u)} />
                <ActionButton label="Sil" color="#EF4444" onClick={() => onDelete(u)} />
              </td>
            </tr>
          ))
          : Array.from({ length: 5 }).map((_, i) => (
            <tr key={i} style={{ borderTop: `1px solid ${C.border}` }}>
              {[60, 100, 120, 80].map((w, c) => (
                <td key={c} style={{ padding: "14px 20px" }}><Shimmer h={14} w={w} /></td>
              ))}
            </tr>
          ))
        }
      </tbody>
    </table>
  );

  // Banned Table - Yasaklılar
  const bannedTable = (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr style={{ background: C.bg }}>
          {["ID", "İsim", "Rol", "Telegram Chat ID", "Kayıt Tarihi", ""].map(h => (
            <th key={h} style={{ padding: "10px 20px", textAlign: h === "" ? "center" : "left", fontSize: 11, fontWeight: 600, color: C.textLight, letterSpacing: "0.06em", textTransform: "uppercase" }}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {bannedUsers
          ? bannedUsers.map(u => (
            <tr
              key={u.id}
              style={{ borderTop: `1px solid ${C.border}`, transition: "background 0.13s", background: "#FEF2F2" }}
              onMouseEnter={e => e.currentTarget.style.background = "#FEE2E2"}
              onMouseLeave={e => e.currentTarget.style.background = "#FEF2F2"}
            >
              <td style={{ padding: "13px 20px", fontSize: 13, color: C.textMid, fontWeight: 500 }}>#{u.id}</td>
              <td style={{ padding: "13px 20px", fontSize: 13, color: C.text, fontWeight: 500 }}>{u.display_name || "—"}</td>
              <td style={{ padding: "13px 20px", fontSize: 13, color: C.text, fontWeight: 500 }}>
                <span style={{ background: u.role?.toLowerCase() === "staff" ? "#EEF0FD" : "#ECFDF5", color: u.role?.toLowerCase() === "staff" ? C.accent : "#059669", padding: "4px 8px", borderRadius: 4, fontSize: 11, fontWeight: 600 }}>
                  {u.role?.toLowerCase() === "staff" ? "Personel" : "Öğrenci"}
                </span>
              </td>
              <td style={{ padding: "13px 20px", fontSize: 13, color: C.textMid, fontWeight: 500 }}>{u.telegram_chat_id}</td>
              <td style={{ padding: "13px 20px", fontSize: 12, color: C.textMid, whiteSpace: "nowrap" }}>{fmtDate(u.created_at)}</td>
              <td style={{ padding: "13px 20px", textAlign: "center", display: "flex", gap: 6, justifyContent: "center", flexWrap: "wrap" }}>
                <ActionButton label="Yasağı Kaldır" color="#10B981" onClick={() => onToggleBan(u)} />
                <ActionButton label="Sil" color="#EF4444" onClick={() => onDelete(u)} />
              </td>
            </tr>
          ))
          : Array.from({ length: 5 }).map((_, i) => (
            <tr key={i} style={{ borderTop: `1px solid ${C.border}` }}>
              {[60, 100, 80, 120, 80].map((w, c) => (
                <td key={c} style={{ padding: "14px 20px" }}><Shimmer h={14} w={w} /></td>
              ))}
            </tr>
          ))
        }
      </tbody>
    </table>
  );

  return (
    <main style={{ flex: 1, padding: "28px", animation: "fadeUp 0.3s ease" }}>
      <div style={{ marginBottom: 24, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: C.text, letterSpacing: "-0.02em" }}>Kullanıcılar</h1>
          <p style={{ fontSize: 13, color: C.textMid, marginTop: 3 }}>
            {viewType === "staff" && staffUsers.length > 0 && `${staffUsers.length} personel`}
            {viewType === "students" && studentUsers.length > 0 && `${studentUsers.length} etkin öğrenci`}
            {viewType === "banned" && bannedUsers.length > 0 && `${bannedUsers.length} yasaklı kullanıcı`}
            {(viewType === "staff" && staffUsers.length === 0) || (viewType === "students" && studentUsers.length === 0) || (viewType === "banned" && bannedUsers.length === 0) ? "Yükleniyor…" : ""}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button
            onClick={onAddStaffClick}
            style={{
              padding: "9px 16px", borderRadius: 9, background: C.accent, border: "none",
              color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer",
              display: "flex", alignItems: "center", gap: 7,
              transition: "background 0.15s",
            }}
            onMouseEnter={e => e.currentTarget.style.background = "#4757D4"}
            onMouseLeave={e => e.currentTarget.style.background = C.accent}
          >
            + Yeni Personel Ekle
          </button>
        </div>
      </div>

      {/* Three Toggle Tabs */}
      <div style={{ marginBottom: 20, display: "flex", gap: 8 }}>
        <button
          onClick={() => setViewType("staff")}
          style={{
            padding: "8px 16px", borderRadius: 8,
            border: `1px solid ${C.border}`,
            background: viewType === "staff" ? C.accent : C.surface,
            color: viewType === "staff" ? "#fff" : C.text,
            fontSize: 13, fontWeight: 600, cursor: "pointer",
            transition: "all 0.15s",
          }}
          onMouseEnter={e => { if (viewType !== "staff") e.currentTarget.style.background = C.bg; }}
          onMouseLeave={e => { if (viewType !== "staff") e.currentTarget.style.background = C.surface; }}
        >
          Personel ({staffUsers.length})
        </button>
        <button
          onClick={() => setViewType("students")}
          style={{
            padding: "8px 16px", borderRadius: 8,
            border: `1px solid ${C.border}`,
            background: viewType === "students" ? C.accent : C.surface,
            color: viewType === "students" ? "#fff" : C.text,
            fontSize: 13, fontWeight: 600, cursor: "pointer",
            transition: "all 0.15s",
          }}
          onMouseEnter={e => { if (viewType !== "students") e.currentTarget.style.background = C.bg; }}
          onMouseLeave={e => { if (viewType !== "students") e.currentTarget.style.background = C.surface; }}
        >
          Öğrenciler ({studentUsers.length})
        </button>
        <button
          onClick={() => setViewType("banned")}
          style={{
            padding: "8px 16px", borderRadius: 8,
            border: `1px solid ${C.border}`,
            background: viewType === "banned" ? C.accent : C.surface,
            color: viewType === "banned" ? "#fff" : C.text,
            fontSize: 13, fontWeight: 600, cursor: "pointer",
            transition: "all 0.15s",
          }}
          onMouseEnter={e => { if (viewType !== "banned") e.currentTarget.style.background = C.bg; }}
          onMouseLeave={e => { if (viewType !== "banned") e.currentTarget.style.background = C.surface; }}
        >
          Yasaklılar ({bannedUsers.length})
        </button>
      </div>

      <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "hidden" }}>
        <div style={{ padding: "14px 24px", borderBottom: `1px solid ${C.border}`, background: C.bg }}>
          <span style={{ fontSize: 12, color: C.textMid }}>
            {viewType === "staff" && "Kayıtlı personel üyeleri."}
            {viewType === "students" && "Etkin öğrenciler (yasaklı olmayanlar)."}
            {viewType === "banned" && "Tüm yasaklı kullanıcılar."}
          </span>
        </div>
        {viewType === "staff" && staffTable}
        {viewType === "students" && studentsTable}
        {viewType === "banned" && bannedTable}
      </div>
    </main>
  );
}


// ─── Ayarlar Görünümü ────────────────────────────────────────────────────────
function SettingsView() {
  const [form, setForm] = useState({
    rule_a_idle_hours: "",
    rule_c_grace_hours: "",
    rule_z_zombie_hours: "",
    bot_welcome_message: "",
    rule_a_close_message: "",
    rule_c_close_message: "",
    work_start_hour: "",
    work_end_hour: "",
    holiday_dates: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null); // { type: "success"|"error", msg: string }

  // --- Load on mount ---
  useEffect(() => {
    setLoading(true);
    apiFetch("/settings")
      .then(data => {
        setForm(prev => ({
          ...prev,
          rule_a_idle_hours: data.rule_a_idle_hours ?? "12",
          rule_c_grace_hours: data.rule_c_grace_hours ?? "2",
          rule_z_zombie_hours: data.rule_z_zombie_hours ?? "24",
          bot_welcome_message: data.bot_welcome_message ?? "",
          rule_a_close_message: data.rule_a_close_message ?? "",
          rule_c_close_message: data.rule_c_close_message ?? "",
          work_start_hour: data.work_start_hour ?? "8",
          work_end_hour: data.work_end_hour ?? "18",
          holiday_dates: data.holiday_dates ?? "",
        }));
      })
      .catch(() => showToast("error", "Ayarlar yüklenirken hata oluştu."))
      .finally(() => setLoading(false));
  }, []);

  function showToast(type, msg) {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 3500);
  }

  function handleChange(key, value) {
    setForm(prev => ({ ...prev, [key]: value }));
  }

  async function handleSave() {
    setSaving(true);
    try {
      await axios.put(`${API}/settings`, form, { headers: getAuthHeaders() });
      showToast("success", "Ayarlar başarıyla kaydedildi.");
    } catch (err) {
      showToast("error", `Kaydetme hatası: ${err.response?.data?.detail || err.message}`);
    } finally {
      setSaving(false);
    }
  }

  // ── Shared sub-components ──
  function SectionCard({ title, subtitle, icon, children }) {
    return (
      <div style={{
        background: C.surface, border: `1px solid ${C.border}`,
        borderRadius: 16, overflow: "hidden", marginBottom: 20,
      }}>
        <div style={{
          padding: "18px 24px", borderBottom: `1px solid ${C.border}`,
          display: "flex", alignItems: "center", gap: 12,
        }}>
          <div style={{
            width: 36, height: 36, borderRadius: 10,
            background: C.accentLight, color: C.accent,
            display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
          }}>{icon}</div>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700, color: C.text }}>{title}</div>
            <div style={{ fontSize: 12, color: C.textMid, marginTop: 1 }}>{subtitle}</div>
          </div>
        </div>
        <div style={{ padding: "20px 24px" }}>{children}</div>
      </div>
    );
  }

  function Field({ label, description, children }) {
    return (
      <div style={{
        display: "grid", gridTemplateColumns: "1fr 1fr",
        gap: 16, alignItems: "start", paddingBottom: 18,
        borderBottom: `1px solid ${C.border}`, marginBottom: 18,
      }}>
        <div>
          <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 3 }}>{label}</div>
          <div style={{ fontSize: 12, color: C.textMid, lineHeight: 1.5 }}>{description}</div>
        </div>
        <div>{children}</div>
      </div>
    );
  }

  function NumberInput({ settingKey, unit = "saat" }) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <input
          id={`setting-${settingKey}`}
          type="number"
          min="1"
          max="999"
          value={form[settingKey]}
          onChange={e => handleChange(settingKey, e.target.value)}
          disabled={loading}
          style={{
            width: 90, padding: "9px 12px", borderRadius: 9,
            border: `1.5px solid ${C.border}`, background: loading ? C.bg : C.surface,
            color: C.text, fontSize: 14, fontWeight: 600,
            outline: "none", textAlign: "center",
            transition: "border-color 0.15s",
            cursor: loading ? "not-allowed" : "text",
          }}
          onFocus={e => e.target.style.borderColor = C.accent}
          onBlur={e => e.target.style.borderColor = C.border}
        />
        <span style={{ fontSize: 13, color: C.textMid }}>{unit}</span>
      </div>
    );
  }

  function SkeletonRow() {
    return (
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 18 }}>
        <div><Shimmer h={14} w={160} /><div style={{ marginTop: 6 }}><Shimmer h={12} w={220} /></div></div>
        <Shimmer h={38} w={110} />
      </div>
    );
  }

  return (
    <main style={{ flex: 1, padding: "28px", animation: "fadeUp 0.3s ease", maxWidth: 860 }}>
      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: C.text, letterSpacing: "-0.02em" }}>Ayarlar</h1>
        <p style={{ fontSize: 13, color: C.textMid, marginTop: 3 }}>
          Sistem parametrelerini yapılandırın. Değişiklikler anında devreye girer.
        </p>
      </div>

      {/* ── Section 1: SLA ── */}
      <SectionCard
        title="SLA ve Zaman Aşımı Ayarları"
        subtitle="Talebin hangi aşamada otomatik kapatılacağını veya yönlendirileceğini belirler."
        icon={<svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /><path d="M12 6v6l4 2" /></svg>}
      >
        {loading ? (
          <><SkeletonRow /><SkeletonRow /><SkeletonRow /></>
        ) : (
          <>
            <Field
              label="Kural A — Öğrenci Sessizliği"
              description="Personel yanıtından sonra öğrencinin bu kadar saat sessiz kalması durumunda talep otomatik kapatılır."
            >
              <NumberInput settingKey="rule_a_idle_hours" />
            </Field>
            <Field
              label="Kural C — Personel Sessizliği (Uyarı)"
              description="Tüm personel seçenekleri tükendiğinde bu kadar saat geçerse yönetici uyarısı oluşturulur ve talep kapatılır."
            >
              <NumberInput settingKey="rule_c_grace_hours" />
            </Field>
            <div style={{ /* last field — no border-bottom */ }}>
              <Field
                label="Kural Z — Zombie Temizleme"
                description="Hiçbir mesaj aktivitesi olmayan talep bu kadar saat sonra zorla kapatılır (güvenlik ağı)."
              >
                <NumberInput settingKey="rule_z_zombie_hours" />
              </Field>
            </div>
          </>
        )}
      </SectionCard>

      {/* ── Section 2: Working Hours & Holidays ── */}
      <SectionCard
        title="Çalışma Saatleri ve Resmi Tatiller"
        subtitle="Bu pencere dışında Kural B ve C'nin SLA sayacı duraklar. Kural A ve Z 7/24 çalışır."
        icon={<svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>}
      >
        {loading ? (
          <><SkeletonRow /><SkeletonRow /><SkeletonRow /></>
        ) : (
          <>
            <Field
              label="Mesai Başlangıcı"
              description="Destek saatlerinin başladığı saat (0–23 formatında, UTC+3 Türkiye saati)."
            >
              <NumberInput settingKey="work_start_hour" unit=":00" />
            </Field>
            <Field
              label="Mesai Bitişi"
              description="Destek saatlerinin sona erdiği saat. Bu saatte veya sonrasında SLA sayacı durur."
            >
              <NumberInput settingKey="work_end_hour" unit=":00" />
            </Field>
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 4 }}>
                Resmi Tatiller
              </div>
              <div style={{ fontSize: 12, color: C.textMid, marginBottom: 10 }}>
                SLA sayacının duracağı günler. Her satıra veya virgülle ayırarak&nbsp;
                <code style={{ background: C.bg, padding: "1px 5px", borderRadius: 4, fontSize: 11 }}>YYYY-MM-DD</code>&nbsp;
                formatında girin.
              </div>
              <textarea
                id="setting-holiday_dates"
                value={form.holiday_dates}
                onChange={e => handleChange("holiday_dates", e.target.value)}
                rows={4}
                placeholder="Örneğin: 2026-01-01, 2026-04-23, 2026-05-01"
                style={{
                  width: "100%", padding: "11px 14px", borderRadius: 10,
                  border: `1.5px solid ${C.border}`, background: C.surface,
                  color: C.text, fontSize: 13, lineHeight: 1.6,
                  resize: "vertical", fontFamily: "inherit", outline: "none",
                  transition: "border-color 0.15s",
                }}
                onFocus={e => e.target.style.borderColor = C.accent}
                onBlur={e => e.target.style.borderColor = C.border}
              />
            </div>
          </>
        )}
      </SectionCard>

      {/* ── Section 3: System Messages ── */}
      <SectionCard
        title="Sistem Mesajları"
        subtitle="Telegram botunun öğrencilere gönderdiği otomatik yanıt metinleri."
        icon={<svg width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" /></svg>}
      >
        {loading ? (
          <><Shimmer h={14} w={200} /><div style={{ marginTop: 10 }}><Shimmer h={80} w="100%" /></div>
            <div style={{ marginTop: 20 }}><Shimmer h={14} w={200} /></div><div style={{ marginTop: 10 }}><Shimmer h={80} w="100%" /></div>
            <div style={{ marginTop: 20 }}><Shimmer h={14} w={200} /></div><div style={{ marginTop: 10 }}><Shimmer h={80} w="100%" /></div></>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>

            {/* Hoş geldiniz mesajı */}
            <div>
              <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 4 }}>
                Hoş Geldiniz / Talep Alındı Mesajı
              </div>
              <div style={{ fontSize: 12, color: C.textMid, marginBottom: 10 }}>
                Öğrenci ilk mesajını gönderdiğinde Telegram botu bu metni otomatik yanıt olarak iletir.
              </div>
              <textarea
                id="setting-bot_welcome_message"
                value={form.bot_welcome_message}
                onChange={e => handleChange("bot_welcome_message", e.target.value)}
                rows={4}
                style={{
                  width: "100%", padding: "11px 14px", borderRadius: 10,
                  border: `1.5px solid ${C.border}`, background: C.surface,
                  color: C.text, fontSize: 13, lineHeight: 1.6,
                  resize: "vertical", fontFamily: "inherit", outline: "none",
                  transition: "border-color 0.15s",
                }}
                onFocus={e => e.target.style.borderColor = C.accent}
                onBlur={e => e.target.style.borderColor = C.border}
              />
            </div>

            {/* Kural A kapanış mesajı */}
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>Kural A — Otomatik Kapanış Mesajı</div>
                <span style={{ background: C.accentLight, color: C.accent, fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 20 }}>Rule A</span>
              </div>
              <div style={{ fontSize: 12, color: C.textMid, marginBottom: 10 }}>
                Personel yanıtından sonra öğrenci sessiz kaldığında (Kural A) talep otomatik kapanınca gönderilir.
              </div>
              <textarea
                id="setting-rule_a_close_message"
                value={form.rule_a_close_message}
                onChange={e => handleChange("rule_a_close_message", e.target.value)}
                rows={3}
                style={{
                  width: "100%", padding: "11px 14px", borderRadius: 10,
                  border: `1.5px solid ${C.border}`, background: C.surface,
                  color: C.text, fontSize: 13, lineHeight: 1.6,
                  resize: "vertical", fontFamily: "inherit", outline: "none",
                  transition: "border-color 0.15s",
                }}
                onFocus={e => e.target.style.borderColor = C.accent}
                onBlur={e => e.target.style.borderColor = C.border}
              />
            </div>

            {/* Kural C kapanış mesajı */}
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>Kural C — Personel Tükenmesi Mesajı</div>
                <span style={{ background: "#FEF3C7", color: "#B45309", fontSize: 10, fontWeight: 700, padding: "2px 7px", borderRadius: 20 }}>Rule C</span>
              </div>
              <div style={{ fontSize: 12, color: C.textMid, marginBottom: 10 }}>
                Tüm personel seçenekleri tükenip talep yöneticiye iletildiğinde (Kural C) öğrenciye gönderilir.
              </div>
              <textarea
                id="setting-rule_c_close_message"
                value={form.rule_c_close_message}
                onChange={e => handleChange("rule_c_close_message", e.target.value)}
                rows={3}
                style={{
                  width: "100%", padding: "11px 14px", borderRadius: 10,
                  border: `1.5px solid ${C.border}`, background: C.surface,
                  color: C.text, fontSize: 13, lineHeight: 1.6,
                  resize: "vertical", fontFamily: "inherit", outline: "none",
                  transition: "border-color 0.15s",
                }}
                onFocus={e => e.target.style.borderColor = C.accent}
                onBlur={e => e.target.style.borderColor = C.border}
              />
            </div>

          </div>
        )}
      </SectionCard>

      {/* ── Save Button ── */}
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button
          id="settings-save-btn"
          onClick={handleSave}
          disabled={saving || loading}
          style={{
            padding: "11px 28px", borderRadius: 11, border: "none",
            background: saving || loading ? "#A5ACEF" : C.accent,
            color: "#fff", fontSize: 14, fontWeight: 700,
            cursor: saving || loading ? "not-allowed" : "pointer",
            display: "flex", alignItems: "center", gap: 9,
            transition: "background 0.15s, transform 0.1s",
            boxShadow: saving || loading ? "none" : "0 2px 12px rgba(91,106,240,0.30)",
          }}
          onMouseEnter={e => { if (!saving && !loading) e.currentTarget.style.background = "#4757D4"; }}
          onMouseLeave={e => { if (!saving && !loading) e.currentTarget.style.background = C.accent; }}
          onMouseDown={e => { if (!saving && !loading) e.currentTarget.style.transform = "scale(0.97)"; }}
          onMouseUp={e => { e.currentTarget.style.transform = "scale(1)"; }}
        >
          {saving
            ? (<><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
              style={{ animation: "spin 0.8s linear infinite" }}>
              <path d="M21 12a9 9 0 11-6.219-8.56" />
            </svg>Kaydediliyor…</>)
            : (<>{Icon.check} Ayarları Kaydet</>)
          }
        </button>
      </div>

      {/* ── Toast Notification ── */}
      {toast && (
        <div style={{
          position: "fixed", bottom: 28, right: 28,
          background: toast.type === "success" ? "#ECFDF5" : "#FEF2F2",
          color: toast.type === "success" ? "#065F46" : "#991B1B",
          border: `1px solid ${toast.type === "success" ? "#6EE7B7" : "#FCA5A5"}`,
          borderLeft: `4px solid ${toast.type === "success" ? "#10B981" : "#EF4444"}`,
          padding: "13px 20px", borderRadius: 12,
          fontSize: 13, fontWeight: 600,
          boxShadow: "0 8px 30px rgba(0,0,0,0.10)",
          display: "flex", alignItems: "center", gap: 10,
          animation: "slideUp 0.25s ease",
          zIndex: 9999, maxWidth: 360,
        }}>
          {toast.type === "success"
            ? <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12" /></svg>
            : <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
          }
          {toast.msg}
        </div>
      )}

      {/* Spin keyframe for save spinner */}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </main>
  );
}

// ─── İnşa Edilmeyen Bölümler için Yer Tutucu Görünüm ────────────────────────────────────
function PlaceholderView({ title, description, icon }) {
  return (
    <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", flexDirection: "column", gap: 16, padding: 60, animation: "fadeUp 0.3s ease" }}>
      <div style={{ width: 64, height: 64, borderRadius: 16, background: C.accentLight, color: C.accent, display: "flex", alignItems: "center", justifyContent: "center", transform: "scale(1.5)" }}>
        {icon}
      </div>
      <div style={{ textAlign: "center", marginTop: 20 }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: C.text, marginBottom: 8 }}>{title}</div>
        <div style={{ fontSize: 14, color: C.textMid, maxWidth: 300 }}>{description}</div>
      </div>
    </div>
  );
}

// ─── Dashboard View ───────────────────────────────────────────────────────────
function DashboardView({ stats, tickets, weeklyFlow, departmentDist, error, onTicketClick, onViewAll, user }) {
  const isStaff = user?.role === "staff";

  const statCards = isStaff ? [
    { label: "Aktif Görevleriniz", key: "open_tickets", icon: Icon.openT, accent: "#F59E0B" },
    { label: "Ortalama Yanıt Süreniz", key: "avg_response_time", suffix: " dk", icon: Icon.dashboard, accent: "#8B5CF6" },
    { label: "Çözdüğünüz Talepler", key: "closed_tickets", icon: Icon.closedT, accent: "#10B981" },
  ] : [
    { label: "Toplam Öğrenci", key: "total_students", icon: Icon.students, delta: "+24", accent: C.accent },
    { label: "Personel", key: "total_staff", icon: Icon.staff, delta: "+1", accent: "#8B5CF6" },
    { label: "Açık Talepler", key: "open_tickets", icon: Icon.openT, delta: undefined, accent: "#F59E0B" },
    { label: "Kapalı Talepler", key: "closed_tickets", icon: Icon.closedT, delta: undefined, accent: "#10B981" },
  ];

  return (
    <main style={{ flex: 1, padding: "28px", animation: "fadeUp 0.3s ease" }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: C.text, letterSpacing: "-0.02em" }}>
          {isStaff ? "Kişisel Performans Paneli" : "Yönetici Kontrol Paneli"}
        </h1>
        <p style={{ fontSize: 13, color: C.textMid, marginTop: 3 }}>
          {isStaff ? "Bireysel performansınız ve departman görevleriniz" : "Sistemin genel durumuna genel bakış"}
          {error && <span style={{ color: "#F59E0B", marginLeft: 8 }}>⚠ Örnek veri gösteriliyor</span>}
        </p>
      </div>

      {/* Stat cards */}
      <div style={{ display: "flex", gap: 16, marginBottom: 24, flexWrap: "wrap" }}>
        {statCards.map(c => {
          const val = stats?.[c.key];
          const formattedVal = val !== undefined ? `${val.toLocaleString("tr-TR")}${c.suffix || ""}` : undefined;
          return (
            <StatCard key={c.key} label={c.label} value={formattedVal} icon={c.icon} delta={c.delta} accent={c.accent} />
          );
        })}
      </div>

      {/* Charts (Only for Admin) */}
      {!isStaff && (
        <div style={{ display: "flex", gap: 16, marginBottom: 24, flexWrap: "wrap" }}>
          <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, padding: "22px 24px", flex: "2 1 400px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20 }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>Haftalık Talep Akışı</div>
                <div style={{ fontSize: 12, color: C.textMid, marginTop: 2 }}>Son 7 günlük açık / kapalı talepler</div>
              </div>
              <div style={{ display: "flex", gap: 16, fontSize: 12, color: C.textMid }}>
                {[["Açık", C.accent], ["Kapalı", "#10B981"]].map(([lbl, clr]) => (
                  <span key={lbl} style={{ display: "flex", alignItems: "center", gap: 5 }}>
                    <span style={{ width: 10, height: 3, borderRadius: 2, background: clr, display: "inline-block" }} />
                    {lbl}
                  </span>
                ))}
              </div>
            </div>
            {weeklyFlow ? (
              <ResponsiveContainer width="100%" height={200}>
                <AreaChart data={weeklyFlow} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="gOpen" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={C.accent} stopOpacity={0.15} /><stop offset="95%" stopColor={C.accent} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="gClosed" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.15} /><stop offset="95%" stopColor="#10B981" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: C.textLight }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: C.textLight }} axisLine={false} tickLine={false} />
                  <Tooltip content={<ChartTooltip />} />
                  <Area type="monotone" dataKey="open" stroke={C.accent} strokeWidth={2} fill="url(#gOpen)" dot={false} />
                  <Area type="monotone" dataKey="closed" stroke="#10B981" strokeWidth={2} fill="url(#gClosed)" dot={false} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ height: 200, display: "flex", alignItems: "center", justifyContent: "center", color: C.textMid }}>
                Veriler yükleniyor...
              </div>
            )}
          </div>

          <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, padding: "22px 24px", flex: "1 1 220px" }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: C.text, marginBottom: 4 }}>Departman Dağılımı</div>
            <div style={{ fontSize: 12, color: C.textMid, marginBottom: 18 }}>Bu haftaki talepler</div>
            {departmentDist && departmentDist.length > 0 ? (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={departmentDist} margin={{ top: 5, right: 5, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={C.border} vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: C.textLight }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: C.textLight }} axisLine={false} tickLine={false} />
                  <Tooltip cursor={{ fill: C.accentLight }} contentStyle={{ border: `1px solid ${C.border}`, borderRadius: 10, fontSize: 13 }} />
                  <Bar dataKey="value" fill={C.accent} radius={[5, 5, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div style={{ height: 200, display: "flex", alignItems: "center", justifyContent: "center", color: C.textMid }}>
                Veriler yükleniyor...
              </div>
            )}
          </div>
        </div>
      )}

      {/* Recent tickets */}
      <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "hidden" }}>
        <div style={{ padding: "18px 24px", borderBottom: `1px solid ${C.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>
              {isStaff ? "Departmanınızdaki Açık Talepler" : "Son Talepler"}
            </div>
            <div style={{ fontSize: 12, color: C.textMid, marginTop: 2 }}>Detay için bir satıra tıklayın</div>
          </div>
          <button
            onClick={onViewAll}
            style={{ padding: "7px 14px", borderRadius: 8, background: C.accentLight, color: C.accent, border: "none", cursor: "pointer", fontSize: 12, fontWeight: 600, transition: "background 0.15s" }}
            onMouseEnter={e => e.currentTarget.style.background = "#D8DCFB"}
            onMouseLeave={e => e.currentTarget.style.background = C.accentLight}
          >
            Tümünü Gör →
          </button>
        </div>
        <TicketsTable tickets={tickets} onRowClick={onTicketClick} limit={10} />
      </div>
    </main>
  );
}

// ─── All Tickets View ─────────────────────────────────────────────────────────
function TicketsView({ tickets, onTicketClick }) {
  return (
    <main style={{ flex: 1, padding: "28px", animation: "fadeUp 0.3s ease" }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 700, color: C.text, letterSpacing: "-0.02em" }}>Tüm Talepler</h1>
        <p style={{ fontSize: 13, color: C.textMid, marginTop: 3 }}>
          {tickets ? `${tickets.length} talep listeleniyor` : "Yükleniyor…"}
        </p>
      </div>
      <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, overflow: "hidden" }}>
        <div style={{ padding: "14px 24px", borderBottom: `1px solid ${C.border}`, background: C.bg }}>
          <span style={{ fontSize: 12, color: C.textMid }}>Detay ve işlemler için bir talebe tıklayın.</span>
        </div>
        <TicketsTable tickets={tickets} onRowClick={onTicketClick} />
      </div>
    </main>
  );
}

// ─── Root App ─────────────────────────────────────────────────────────────────
export default function App() {
  const { user: authUser, logout } = useAuth();
  const [currentView, setCurrentView] = useState("dashboard");
  const [stats, setStats] = useState(null);
  const [tickets, setTickets] = useState(null);
  const [weeklyFlow, setWeeklyFlow] = useState(null);
  const [departmentDist, setDepartmentDist] = useState(null);
  const [users, setUsers] = useState(null);
  const [departments, setDepartments] = useState([]);  // Single source of truth for departments
  const [error, setError] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [showAddStaffModal, setShowAddStaffModal] = useState(false);

  const [editingUser, setEditingUser] = useState(null);
  const [showEditStaffModal, setShowEditStaffModal] = useState(false);
  const [isSubmittingStaff, setIsSubmittingStaff] = useState(false);
  const [isSubmittingEditStaff, setIsSubmittingEditStaff] = useState(false);
  const [isSubmittingDept, setIsSubmittingDept] = useState(false);

  const [wsStatus, setWsStatus] = useState("connecting");
  const [wsAlertSignal, setWsAlertSignal] = useState(0);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showAdminUserProfileModal, setShowAdminUserProfileModal] = useState(false);
  const [selectedUserToView, setSelectedUserToView] = useState(null);
  const [toast, setToast] = useState(null); // { type: "success"|"error", msg: string }

  const showToast = useCallback((type, msg) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const handleViewProfile = useCallback((user) => {
    setSelectedUserToView(user);
    setShowAdminUserProfileModal(true);
  }, []);

  // Helper: re-fetch departments list and sync state
  const refreshDepartments = useCallback(() => {
    apiFetch("/departments")
      .then(depts => setDepartments(depts || []))
      .catch(() => { });
  }, []);

  // ── WebSocket real-time push — auto-reconnect on disconnect ──
  useEffect(() => {
    const WS_URL = `ws://${window.location.hostname}:8000/ws/admin`;
    let ws;
    let reconnectTimer;

    function connect() {
      ws = new WebSocket(WS_URL);
      setWsStatus("connecting");

      ws.onopen = () => setWsStatus("open");
      ws.onerror = () => ws.close();
      ws.onclose = () => {
        setWsStatus("closed");
        reconnectTimer = setTimeout(connect, 3000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          // Dispatch custom event for sub-components (like TicketModal)
          window.dispatchEvent(new CustomEvent("ws_message", { detail: msg }));

          if (msg.type === "TICKET_UPDATED" || msg.type === "STATS_CHANGED") {
            Promise.all([
              apiFetch("/stats"),
              apiFetch("/tickets"),
              apiFetch("/weekly-ticket-flow"),
              apiFetch("/department-distribution"),
              apiFetch("/departments"),
            ]).then(([s, t, w, d, depts]) => {
              setStats(s);
              setTickets(t);
              setWeeklyFlow(w);
              setDepartmentDist(d);
              setDepartments(depts || []);
              setSelectedTicket(prev => {
                if (!prev) return null;
                const updated = t?.find(item => item.id === prev.id);
                return updated ? { ...prev, ...updated } : prev;
              });
            }).catch(() => { });
          }
          if (msg.type === "ALERT_TRIGGERED" || msg.type === "STATS_CHANGED") {
            setWsAlertSignal(prev => prev + 1);
          }
        } catch { /* ignore malformed */ }
      };
    }

    connect();
    return () => {
      clearTimeout(reconnectTimer);
      ws?.close();
    };
  }, []);

  useEffect(() => {
    Promise.all([
      apiFetch("/stats"),
      apiFetch("/tickets"),
      apiFetch("/weekly-ticket-flow"),
      apiFetch("/department-distribution"),
      apiFetch("/departments")
    ])
      .then(([s, t, w, d, depts]) => {
        setStats(s);
        setTickets(t);
        setWeeklyFlow(w);
        setDepartmentDist(d);
        setDepartments(depts || []);
      })
      .catch(() => {
        setError(true);
        setStats(null);
        setTickets(null);
        setWeeklyFlow(null);
        setDepartmentDist(null);
        setDepartments([]);
      });
  }, []);

  // Fetch users when the Kullanıcılar view becomes active
  useEffect(() => {
    if (currentView !== "kullaniciler") return;
    setUsers(null); // Reset while loading
    apiFetch("/users")
      .then(u => {
        setUsers(u);
      })
      .catch(() => setUsers([]));
  }, [currentView]);

  const handleRowClick = useCallback((t) => setSelectedTicket(t), []);
  const handleCloseModal = useCallback(() => setSelectedTicket(null), []);

  // Make actual API call to close the ticket
  const handleMarkClosed = useCallback((ticket) => {
    axios
      .put(`${API}/tickets/${ticket.id}/close`, {}, { headers: getAuthHeaders() })
      .then(() => {
        // Update local state on success
        setTickets(prev => prev?.map(t => t.id === ticket.id ? { ...t, status: "closed" } : t));
        setSelectedTicket(prev => prev ? { ...prev, status: "closed" } : null);

        // Optionally refetch stats to update the open/closed counts
        apiFetch("/stats")
          .then(s => setStats(s))
          .catch(() => { });
      })
      .catch((err) => {
        alert(`Talep kapatılırken hata oluştu: ${err.response?.data?.detail || err.message}`);
      });
  }, []);

  // Handle adding new staff or admin web dashboard account
  const handleAddStaff = useCallback((staffData) => {
    setIsSubmittingStaff(true);

    axios.post(`${API}/users`, staffData, { headers: getAuthHeaders() })
      .then(() => {
        setShowAddStaffModal(false);
        setEditingUser(null);
        setIsSubmittingStaff(false);

        // Refetch users list
        apiFetch("/users").then(u => setUsers(u)).catch(() => { });
      })
      .catch((err) => {
        setIsSubmittingStaff(false);
        const errorMsg = err.response?.data?.detail || err.message;
        alert(`Kullanıcı eklenirken hata oluştu: ${errorMsg}`);
      });
  }, []);

  // ── Department CRUD (single source of truth lives in App.jsx) ──────────────

  // Used both from the Users page "+ Yeni Departman" button and the Departments tab
  const handleAddDepartment = useCallback(async (data, onClose) => {
    setIsSubmittingDept(true);
    try {
      const res = await fetch(`${API}/departments`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({ name: data.name, escalation_timeout: data.escalation_timeout }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        if (res.status === 409) throw new Error("Bu departman adı zaten mevcut. Lütfen başka bir ad seçin.");
        throw new Error(errBody.detail || `HTTP ${res.status}`);
      }

      const createdDept = await res.json();
      // Optimistic append — shape the response to what Departments.jsx expects
      const newDept = {
        id: createdDept.id,
        name: createdDept.name,
        description: createdDept.description,
        staff: createdDept.staff || null,
        staff_count: createdDept.staff_count || 0,
        open_tickets_count: createdDept.open_tickets_count || 0,
        escalation_timeout: createdDept.escalation_timeout,
        created_at: createdDept.created_at,
      };
      setDepartments(prev => [...prev, newDept]);

      if (onClose) onClose();
    } catch (error) {
      alert(`Departman eklenirken hata oluştu: ${error.message}`);
    } finally {
      setIsSubmittingDept(false);
    }
  }, []);

  const handleEditDepartment = useCallback(async (deptId, data, onClose) => {
    try {
      const res = await fetch(`${API}/departments/${deptId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({
          name: data.name,
          description: data.description ?? null,
          escalation_timeout: data.escalation_timeout,
          staff_id: data.staff_id
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        if (res.status === 409) throw new Error("Bu departman adı zaten mevcut. Lütfen başka bir ad seçin.");
        if (res.status === 404) throw new Error("Departman bulunamadı.");
        throw new Error(errBody.detail || `HTTP ${res.status}`);
      }

      const updated = await res.json();
      setDepartments(prev => prev.map(d =>
        d.id === deptId
          ? { ...d, name: updated.name, description: updated.description, staff: updated.staff, staff_count: updated.staff_count, open_tickets_count: updated.open_tickets_count, escalation_timeout: updated.escalation_timeout }
          : d
      ));
      if (onClose) onClose();
    } catch (error) {
      alert(`Departman güncellenirken hata oluştu: ${error.message}`);
    }
  }, []);

  const handleDeleteDepartment = useCallback(async (dept) => {
    if (!window.confirm(`"${dept.name}" departmanını silmek istediğinizden emin misiniz?`)) return;
    try {
      const res = await fetch(`${API}/departments/${dept.id}`, {
        method: "DELETE",
        headers: getAuthHeaders(),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        if (res.status === 409) throw new Error(errBody.detail || "Bu departman kaldırılamaz.");
        if (res.status === 404) throw new Error("Departman bulunamadı.");
        throw new Error(errBody.detail || `HTTP ${res.status}`);
      }

      // 204 No Content — remove from state
      setDepartments(prev => prev.filter(d => d.id !== dept.id));
    } catch (error) {
      alert(`Departman silinirken hata oluştu: ${error.message}`);
    }
  }, []);

  const handleReorderStaff = useCallback(async (deptId, userId, direction) => {
    try {
      const res = await fetch(`${API}/departments/${deptId}/staff/${userId}/reorder?direction=${direction}`, {
        method: "PUT",
        headers: getAuthHeaders(),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.detail || `HTTP ${res.status}`);
      }

      const updated = await res.json();
      setDepartments(prev => prev.map(d => d.id === deptId ? updated : d));
    } catch (error) {
      alert(`Sıralama değiştirilirken hata oluştu: ${error.message}`);
    }
  }, []);

  // Handle editing staff
  const handleEditStaff = useCallback((user) => {
    setEditingUser(user);
    setShowEditStaffModal(true);
  }, []);

  // Handle saving staff edit
  const handleSaveEditStaff = useCallback((updatedData) => {
    if (!editingUser) return;
    setIsSubmittingEditStaff(true);

    axios.put(`${API}/users/${editingUser.id}`, updatedData, { headers: getAuthHeaders() })
      .then(() => {
        setShowEditStaffModal(false);
        setEditingUser(null);
        setIsSubmittingEditStaff(false);

        // Refetch users and departments to keep dashboard strictly in sync
        apiFetch("/users").then(u => setUsers(u)).catch(() => { });
        refreshDepartments();
      })
      .catch((err) => {
        setIsSubmittingEditStaff(false);
        const errorMsg = err.response?.data?.detail || err.message;
        alert(`Kullanıcı güncellenirken hata oluştu: ${errorMsg}`);
      });
  }, [editingUser, refreshDepartments]);

  // Handle deleting user
  const handleDeleteUser = useCallback((user) => {
    if (!window.confirm(`${user.display_name || "Bu kullanıcı"} silinecektir. Emin misiniz?`)) return;
    axios
      .delete(`${API}/users/${user.id}`, { headers: getAuthHeaders() })
      .then(() => {
        // Optimistic update: remove from users state immediately
        setUsers(prev => prev ? prev.filter(u => u.id !== user.id) : prev);
        // A deleted staff member may free up a department slot — keep Departments in sync
        refreshDepartments();
      })
      .catch((err) => {
        alert(`Silme işleminde hata: ${err.response?.data?.detail || err.message}`);
      });
  }, [refreshDepartments]);

  // Handle toggle ban
  const handleToggleBan = useCallback((user) => {
    axios
      .put(`${API}/users/${user.id}/toggle-ban`, {}, { headers: getAuthHeaders() })
      .then(() => {
        // Optimistic update: flip is_banned flag
        setUsers(prev => prev ? prev.map(u => u.id === user.id ? { ...u, is_banned: !u.is_banned } : u) : prev);
      })
      .catch((err) => {
        alert(`Ban durumu değiştirilirken hata: ${err.response?.data?.detail || err.message}`);
      });
  }, []);

  // Handle demote (staff to student)
  const handleDemoteUser = useCallback((user) => {
    if (!window.confirm(`${user.display_name} öğrenci yapılacaktır. Emin misiniz?`)) return;
    axios
      .post(`${API}/users/staff/${user.id}/make-student`, {}, { headers: getAuthHeaders() })
      .then(() => {
        // Re-fetch from server so UI exactly mirrors DB state:
        // - staff tab loses the user (their AdminUser row is now deleted)
        // - students tab is NOT affected (User row still exists with role=student)
        apiFetch("/users").then(u => setUsers(u)).catch(() => { });
        // Show success toast
        showToast("success", "Personel başarıyla öğrenciye dönüştürüldü ve yetkileri silindi.");
        // Refresh department assignments too
        refreshDepartments();
      })
      .catch((err) => {
        alert(`Değişiklik yapılırken hata: ${err.response?.data?.detail || err.message}`);
      });
  }, [refreshDepartments, showToast]);

  // Handle promote (student to staff)
  const handlePromoteUser = useCallback((user) => {
    if (!window.confirm(`${user.display_name} personel yapılacaktır. Emin misiniz?`)) return;
    axios
      .post(`${API}/users/staff`, { telegram_chat_id: user.telegram_chat_id, display_name: user.display_name, department_id: null }, { headers: getAuthHeaders() })
      .then(() => {
        // Optimistic update: change role in users state
        setUsers(prev => prev ? prev.map(u => u.id === user.id ? { ...u, role: "staff" } : u) : prev);
      })
      .catch((err) => {
        alert(`Yükseltme işleminde hata: ${err.response?.data?.detail || err.message}`);
      });
  }, []);

  function renderView() {
    const role = authUser?.role || "staff";
    const isAdmin = role === "admin";
    // Staff may NOT access kullaniciler or ayarlar — redirect to dashboard
    if (!isAdmin && ["kullaniciler", "ayarlar"].includes(currentView)) {
      return <DashboardView stats={stats} tickets={tickets} weeklyFlow={weeklyFlow} departmentDist={departmentDist} error={error} onTicketClick={handleRowClick} onViewAll={() => setCurrentView("tickets")} user={authUser} />;
    }
    switch (currentView) {
      case "dashboard":
        return <DashboardView stats={stats} tickets={tickets} weeklyFlow={weeklyFlow} departmentDist={departmentDist} error={error} onTicketClick={handleRowClick} onViewAll={() => setCurrentView("tickets")} user={authUser} />;
      case "tickets":
        return <TicketsView tickets={tickets} onTicketClick={handleRowClick} />;
      case "kullaniciler":
        return <UsersView users={users} departments={departments} onAddStaffClick={() => { setEditingUser(null); setShowAddStaffModal(true); }} onEditStaffClick={handleEditStaff} onDelete={handleDeleteUser} onToggleBan={handleToggleBan} onDemote={handleDemoteUser} onPromote={handlePromoteUser} onViewProfile={handleViewProfile} />;
      case "departmanlar":
        return <Departments
          departments={departments}
          onSelectTicket={setSelectedTicket}
          onAddDepartment={handleAddDepartment}
          onEditDepartment={handleEditDepartment}
          onDeleteDepartment={handleDeleteDepartment}
          onReorderStaff={handleReorderStaff}
          isLoadingNewDept={isSubmittingDept}
          isAdmin={isAdmin}
        />;
      case "ayarlar":
        return <SettingsView />;
      default:
        return null;
    }
  }

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'DM Sans', sans-serif; background: ${C.bg}; color: ${C.text}; }
        @keyframes shimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }
        @keyframes fadeUp  { from{opacity:0;transform:translateY(12px)} to{opacity:1;transform:translateY(0)} }
        @keyframes fadeIn  { from{opacity:0} to{opacity:1} }
        @keyframes slideUp { from{opacity:0;transform:translateY(20px)} to{opacity:1;transform:translateY(0)} }
        @keyframes pulse   { 0%,100%{box-shadow:0 0 0 2px #D1FAE5} 50%{box-shadow:0 0 0 4px #A7F3D0} }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: ${C.border}; border-radius: 4px; }
      `}</style>

      {/* Modals */}
      <TicketModal ticket={selectedTicket} onClose={handleCloseModal} onMarkClosed={handleMarkClosed} />
      <AddStaffModal isOpen={showAddStaffModal} onClose={() => { setShowAddStaffModal(false); setEditingUser(null); }} onSubmit={handleAddStaff} isLoading={isSubmittingStaff} />
      <EditStaffModal isOpen={showEditStaffModal} onClose={() => { setShowEditStaffModal(false); setEditingUser(null); }} onSubmit={handleSaveEditStaff} isLoading={isSubmittingEditStaff} user={editingUser} departments={departments} />
      <ProfileModal isOpen={showProfileModal} onClose={() => setShowProfileModal(false)} />
      <AdminUserProfileModal
        isOpen={showAdminUserProfileModal}
        onClose={() => { setShowAdminUserProfileModal(false); setSelectedUserToView(null); }}
        user={selectedUserToView}
        onUpdateUser={(updated) => {
          setUsers(prev => prev ? prev.map(u => u.id === updated.id ? { ...u, ...updated } : u) : prev);
          setSelectedUserToView(updated);
        }}
      />


      <div style={{ display: "flex", minHeight: "100vh" }}>
        <Sidebar currentView={currentView} onNavigate={setCurrentView} user={authUser} onOpenProfile={() => setShowProfileModal(true)} />
        <div style={{ flex: 1, display: "flex", flexDirection: "column", minWidth: 0 }}>
          <Topbar onNavigate={setCurrentView} onSelectTicket={setSelectedTicket} wsStatus={wsStatus} wsAlertSignal={wsAlertSignal} onLogout={logout} user={authUser} onOpenProfile={() => setShowProfileModal(true)} />
          {renderView()}
        </div>
      </div>

      {/* ── Toast Notification ── */}
      {toast && (
        <div style={{
          position: "fixed", bottom: 28, right: 28,
          background: toast.type === "success" ? "#ECFDF5" : "#FEF2F2",
          color: toast.type === "success" ? "#065F46" : "#991B1B",
          border: `1px solid ${toast.type === "success" ? "#6EE7B7" : "#FCA5A5"}`,
          borderLeft: `4px solid ${toast.type === "success" ? "#10B981" : "#EF4444"}`,
          padding: "13px 20px", borderRadius: 12,
          fontSize: 13, fontWeight: 600,
          boxShadow: "0 8px 30px rgba(0,0,0,0.10)",
          display: "flex", alignItems: "center", gap: 10,
          animation: "slideUp 0.25s ease",
          zIndex: 9999, maxWidth: 360,
        }}>
          {toast.type === "success"
            ? <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12" /></svg>
            : <svg width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /><line x1="12" y1="8" x2="12" y2="12" /><line x1="12" y1="16" x2="12.01" y2="16" /></svg>
          }
          {toast.msg}
        </div>
      )}
    </>
  );
}
