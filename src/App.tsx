import React from 'react';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { AdminProvider, useAdmin } from './context/AdminContext.tsx';
import { LoginPage, RegisterPage } from './pages/AuthPages.tsx';
import { DashboardPage } from './pages/app/DashboardPage.tsx';
import { PosPage } from './pages/app/PosPage.tsx';
import { SaleDetailPage, SalesListPage } from './pages/app/SalesPages.tsx';
import { ProductFormPage, ProductsListPage } from './pages/app/ProductsPages.tsx';
import { StockPage } from './pages/app/StockPage.tsx';
import { CustomerDetailPage, CustomersListPage } from './pages/app/CustomersPages.tsx';
import { SettingsPage } from './pages/app/SettingsPage.tsx';
import { CatalogPage, CatalogProductPage } from './pages/app/CatalogPage.tsx';
import { RemindersPage } from './pages/app/RemindersPage.tsx';
import { PublicCatalogPage } from './pages/PublicCatalogPage.tsx';
import { AdminLoginPage } from './pages/admin/AdminLoginPage.tsx';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage.tsx';
import { AdminTenantsPage } from './pages/admin/AdminTenantsPage.tsx';

function Splash() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F7F7F5] text-sm text-stone-600">
      Chargement...
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { session, loading } = useAuth();
  if (loading) return <Splash />;
  if (!session) return <Navigate to="/login" replace />;
  if (!session.shop) return <Navigate to="/register" replace />;
  return <>{children}</>;
}

function ProtectedAdminRoute({ children }: { children: React.ReactNode }) {
  const { admin, loading } = useAdmin();
  if (loading) return <Splash />;
  if (!admin) return <Navigate to="/admin/login" replace />;
  return <>{children}</>;
}

function RootRedirect() {
  const { session, loading } = useAuth();
  if (loading) return <Splash />;
  return <Navigate to={session?.shop ? '/app/dashboard' : '/login'} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<RootRedirect />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          <Route
            path="/app/dashboard"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/pos"
            element={
              <ProtectedRoute>
                <PosPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/sales"
            element={
              <ProtectedRoute>
                <SalesListPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/sales/:id"
            element={
              <ProtectedRoute>
                <SaleDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/products"
            element={
              <ProtectedRoute>
                <ProductsListPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/products/new"
            element={
              <ProtectedRoute>
                <ProductFormPage mode="new" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/products/:id"
            element={
              <ProtectedRoute>
                <ProductFormPage mode="edit" />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/stock"
            element={
              <ProtectedRoute>
                <StockPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/customers"
            element={
              <ProtectedRoute>
                <CustomersListPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/customers/:id"
            element={
              <ProtectedRoute>
                <CustomerDetailPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/catalog"
            element={
              <ProtectedRoute>
                <CatalogPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/catalog/:id"
            element={
              <ProtectedRoute>
                <CatalogProductPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/reminders"
            element={
              <ProtectedRoute>
                <RemindersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/settings"
            element={
              <ProtectedRoute>
                <SettingsPage />
              </ProtectedRoute>
            }
          />
          <Route path="/c/:slug" element={<PublicCatalogPage />} />

          <Route
            element={
              <AdminProvider>
                <Outlet />
              </AdminProvider>
            }
          >
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route
              path="/admin"
              element={
                <ProtectedAdminRoute>
                  <AdminDashboardPage />
                </ProtectedAdminRoute>
              }
            />
            <Route
              path="/admin/tenants"
              element={
                <ProtectedAdminRoute>
                  <AdminTenantsPage />
                </ProtectedAdminRoute>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
