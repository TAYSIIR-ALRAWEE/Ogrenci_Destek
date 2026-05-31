import { useState, useEffect } from "react";

// API Yapılandırması
const API = "http://localhost:8000/api/v1/web-admin";
const ADMIN_TOKEN = "my-secret-admin-token";

// Fetch kullanarak API çağrıları için yardımcı işlev
const apiCall = async (method, path, data = null) => {
  try {
    const options = {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Token": ADMIN_TOKEN,
      },
    };

    if (data) {
      options.body = JSON.stringify(data);
    }

    const response = await fetch(`${API}${path}`, options);

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return {
        success: false,
        status: response.status,
        detail: errorData.detail || `HTTP ${response.status}`,
      };
    }

    // 204 İçerik Yok yanıtlarını işle (içeriği olmayan)
    if (response.status === 204) {
      return { success: true, data: null };
    }

    const responseData = await response.json();
    return { success: true, data: responseData };
  } catch (error) {
    return {
      success: false,
      status: null,
      detail: error.message,
    };
  }
};

// Tasarım Belirteçleri (App.jsx ile aynı)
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

// SVG İkonları
const Icon = {
  building: <svg width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M3 21h18M5 21V5a2 2 0 012-2h10a2 2 0 012 2v16M9 21v-4a2 2 0 012-2h2a2 2 0 012 2v4M9 7h6M9 11h6" /></svg>,
  back: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><path d="M19 12H5M12 19l-7-7 7-7" /></svg>,
  clock: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" /></svg>,
  calendar: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2" ry="2" /><line x1="16" y1="2" x2="16" y2="6" /><line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" /></svg>,
  edit: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M17 3a2.828 2.828 0 114 4L7.5 20.5 2 22l1.5-5.5L17 3z" /></svg>,
  users: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" /></svg>,
  plus: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>,
  dots: <svg width="18" height="18" fill="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>,
  trash: <svg width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6" /><path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" /><line x1="10" y1="11" x2="10" y2="17" /><line x1="14" y1="11" x2="14" y2="17" /></svg>,
};

// Ensure naive UTC datetime strings (no 'Z'/offset suffix) returned by the backend
// are parsed as UTC so the browser converts them to local time automatically.
function toUtcDate(iso) {
  if (!iso) return null;
  const normalized = /[Zz]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : iso + "Z";
  const d = new Date(normalized);
  return isNaN(d.getTime()) ? null : d;
}

// Ortalama Yanıt Süresi Biçimlendirme Yardımcısı
function formatAvgResponseTime(val) {
  if (val === null || val === undefined || val === "" || val === "—") return "—";
  const num = parseFloat(val);
  if (isNaN(num)) return val;
  if (num <= 0) return "0 Dk";

  const rounded = Math.round(num);
  if (rounded < 60) {
    return `${rounded} Dk`;
  } else {
    const hours = Math.floor(rounded / 60);
    const mins = rounded % 60;
    if (mins === 0) {
      return `${hours} Saat`;
    } else {
      return `${hours} Saat ${mins} Dk`;
    }
  }
}

/**
 * StaffPerformanceTable
 * Renders the per-staff avg response time breakdown for a single department.
 * Data comes from the `staff_performance` array in the /departments API response.
 * Each entry is isolated to THIS department — no cross-dept leakage.
 */
