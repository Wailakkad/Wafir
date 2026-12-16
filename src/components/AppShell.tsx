import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell,
  Boxes,
  CreditCard,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Menu,
  Package,
  Settings,
  ShoppingCart,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useT } from '../lib/i18n.ts';
import { cn } from '../lib/utils.ts';

export function AppShell({
  title,
  children,
  actions,
}: {
  title: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  const { session, lang, setLang, logout, isOnline } = useAuth();
  const t = useT(lang);
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems = [
    { to: '/app/dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { to: '/app/pos', label: t.nav.pos, icon: ShoppingCart },
    { to: '/app/sales', label: t.nav.sales, icon: CreditCard },
    { to: '/app/products', label: t.nav.products, icon: Package },
    { to: '/app/catalog', label: t.nav.catalog, icon: LayoutGrid },
    { to: '/app/stock', label: t.nav.stock, icon: Boxes },
    { to: '/app/customers', label: t.nav.customers, icon: Users },
    { to: '/app/reminders', label: t.nav.reminders, icon: Bell },
    { to: '/app/settings', label: t.nav.settings, icon: Settings },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white border-e border-stone-200">
      <div className="min-h-0 overflow-y-auto">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <Link to="/app/dashboard" className="text-lg font-bold tracking-tight text-[#0F5132] whitespace-nowrap">
            {t.brand}
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
            aria-label="Close menu"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {session?.shop && (
          <div className="border-b border-stone-100 px-5 py-3">
            <div className="text-sm font-semibold text-stone-900 truncate">{session.shop.shop_name}</div>
            <div className="mt-0.5 text-xs text-stone-500 truncate">{session.shop.owner_name}</div>
          </div>
        )}

        <nav className="space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.to || location.pathname.startsWith(item.to + '/');
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap',
                  active
                    ? 'bg-[#0F5132] text-white'
                    : 'text-stone-700 hover:bg-stone-100 hover:text-stone-900'
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-stone-200 p-3 space-y-2">
        <div className="px-2 py-1 text-xs text-stone-500">
          <div className="font-medium text-stone-800 truncate">{session?.user.full_name}</div>
          <div>{t.common.owner}</div>
        </div>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-100 hover:text-red-700 cursor-pointer"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>{t.nav.logout}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F7F7F5] text-stone-900 flex flex-col">
      {!isOnline && (
        <div className="no-print flex items-center justify-center gap-2 bg-amber-100 border-b border-amber-300 px-4 py-2 text-xs font-medium text-amber-900">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          {t.common.offlineNotice}
        </div>
      )}
      <div className="flex flex-1">
        {/* Desktop Sidebar */}
        <aside className="no-print hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
          {sidebarContent}
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="no-print fixed inset-0 z-50 flex lg:hidden">
            <div className="fixed inset-0 bg-stone-950/40" onClick={() => setMobileOpen(false)} />
            <div className="relative z-10 w-72 max-w-[85vw] h-full">{sidebarContent}</div>
          </div>
        )}

        {/* Main Content Area */}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="no-print sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-stone-200 bg-white px-4 lg:px-8 py-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                className="lg:hidden rounded-lg border border-stone-200 p-2 text-stone-700 hover:bg-stone-50 cursor-pointer"
                aria-label="Open menu"
              >
                <Menu className="h-5 w-5" />
              </button>
              <h1 className="text-base lg:text-lg font-bold text-stone-900 truncate">{title}</h1>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div className="inline-flex items-center rounded-lg bg-stone-100 p-1">
                <button
                  type="button"
                  onClick={() => setLang('fr')}
                  className={cn(
                    'px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer',
                    lang === 'fr' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:text-stone-900'
                  )}
                >
                  FR
                </button>
                <button
                  type="button"
                  onClick={() => setLang('ar')}
                  className={cn(
                    'px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer',
                    lang === 'ar' ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:text-stone-900'
                  )}
                >
                  العربية
                </button>
              </div>
              {actions}
            </div>
          </header>

          <main className="flex-1 p-4 lg:p-8 max-w-[1400px] w-full mx-auto">{children}</main>
        </div>
      </div>
    </div>
  );
}
