import { useState } from "react";
import { useAuth } from "./AuthContext";
import myLogo from './assets/hero.png';

const C = {
  accent: "#5B6AF0",
  accentH: "#4A58D4",
  error: "#EF4444",
  border: "#E5E7EB",
  text: "#111827",
  textMid: "#6B7280",
  bg: "#F9FAFB", // خلفية رمادية فاتحة جداً
};

function Field({ label, id, type = "text", value, onChange, placeholder, error }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <label htmlFor={id} style={{ display: "block", fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 8 }}>
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete={type === "password" ? "current-password" : "email"}
        style={{
          width: "100%",
          padding: "12px 16px",
          border: `1px solid ${error ? C.error : C.border}`,
          borderRadius: 8,
          fontSize: 14,
          color: C.text,
          background: "#FFFFFF",
          outline: "none",
          transition: "border-color 0.15s, box-shadow 0.15s",
          fontFamily: "inherit",
          boxSizing: "border-box",
        }}
        onFocus={e => {
          e.target.style.borderColor = error ? C.error : C.accent;
          e.target.style.boxShadow = `0 0 0 3px ${error ? "rgba(91, 106, 240, 0.1)" : "rgba(91, 106, 240, 0.1)"}`;
        }}
        onBlur={e => {
          e.target.style.borderColor = error ? C.error : C.border;
          e.target.style.boxShadow = "none";
        }}
      />
      {error && <p style={{ fontSize: 12, color: C.error, marginTop: 6 }}>{error}</p>}
    </div>
  );
}

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState("");
  const [loading, setLoading] = useState(false);

  function validate() {
    const e = {};
    if (!email.trim()) e.email = "E-posta adresi zorunludur.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = "Geçerli bir e-posta adresi girin.";
    if (!password) e.password = "Şifre zorunludur.";
    return e;
  }

  async function handleSubmit(ev) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;

    setLoading(true);
    setApiError("");
    try {
      const res = await fetch("http://localhost:8000/api/v1/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setApiError(data.detail || "Yanlış e-posta veya şifre.");
      } else {
        login(data.access_token, {
          id: data.id,
          name: data.name,
          email: data.email,
          role: data.role,
          department_id: data.department_id
        });
      }
    } catch {
      setApiError("Sunucuya bağlanılamadı. Lütfen tekrar deneyin.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'DM Sans', sans-serif; background-color: ${C.bg}; }
      `}</style>

      <div style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: C.bg,
        padding: 20,
      }}>

        {/* المربع الأبيض لتسجيل الدخول */}
        <div style={{
          width: "100%",
          maxWidth: 400,
          background: "#FFFFFF",
          borderRadius: 12,
          padding: "40px",
          border: `1px solid ${C.border}`,
          boxShadow: "0 4px 6px -1px rgba(0, 0, 0, 0.05), 0 2px 4px -1px rgba(0, 0, 0, 0.03)",
        }}>

          {/* الشعار والنص في المنتصف */}
          <div style={{ textAlign: "center", marginBottom: 32 }}>
            <img
              src={myLogo}
              alt="Login Logo"
              style={{ width: "80px", height: "80px", objectFit: "contain", marginBottom: "16px" }}
            />
            <h1 style={{ fontSize: 22, fontWeight: 700, color: C.text, letterSpacing: "-0.02em" }}>
              Helpdesk Yönetim Paneli
            </h1>
            <p style={{ fontSize: 14, color: C.textMid, marginTop: 6 }}>
              Hesabınıza giriş yapın
            </p>
          </div>

          {/* رسائل الخطأ من الـ API */}
          {apiError && (
            <div style={{
              background: apiError.includes("doğrulayın") ? "#FFFBEB" : "#FEF2F2",
              border: `1px solid ${apiError.includes("doğrulayın") ? "#FDE68A" : "#FECACA"}`,
              borderRadius: 8,
              padding: "12px 16px", marginBottom: 24,
              fontSize: 13,
              color: apiError.includes("doğrulayın") ? "#D97706" : C.error,
              fontWeight: 500,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}>
              {apiError.includes("doğrulayın") ? "✉️" : "⚠️"} {apiError}
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate>
            <Field
              label="E-posta Adresi"
              id="login-email"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="ornek@universite.edu.tr"
              error={errors.email}
            />
            <Field
              label="Şifre"
              id="login-password"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              error={errors.password}
            />

            <button
              type="submit"
              disabled={loading}
              style={{
                width: "100%",
                padding: "12px",
                background: loading ? "#A5B4FC" : C.accent,
                color: "#fff",
                border: "none",
                borderRadius: 8,
                fontSize: 14,
                fontWeight: 600,
                cursor: loading ? "not-allowed" : "pointer",
                transition: "background-color 0.2s",
                fontFamily: "inherit",
                marginTop: 12,
              }}
              onMouseEnter={e => { if (!loading) e.currentTarget.style.background = C.accentH; }}
              onMouseLeave={e => { if (!loading) e.currentTarget.style.background = C.accent; }}
            >
              {loading ? "Giriş yapılıyor…" : "Giriş Yap"}
            </button>
          </form>
        </div>
      </div>
    </>
  );
}