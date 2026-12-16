import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { apiRequest, ApiError } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { loginSchema, registerSchema } from '../shared/validation.ts';
import type { AuthSession } from '../shared/types.ts';
import { Button, Card, Input } from '../components/ui/Primitives.tsx';

type RegisterFormValues = z.infer<typeof registerSchema>;
type LoginFormValues = z.infer<typeof loginSchema>;

function AuthHeader() {
  const { lang, setLang } = useAuth();
  return (
    <header className="border-b border-stone-200 bg-white px-6 py-4 flex items-center justify-between">
      <Link to="/login" className="text-lg font-bold tracking-tight text-[#0F5132]">
        TijaraDesk
      </Link>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setLang(lang === 'fr' ? 'ar' : 'fr')}
          className="text-xs font-medium text-stone-600 hover:text-stone-900 cursor-pointer"
        >
          {lang === 'fr' ? 'العربية' : 'Français'}
        </button>
        <Link to="/login" className="text-xs font-medium text-stone-700 hover:text-stone-900">
          {lang === 'ar' ? 'دخول' : 'Connexion'}
        </Link>
      </div>
    </header>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const { lang, setSessionWithToken } = useAuth();
  const isAr = lang === 'ar';
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      phone: '',
    },
  });

  const onSubmit = async (values: RegisterFormValues) => {
    setServerError(null);
    try {
      const res = await apiRequest<{ token: string; session: AuthSession }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setSessionWithToken(res.token, res.session);
      navigate('/app/dashboard');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Erreur lors de la création du compte.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F7F5]">
      <AuthHeader />
      <div className="mx-auto max-w-xl px-4 py-10">
        <Card className="p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold text-stone-900">
              {isAr ? 'إنشاء متجر جديد' : 'Créer votre compte'}
            </h1>
            <p className="text-sm text-stone-600">
              {isAr
                ? 'الكاشير، المخزون وكريدي الزبناء في مكان واحد.'
                : 'La caisse, le stock et le crédit de vos clients au même endroit.'}
            </p>
          </div>

          {serverError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label={isAr ? 'اسم المحل' : 'Nom du magasin'}
                placeholder="Darb Omar Distribution"
                error={errors.shopName?.message}
                {...register('shopName')}
              />
              <Input
                label={isAr ? 'اسم المالك' : 'Nom du propriétaire'}
                placeholder="Mohammed Alaoui"
                error={errors.ownerName?.message}
                {...register('ownerName')}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label={isAr ? 'رقم الهاتف' : 'Téléphone'}
                placeholder="0661234567"
                error={errors.phone?.message}
                {...register('phone')}
              />
              <Input
                label={isAr ? 'البريد الإلكتروني' : 'Email'}
                type="email"
                placeholder="contact@votremagasin.ma"
                error={errors.email?.message}
                {...register('email')}
              />
            </div>

            <Input
              label={isAr ? 'كلمة المرور' : 'Mot de passe (min. 8 caractères)'}
              type="password"
              error={errors.password?.message}
              {...register('password')}
            />

            <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
              {isSubmitting
                ? isAr
                  ? 'جاري الإنشاء...'
                  : 'Création en cours...'
                : isAr
                  ? 'إنشاء الحساب'
                  : 'Créer mon compte'}
            </Button>
          </form>

          <p className="text-center text-sm text-stone-600">
            {isAr ? 'لديك حساب بالفعل؟' : 'Déjà inscrit ?'}{' '}
            <Link to="/login" className="font-semibold text-[#0F5132] hover:underline">
              {isAr ? 'تسجيل الدخول' : 'Se connecter'}
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const { lang, setSessionWithToken } = useAuth();
  const isAr = lang === 'ar';
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const res = await apiRequest<{ token: string; session: AuthSession }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setSessionWithToken(res.token, res.session);
      navigate('/app/dashboard');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Échec de connexion.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F7F5]">
      <AuthHeader />
      <div className="mx-auto max-w-md px-4 py-14">
        <Card className="p-6 sm:p-8 space-y-6">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold text-stone-900">
              {isAr ? 'تسجيل الدخول' : 'Connexion'}
            </h1>
            <p className="text-sm text-stone-600">
              {isAr ? 'ادخل إلى كاشيرك ومخزونك.' : 'Accédez à votre caisse, stock et crédits clients.'}
            </p>
          </div>

          {serverError && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input
              label={isAr ? 'البريد الإلكتروني' : 'Email'}
              type="email"
              error={errors.email?.message}
              {...register('email')}
            />
            <Input
              label={isAr ? 'كلمة المرور' : 'Mot de passe'}
              type="password"
              error={errors.password?.message}
              {...register('password')}
            />

            <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
              {isSubmitting ? (isAr ? 'جاري الدخول...' : 'Connexion...') : isAr ? 'دخول' : 'Se connecter'}
            </Button>
          </form>

          <p className="text-center text-sm text-stone-600">
            {isAr ? 'جديد على TijaraDesk؟' : 'Nouveau sur TijaraDesk ?'}{' '}
            <Link to="/register" className="font-semibold text-[#0F5132] hover:underline">
              {isAr ? 'إنشاء حساب' : 'Créer un compte'}
            </Link>
          </p>
        </Card>
      </div>
    </div>
  );
}
