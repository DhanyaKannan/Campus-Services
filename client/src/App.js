import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import ProtectedRoute from './components/ProtectedRoute';
import RoleRoute from './components/RoleRoute';
import Layout from './components/Layout';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import VerifyEmailPage from './pages/VerifyEmailPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import DashboardPage from './pages/DashboardPage';
import ManagementContactsPage from './pages/ManagementContactsPage';
import MaintenanceDirectoryPage from './pages/MaintenanceDirectoryPage';
import MyComplaintsPage from './pages/MyComplaintsPage';
import NewComplaintPage from './pages/NewComplaintPage';
import ComplaintDetailPage from './pages/ComplaintDetailPage';
import ComplaintQueuePage from './pages/ComplaintQueuePage';
import FoodFeedPage from './pages/FoodFeedPage';
import MyClaimsPage from './pages/MyClaimsPage';
import NewFoodPostPage from './pages/NewFoodPostPage';
import ManageFoodPostsPage from './pages/ManageFoodPostsPage';
import EventVendorsPage from './pages/EventVendorsPage';
import FreelancersPage from './pages/FreelancersPage';
import MyFreelancerProfilePage from './pages/MyFreelancerProfilePage';
import AdminConsolePage from './pages/AdminConsolePage';
import AdminUsersPage from './pages/AdminUsersPage';

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            <Route
              path="/dashboard"
              element={
                <ProtectedRoute>
                  <Layout>
                    <DashboardPage />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route
              path="/contacts"
              element={
                <ProtectedRoute>
                  <Layout>
                    <ManagementContactsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route
              path="/workers"
              element={
                <ProtectedRoute>
                  <RoleRoute roles={['warden', 'staff', 'admin']}>
                    <Layout>
                      <MaintenanceDirectoryPage />
                    </Layout>
                  </RoleRoute>
                </ProtectedRoute>
              }
            />

            <Route
              path="/complaints"
              element={
                <ProtectedRoute>
                  <RoleRoute roles={['student']}>
                    <Layout>
                      <MyComplaintsPage />
                    </Layout>
                  </RoleRoute>
                </ProtectedRoute>
              }
            />

            <Route
              path="/complaints/new"
              element={
                <ProtectedRoute>
                  <RoleRoute roles={['student']}>
                    <Layout>
                      <NewComplaintPage />
                    </Layout>
                  </RoleRoute>
                </ProtectedRoute>
              }
            />

            <Route
              path="/complaints/queue"
              element={
                <ProtectedRoute>
                  <RoleRoute roles={['warden', 'admin']}>
                    <Layout>
                      <ComplaintQueuePage />
                    </Layout>
                  </RoleRoute>
                </ProtectedRoute>
              }
            />

            <Route
              path="/complaints/:id"
              element={
                <ProtectedRoute>
                  <RoleRoute roles={['student', 'warden', 'admin']}>
                    <Layout>
                      <ComplaintDetailPage />
                    </Layout>
                  </RoleRoute>
                </ProtectedRoute>
              }
            />

            <Route
              path="/food"
              element={
                <ProtectedRoute>
                  <Layout>
                    <FoodFeedPage />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route
              path="/food/my-claims"
              element={
                <ProtectedRoute>
                  <RoleRoute roles={['student', 'staff', 'warden']}>
                    <Layout>
                      <MyClaimsPage />
                    </Layout>
                  </RoleRoute>
                </ProtectedRoute>
              }
            />

            <Route
              path="/food/new"
              element={
                <ProtectedRoute>
                  <RoleRoute roles={['warden', 'staff', 'admin']}>
                    <Layout>
                      <NewFoodPostPage />
                    </Layout>
                  </RoleRoute>
                </ProtectedRoute>
              }
            />

            <Route
              path="/food/manage"
              element={
                <ProtectedRoute>
                  <RoleRoute roles={['warden', 'staff', 'admin']}>
                    <Layout>
                      <ManageFoodPostsPage />
                    </Layout>
                  </RoleRoute>
                </ProtectedRoute>
              }
            />

            <Route
              path="/vendors"
              element={
                <ProtectedRoute>
                  <Layout>
                    <EventVendorsPage />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route
              path="/freelancers"
              element={
                <ProtectedRoute>
                  <Layout>
                    <FreelancersPage />
                  </Layout>
                </ProtectedRoute>
              }
            />

            <Route
              path="/freelancers/me"
              element={
                <ProtectedRoute>
                  <RoleRoute roles={['student']}>
                    <Layout>
                      <MyFreelancerProfilePage />
                    </Layout>
                  </RoleRoute>
                </ProtectedRoute>
              }
            />

            <Route
              path="/admin/console"
              element={
                <ProtectedRoute>
                  <RoleRoute roles={['admin']}>
                    <Layout>
                      <AdminConsolePage />
                    </Layout>
                  </RoleRoute>
                </ProtectedRoute>
              }
            />

            <Route
              path="/admin/users"
              element={
                <ProtectedRoute>
                  <RoleRoute roles={['admin']}>
                    <Layout>
                      <AdminUsersPage />
                    </Layout>
                  </RoleRoute>
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
