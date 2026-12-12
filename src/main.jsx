import React from "react";
import { createRoot } from "react-dom/client";
import AuthGate from "./AuthGate.jsx";
import PublicPaymentPage from "./PublicPaymentPage.jsx";
import "./styles.css";

const params = new URLSearchParams(window.location.search);
const isPublicPayment = window.location.pathname.startsWith("/pay/") || params.has("reference") || params.has("trxref");
createRoot(document.getElementById("root")).render(
  <React.StrictMode>{isPublicPayment ? <PublicPaymentPage /> : <AuthGate />}</React.StrictMode>
);
