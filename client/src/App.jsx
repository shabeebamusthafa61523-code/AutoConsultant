import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import ProtectedRoute from './components/ProtectedRoute';
import InstructorOSPage from './pages/InstructorOS/InstructorOSPage';
import StudentPortalPage from './pages/StudentPortal/StudentPortalPage';

import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import StudentListPage from './pages/Students/StudentListPage';
import StudentFormPage from './pages/Students/StudentFormPage';
import StudentDetailPage from './pages/Students/StudentDetailPage';
import ApplicationListPage from './pages/Applications/ApplicationListPage';
import ApplicationDeskPage from './pages/Applications/ApplicationDeskPage';
import WorkflowControlPage from './pages/Workflow/WorkflowControlPage';
import CalendarFollowUpPage from './pages/Calendar/CalendarFollowUpPage';
import BatchListPage from './pages/Batches/BatchListPage';
import BatchDetailPage from './pages/Batches/BatchDetailPage';
import ClassListPage from './pages/Classes/ClassListPage';
import ClassPlanningPage from './pages/Classes/ClassPlanningPage';
import EnquiryListPage from './pages/Enquiries/EnquiryListPage';
import PaymentListPage from './pages/Payments/PaymentListPage';
import CourseFeeListPage from './pages/CourseFees/CourseFeeListPage';
import ServicesPage from './pages/Services/ServicesPage';
import UsersPage from './pages/UsersPage';
import InstructorListPage from './pages/Instructors/InstructorListPage';
import InstructorDetailPage from './pages/Instructors/InstructorDetailPage';
import VehicleListPage from './pages/Vehicles/VehicleListPage';
import VehicleDetailPage from './pages/Vehicles/VehicleDetailPage';
import StudentDocumentListPage from './pages/StudentDocuments/StudentDocumentListPage';
import ComplaintListPage from './pages/Complaints/ComplaintListPage';
import ComplaintDetailPage from './pages/Complaints/ComplaintDetailPage';
import StudentLedgerPage from './pages/StudentLedger/StudentLedgerPage';
import ExpenseListPage from './pages/Expenses/ExpenseListPage';
import DailyCollectionPage from './pages/DailyCollection/DailyCollectionPage';
import RefundCreditDebitPage from './pages/Financials/RefundCreditDebitPage';
import ReportsPage from './pages/Reports/ReportsPage';
import PermissionConfigPage from './pages/Permissions/PermissionConfigPage';

const STAFF_ROLES = ['Superadmin', 'Admin', 'Manager', 'Staff'];
const TRAINING_ROLES = ['Superadmin', 'Admin', 'Manager', 'Staff', 'Instructor'];

