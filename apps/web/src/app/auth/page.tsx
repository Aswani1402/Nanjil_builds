'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';

type UserRole = 'builder' | 'vendor';
type AuthMode = 'login' | 'register';

function AuthContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  // Initial state from query parameters if present
  const initialMode = searchParams.get('mode') === 'register' ? 'register' : 'login';
  const initialRoleParam = searchParams.get('role');
  const initialRole: UserRole = initialRoleParam === 'vendor' ? 'vendor' : 'builder';
  const nextParam = searchParams.get('next');
  const nextPath = nextParam && nextParam.startsWith('/') ? nextParam : '';
  const oauthErrorParam = searchParams.get('error');

  const [role, setRole] = useState<UserRole>(initialRole);
  const [mode, setMode] = useState<AuthMode>(initialMode);

  // Form inputs
  const [fullName, setFullName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [town, setTown] = useState('Nagercoil');
  const [pincode, setPincode] = useState('629001');
  const [address, setAddress] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Vendor OTP Verification state
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [demoOtp, setDemoOtp] = useState('');
  const [isOtpVerified, setIsOtpVerified] = useState(false);
  const [dpdpConsent, setDpdpConsent] = useState(false);

  // Status & feedback
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(
    oauthErrorParam ? `Google sign-in failed (${oauthErrorParam}). Please try again or sign in with email.` : null
  );
  const [isLoading, setIsLoading] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Live password criteria state
  const passwordCriteria = {
    length: password.length >= 8,
    uppercase: /[A-Z]/.test(password),
    lowercase: /[a-z]/.test(password),
    number: /[0-9]/.test(password),
    special: /[!@#$%^&*()_+\-=\[\]{}|;:,.<>?]/.test(password),
  };

  const isPasswordValid = Object.values(passwordCriteria).every(Boolean);

  const validate = () => {
    const errs: Record<string, string> = {};
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!email.trim()) {
      errs.email = 'Email address or username is required';
    } else if (mode === 'register' && !emailRegex.test(email.trim())) {
      errs.email = 'Please enter a valid email address';
    }

    if (!password) {
      errs.password = 'Password is required';
    } else if (mode === 'register' && password.length < 8) {
      errs.password = 'Password must be at least 8 characters';
    }

    if (mode === 'register') {
      if (!fullName.trim()) {
        errs.fullName = 'Full name is required';
      }
      if (role === 'vendor' && !businessName.trim()) {
        errs.businessName = 'Business / store name is required';
      }

      if (!confirmPassword) {
        errs.confirmPassword = 'Confirm your password';
      } else if (password !== confirmPassword) {
        errs.confirmPassword = 'Passwords do not match';
      }
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSendVendorOtp = async () => {
    const cleanedPhone = phone.trim().replace(/\D/g, '');
    if (!/^[6-9]\d{9}$/.test(cleanedPhone)) {
      setErrors((prev) => ({ ...prev, phone: 'Enter a valid 10-digit mobile number before requesting OTP' }));
      return;
    }
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy.phone;
      return copy;
    });
    try {
      const res = await fetch('/api/v1/auth/otp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleanedPhone }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || 'Could not send OTP');
      setOtpSent(true);
      setDemoOtp(data.demo_code || '');
      setSuccessMsg(
        data.demo
          ? `Demo OTP: ${data.demo_code}. Add FAST2SMS_API_KEY to send real SMS OTPs.`
          : `OTP sent to +91 ${cleanedPhone}.`
      );
    } catch (err: any) {
      setErrors((prev) => ({ ...prev, phone: err.message || 'Could not send OTP' }));
    }
  };

  const handleVerifyOtp = async () => {
    const cleanedPhone = phone.trim().replace(/\D/g, '');
    try {
      const res = await fetch('/api/v1/auth/otp/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleanedPhone, code: otpCode.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.verified) throw new Error(data.detail || 'Invalid verification code');
      setIsOtpVerified(true);
      setErrors((prev) => {
        const copy = { ...prev };
        delete copy.otp;
        return copy;
      });
      setSuccessMsg('Mobile number verified successfully!');
    } catch (err: any) {
      setErrors((prev) => ({ ...prev, otp: err.message || 'Invalid verification code' }));
    }
  };

  const handleGoogleOAuth = async () => {
    setApiError(null);
    try {
      const nextQuery = nextPath ? `&next=${encodeURIComponent(nextPath)}` : '';
      const res = await fetch(`/api/v1/auth/google/start?role=${role}${nextQuery}`);
      const data = await res.json().catch(() => ({}));
      if (data.configured && data.url) {
        window.location.href = data.url;
        return;
      }
      setApiError(
        data.message ||
          'Google sign-in is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in the deployment environment to enable it.'
      );
    } catch {
      setApiError('Could not start Google sign-in. Please use email and password below.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError(null);
    setSuccessMsg(null);

    if (!validate()) {
      return;
    }

    setIsLoading(true);

    try {
      if (mode === 'login') {
        const formData = new URLSearchParams();
        formData.append('username', email.trim());
        formData.append('password', password);

        const res = await fetch(getApiEndpoint('/auth/login'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: formData.toString(),
        });

        const contentType = res.headers.get('content-type') || '';
        let data: any = {};
        if (contentType.includes('application/json')) {
          data = await res.json();
        } else {
          const rawText = await res.text();
          if (!res.ok) {
            throw new Error(`Server returned error (${res.status}): ${rawText.slice(0, 120)}`);
          }
          data = { detail: rawText };
        }

        if (!res.ok) {
          throw new Error(data.detail || 'Login failed. Check your credentials.');
        }

        localStorage.setItem('nb_token', data.access_token);
        localStorage.setItem('nb_user', JSON.stringify(data));

        setSuccessMsg(`Login successful! Redirecting to ${role} portal...`);

        setTimeout(() => {
          if (nextPath) {
            router.push(nextPath);
          } else if (data.role === 'admin') {
            router.push('/portal/admin');
          } else if (data.org_type === 'vendor') {
            router.push('/portal/vendor');
          } else {
            router.push('/portal/builder');
          }
        }, 800);

      } else {
        const payload = {
          email: email.trim(),
          password: password,
          full_name: fullName.trim(),
          phone: phone ? phone.trim() : null,
          org_name: role === 'vendor' ? businessName.trim() : undefined,
          business_name: role === 'vendor' ? businessName.trim() : undefined,
          town: role === 'vendor' ? town.trim() : undefined,
          pincode: role === 'vendor' ? pincode.trim() : undefined,
          address: role === 'vendor' ? (address.trim() || undefined) : undefined,
          whatsapp_opt_in: role === 'vendor' ? dpdpConsent : false,
          org_type: role,
        };

        const res = await fetch(getApiEndpoint('/auth/register'), {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });

        const contentType = res.headers.get('content-type') || '';
        let data: any = {};
        if (contentType.includes('application/json')) {
          data = await res.json();
        } else {
          const rawText = await res.text();
          if (!res.ok) {
            throw new Error(`Server returned error (${res.status}): ${rawText.slice(0, 120)}`);
          }
          data = { detail: rawText };
        }

        if (!res.ok) {
          throw new Error(data.detail || 'Account registration failed.');
        }

        localStorage.setItem('nb_token', data.access_token);
        localStorage.setItem('nb_user', JSON.stringify(data));

        setSuccessMsg(`Account created successfully! Redirecting...`);

        setTimeout(() => {
          if (nextPath) {
            router.push(nextPath);
          } else if (role === 'vendor') {
            router.push('/portal/vendor');
          } else {
            router.push('/portal/builder');
          }
        }, 800);
      }
    } catch (err: any) {
      setApiError(err.message || 'An unexpected error occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-black font-sans selection:bg-[#FF5500] selection:text-black py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-xl mx-auto">
        {/* Brand Header */}
        <div className="text-center mb-8">
          <Link href="/" className="inline-block">
            <span className="text-3xl sm:text-4xl font-black uppercase tracking-tight bg-[#FF5500] text-black px-4 py-1 border-4 border-black shadow-[4px_4px_0px_#000]">
              NANJILBUILDS.IN
            </span>
          </Link>
          <p className="mt-3 text-xs sm:text-sm font-black uppercase tracking-wider text-black">
            B2B Construction Procurement & Materials Platform &bull; Kanyakumari
          </p>
        </div>

        {/* Neo-brutalist Main Card */}
        <div className="bg-white border-4 border-black shadow-[8px_8px_0px_#000] p-6 sm:p-10">
          
          {/* USER TYPE SELECTOR (Builder / Vendor only) */}
          <div className="mb-6">
            <label className="block text-xs font-black uppercase tracking-widest text-black mb-3">
              SELECT ACCOUNT TYPE
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setRole('builder');
                  setErrors({});
                  setApiError(null);
                }}
                className={`py-3 px-3 text-center font-black uppercase tracking-wide text-xs sm:text-sm border-3 border-black transition-all flex items-center justify-center gap-2 ${
                  role === 'builder'
                    ? 'bg-[#FF5500] text-black shadow-[4px_4px_0px_#000] -translate-y-1'
                    : 'bg-white text-black hover:bg-slate-100'
                }`}
              >
                <span>🏗️</span>
                <span>Builder / Buyer</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setRole('vendor');
                  setErrors({});
                  setApiError(null);
                }}
                className={`py-3 px-3 text-center font-black uppercase tracking-wide text-xs sm:text-sm border-3 border-black transition-all flex items-center justify-center gap-2 ${
                  role === 'vendor'
                    ? 'bg-[#00E5FF] text-black shadow-[4px_4px_0px_#000] -translate-y-1'
                    : 'bg-white text-black hover:bg-slate-100'
                }`}
              >
                <span>🚛</span>
                <span>Vendor / Supplier</span>
              </button>
            </div>
          </div>

          {/* MODE TOGGLE: SIGN IN / CREATE ACCOUNT */}
          <div className="flex border-3 border-black mb-6 bg-white shadow-[3px_3px_0px_#000]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrors({});
                setApiError(null);
              }}
              className={`flex-1 py-3 text-center font-black uppercase text-xs sm:text-sm tracking-wider transition-colors ${
                mode === 'login'
                  ? 'bg-black text-white'
                  : 'bg-white text-black hover:bg-[#FF5500]'
              }`}
            >
              Sign In
            </button>
            
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrors({});
                setApiError(null);
              }}
              className={`flex-1 py-3 text-center font-black uppercase text-xs sm:text-sm tracking-wider border-l-3 border-black transition-colors ${
                mode === 'register'
                  ? 'bg-black text-white'
                  : 'bg-white text-black hover:bg-[#FF5500]'
              }`}
            >
              Create Account
            </button>
          </div>

          {/* OFFICIAL GOOGLE OAUTH BUTTON */}
          <div className="mb-6">
            <button
              type="button"
              onClick={handleGoogleOAuth}
              className="w-full py-3 px-4 bg-white hover:bg-slate-50 text-black font-black text-xs sm:text-sm uppercase tracking-wider border-3 border-black shadow-[4px_4px_0px_#000] active:translate-x-1 active:translate-y-1 active:shadow-none transition flex items-center justify-center gap-3"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.66-5.17 3.66-9.17z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.34 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>
            <p className="mt-1.5 text-[11px] font-bold text-slate-500 text-center">
              Official Google OAuth consent flow &bull; Zero password collection
            </p>
          </div>

          <div className="flex items-center gap-3 my-6">
            <div className="flex-1 border-b-2 border-black"></div>
            <span className="text-xs font-black uppercase text-black bg-white px-2 border border-black">
              OR CONTINUE WITH EMAIL
            </span>
            <div className="flex-1 border-b-2 border-black"></div>
          </div>

          {/* STATUS NOTIFICATIONS */}
          {apiError && (
            <div className="mb-6 p-3 bg-rose-50 border-3 border-black shadow-[4px_4px_0px_#000] text-black font-black text-xs uppercase flex items-center gap-2">
              <span className="bg-[#FF5500] text-black px-2 py-0.5 border border-black">ERROR</span>
              <span>{apiError}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-6 p-3 bg-emerald-50 border-3 border-black shadow-[4px_4px_0px_#000] text-black font-black text-xs uppercase flex items-center gap-2">
              <span className="bg-[#00E676] text-black px-2 py-0.5 border border-black">SUCCESS</span>
              <span>{successMsg}</span>
            </div>
          )}

          {/* AUTHENTICATION FORM */}
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            {/* FULL NAME (Registration only) */}
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-black uppercase tracking-wider mb-1">
                  Full Name <span className="text-[#FF5500]">*</span>
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g. S. Arumugam"
                  className="w-full bg-white border-2 border-black p-2.5 font-bold text-black placeholder:text-black/40 focus:outline-none focus:ring-2 focus:ring-[#FF5500] shadow-[2px_2px_0px_#000]"
                />
                {errors.fullName && (
                  <p className="mt-1 text-xs font-black text-rose-700">⚠ {errors.fullName}</p>
                )}
              </div>
            )}

            {/* EMAIL ADDRESS */}
            <div>
              <label className="block text-xs font-black uppercase tracking-wider mb-1 text-black">
                Email Address or Username <span className="text-[#FF5500]">*</span>
              </label>
              <input
                type="text"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@domain.com"
                className="w-full bg-white text-black border-2 border-black p-3 font-bold placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[#FF5500] shadow-[2px_2px_0px_#000]"
              />
              {errors.email && (
                <p className="mt-1 text-xs font-black text-rose-700">⚠ {errors.email}</p>
              )}
            </div>

            {/* VENDOR BUSINESS PROFILE DETAILS & PHONE OTP */}
            {mode === 'register' && role === 'vendor' && (
              <div className="p-3 bg-slate-50 border-2 border-black space-y-3">
                <div>
                  <label className="block text-xs font-black uppercase tracking-wider mb-1 text-black">
                    Business / Store Name <span className="text-[#FF5500]">*</span>
                  </label>
                  <input
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="e.g. Kumari Cement & Steel Traders"
                    className="w-full bg-white text-black border-2 border-black p-2.5 font-bold shadow-[2px_2px_0px_#000] focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
                  />
                  {errors.businessName && <p className="mt-1 text-xs font-black text-rose-700">⚠ {errors.businessName}</p>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-black uppercase tracking-wider mb-1 text-black">
                      Town / City
                    </label>
                    <input
                      type="text"
                      value={town}
                      onChange={(e) => setTown(e.target.value)}
                      placeholder="Nagercoil"
                      className="w-full bg-white text-black border-2 border-black p-2 font-bold text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-black uppercase tracking-wider mb-1 text-black">
                      Pincode
                    </label>
                    <input
                      type="text"
                      value={pincode}
                      onChange={(e) => setPincode(e.target.value)}
                      placeholder="629001"
                      className="w-full bg-white text-black border-2 border-black p-2 font-bold text-xs"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-black uppercase tracking-wider mb-1 text-black">
                    Business Address
                  </label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Door No, Street, Area"
                    className="w-full bg-white text-black border-2 border-black p-2 font-bold text-xs"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dpdpConsent}
                    onChange={(e) => setDpdpConsent(e.target.checked)}
                    className="w-4 h-4 accent-[#FF5500]"
                  />
                  <span>Consent to WhatsApp RFQ notifications</span>
                </label>

                <label className="block text-xs font-black uppercase tracking-wider text-black">
                  Mobile Number (Vendor Verification)
                </label>
                <div className="flex gap-2">
                  <span className="p-2.5 bg-slate-200 border-2 border-black text-xs font-black text-black">+91</span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="98421XXXXX"
                    disabled={isOtpVerified}
                    className="flex-1 bg-white text-black border-2 border-black p-2.5 font-bold shadow-[2px_2px_0px_#000] focus:outline-none focus:ring-2 focus:ring-[#FF5500] disabled:bg-slate-100"
                  />
                  {!isOtpVerified && (
                    <button
                      type="button"
                      onClick={handleSendVendorOtp}
                      className="px-3 py-2 bg-[#FF5500] text-black font-black text-xs uppercase border-2 border-black shadow-[2px_2px_0px_#000] hover:translate-x-[1px] hover:translate-y-[1px] transition"
                    >
                      {otpSent ? 'Resend' : 'Send OTP'}
                    </button>
                  )}
                </div>
                {errors.phone && <p className="text-xs font-black text-rose-700">⚠ {errors.phone}</p>}

                {otpSent && !isOtpVerified && (
                  <div className="pt-2 border-t border-slate-300 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-black uppercase text-black">
                        Enter 6-Digit OTP
                      </label>
                      <span className="text-[10px] font-bold bg-amber-100 border border-black px-1.5 py-0.5 text-black">
                        {demoOtp ? `Demo Code: ${demoOtp}` : 'SMS OTP'}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={6}
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        placeholder="6-digit code"
                        className="w-32 bg-white text-black border-2 border-black p-2 font-mono font-bold text-center tracking-widest text-sm focus:outline-none focus:ring-2 focus:ring-[#FF5500]"
                      />
                      <button
                        type="button"
                        onClick={handleVerifyOtp}
                        className="px-4 py-2 bg-black text-white font-black text-xs uppercase border-2 border-black hover:bg-emerald-600 transition"
                      >
                        Verify OTP
                      </button>
                    </div>
                    {errors.otp && <p className="text-xs font-black text-rose-700">⚠ {errors.otp}</p>}
                  </div>
                )}

                {isOtpVerified && (
                  <div className="p-2 bg-emerald-50 border-2 border-emerald-600 text-emerald-800 text-xs font-black flex items-center gap-1.5">
                    <span>✓</span>
                    <span>Mobile number verified via OTP</span>
                  </div>
                )}
              </div>
            )}

            {/* DPDP Consent */}
            {mode === 'register' && (
              <div className="space-y-1">
                <div className="flex items-start gap-2 pt-2 border-t border-slate-300">
                  <input
                    type="checkbox"
                    id="dpdp"
                    checked={dpdpConsent}
                    onChange={(e) => setDpdpConsent(e.target.checked)}
                    className="mt-1 w-4 h-4 border-2 border-black accent-[#FF5500]"
                  />
                  <label htmlFor="dpdp" className="text-[11px] font-bold text-slate-700 leading-tight">
                    I consent under the Digital Personal Data Protection (DPDP) Act 2023 to receive procurement enquiries and quotation requests from builders in Kanyakumari District.
                  </label>
                </div>
                {errors.dpdp && <p className="text-xs font-black text-rose-700">⚠ {errors.dpdp}</p>}
              </div>
            )}

            {/* PASSWORD */}
            <div>
              <div className="flex justify-between items-center mb-1">
                <label className="block text-xs font-black uppercase tracking-wider">
                  Password <span className="text-[#FF5500]">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-xs font-black uppercase tracking-widest text-black hover:text-[#FF5500]"
                >
                  {showPassword ? '[HIDE]' : '[SHOW]'}
                </button>
              </div>
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter secure password"
                className="w-full bg-white border-2 border-black p-2.5 font-bold text-black placeholder:text-black/40 focus:outline-none focus:ring-2 focus:ring-[#FF5500] shadow-[2px_2px_0px_#000]"
              />
              {errors.password && (
                <p className="mt-1 text-xs font-black text-rose-700">⚠ {errors.password}</p>
              )}

              {/* PASSWORD GUIDELINE (Registration only) */}
              {mode === 'register' && (
                <p className="mt-1.5 text-[11px] font-bold text-slate-600">
                  Must be at least 4 characters.
                </p>
              )}
            </div>

            {/* CONFIRM PASSWORD (Registration only) */}
            {mode === 'register' && (
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-xs font-black uppercase tracking-wider">
                    Confirm Password <span className="text-[#FF5500]">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="text-xs font-black uppercase tracking-widest text-black hover:text-[#FF5500]"
                  >
                    {showConfirmPassword ? '[HIDE]' : '[SHOW]'}
                  </button>
                </div>
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat your password"
                  className="w-full bg-white border-2 border-black p-2.5 font-bold text-black placeholder:text-black/40 focus:outline-none focus:ring-2 focus:ring-[#FF5500] shadow-[2px_2px_0px_#000]"
                />
                {errors.confirmPassword && (
                  <p className="mt-1 text-xs font-black text-rose-700">⚠ {errors.confirmPassword}</p>
                )}
              </div>
            )}

            {/* SUBMIT BUTTON */}
            <button
              type="submit"
              disabled={isLoading}
              className={`w-full py-3.5 text-center font-black uppercase tracking-widest text-sm sm:text-base border-3 border-black transition-all ${
                isLoading
                  ? 'bg-black text-white cursor-wait'
                  : 'bg-[#FF5500] text-black shadow-[4px_4px_0px_#000] hover:translate-x-1 hover:translate-y-1 hover:shadow-[2px_2px_0px_#000] active:translate-x-1.5 active:translate-y-1.5 active:shadow-none'
              }`}
            >
              {isLoading
                ? 'Processing...'
                : mode === 'login'
                ? `Sign In as ${role.toUpperCase()}`
                : `Register ${role.toUpperCase()} Account`}
            </button>
          </form>

          {/* BOTTOM TOGGLE */}
          <div className="mt-6 pt-4 border-t-2 border-black text-center text-xs font-black uppercase">
            {mode === 'login' ? (
              <p>
                Don't have a {role} account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setErrors({});
                    setApiError(null);
                  }}
                  className="text-[#FF5500] underline hover:text-black ml-1"
                >
                  Create Account
                </button>
              </p>
            ) : (
              <p>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrors({});
                    setApiError(null);
                  }}
                  className="text-[#FF5500] underline hover:text-black ml-1"
                >
                  Sign In
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function getApiEndpoint(endpoint: string): string {
  const cleanPath = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const envUrl = process.env.NEXT_PUBLIC_API_URL;
  if (envUrl && /^https?:\/\//.test(envUrl) && !/localhost|127\.0\.0\.1/.test(envUrl)) {
    const base = envUrl.replace(/\/$/, '');
    const cleanBase = base.endsWith('/api/v1') ? base : `${base}/api/v1`;
    return `${cleanBase}${cleanPath}`;
  }
  return `/api/v1${cleanPath}`;
}

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-white flex items-center justify-center p-6">
          <div className="border-4 border-black p-6 bg-white shadow-[6px_6px_0px_#000] font-black uppercase tracking-wider">
            Loading Authentication...
          </div>
        </div>
      }
    >
      <AuthContent />
    </Suspense>
  );
}
