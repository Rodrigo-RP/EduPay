import { schoolDate, SCHOOL_TIME_ZONE } from "@shared/school-date";
import { aHtml, escapeHtml, fechaCorta, logoSeguro, type ContenidoReporte } from "@shared/cobranza-reportes";
import { importeEnLetras } from "@shared/importe-en-letras";
import { leerExtractoCsv, type FilaExtracto } from "@shared/csv-bancario";
// Módulo 4: Caja y conciliación - Pagos manual, control bancario, conciliación automática
import { useState, useEffect, useMemo, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { StudentCombobox } from "@/components/student-combobox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useInstitution } from "@/hooks/use-institution";
import { 
  DollarSign, 
  Banknote, 
  FileCheck, 
  Clock, 
  CheckCircle, 
  AlertTriangle,
  Calculator,
  Download,
  Upload,
  RefreshCw
} from "lucide-react";

type ManualPaymentOptions = {
  students: Array<{
    id: number;
    nombre_completo: string;
    grado: string | null;
    id_referencia: string | null;
  }>;
  charges: Array<{
    id: number;
    student_id: number;
    concept_name: string;
    saldo_centavos: number;
  }>;
};

type BancoArchivo = "BBVA" | "Santander";

type ResultadoImportacionArchivo = {
  successful: number;
  skipped: number;
  failed: string[];
  parse_errors: Array<{
    linea_inicio: number;
    texto: string;
    razon: string;
  }>;
  committed: boolean;
  preview_token?: string;
  metadata?: {
    banco?: string;
    periodo_inicio?: string | null;
    periodo_fin?: string | null;
    total_abonos_centavos?: number;
  };
  mensaje?: string;
};

const mxn = (centavos: unknown) =>
  `$${((Number(centavos) || 0) / 100).toLocaleString("es-MX", { minimumFractionDigits: 2 })}`;

/** Resultado del arqueo: diferencia = efectivo contado - (efectivo registrado - devoluciones en efectivo). */
function textoDiferencia(centavos: number) {
  if (centavos === 0) return "Sin diferencia de efectivo.";
  return centavos > 0
    ? `Sobrante de efectivo: ${mxn(centavos)}.`
    : `Faltante de efectivo: ${mxn(Math.abs(centavos))}.`;
}

const PESTANAS_CAJA = ["efectivo", "bancarios", "conciliacion", "spei-importar", "archivo-bancario", "cierre"];

export default function CajaConciliacion() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { logoUrl, institutionName } = useInstitution();
  const [showReceiptOptions, setShowReceiptOptions] = useState(false);
  const [currentReceiptHTML, setCurrentReceiptHTML] = useState('');
  const [activeTab, setActiveTab] = useState(() => {
    // ?tab= abre la pantalla en esa pestaña (por ejemplo desde el Centro de Comandos).
    const t = new URLSearchParams(window.location.search).get("tab");
    return t && PESTANAS_CAJA.includes(t) ? t : "efectivo";
  });
  // El formulario de cobro en efectivo y su llave de idempotencia viven aquí, no en PagoEfectivo: ese componente se
  // define dentro de este y React lo vuelve a montar cada vez que esta página se renderiza (por ejemplo, al mostrar un
  // aviso tras un fallo de red). Si el estado estuviera dentro, el reintento perdería el monto y cobraría con otra llave.
  const [pagoForm, setPagoForm] = useState({
    estudiante_id: "",
    concepto_id: "",
    monto: "",
    recibido_por: "",
    observaciones: ""
  });
  // Formulario de cierre de caja y su confirmación: viven aquí por la misma razón que pagoForm.
  const [efectivoCapturado, setEfectivoCapturado] = useState("");
  const [observacionesCierre, setObservacionesCierre] = useState("");
  const [confirmarCierreAbierto, setConfirmarCierreAbierto] = useState(false);
  const pagoKey = useRef<{ firma: string; llave: string } | null>(null);
  // Alumno y cargo tal como se veían al cobrar: si el cobro se confirmó pero la respuesta se perdió, la lista de
  // pendientes ya no los trae y el recibo del reintento saldría sin nombre ni concepto.
  const pagoSnapshot = useRef<{ firma: string; student: any; charge: any } | null>(null);
  const fechaPagos = schoolDate();
  const { data: pagosEfectivoResumen = [] } = useQuery<any[]>({
    queryKey: [`/api/caja/pagos-efectivo?fecha=${fechaPagos}`],
    staleTime: 0,
  });
  const { data: estadisticasResumen } = useQuery<any>({
    queryKey: ["/api/caja/estadisticas-conciliacion"],
    staleTime: 0,
  });
  const efectivoDiaCentavos = pagosEfectivoResumen.reduce(
    (total, pago) => total + Number(pago.monto_centavos || 0),
    0,
  );
  const montoBancarioCentavos = Number(estadisticasResumen?.monto_total || 0);

  // Obtener información del usuario autenticado
  const { data: user } = useQuery<any>({
    queryKey: ["/api/auth/user"],
    retry: false,
  });

  // Función para obtener el nombre completo del usuario basado en su perfil
  const getUserDisplayName = () => {
    if (!user) return "";
    
    // Si hay nombre y apellido en el usuario, usarlos
    if (user.firstName && user.lastName) {
      return `${user.firstName} ${user.lastName}`;
    }
    
    // Si no, extraer nombre del email o usar el rol
    if (user.email) {
      const emailParts = user.email.split('@')[0];
      
      // Mapear roles a nombres más amigables
      const roleNames = {
        'admin': 'Administrador',
        'caja': 'Cajero',
        'contador': 'Contador',
        'admisiones': 'Admisiones',
        'asistente': 'Asistente',
        'super_admin': 'Super Admin'
      };
      
      // Si el email contiene un nombre específico, usarlo
      if (emailParts.includes('.')) {
        const nameParts = emailParts.split('.');
        return nameParts.map((part: string) => 
          part.charAt(0).toUpperCase() + part.slice(1)
        ).join(' ');
      }
      
      // Si no, usar el mapeo de roles
      return roleNames[user.role as keyof typeof roleNames] || user.role;
    }
    
    return user.role || "Usuario";
  };

  // Funciones de generación y compartir recibos (scope externo)
  const generatePDFFromHTML = async (htmlContent: string, filename: string) => {
    try {
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = htmlContent;
      tempDiv.style.position = 'absolute';
      tempDiv.style.left = '-9999px';
      tempDiv.style.top = '-9999px';
      tempDiv.style.width = '800px';
      tempDiv.style.backgroundColor = 'white';
      tempDiv.style.padding = '20px';
      document.body.appendChild(tempDiv);
      const html2canvas = await import('html2canvas');
      const canvas = await html2canvas.default(tempDiv, { scale: 2, useCORS: true, allowTaint: true, backgroundColor: 'white' });
      document.body.removeChild(tempDiv);
      return new Promise<Blob>((resolve) => {
        canvas.toBlob((blob) => { if (blob) resolve(blob); }, 'image/png');
      });
    } catch (error) {
      console.error('Error generando PDF:', error);
      throw error;
    }
  };

  const descargarReciboPng = async (htmlContent: string) => {
    try {
      const filename = `recibo-fiscal-${Date.now()}`;
      const blob = await generatePDFFromHTML(htmlContent, filename);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${filename}.png`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: "Recibo descargado", description: "El recibo se ha descargado como imagen PNG" });
    } catch (error) {
      console.error('Error descargando recibo:', error);
      toast({ title: "Error", description: "No se pudo generar la imagen del recibo", variant: "destructive" });
    }
  };

  // Registro de pagos manual
  const PagoEfectivo = () => {
    const fechaPagos = schoolDate();
    const { data: manualOptions, isLoading: opcionesLoading, isError: opcionesError } = useQuery<ManualPaymentOptions>({
      queryKey: ["/api/payments/manual-options"],
      staleTime: 0,
    });
    const { data: pagosEfectivo = [] } = useQuery<any[]>({
      queryKey: [`/api/caja/pagos-efectivo?fecha=${fechaPagos}`],
      staleTime: 0,
    });
    const students = manualOptions?.students || [];
    const charges = manualOptions?.charges || [];
    const selectedStudentId = Number(pagoForm.estudiante_id);
    const availableCharges = charges.filter((charge) => charge.student_id === selectedStudentId);

    // Establecer automáticamente el campo "Recibido por" cuando el usuario esté disponible
    useEffect(() => {
      if (user && !pagoForm.recibido_por) {
        setPagoForm(prev => ({
          ...prev,
          recibido_por: getUserDisplayName()
        }));
      }
    }, [user]);

    const generateFiscalReceiptHTML = (pagoData: any) => {
      const fechaEmision = new Date().toLocaleDateString('es-MX', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
      
      const logoRecibo = logoSeguro(logoUrl);
      const folioRecibo = `REC-${Date.now().toString().slice(-8)}`;
      const serie = "A";
      const numeroRecibo = `${serie}${folioRecibo}`;
      
      const receiptContent = `
  <!DOCTYPE html>
  <html lang="es">
  <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Recibo Fiscal - Edupay</title>
      <style>
          body {
              font-family: Arial, sans-serif;
              margin: 0;
              padding: 20px;
              background-color: #f5f5f5;
          }
          .receipt-container {
              max-width: 600px;
              margin: 0 auto;
              background: white;
              padding: 30px;
              border-radius: 10px;
              box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
          }
          .header {
              text-align: center;
              border-bottom: 2px solid #2563eb;
              padding-bottom: 20px;
              margin-bottom: 30px;
          }
          .logo-container {
              margin: 0 auto 15px auto;
              display: flex;
              justify-content: center;
          }
          .logo-circle {
              width: 80px;
              height: 80px;
              border-radius: 50%;
              background: linear-gradient(135deg, #2563eb, #1e40af);
              border: 3px solid #1e40af;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: center;
              box-shadow: 0 4px 8px rgba(37, 99, 235, 0.3);
          }
          .logo-text {
              color: white;
              font-weight: bold;
              font-size: 18px;
              font-family: Arial, sans-serif;
              letter-spacing: 1px;
          }
          .logo-subtext {
              color: #fbbf24;
              font-weight: bold;
              font-size: 8px;
              font-family: Arial, sans-serif;
              margin-top: 2px;
              letter-spacing: 0.5px;
          }
          .institution-logo {
              width: 80px;
              height: 80px;
              border-radius: 50%;
              object-fit: cover;
              border: 3px solid #1e40af;
              box-shadow: 0 4px 8px rgba(37, 99, 235, 0.3);
          }
          .header h1 {
              color: #2563eb;
              margin: 0;
              font-size: 24px;
          }
          .header p {
              color: #666;
              margin: 5px 0;
          }
          .receipt-info {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 20px;
              margin-bottom: 30px;
          }
          .info-block {
              background: #f8fafc;
              padding: 15px;
              border-radius: 8px;
              border-left: 4px solid #2563eb;
          }
          .info-block h3 {
              margin: 0 0 10px 0;
              color: #1e293b;
              font-size: 14px;
              font-weight: 600;
          }
          .info-block p {
              margin: 5px 0;
              color: #475569;
              font-size: 12px;
          }
          .payment-details {
              background: #f0f9ff;
              padding: 20px;
              border-radius: 8px;
              border: 1px solid #0ea5e9;
              margin-bottom: 30px;
          }
          .payment-details h3 {
              color: #0369a1;
              margin: 0 0 15px 0;
              font-size: 16px;
          }
          .detail-row {
              display: flex;
              justify-content: space-between;
              margin: 8px 0;
              font-size: 14px;
          }
          .detail-label {
              color: #475569;
              font-weight: 500;
          }
          .detail-value {
              color: #1e293b;
              font-weight: 600;
          }
          .amount-total {
              background: #dcfce7;
              padding: 15px;
              border-radius: 8px;
              border: 1px solid #16a34a;
              text-align: center;
              margin-bottom: 30px;
          }
          .amount-total h3 {
              color: #15803d;
              margin: 0;
              font-size: 18px;
          }
          .fiscal-info {
              background: #fef3c7;
              padding: 20px;
              border-radius: 8px;
              border: 1px solid #f59e0b;
              margin-bottom: 30px;
          }
          .fiscal-info h3 {
              color: #92400e;
              margin: 0 0 15px 0;
              font-size: 16px;
          }
          .fiscal-info p {
              margin: 5px 0;
              color: #78350f;
              font-size: 13px;
          }
          .footer {
              text-align: center;
              color: #6b7280;
              font-size: 12px;
              border-top: 1px solid #e5e7eb;
              padding-top: 20px;
          }
          .signature-section {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 40px;
              margin-top: 40px;
              text-align: center;
          }
          .signature-block {
              border-top: 1px solid #000;
              padding-top: 10px;
              font-size: 12px;
              color: #374151;
          }
          @media print {
              body { background: white; }
              .receipt-container { box-shadow: none; }
          }
      </style>
  </head>
  <body>
      <div class="receipt-container">
          <div class="header">
              <div class="logo-container">
                  ${logoRecibo
                    ? `<img class="institution-logo" src="${escapeHtml(logoRecibo)}" alt="Logo de la institución" />` 
                    : `<div class="logo-circle">
                          <div class="logo-text">ISP</div>
                          <div class="logo-subtext">EDUCACIÓN</div>
                       </div>`
                  }
              </div>
              <h1>COMPROBANTE DE PAGO</h1>
              <p>${escapeHtml(institutionName || 'Institución no configurada')}</p>
              <p>Generado después de confirmar el pago en Edupay</p>
          </div>
  
          <div class="receipt-info">
              <div class="info-block">
                  <h3>INFORMACIÓN DEL RECIBO</h3>
                  <p><strong>Folio:</strong> ${folioRecibo}</p>
                  <p><strong>Serie:</strong> ${serie}</p>
                  <p><strong>Número:</strong> ${numeroRecibo}</p>
                  <p><strong>Fecha de Emisión:</strong> ${fechaEmision}</p>
              </div>
              <div class="info-block">
                  <h3>INFORMACIÓN DEL ESTUDIANTE</h3>
                  <p><strong>Nombre:</strong> ${escapeHtml(pagoData.estudiante || 'No disponible')}</p>
                  <p><strong>Grado:</strong> ${escapeHtml(pagoData.grado || 'No disponible')}</p>
                  <p><strong>Matrícula:</strong> ${escapeHtml(pagoData.matricula || 'No disponible')}</p>
              </div>
          </div>
  
          <div class="payment-details">
              <h3>DETALLES DEL PAGO</h3>
              <div class="detail-row">
                  <span class="detail-label">Concepto:</span>
                  <span class="detail-value">${escapeHtml(pagoData.concepto || 'No disponible')}</span>
              </div>
              <div class="detail-row">
                  <span class="detail-label">Método de Pago:</span>
                  <span class="detail-value">${escapeHtml(pagoData.metodo || 'Efectivo')}</span>
              </div>
              <div class="detail-row">
                  <span class="detail-label">Forma de Pago:</span>
                  <span class="detail-value">${escapeHtml(pagoData.forma || 'Pago en una sola exhibición')}</span>
              </div>
              <div class="detail-row">
                  <span class="detail-label">Recibido por:</span>
                  <span class="detail-value">${escapeHtml(pagoData.recibido_por)}</span>
              </div>
              <div class="detail-row">
                  <span class="detail-label">Observaciones:</span>
                  <span class="detail-value">${escapeHtml(pagoData.observaciones || 'Ninguna')}</span>
              </div>
          </div>
  
          <div class="amount-total">
              <h3>TOTAL: $${pagoData.monto ? parseFloat(pagoData.monto).toLocaleString() : '0.00'} MXN</h3>
              <p>SON: ${importeEnLetras(Math.round((parseFloat(pagoData.monto) || 0) * 100))}</p>
          </div>
  
          <div class="fiscal-info">
              <h3>ESTADO FISCAL</h3>
              <p>Este comprobante acredita un pago confirmado por el sistema.</p>
              <p>No sustituye un CFDI; la factura se emite desde el flujo de facturación institucional.</p>
          </div>
  
          <div class="signature-section">
              <div class="signature-block">
                  <div><strong>Recibí de conformidad</strong></div>
                  <div>Padre/Madre/Tutor</div>
              </div>
              <div class="signature-block">
                  <div><strong>Autorizado por</strong></div>
                  <div>${escapeHtml(pagoData.recibido_por)}</div>
              </div>
          </div>
  
          <div class="footer">
              <p>Este comprobante fue generado electrónicamente por Edupay</p>
              <p>Fecha de generación: ${new Date().toLocaleString('es-MX')}</p>
          </div>
      </div>
  </body>
  </html>
      `;
  
      // Guardar HTML para el modal de opciones
      setCurrentReceiptHTML(receiptContent);
      setShowReceiptOptions(true);
      
      return receiptContent;
    };

    const handleRegistrarPagoEfectivo = () => {
      // Validar que los campos requeridos estén completos
      if (!pagoForm.estudiante_id || !pagoForm.concepto_id || !pagoForm.monto) {
        toast({
          title: "Campos requeridos",
          description: "Por favor completa todos los campos obligatorios",
          variant: "destructive",
        });
        return;
      }

      const firma = [pagoForm.estudiante_id, pagoForm.concepto_id, pagoForm.monto].join("|");
      if (!pagoKey.current || pagoKey.current.firma !== firma) {
        const aleatorio = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        pagoKey.current = { firma, llave: `caja-${aleatorio}` };
      }

      const alumnoActual = students.find((item) => item.id === Number(pagoForm.estudiante_id));
      const cargoActual = charges.find((item) => item.id === Number(pagoForm.concepto_id));
      if (alumnoActual && cargoActual) pagoSnapshot.current = { firma, student: alumnoActual, charge: cargoActual };

      registrarPagoEfectivo.mutate({
        ...pagoForm,
        idempotency_key: pagoKey.current.llave,
        charge_id: Number(pagoForm.concepto_id),
      });
    };

    const registrarPagoEfectivo = useMutation({
      mutationFn: async (data: any) => {
        const response = await apiRequest("/api/caja/pago-efectivo", {
          method: "POST",
          body: JSON.stringify(data),
        });
        return response.json();
      },
      onSuccess: (result: any, submitted: any) => {
        if (!result?.payment_id) {
          toast({
            title: "Pago no registrado",
            description: result?.message || "El sistema no confirmó un pago para el cargo seleccionado.",
            variant: "destructive",
          });
          return;
        }
        const firmaEnviada = [submitted.estudiante_id, submitted.concepto_id, submitted.monto].join("|");
        const instantanea = pagoSnapshot.current?.firma === firmaEnviada ? pagoSnapshot.current : null;
        const student = instantanea?.student ?? students.find((item) => item.id === Number(submitted.estudiante_id));
        const charge = instantanea?.charge ?? charges.find((item) => item.id === Number(submitted.charge_id));
        generateFiscalReceiptHTML({
          estudiante: student?.nombre_completo,
          grado: student?.grado,
          matricula: student?.id_referencia,
          concepto: charge?.concept_name,
          metodo: "Efectivo",
          forma: "Pago en una sola exhibición",
          monto: (Number(result.monto_centavos) / 100).toFixed(2),
          recibido_por: submitted.recibido_por,
          observaciones: submitted.observaciones,
        });
        toast({
          title: "Pago registrado",
          description: "El pago fue confirmado y el comprobante está listo.",
        });
        pagoKey.current = null; // el cobro quedó registrado: el siguiente cobro es una operación nueva
        pagoSnapshot.current = null;
        setPagoForm({
          estudiante_id: "",
          concepto_id: "",
          monto: "",
          recibido_por: getUserDisplayName(),
          observaciones: "",
        });
        queryClient.invalidateQueries({ queryKey: ["/api/caja"] });
        queryClient.invalidateQueries({ queryKey: [`/api/caja/pagos-efectivo?fecha=${fechaPagos}`] });
        queryClient.invalidateQueries({ queryKey: ["/api/payments/manual-options"] });
      },
      onError: (error: any) => {
        const msg = error?.message ?? "";
        const body = msg.includes(": ") ? msg.slice(msg.indexOf(": ") + 2) : msg;
        toast({
          title: "Error al registrar pago",
          description: body || "No se pudo procesar el pago en efectivo",
          variant: "destructive",
        });
      },
    });

    return (
      <div className="space-y-6">
        <Card className="bg-white rounded-2xl shadow-lg border-0">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-3 text-green-600 text-xl">
              <div className="p-3 bg-green-100 rounded-xl">
                <Banknote className="w-5 h-5" />
              </div>
              Registro de pago en efectivo
            </CardTitle>
          </CardHeader>
          <CardContent>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
                <Label htmlFor="estudiante">Estudiante</Label>
                <StudentCombobox
                  id="estudiante"
                  students={students}
                  value={pagoForm.estudiante_id}
                  onChange={(value) => setPagoForm({ ...pagoForm, estudiante_id: value, concepto_id: "", monto: "" })}
                  placeholder="Buscar estudiante..."
                  isLoading={opcionesLoading}
                  errorText={opcionesError ? "No se pudo cargar la lista de alumnos con cargos pendientes; recarga la página" : undefined}
                  emptyText="No hay alumnos con cargos pendientes por cobrar"
                  testIdPrefix="manual-payment-student"
                />
              </div>

          <div>
                <Label htmlFor="concepto">Concepto a pagar</Label>
                <Select
                  value={pagoForm.concepto_id}
                  disabled={!pagoForm.estudiante_id}
                  onValueChange={(value) => {
                    const charge = availableCharges.find((item) => item.id === Number(value));
                    setPagoForm({
                      ...pagoForm,
                      concepto_id: value,
                      monto: charge ? (charge.saldo_centavos / 100).toFixed(2) : pagoForm.monto,
                    });
                  }}
                >
                  <SelectTrigger id="concepto">
                    <SelectValue placeholder={pagoForm.estudiante_id ? "Seleccionar cargo pendiente..." : "Primero selecciona un estudiante"} />
                  </SelectTrigger>
                  <SelectContent>
                    {availableCharges.map((charge) => (
                      <SelectItem key={charge.id} value={String(charge.id)} data-testid={`manual-payment-charge-${charge.id}`}>
                        {charge.concept_name} — ${(charge.saldo_centavos / 100).toFixed(2)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

          <div>
                <Label htmlFor="monto">Monto recibido (MXN)</Label>
                <Input
                  id="monto"
                  type="number"
                  value={pagoForm.monto}
                  onChange={(e) => setPagoForm({...pagoForm, monto: e.target.value})}
                  placeholder="0.00"
                />
              </div>

          <div>
                <Label htmlFor="recibido_por">Recibido por</Label>
                <Input
                  id="recibido_por"
                  value={pagoForm.recibido_por}
                  onChange={(e) => setPagoForm({...pagoForm, recibido_por: e.target.value})}
                  placeholder="Nombre del cajero"
                />
              </div>
            </div>

        <div className="mt-4">
              <Label htmlFor="observaciones">Observaciones</Label>
              <textarea 
                id="observaciones"
                className="w-full p-2 border rounded"
                rows={2}
                value={pagoForm.observaciones}
                onChange={(e) => setPagoForm({...pagoForm, observaciones: e.target.value})}
                placeholder="Observaciones adicionales..."
              />
            </div>

            <Button 
              onClick={handleRegistrarPagoEfectivo}
              disabled={registrarPagoEfectivo.isPending}
              className="w-full mt-4 bg-green-600 hover:bg-green-700"
            >
              <Banknote className="w-4 h-4 mr-2" />
              Registrar pago y emitir recibo
            </Button>
          </CardContent>
        </Card>

        {/* Pagos en efectivo del día */}
        <Card>
          <CardHeader>
            <CardTitle>Pagos en efectivo del día</CardTitle>
          </CardHeader>
          <CardContent>
        <div className="space-y-3">
              {pagosEfectivo.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No hay pagos en efectivo confirmados para este día.
                </p>
              ) : pagosEfectivo.map((pago) => (
            <div key={pago.id} className="flex items-center justify-between p-3 bg-slate-50 rounded">
              <div>
                <div className="font-medium">{pago.estudiante}</div>
                <div className="text-sm text-slate-600">
                  {new Date(pago.created_at).toLocaleTimeString("es-MX", { timeZone: SCHOOL_TIME_ZONE, hour: "2-digit", minute: "2-digit" })} • {pago.concepto}
                </div>
                <div className="text-xs text-slate-500">Pago confirmado</div>
                  </div>
              <div className="text-right">
                <div className="font-semibold">${(Number(pago.monto_centavos) / 100).toLocaleString("es-MX", { minimumFractionDigits: 2 })}</div>
                    <Badge variant="secondary">Registrado</Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  };

  // PagoEfectivo se define dentro de esta página, así que cada render de la página crea una función nueva y React
  // desmontaba y montaba la pestaña (cerrando el buscador de alumno o el selector de cargo a media selección).
  // Este envoltorio tiene identidad fija y llama siempre a la versión más reciente: no se remonta y sigue viendo
  // los datos actuales de la página.
  const pagoEfectivoRef = useRef(PagoEfectivo);
  pagoEfectivoRef.current = PagoEfectivo;
  const PagoEfectivoEstable = useMemo(() => function PagoEfectivoEstable() { return pagoEfectivoRef.current(); }, []);

  // Control de pagos bancarios
  const PagosBancarios = () => {
    const { data: movimientosBanco } = useQuery({
      queryKey: ["/api/caja/movimientos-banco"],
    });

    const [transferenciasForm, setTransferenciasForm] = useState({
      referencia: "",
      monto: "",
      fecha: "",
      concepto: "",
      nombre: "",
      clabe: ""
    });

    const registrarTransferencia = useMutation({
      mutationFn: async (data: any) => {
        const response = await apiRequest("/api/caja/transferencia-manual", {
          method: "POST",
          body: JSON.stringify({
            fecha: data.fecha,
            referencia: data.referencia,
            monto: data.monto,
            descripcion: data.concepto,
            nombre: data.nombre.trim() || undefined,
            clabe: data.clabe.replace(/[\s-]/g, "") || undefined,
            tipo: "credito",
          }),
        });
        return response.json();
      },
      onSuccess: (result: any) => {
        toast({
          title: "Transferencia registrada",
          description: result?.transaccion?.referencia
            ? `Movimiento ${result.transaccion.referencia} registrado y pendiente de conciliación.`
            : "El movimiento bancario se registró y quedó pendiente de conciliación.",
        });
        setTransferenciasForm({ referencia: "", monto: "", fecha: "", concepto: "", nombre: "", clabe: "" });
        queryClient.invalidateQueries({ queryKey: ["/api/caja/movimientos-banco"] });
        queryClient.invalidateQueries({ queryKey: ["/api/caja/estadisticas-conciliacion"] });
      },
      onError: (error: any) => {
        const msg = error?.message ?? "";
        const body = msg.includes(": ") ? msg.slice(msg.indexOf(": ") + 2) : msg;
        toast({
          title: "Error al registrar transferencia",
          description: body || "No se pudo registrar la transferencia bancaria",
          variant: "destructive",
        });
      },
    });

    return (
      <div className="space-y-6">
        <Card className="bg-white rounded-2xl shadow-lg border-0">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-3 text-blue-600 text-xl">
              <div className="p-3 bg-blue-100 rounded-xl">
                <FileCheck className="w-5 h-5" />
              </div>
              Registro de transferencias bancarias
            </CardTitle>
          </CardHeader>
          <CardContent>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
                <Label htmlFor="referencia">Referencia bancaria</Label>
                <Input
                  id="referencia"
                  value={transferenciasForm.referencia}
                  onChange={(e) => setTransferenciasForm({...transferenciasForm, referencia: e.target.value})}
                  placeholder="REF123456789"
                />
              </div>

          <div>
                <Label htmlFor="monto_banco">Monto transferido</Label>
                <Input
                  id="monto_banco"
                  type="number"
                  value={transferenciasForm.monto}
                  onChange={(e) => setTransferenciasForm({...transferenciasForm, monto: e.target.value})}
                  placeholder="0.00"
                />
              </div>

          <div>
                <Label htmlFor="fecha_transferencia">Fecha de transferencia</Label>
                <Input
                  id="fecha_transferencia"
                  type="date"
                  value={transferenciasForm.fecha}
                  onChange={(e) => setTransferenciasForm({...transferenciasForm, fecha: e.target.value})}
                />
              </div>

          <div>
                <Label htmlFor="descripcion_transferencia">Descripción del movimiento</Label>
                <Input
                  id="descripcion_transferencia"
                  value={transferenciasForm.concepto}
                  onChange={(e) => setTransferenciasForm({...transferenciasForm, concepto: e.target.value})}
                  placeholder="Ej. Transferencia identificada en ventanilla"
                />
              </div>

          <div>
                <Label htmlFor="nombre_ordenante_transferencia">Nombre del ordenante (opcional)</Label>
                <Input
                  id="nombre_ordenante_transferencia"
                  value={transferenciasForm.nombre}
                  maxLength={255}
                  onChange={(e) => setTransferenciasForm({...transferenciasForm, nombre: e.target.value})}
                  placeholder="Como aparece en el banco"
                />
              </div>

          <div>
                <Label htmlFor="clabe_ordenante_transferencia">CLABE del ordenante (opcional)</Label>
                <Input
                  id="clabe_ordenante_transferencia"
                  inputMode="numeric"
                  maxLength={22}
                  value={transferenciasForm.clabe}
                  onChange={(e) => setTransferenciasForm({...transferenciasForm, clabe: e.target.value})}
                  placeholder="18 dígitos"
                />
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Con el nombre y la CLABE de quien transfiere, la conciliación automática puede identificar a la familia; sin ellos solo compara el monto.
            </p>

            <Button 
              onClick={() => {
                if (!transferenciasForm.referencia || !transferenciasForm.monto || !transferenciasForm.fecha || !transferenciasForm.concepto) {
                  toast({
                    title: "Campos requeridos",
                    description: "Captura fecha, referencia, monto y descripción del movimiento.",
                    variant: "destructive",
                  });
                  return;
                }
                if (transferenciasForm.clabe.trim() && !/^\d{18}$/.test(transferenciasForm.clabe.replace(/[\s-]/g, ""))) {
                  toast({
                    title: "CLABE no válida",
                    description: "La CLABE del ordenante debe tener 18 dígitos.",
                    variant: "destructive",
                  });
                  return;
                }
                registrarTransferencia.mutate(transferenciasForm);
              }}
              disabled={registrarTransferencia.isPending}
              className="w-full mt-4"
            >
              Registrar transferencia manual
            </Button>
          </CardContent>
        </Card>

        {/* Movimientos bancarios recientes */}
        <Card>
          <CardHeader>
            <CardTitle>Movimientos bancarios recientes</CardTitle>
            {Array.isArray(movimientosBanco) && movimientosBanco.length >= 100 && (
              <p className="text-xs text-slate-500">Se muestran los 100 movimientos más recientes.</p>
            )}
          </CardHeader>
          <CardContent>
        <div className="space-y-2">
              {(Array.isArray(movimientosBanco) ? movimientosBanco : []).length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">
                  No hay movimientos bancarios registrados.
                </p>
              ) : (movimientosBanco as any[]).map((movimiento) => (
            <div key={movimiento.id} className="flex items-center justify-between p-3 border rounded">
              <div>
                <div className="font-medium">{movimiento.referencia}</div>
                <div className="text-sm text-slate-600">{fechaCorta(movimiento.fecha)} • {movimiento.descripcion}</div>
                {movimiento.nombre_ordenante ? (
                  <div className="text-xs text-slate-500">Ordenante: {movimiento.nombre_ordenante}</div>
                ) : null}
                  </div>
              <div className="flex items-center gap-3">
                <div className="text-right">
                  <div className="font-semibold">${(Number(movimiento.monto_centavos) / 100).toLocaleString("es-MX", { minimumFractionDigits: 2 })}</div>
                    </div>
                    {movimiento.tipo === "debito" ? <Badge variant="outline">Débito</Badge> : null}
                    <Badge variant={movimiento.estado_conciliacion === "conciliado" ? "default" : "secondary"}>
                      {movimiento.estado_conciliacion === "conciliado"
                        ? "Conciliado"
                        : movimiento.estado_conciliacion === "no_identificado" ? "Sin identificar" : "Pendiente"}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    );
  };

  // ── Importador SPEI — pegado de extracto bancario CSV ─────────────────────
  const ImportadorSPEI = () => {
    const { data: currentUser } = useQuery<any>({ queryKey: ["/api/auth/user"] });
    // Sin campus en la sesión no se consulta ni se concilia (antes caía al campus 1).
    const campusId: number | undefined = (currentUser as any)?.campus_id ?? undefined;
    const [csvTexto, setCsvTexto] = useState("");
    const [transacciones, setTransacciones] = useState<FilaExtracto[]>([]);
    const [omitidas, setOmitidas] = useState(0);
    const [parseado, setParseado] = useState(false);
    const [seleccionadas, setSeleccionadas] = useState<Set<number>>(new Set());

    const { data: txImportadas } = useQuery<any[]>({
      queryKey: ["/api/conciliacion/transacciones", campusId],
      enabled: Boolean(campusId),
    });

    const importar = useMutation({
      mutationFn: async (data: any) => {
        const response = await apiRequest("/api/conciliacion/importar", {
          method: "POST",
          body: JSON.stringify(data),
        });
        return response.json();
      },
      onSuccess: (result: any) => {
        toast({ title: "Importación confirmada", description: result?.mensaje || "Las transacciones se importaron correctamente." });
        setCsvTexto(""); setTransacciones([]); setParseado(false); setSeleccionadas(new Set());
        queryClient.invalidateQueries({ queryKey: ["/api/conciliacion/transacciones"] });
        queryClient.invalidateQueries({ queryKey: ["/api/caja/movimientos-banco"] });
        queryClient.invalidateQueries({ queryKey: ["/api/caja/estadisticas-conciliacion"] });
      },
      onError: (error: any) => {
        const msg = error?.message ?? "";
        const detalle = msg.includes(": ") ? msg.slice(msg.indexOf(": ") + 2) : msg;
        toast({ title: "Error al importar", description: detalle || "No se importó ningún movimiento.", variant: "destructive" });
      },
    });

    const autoMatch = useMutation({
      mutationFn: async () => {
        const response = await apiRequest(`/api/conciliacion/auto-match/${campusId}`, {
          method: "POST",
          body: JSON.stringify({}),
        });
        return response.json();
      },
      onSuccess: (result: any) => {
        toast({
          title: "Conciliación automática completada",
          description: `${Number(result?.conciliados) || 0} transacciones conciliadas y ${Number(result?.en_revision) || 0} enviadas a revisión.`,
        });
        queryClient.invalidateQueries({ queryKey: ["/api/conciliacion/transacciones"] });
        queryClient.invalidateQueries({ queryKey: ["/api/caja/movimientos-banco"] });
        queryClient.invalidateQueries({ queryKey: ["/api/caja/estadisticas-conciliacion"] });
      },
    });

    const parsearCSV = () => {
      const { filas, omitidas: sinColumnas } = leerExtractoCsv(csvTexto);
      setTransacciones(filas);
      setOmitidas(sinColumnas);
      setSeleccionadas(new Set(filas.map((_, i) => i)));
      setParseado(true);
    };

    const toggleSeleccion = (i: number) => setSeleccionadas(s => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n; });

    const importarSeleccionadas = () => {
      const txsFiltradas = transacciones
        .filter((_, i) => seleccionadas.has(i))
        .map(({ fecha, descripcion, monto, tipo, referencia, nombre, clabe }) => ({ fecha, descripcion, monto, tipo, referencia, nombre, clabe }));
      importar.mutate({ transacciones: txsFiltradas });
    };

    const pendientes = (txImportadas || []).filter(t => t.estado_conciliacion === "pendiente").length;
    const conciliadas = (txImportadas || []).filter(t => t.estado_conciliacion === "conciliado").length;

    return (
      <div className="space-y-5">
        {/* KPIs del banco */}
        <div className="grid grid-cols-3 gap-4">
          {[
            { label: "Importadas total", value: (txImportadas || []).length, color: "text-slate-700" },
            { label: "Pendientes conciliar", value: pendientes, color: "text-amber-600" },
            { label: "Conciliadas", value: conciliadas, color: "text-green-600" },
          ].map((k, i) => (
            <div key={i} className="bg-white rounded-xl border p-4 text-center">
              <p className={`text-2xl font-bold ${k.color}`}>{k.value}</p>
              <p className="text-xs text-slate-500 mt-1">{k.label}</p>
            </div>
          ))}
        </div>

        {/* Importador de extracto */}
        <div className="bg-white rounded-xl border p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-slate-800 flex items-center gap-2">
              <Upload className="w-4 h-4 text-teal-600" />
              Pegar extracto bancario CSV
            </h3>
            {pendientes > 0 && (
              <Button className="bg-teal-600 hover:bg-teal-700 gap-2" onClick={() => autoMatch.mutate()} disabled={autoMatch.isPending || !campusId}>
                <RefreshCw className={`w-4 h-4 ${autoMatch.isPending ? "animate-spin" : ""}`} />
                {autoMatch.isPending ? "Conciliando..." : `Auto-conciliar ${pendientes} pendientes`}
              </Button>
            )}
          </div>
          <p className="text-xs text-slate-500">Formato: fecha,descripcion,monto,referencia,nombre_ordenante,clabe_ordenante (primera fila = encabezados)</p>
          <textarea
            className="w-full h-28 text-sm font-mono border rounded-lg p-3 resize-none focus:outline-none focus:ring-2 focus:ring-teal-400"
            placeholder={"fecha,descripcion,monto,referencia,nombre,clabe\n2025-05-30,PAGO COLEGIATURA MAYO,3500.00,REF001,JUAN PEREZ,012345678901234567"}
            value={csvTexto}
            onChange={e => { setCsvTexto(e.target.value); setParseado(false); }}
          />
          <div className="flex gap-3">
            <Button variant="outline" onClick={parsearCSV} disabled={!csvTexto.trim()}>
              Analizar CSV
            </Button>
            {parseado && (
              <Button className="bg-teal-600 hover:bg-teal-700" onClick={importarSeleccionadas} disabled={seleccionadas.size === 0 || importar.isPending}>
                {importar.isPending ? "Importando..." : `Importar ${seleccionadas.size} transacciones`}
              </Button>
            )}
          </div>
        </div>

        {/* Preview de transacciones parseadas */}
        {parseado && transacciones.length > 0 && (
          <div className="bg-white rounded-xl border overflow-hidden">
            <div className="p-3 bg-teal-50 border-b flex items-center justify-between">
              <span className="text-sm font-semibold text-teal-800">{transacciones.length} transacciones detectadas</span>
              {(omitidas > 0 || transacciones.some((tx) => tx.avisos.length > 0)) && (
                <span className="text-xs text-amber-700">
                  {omitidas > 0 ? `${omitidas} fila(s) omitidas por tener menos de 3 columnas. ` : ""}
                  {transacciones.some((tx) => tx.avisos.length > 0) ? "Revisa la columna Aviso: el sistema rechazará esas filas." : ""}
                </span>
              )}
              <div className="flex gap-2">
                <button className="text-xs text-teal-600 underline" onClick={() => setSeleccionadas(new Set(transacciones.map((_, i) => i)))}>Seleccionar todas</button>
                <button className="text-xs text-slate-500 underline" onClick={() => setSeleccionadas(new Set())}>Ninguna</button>
              </div>
            </div>
            <div className="overflow-x-auto max-h-64">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 sticky top-0">
                  <tr>
                    <th className="p-2 text-left w-8"></th>
                    <th className="p-2 text-left">Fecha</th>
                    <th className="p-2 text-left">Descripción</th>
                    <th className="p-2 text-right">Monto</th>
                    <th className="p-2 text-left">Referencia</th>
                    <th className="p-2 text-left">Ordenante</th>
                    <th className="p-2 text-left">Aviso</th>
                  </tr>
                </thead>
                <tbody>
                  {transacciones.map((tx, i) => (
                    <tr key={i} className={`border-b ${seleccionadas.has(i) ? "bg-teal-50" : "opacity-50"}`}>
                      <td className="p-2"><input type="checkbox" checked={seleccionadas.has(i)} onChange={() => toggleSeleccion(i)} /></td>
                      <td className="p-2">{tx.fecha}</td>
                      <td className="p-2 max-w-[200px] truncate">{tx.descripcion}</td>
                      <td className={`p-2 text-right font-semibold ${tx.tipo === "credito" ? "text-green-700" : "text-red-700"}`}>${Math.abs(Number(tx.monto) || 0).toLocaleString("es-MX", { minimumFractionDigits: 2 })}</td>
                      <td className="p-2">{tx.referencia}</td>
                      <td className="p-2">{tx.nombre}</td>
                      <td className="p-2 text-amber-700">{tx.avisos.join("; ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Lista de transacciones importadas */}
        {(txImportadas || []).length > 0 && (
          <div className="bg-white rounded-xl border overflow-hidden">
            <div className="p-3 bg-slate-50 border-b"><span className="font-semibold text-sm text-slate-700">Historial de transacciones importadas</span></div>
            <div className="overflow-x-auto max-h-72">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 sticky top-0">
                  <tr>
                    <th className="p-2 text-left">Fecha</th>
                    <th className="p-2 text-left">Descripción</th>
                    <th className="p-2 text-right">Monto</th>
                    <th className="p-2 text-left">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {(txImportadas || []).slice(0, 50).map((tx: any, i: number) => (
                    <tr key={i} className="border-b hover:bg-slate-50">
                      <td className="p-2">{tx.fecha}</td>
                      <td className="p-2 max-w-[220px] truncate">{tx.descripcion}</td>
                      <td className={`p-2 text-right font-semibold ${tx.monto_centavos > 0 ? "text-green-700" : "text-red-700"}`}>${((tx.monto_centavos || 0) / 100).toLocaleString("es-MX", { minimumFractionDigits: 2 })}</td>
                      <td className="p-2">
                        <span className={`px-2 py-0.5 rounded text-xs font-medium ${tx.estado_conciliacion === "conciliado" ? "bg-green-100 text-green-700" : tx.estado_conciliacion === "no_identificado" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>
                          {tx.estado_conciliacion === "conciliado" ? "✓ Conciliado" : tx.estado_conciliacion === "no_identificado" ? "Sin match" : "Pendiente"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  };

  // ── Importador de archivo bancario — BBVA PDF / Santander XML ─────────────
  const ImportadorEstadoCuenta = useMemo(() => {
    const ImportadorEstadoCuentaEstable = () => {
    const [banco, setBanco] = useState<BancoArchivo>("BBVA");
    const [archivo, setArchivo] = useState<File | null>(null);
    const [preview, setPreview] = useState<ResultadoImportacionArchivo | null>(null);
    const [resultado, setResultado] = useState<ResultadoImportacionArchivo | null>(null);
    const [confirmacionAbierta, setConfirmacionAbierta] = useState(false);

    const formato = banco === "BBVA"
      ? { extension: ".pdf", accept: ".pdf,application/pdf", ayuda: "Estado de cuenta BBVA en PDF con texto seleccionable." }
      : { extension: ".xml", accept: ".xml,text/xml,application/xml", ayuda: "CFDI de estado de cuenta Santander en XML con addenda EstadoDeCuentaBancario." };

    const obtenerMensajeError = (error: unknown) => {
      const raw = error instanceof Error ? error.message : "No se pudo procesar el archivo";
      const jsonStart = raw.indexOf("{");
      if (jsonStart >= 0) {
        try {
          const parsed = JSON.parse(raw.slice(jsonStart));
          if (parsed?.message) return String(parsed.message);
        } catch {}
      }
      return raw;
    };

    const enviarArchivo = async (dryRun: boolean): Promise<ResultadoImportacionArchivo> => {
      if (!archivo) throw new Error("Selecciona un archivo bancario");

      const extensionValida = archivo.name.toLowerCase().endsWith(formato.extension);
      if (!extensionValida) {
        throw new Error(`Para ${banco} selecciona un archivo ${formato.extension.toUpperCase()}`);
      }

      const form = new FormData();
      // El endpoint conserva "pdf" como nombre histórico del campo multipart.
      form.append("pdf", archivo, archivo.name);
      if (!dryRun) {
        if (!preview?.preview_token) {
          throw new Error("La vista previa ya no es válida; analiza nuevamente el archivo");
        }
        form.append("preview_token", preview.preview_token);
      }
      const token = localStorage.getItem("auth_token");
      const params = new URLSearchParams({
        banco,
        dry_run: dryRun ? "true" : "false",
      });
      const response = await fetch(`/api/conciliacion/importar-pdf?${params.toString()}`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
        credentials: "include",
      });
      const body = await response.json().catch(() => ({ message: response.statusText }));
      if (!response.ok) {
        throw new Error(`${response.status}: ${JSON.stringify(body)}`);
      }
      return body as ResultadoImportacionArchivo;
    };

    const previewMutation = useMutation({
      mutationFn: () => enviarArchivo(true),
      onSuccess: (data) => {
        setPreview(data);
        setResultado(null);
        toast({
          title: "Vista previa lista",
          description: "Revisa los contadores antes de confirmar. Todavía no se guardó ningún movimiento.",
        });
      },
      onError: (error) => {
        setPreview(null);
        toast({
          title: "No se pudo analizar el archivo",
          description: obtenerMensajeError(error),
          variant: "destructive",
        });
      },
    });

    const commitMutation = useMutation({
      mutationFn: () => enviarArchivo(false),
      onSuccess: (data) => {
        setResultado(data);
        setConfirmacionAbierta(false);
        queryClient.invalidateQueries({ queryKey: ["/api/conciliacion/transacciones"] });
        queryClient.invalidateQueries({ queryKey: ["/api/caja/movimientos-banco"] });
        queryClient.invalidateQueries({ queryKey: ["/api/caja/estadisticas-conciliacion"] });
        toast({
          title: "Importación confirmada",
          description: `${data.successful} importadas, ${data.skipped} omitidas y ${data.failed.length} fallidas.`,
        });
      },
      onError: (error) => {
        setConfirmacionAbierta(false);
        toast({
          title: "No se pudo confirmar la importación",
          description: obtenerMensajeError(error),
          variant: "destructive",
        });
      },
    });

    const cambiarBanco = (value: BancoArchivo) => {
      setBanco(value);
      setArchivo(null);
      setPreview(null);
      setResultado(null);
    };

    const cambiarArchivo = (file: File | null) => {
      setArchivo(file);
      setPreview(null);
      setResultado(null);
    };

    const ResumenResultado = ({
      data,
      titulo,
      final,
    }: {
      data: ResultadoImportacionArchivo;
      titulo: string;
      final: boolean;
    }) => (
      <div className={`rounded-xl border overflow-hidden ${final ? "border-green-200" : "border-blue-200"}`}>
        <div className={`px-4 py-3 border-b ${final ? "bg-green-50 border-green-200" : "bg-blue-50 border-blue-200"}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className={`font-semibold ${final ? "text-green-800" : "text-blue-800"}`}>{titulo}</h4>
            <Badge variant={data.committed ? "default" : "secondary"}>
              {data.committed ? "Guardado en movimientos bancarios" : "Vista previa — sin cambios"}
            </Badge>
          </div>
          {data.metadata && (
            <p className="text-xs text-slate-600 mt-1">
              {data.metadata.banco || banco}
              {data.metadata.periodo_inicio || data.metadata.periodo_fin
                ? ` · Periodo ${data.metadata.periodo_inicio || "—"} a ${data.metadata.periodo_fin || "—"}`
                : ""}
            </p>
          )}
        </div>
        <div className="p-4 space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: final ? "Importadas" : "Se importarían", value: data.successful, color: "text-green-700" },
              { label: "Omitidas", value: data.skipped, color: "text-amber-700" },
              { label: "Fallidas", value: data.failed.length, color: "text-red-700" },
              { label: "Errores de parseo", value: data.parse_errors.length, color: "text-red-700" },
            ].map((item) => (
              <div key={item.label} className="rounded-lg bg-slate-50 border p-3 text-center">
                <p className={`text-2xl font-bold ${item.color}`}>{item.value}</p>
                <p className="text-xs text-slate-600">{item.label}</p>
              </div>
            ))}
          </div>

          {(data.failed.length > 0 || data.parse_errors.length > 0) && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 space-y-2">
              <p className="text-sm font-semibold text-red-800">Detalle de errores</p>
              {data.failed.map((message, index) => (
                <p key={`failed-${index}`} className="text-xs text-red-700">{message}</p>
              ))}
              {data.parse_errors.map((error, index) => (
                <p key={`parse-${index}`} className="text-xs text-red-700">
                  Bloque {error.linea_inicio + 1}: {error.razon}
                </p>
              ))}
            </div>
          )}

          {!final && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <p className="text-sm text-slate-600">
                La vista previa no guardó nada: la base de datos no cambió. Los movimientos solo se registran al confirmar la importación.
              </p>
              <Button
                className="bg-blue-600 hover:bg-blue-700"
                disabled={data.successful === 0 || commitMutation.isPending}
                onClick={() => setConfirmacionAbierta(true)}
              >
                Confirmar importación
              </Button>
            </div>
          )}
        </div>
      </div>
    );

    return (
      <div className="space-y-5">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileCheck className="h-5 w-5 text-blue-600" />
              Importar estado de cuenta
            </CardTitle>
            <p className="text-sm text-slate-600">
              Sube el archivo original del banco. Primero se ejecutará una vista previa obligatoria; nada se guardará sin tu confirmación.
            </p>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="banco-estado-cuenta">Banco</Label>
                <Select value={banco} onValueChange={(value) => cambiarBanco(value as BancoArchivo)}>
                  <SelectTrigger id="banco-estado-cuenta">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="BBVA">BBVA — Estado de cuenta PDF</SelectItem>
                    <SelectItem value="Santander">Santander — Estado de cuenta XML/CFDI</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="archivo-estado-cuenta">Archivo {formato.extension.toUpperCase()}</Label>
                <Input
                  id="archivo-estado-cuenta"
                  type="file"
                  accept={formato.accept}
                  onChange={(event) => cambiarArchivo(event.target.files?.[0] ?? null)}
                />
              </div>
            </div>

            <div className="rounded-lg bg-slate-50 border p-3">
              <p className="text-sm text-slate-700">{formato.ayuda}</p>
              {archivo && (
                <p className="text-xs text-slate-500 mt-1">
                  Seleccionado: <strong>{archivo.name}</strong> · {(archivo.size / 1024).toFixed(1)} KB
                </p>
              )}
            </div>

            <div className="flex flex-wrap gap-3">
              <Button
                variant="outline"
                disabled={!archivo || previewMutation.isPending || commitMutation.isPending}
                onClick={() => previewMutation.mutate()}
              >
                {previewMutation.isPending ? (
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <FileCheck className="h-4 w-4 mr-2" />
                )}
                {previewMutation.isPending ? "Analizando..." : "Analizar archivo"}
              </Button>
              <p className="text-xs text-slate-500 self-center">
                Para CSV usa la pestaña Importar SPEI; ese flujo permanece separado.
              </p>
            </div>
          </CardContent>
        </Card>

        {preview && <ResumenResultado data={preview} titulo="Vista previa de importación" final={false} />}
        {resultado && <ResumenResultado data={resultado} titulo="Resultado de la importación" final />}

        <Dialog open={confirmacionAbierta} onOpenChange={setConfirmacionAbierta}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Confirmar importación bancaria</DialogTitle>
              <DialogDescription>
                Se guardarán {preview?.successful ?? 0} movimientos de {banco}. Los duplicados serán omitidos automáticamente.
              </DialogDescription>
            </DialogHeader>
            <div className="flex justify-end gap-3 pt-3">
              <Button variant="outline" onClick={() => setConfirmacionAbierta(false)} disabled={commitMutation.isPending}>
                Cancelar
              </Button>
              <Button
                className="bg-blue-600 hover:bg-blue-700"
                onClick={() => commitMutation.mutate()}
                disabled={commitMutation.isPending}
              >
                {commitMutation.isPending ? "Importando..." : "Sí, importar movimientos"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
    };
    return ImportadorEstadoCuentaEstable;
  }, [queryClient, toast]);

  // Conciliación automática con bancos
  const ConciliacionAutomatica = () => {
    const { data: estadisticasConciliacion } = useQuery<any>({
      queryKey: ["/api/caja/estadisticas-conciliacion"],
    });

    const ejecutarConciliacion = useMutation({
      mutationFn: () => apiRequest("/api/caja/ejecutar-conciliacion", { method: "POST", body: JSON.stringify({}) }),
      onSuccess: () => {
        toast({
          title: "Conciliación ejecutada",
          description: "La conciliación bancaria se completó correctamente"
        });
        queryClient.invalidateQueries({ queryKey: ["/api/caja"] });
      },
      onError: (error: any) => {
        const msg = error?.message ?? "";
        const body = msg.includes(": ") ? msg.slice(msg.indexOf(": ") + 2) : msg;
        toast({
          title: "Error al ejecutar conciliación",
          description: body || "No se pudo ejecutar la conciliación automática",
          variant: "destructive",
        });
      },
    });


    return (
      <div className="space-y-6">
        {/* KPIs de conciliación */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <Card className="bg-white rounded-2xl shadow-lg border-0 p-6">
            <CardContent className="p-0 text-center">
              <div className="p-3 bg-green-100 rounded-xl inline-block mb-3">
                <DollarSign className="w-6 h-6 text-green-600" />
              </div>
              <div className="text-2xl font-bold text-green-600">${(Number(estadisticasConciliacion?.monto_total || 0) / 100).toLocaleString("es-MX", { minimumFractionDigits: 2 })}</div>
              <div className="text-sm text-slate-600">Monto de movimientos bancarios</div>
            </CardContent>
          </Card>

          <Card className="bg-white rounded-2xl shadow-lg border-0 p-6">
            <CardContent className="p-0 text-center">
              <div className="p-3 bg-blue-100 rounded-xl inline-block mb-3">
                <CheckCircle className="w-6 h-6 text-blue-600" />
              </div>
              <div className="text-2xl font-bold text-blue-600">{estadisticasConciliacion?.conciliadas || 0}</div>
              <div className="text-sm text-slate-600">Conciliados</div>
            </CardContent>
          </Card>

          <Card className="bg-white rounded-2xl shadow-lg border-0 p-6">
            <CardContent className="p-0 text-center">
              <div className="p-3 bg-orange-100 rounded-xl inline-block mb-3">
                <Clock className="w-6 h-6 text-orange-600" />
              </div>
              <div className="text-2xl font-bold text-orange-600">{estadisticasConciliacion?.pendientes || 0}</div>
              <div className="text-sm text-slate-600">Pendientes</div>
            </CardContent>
          </Card>

          <Card className="bg-white rounded-2xl shadow-lg border-0 p-6">
            <CardContent className="p-0 text-center">
              <div className="p-3 bg-red-100 rounded-xl inline-block mb-3">
                <AlertTriangle className="w-6 h-6 text-red-600" />
              </div>
              <div className="text-2xl font-bold text-red-600">${(Number(estadisticasConciliacion?.monto_pendiente || 0) / 100).toLocaleString("es-MX", { minimumFractionDigits: 2 })}</div>
              <div className="text-sm text-slate-600">Monto pendiente</div>
            </CardContent>
          </Card>
        </div>

        {/* Acciones de conciliación */}
        <Card className="bg-white rounded-2xl shadow-lg border-0">
          <CardHeader className="pb-4">
            <CardTitle className="flex items-center gap-3 text-purple-600 text-xl">
              <div className="p-3 bg-purple-100 rounded-xl">
                <RefreshCw className="w-5 h-5" />
              </div>
              Conciliación automática de bancos
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-purple-700 mb-4">
              La conciliación automática compara los movimientos bancarios con los pagos registrados 
              en el sistema para detectar diferencias y facilitar el cierre diario.
            </p>
            
        <div className="flex gap-2">
          <Button 
                onClick={() => ejecutarConciliacion.mutate()}
                disabled={ejecutarConciliacion.isPending}
                className="flex-1"
              >
                <RefreshCw className="w-4 h-4 mr-2" />
                Ejecutar conciliación
              </Button>
          <Button variant="outline" className="flex-1" onClick={() => setActiveTab("spei-importar")}>
                <Upload className="w-4 h-4 mr-2" />
                Importar estado de cuenta
              </Button>
            </div>
          </CardContent>
        </Card>

      </div>
    );
  };

  // Cierre de caja diario: pestaña propia, independiente de la conciliación bancaria.
  const CierreDeCaja = () => {
    const fechaCierre = schoolDate();
    const { data: cierreData, isLoading: cargandoCierre } = useQuery<any>({
      queryKey: [`/api/caja/cierre-dia?fecha=${fechaCierre}`],
    });
    const cierreExistente = cierreData?.cierre;

    // Reporte imprimible del corte (Guardar como PDF desde el diálogo de impresión). Todo valor se escapa en aHtml.
    const generarReporteCierre = () => {
      if (!cierreExistente) return;
      const diferencia = Number(cierreExistente.diferencia_efectivo_centavos) || 0;
      const filas: string[][] = [
        ["Fecha del corte", fechaCorta(cierreExistente.fecha), ""],
        ["Efectivo contado", "", mxn(cierreExistente.efectivo_capturado_centavos)],
        ["Efectivo registrado por el sistema", "", mxn(cierreExistente.efectivo_registrado_centavos)],
        ["Devoluciones en efectivo", "", mxn(cierreExistente.devoluciones_efectivo_centavos)],
        ["Diferencia de efectivo", textoDiferencia(diferencia), mxn(diferencia)],
        ["Cobros del día que no son efectivo", "", mxn(cierreExistente.ingresos_bancarios_centavos)],
        ["Total cobrado del día", `${Number(cierreExistente.pagos_procesados) || 0} pago(s)`, mxn(cierreExistente.total_cobrado_centavos)],
        ["Registró", cierreExistente.cerrado_por || "—", ""],
        ["Observaciones", cierreExistente.observaciones || "—", ""],
        ...pagosEfectivoResumen.map((pago: any) => [
          "Pago en efectivo",
          `${pago.estudiante} — ${pago.concepto} (${new Date(pago.created_at).toLocaleTimeString("es-MX", { timeZone: SCHOOL_TIME_ZONE, hour: "2-digit", minute: "2-digit" })})`,
          mxn(pago.monto_centavos),
        ]),
      ];
      const contenido: ContenidoReporte = { columnas: ["Concepto", "Detalle", "Monto"], filas };
      const html = aHtml(`Corte de caja del ${fechaCorta(cierreExistente.fecha)}`, contenido, {
        institucion: institutionName || "Institución",
        generado: new Date().toLocaleString("es-MX", { timeZone: SCHOOL_TIME_ZONE }),
        logoUrl,
      });
      const ventana = window.open("", "_blank");
      if (!ventana) {
        toast({ title: "No se pudo abrir la vista de impresión", description: "Permite las ventanas emergentes de este sitio e inténtalo de nuevo.", variant: "destructive" });
        return;
      }
      ventana.document.write(html);
      ventana.document.close();
      ventana.focus();
      setTimeout(() => ventana.print(), 300);
    };

    const cerrarCaja = useMutation({
      mutationFn: async (data: any) => {
        const response = await apiRequest("/api/caja/cerrar-dia", {
          method: "POST",
          body: JSON.stringify(data),
        });
        return response.json();
      },
      onSuccess: (data: any) => {
        setConfirmarCierreAbierto(false);
        setEfectivoCapturado("");
        setObservacionesCierre("");
        toast({
          title: "Caja cerrada",
          description: `El corte del ${data.cierre.fecha} quedó registrado. ${textoDiferencia(Number(data.cierre.diferencia_efectivo_centavos) || 0)}`,
        });
        queryClient.invalidateQueries({ queryKey: [`/api/caja/cierre-dia?fecha=${fechaCierre}`] });
      },
      onError: (error: any) => {
        setConfirmarCierreAbierto(false);
        const msg = error?.message ?? "";
        const body = msg.includes(": ") ? msg.slice(msg.indexOf(": ") + 2) : msg;
        toast({
          title: "Error al cerrar caja",
          description: body || "No se pudo realizar el corte de caja",
          variant: "destructive",
        });
      },
    });

    // El corte no se puede deshacer: el botón solo abre la confirmación; el cierre se envía desde ahí.
    const registrarCierre = () => {
      const monto = Number(efectivoCapturado);
      if (efectivoCapturado.trim() === "" || !Number.isFinite(monto) || monto < 0) {
        toast({
          title: "Efectivo inválido",
          description: "Captura el efectivo contado en caja (0 si no hay efectivo) como un importe igual o mayor a cero.",
          variant: "destructive",
        });
        return;
      }
      setConfirmarCierreAbierto(true);
    };

    const confirmarCierre = () => {
      const monto = Number(efectivoCapturado);
      cerrarCaja.mutate({
        fecha: fechaCierre,
        efectivo_capturado_centavos: Math.round(monto * 100),
        observaciones: observacionesCierre,
      });
    };

    return (
      <div className="space-y-6">
        {/* Cierre de caja */}
        <Card className="border-slate-200">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calculator className="w-5 h-5" />
              Cierre de caja diario
            </CardTitle>
          </CardHeader>
          <CardContent>
        {cierreExistente ? (
          <div className="mb-4 rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-900">
            <p className="font-medium">Caja cerrada para el {cierreExistente.fecha}</p>
            <ul className="mt-1 space-y-0.5">
              <li>Efectivo contado: {mxn(cierreExistente.efectivo_capturado_centavos)}</li>
              <li>Efectivo registrado por el sistema: {mxn(cierreExistente.efectivo_registrado_centavos)}</li>
              <li>Devoluciones en efectivo: {mxn(cierreExistente.devoluciones_efectivo_centavos)}</li>
            </ul>
            <p className="mt-1 font-semibold">{textoDiferencia(Number(cierreExistente.diferencia_efectivo_centavos) || 0)}</p>
            {cierreExistente.cerrado_por ? <p className="mt-1">Registró: {cierreExistente.cerrado_por}.</p> : null}
          </div>
        ) : null}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div>
                <Label htmlFor="efectivo-cierre">Efectivo contado en caja</Label>
                <Input
                  id="efectivo-cierre"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={efectivoCapturado}
                  onChange={(event) => setEfectivoCapturado(event.target.value)}
                  disabled={Boolean(cierreExistente)}
                />
              </div>
          <div>
                <Label htmlFor="ingresos-bancarios-cierre">Ingresos bancarios confirmados</Label>
                <Input
                  id="ingresos-bancarios-cierre"
                  type="text"
                  value={cierreExistente
                    ? `$${((Number(cierreExistente.ingresos_bancarios_centavos) || 0) / 100).toLocaleString("es-MX", { minimumFractionDigits: 2 })}`
                    : "Se calcula al confirmar el cierre"}
                  readOnly
                />
              </div>
            </div>
        <div className="mb-4">
              <Label htmlFor="observaciones-cierre">Observaciones del corte</Label>
              <Input
                id="observaciones-cierre"
                maxLength={2000}
                placeholder="Opcional"
                value={observacionesCierre}
                onChange={(event) => setObservacionesCierre(event.target.value)}
                disabled={Boolean(cierreExistente)}
              />
            </div>

        <div className="flex gap-2">
          <Button 
                onClick={registrarCierre}
                disabled={cerrarCaja.isPending || cargandoCierre || Boolean(cierreExistente)}
                variant="destructive"
                className="flex-1"
              >
                <Calculator className="w-4 h-4 mr-2" />
                {cierreExistente ? "Caja ya cerrada" : "Cerrar caja del día"}
              </Button>
          <Button variant="outline" className="flex-1" onClick={generarReporteCierre} disabled={!cierreExistente}>
                <Download className="w-4 h-4 mr-2" />
                Generar reporte del corte
              </Button>
            </div>
            {!cierreExistente && (
              <p className="mt-2 text-xs text-slate-500">El reporte del corte estará disponible después de cerrar la caja.</p>
            )}
          </CardContent>
        </Card>

        <Dialog open={confirmarCierreAbierto} onOpenChange={(abierto) => { if (!cerrarCaja.isPending) setConfirmarCierreAbierto(abierto); }}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Confirmar cierre de caja</DialogTitle>
              <DialogDescription>
                Vas a cerrar la caja del {fechaCierre} con un efectivo contado de {mxn(Math.round((Number(efectivoCapturado) || 0) * 100))}.
              </DialogDescription>
            </DialogHeader>
            <p className="text-sm text-slate-700">
              El corte no se puede deshacer. Después de cerrarlo ya no se podrán registrar cobros en efectivo ni pagos manuales de este día.
              Al terminar verás si hubo sobrante o faltante.
            </p>
            <div className="flex justify-end gap-3 pt-3">
              <Button variant="outline" onClick={() => setConfirmarCierreAbierto(false)} disabled={cerrarCaja.isPending}>
                Cancelar
              </Button>
              <Button variant="destructive" onClick={confirmarCierre} disabled={cerrarCaja.isPending}>
                {cerrarCaja.isPending ? "Cerrando..." : "Confirmar cierre de caja"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-cyan-50 relative overflow-hidden">
      {/* Decorative background elements */}
      <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none">
        <div className="absolute top-10 left-20 w-72 h-72 bg-gradient-to-br from-blue-400/10 to-cyan-400/10 rounded-full blur-3xl"></div>
        <div className="absolute top-60 right-10 w-56 h-56 bg-gradient-to-br from-purple-400/10 to-pink-400/10 rounded-full blur-2xl"></div>
        <div className="absolute bottom-40 left-1/4 w-64 h-64 bg-gradient-to-br from-cyan-400/10 to-blue-400/10 rounded-full blur-3xl"></div>
      </div>
      
      <div className="max-w-7xl mx-auto px-4 py-6 md:px-6 space-y-4 md:space-y-6 relative z-10">
        {/* Header profesional como en el Dashboard */}
        <div className="mb-6 md:mb-8 relative">
          <div className="relative bg-white/95 backdrop-blur-sm rounded-xl md:rounded-2xl p-4 md:p-6 shadow-xl border border-white/40">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="relative p-4 bg-gradient-to-br from-green-100 to-emerald-100 rounded-2xl">
                  <Banknote className="w-8 h-8 text-green-600" />
                </div>
                <div>
                  <h1 className="text-xl md:text-3xl font-bold text-green-600 mb-1">Caja y Conciliación</h1>
                  <p className="text-sm md:text-base text-slate-600">Registro de pagos manual, control bancario y conciliación automática</p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <CheckCircle className="w-4 h-4 text-green-500" />
                Sistema Activo
              </div>
            </div>
          </div>
        </div>

        {/* KPI Cards como en el Dashboard */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 md:gap-6 mb-4 md:mb-6">
          <Card className="bg-white rounded-xl md:rounded-2xl shadow-lg border-0 p-3 md:p-5">
            <CardContent className="p-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-xs md:text-sm text-slate-600 mb-1">Efectivo del día</p>
                  <p className="text-sm md:text-base font-bold text-green-600 whitespace-nowrap">
                    ${(efectivoDiaCentavos / 100).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                  </p>
                  <div className="text-xs text-green-600 mt-1">
                    {pagosEfectivoResumen.length} pagos confirmados
                  </div>
                </div>
                <div className="text-green-500 flex-shrink-0">
                  <Banknote className="h-5 w-5 md:h-7 md:w-7" />
                </div>
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-white rounded-xl md:rounded-2xl shadow-lg border-0 p-3 md:p-5">
            <CardContent className="p-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-xs md:text-sm text-slate-600 mb-1">Transferencias</p>
                  <p className="text-sm md:text-base font-bold text-blue-600 whitespace-nowrap">
                    ${(montoBancarioCentavos / 100).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                  </p>
                  <div className="text-xs text-blue-600 mt-1">
                    {Number(estadisticasResumen?.total_transacciones || 0)} movimientos
                  </div>
                </div>
                <div className="text-blue-500 flex-shrink-0">
                  <RefreshCw className="h-5 w-5 md:h-7 md:w-7" />
                </div>
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-white rounded-xl md:rounded-2xl shadow-lg border-0 p-3 md:p-5">
            <CardContent className="p-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-xs md:text-sm text-slate-600 mb-1">Por conciliar</p>
                  <p className="text-lg md:text-xl font-bold text-orange-600 whitespace-nowrap">
                    {Number(estadisticasResumen?.pendientes || 0)}
                  </p>
                  <div className="text-xs text-orange-600 mt-1">Pendientes</div>
                </div>
                <div className="text-orange-500 flex-shrink-0">
                  <Clock className="h-5 w-5 md:h-7 md:w-7" />
                </div>
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-white rounded-xl md:rounded-2xl shadow-lg border-0 p-3 md:p-5">
            <CardContent className="p-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex-1 min-w-0">
                  <p className="text-xs md:text-sm text-slate-600 mb-1">Total del día</p>
                  <p className="text-sm md:text-base font-bold text-purple-600 whitespace-nowrap">
                    ${((efectivoDiaCentavos + montoBancarioCentavos) / 100).toLocaleString("es-MX", { minimumFractionDigits: 2 })}
                  </p>
                  <div className="text-xs text-purple-600 mt-1">Efectivo y movimientos bancarios</div>
                </div>
                <div className="text-purple-500 flex-shrink-0">
                  <Calculator className="h-5 w-5 md:h-7 md:w-7" />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <div className="relative bg-white/95 backdrop-blur-sm rounded-2xl p-6 shadow-lg border border-white/40">
            <TabsList className="grid w-full grid-cols-2 lg:grid-cols-6 bg-slate-100 rounded-xl h-auto">
              <TabsTrigger value="efectivo" className="data-[state=active]:bg-white data-[state=active]:text-green-600 data-[state=active]:shadow-sm rounded-lg">
                <Banknote className="w-4 h-4 mr-2" />
                Registro de Pagos Manual
              </TabsTrigger>
              <TabsTrigger value="bancarios" className="data-[state=active]:bg-white data-[state=active]:text-blue-600 data-[state=active]:shadow-sm rounded-lg">
                <RefreshCw className="w-4 h-4 mr-2" />
                Control bancario
              </TabsTrigger>
              <TabsTrigger value="conciliacion" className="data-[state=active]:bg-white data-[state=active]:text-purple-600 data-[state=active]:shadow-sm rounded-lg">
                <Calculator className="w-4 h-4 mr-2" />
                Conciliación automática
              </TabsTrigger>
              <TabsTrigger value="spei-importar" className="data-[state=active]:bg-white data-[state=active]:text-teal-600 data-[state=active]:shadow-sm rounded-lg">
                <Upload className="w-4 h-4 mr-2" />
                Importar SPEI
              </TabsTrigger>
              <TabsTrigger value="archivo-bancario" className="data-[state=active]:bg-white data-[state=active]:text-blue-600 data-[state=active]:shadow-sm rounded-lg">
                <FileCheck className="w-4 h-4 mr-2" />
                Estado de cuenta
              </TabsTrigger>
              <TabsTrigger value="cierre" className="data-[state=active]:bg-white data-[state=active]:text-red-600 data-[state=active]:shadow-sm rounded-lg">
                <Calculator className="w-4 h-4 mr-2" />
                Cierre de caja
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="efectivo">
            <PagoEfectivoEstable />
          </TabsContent>

          <TabsContent value="bancarios">
            <PagosBancarios />
          </TabsContent>

          <TabsContent value="conciliacion">
            <ConciliacionAutomatica />
          </TabsContent>

          <TabsContent value="spei-importar">
            <ImportadorSPEI />
          </TabsContent>

          <TabsContent value="archivo-bancario">
            <ImportadorEstadoCuenta />
          </TabsContent>

          <TabsContent value="cierre">
            <CierreDeCaja />
          </TabsContent>
        </Tabs>
      </div>

      {/* Modal de opciones de descarga y compartir */}
      <Dialog open={showReceiptOptions} onOpenChange={setShowReceiptOptions}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Opciones de Recibo Fiscal</DialogTitle>
            <DialogDescription>
              Descarga o imprime el recibo del pago confirmado
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <iframe
              title="Vista previa del recibo"
              srcDoc={currentReceiptHTML}
              className="h-72 w-full rounded border bg-white"
              sandbox=""
            />
            <div className="grid grid-cols-1 gap-3">
              <Button
                onClick={() => descargarReciboPng(currentReceiptHTML)}
                className="flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700"
              >
                <Download className="w-4 h-4" />
                Descargar como PNG
              </Button>
              
              <Button
                onClick={() => {
                  const blob = new Blob([currentReceiptHTML], { type: 'text/html' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `recibo-fiscal-${Date.now()}.html`;
                  a.click();
                  URL.revokeObjectURL(url);
                  
                  const printWindow = window.open('', '_blank');
                  if (printWindow) {
                    printWindow.document.write(currentReceiptHTML);
                    printWindow.document.close();
                    printWindow.onload = () => {
                      setTimeout(() => printWindow.print(), 500);
                    };
                  }
                  
                  toast({
                    title: "Recibo descargado",
                    description: "El recibo HTML se descargó y se abrió la ventana de impresión"
                  });
                }}
                variant="outline"
                className="flex items-center justify-center gap-2"
              >
                <FileCheck className="w-4 h-4" />
                Descargar HTML + Imprimir
              </Button>
            </div>
            
            <div className="flex justify-end">
              <Button
                variant="outline"
                onClick={() => setShowReceiptOptions(false)}
              >
                Cerrar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}