function StaffPerformanceTable({ staffPerformance = [] }) {
  if (!staffPerformance || staffPerformance.length === 0) return null;

  return (
    <div style={{
      background: C.surface,
      border: `1px solid ${C.border}`,
      borderRadius: 14,
      padding: "22px 24px",
      marginBottom: 24,
    }}>
      <div style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: 14, fontWeight: 600, color: C.text }}>
          Personel Performansı
        </h2>
        <p style={{ fontSize: 12, color: C.textMid, marginTop: 4 }}>
          Yalnızca bu departmana yönlendirilen biletler üzerinden hesaplanmıştır.
        </p>
      </div>

      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ background: C.bg }}>
            {["Personel", "Ort. Yanıt Süresi", "Ölçülen Aralık"].map(h => (
              <th key={h} style={{
                padding: "10px 16px",
                textAlign: "left",
                fontSize: 11,
                fontWeight: 600,
                color: C.textLight,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
              }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {staffPerformance.map((entry, idx) => {
            const initial = entry.display_name
              ? entry.display_name.charAt(0).toUpperCase()
              : "?";
            return (
              <tr
                key={entry.staff_id}
                style={{
                  borderTop: `1px solid ${C.border}`,
                  transition: "background 0.13s",
                }}
                onMouseEnter={e => (e.currentTarget.style.background = C.bg)}
                onMouseLeave={e => (e.currentTarget.style.background = "transparent")}
              >
                <td style={{ padding: "12px 16px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <div style={{
                      width: 32,
                      height: 32,
                      borderRadius: "50%",
                      background: C.accentLight,
                      color: C.accent,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: 13,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}>
                      {initial}
                    </div>
                    <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>
                      {entry.display_name || `Personel #${entry.staff_id}`}
                    </span>
                  </div>
                </td>
                <td style={{ padding: "12px 16px" }}>
                  <span style={{
                    fontSize: 14,
                    fontWeight: 700,
                    color: C.accent,
                  }}>
                    {formatAvgResponseTime(entry.avg_response_time_minutes)}
                  </span>
                </td>
                <td style={{ padding: "12px 16px", fontSize: 12, color: C.textMid }}>
                  {entry.total_intervals_counted} yanıt
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}


function StatusChip({ status }) {
  const map = {
    open: { label: "Açık", bg: C.open.bg, text: C.open.text },
    closed: { label: "Kapalı", bg: C.closed.bg, text: C.closed.text },
    in_progress: { label: "İşlemde", bg: C.progress.bg, text: C.progress.text },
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

// Departman Kartı Bileşeni
function DepartmentCard({ dept, onSelect, onEdit, onDelete, isAdmin = true }) {
  if (!dept) return null;

  const [showMenu, setShowMenu] = useState(false);

  // Personel atanmış mı kontrolü et (dept.staff şimdi display_name'li bir nesnedir)
  const hasStaff = dept.staff && dept.staff.display_name;
  const staffDisplayName = hasStaff ? dept.staff.display_name : "Atanmadı";

  return (
    <div
      onClick={() => onSelect(dept)}
      style={{
        background: C.surface,
        border: `1px solid ${C.border}`,
        borderRadius: 14,
        padding: "20px",
        cursor: "pointer",
        transition: "all 0.2s",
        display: "flex",
        flexDirection: "column",
        gap: 12,
        position: "relative",
      }}
      onMouseEnter={e => {
        e.currentTarget.style.boxShadow = "0 4px 20px rgba(0,0,0,0.08)";
        e.currentTarget.style.transform = "translateY(-2px)";
      }}
      onMouseLeave={e => {
        e.currentTarget.style.boxShadow = "none";
        e.currentTarget.style.transform = "translateY(0)";
      }}
    >
      {/* İşlem Menüsü Düğmesi - sadece admin için göster */}
      {isAdmin && (
        <div style={{ position: "absolute", top: 12, right: 12 }}>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(!showMenu);
            }}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: C.textMid,
              padding: "4px 8px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 6,
              transition: "all 0.15s",
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = C.bg;
              e.currentTarget.style.color = C.text;
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = "transparent";
              e.currentTarget.style.color = C.textMid;
            }}
          >
            {Icon.dots}
          </button>

          {/* Açılır Menü */}
          {showMenu && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: "absolute",
                top: 32,
                right: 0,
                background: C.surface,
                border: `1px solid ${C.border}`,
                borderRadius: 8,
                boxShadow: "0 4px 12px rgba(0,0,0,0.12)",
                zIndex: 1000,
                minWidth: 140,
              }}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(dept);
                  setShowMenu(false);
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  width: "100%",
                  padding: "10px 14px",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  color: C.text,
                  fontSize: 12,
                  fontWeight: 500,
                  textAlign: "left",
                  transition: "background 0.1s",
                }}
                onMouseEnter={e => e.currentTarget.style.background = C.bg}
                onMouseLeave={e => e.currentTarget.style.background = "transparent"}
              >
                {Icon.edit}
                Düzenle
              </button>
              <div style={{ height: 1, background: C.border }} />
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(dept);
                  setShowMenu(false);
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  width: "100%",
                  padding: "10px 14px",
                  background: "transparent",
                  border: "none",
                  cursor: "pointer",
                  color: "#DC2626",
                  fontSize: 12,
                  fontWeight: 500,
                  textAlign: "left",
                  transition: "background 0.1s",
                }}
                onMouseEnter={e => e.currentTarget.style.background = "#FEE2E2"}
                onMouseLeave={e => e.currentTarget.style.background = "transparent"}
              >
                {Icon.trash}
                Sil
              </button>
            </div>
          )}
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: 12, paddingRight: 20 }}>
        <div
          style={{
            width: 44,
            height: 44,
            borderRadius: 10,
            background: C.accentLight,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: C.accent,
          }}
        >
          {Icon.building}
        </div>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: C.text }}>{dept.name}</div>
          <div style={{ fontSize: 12, color: C.textLight, marginTop: 2 }}>
            {staffDisplayName}
          </div>
        </div>
      </div>

      {!hasStaff && (
        <div style={{
          background: "#FEF3C7",
          border: "1px solid #FBBF24",
          color: "#92400E",
          padding: "8px 12px",
          borderRadius: 8,
          fontSize: 12,
          fontWeight: 500,
          display: "flex",
          alignItems: "center",
          gap: 6,
        }}>
          ⚠️ Personel Atanmadı
        </div>
      )}

      <div style={{
        fontSize: 24,
        fontWeight: 700,
        color: C.accent,
      }}>
        {dept.open_tickets_count || 0}
        <span style={{ fontSize: 12, fontWeight: 500, color: C.textMid, marginLeft: 6 }}>Açık</span>
      </div>
    </div>
  );
}

