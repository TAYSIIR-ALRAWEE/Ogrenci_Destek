import { useEffect, useState, useRef } from "react";
import axios from "axios";

const C = {
  accent:  "#5B6AF0",
  success: "#10B981",
  error:   "#EF4444",
  text:    "#111827",
  textMid: "#6B7280",
};

const BACKEND_URL = "http://localhost:8000";

export default function VerifyEmail() {
  const [status, setStatus] = useState("loading"); // "loading" | "success" | "error"
  const [message, setMessage] = useState("");
  const hasFetched = useRef(false);

  useEffect(() => {
    // Guard against React Strict Mode double-invocation
    if (hasFetched.current) return;
    hasFetched.current = true;

    const verifyToken = async () => {
      const searchParams = new URLSearchParams(window.location.search);
      const token = searchParams.get("token");

      if (!token) {
        setStatus("error");
        setMessage("Doğrulama bağlantısı eksik veya geçersiz.");
        return;
      }

      try {
        const response = await axios.get(
          `${BACKEND_URL}/api/v1/auth/verify-email?token=${token}`
        );
        // Both "verified now" and "already verified" return 200 — treat both as success
        setStatus("success");
        setMessage(response.data.message || "E-posta adresiniz başarıyla doğrulandı!");
      } catch (error) {
        setStatus("error");
        setMessage(
          error.response?.data?.detail ||
          "Doğrulama işlemi başarısız oldu. Lütfen bağlantınızı kontrol edin."
        );
      }
    };

    verifyToken();
  }, []);

  const handleGoToLogin = () => {
    window.location.href = "/";
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap');
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: 'DM Sans', sans-serif; }
        @keyframes spinner {
          to { transform: rotate(360deg); }
        }
        @keyframes scaleIn {
          from { transform: scale(0.9); opacity: 0; }
          to { transform: scale(1); opacity: 1; }
        }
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
          background: "#ffffff",
          borderRadius: 24,
          padding: "48px 40px",
          boxShadow: "0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04)",
          textAlign: "center",
          animation: "scaleIn 0.3s cubic-bezier(0.16, 1, 0.3, 1)",
        }}>
          {/* Top Brand Logo */}
          <div style={{
            width: 52, height: 52, borderRadius: 14,
            background: "linear-gradient(135deg, #5B6AF0, #764BA2)",
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            fontSize: 24, marginBottom: 28,
          }}>
            🎓
          </div>

          {/* Loading View */}
          {status === "loading" && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
              <div style={{
                width: 48,
                height: 48,
                border: "4px solid #F3F4F6",
                borderTop: `4px solid ${C.accent}`,
                borderRadius: "50%",
                animation: "spinner 0.8s linear infinite",
              }} />
              <h2 style={{ fontSize: 18, fontWeight: 700, color: C.text }}>
                Doğrulanıyor...
              </h2>
              <p style={{ fontSize: 14, color: C.textMid, lineHeight: 1.5 }}>
                E-posta adresiniz doğrulanırken lütfen sayfayı kapatmayın.
              </p>
            </div>
          )}

          {/* Success View */}
          {status === "success" && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
              <div style={{
                width: 64,
                height: 64,
                borderRadius: "50%",
                background: "#ECFDF5",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 32,
                color: C.success,
              }}>
                ✓
              </div>
              <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text }}>
                E-posta Doğrulandı!
              </h2>
              <p style={{ fontSize: 14, color: C.textMid, lineHeight: 1.5 }}>
                {message}
              </p>
              <button
                onClick={handleGoToLogin}
                style={{
                  width: "100%",
                  padding: "12px 24px",
                  background: `linear-gradient(135deg, ${C.accent}, #764BA2)`,
                  color: "#ffffff",
                  border: "none",
                  borderRadius: 12,
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: "pointer",
                  marginTop: 8,
                  transition: "opacity 0.2s",
                }}
                onMouseEnter={e => e.currentTarget.style.opacity = 0.9}
                onMouseLeave={e => e.currentTarget.style.opacity = 1}
              >
                Giriş Ekranına Git
              </button>
            </div>
          )}

          {/* Error View */}
          {status === "error" && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 20 }}>
              <div style={{
                width: 64,
                height: 64,
                borderRadius: "50%",
                background: "#FEF2F2",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 32,
                color: C.error,
              }}>
                ✕
              </div>
              <h2 style={{ fontSize: 20, fontWeight: 700, color: C.text }}>
                Doğrulama Başarısız!
              </h2>
              <p style={{ fontSize: 14, color: C.error, lineHeight: 1.5, fontWeight: 500 }}>
                {message}
              </p>
              <button
                onClick={handleGoToLogin}
                style={{
                  width: "100%",
                  padding: "12px 24px",
                  background: "#F3F4F6",
                  color: C.text,
                  border: "1px solid #E5E7EB",
                  borderRadius: 12,
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: "pointer",
                  marginTop: 8,
                  transition: "background 0.2s",
                }}
                onMouseEnter={e => e.currentTarget.style.background = "#E5E7EB"}
                onMouseLeave={e => e.currentTarget.style.background = "#F3F4F6"}
              >
                Giriş Ekranına Git
              </button>
            </div>
          )}

        </div>
      </div>
    </>
  );
}
