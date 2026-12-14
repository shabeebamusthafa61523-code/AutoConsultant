import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import ProtectedRoute from './components/ProtectedRoute';

import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import StudentListPage from './pages/Students/StudentListPage';
import StudentFormPage from './pages/Students/StudentFormPage';
import StudentDetailPage from './pages/Students/StudentDetailPage';
import ApplicationListPage from './pages/Applications/ApplicationListPage';
import WorkflowControlPage from './pages/Workflow/WorkflowControlPage';
import CalendarFollowUpPage from './pages/Calendar/CalendarFollowUpPage';
import BatchListPage from './pages/Batches/BatchListPage';
import BatchDetailPage from './pages/Batches/BatchDetailPage';
import ClassListPage from './pages/Classes/ClassListPage';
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

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            {/* Public Login Route */}
            <Route path="/login" element={<LoginPage />} />

            {/* Protected Application Routes */}
            <Route path="/" element={<ProtectedRoute><DashboardPage /></ProtectedRoute>} />

            {/* Student & Workflow Routes */}
            <Route path="/students" element={<ProtectedRoute><StudentListPage /></ProtectedRoute>} />
            <Route path="/students/add" element={<ProtectedRoute><StudentFormPage /></ProtectedRoute>} />
            <Route path="/students/:id" element={<ProtectedRoute><StudentDetailPage /></ProtectedRoute>} />
            <Route path="/students/:id/edit" element={<ProtectedRoute><StudentFormPage /></ProtectedRoute>} />
            <Route path="/applications" element={<ProtectedRoute><ApplicationListPage /></ProtectedRoute>} />
            <Route path="/workflow" element={<ProtectedRoute><WorkflowControlPage /></ProtectedRoute>} />
            <Route path="/calendar" element={<ProtectedRoute><CalendarFollowUpPage /></ProtectedRoute>} />

            {/* Batch Routes */}
            <Route path="/batches" element={<ProtectedRoute><BatchListPage /></ProtectedRoute>} />
            <Route path="/batches/:id" element={<ProtectedRoute><BatchDetailPage /></ProtectedRoute>} />

            {/* Class Routes */}
            <Route path="/classes" element={<ProtectedRoute><ClassListPage /></ProtectedRoute>} />

            {/* Instructor Routes */}
            <Route path="/instructors" element={<ProtectedRoute><InstructorListPage /></ProtectedRoute>} />
            <Route path="/instructors/:id" element={<ProtectedRoute><InstructorDetailPage /></ProtectedRoute>} />

            {/* Vehicle Routes */}
            <Route path="/vehicles" element={<ProtectedRoute><VehicleListPage /></ProtectedRoute>} />
            <Route path="/vehicles/:id" element={<ProtectedRoute><VehicleDetailPage /></ProtectedRoute>} />

            {/* Student Documents Route */}
            <Route path="/student-documents" element={<ProtectedRoute><StudentDocumentListPage /></ProtectedRoute>} />

            {/* Complaints Routes */}
            <Route path="/complaints" element={<ProtectedRoute><ComplaintListPage /></ProtectedRoute>} />
            <Route path="/complaints/:id" element={<ProtectedRoute><ComplaintDetailPage /></ProtectedRoute>} />

            {/* Enquiry Routes */}
            <Route path="/enquiries" element={<ProtectedRoute><EnquiryListPage /></ProtectedRoute>} />

            {/* Payment & Refund Routes */}
            <Route path="/payments" element={<ProtectedRoute><PaymentListPage /></ProtectedRoute>} />
            <Route path="/daily-collection" element={<ProtectedRoute><DailyCollectionPage /></ProtectedRoute>} />
            <Route path="/refund-notes" element={<ProtectedRoute><RefundCreditDebitPage /></ProtectedRoute>} />

            {/* Expenses Routes */}
            <Route path="/expenses" element={<ProtectedRoute><ExpenseListPage /></ProtectedRoute>} />

            {/* Student Ledger Routes */}
            <Route path="/student-ledger" element={<ProtectedRoute><StudentLedgerPage /></ProtectedRoute>} />
            <Route path="/student-ledger/:id" element={<ProtectedRoute><StudentLedgerPage /></ProtectedRoute>} />

            {/* Services & Course Package Routes */}
            <Route path="/services" element={<ProtectedRoute><ServicesPage /></ProtectedRoute>} />
            <Route path="/course-fees" element={<ProtectedRoute><ServicesPage /></ProtectedRoute>} />

            {/* Reports Route */}
            <Route path="/reports" element={<ProtectedRoute><ReportsPage /></ProtectedRoute>} />

            {/* Users Route */}
            <Route path="/users" element={<ProtectedRoute allowedRoles={['Superadmin', 'Admin']}><UsersPage /></ProtectedRoute>} />

            {/* Fallback Catch-all */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Router>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
