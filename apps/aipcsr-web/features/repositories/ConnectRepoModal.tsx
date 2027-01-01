'use client';

import React, { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../hooks/useToast';
import { apiClient } from '../../lib/api-client';
import { mapApiError } from '../../lib/error-mapper';
import { isValidGitHubRepoUrl } from '../../lib/finding-meta';

interface ConnectRepoModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export const ConnectRepoModal: React.FC<ConnectRepoModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const [repoUrl, setRepoUrl] = useState('');
  const [branch, setBranch] = useState('main');
  const [loading, setLoading] = useState(false);
  const [urlError, setUrlError] = useState('');
  const { toast } = useToast();

  const validateUrl = (url: string) => {
    const cleanUrl = url.trim();
    if (!cleanUrl) {
      setUrlError('Repository URL is required');
      return false;
    }
    if (!isValidGitHubRepoUrl(cleanUrl)) {
      setUrlError('Must be an HTTPS GitHub URL (e.g., https://github.com/owner/repo)');
      return false;
    }
    setUrlError('');
    return true;
  };

  const handleBlur = () => {
    if (repoUrl.trim()) validateUrl(repoUrl);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const cleanUrl = repoUrl.trim();
    const cleanBranch = branch.trim();
    if (!validateUrl(cleanUrl)) return;
    if (!cleanBranch) {
      toast.error('Branch is required');
      return;
    }

    setLoading(true);
    try {
      await apiClient.post('/repository/connect', { url: cleanUrl, branch: cleanBranch });

      toast.success('Repository connected successfully');
      onSuccess();
      onClose();
      setRepoUrl('');
      setBranch('main');
    } catch (err: unknown) {
      toast.error(mapApiError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Connect Repository"
      preventClose={loading}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Repository URL"
          placeholder="https://github.com/owner/repo"
          value={repoUrl}
          onChange={(e) => {
            setRepoUrl(e.target.value);
            if (urlError) setUrlError('');
          }}
          onBlur={handleBlur}
          error={urlError}
          autoFocus
          fullWidth
          disabled={loading}
        />

        <Input
          label="Default Branch"
          placeholder="main"
          value={branch}
          onChange={(e) => setBranch(e.target.value)}
          fullWidth
          disabled={loading}
        />

        <div className="pt-4 flex justify-end space-x-3">
          <Button
            variant="ghost"
            type="button"
            onClick={onClose}
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            loading={loading}
            disabled={!!urlError || !repoUrl.trim() || !branch.trim()}
          >
            Connect
          </Button>
        </div>
      </form>
    </Modal>
  );
};
