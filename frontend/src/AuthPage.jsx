import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Brain,
  CalendarDays,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  LoaderCircle,
  MessageSquare,
  Sparkles,
  Users,
} from 'lucide-react';
import './auth.css';
import { readJson } from './http.js';

export function HiveMark({ size = 22 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path
        d="M12 2.5 20.2 7.25v9.5L12 21.5 3.8 16.75v-9.5Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3.2" fill="#c2df8e" />
    </svg>
  );
}

// Original illustration: the HiveMind core connected to the things it remembers.
function HiveIllustration() {
  const bubbles = [
    ['b-meet', CalendarDays, 'Meetings'],
    ['b-notes', MessageSquare, 'Notes'],
    ['b-promise', CheckCircle2, 'Promises'],
    ['b-people', Users, 'People'],
    ['b-memory', Brain, 'Memory'],
  ];
  return (
    <div className="auth-art" aria-hidden="true">
      <svg className="auth-leaves" viewBox="0 0 400 400" preserveAspectRatio="none">
        <path d="M330 -10c40 60 30 120-10 150 10-60-10-100-40-130z" />
        <path d="M400 40c-20 70-70 100-120 90 40-30 70-60 120-90z" />
        <path d="M-10 330c70-20 120 10 140 60-50-20-90-30-140-60z" />
        <path d="M40 410c0-60 30-100 80-110-20 40-40 70-80 110z" />
      </svg>
      <svg className="auth-links" viewBox="0 0 400 400">
        <path d="M200 200 95 118M200 200 305 112M200 200 322 255M200 200 110 285M200 200 218 330" />
      </svg>
      <div className="auth-core">
        <span className="auth-core-ring" />
        <HiveMark size={54} />
      </div>
      {bubbles.map(([cls, Icon, label]) => (
        <span key={cls} className={`auth-bubble ${cls}`}>
          <Icon size={24} />
          <small>{label}</small>
        </span>
      ))}
      <Sparkles className="auth-spark s1" size={20} />
      <Sparkles className="auth-spark s2" size={14} />
      <div className="auth-art-copy">
        <strong>Walk in prepared.</strong>
        <span>Every conversation, promise and preference, remembered.</span>
      </div>
    </div>
  );
}

function PasswordField({ id, label, value, onChange, autoComplete, extra }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="auth-field">
      <div className="auth-label-row">
        <label htmlFor={id}>{label}</label>
        {extra}
      </div>
      <div className="auth-input-wrap">
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          placeholder={label === 'Confirm password' ? 'Re-enter password' : 'Enter password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          required
        />
        <button
          type="button"
          className="auth-eye"
          aria-label={visible ? 'Hide password' : 'Show password'}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </div>
  );
}

const passwordProblem = (p) =>
  p.length < 8
    ? 'Use at least 8 characters.'
    : !/[A-Za-z]/.test(p)
      ? 'Include at least one letter.'
      : !/[0-9]/.test(p)
        ? 'Include at least one number.'
        : '';

export function AuthPage({ onAuthenticated, notice }) {
  const [mode, setMode] = useState('signin');
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState(notice || '');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const first = useRef();
  const register = mode === 'register';
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  useEffect(() => {
    first.current?.focus();
  }, [mode]);

  function switchMode(next) {
    setMode(next);
    setError('');
    setInfo('');
    setForm((f) => ({ ...f, password: '', confirm: '' }));
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    if (register) {
      const problem = passwordProblem(form.password);
      if (problem) return setError(problem);
      if (form.password !== form.confirm) return setError('The passwords do not match.');
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/auth/${register ? 'register' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(register ? { name: form.name } : {}),
          email: form.email,
          password: form.password,
          remember,
        }),
      });
      const data = await readJson(res);
      if (!res.ok) throw new Error((data.error || 'Something went wrong').replace(/^\w+: /, ''));
      onAuthenticated(data.user);
    } catch (err) {
      setError(
        err instanceof TypeError
          ? 'Cannot reach the HiveMind server. Check your internet connection and try again.'
          : err.message,
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <section className="auth-form-side">
          <div className="auth-brand">
            <span className="brand-mark">
              <HiveMark />
            </span>
            <span>
              HiveMind<span className="brand-period">.</span>
            </span>
          </div>
          <form className="auth-form" onSubmit={submit} noValidate>
            <span className="auth-eyebrow">{register ? 'GET STARTED' : 'WELCOME BACK'}</span>
            <h1>{register ? 'Create your account' : 'Sign in to your account'}</h1>
            <p className="auth-sub">
              {register
                ? 'Your meeting memory, ready in seconds.'
                : 'Pick up exactly where you left off.'}
            </p>

            {error && (
              <div role="alert" className="auth-alert">
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}
            {info && (
              <div role="status" className="auth-alert info">
                <Info size={16} />
                <span>{info}</span>
              </div>
            )}

            {register && (
              <div className="auth-field">
                <label htmlFor="auth-name">Full name</label>
                <input
                  ref={first}
                  id="auth-name"
                  placeholder="Enter your name"
                  value={form.name}
                  onChange={(e) => set('name')(e.target.value)}
                  autoComplete="name"
                  required
                />
              </div>
            )}
            <div className="auth-field">
              <label htmlFor="auth-email">Email</label>
              <input
                ref={register ? undefined : first}
                id="auth-email"
                type="email"
                placeholder="Enter email"
                value={form.email}
                onChange={(e) => set('email')(e.target.value)}
                autoComplete="email"
                required
              />
            </div>
            <PasswordField
              id="auth-password"
              label="Password"
              value={form.password}
              onChange={set('password')}
              autoComplete={register ? 'new-password' : 'current-password'}
              extra={
                !register && (
                  <button
                    type="button"
                    className="auth-link"
                    onClick={() =>
                      setInfo(
                        'Password reset by email is not available in this version yet. Create a new account, or ask the workspace owner for help.',
                      )
                    }
                  >
                    Forgot password?
                  </button>
                )
              }
            />
            {register && (
              <>
                <p className="auth-hint">At least 8 characters, with a letter and a number.</p>
                <PasswordField
                  id="auth-confirm"
                  label="Confirm password"
                  value={form.confirm}
                  onChange={set('confirm')}
                  autoComplete="new-password"
                />
              </>
            )}
            <label className="auth-check">
              <input
                type="checkbox"
                checked={remember}
                onChange={(e) => setRemember(e.target.checked)}
              />
              <span>Remember me</span>
            </label>
            <button className="auth-submit" disabled={busy}>
              {busy ? (
                <LoaderCircle className="spin" size={18} />
              ) : (
                <>
                  {register ? 'Create account' : 'Sign in'} <ArrowRight size={17} />
                </>
              )}
            </button>
            <p className="auth-switch">
              {register ? 'Already have an account?' : 'Not registered yet?'}{' '}
              <button
                type="button"
                className="auth-link"
                onClick={() => switchMode(register ? 'signin' : 'register')}
              >
                {register ? 'Sign in' : 'Create an account'}
              </button>
            </p>
          </form>
          <p className="auth-foot">Built for HackwithHyderabad 4.0 · Memory by Hindsight</p>
        </section>
        <section className="auth-art-side">
          <HiveIllustration />
        </section>
      </div>
    </div>
  );
}
