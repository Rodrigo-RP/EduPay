import { useMemo } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { canViewPaymentConcept } from '@/lib/payment-visibility';

/**
 * Datos y textos de los dashboards según el rol real del usuario (los siete roles de shared/permissions.ts).
 * Solo admisiones y asistente ven una parte de los pagos (inscripciones); el servidor ya filtra por escuela y permiso.
 */
const TITULOS: Record<string, { titulo: string; descripcion: string }> = {
  super_admin: { titulo: 'Panel de Control - Super Administrador', descripcion: 'Supervisión completa de la plataforma' },
  administrador_general: { titulo: 'Panel de Control - Administrador General', descripcion: 'Gestión integral de la institución' },
  administrador_campus: { titulo: 'Panel de Control - Administrador de Campus', descripcion: 'Gestión integral del campus educativo' },
  contador_general: { titulo: 'Panel de Control - Contador General', descripcion: 'Análisis financiero y reportes contables' },
  auxiliar_contable: { titulo: 'Panel de Control - Auxiliar Contable', descripcion: 'Apoyo contable y cobranza' },
  admisiones: { titulo: 'Panel de Control - Admisiones', descripcion: 'Gestión de estudiantes, inscripciones y proceso de admisión' },
  asistente: { titulo: 'Panel de Control - Asistente', descripcion: 'Soporte administrativo y consultas básicas' },
};

export function useRoleBasedData() {
  const { user } = useAuth();
  const userRole = (user?.role as string) || 'asistente';

  // Pagos que puede ver el rol: admisiones y asistente solo los de inscripción; el resto, todos.
  const filterPaymentData = useMemo(() => {
    return (payments: any[]) => {
      if (!payments || payments.length === 0) return [];
      return payments.filter((p) => canViewPaymentConcept(userRole, p.charge?.concept?.nombre ?? ''));
    };
  }, [userRole]);

  const texto = TITULOS[userRole];

  return {
    userRole,
    filterPaymentData,
    getDashboardTitle: texto?.titulo ?? 'Panel de Control',
    getDashboardDescription: texto?.descripcion ?? 'Sistema de gestión escolar',
  };
}
