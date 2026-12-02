import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import api, { setAccessToken, setOnSessionExpired } from '../api/axios';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [initializing, setInitializing] = useState(true);

  useEffect(() => {
    setOnSessionExpired(() => {
      setAccessToken(null);
      setUser(null);
    });

    let active = true;
    async function restoreSession() {
      try {
        const res = await api.post('/auth/refresh');
        if (!active) return;
        const { accessToken, user: refreshedUser } = res.data.data;
        setAccessToken(accessToken);
        setUser(refreshedUser);
      } catch {
        if (!active) return;
        setAccessToken(null);
        setUser(null);
      } finally {
        if (active) setInitializing(false);
      }
    }

    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async ({ email, password }) => {
    const res = await api.post('/auth/login', { email, password });
    const { accessToken, user: loggedInUser } = res.data.data;
    setAccessToken(accessToken);
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  const register = useCallback(async (payload) => {
    const res = await api.post('/auth/register', payload);
    return res.data;
  }, []);

  const verifyEmail = useCallback(async (token) => {
    const res = await api.post('/auth/verify-email', { token });
    return res.data;
  }, []);

  const resendVerification = useCallback(async (email) => {
    const res = await api.post('/auth/resend-verification', { email });
    return res.data;
  }, []);

  const forgotPassword = useCallback(async (email) => {
    const res = await api.post('/auth/forgot-password', { email });
    return res.data;
  }, []);

  const resetPassword = useCallback(async ({ token, password }) => {
    const res = await api.post('/auth/reset-password', { token, password });
    return res.data;
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const res = await api.get('/auth/me');
    const fetchedUser = res.data.data.user;
    setUser(fetchedUser);
    return fetchedUser;
  }, []);

  const updateProfile = useCallback(async (payload) => {
    const res = await api.patch('/auth/profile', payload);
    const updatedUser = res.data.data.user;
    setUser(updatedUser);
    return updatedUser;
  }, []);

  const changePassword = useCallback(async (payload) => {
    const res = await api.post('/auth/change-password', payload);
    return res.data;
  }, []);

  const logoutAll = useCallback(async () => {
    try {
      await api.post('/auth/logout-all');
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        initializing,
        isAuthenticated: Boolean(user),
        login,
        register,
        verifyEmail,
        resendVerification,
        forgotPassword,
        resetPassword,
        logout,
        refreshUser,
        updateProfile,
        changePassword,
        logoutAll,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
