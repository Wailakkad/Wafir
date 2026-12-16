import React, { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ShieldCheck } from 'lucide-react';
import { ApiError } from '../../lib/api.ts';
import { useAdmin } from '../../context/AdminContext.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useT } from '../../lib/i18n.ts';
import { loginSchema } from '../../shared/validation.ts';
import { Button, Card, Input } from '../../components/ui/Primitives.tsx';

type AdminLoginFormValues = z.infer<typeof loginSchema>;

export function AdminLoginPage() {
  const navigate = useNavigate();
  const { admin, loading, login } = useAdmin();
  const { lang, setLang } = useAuth();
  const t = useT(lang);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AdminLoginFormValues>({ resolver: zodResolver(loginSchema) });

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F7F5] text-sm text-stone-600">
        {t.admin.common.loading}
      </div>
    );
  }
  if (admin) return <Navigate to="/admin" replace />;

  const onSubmit = async (values: AdminLoginFormValues) => {
    setServerError(null);
    try {
      await login(values.email, values.password);
      navigate('/admin', { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : t.admin.common.error);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F7F5]">
      <header className="border-b border-stone-200 bg-white px-6 py-4 flex items-center justify-between">
        <span className="text-lg font-bold tracking-tight text-[#0F5132]">{t.admin.brand}</span>
        <button
          type="button"
          onClick={() => setLang(lang === 'fr' ? 'ar' : 'fr')}
          className="text-xs font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
        >
          {lang === 'fr' ? 'العربية' : 'Français'}
        </button>
      </header>

      <div className="mx-auto max-w-md px-4 py-14">
        <Card className="p-6 sm:p-8 space-y-6">
          <div className="space-y-2">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[#0F5132]/10">
              <ShieldCheck className="h-5 w-5 text-[#0F5132]" />
            </span>
            <h1 className="text-2xl font-bold text-stone-900">{t.admin.login.title}</h1>
            <p className="text-sm text-stone-600">{t.admin.login.subtitle}</p>
          </div>

          {serverError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input
              label={t.admin.login.email}
              type="email"
              autoComplete="username"
              error={errors.email?.message}
              {...register('email')}
            />
            <Input
              label={t.admin.login.password}
              type="password"
              autoComplete="current-password"
              error={errors.password?.message}
              {...register('password')}
            />

            <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
              {isSubmitting ? t.admin.login.signing : t.admin.login.submit}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