const HomeRoute = () => {
  const { user } = useAuth();
  if (user?.role === 'Student') {
    return <StudentPortalPage />;
  }
  if (user?.role === 'Instructor') {
    return <InstructorOSPage />;
  }
  return <DashboardPage />;
};

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            {/* Public Login Route */}
            <Route path="/login" element={<LoginPage />} />

            {/* Protected Application Routes */}
            <Route path="/" element={<ProtectedRoute><HomeRoute /></ProtectedRoute>} />
            <Route path="/instructor-os" element={<ProtectedRoute allowedRoles={TRAINING_ROLES} pageKey="instructor_os"><InstructorOSPage /></ProtectedRoute>} />
            <Route path="/student-portal" element={<ProtectedRoute allowedRoles={['Student']} pageKey="student_portal"><StudentPortalPage /></ProtectedRoute>} />

            {/* Student & Workflow Routes */}
            <Route path="/students" element={<ProtectedRoute allowedRoles={TRAINING_ROLES} pageKey="students"><StudentListPage /></ProtectedRoute>} />
            <Route path="/students/add" element={<ProtectedRoute allowedRoles={STAFF_ROLES} pageKey="student_new"><StudentFormPage /></ProtectedRoute>} />
            <Route path="/students/:id" element={<ProtectedRoute allowedRoles={TRAINING_ROLES} pageKey="student_detail"><StudentDetailPage /></ProtectedRoute>} />
            <Route path="/students/:id/edit" element={<ProtectedRoute allowedRoles={STAFF_ROLES} pageKey="students"><StudentFormPage /></ProtectedRoute>} />
            <Route path="/applications" element={<ProtectedRoute allowedRoles={STAFF_ROLES} pageKey="applications"><ApplicationListPage /></ProtectedRoute>} />
            <Route path="/application-desk" element={<ProtectedRoute allowedRoles={STAFF_ROLES} pageKey="application_desk"><ApplicationDeskPage /></ProtectedRoute>} />
            <Route path="/workflow" element={<Navigate to="/application-desk" replace />} />
            <Route path="/calendar" element={<ProtectedRoute allowedRoles={STAFF_ROLES} pageKey="calendar"><CalendarFollowUpPage /></ProtectedRoute>} />

            {/* Batch Routes */}
            <Route path="/batches" element={<ProtectedRoute allowedRoles={STAFF_ROLES} pageKey="classes"><BatchListPage /></ProtectedRoute>} />
            <Route path="/batches/:id" element={<ProtectedRoute allowedRoles={STAFF_ROLES} pageKey="classes"><BatchDetailPage /></ProtectedRoute>} />

            {/* Class Routes */}
            <Route path="/classes" element={<ProtectedRoute allowedRoles={TRAINING_ROLES} pageKey="classes"><ClassListPage /></ProtectedRoute>} />
            <Route path="/class-planning" element={<ProtectedRoute allowedRoles={TRAINING_ROLES} pageKey="classes"><ClassPlanningPage /></ProtectedRoute>} />

            {/* Instructor Routes */}
            <Route path="/instructors" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><InstructorListPage /></ProtectedRoute>} />
            <Route path="/instructors/:id" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><InstructorDetailPage /></ProtectedRoute>} />

            {/* Vehicle Routes */}
            <Route path="/vehicles" element={<ProtectedRoute allowedRoles={TRAINING_ROLES}><VehicleListPage /></ProtectedRoute>} />
            <Route path="/vehicles/:id" element={<ProtectedRoute allowedRoles={TRAINING_ROLES}><VehicleDetailPage /></ProtectedRoute>} />

            {/* Student Documents Route */}
            <Route path="/student-documents" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><StudentDocumentListPage /></ProtectedRoute>} />

            {/* Complaints Routes */}
            <Route path="/complaints" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><ComplaintListPage /></ProtectedRoute>} />
            <Route path="/complaints/:id" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><ComplaintDetailPage /></ProtectedRoute>} />

            {/* Enquiry Routes */}
            <Route path="/enquiries" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><EnquiryListPage /></ProtectedRoute>} />

            {/* Payment & Refund Routes */}
            <Route path="/payments" element={<ProtectedRoute allowedRoles={STAFF_ROLES} pageKey="payments"><PaymentListPage /></ProtectedRoute>} />
            <Route path="/daily-collection" element={<ProtectedRoute allowedRoles={STAFF_ROLES} pageKey="payments"><DailyCollectionPage /></ProtectedRoute>} />
            <Route path="/refund-notes" element={<ProtectedRoute allowedRoles={STAFF_ROLES} pageKey="payments"><RefundCreditDebitPage /></ProtectedRoute>} />

            {/* Expenses Routes */}
            <Route path="/expenses" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><ExpenseListPage /></ProtectedRoute>} />

            {/* Student Ledger Routes */}
            <Route path="/student-ledger" element={<ProtectedRoute allowedRoles={STAFF_ROLES} pageKey="payments"><StudentLedgerPage /></ProtectedRoute>} />
            <Route path="/student-ledger/:id" element={<ProtectedRoute allowedRoles={STAFF_ROLES} pageKey="payments"><StudentLedgerPage /></ProtectedRoute>} />

            {/* Services & Course Package Routes */}
            <Route path="/services" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><ServicesPage /></ProtectedRoute>} />
            <Route path="/course-fees" element={<ProtectedRoute allowedRoles={STAFF_ROLES}><ServicesPage /></ProtectedRoute>} />

            {/* Reports Route */}
            <Route path="/reports" element={<ProtectedRoute allowedRoles={STAFF_ROLES} pageKey="reports"><ReportsPage /></ProtectedRoute>} />

            {/* Users & Permissions Routes */}
            <Route path="/users" element={<ProtectedRoute allowedRoles={['Superadmin', 'Admin']} pageKey="users"><UsersPage /></ProtectedRoute>} />
            <Route path="/permissions" element={<ProtectedRoute allowedRoles={['Superadmin']}><PermissionConfigPage /></ProtectedRoute>} />

            {/* Fallback Catch-all */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Router>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