// Yeni Departman için Modal
function NewDepartmentModal({ isOpen, onClose, onSave, isLoading = false }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");

  const handleSave = () => {
    setError("");
    if (!name.trim()) {
      setError("Departman adı boş olamaz");
      return;
    }
    if (name.trim().length < 2) {
      setError("Departman adı en az 2 karakter olmalıdır");
      return;
    }
    onSave({ name: name.trim(), description: description.trim() || null, escalation_timeout: 20 });
  };

  const handleClose = () => {
    setName("");
    setDescription("");
    setError("");
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: "rgba(0, 0, 0, 0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 2000,
      }}
      onClick={handleClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: C.surface,
          borderRadius: 16,
          padding: "32px",
          maxWidth: 400,
          width: "90%",
          boxShadow: "0 20px 25px rgba(0, 0, 0, 0.15)",
        }}
      >
        <h2 style={{ fontSize: 18, fontWeight: 700, color: C.text, marginBottom: 24 }}>Yeni Departman</h2>

        <label style={{ display: "block", marginBottom: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 8 }}>Departman Adı</div>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError("");
            }}
            onKeyPress={(e) => e.key === "Enter" && !isLoading && handleSave()}
            placeholder="Departman adını girin"
            disabled={isLoading}
            style={{
              width: "100%",
              padding: "10px 12px",
              border: `1px solid ${error ? "#DC2626" : C.border}`,
              borderRadius: 8,
              fontSize: 13,
              fontFamily: "inherit",
              boxSizing: "border-box",
              outline: "none",
              transition: "border-color 0.15s",
              opacity: isLoading ? 0.6 : 1,
              cursor: isLoading ? "not-allowed" : "text",
            }}
            onFocus={(e) => !error && (e.currentTarget.style.borderColor = C.accent)}
            onBlur={(e) => (e.currentTarget.style.borderColor = error ? "#DC2626" : C.border)}
            autoFocus
          />
        </label>

        <label style={{ display: "block", marginBottom: 20 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 4 }}>
            Departman Açıklaması
            <span style={{ fontSize: 11, fontWeight: 500, color: C.textLight, marginLeft: 6, background: C.accentLight, color: C.accent, padding: "2px 6px", borderRadius: 4 }}>
              🤖 Yapay Zeka Yönlendirmesi
            </span>
          </div>
          <div style={{ fontSize: 11, color: C.textLight, marginBottom: 6 }}>Bu açıklama, yapay zekanın öğrenci taleplerini doğru departmana yönlendirmesi için kullanılır.</div>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={isLoading}
            placeholder="Örn: Öğrenci şifre sıfırlama ve e-posta sorunları ile ilgilenir..."
            rows={3}
            style={{
              width: "100%",
              padding: "10px 12px",
              border: `1px solid ${C.border}`,
              borderRadius: 8,
              fontSize: 13,
              fontFamily: "inherit",
              boxSizing: "border-box",
              outline: "none",
              resize: "vertical",
              transition: "border-color 0.15s",
              opacity: isLoading ? 0.6 : 1,
              cursor: isLoading ? "not-allowed" : "text",
              lineHeight: 1.5,
              color: C.text,
              background: C.surface,
            }}
            onFocus={(e) => (e.currentTarget.style.borderColor = C.accent)}
            onBlur={(e) => (e.currentTarget.style.borderColor = C.border)}
          />
        </label>

        {error && (
          <div style={{
            background: "#FEE2E2",
            border: "1px solid #FECACA",
            color: "#DC2626",
            padding: "10px 12px",
            borderRadius: 8,
            fontSize: 12,
            marginBottom: 20,
          }}>
            {error}
          </div>
        )}

        <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
          <button
            onClick={handleClose}
            disabled={isLoading}
            style={{
              padding: "10px 20px",
              background: C.bg,
              border: `1px solid ${C.border}`,
              borderRadius: 8,
              cursor: isLoading ? "not-allowed" : "pointer",
              color: C.text,
              fontSize: 13,
              fontWeight: 600,
              transition: "all 0.15s",
              opacity: isLoading ? 0.6 : 1,
            }}
            onMouseEnter={(e) => !isLoading && (e.currentTarget.style.background = C.border)}
            onMouseLeave={(e) => !isLoading && (e.currentTarget.style.background = C.bg)}
          >
            İptal
          </button>
          <button
            onClick={handleSave}
            disabled={isLoading}
            style={{
              padding: "10px 20px",
              background: C.accent,
              border: "none",
              borderRadius: 8,
              cursor: isLoading ? "not-allowed" : "pointer",
              color: "#fff",
              fontSize: 13,
              fontWeight: 600,
              transition: "all 0.15s",
              opacity: isLoading ? 0.6 : 1,
            }}
            onMouseEnter={(e) => !isLoading && (e.currentTarget.style.background = C.accentMid)}
            onMouseLeave={(e) => !isLoading && (e.currentTarget.style.background = C.accent)}
          >
            {isLoading ? "Kaydediliyor..." : "Kaydet"}
          </button>
        </div>
      </div>
    </div>
  );
}

