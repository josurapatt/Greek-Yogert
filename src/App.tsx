import { lazy, Suspense } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./store";
import { runtimeConfig } from "@runtime-config";
import LoginPage from "./pages/LoginPage";
import CustomerUnavailablePage from "./pages/CustomerUnavailablePage";
import {
  shouldShowCustomerUnavailable,
  shouldUseCustomerOrdering,
} from "./routes";

const CustomerOrderingApp = lazy(() => import("./CustomerOrderingApp"));
const StaffApp = lazy(() => import("./StaffApp"));

export default function App() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading)
    return (
      <div className="splash">
        <div className="brand-mark">G&amp;M</div>
        <p>กำลังโหลดร้าน…</p>
      </div>
    );
  if (
    shouldUseCustomerOrdering(
      location.pathname,
      runtimeConfig.customerQrEnabled,
      user,
    )
  )
    return (
      <Suspense
        fallback={
          <div className="splash">
            <div className="brand-mark">G&amp;M</div>
            <p>กำลังโหลดร้าน…</p>
          </div>
        }
      >
        <CustomerOrderingApp />
      </Suspense>
    );
  if (
    shouldShowCustomerUnavailable(
      location.pathname,
      runtimeConfig.customerQrEnabled,
      user,
    )
  )
    return <CustomerUnavailablePage />;
  if (!user || user.isAnonymous)
    return (
      <Routes>
        <Route path="*" element={<LoginPage />} />
      </Routes>
    );
  return (
    <Suspense
      fallback={
        <div className="splash">
          <div className="brand-mark">G&amp;M</div>
          <p>กำลังโหลดร้าน…</p>
        </div>
      }
    >
      <StaffApp />
    </Suspense>
  );
}
