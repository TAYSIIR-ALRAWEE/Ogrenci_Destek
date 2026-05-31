import { useState } from "react";

const C = {
  accent:  "#5B6AF0",
  error:   "#EF4444",
  success: "#10B981",
  border:  "#E5E7EB",
  text:    "#111827",
  textMid: "#6B7280",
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
        autoComplete="off"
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

export default function Register({ onGoLogin }) {
  const [name,     setName]     = useState("");
  const [email,    setEmail]    = useState("");
  const [password, setPassword] = useState("");
  const [confirm,  setConfirm]  = useState("");
  const [errors,   setErrors]   = useState({});
  const [apiError, setApiError] = useState("");
  const [success,  setSuccess]  = useState(false);
  const [loading,  setLoading]  = useState(false);

  function validate() {
    const e = {};
    if (!name.trim()) e.name = "İsim zorunludur.";
    if (!email.trim()) e.email = "E-posta adresi zorunludur.";
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) e.email = "Geçerli bir e-posta adresi girin.";
    if (!password) e.password = "Şifre zorunludur.";
    else if (password.length < 6) e.password = "Şifre en az 6 karakter olmalıdır.";
    if (password !== confirm) e.confirm = "Şifreler eşleşmiyor.";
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
      const res = await fetch("http://localhost:8000/api/v1/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setApiError(data.detail || "Kayıt sırasında bir hata oluştu.");
      } else {
        setSuccess(true);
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
        <div style={{
          width: "100%",
          maxWidth: 440,
          background: "rgba(255,255,255,0.97)",
          borderRadius: 20,
          padding: "44px 40px 36px",
          boxShadow: "0 32px 80px rgba(0,0,0,0.22), 0 0 0 1px rgba(255,255,255,0.4)",
          animation: "fadeSlideUp 0.3s ease",
        }}>
          {/* Brand */}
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
              Yeni Hesap Oluştur
            </h1>
            <p style={{ fontSize: 13, color: C.textMid, marginTop: 6 }}>
              Helpdesk Yönetim Paneli
            </p>
          </div>

          {/* Success banner */}
          {success && (
            <div style={{
              background: "#ECFDF5", border: "1px solid #A7F3D0", borderRadius: 9,
              padding: "12px 16px", marginBottom: 20,
              fontSize: 13, color: "#065F46", fontWeight: 500, textAlign: "center",
            }}>
              ✅ Hesabınız başarıyla oluşturuldu!{" "}
              <button onClick={onGoLogin} style={{ background: "none", border: "none", color: C.accent, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", fontSize: 13 }}>
                Giriş Yap →
              </button>
            </div>
          )}

          {/* API error */}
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

          {!success && (
            <form onSubmit={handleSubmit} noValidate>
              <Field
                label="Ad Soyad"
                id="reg-name"
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="Ahmet Yılmaz"
                error={errors.name}
              />
              <Field
                label="E-posta Adresi"
                id="reg-email"
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="ornek@universite.edu.tr"
                error={errors.email}
              />
              <Field
                label="Şifre"
                id="reg-password"
                type="password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="En az 6 karakter"
                error={errors.password}
              />
              <Field
                label="Şifre Tekrar"
                id="reg-confirm"
                type="password"
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                placeholder="••••••••"
                error={errors.confirm}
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
                {loading ? "Kaydediliyor…" : "Hesap Oluştur"}
              </button>
            </form>
          )}

          <p style={{ textAlign: "center", fontSize: 13, color: C.textMid, marginTop: 24 }}>
            Zaten hesabınız var mı?{" "}
            <button
              onClick={onGoLogin}
              style={{ background: "none", border: "none", color: C.accent, fontWeight: 600, cursor: "pointer", fontSize: 13, fontFamily: "inherit" }}
            >
              Giriş Yap
            </button>
          </p>
        </div>
      </div>
    </>
  );
}
