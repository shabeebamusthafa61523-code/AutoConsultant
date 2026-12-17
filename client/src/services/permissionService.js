import api from './api';

export const getMyPermissions = async () => {
  const res = await api.get('/permissions/me');
  return res.data;
};

export const getAllPermissions = async () => {
  const res = await api.get('/permissions');
  return res.data;
};

export const updateRolePermissions = async (role, payload) => {
  const res = await api.put(`/permissions/${encodeURIComponent(role)}`, payload);
  return res.data;
};

export const resetRolePermissions = async (role) => {
  const res = await api.post(`/permissions/${encodeURIComponent(role)}/reset`);
  return res.data;
};

export const updateUserPermissions = async (userId, payload) => {
  const res = await api.put(`/permissions/user/${encodeURIComponent(userId)}`, payload);
  return res.data;
};

export const resetUserPermissions = async (userId) => {
  const res = await api.post(`/permissions/user/${encodeURIComponent(userId)}/reset`);
  return res.data;
};
