import React, { useState, useRef } from "react";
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
  accentMid: "#4353E6",
  accentLight: "#EEF2FF",
  success: "#10B981",
  successLight: "#D1FAE5",
  danger: "#EF4444",
  dangerLight: "#FEE2E2",
};

export default function ProfileModal({ isOpen, onClose }) {
  if (!isOpen) return null;

  const { user, token, updateUser, BASE_URL } = useAuth();
  
  const [phone, setPhone] = useState(user?.phone || "");
  const [profileStatus, setProfileStatus] = useState({ type: "", message: "" });
  const [profileLoading, setProfileLoading] = useState(false);

  const [notificationsEnabled, setNotificationsEnabled] = useState(user?.notifications_enabled !== false);
  const [settingsLoading, setSettingsLoading] = useState(false);

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  
  const [passwordStatus, setPasswordStatus] = useState({ type: "", message: "" });
  const [passwordLoading, setPasswordLoading] = useState(false);
  
  const [avatarLoading, setAvatarLoading] = useState(false);
  const [avatarStatus, setAvatarStatus] = useState({ type: "", message: "" });
  
  const fileInputRef = useRef(null);

  React.useEffect(() => {
    if (user) {
      setPhone(user.phone || "");
      setNotificationsEnabled(user.notifications_enabled !== false);
    }
  }, [user]);

  React.useEffect(() => {
    if (isOpen) {
      axios.get(`${BASE_URL}/api/v1/web-admin/users/me`, {
        headers: { Authorization: `Bearer ${token}` }
      })
      .then(response => {
        updateUser(response.data);
      })
      .catch(err => {
        console.error("Failed to fetch fresh profile", err);
      });
    }
  }, [isOpen]);

  const getHeaders = () => {
    return {
      Authorization: `Bearer ${token}`,
    };
  };

  const handleToggleNotifications = async (e) => {
    const checked = e.target.checked;
    setNotificationsEnabled(checked);
    setSettingsLoading(true);

    try {
      const response = await axios.put(
        `${BASE_URL}/api/v1/web-admin/users/me/settings`,
        { notifications_enabled: checked },
        { headers: getHeaders() }
      );
      updateUser({ notifications_enabled: response.data.notifications_enabled });
    } catch (err) {
      setNotificationsEnabled(!checked);
      alert("Bildirim ayarları güncellenirken bir hata oluştu.");
    } finally {
      setSettingsLoading(false);
    }
  };

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setProfileStatus({ type: "", message: "" });
    setProfileLoading(true);

    try {
      const response = await axios.put(
        `${BASE_URL}/api/v1/web-admin/users/me/profile`,
        { phone },
        { headers: getHeaders() }
      );

      updateUser({ phone: response.data.phone });
      setProfileStatus({
        type: "success",
        message: "Profil bilgileriniz başarıyla güncellendi.",
      });
    } catch (err) {
      const errMsg = err.response?.data?.detail || "Profil güncellenirken bir hata oluştu.";
      setProfileStatus({ type: "error", message: errMsg });
    } finally {
      setProfileLoading(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPasswordStatus({ type: "", message: "" });

    if (newPassword.length < 6) {
      setPasswordStatus({ type: "error", message: "Yeni şifre en az 6 karakter olmalıdır." });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordStatus({ type: "error", message: "Şifreler eşleşmiyor." });
      return;
    }

    setPasswordLoading(true);

    try {
      const response = await axios.put(
        `${BASE_URL}/api/v1/web-admin/users/me/password`,
        {
          old_password: oldPassword,
          new_password: newPassword,
        },
        { headers: getHeaders() }
      );

      setPasswordStatus({
        type: "success",
        message: response.data.message || "Şifreniz başarıyla güncellendi.",
      });
      setOldPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      const errMsg = err.response?.data?.detail || "Şifre güncellenirken bir hata oluştu.";
      setPasswordStatus({ type: "error", message: errMsg });
    } finally {
      setPasswordLoading(false);
    }
  };

  const handleAvatarClick = () => {
    if (fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setAvatarStatus({ type: "error", message: "Lütfen sadece görsel dosyası seçin." });
      return;
    }

    setAvatarLoading(true);
    setAvatarStatus({ type: "", message: "" });

    const formData = new FormData();
    formData.append("file", file);

    try {
      const response = await axios.post(
        `${BASE_URL}/api/v1/web-admin/users/me/avatar`,
        formData,
        {
          headers: {
            ...getHeaders(),
            "Content-Type": "multipart/form-data",
          },
        }
      );

      // Instant update of the user's avatar_url in global state
      const updatedUser = response.data;
      updateUser({ avatar_url: updatedUser.avatar_url });
      
      setAvatarStatus({ type: "success", message: "Profil resmi başarıyla güncellendi!" });
    } catch (err) {
      const errMsg = err.response?.data?.detail || "Resim yüklenirken bir hata oluştu.";
      setAvatarStatus({ type: "error", message: errMsg });
    } finally {
      setAvatarLoading(false);
      // Reset file input to allow selecting same file again
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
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
          maxHeight: "90vh",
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
          <h2 style={{ fontSize: 18, fontWeight: 700, color: C.text, margin: 0 }}>Profil Bilgilerim</h2>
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

        <div style={{ padding: "24px", display: "flex", flexDirection: "column", gap: 28 }}>
          
          {/* Photo Section */}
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
            <div 
              onClick={handleAvatarClick}
              style={{
                position: "relative",
                cursor: "pointer",
                borderRadius: "50%",
                transition: "all 0.2s",
              }}
              onMouseEnter={e => {
                const overlay = e.currentTarget.querySelector(".avatar-overlay");
                if (overlay) overlay.style.opacity = "1";
              }}
              onMouseLeave={e => {
                const overlay = e.currentTarget.querySelector(".avatar-overlay");
                if (overlay) overlay.style.opacity = "0";
              }}
            >
              <UserAvatar user={user} size={88} />
              
              <div 
                className="avatar-overlay"
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  background: "rgba(0,0,0,0.5)",
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "#fff",
                  fontSize: 12,
                  fontWeight: 600,
                  opacity: 0,
                  transition: "opacity 0.2s",
                }}
              >
                Değiştir
              </div>
              
              {avatarLoading && (
                <div style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  background: "rgba(255,255,255,0.7)",
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}>
                  <div style={{
                    width: 24,
                    height: 24,
                    border: `3px solid ${C.accent}`,
                    borderTopColor: "transparent",
                    borderRadius: "50%",
                    animation: "shimmer 1s infinite linear",
                  }} />
                </div>
              )}
            </div>

            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept="image/*"
              style={{ display: "none" }}
            />

            <div>
              <h3 style={{ fontSize: 16, fontWeight: 700, color: C.text, margin: "0 0 4px 0" }}>{user?.name || user?.display_name}</h3>
              <p style={{ fontSize: 13, color: C.textMid, margin: "0 0 6px 0" }}>{user?.email}</p>
              <span style={{
                display: "inline-block",
                fontSize: 11,
                fontWeight: 600,
                color: user?.role === "admin" ? C.accent : C.textMid,
                background: user?.role === "admin" ? C.accentLight : C.border,
                padding: "3px 10px",
                borderRadius: 20,
                textTransform: "uppercase",
              }}>
                {user?.role === "admin" ? "Yönetici" : "Destek Personeli"}
              </span>
            </div>

            {avatarStatus.message && (
              <div style={{
                fontSize: 12,
                color: avatarStatus.type === "success" ? C.success : C.danger,
                marginTop: 4,
                fontWeight: 500,
              }}>
                {avatarStatus.message}
              </div>
            )}
          </div>

          {/* Work & Security Info Panel */}
          <div style={{
            background: C.bg,
            borderRadius: 16,
            border: `1px solid ${C.border}`,
            padding: "18px",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}>
            <h4 style={{ fontSize: 13, fontWeight: 700, color: C.textMid, textTransform: "uppercase", letterSpacing: "0.05em", margin: 0 }}>
              🏢 Görev & Güvenlik Bilgileri
            </h4>
            
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px 12px" }}>
              <div>
                <span style={{ fontSize: 11, fontWeight: 600, color: C.textLight }}>UNVAN</span>
                <p style={{ fontSize: 13, fontWeight: 600, color: C.text, margin: "2px 0 0 0" }}>
                  {user?.job_title || (user?.role === "admin" ? "Süper Yönetici" : "Destek Personeli")}
                </p>
              </div>

              <div>
                <span style={{ fontSize: 11, fontWeight: 600, color: C.textLight }}>KATILMA TARİHİ</span>
                <p style={{ fontSize: 13, fontWeight: 600, color: C.text, margin: "2px 0 0 0" }}>
                  {user?.created_at ? new Date(user.created_at).toLocaleDateString("tr-TR", { day: "2-digit", month: "long", year: "numeric" }) : "-"}
                </p>
              </div>

              <div style={{ gridColumn: "span 2" }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: C.textLight }}>SORUMLU OLDUĞU DEPARTMANLAR</span>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
                  {user?.departments && user.departments.length > 0 ? (
                    user.departments.map((dept, idx) => (
                      <span key={idx} style={{
                        fontSize: 12,
                        fontWeight: 500,
                        color: C.accent,
                        background: C.accentLight,
                        padding: "3px 10px",
                        borderRadius: 12,
                      }}>
                        {dept}
                      </span>
                    ))
                  ) : (
                    <span style={{ fontSize: 13, color: C.textMid }}>Herhangi bir departmana atanmamış</span>
                  )}
                </div>
              </div>

              <div style={{ gridColumn: "span 2", borderTop: `1px solid ${C.border}`, paddingTop: 10 }}>
                <span style={{ fontSize: 11, fontWeight: 600, color: C.textLight }}>SON GİRİŞ</span>
                <p style={{ fontSize: 12, fontWeight: 500, color: C.textMid, margin: "2px 0 0 0" }}>
                  {user?.last_login ? new Date(user.last_login).toLocaleString("tr-TR", {
                    day: "2-digit",
                    month: "2-digit",
                    year: "numeric",
                    hour: "2-digit",
                    minute: "2-digit"
                  }) : "Bu oturum ilk girişiniz"}
                </p>
              </div>
            </div>
          </div>

          {/* Basic Profile Info Form */}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <h4 style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: "0 0 4px 0", display: "flex", alignItems: "center", gap: 8 }}>
              👤 Profil Bilgileri
            </h4>

            <form onSubmit={handleProfileSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: C.textMid }}>E-posta Adresi</label>
                <input
                  type="email"
                  disabled
                  value={user?.email || ""}
                  style={{
                    padding: "10px 14px",
                    border: `1px solid ${C.border}`,
                    borderRadius: 8,
                    fontSize: 14,
                    background: C.bg,
                    color: C.textLight,
                    cursor: "not-allowed",
                    outline: "none",
                    fontFamily: "inherit",
                  }}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: C.textMid }}>Telefon Numarası</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  placeholder="+90 555 123 4567"
                  style={{
                    padding: "10px 14px",
                    border: `1px solid ${C.border}`,
                    borderRadius: 8,
                    fontSize: 14,
                    outline: "none",
                    transition: "all 0.2s",
                    fontFamily: "inherit",
                  }}
                  onFocus={e => e.currentTarget.style.borderColor = C.accent}
                  onBlur={e => e.currentTarget.style.borderColor = C.border}
                />
              </div>

              {profileStatus.message && (
                <div style={{
                  padding: "10px 14px",
                  borderRadius: 8,
                  fontSize: 13,
                  fontWeight: 500,
                  color: profileStatus.type === "success" ? C.success : C.danger,
                  background: profileStatus.type === "success" ? C.successLight : C.dangerLight,
                  border: `1px solid ${profileStatus.type === "success" ? "#A7F3D0" : "#FCA5A5"}`,
                }}>
                  {profileStatus.message}
                </div>
              )}

              <button
                type="submit"
                disabled={profileLoading}
                style={{
                  background: C.accent,
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  padding: "11px",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: profileLoading ? "not-allowed" : "pointer",
                  transition: "all 0.15s",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  marginTop: 6,
                }}
                onMouseEnter={e => { if (!profileLoading) e.currentTarget.style.background = C.accentMid; }}
                onMouseLeave={e => { if (!profileLoading) e.currentTarget.style.background = C.accent; }}
              >
                {profileLoading ? (
                  <div style={{
                    width: 16,
                    height: 16,
                    border: "2px solid #fff",
                    borderTopColor: "transparent",
                    borderRadius: "50%",
                    animation: "shimmer 1s infinite linear",
                  }} />
                ) : "Bilgileri Güncelle"}
              </button>
            </form>
          </div>

          <div style={{ height: 1, background: C.border }} />

          {/* Notification Settings */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <h4 style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: "0 0 2px 0", display: "flex", alignItems: "center", gap: 8 }}>
              🔔 Bildirim Tercihleri
            </h4>
            
            <div style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              background: C.bg,
              padding: "14px 16px",
              borderRadius: 12,
              border: `1px solid ${C.border}`,
            }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>Yeni Mesaj Bildirimleri</span>
                <span style={{ fontSize: 11, color: C.textLight }}>Destek talebi güncellemelerinden haberdar olun</span>
              </div>
              
              <label style={{
                position: "relative",
                display: "inline-block",
                width: 44,
                height: 24,
                cursor: "pointer",
              }}>
                <input
                  type="checkbox"
                  checked={notificationsEnabled}
                  onChange={handleToggleNotifications}
                  disabled={settingsLoading}
                  style={{ opacity: 0, width: 0, height: 0 }}
                />
                <span style={{
                  position: "absolute",
                  top: 0, left: 0, right: 0, bottom: 0,
                  backgroundColor: notificationsEnabled ? C.accent : "#D1D5DB",
                  transition: "0.2s",
                  borderRadius: 24,
                }}>
                  <span style={{
                    position: "absolute",
                    content: '""',
                    height: 18, width: 18,
                    left: notificationsEnabled ? 22 : 3,
                    bottom: 3,
                    backgroundColor: "white",
                    transition: "0.2s",
                    borderRadius: "50%",
                    boxShadow: "0 1px 3px rgba(0,0,0,0.15)",
                  }} />
                </span>
              </label>
            </div>
          </div>

          <div style={{ height: 1, background: C.border }} />

          {/* Password Form */}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <h4 style={{ fontSize: 14, fontWeight: 700, color: C.text, margin: "0 0 4px 0", display: "flex", alignItems: "center", gap: 8 }}>
              🔑 Şifre Değiştir
            </h4>

            <form onSubmit={handlePasswordSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: C.textMid }}>Mevcut Şifre</label>
                <input
                  type="password"
                  required
                  value={oldPassword}
                  onChange={e => setOldPassword(e.target.value)}
                  placeholder="••••••••"
                  style={{
                    padding: "10px 14px",
                    border: `1px solid ${C.border}`,
                    borderRadius: 8,
                    fontSize: 14,
                    outline: "none",
                    transition: "all 0.2s",
                    fontFamily: "inherit",
                  }}
                  onFocus={e => e.currentTarget.style.borderColor = C.accent}
                  onBlur={e => e.currentTarget.style.borderColor = C.border}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: C.textMid }}>Yeni Şifre</label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  style={{
                    padding: "10px 14px",
                    border: `1px solid ${C.border}`,
                    borderRadius: 8,
                    fontSize: 14,
                    outline: "none",
                    transition: "all 0.2s",
                    fontFamily: "inherit",
                  }}
                  onFocus={e => e.currentTarget.style.borderColor = C.accent}
                  onBlur={e => e.currentTarget.style.borderColor = C.border}
                />
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: C.textMid }}>Yeni Şifre (Tekrar)</label>
                <input
                  type="password"
                  required
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  style={{
                    padding: "10px 14px",
                    border: `1px solid ${C.border}`,
                    borderRadius: 8,
                    fontSize: 14,
                    outline: "none",
                    transition: "all 0.2s",
                    fontFamily: "inherit",
                  }}
                  onFocus={e => e.currentTarget.style.borderColor = C.accent}
                  onBlur={e => e.currentTarget.style.borderColor = C.border}
                />
              </div>

              {passwordStatus.message && (
                <div style={{
                  padding: "10px 14px",
                  borderRadius: 8,
                  fontSize: 13,
                  fontWeight: 500,
                  color: passwordStatus.type === "success" ? C.success : C.danger,
                  background: passwordStatus.type === "success" ? C.successLight : C.dangerLight,
                  border: `1px solid ${passwordStatus.type === "success" ? "#A7F3D0" : "#FCA5A5"}`,
                }}>
                  {passwordStatus.message}
                </div>
              )}

              <button
                type="submit"
                disabled={passwordLoading}
                style={{
                  background: C.accent,
                  color: "#fff",
                  border: "none",
                  borderRadius: 8,
                  padding: "11px",
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: passwordLoading ? "not-allowed" : "pointer",
                  transition: "all 0.15s",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  marginTop: 6,
                }}
                onMouseEnter={e => { if (!passwordLoading) e.currentTarget.style.background = C.accentMid; }}
                onMouseLeave={e => { if (!passwordLoading) e.currentTarget.style.background = C.accent; }}
              >
                {passwordLoading ? (
                  <div style={{
                    width: 16,
                    height: 16,
                    border: "2px solid #fff",
                    borderTopColor: "transparent",
                    borderRadius: "50%",
                    animation: "shimmer 1s infinite linear",
                  }} />
                ) : "Şifreyi Güncelle"}
              </button>
            </form>
          </div>

        </div>
      </div>
    </div>
  );
}
