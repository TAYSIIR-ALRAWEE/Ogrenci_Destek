import React from "react";
import ReactDOM from "react-dom/client";
import { AuthProvider, useAuth } from "./AuthContext.jsx";
import App from "./App.jsx";
import Login from "./Login.jsx";
import VerifyEmail from "./VerifyEmail.jsx";

function Root() {
  const { user, ready } = useAuth();

  // Wait for localStorage hydration before rendering
  if (!ready) return null;

  if (window.location.pathname === "/verify-email") {
    return <VerifyEmail />;
  }

  if (!user) {
    return <Login />;
  }

  return <App />;
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <AuthProvider>
    <Root />
  </AuthProvider>
);