// Departmanı Düzenleme için Modal
function EditDepartmentModal({ isOpen, onClose, onSave, department, isLoading = false }) {
  const [name, setName] = useState(department?.name || "");
  const [description, setDescription] = useState(department?.description || "");
  const [escalationTimeout, setEscalationTimeout] = useState(department?.escalation_timeout || 20);
  const [error, setError] = useState("");

  // Departman değiştiğinde formu güncelle
  useEffect(() => {
    if (department) {
      setName(department.name);
      setDescription(department.description || "");
      setEscalationTimeout(department.escalation_timeout || 20);
      setError("");
    }
  }, [department]);

  const handleSave = () => {
    setError("");
    if (!name.trim()) {
      setError("Departman adı boş olamaz");
      return;
    }
    if (name.trim().length < 2) {
      setError("Departman adı en az 2 karakter olmalıdır");
      return;
    }
    onSave({ name: name.trim(), description: description.trim() || null, escalation_timeout: parseInt(escalationTimeout, 10) || 20 });
  };

  const handleClose = () => {
    setName("");
    setDescription("");
    setEscalationTimeout(20);
    setError("");
    onClose();
  };

  if (!isOpen || !department) return null;

  return (
    <div
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: "rgba(0, 0, 0, 0.5)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 2000,
      }}
      onClick={handleClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: C.surface,
          borderRadius: 16,
          padding: "32px",
          maxWidth: 400,
          width: "90%",
          boxShadow: "0 20px 25px rgba(0, 0, 0, 0.15)",
        }}
      >
        <h2 style={{ fontSize: 18, fontWeight: 700, color: C.text, marginBottom: 24 }}>Departmanı Düzenle</h2>

        <label style={{ display: "block", marginBottom: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 8 }}>Departman Adı</div>
          <input
            type="text"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError("");
            }}
            disabled={isLoading}
            placeholder="Departman adını girin"
            style={{
              width: "100%",
              padding: "10px 12px",
              border: `1px solid ${error ? "#DC2626" : C.border}`,
              borderRadius: 8,
              fontSize: 13,
              fontFamily: "inherit",
              boxSizing: "border-box",
              outline: "none",
              transition: "border-color 0.15s",
              opacity: isLoading ? 0.6 : 1,
              cursor: isLoading ? "not-allowed" : "text",
            }}
            onFocus={(e) => !error && (e.currentTarget.style.borderColor = C.accent)}
            onBlur={(e) => (e.currentTarget.style.borderColor = error ? "#DC2626" : C.border)}
          />
        </label>

        <label style={{ display: "block", marginBottom: 20 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 4 }}>
            Departman Açıklaması
            <span style={{ fontSize: 11, fontWeight: 500, marginLeft: 6, background: C.accentLight, color: C.accent, padding: "2px 6px", borderRadius: 4 }}>
              🤖 Yapay Zeka Yönlendirmesi
            </span>
          </div>
          <div style={{ fontSize: 11, color: C.textLight, marginBottom: 6 }}>Bu açıklama, yapay zekanın öğrenci taleplerini doğru departmana yönlendirmesi için kullanılır.</div>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={isLoading}
            placeholder="Örn: Öğrenci şifre sıfırlama ve e-posta sorunları ile ilgilenir..."
            rows={3}
            style={{
              width: "100%",
              padding: "10px 12px",
              border: `1px solid ${C.border}`,
              borderRadius: 8,
              fontSize: 13,
              fontFamily: "inherit",
              boxSizing: "border-box",
              outline: "none",
              resize: "vertical",
              transition: "border-color 0.15s",
              opacity: isLoading ? 0.6 : 1,
              cursor: isLoading ? "not-allowed" : "text",
              lineHeight: 1.5,
              color: C.text,
              background: C.surface,
            }}
            onFocus={(e) => (e.currentTarget.style.borderColor = C.accent)}
            onBlur={(e) => (e.currentTarget.style.borderColor = C.border)}
          />
        </label>

        <label style={{ display: "block", marginBottom: 20 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 8 }}>Yönlendirme Süresi (Dakika)</div>
          <input
            type="number"
            min="1"
            max="1440"
            value={escalationTimeout}
            onChange={(e) => setEscalationTimeout(e.target.value)}
            disabled={isLoading}
            style={{
              width: "100%",
              padding: "10px 12px",
              border: `1px solid ${C.border}`,
              borderRadius: 8,
              fontSize: 13,
              fontFamily: "inherit",
              boxSizing: "border-box",
              outline: "none",
              transition: "border-color 0.15s",
              opacity: isLoading ? 0.6 : 1,
            }}
            onFocus={(e) => (e.currentTarget.style.borderColor = C.accent)}
            onBlur={(e) => (e.currentTarget.style.borderColor = C.border)}
          />
        </label>

        {error && (
          <div style={{
            background: "#FEE2E2",
            border: "1px solid #FECACA",
            color: "#DC2626",
            padding: "10px 12px",
            borderRadius: 8,
            fontSize: 12,
            marginBottom: 20,
          }}>
            {error}
          </div>
        )}

        <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
          <button
            onClick={handleClose}
            disabled={isLoading}
            style={{
              padding: "10px 20px",
              background: C.bg,
              border: `1px solid ${C.border}`,
              borderRadius: 8,
              cursor: isLoading ? "not-allowed" : "pointer",
              color: C.text,
              fontSize: 13,
              fontWeight: 600,
              transition: "all 0.15s",
              opacity: isLoading ? 0.6 : 1,
            }}
            onMouseEnter={(e) => !isLoading && (e.currentTarget.style.background = C.border)}
            onMouseLeave={(e) => !isLoading && (e.currentTarget.style.background = C.bg)}
          >
            İptal
          </button>
          <button
            onClick={handleSave}
            disabled={isLoading}
            style={{
              padding: "10px 20px",
              background: C.accent,
              border: "none",
              borderRadius: 8,
              cursor: isLoading ? "not-allowed" : "pointer",
              color: "#fff",
              fontSize: 13,
              fontWeight: 600,
              transition: "all 0.15s",
              opacity: isLoading ? 0.6 : 1,
            }}
            onMouseEnter={(e) => !isLoading && (e.currentTarget.style.background = C.accentMid)}
            onMouseLeave={(e) => !isLoading && (e.currentTarget.style.background = C.accent)}
          >
            {isLoading ? "Kaydediliyor..." : "Kaydet"}
          </button>
        </div>
      </div>
    </div>
  );
}

