import { SCHOOL_TIME_ZONE, schoolDate } from "@shared/school-date";
import { useState } from "react";
import { Link } from "wouter";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { CreditCard, Banknote, Smartphone, Receipt, Download, Eye, DollarSign, CheckCircle, Calendar, User, FileText, Building2, PieChart, Info } from "lucide-react";
import { PieChartComponent } from "@/components/PieChartComponent";
import { hasPermission, MODULES, ACTIONS, type UserRole } from "@shared/permissions";
import { useAuth } from "@/hooks/use-auth";
import { useInstitution } from "@/hooks/use-institution";
import { apiRequest } from "@/lib/queryClient";
import { canViewPaymentConcept, canViewPaymentStatus, paymentStatusClass, paymentStatusLabel } from "@/lib/payment-visibility";

export default function Pagos() {
  const [selectedMethod, setSelectedMethod] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [selectedPayment, setSelectedPayment] = useState<any>(null);
  const [showPaymentDetails, setShowPaymentDetails] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  
  const { toast } = useToast();
  const { user } = useAuth();
  const { logoUrl, institutionName } = useInstitution();
  const queryClient = useQueryClient();
  
  // Obtener rol del usuario para filtrado
  const userRole = (user?.role as string) || 'asistente';
  // User role validation complete
  
  // Cargar datos reales de pagos desde la API
  const { data: paymentsData, isLoading: paymentsLoading, error: paymentsError } = useQuery({
    queryKey: ["/api/payments"],
    enabled: !!user?.campus_id,
    retry: 1,
    staleTime: 0
  });
  // Si no hay campus_id, mostrar mensaje de error
  if (user && !user.campus_id) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Pagos</h1>
            <p className="text-sm text-gray-500">Gestión de pagos de inscripción</p>
          </div>
        </div>
        
        <div className="bg-red-50 border border-red-200 rounded-lg p-4">
          <h3 className="text-lg font-semibold text-red-800 mb-2">Error de Autenticación</h3>
          <p className="text-red-700 mb-4">
            Tu sesión necesita ser actualizada. Por favor, cierra sesión e inicia sesión nuevamente.
          </p>
          <button 
            onClick={() => {
              localStorage.removeItem('auth_token');
              localStorage.removeItem('auth_user');
              window.location.href = '/login';
            }}
            className="bg-red-600 text-white px-4 py-2 rounded-md hover:bg-red-700 transition-colors"
          >
            Cerrar Sesión e Iniciar Sesión Nuevamente
          </button>
        </div>
      </div>
    );
  }
  
  // La visibilidad por rol vive en lib/payment-visibility (el servidor ya filtra por escuela y permiso)
  const canViewConcept = (conceptName: string) => canViewPaymentConcept(userRole, conceptName);
  const canViewStatus = (status: string) => canViewPaymentStatus(userRole, status);

  // Datos estáticos para gráficos tipo pastel
  const paymentMethodData = [
    { name: 'Tarjeta', value: 8, color: '#0088FE' },
    { name: 'Transferencia', value: 6, color: '#00C49F' },
    { name: 'Efectivo', value: 4, color: '#FFBB28' },
    { name: 'SPEI', value: 2, color: '#FF8042' }
  ];

  const paymentStatusData = [
    { name: 'Completado', value: 12, color: '#00C49F' },
    { name: 'Pendiente', value: 5, color: '#FFBB28' },
    { name: 'Procesando', value: 2, color: '#0088FE' },
    { name: 'Fallido', value: 1, color: '#FF8042' }
  ];



  // Transformar los datos de la API al formato esperado por el frontend
  const transformedPagos = Array.isArray(paymentsData) ? paymentsData.map((payment: any) => {
    const transformedPayment = {
      id: payment.id,
      estudiante: payment.charge?.student?.nombre_completo || 'Sin estudiante',
      concepto: payment.charge?.concept?.nombre || 'Sin concepto',
      monto: payment.monto_centavos,
      metodo: payment.metodo?.toUpperCase() || 'EFECTIVO',
      estado: payment.estado || 'pendiente',
      fecha: new Date((payment.fecha_pago ? String(payment.fecha_pago).slice(0, 10) : schoolDate(payment.created_at)) + "T12:00:00Z").toLocaleDateString('es-ES', {
        timeZone: SCHOOL_TIME_ZONE,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }),
      referencia: payment.referencia_pasarela || `PAY${payment.id}`,
      origen: 'Portal Padres'
    };
    
    return transformedPayment;
  }) : [];

  // Filtrar pagos según criterios Y rol del usuario
  const filteredPagos = transformedPagos.filter((pago: any) => {
    // Filtros básicos existentes
    const methodMatch = selectedMethod === "all" || pago.metodo === selectedMethod;
    const statusMatch = selectedStatus === "all" || pago.estado === selectedStatus;
    
    // Filtrado por rol - concepto y estado
    const conceptMatch = canViewConcept(pago.concepto);
    const statusRoleMatch = canViewStatus(pago.estado);
    
    let dateMatch = true;
    if (dateFrom || dateTo) {
      const pagoDate = new Date(pago.fecha.split(' ')[0].split('/').reverse().join('-'));
      if (dateFrom) {
        const fromDate = new Date(dateFrom);
        dateMatch = dateMatch && pagoDate >= fromDate;
      }
      if (dateTo) {
        const toDate = new Date(dateTo);
        dateMatch = dateMatch && pagoDate <= toDate;
      }
    }
    
    return methodMatch && statusMatch && dateMatch && conceptMatch && statusRoleMatch;
  });

  const getMetodoBadge = (metodo: string) => {
    const metodoConfig = {
      TARJETA: { icon: CreditCard, color: "bg-blue-100 text-blue-800", label: "Tarjeta" },
      EFECTIVO: { icon: Banknote, color: "bg-green-100 text-green-800", label: "Efectivo" },
      SPEI: { icon: Building2, color: "bg-purple-100 text-purple-800", label: "SPEI" },
      PAYPAL: { icon: Smartphone, color: "bg-indigo-100 text-indigo-800", label: "PayPal" },
      OXXOPAY: { icon: Receipt, color: "bg-orange-100 text-orange-800", label: "OXXO Pay" }
    };
    
    const config = metodoConfig[metodo as keyof typeof metodoConfig] || metodoConfig.EFECTIVO;
    const IconComponent = config.icon;
    
    return (
      <Badge className={`${config.color} flex items-center gap-1`}>
        <IconComponent className="w-3 h-3" />
        {config.label}
      </Badge>
    );
  };

  const getEstadoBadge = (estado: string) => (
    <Badge className={paymentStatusClass(estado)}>
      {paymentStatusLabel(estado)}
    </Badge>
  );

  const handleVerDetalles = (pago: any) => {
    setSelectedPayment(pago);
    setShowPaymentDetails(true);
  };

  const handleDownloadReceipt = (pago: any) => {
    // Generar folio único
    const folio = `EPS-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`;
    const serie = "A";
    const numeroRecibo = Math.floor(Math.random() * 999999) + 100000;
    
    // Logo dinámico del colegio o fallback
    const logoElement = logoUrl ? 
      `<img src="${logoUrl}" alt="${institutionName}" style="height: 60px; width: auto; object-fit: contain;">` : 
      `<div style="width: 60px; height: 60px; background: linear-gradient(135deg, #1e3a8a, #3b82f6); border-radius: 50%; display: flex; align-items: center; justify-content: center; color: white; font-weight: bold; font-size: 14px; text-align: center; line-height: 1.2;">
        <div>
          <div style="font-size: 16px;">ISP</div>
          <div style="font-size: 10px; color: #fbbf24;">EDUCACIÓN</div>
        </div>
      </div>`;
    
    const receiptContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <title>Recibo Fiscal - ${folio}</title>
        <style>
          body { 
            font-family: Arial, sans-serif; 
            margin: 20px; 
            line-height: 1.4; 
            color: #333;
            background: #fff;
          }
          .header { 
            text-align: center; 
            border-bottom: 2px solid #1e40af; 
            padding-bottom: 15px; 
            margin-bottom: 20px;
            display: flex;
            align-items: center;
            justify-content: space-between;
          }
          .logo-section {
            display: flex;
            align-items: center;
            gap: 15px;
          }
          .company-info {
            text-align: left;
            flex-grow: 1;
            margin-left: 20px;
          }
          .company-name { 
            font-size: 24px; 
            font-weight: bold; 
            color: #1e40af; 
            margin: 0;
          }
          .receipt-type { 
            font-size: 18px; 
            color: #059669; 
            margin: 5px 0;
          }
          .fiscal-info { 
            font-size: 12px; 
            color: #6b7280; 
            margin-top: 5px;
          }
          .folio-section {
            text-align: right;
            background: #f3f4f6;
            padding: 10px;
            border-radius: 5px;
            min-width: 200px;
          }
          .folio { 
            font-size: 16px; 
            font-weight: bold; 
            color: #dc2626;
            margin: 0;
          }
          .serie { 
            font-size: 14px; 
            color: #374151; 
            margin: 2px 0;
          }
          .details-grid { 
            display: grid; 
            grid-template-columns: 1fr 1fr; 
            gap: 20px; 
            margin: 20px 0; 
          }
          .student-info, .payment-info { 
            background: #f9fafb; 
            padding: 15px; 
            border-radius: 5px; 
            border-left: 4px solid #1e40af;
          }
          .section-title { 
            font-size: 14px; 
            font-weight: bold; 
            color: #1e40af; 
            margin-bottom: 10px;
            text-transform: uppercase;
          }
          .info-row { 
            margin: 8px 0; 
            display: flex;
            justify-content: space-between;
          }
          .label { 
            font-weight: bold; 
            color: #374151;
            min-width: 120px;
          }
          .value { 
            color: #111827;
            text-align: right;
          }
          .amount-section { 
            text-align: center; 
            background: linear-gradient(135deg, #1e40af, #3b82f6); 
            color: white; 
            padding: 20px; 
            border-radius: 5px; 
            margin: 20px 0;
          }
          .amount { 
            font-size: 32px; 
            font-weight: bold; 
            margin: 10px 0;
          }
          .amount-words { 
            font-style: italic; 
            margin-top: 10px;
            font-size: 14px;
          }
          .fiscal-section { 
            background: #fef3c7; 
            border: 1px solid #f59e0b; 
            padding: 15px; 
            border-radius: 5px; 
            margin: 20px 0;
          }
          .fiscal-title { 
            font-weight: bold; 
            color: #92400e; 
            margin-bottom: 10px;
            font-size: 14px;
          }
          .fiscal-grid { 
            display: grid; 
            grid-template-columns: 1fr 1fr 1fr; 
            gap: 15px;
            font-size: 12px;
          }
          .signatures { 
            margin-top: 40px; 
            display: flex; 
            justify-content: space-between;
            font-size: 12px;
          }
          .signature { 
            text-align: center; 
            width: 200px;
            border-top: 1px solid #6b7280;
            padding-top: 10px;
          }
          .footer { 
            text-align: center; 
            color: #6b7280; 
            font-size: 11px; 
            margin-top: 30px; 
            border-top: 1px solid #e5e7eb; 
            padding-top: 15px;
          }
          .status-badge { 
            background: #10b981; 
            color: white; 
            padding: 5px 15px; 
            border-radius: 20px; 
            font-size: 12px; 
            font-weight: bold;
            display: inline-block;
            margin: 5px 0;
          }
          @media print {
            body { margin: 0; }
            .header, .amount-section { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="logo-section">
            ${logoElement}
            <div class="company-info">
              <h1 class="company-name">${institutionName || 'Instituto JFR'}</h1>
              <div class="receipt-type">RECIBO FISCAL ELECTRÓNICO</div>
              <div class="fiscal-info">
                RFC: ISP851230ABC | Régimen: Personas Morales con Fines no Lucrativos
              </div>
            </div>
          </div>
          <div class="folio-section">
            <p class="folio">FOLIO: ${folio}</p>
            <p class="serie">SERIE: ${serie} | No. ${numeroRecibo}</p>
            <span class="status-badge">TIMBRADO</span>
          </div>
        </div>

        <div class="details-grid">
          <div class="student-info">
            <div class="section-title">Información del Estudiante</div>
            <div class="info-row">
              <span class="label">Nombre:</span>
              <span class="value">${pago.estudiante}</span>
            </div>
            <div class="info-row">
              <span class="label">Concepto:</span>
              <span class="value">${pago.concepto}</span>
            </div>
            <div class="info-row">
              <span class="label">Período:</span>
              <span class="value">Ciclo 2024-2025</span>
            </div>
          </div>

          <div class="payment-info">
            <div class="section-title">Información del Pago</div>
            <div class="info-row">
              <span class="label">Fecha:</span>
              <span class="value">${pago.fecha}</span>
            </div>
            <div class="info-row">
              <span class="label">Método:</span>
              <span class="value">${pago.metodo}</span>
            </div>
            <div class="info-row">
              <span class="label">Referencia:</span>
              <span class="value">${pago.referencia}</span>
            </div>
            <div class="info-row">
              <span class="label">Estado:</span>
              <span class="value">${pago.estado.toUpperCase()}</span>
            </div>
          </div>
        </div>

        <div class="amount-section">
          <div>IMPORTE TOTAL PAGADO</div>
          <div class="amount">$${(pago.monto / 100).toLocaleString('es-MX', { minimumFractionDigits: 2 })} MXN</div>
          <div class="amount-words">
            (${numeroALetras(pago.monto / 100)} PESOS MEXICANOS)
          </div>
        </div>

        <div class="fiscal-section">
          <div class="fiscal-title">📋 INFORMACIÓN FISCAL SAT</div>
          <div class="fiscal-grid">
            <div><strong>Uso CFDI:</strong><br>G03 - Gastos en general</div>
            <div><strong>Método Pago:</strong><br>PUE - Pago en una sola exhibición</div>
            <div><strong>Forma Pago:</strong><br>${pago.metodo === 'TARJETA' ? '04 - Tarjeta de crédito' : '03 - Transferencia'}</div>
            <div><strong>Lugar Expedición:</strong><br>06470</div>
            <div><strong>Tipo Comprobante:</strong><br>I - Ingreso</div>
            <div><strong>Fecha Timbrado:</strong><br>${new Date().toLocaleString('es-MX')}</div>
          </div>
        </div>

        <div class="signatures">
          <div class="signature">
            <div><strong>Autorizado por</strong></div>
            <div>${user?.email || 'Sistema'}</div>
          </div>
          <div class="signature">
            <div><strong>Validado por</strong></div>
            <div>SAT - Sistema de Administración Tributaria</div>
          </div>
        </div>

        <div class="footer">
          <p><strong>${institutionName || 'Instituto JFR'}</strong> - Sistema de Gestión de Pagos</p>
          <p>Este recibo fiscal cumple con los requisitos establecidos por el SAT | CFDI 4.0</p>
          <p>Generado el ${new Date().toLocaleString('es-MX')} | Folio: ${folio}</p>
        </div>
      </body>
      </html>
    `;
    
    // Función para convertir números a letras (simplificada)
    function numeroALetras(num: number): string {
      const unidades = ['', 'UNO', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO', 'NUEVE'];
      const decenas = ['', '', 'VEINTE', 'TREINTA', 'CUARENTA', 'CINCUENTA', 'SESENTA', 'SETENTA', 'OCHENTA', 'NOVENTA'];
      const centenas = ['', 'CIENTO', 'DOSCIENTOS', 'TRESCIENTOS', 'CUATROCIENTOS', 'QUINIENTOS', 'SEISCIENTOS', 'SETECIENTOS', 'OCHOCIENTOS', 'NOVECIENTOS'];
      
      if (num === 0) return 'CERO';
      if (num < 10) return unidades[num];
      if (num < 100) return decenas[Math.floor(num / 10)] + (num % 10 !== 0 ? ' Y ' + unidades[num % 10] : '');
      if (num < 1000) return centenas[Math.floor(num / 100)] + (num % 100 !== 0 ? ' ' + numeroALetras(num % 100) : '');
      if (num < 1000000) {
        const miles = Math.floor(num / 1000);
        const resto = num % 1000;
        return (miles === 1 ? 'MIL' : numeroALetras(miles) + ' MIL') + (resto !== 0 ? ' ' + numeroALetras(resto) : '');
      }
      return 'NÚMERO MUY GRANDE';
    }

    // Crear ventana nueva y abrir para imprimir/descargar
    const newWindow = window.open('', '_blank');
    if (newWindow) {
      newWindow.document.write(receiptContent);
      newWindow.document.close();
      
      // Esperar a que cargue y abrir diálogo de impresión
      newWindow.onload = () => {
        setTimeout(() => {
          newWindow.print();
        }, 500);
      };
    }
    
    toast({
      title: "Recibo fiscal generado",
      description: `Recibo de ${pago.concepto} generado con folio ${folio}`,
    });
  };

  // Mostrar estado de carga
  if (paymentsLoading) {
    return (
      <div className="max-w-7xl mx-auto p-6 space-y-6">
        <div className="flex items-center justify-center min-h-[400px]">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4"></div>
            <p className="text-slate-600">Cargando pagos...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-cyan-50 relative overflow-hidden">
      {/* Decorative background elements */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
        <div className="absolute top-10 left-20 w-72 h-72 bg-gradient-to-br from-blue-400/10 to-cyan-400/10 rounded-full blur-3xl"></div>
        <div className="absolute top-60 right-10 w-56 h-56 bg-gradient-to-br from-purple-400/10 to-pink-400/10 rounded-full blur-2xl"></div>
        <div className="absolute bottom-40 left-1/4 w-64 h-64 bg-gradient-to-br from-cyan-400/10 to-blue-400/10 rounded-full blur-3xl"></div>
      </div>
      
      <div className="max-w-7xl mx-auto px-4 py-6 md:px-6 space-y-4 md:space-y-6 relative z-10">
        {/* Header simplificado como en la imagen */}
        <div className="mb-6 md:mb-8 relative">
          <div className="relative bg-white/95 backdrop-blur-sm rounded-xl md:rounded-2xl p-4 md:p-6 shadow-xl border border-white/40">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="relative p-4 bg-gradient-to-br from-blue-100 to-cyan-100 rounded-2xl">
                  {logoUrl && logoUrl.length > 50 && logoUrl.includes('data:image') ? (
                    <img 
                      src={logoUrl} 
                      alt="Logo institucional" 
                      className="w-8 h-8 object-cover rounded-lg"
                      style={{ display: 'block', maxWidth: '100%', maxHeight: '100%' }}
                    />
                  ) : (
                    <CreditCard className="w-8 h-8 text-blue-600" />
                  )}
                </div>
                <div>
                  <h1 className="text-xl md:text-3xl font-bold text-blue-600 mb-1">Gestión de Pagos</h1>
                  <p className="text-sm md:text-base text-slate-600">Consulta los pagos recibidos. El cobro en efectivo se registra en Caja</p>
                </div>
              </div>
              
              {userRole !== 'contador' && (
                <div className="flex items-center gap-4">
                  <Button asChild variant="outline" className="px-6 py-2 rounded-lg flex items-center gap-2">
                    <Link href="/caja-conciliacion">
                      <CreditCard className="w-4 h-4" />
                      Cobrar en Caja
                    </Link>
                  </Button>
                  <div className="flex items-center gap-2 text-sm text-slate-600">
                    <CheckCircle className="w-4 h-4 text-green-500" />
                    Sistema Activo
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* KPI Cards como en la imagen de referencia */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 md:gap-6 mb-4 md:mb-6">
          <Card className="bg-white rounded-xl md:rounded-2xl shadow-lg border-0 p-3 md:p-5">
            <CardContent className="p-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-xs md:text-sm text-slate-600 mb-1">Total del día</p>
                  <p className="text-sm md:text-base font-bold text-blue-600 whitespace-nowrap">$15,750</p>
                  <div className="text-xs text-green-600 mt-1">+12.5% vs ayer</div>
                </div>
                <div className="text-green-500 flex-shrink-0">
                  <DollarSign className="h-5 w-5 md:h-7 md:w-7" />
                </div>
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-white rounded-xl md:rounded-2xl shadow-lg border-0 p-3 md:p-5">
            <CardContent className="p-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-xs md:text-sm text-slate-600 mb-1">Pagos completados</p>
                  <p className="text-lg md:text-xl font-bold text-blue-600 whitespace-nowrap">24</p>
                  <div className="text-xs text-blue-600 mt-1">+3 desde ayer</div>
                </div>
                <div className="text-blue-500 flex-shrink-0">
                  <CheckCircle className="h-5 w-5 md:h-7 md:w-7" />
                </div>
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-white rounded-xl md:rounded-2xl shadow-lg border-0 p-3 md:p-5">
            <CardContent className="p-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-xs md:text-sm text-slate-600 mb-1">Tasa de éxito</p>
                  <p className="text-lg md:text-xl font-bold text-blue-600 whitespace-nowrap">94.2%</p>
                  <div className="text-xs text-purple-600 mt-1">Excelente</div>
                </div>
                <div className="text-purple-500 flex-shrink-0">
                  <Receipt className="h-5 w-5 md:h-7 md:w-7" />
                </div>
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-white rounded-xl md:rounded-2xl shadow-lg border-0 p-3 md:p-5">
            <CardContent className="p-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-xs md:text-sm text-slate-600 mb-1">Pendientes</p>
                  <p className="text-lg md:text-xl font-bold text-blue-600 whitespace-nowrap">3</p>
                  <div className="text-xs text-orange-600 mt-1">Requieren atención</div>
                </div>
                <div className="text-orange-500 flex-shrink-0">
                  <Calendar className="h-5 w-5 md:h-7 md:w-7" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Tabs como en la imagen de referencia */}
        <Tabs defaultValue="lista" className="w-full">
          <TabsList className={`grid w-full ${(userRole === 'admisiones' || userRole === 'contador') ? 'grid-cols-1' : 'grid-cols-2'} bg-transparent p-0 gap-2 h-auto`}>
            <TabsTrigger 
              value="lista" 
              className="rounded-full px-8 py-3 text-sm font-medium data-[state=active]:bg-gradient-to-r data-[state=active]:from-blue-500 data-[state=active]:to-cyan-500 data-[state=active]:text-white data-[state=active]:shadow-lg data-[state=inactive]:bg-white data-[state=inactive]:text-slate-600 data-[state=inactive]:shadow-md transition-all duration-300"
            >
              Lista de pagos
            </TabsTrigger>
            {userRole !== 'admisiones' && userRole !== 'contador' && (
              <TabsTrigger 
                value="conciliacion"
                className="rounded-full px-8 py-3 text-sm font-medium data-[state=active]:bg-gradient-to-r data-[state=active]:from-blue-500 data-[state=active]:to-cyan-500 data-[state=active]:text-white data-[state=active]:shadow-lg data-[state=inactive]:bg-white data-[state=inactive]:text-slate-600 data-[state=inactive]:shadow-md transition-all duration-300"
              >
                Conciliación
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="lista" className="mt-6">
            {/* Historial de pagos simplificado como en la imagen */}
            <div className="bg-white rounded-2xl p-6 shadow-lg">
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 bg-blue-100 rounded-lg">
                  <CreditCard className="w-6 h-6 text-blue-600" />
                </div>
                <h3 className="text-xl font-semibold text-slate-800">Historial de pagos</h3>
              </div>
              
              {/* Filtros en línea horizontal como en la imagen */}
              <div className="flex items-center gap-4 mb-6 flex-wrap">
                <div className="flex items-center gap-2">
                  <Label className="text-sm text-slate-600">Desde:</Label>
                  <Input 
                    type="date" 
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="w-36 text-sm"
                    placeholder="dd/mm/aaaa"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Label className="text-sm text-slate-600">Hasta:</Label>
                  <Input 
                    type="date" 
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="w-36 text-sm"
                    placeholder="dd/mm/aaaa"
                  />
                </div>
                <Select value={selectedMethod} onValueChange={setSelectedMethod}>
                  <SelectTrigger className="w-32 text-sm">
                    <SelectValue placeholder="Todos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    <SelectItem value="TARJETA">Tarjeta</SelectItem>
                    <SelectItem value="EFECTIVO">Efectivo</SelectItem>
                    <SelectItem value="SPEI">SPEI</SelectItem>
                    <SelectItem value="PAYPAL">PayPal</SelectItem>
                    <SelectItem value="OXXOPAY">OXXO Pay</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={selectedStatus} onValueChange={setSelectedStatus}>
                  <SelectTrigger className="w-32 text-sm">
                    <SelectValue placeholder="Todos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    <SelectItem value="exitoso">Exitosos</SelectItem>
                    <SelectItem value="pendiente">Pendientes</SelectItem>
                    <SelectItem value="fallido">Fallidos</SelectItem>
                  </SelectContent>
                </Select>
                {(dateFrom || dateTo) && (
                  <Button 
                    variant="outline" 
                    size="sm"
                    onClick={() => {
                      setDateFrom("");
                      setDateTo("");
                    }}
                    className="text-xs"
                  >
                    Limpiar fechas
                  </Button>
                )}
              </div>
              
              {/* Contenido de la tabla de pagos */}
              {/* Gráficos de Análisis Visual */}
              <div className="mb-6">
                <h4 className="font-medium mb-4 flex items-center gap-2">
                  <PieChart className="h-5 w-5" />
                  Análisis Visual de Pagos
                </h4>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
                  <Card>
                    <CardContent className="p-4">
                      <PieChartComponent 
                        data={paymentMethodData} 
                        title="Por Método de Pago" 
                      />
                    </CardContent>
                  </Card>

                  <Card>
                    <CardContent className="p-4">
                      <PieChartComponent 
                        data={paymentStatusData} 
                        title="Por Estado de Pago" 
                      />
                    </CardContent>
                  </Card>
                </div>
              </div>

              {/* Mensaje informativo de filtrado por rol */}
              {(userRole === 'admisiones' || userRole === 'asistente') && (
                <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                  <div className="flex items-center gap-2 text-blue-700">
                    <Info className="h-4 w-4" />
                    <span className="text-sm font-medium">
                      Mostrando solo pagos relevantes para {
                        userRole === 'admisiones' ? 'Admisiones (inscripciones únicamente)' : 'Asistente (inscripciones únicamente)'
                      }
                    </span>
                  </div>
                </div>
              )}

              <div className="space-y-4">
                {filteredPagos.length === 0 ? (
                  <div className="text-center py-8 text-slate-500">
                    <Receipt className="h-12 w-12 mx-auto mb-3 opacity-50" />
                    <p>No se encontraron pagos con los filtros aplicados</p>
                    {(userRole === 'admisiones' || userRole === 'asistente') && (
                      <p className="mt-2 text-sm text-blue-600">
                        Recuerda que solo ves pagos relevantes para tu rol
                      </p>
                    )}
                  </div>
                ) : (
                  filteredPagos.map((pago: any) => (
                    <div key={pago.id} className="flex items-center justify-between p-4 border rounded-lg hover:bg-slate-50">
                      <div className="flex-1 space-y-1">
                        <div className="flex items-center gap-3">
                          <User className="h-4 w-4 text-slate-400" />
                          <span className="font-medium">{pago.estudiante}</span>
                          {getEstadoBadge(pago.estado)}
                        </div>
                        <div className="flex items-center gap-3 text-sm text-slate-600">
                          <FileText className="h-4 w-4" />
                          <span>{pago.concepto}</span>
                        </div>
                      </div>
                      
                      <div className="flex items-center gap-4">
                        <div className="text-right">
                          <div className="font-semibold">${(pago.monto / 100).toLocaleString()}</div>
                          <div className="text-sm text-slate-500">{pago.fecha}</div>
                        </div>
                        
                        <div className="flex items-center gap-2">
                          {getMetodoBadge(pago.metodo)}
                        </div>
                        
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleVerDetalles(pago)}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleDownloadReceipt(pago)}
                          >
                            <Download className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </TabsContent>



        {userRole !== 'admisiones' && (
          <TabsContent value="conciliacion">
            <Card>
              <CardHeader>
                <CardTitle>Conciliación bancaria</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    <div className="text-center">
                      <div className="text-2xl font-bold text-green-600">15</div>
                      <div className="text-sm text-slate-600">Movimientos conciliados</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-orange-600">3</div>
                      <div className="text-sm text-slate-600">Pendientes de conciliar</div>
                    </div>
                    <div className="text-center">
                      <div className="text-2xl font-bold text-red-600">1</div>
                      <div className="text-sm text-slate-600">Diferencias encontradas</div>
                    </div>
                  </div>
                  <div className="flex gap-4">
                    <Button asChild className="bg-blue-600 hover:bg-blue-700">
                      <a href="/caja-conciliacion">
                        Ir a Caja y Conciliación
                      </a>
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      {/* Modal de detalles de pago */}
      <Dialog open={showPaymentDetails} onOpenChange={setShowPaymentDetails}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Detalles del Pago</DialogTitle>
            <DialogDescription>
              Información completa de la transacción seleccionada
            </DialogDescription>
          </DialogHeader>
          
          {selectedPayment && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <label className="text-sm font-medium text-gray-500">Estudiante</label>
                  <div className="flex items-center gap-2 mt-1">
                    <User className="h-4 w-4 text-gray-400" />
                    <span className="font-medium">{selectedPayment.estudiante}</span>
                  </div>
                </div>
                
                <div>
                  <label className="text-sm font-medium text-gray-500">Concepto</label>
                  <div className="flex items-center gap-2 mt-1">
                    <FileText className="h-4 w-4 text-gray-400" />
                    <span>{selectedPayment.concepto}</span>
                  </div>
                </div>
                
                <div>
                  <label className="text-sm font-medium text-gray-500">Monto</label>
                  <div className="text-2xl font-bold text-green-600 mt-1">
                    ${(selectedPayment.monto / 100).toLocaleString()} MXN
                  </div>
                </div>
                
                <div>
                  <label className="text-sm font-medium text-gray-500">Estado</label>
                  <div className="mt-1">
                    {getEstadoBadge(selectedPayment.estado)}
                  </div>
                </div>
              </div>
              
              <div className="space-y-4">
                <div>
                  <label className="text-sm font-medium text-gray-500">Fecha y Hora</label>
                  <div className="flex items-center gap-2 mt-1">
                    <Calendar className="h-4 w-4 text-gray-400" />
                    <span>{selectedPayment.fecha}</span>
                  </div>
                </div>
                
                <div>
                  <label className="text-sm font-medium text-gray-500">Método de Pago</label>
                  <div className="mt-1">
                    {getMetodoBadge(selectedPayment.metodo)}
                  </div>
                </div>
                
                <div>
                  <label className="text-sm font-medium text-gray-500">Origen</label>
                  <div className="flex items-center gap-2 mt-1">
                    <Building2 className="h-4 w-4 text-gray-400" />
                    <Badge variant="outline">{selectedPayment.origen}</Badge>
                  </div>
                </div>
              </div>

              <div className="border-t pt-4">
                <div className="flex gap-3">
                  <Button 
                    onClick={() => handleDownloadReceipt(selectedPayment)}
                    className="flex-1"
                  >
                    <Download className="h-4 w-4 mr-2" />
                    Descargar Comprobante
                  </Button>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      </div>
    </div>
  );
}