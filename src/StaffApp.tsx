import { lazy, Suspense } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import "./channel.css";
import "./catalogue.css";
import "./staff-ux.css";
import "./report.css";
import "./staff-pos-v4.css";
import "./staff-catalogue-v4.css";
import { runtimeConfig } from "@runtime-config";
import Layout from "./components/Layout";
import HomePage from "./pages/HomePage";
import OrderPage from "./pages/OrderPage";
import CartPage from "./pages/CartPage";
import QueuePage from "./pages/QueuePage";
import OrderDetailPage from "./pages/OrderDetailPage";
import CustomerRequestsPage from "./pages/CustomerRequestsPage";
import CustomerRequestDetailPage from "./pages/CustomerRequestDetailPage";
import { CartProvider, DataProvider } from "./store";

const ProductsPage = lazy(() => import("./pages/ProductsPage"));
const ReportsPage = lazy(() => import("./pages/ReportsPage"));
const ExpensesPage = lazy(() => import("./expenses/ExpensesPage"));
const DevToolsPage = lazy(() => import("./pages/DevToolsPage"));
const HistoryPage = lazy(() => import("./pages/HistoryPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));

export default function StaffApp() {
  return (
    <DataProvider>
      <CartProvider>
        <Layout>
          <Suspense
            fallback={
              <div className="page">
                <p className="notice">กำลังโหลดหน้า…</p>
              </div>
            }
          >
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/order" element={<OrderPage />} />
              <Route path="/cart" element={<CartPage />} />
              <Route path="/queue" element={<QueuePage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/orders/:id" element={<OrderDetailPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/expenses" element={<ExpensesPage />} />
              <Route path="/products" element={<ProductsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/dev" element={<DevToolsPage />} />
              {runtimeConfig.customerQrEnabled && (
                <Route
                  path="/customer-requests"
                  element={<CustomerRequestsPage />}
                />
              )}
              {runtimeConfig.customerQrEnabled && (
                <Route
                  path="/customer-requests/:id"
                  element={<CustomerRequestDetailPage />}
                />
              )}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </Layout>
      </CartProvider>
    </DataProvider>
  );
}