// Genel Bakış Görünümü
function OverviewView({ onSelectDepartment, departments = [], onNewDepartment, onEditDepartment, onDeleteDepartment, isLoadingNewDept = false, isAdmin = true }) {
  const [showModal, setShowModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingDept, setEditingDept] = useState(null);
  const [isEditLoading, setIsEditLoading] = useState(false);

  const handleEditClick = (dept) => {
    setEditingDept(dept);
    setShowEditModal(true);
  };

  const handleEditSave = async (data) => {
    setIsEditLoading(true);
    try {
      await onEditDepartment(editingDept.id, data, () => {
        setShowEditModal(false);
        setEditingDept(null);
      });
    } finally {
      setIsEditLoading(false);
    }
  };

  return (
    <main style={{ flex: 1, padding: "28px", animation: "fadeUp 0.3s ease" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 28 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: C.text, letterSpacing: "-0.02em" }}>Departmanlar</h1>
          <p style={{ fontSize: 13, color: C.textMid, marginTop: 3 }}>Departmanları yönetin ve açık talepleri takip edin</p>
        </div>
        {/* + Yeni Departman — sadece admin için göster */}
        {isAdmin && (
          <button
            onClick={() => setShowModal(true)}
            disabled={isLoadingNewDept}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 18px",
              background: C.accent,
              border: "none",
              borderRadius: 8,
              cursor: isLoadingNewDept ? "not-allowed" : "pointer",
              color: "#fff",
              fontSize: 13,
              fontWeight: 600,
              transition: "all 0.15s",
              opacity: isLoadingNewDept ? 0.6 : 1,
            }}
            onMouseEnter={(e) => !isLoadingNewDept && (e.currentTarget.style.background = C.accentMid)}
            onMouseLeave={(e) => !isLoadingNewDept && (e.currentTarget.style.background = C.accent)}
          >
            {Icon.plus}
            Yeni Departman
          </button>
        )}
      </div>

      {departments.length === 0 ? (
        <div style={{ textAlign: "center", padding: "40px 20px", color: C.textMid }}>
          <p style={{ fontSize: 13 }}>Henüz departman verisi yüklenmedi.</p>
        </div>
      ) : (
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
          gap: 16,
        }}>
          {Array.isArray(departments) && departments.map(dept => (
            <DepartmentCard
              key={dept.id}
              dept={dept}
              onSelect={onSelectDepartment}
              onEdit={handleEditClick}
              onDelete={onDeleteDepartment}
              isAdmin={isAdmin}
            />
          ))}
        </div>
      )}

      <NewDepartmentModal
        isOpen={showModal}
        isLoading={isLoadingNewDept}
        onClose={() => setShowModal(false)}
        onSave={(data) => {
          onNewDepartment(data, () => setShowModal(false));
        }}
      />

      <EditDepartmentModal
        isOpen={showEditModal}
        isLoading={isEditLoading}
        department={editingDept}
        onClose={() => {
          setShowEditModal(false);
          setEditingDept(null);
        }}
        onSave={handleEditSave}
      />
    </main>
  );
}

