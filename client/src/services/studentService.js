import API from './api';

export const getStudents = (params = {}) => API.get('/students', { params });
export const getStudentById = (id) => API.get(`/students/${id}`);
export const getStudentDetails = (id) => API.get(`/students/${id}/details`);
export const createStudent = (data) => API.post('/students', data);
export const updateStudent = (id, data) => API.put(`/students/${id}`, data);
export const updateStudentStatus = (id, data) => API.patch(`/students/${id}/status`, data);
export const toggleStudentCompleted = (id, completed) => API.patch(`/students/${id}/toggle-completed`, completed !== undefined ? { completed } : {});
export const assignStudentInstructor = (id, instructorId) => API.patch(`/students/${id}/assign-instructor`, { instructorId: instructorId || null });
export const transferStudentBatch = (id, data) => API.post(`/students/${id}/batch-transfer`, data);
export const addStudentDocument = (id, data) => API.post(`/students/${id}/documents`, data);
export const updateDocumentStatus = (id, docId, data) => API.patch(`/students/${id}/documents/${docId}`, data);
export const addStudentService = (id, data) => API.post(`/students/${id}/add-service`, data);
export const deleteStudent = (id) => API.delete(`/students/${id}`);
export const bulkImportStudents = (students) => API.post('/students/bulk-import', { students });
export const checkDuplicateStudent = (params) => API.get('/students/check-duplicate', { params });
export const getStudentClassSlip = (id) => API.get(`/students/${id}/class-slip`);
export const globalSearch = (q) => API.get('/students/global-search', { params: { q } });
export const getStudentLogin = (id) => API.get(`/students/${id}/login`);
export const provisionStudentLogin = (id, data = {}) => API.post(`/students/${id}/login`, data);
export const updateStudentLoginPassword = (id, data) => API.patch(`/students/${id}/login/password`, data);

