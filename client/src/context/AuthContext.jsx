import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { loginUser as loginService } from '../services/userService';
import { getMyPermissions } from '../services/permissionService';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    try {
      const savedUser = localStorage.getItem('user');
      return savedUser ? JSON.parse(savedUser) : null;
    } catch {
      localStorage.removeItem('user');
      localStorage.removeItem('token');
      return null;
    }
  });

  const [loading, setLoading] = useState(false);

  const login = async (credentials) => {
    setLoading(true);
    try {
      const res = await loginService(credentials);
      setUser(res);
      localStorage.setItem('token', res.token);
      localStorage.setItem('user', JSON.stringify(res));
      return res;
    } finally {
      setLoading(false);
    }
  };

  const logout = () => {
    setUser(null);
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/login';
  };

  const [permissions, setPermissions] = useState(null);

  const refreshPermissions = useCallback(async () => {
    if (!user?.token) {
      setPermissions(null);
      return null;
    }
    try {
      const data = await getMyPermissions();
      setPermissions(data);
      return data;
    } catch {
      return null;
    }
  }, [user?.token]);

  useEffect(() => {
    refreshPermissions();
  }, [refreshPermissions]);

  const canPage = useCallback(
    (pageKey, fallback = true) => {
      if (!pageKey) return true;
      if (user?.role === 'Superadmin') return true;
      if (!permissions?.pages || typeof permissions.pages[pageKey] !== 'boolean') {
        return fallback;
      }
      return permissions.pages[pageKey];
    },
    [user?.role, permissions]
  );

  const canAction = useCallback(
    (actionKey, fallback = true) => {
      if (!actionKey) return true;
      if (user?.role === 'Superadmin') return true;
      if (!permissions?.actions || typeof permissions.actions[actionKey] !== 'boolean') {
        return fallback;
      }
      return permissions.actions[actionKey];
    },
    [user?.role, permissions]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        login,
        logout,
        loading,
        isAuthenticated: Boolean(user?.token),
        permissions,
        refreshPermissions,
        canPage,
        canAction,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext) || {};
