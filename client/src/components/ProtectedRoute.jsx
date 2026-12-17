import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const ProtectedRoute = ({ children, allowedRoles, pageKey }) => {
  const { isAuthenticated, user, canPage } = useAuth() || {};

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user?.role)) {
    return <Navigate to="/" replace />;
  }

  if (pageKey && canPage && !canPage(pageKey)) {
    return <Navigate to="/" replace />;
  }

  return children;
};

export default ProtectedRoute;
