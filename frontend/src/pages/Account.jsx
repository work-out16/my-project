import { useRef, useState } from 'react';
import { Icon } from '../components/Icons';
import { Avatar, Button, Field, PasswordInput } from '../components/ui';
import { useAuth } from '../context/Auth';
import { useToast } from '../context/Toast';
import { api } from '../lib/api';
import { formatDate } from '../lib/format';
import { useTitle } from '../lib/hooks';
import { Link, useNavigate } from '../lib/router';

export default function Account() {
  useTitle('My account');
  const { user, updateProfile, updateAvatar, removeAvatar, logout } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [profile, setProfile] = useState({ name: user.name, phone: user.phone || '' });
  const [profileErrors, setProfileErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [pw, setPw] = useState({ current_password: '', new_password: '' });
  const [pwErrors, setPwErrors] = useState({});
  const [changing, setChanging] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileRef = useRef(null);

  const pickPhoto = () => fileRef.current?.click();

  const onPhotoChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpe?g|gif|webp)$/i.test(file.type)) {
      toast.error('Choose a PNG, JPEG, GIF or WebP image');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Profile photos must be 5 MB or smaller');
      return;
    }
    setPhotoBusy(true);
    try { await updateAvatar(file); toast.success('Profile photo updated'); }
    catch (error) { toast.error(error.message); }
    setPhotoBusy(false);
  };

  const deletePhoto = async () => {
    setPhotoBusy(true);
    try { await removeAvatar(); toast.success('Profile photo removed'); }
    catch (error) { toast.error(error.message); }
    setPhotoBusy(false);
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true); setProfileErrors({});
    try { await updateProfile(profile); toast.success('Profile updated'); }
    catch (error) { setProfileErrors(error.details || {}); toast.error(error.message); }
    setSaving(false);
  };

  const changePassword = async (e) => {
    e.preventDefault();
    setChanging(true); setPwErrors({});
    try {
      await api.put('/auth/password', pw);
      toast.success('Password changed');
      setPw({ current_password: '', new_password: '' });
    } catch (error) { setPwErrors(error.details || {}); toast.error(error.message); }
    setChanging(false);
  };

  return (
    <div className="container page">
      <h1 className="page-title">My account</h1>
      <div className="account-layout">
        <aside className="card account-card">
          <div className="profile-photo-block">
            <span className="profile-photo-wrap">
              <Avatar user={user} size="xl" />
              {photoBusy && <span className="profile-photo-busy" aria-hidden="true" />}
            </span>
            <div className="profile-photo-actions">
              <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={onPhotoChange} />
              <Button type="button" size="sm" variant="secondary" loading={photoBusy} onClick={pickPhoto}>
                <Icon name="camera" size={15} /> {user.avatar_url ? 'Change photo' : 'Upload photo'}
              </Button>
              {user.avatar_url && (
                <button type="button" className="link-btn danger" onClick={deletePhoto} disabled={photoBusy}>Remove</button>
              )}
            </div>
          </div>
          <h2>{user.name}</h2>
          <p className="muted">{user.email}</p>
          <p className="muted small">Member since {formatDate(user.created_at)}</p>
          <nav className="account-links">
            <Link to="/account/orders"><Icon name="clipboard" size={18} /> My orders</Link>
            <Link to="/wishlist"><Icon name="heart" size={18} /> Wishlist</Link>
            {user.role === 'admin' && <Link to="/admin"><Icon name="grid" size={18} /> Admin dashboard</Link>}
            <button type="button" onClick={() => { logout(); navigate('/'); }}><Icon name="logout" size={18} /> Sign out</button>
          </nav>
        </aside>
        <div className="account-forms">
          <form className="card" onSubmit={saveProfile} noValidate>
            <h2>Profile</h2>
            <div className="form-grid">
              <Field label="Full name" error={profileErrors.name} required><input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} autoComplete="name" /></Field>
              <Field label="Phone" error={profileErrors.phone}><input value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} autoComplete="tel" placeholder="+251 9…" /></Field>
              <div className="span-2"><Field label="Email" hint="Your email is your sign-in name and can't be changed here."><input value={user.email} readOnly /></Field></div>
            </div>
            <Button type="submit" loading={saving}>Save changes</Button>
          </form>
          <form className="card" onSubmit={changePassword} noValidate>
            <h2>Change password</h2>
            <div className="form-grid">
              <Field label="Current password" error={pwErrors.current_password}><PasswordInput value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} /></Field>
              <Field label="New password" error={pwErrors.new_password} hint="At least 8 characters, with a letter and a number."><PasswordInput autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></Field>
            </div>
            <Button type="submit" variant="secondary" loading={changing} disabled={!pw.current_password || !pw.new_password}>Update password</Button>
          </form>
        </div>
      </div>
    </div>
  );
}
