import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function RoleRoute({ roles, children }) {
  const { user } = useAuth();

  if (!user || !roles.includes(user.role)) {
    const fallback =
      user?.role === 'security' ? '/gate' : user?.role === 'office' ? '/fees' : '/dashboard';
    return <Navigate to={fallback} replace />;
  }

  return children;
}
