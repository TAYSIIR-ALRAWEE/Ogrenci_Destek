import React, { useState } from "react";
import axios from "axios";
import { useAuth } from "./AuthContext";
import UserAvatar from "./UserAvatar";

const C = {
  bg: "#F9FAFB",
  surface: "#FFFFFF",
  border: "#E5E7EB",
  text: "#111827",
  textMid: "#4B5563",
  textLight: "#9CA3AF",
  accent: "#5B6AF0",
  accentLight: "#EEF2FF",
};

export default function AdminUserProfileModal({ isOpen, onClose, user, onUpdateUser }) {
  if (!isOpen || !user) return null;

  const { user: currentUser, token, BASE_URL } = useAuth();
  const [loading, setLoading] = useState(false);

  const isSelf = currentUser?.id === user?.admin_id || currentUser?.email === user?.email;

  const handleRoleToggle = async () => {
    const newRole = user.web_role === "admin" ? "staff" : "admin";
    const confirmMsg = user.web_role === "admin" 
      ? `${user.display_name || user.name} kullanıcısının yöneticilik yetkisini almak istediğinize emin misiniz?` 
      : `${user.display_name || user.name} kullanıcısını yönetici yapmak istediğinize emin misiniz?`;
      
    if (!window.confirm(confirmMsg)) return;

    setLoading(true);
    try {
      const response = await axios.patch(
        `${BASE_URL}/api/v1/web-admin/users/${user.id}/role`,
        { role: newRole },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (onUpdateUser) {
        onUpdateUser(response.data);
      }
    } catch (error) {
      alert(`Yetki güncellenirken hata oluştu: ${error.response?.data?.detail || error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const fmtDate = (dStr) => {
    if (!dStr) return "—";
    try {
      const date = new Date(dStr);
      return date.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
    } catch {
      return dStr;
    }
  };

  const fmtDateTime = (dStr) => {
    if (!dStr) return "—";
    try {
      const date = new Date(dStr);
      return date.toLocaleDateString("tr-TR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return dStr;
    }
  };

  return (
    <div 
      onClick={onClose}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: "rgba(17, 24, 39, 0.6)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1000,
        animation: "fadeIn 0.2s ease-out",
      }}
    >
      <div 
        onClick={e => e.stopPropagation()}
        style={{
          background: C.surface,
          borderRadius: 20,
          width: "90%",
          maxWidth: 500,
          maxHeight: "95vh",
          overflowY: "auto",
          boxShadow: "0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04)",
          animation: "slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1)",
          display: "flex",
          flexDirection: "column",
          border: `1px solid ${C.border}`,
        }}
      >
        {/* Header */}
        <div style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "20px 24px",
          borderBottom: `1px solid ${C.border}`,
        }}>
          <h2 style={{ fontSize: 18, fontWeight: 700, color: C.text, margin: 0 }}>Personel Profil Detayı</h2>
          <button
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              fontSize: 20,
              color: C.textLight,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 32,
              height: 32,
              borderRadius: "50%",
              transition: "all 0.2s",
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = C.bg;
              e.currentTarget.style.color = C.text;
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = "transparent";
              e.currentTarget.style.color = C.textLight;
            }}
          >
            &times;
          </button>
        </div>

        <div style={{ padding: "24px", display: "flex", flexDirection: "column", gap: 24 }}>
          
          {/* Photo & Basic Info */}
          <div style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            textAlign: "center",
            gap: 12,
            background: C.bg,
            padding: "20px",
            borderRadius: 16,
            border: `1px solid ${C.border}`,
          }}>
            <UserAvatar user={user} size={88} />
            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: C.text, margin: "0 0 4px 0" }}>
                {user.display_name || user.name || "—"}
              </h3>
              <span style={{
                fontSize: 11,
                fontWeight: 600,
                color: C.accent,
                background: C.accentLight,
                padding: "3px 10px",
                borderRadius: 20,
                textTransform: "uppercase",
              }}>
                {user.job_title || "Destek Personeli"}
              </span>
            </div>
          </div>

          {/* Details Section */}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <h4 style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: "0 0 4px 0" }}>
              📋 Genel Bilgiler
            </h4>
            
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {/* E-posta */}
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, borderBottom: `1px solid ${C.border}`, paddingBottom: 8 }}>
                <span style={{ color: C.textMid, fontWeight: 500 }}>E-posta</span>
                <span style={{ color: C.text, fontWeight: 600 }}>{user.email || "—"}</span>
              </div>

              {/* Telefon */}
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, borderBottom: `1px solid ${C.border}`, paddingBottom: 8 }}>
                <span style={{ color: C.textMid, fontWeight: 500 }}>Telefon</span>
                <span style={{ color: C.text, fontWeight: 600 }}>{user.phone || "—"}</span>
              </div>

              {/* Telegram Chat ID */}
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, borderBottom: `1px solid ${C.border}`, paddingBottom: 8 }}>
                <span style={{ color: C.textMid, fontWeight: 500 }}>Telegram ID</span>
                <span style={{ color: C.text, fontWeight: 600 }}>{user.telegram_chat_id || user.telegram_id || "—"}</span>
              </div>

              {/* Web Yetkisi */}
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, borderBottom: `1px solid ${C.border}`, paddingBottom: 8 }}>
                <span style={{ color: C.textMid, fontWeight: 500 }}>Web Yetkisi</span>
                <span style={{ 
                  color: user.web_role === "admin" ? "#D97706" : C.text, 
                  fontWeight: 700,
                  textTransform: "capitalize"
                }}>
                  {user.web_role === "admin" ? "Yönetici (Admin)" : user.web_role === "staff" ? "Temsilci (Staff)" : "Web Hesabı Yok"}
                </span>
              </div>

              {/* Assigned Departments */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", fontSize: 13, borderBottom: `1px solid ${C.border}`, paddingBottom: 8 }}>
                <span style={{ color: C.textMid, fontWeight: 500 }}>Departmanlar</span>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap", justifyContent: "flex-end", maxWidth: "60%" }}>
                  {user.departments && user.departments.length > 0 ? (
                    user.departments.map(dept => (
                      <span key={dept.id} style={{
                        fontSize: 10,
                        fontWeight: 600,
                        color: C.accent,
                        background: C.accentLight,
                        padding: "2px 8px",
                        borderRadius: 6,
                      }}>
                        {dept.name}
                      </span>
                    ))
                  ) : (
                    <span style={{ color: C.textLight }}>—</span>
                  )}
                </div>
              </div>

              {/* Join Date */}
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, borderBottom: `1px solid ${C.border}`, paddingBottom: 8 }}>
                <span style={{ color: C.textMid, fontWeight: 500 }}>Kayıt Tarihi</span>
                <span style={{ color: C.text, fontWeight: 600 }}>{fmtDate(user.created_at)}</span>
              </div>

              {/* Last Login */}
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}>
                <span style={{ color: C.textMid, fontWeight: 500 }}>Son Giriş</span>
                <span style={{ color: C.text, fontWeight: 600 }}>{fmtDateTime(user.last_login)}</span>
              </div>
            </div>
          </div>

          {/* Action Area */}
          {user.web_role && !isSelf && (
            <div style={{
              marginTop: 12,
              paddingTop: 16,
              borderTop: `1px solid ${C.border}`,
              display: "flex",
              justifyContent: "flex-end"
            }}>
              <button
                onClick={handleRoleToggle}
                disabled={loading}
                style={{
                  background: user.web_role === "admin" ? "#FEE2E2" : "#EEF2FF",
                  color: user.web_role === "admin" ? "#EF4444" : "#5B6AF0",
                  border: `1px solid ${user.web_role === "admin" ? "#FCA5A5" : "#C7D2FE"}`,
                  borderRadius: 10,
                  padding: "8px 16px",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: loading ? "not-allowed" : "pointer",
                  transition: "all 0.15s ease",
                  display: "flex",
                  alignItems: "center",
                  gap: 6
                }}
                onMouseEnter={e => {
                  if (!loading) e.currentTarget.style.opacity = "0.85";
                }}
                onMouseLeave={e => {
                  if (!loading) e.currentTarget.style.opacity = "1";
                }}
              >
                {loading 
                  ? "Güncelleniyor..." 
                  : user.web_role === "admin" 
                    ? "⚠️ Yöneticiliği Al (Temsilci Yap)" 
                    : "🛡️ Yönetici Yap (Promote)"
                }
              </button>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
