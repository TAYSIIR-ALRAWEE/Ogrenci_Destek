import React from "react";

export default function UserAvatar({ user, size = 32, style = {} }) {
  if (!user) return null;

  const name = user.name || user.display_name || "User";
  const initial = name.charAt(0).toUpperCase();

  let avatarUrl = user.avatar_url;
  if (avatarUrl && !avatarUrl.startsWith("http")) {
    avatarUrl = `http://localhost:8000${avatarUrl}`;
  }

  const containerStyle = {
    width: size,
    height: size,
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: Math.max(11, Math.floor(size * 0.4)),
    fontWeight: 700,
    color: "#fff",
    userSelect: "none",
    overflow: "hidden",
    background: "linear-gradient(135deg, #5B6AF0, #764BA2)",
    boxShadow: "0 2px 8px rgba(91, 106, 240, 0.15)",
    flexShrink: 0,
    ...style,
  };

  if (user.avatar_url) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          objectFit: "cover",
          flexShrink: 0,
          border: "2px solid rgba(255,255,255,0.8)",
          boxShadow: "0 2px 8px rgba(0, 0, 0, 0.1)",
          ...style,
        }}
        onError={(e) => {
          // If image fails, revert to showing the initial
          e.currentTarget.style.display = "none";
          // Create fallback element by loading class or setting parent style
          const parent = e.currentTarget.parentElement;
          if (parent) {
            parent.style.background = "linear-gradient(135deg, #5B6AF0, #764BA2)";
            const span = document.createElement("span");
            span.innerText = initial;
            span.style.color = "#fff";
            span.style.fontWeight = "700";
            span.style.fontSize = `${Math.max(11, Math.floor(size * 0.4))}px`;
            parent.appendChild(span);
          }
        }}
      />
    );
  }

  return (
    <div style={containerStyle}>
      {initial}
    </div>
  );
}
