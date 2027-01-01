'use client';

import React, { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { LogOut, User, Key } from 'lucide-react';
import { useToast } from '../../hooks/useToast';
import { useAuth } from '../../hooks/useAuth';
import { apiClient, safeSetStorage } from '../../lib/api-client';
import { mapApiError } from '../../lib/error-mapper';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface UpdateMeResponse {
  id: string;
  email: string;
  access_token?: string;
}

export const ProfileModal: React.FC<ProfileModalProps> = ({ isOpen, onClose }) => {
  const { toast } = useToast();
  const { user, logout } = useAuth();

  const [editingInfo, setEditingInfo] = useState(false);
  const [editingPassword, setEditingPassword] = useState(false);

  const [email, setEmail] = useState(user?.email || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogout = () => {
    toast.success('Logged out successfully');
    logout();
    onClose();
  };

  const handleUpdateInfo = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      toast.error('Please enter a valid email address.');
      return;
    }
    if (!currentPassword) {
      toast.error('Current password is required to change your email.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiClient.put<UpdateMeResponse>('/auth/me', {
        email: cleanEmail,
        current_password: currentPassword,
      });
      setEditingInfo(false);
      setCurrentPassword('');
      if (res.data.access_token) {
        safeSetStorage('token', res.data.access_token);
        safeSetStorage('user', JSON.stringify({ id: res.data.id, email: res.data.email }));
        window.dispatchEvent(new Event('sentinelai:auth-changed'));
        toast.success('Profile updated successfully');
      } else {
        toast.success('Email updated. Please sign in again.');
        onClose();
        logout();
      }
    } catch (err: unknown) {
      toast.error(mapApiError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleUpdatePassword = async () => {
    if (!currentPassword) {
      toast.error('Current password is required.');
      return;
    }
    if (password.length < 8) {
      toast.error('New password must be at least 8 characters.');
      return;
    }
    if (new TextEncoder().encode(password).length > 72) {
      toast.error('New password must be 72 bytes or fewer.');
      return;
    }
    if (password !== confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiClient.put<UpdateMeResponse>('/auth/me', {
        password,
        current_password: currentPassword,
      });
      setEditingPassword(false);
      setCurrentPassword('');
      setPassword('');
      setConfirmPassword('');
      if (res.data.access_token) {
        safeSetStorage('token', res.data.access_token);
        window.dispatchEvent(new Event('sentinelai:auth-changed'));
        toast.success('Password updated successfully');
      } else {
        toast.success('Password updated. Please sign in again.');
        onClose();
        logout();
      }
    } catch (err: unknown) {
      toast.error(mapApiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Account Profile">
      <div className="space-y-6">
        <div className="flex items-center space-x-4">
          <div className="w-14 h-14 rounded-full bg-sentinel-accent-subtle border border-sentinel-accent/40 flex items-center justify-center text-lg font-medium text-sentinel-accent uppercase shrink-0">
            {user?.email?.substring(0, 2) || 'U'}
          </div>
          <div className="min-w-0">
            <h3 className="text-[16px] font-medium text-sentinel-text-primary truncate">{user?.email || 'User'}</h3>
            <p className="text-[12px] text-sentinel-text-secondary">Account settings</p>
          </div>
        </div>

        <hr className="border-sentinel-border" />

        <div className="space-y-4">
          {!editingInfo ? (
            <button
              type="button"
              onClick={() => {
                setEmail(user?.email || '');
                setCurrentPassword('');
                setEditingPassword(false);
                setEditingInfo(true);
              }}
              className="w-full flex items-center justify-between px-4 py-3 rounded-md hover:bg-sentinel-elevated transition-colors text-sentinel-text-primary text-[14px] font-medium border border-transparent hover:border-sentinel-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent"
            >
              <span className="flex items-center">
                <User className="w-4 h-4 mr-3 text-sentinel-text-secondary" aria-hidden="true" />
                Change Email Address
              </span>
            </button>
          ) : (
            <div className="bg-sentinel-elevated p-4 rounded-md space-y-3 border border-sentinel-border">
              <Input
                label="Email Address"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                fullWidth
              />
              <Input
                label="Current Password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                fullWidth
              />
              <div className="flex justify-end space-x-2 pt-2">
                <Button variant="ghost" size="sm" onClick={() => { setEditingInfo(false); setCurrentPassword(''); }}>Cancel</Button>
                <Button size="sm" loading={loading} onClick={handleUpdateInfo}>Save</Button>
              </div>
            </div>
          )}

          {!editingPassword ? (
            <button
              type="button"
              onClick={() => {
                setCurrentPassword('');
                setPassword('');
                setConfirmPassword('');
                setEditingInfo(false);
                setEditingPassword(true);
              }}
              className="w-full flex items-center justify-between px-4 py-3 rounded-md hover:bg-sentinel-elevated transition-colors text-sentinel-text-primary text-[14px] font-medium border border-transparent hover:border-sentinel-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sentinel-accent"
            >
              <span className="flex items-center">
                <Key className="w-4 h-4 mr-3 text-sentinel-text-secondary" aria-hidden="true" />
                Change Password
              </span>
            </button>
          ) : (
            <div className="bg-sentinel-elevated p-4 rounded-md space-y-3 border border-sentinel-border">
              <Input
                label="Current Password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                fullWidth
              />
              <Input
                label="New Password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                fullWidth
              />
              <Input
                label="Confirm New Password"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                fullWidth
              />
              <div className="flex justify-end space-x-2 pt-2">
                <Button variant="ghost" size="sm" onClick={() => { setEditingPassword(false); setCurrentPassword(''); setPassword(''); setConfirmPassword(''); }}>Cancel</Button>
                <Button size="sm" loading={loading} onClick={handleUpdatePassword}>Save</Button>
              </div>
            </div>
          )}
        </div>

        <div className="pt-4 flex justify-end">
          <Button variant="secondary" onClick={handleLogout} leftIcon={<LogOut className="w-4 h-4" />}>
            Sign Out
          </Button>
        </div>
      </div>
    </Modal>
  );
};
