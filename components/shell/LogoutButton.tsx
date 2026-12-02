'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, useToast } from '@/components/ui';
import { ApiError, api } from '@/lib/client/api';
import { SERVER_ERRORS } from '@/lib/contracts/errors';

export function LogoutButton() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [loading, setLoading] = useState(false);

  const handleLogout = async () => {
    setLoading(true);
    try {
      await api.post('/api/auth/logout');
      queryClient.clear();
      // Full page navigation required by Run 6 to reset client state after logout
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : SERVER_ERRORS.INTERNAL.message);
      setLoading(false);
    }
  };

  return (
    <Button
      variant="secondary"
      loading={loading}
      onClick={() => void handleLogout()}
      data-testid="btnLogout"
    >
      התנתקות
    </Button>
  );
}
