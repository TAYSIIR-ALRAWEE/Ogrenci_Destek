import { useState } from "react";
import { useAuth } from "./AuthContext";

const C = {
  accent:  "#5B6AF0",
  accentH: "#4A58D4",
  error:   "#EF4444",
  border:  "#E5E7EB",
  text:    "#111827",
  textMid: "#6B7280",
  bg:      "#F3F4F6",
};

function Field({ label, id, type = "text", value, onChange, placeholder, error }) {
  return (
    <div style={{ marginBottom: 18 }}>
      <label htmlFor={id} style={{ display: "block", fontSize: 13, fontWeight: 600, color: C.text, marginBottom: 6 }}>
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
          padding: "10px 14px",
          border: `1.5px solid ${error ? C.error : C.border}`,
          borderRadius: 9,
          fontSize: 14,
          color: C.text,
          background: "#fff",
          outline: "none",
          transition: "border-color 0.15s",
          fontFamily: "inherit",
          boxSizing: "border-box",
        }}
        onFocus={e => (e.target.style.borderColor = error ? C.error : C.accent)}
        onBlur={e => (e.target.style.borderColor = error ? C.error : C.border)}
      />
      {error && <p style={{ fontSize: 12, color: C.error, marginTop: 5, margin: "5px 0 0" }}>{error}</p>}
    </div>
  );
}

export default function Login() {
  const { login } = useAuth();
  const [email,    setEmail]    = useState("");
  const [password, setPassword] = useState("");
  const [errors,   setErrors]   = useState({});
  const [apiError, setApiError] = useState("");
  const [loading,  setLoading]  = useState(false);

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
        body { font-family: 'DM Sans', sans-serif; }
        @keyframes fadeSlideUp { from{opacity:0;transform:translateY(18px)} to{opacity:1;transform:translateY(0)} }
      `}</style>

      <div style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "linear-gradient(135deg, #667EEA 0%, #764BA2 100%)",
        padding: 20,
      }}>
        {/* Glassmorphism card */}
        <div style={{
          width: "100%",
          maxWidth: 420,
          background: "rgba(255,255,255,0.97)",
          borderRadius: 20,
          padding: "44px 40px 36px",
          boxShadow: "0 32px 80px rgba(0,0,0,0.22), 0 0 0 1px rgba(255,255,255,0.4)",
          animation: "fadeSlideUp 0.3s ease",
        }}>
          {/* Logo / Brand */}
          <div style={{ textAlign: "center", marginBottom: 32 }}>
            <div style={{
              width: 52, height: 52, borderRadius: 14,
              background: "linear-gradient(135deg, #5B6AF0, #764BA2)",
              display: "inline-flex", alignItems: "center", justifyContent: "center",
              fontSize: 24, marginBottom: 14,
            }}>
              🎓
            </div>
            <h1 style={{ fontSize: 22, fontWeight: 700, color: C.text, letterSpacing: "-0.02em" }}>
              Helpdesk Yönetim Paneli
            </h1>
            <p style={{ fontSize: 13, color: C.textMid, marginTop: 6 }}>
              Hesabınıza giriş yapın
            </p>
          </div>

          {/* API error banner */}
          {apiError && (
            <div style={{
              background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 9,
              padding: "10px 14px", marginBottom: 20,
              fontSize: 13, color: C.error, fontWeight: 500,
              display: "flex", alignItems: "center", gap: 8,
            }}>
              ⚠️ {apiError}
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
                background: loading ? "#A5B4FC" : `linear-gradient(135deg, ${C.accent}, #764BA2)`,
                color: "#fff",
                border: "none",
                borderRadius: 10,
                fontSize: 15,
                fontWeight: 700,
                cursor: loading ? "not-allowed" : "pointer",
                transition: "all 0.2s",
                fontFamily: "inherit",
                marginTop: 4,
                boxShadow: loading ? "none" : "0 4px 14px rgba(91,106,240,0.4)",
              }}
              onMouseEnter={e => { if (!loading) e.currentTarget.style.transform = "translateY(-1px)"; }}
              onMouseLeave={e => { e.currentTarget.style.transform = "translateY(0)"; }}
            >
              {loading ? "Giriş yapılıyor…" : "Giriş Yap"}
            </button>
          </form>
        </div>
      </div>
    </>
  );
}
