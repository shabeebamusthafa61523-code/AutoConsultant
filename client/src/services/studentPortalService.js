import API from './api';

export const getMyPortalData = () => API.get('/student-portal/me');
export const requestClassSlot = (data) => API.post('/student-portal/class-request', data);
export const updateMyClassRequest = (id, data) => API.patch(`/student-portal/class-request/${id}`, data);
export const submitPaymentClaim = (data) => API.post('/student-portal/payment-claim', data);
export const submitStudentDocument = (data) => API.post('/student-portal/documents', data);
export const submitSupportTicket = (data) => API.post('/student-portal/support', data);
export const getStudentNotifications = (params) => API.get('/student-portal/notifications', { params });
export const markStudentNotificationRead = (id) => API.patch(`/student-portal/notifications/${id}/read`);
export const markAllStudentNotificationsRead = () => API.patch('/student-portal/notifications/read-all');
