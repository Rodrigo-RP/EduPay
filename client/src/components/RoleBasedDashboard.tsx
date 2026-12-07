import { useAuth } from "@/hooks/use-auth";
import { UserRole } from "@shared/permissions";
import DashboardAdmisiones from "@/pages/dashboard-admisiones";
import AdminDashboard from "@/pages/admin-dashboard";

/**
 * Componente que muestra el dashboard apropiado según el rol del usuario
 * Implementa filtrado por roles para mostrar solo información relevante
 */
export default function RoleBasedDashboard() {
  const { user } = useAuth();
  const userRole = (user?.role as string) || 'asistente';

  switch (userRole) {
    case 'super_admin':
    case 'administrador_general':
      return <AdminDashboard />;
    
    case 'administrador_campus':
      // Dashboard administrativo con funciones de campus
      return <AdminDashboard />;
    
    case 'admisiones':
      return <DashboardAdmisiones />;
    
    case 'contador_general':
    case 'auxiliar_contable':
      // Mismo dashboard que administración: el servidor ya entrega las cifras financieras con el permiso de dashboard del rol.
      return <AdminDashboard />;
    
    case 'asistente':
      // Dashboard simplificado con información básica
      return <DashboardAdmisiones />;
    
    default:
      return <AdminDashboard />;
  }
}