// Detay Görünümü
function DetailView({ department, onBack, onTicketClick = null, onEditDepartment, onReorderStaff }) {
  const [isEditingTimeout, setIsEditingTimeout] = useState(false);
  const [timeoutValue, setTimeoutValue] = useState(department?.escalation_timeout || 20);
  const [isSaving, setIsSaving] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  useEffect(() => {
    if (department) {
      setTimeoutValue(department.escalation_timeout || 20);
    }
  }, [department]);

  const handleTimeoutSave = async () => {
    if (isSaving) return;
    const val = parseInt(timeoutValue, 10);
    if (isNaN(val) || val === department.escalation_timeout) {
      setIsEditingTimeout(false);
      setTimeoutValue(department?.escalation_timeout || 20);
      return;
    }

    setIsSaving(true);
    if (onEditDepartment) {
      try {
        await onEditDepartment(department.id, { escalation_timeout: val }, () => {
          setIsSaving(false);
          setIsEditingTimeout(false);
          setShowSuccess(true);
          setTimeout(() => setShowSuccess(false), 2000);
        });
      } catch (err) {
        setIsSaving(false);
        setIsEditingTimeout(false);
      }
    } else {
      setIsSaving(false);
      setIsEditingTimeout(false);
    }
  };

  if (!department) {
    return (
      <main style={{ flex: 1, padding: "28px", animation: "fadeUp 0.3s ease" }}>
        <button
          onClick={onBack}
          style={{
            background: C.bg,
            border: `1px solid ${C.border}`,
            borderRadius: 8,
            padding: "8px 12px",
            cursor: "pointer",
            color: C.textMid,
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13,
            fontWeight: 600,
            transition: "all 0.15s",
          }}
          onMouseEnter={e => e.currentTarget.style.background = C.border}
          onMouseLeave={e => e.currentTarget.style.background = C.bg}
        >
          {Icon.back}
          Geri
        </button>
        <p style={{ color: C.textMid, marginTop: 20 }}>Departman verisi bulunamadı.</p>
      </main>
    );
  }

  const staffList = department.staff_list || [];
  const assignedDate = department.created_at || new Date().toISOString();
  const totalTickets = department.total_tickets_count || 0;
  const openTickets = department.open_tickets_count || 0;
  const avgResponseTime = formatAvgResponseTime(department.avg_response_time);
  const recentTickets = department.recent_tickets || [];
  // Per-staff breakdown — isolated to this department's tickets only
  const staffPerformance = department.staff_performance || [];

  return (
    <main style={{ flex: 1, padding: "28px", animation: "fadeUp 0.3s ease", overflowY: "auto" }}>
      {/* Başlık ve Geri Düğmesi */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 28 }}>
        <button
          onClick={onBack}
          style={{
            background: C.bg,
            border: `1px solid ${C.border}`,
            borderRadius: 8,
            padding: "8px 12px",
            cursor: "pointer",
            color: C.textMid,
            display: "flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13,
            fontWeight: 600,
            transition: "all 0.15s",
          }}
          onMouseEnter={e => e.currentTarget.style.background = C.border}
          onMouseLeave={e => e.currentTarget.style.background = C.bg}
        >
          {Icon.back}
          Geri
        </button>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: C.text }}>{department.name} Departmanı</h1>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 24 }}>
        {/* Personel Bilgisi Bölümü */}
        <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, padding: "22px 24px" }}>
          <div style={{ marginBottom: 20 }}>
            <h2 style={{ fontSize: 14, fontWeight: 600, color: C.text }}>Atanan Personeller</h2>
          </div>

          {staffList.length === 0 ? (
            <div style={{ padding: "20px", textAlign: "center", color: C.textMid }}>
              <div style={{ fontSize: 48, marginBottom: 10 }}>⚠️</div>
              <p style={{ fontSize: 13, fontWeight: 500 }}>Henüz personel atanmadı.</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {staffList.map((staff, idx) => {
                const staffInitial = staff.display_name ? staff.display_name.charAt(0).toUpperCase() : "?";
                return (
                  <div key={staff.id} style={{ display: "flex", alignItems: "center", gap: 14, paddingBottom: idx !== staffList.length - 1 ? 12 : 0, borderBottom: idx !== staffList.length - 1 ? `1px solid ${C.border}` : "none" }}>
                    <div style={{
                      width: 40,
                      height: 40,
                      borderRadius: "50%",
                      background: C.accent,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#fff",
                      fontSize: 16,
                      fontWeight: 700,
                    }}>
                      {staffInitial}
                    </div>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>{staff.display_name || "İsimsiz Personel"}</div>
                      <div style={{ fontSize: 12, color: C.textMid, marginTop: 2 }}>{staff.telegram_chat_id}</div>
                    </div>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <div style={{
                          background: C.accentLight, color: C.accent,
                          padding: "6px 10px", borderRadius: 6, fontSize: 12, fontWeight: 600,
                          display: "flex", alignItems: "center", gap: 6
                        }}>
                          <span>Sıra {staff.priority}</span>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          <button
                            disabled={idx === 0}
                            onClick={() => onReorderStaff && onReorderStaff(department.id, staff.id, "up")}
                            style={{
                              border: "none",
                              background: "none",
                              cursor: idx === 0 ? "not-allowed" : "pointer",
                              color: idx === 0 ? C.border : C.accent,
                              padding: 2,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              opacity: idx === 0 ? 0.4 : 1,
                              transition: "all 0.15s",
                            }}
                            title="Yukarı Taşı"
                          >
                            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><polyline points="18 15 12 9 6 15" /></svg>
                          </button>
                          <button
                            disabled={idx === staffList.length - 1}
                            onClick={() => onReorderStaff && onReorderStaff(department.id, staff.id, "down")}
                            style={{
                              border: "none",
                              background: "none",
                              cursor: idx === staffList.length - 1 ? "not-allowed" : "pointer",
                              color: idx === staffList.length - 1 ? C.border : C.accent,
                              padding: 2,
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              opacity: idx === staffList.length - 1 ? 0.4 : 1,
                              transition: "all 0.15s",
                            }}
                            title="Aşağı Taşı"
                          >
                            <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9" /></svg>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* İstatistikler Bölümü */}
        <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, padding: "22px 24px" }}>
          <h2 style={{ fontSize: 14, fontWeight: 600, color: C.text, marginBottom: 20 }}>İstatistikler</h2>

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingBottom: 14,
              borderBottom: `1px solid ${C.border}`,
            }}>
              <span style={{ fontSize: 13, color: C.textMid }}>Toplam Talepler</span>
              <span style={{ fontSize: 18, fontWeight: 700, color: C.text }}>{totalTickets}</span>
            </div>

            <div style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingBottom: 14,
              borderBottom: `1px solid ${C.border}`,
            }}>
              <span style={{ fontSize: 13, color: C.textMid }}>Açık Talepler</span>
              <span style={{ fontSize: 18, fontWeight: 700, color: C.open.text }}>{openTickets}</span>
            </div>

            <div style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingBottom: 14,
              borderBottom: `1px solid ${C.border}`,
            }}>
              <span style={{ fontSize: 13, color: C.textMid }}>Ort. Yanıt Süresi</span>
              <span style={{ fontSize: 18, fontWeight: 700, color: C.text }}>{avgResponseTime}</span>
            </div>

            <div style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}>
              <span style={{ fontSize: 13, color: C.textMid }}>Yönlendirme Süresi Sınırı</span>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {isEditingTimeout ? (
                  <input
                    type="number"
                    min="1"
                    max="1440"
                    value={timeoutValue}
                    onChange={(e) => setTimeoutValue(e.target.value)}
                    onBlur={handleTimeoutSave}
                    onKeyDown={(e) => e.key === "Enter" && handleTimeoutSave()}
                    disabled={isSaving}
                    autoFocus
                    style={{
                      width: 60,
                      padding: "4px 8px",
                      borderRadius: 4,
                      border: `1px solid ${C.accent}`,
                      background: C.surface,
                      color: C.text,
                      fontSize: 14,
                      fontWeight: 600,
                      textAlign: "center",
                      outline: "none",
                      opacity: isSaving ? 0.6 : 1,
                    }}
                  />
                ) : (
                  <span
                    onClick={() => setIsEditingTimeout(true)}
                    style={{
                      fontSize: 18,
                      fontWeight: 700,
                      color: C.text,
                      cursor: "pointer",
                      padding: "0 4px",
                      borderBottom: `1px dashed ${C.border}`,
                      transition: "border-color 0.15s",
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.borderBottomColor = C.accent)}
                    onMouseLeave={(e) => (e.currentTarget.style.borderBottomColor = C.border)}
                    title="Düzenlemek için tıkla"
                  >
                    {department.escalation_timeout || 20}
                  </span>
                )}
                <span style={{ fontSize: 14, color: C.textMid, fontWeight: 500 }}>Dk</span>
                {showSuccess && (
                  <span style={{ color: "#10B981", fontSize: 14, animation: "fadeIn 0.2s ease" }}>✓</span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Personel Performans Tablosu — yalnızca bu departmanın biletlerine göre hesaplanır */}
      <StaffPerformanceTable staffPerformance={staffPerformance} />

      {/* Talep Geçmiş Tablosu */}
      <div style={{ background: C.surface, border: `1px solid ${C.border}`, borderRadius: 14, padding: "22px 24px", marginBottom: 24 }}>
        <h2 style={{ fontSize: 14, fontWeight: 600, color: C.text, marginBottom: 16 }}>Son Talepler</h2>

        {!recentTickets || recentTickets.length === 0 ? (
          <p style={{ fontSize: 13, color: C.textMid, padding: "20px", textAlign: "center" }}>Talep verisi bulunmuyor.</p>
        ) : (
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ background: C.bg }}>
                {["ID", "Öğrenci Adı", "Konu", "Tarih", "Durum"].map(h => (
                  <th key={h} style={{ padding: "10px 16px", textAlign: "left", fontSize: 11, fontWeight: 600, color: C.textLight, letterSpacing: "0.06em", textTransform: "uppercase" }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {recentTickets.map(ticket => (
                <tr
                  key={ticket.id}
                  onClick={() => onTicketClick && onTicketClick(ticket)}
                  style={{ borderTop: `1px solid ${C.border}`, transition: "background 0.13s", cursor: onTicketClick ? "pointer" : "default" }}
                  onMouseEnter={e => e.currentTarget.style.background = C.bg}
                  onMouseLeave={e => e.currentTarget.style.background = "transparent"}
                >
                  <td style={{ padding: "12px 16px", fontSize: 13, color: C.textMid, fontWeight: 500 }}>#{ticket.id}</td>
                  <td style={{ padding: "12px 16px", fontSize: 13, color: C.text, fontWeight: 500 }}>{ticket.student_display_name || "—"}</td>
                  <td style={{ padding: "12px 16px", fontSize: 13, color: C.text }}>
                    <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 200 }}>{ticket.subject || "—"}</div>
                  </td>
                  <td style={{ padding: "12px 16px" }}>
                    <div>
                      <span style={{ display: "block", fontSize: 13, color: C.text }}>
                        {(() => {
                          const d = toUtcDate(ticket.created_at);
                          if (!d) return "—";
                          const day = String(d.getDate()).padStart(2, '0');
                          const month = String(d.getMonth() + 1).padStart(2, '0');
                          const year = d.getFullYear();
                          return `${day}.${month}.${year}`;
                        })()}
                      </span>
                      <span style={{ display: "block", fontSize: 11, color: C.textLight, marginTop: 2 }}>
                        Açılış: {(() => {
                          const d = toUtcDate(ticket.created_at);
                          if (!d) return "--:--";
                          return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
                        })()} | Kapanış: {ticket.status === "closed" ? (() => {
                          const d = toUtcDate(ticket.closed_at);
                          if (!d) return "--:--";
                          return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
                        })() : '--:--'}
                      </span>
                    </div>
                  </td>
                  <td style={{ padding: "12px 16px" }}><StatusChip status={ticket.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </main>
  );
}

// Main Departments Component
// Mutations are lifted to App.jsx via callback props so App.jsx's `departments`
// state is always the single source of truth. This component is purely
// presentational with respect to the departments array.
export default function Departments({
  departments = [],
  onSelectTicket = null,
  onAddDepartment,
  onEditDepartment,
  onDeleteDepartment,
  onReorderStaff = null,
  isLoadingNewDept = false,
  isAdmin = true,           // false = staff role: hide mutations
}) {
  const [view, setView] = useState("overview"); // "overview" or "detail"
  const [selectedDepartment, setSelectedDepartment] = useState(null);

  const handleSelectDepartment = (dept) => {
    setSelectedDepartment(dept);
    setView("detail");
  };

  const handleBack = () => {
    setView("overview");
    setSelectedDepartment(null);
  };

  useEffect(() => {
    if (selectedDepartment) {
      const updated = departments.find(d => d.id === selectedDepartment.id);
      if (updated) setSelectedDepartment(updated);
    }
  }, [departments]);

  if (view === "detail" && selectedDepartment) {
    try {
      return <DetailView department={selectedDepartment} onBack={handleBack} onTicketClick={onSelectTicket} onEditDepartment={onEditDepartment} onReorderStaff={onReorderStaff} />;
    } catch (err) {
      console.error("Error in DetailView:", err);
      return (
        <main style={{ padding: "28px" }}>
          <p style={{ color: "red" }}>Hata: {err.message}</p>
          <button onClick={handleBack}>Geri</button>
        </main>
      );
    }
  }

  try {
    return (
      <OverviewView
        onSelectDepartment={handleSelectDepartment}
        departments={departments}
        onNewDepartment={onAddDepartment}
        onEditDepartment={onEditDepartment}
        onDeleteDepartment={onDeleteDepartment}
        isLoadingNewDept={isLoadingNewDept}
        isAdmin={isAdmin}
      />
    );
  } catch (err) {
    console.error("Error in OverviewView:", err);
    return (
      <main style={{ padding: "28px" }}>
        <p style={{ color: "red" }}>Hata: {err.message}</p>
      </main>
    );
  }
}