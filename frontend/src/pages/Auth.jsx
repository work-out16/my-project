import { useState } from 'react';
import { Icon } from '../components/Icons';
import { Button, Field, PasswordInput } from '../components/ui';
import { useAuth } from '../context/Auth';
import { useConfig } from '../context/Config';
import { useToast } from '../context/Toast';
import { useTitle } from '../lib/hooks';
import { Link, Navigate, scrollHomeToTop, useNavigate, useSearchParams } from '../lib/router';

const safeNext = (next) => (next && next.startsWith('/') && !next.startsWith('//') ? next : '');

function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="auth-page">
      <div className="auth-aside">
        <Link to="/" aria-label="EtechStar IT Solutions - home" onClick={scrollHomeToTop}>
          <img src="/etechstar-logo.svg" alt="EtechStar IT Solutions" />
        </Link>
        <h2>Everything you need, delivered.</h2>
        <ul>
          <li><Icon name="check" size={18} /> Track every order from approval to delivery</li>
          <li><Icon name="check" size={18} /> Save favourites to your wishlist</li>
          <li><Icon name="check" size={18} /> Pay online with Chapa or on delivery</li>
        </ul>
      </div>
      <div className="auth-main">
        <div className="auth-card">
          <h1>{title}</h1>
          <p className="muted">{subtitle}</p>
          {children}
          <p className="auth-foot">{footer}</p>
        </div>
      </div>
    </div>
  );
}

export function Login() {
  useTitle('Sign in');
  const { user, login } = useAuth();
  const { config } = useConfig();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [form, setForm] = useState({ email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (user) return <Navigate to={next || (user.role === 'admin' ? '/admin' : '/')} />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const signedIn = await login(form.email, form.password);
      toast.success(`Welcome back, ${signedIn.name.split(' ')[0]}!`);
      navigate(next || (signedIn.role === 'admin' ? '/admin' : '/'), { replace: true });
    } catch (err) { setError(err.message); setBusy(false); }
  };

  return (
    <AuthShell title="Sign in" subtitle="Welcome back! Enter your details to continue." footer={<>New here? <Link to={`/register${next ? `?next=${encodeURIComponent(next)}` : ''}`}>Create an account</Link></>}>
      <form onSubmit={submit} noValidate>
        {error && <div className="alert alert-danger" role="alert"><Icon name="alert" size={18} /> {error}</div>}
        <Field label="Email" required><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} autoComplete="email" autoFocus required /></Field>
        <Field label="Password" required><PasswordInput value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required /></Field>
        <Button type="submit" block size="lg" loading={busy} disabled={!form.email || !form.password}>Sign in</Button>
      </form>
      {config.demo_mode && (
        <div className="demo-box">
          <strong>Demo customer</strong>
          <span>demo@etechstar.com / Demo@12345</span>
          <button type="button" className="link-btn" onClick={() => setForm({ email: 'demo@etechstar.com', password: 'Demo@12345' })}>Fill in</button>
        </div>
      )}
    </AuthShell>
  );
}

export function Register() {
  useTitle('Create account');
  const { user, register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={next || '/'} />;
  const set = (key) => (e) => { setForm({ ...form, [key]: e.target.value }); setErrors({ ...errors, [key]: undefined }); };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErrors({});
    try {
      await register(form);
      toast.success('Account created. Welcome to EtechStar!');
      navigate(next || '/', { replace: true });
    } catch (err) { setErrors(err.details || { form: err.message }); setBusy(false); }
  };

  return (
    <AuthShell title="Create your account" subtitle="It only takes a minute." footer={<>Already have an account? <Link to={`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`}>Sign in</Link></>}>
      <form onSubmit={submit} noValidate>
        {errors.form && <div className="alert alert-danger" role="alert"><Icon name="alert" size={18} /> {errors.form}</div>}
        <Field label="Full name" error={errors.name} required><input value={form.name} onChange={set('name')} autoComplete="name" autoFocus required /></Field>
        <Field label="Email" error={errors.email} required><input type="email" value={form.email} onChange={set('email')} autoComplete="email" required /></Field>
        <Field label="Phone (optional)" error={errors.phone}><input value={form.phone} onChange={set('phone')} autoComplete="tel" placeholder="+251 9…" /></Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters, with a letter and a number." required><PasswordInput autoComplete="new-password" value={form.password} onChange={set('password')} required /></Field>
        <Button type="submit" block size="lg" loading={busy}>Create account</Button>
      </form>
    </AuthShell>
  );
}
