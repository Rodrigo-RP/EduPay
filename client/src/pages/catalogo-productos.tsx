/**
 * Catálogo de Productos (CF-22)
 *
 * Dominio distinto de `concepts`:
 *  - Precios diferenciados por nivel académico (KINDER / PRIMARIA / SECUNDARIA / BACHILLERATO)
 *  - Metadata fiscal SAT: clave_sat + unidad_medida (para CFDI)
 *  - Toggle activo/inactivo
 *
 * Backend: /api/products  (CRUD completo, guard MODULES.PRODUCTS)
 */
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest } from "@/lib/queryClient";
import { hasPermission, MODULES, ACTIONS, type UserRole } from "@shared/permissions";
import { Package, Plus, Edit, Trash2, Tags, ShoppingCart, AlertTriangle, Loader2, XCircle } from "lucide-react";

// ── tipos ────────────────────────────────────────────────────────────────────
interface Product {
  id: number;
  campus_id: number;
  codigo: string;
  nombre: string;
  descripcion: string | null;
  categoria: string;
  unidad_medida: string;
  clave_sat: string | null;
  activo: boolean;
  precio_kinder:       number;
  precio_primaria:     number;
  precio_secundaria:   number;
  precio_bachillerato: number;
}

// ── helpers ──────────────────────────────────────────────────────────────────
/** apiRequest lanza "estado: cuerpo"; el cuerpo del servidor suele ser { message }. */
function mensajeError(error: unknown, respaldo: string): string {
  const raw = error instanceof Error ? error.message : "";
  const cuerpo = raw.includes(": ") ? raw.slice(raw.indexOf(": ") + 2) : raw;
  try {
    const json = JSON.parse(cuerpo);
    if (typeof json?.message === "string" && json.message) return json.message;
  } catch { /* no era JSON */ }
  return cuerpo || respaldo;
}

const formatoMoneda = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
const pesos = (centavos: number) => formatoMoneda.format((Number(centavos) || 0) / 100);

const CATEGORIAS: { valor: string; etiqueta: string }[] = [
  { valor: "COLEGIATURAS", etiqueta: "Colegiaturas" },
  { valor: "INSCRIPCIONES", etiqueta: "Inscripciones" },
  { valor: "REINSCRIPCIONES", etiqueta: "Reinscripciones" },
  { valor: "SEGURO_ESCOLAR", etiqueta: "Seguro Escolar" },
  { valor: "LIBROS", etiqueta: "Libros" },
  { valor: "OTROS", etiqueta: "Otros" },
];
const NIVELES = ["KINDER", "PRIMARIA", "SECUNDARIA", "BACHILLERATO"] as const;
const sinPrecioEnAlgunNivel = (p: Product) =>
  !(Number(p.precio_kinder) > 0 && Number(p.precio_primaria) > 0 && Number(p.precio_secundaria) > 0 && Number(p.precio_bachillerato) > 0);

// ── componente ───────────────────────────────────────────────────────────────
export default function CatalogoProductos() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [showAddModal, setShowAddModal]         = useState(false);
  const [editingProduct, setEditingProduct]     = useState<Product | null>(null);
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [showDeleteModal, setShowDeleteModal]   = useState(false);
  const [productToDelete, setProductToDelete]   = useState<Product | null>(null);
  const [selectedNivel, setSelectedNivel]       = useState("TODOS");

  const { user } = useAuth();
  const puedeConfigurar = hasPermission((user?.role ?? "") as UserRole, MODULES.PRODUCTS, ACTIONS.CONFIGURE);
  // El servidor consulta por el campus de la sesión: sin campus no hay catálogo que mostrar.
  const sinCampus = !!user && !user.campus_id;

  // ── queries / mutations ──────────────────────────────────────────────────
  // Misma llave que usan Cargos y Asignación de Precios: al guardar aquí, esas listas también se refrescan.
  const { data: productos = [], isLoading, isError, error, refetch } = useQuery<Product[]>({
    queryKey: ["/api/products"],
    enabled: !!user && !!user.campus_id,
    queryFn: async () => (await apiRequest("/api/products")).json(),
  });
  const refrescarCatalogo = () => queryClient.invalidateQueries({ queryKey: ["/api/products"] });

  const createMutation = useMutation({
    mutationFn: async (body: object) =>
      (await apiRequest("/api/products", { method: "POST", body: JSON.stringify(body) })).json(),
    onSuccess: refrescarCatalogo,
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, body }: { id: number; body: object }) =>
      (await apiRequest(`/api/products/${id}`, { method: "PUT", body: JSON.stringify(body) })).json(),
    onSuccess: refrescarCatalogo,
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ id, activo }: { id: number; activo: boolean }) =>
      (await apiRequest(`/api/products/${id}`, { method: "PATCH", body: JSON.stringify({ activo }) })).json(),
    onSuccess: refrescarCatalogo,
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => (await apiRequest(`/api/products/${id}`, { method: "DELETE" })).json(),
    onSuccess: refrescarCatalogo,
  });

  // ── handlers ─────────────────────────────────────────────────────────────
  const handleToggleActive = async (product: Product) => {
    try {
      await toggleMutation.mutateAsync({ id: product.id, activo: !product.activo });
      toast({
        title: product.activo ? "Producto deshabilitado" : "Producto habilitado",
        description: `${product.nombre} ha sido ${product.activo ? "deshabilitado" : "habilitado"} correctamente.`,
      });
    } catch (e: any) {
      toast({ title: "Error", description: mensajeError(e, "No se pudo cambiar el estado del producto"), variant: "destructive" });
    }
  };

  const handleEditProduct = (product: Product) => {
    setEditingProduct(product);
    setShowAddModal(true);
  };

  const handleCloseModal = () => {
    setShowAddModal(false);
    setEditingProduct(null);
  };

  const handleSaveProduct = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

    const aCentavos = (campo: string) => Math.round(parseFloat((formData.get(campo) as string) || "0") * 100);

    const payload = {
      codigo:              formData.get("codigo")        as string,
      nombre:              formData.get("nombre")        as string,
      descripcion:         formData.get("descripcion")   as string,
      categoria:           formData.get("categoria")     as string,
      unidad_medida:       formData.get("unidad_medida") as string,
      clave_sat:           formData.get("clave_sat")     as string,
      activo:              formData.get("activo") === "on",
      precio_kinder:       aCentavos("precio_kinder"),
      precio_primaria:     aCentavos("precio_primaria"),
      precio_secundaria:   aCentavos("precio_secundaria"),
      precio_bachillerato: aCentavos("precio_bachillerato"),
    };

    try {
      if (editingProduct) {
        await updateMutation.mutateAsync({ id: editingProduct.id, body: payload });
        toast({ title: "Producto actualizado", description: `${payload.nombre} ha sido actualizado con precios por nivel académico.` });
      } else {
        await createMutation.mutateAsync(payload);
        toast({ title: "Producto creado", description: `${payload.nombre} ha sido agregado al catálogo.` });
      }
      handleCloseModal();
    } catch (e: any) {
      toast({ title: "Error", description: mensajeError(e, "No se pudo guardar el producto"), variant: "destructive" });
    }
  };

  const handleDeleteProduct = (product: Product) => {
    setProductToDelete(product);
    setShowDeleteModal(true);
  };

  const confirmDelete = async () => {
    if (!productToDelete) return;
    try {
      await deleteMutation.mutateAsync(productToDelete.id);
      toast({ title: "Producto eliminado", description: `"${productToDelete.nombre}" ha sido eliminado permanentemente.` });
      setShowDeleteModal(false);
      setProductToDelete(null);
    } catch (e: any) {
      toast({ title: "Error al eliminar", description: mensajeError(e, "No se pudo eliminar el producto"), variant: "destructive" });
    }
  };

  // ── render helpers ────────────────────────────────────────────────────────
  const filteredProductos = selectedCategory === "all"
    ? productos
    : productos.filter(p => p.categoria === selectedCategory);

  const estadisticas = {
    totalProductos:   productos.length,
    productosActivos: productos.filter(p => p.activo).length,
    sinPrecio:        productos.filter(sinPrecioEnAlgunNivel).length,
    porCategoria:     CATEGORIAS
      .map(c => ({ ...c, n: productos.filter(p => p.categoria === c.valor).length }))
      .filter(c => c.n > 0),
  };
  const sinDatos = sinCampus || isError;
  const kpi = (valor: number) => (sinDatos ? "—" : valor);

  const getCategoryBadge = (categoria: string) => {
    const colors: Record<string, string> = {
      COLEGIATURAS:   "bg-blue-100   text-blue-800",
      INSCRIPCIONES:  "bg-green-100  text-green-800",
      REINSCRIPCIONES:"bg-teal-100   text-teal-800",
      SEGURO_ESCOLAR: "bg-purple-100 text-purple-800",
      LIBROS:         "bg-orange-100 text-orange-800",
      OTROS:          "bg-gray-100   text-gray-800",
    };
    return (
      <Badge className={colors[categoria] ?? "bg-gray-100 text-gray-800"}>
        {categoria.replace("_", " ")}
      </Badge>
    );
  };

  const precioNivel = (p: Product) => {
    const map: Record<string, number> = {
      KINDER:       p.precio_kinder,
      PRIMARIA:     p.precio_primaria,
      SECUNDARIA:   p.precio_secundaria,
      BACHILLERATO: p.precio_bachillerato,
    };
    return map[selectedNivel] ?? 0;
  };

  // ── JSX ──────────────────────────────────────────────────────────────────
  return (
    <div>
      <div className="p-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div>
            <h1 className="text-3xl font-bold text-slate-900">Catálogo de Productos</h1>
            <p className="text-slate-600">Gestiona colegiaturas, inscripciones, seguros, libros y otros productos</p>
          </div>
          {puedeConfigurar && (
            <Button className="bg-blue-600 hover:bg-blue-700" onClick={() => { setEditingProduct(null); setShowAddModal(true); }}>
              <Plus className="w-4 h-4 mr-2" />
              Agregar Producto
            </Button>
          )}
        </div>

        {/* Estadísticas */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <Card><CardContent className="p-4 text-center">
            <Package className="w-8 h-8 text-blue-600 mx-auto mb-2" />
            <div className="text-2xl font-bold">{kpi(estadisticas.totalProductos)}</div>
            <div className="text-sm text-slate-600">Total productos</div>
          </CardContent></Card>
          <Card><CardContent className="p-4 text-center">
            <ShoppingCart className="w-8 h-8 text-green-600 mx-auto mb-2" />
            <div className="text-2xl font-bold">{kpi(estadisticas.productosActivos)}</div>
            <div className="text-sm text-slate-600">Productos activos</div>
          </CardContent></Card>
          <Card><CardContent className="p-4 text-center">
            <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto mb-2" />
            <div className="text-2xl font-bold">{kpi(estadisticas.sinPrecio)}</div>
            <div className="text-sm text-slate-600">Con algún nivel sin precio</div>
          </CardContent></Card>
          <Card><CardContent className="p-4 text-center">
            <Tags className="w-8 h-8 text-purple-600 mx-auto mb-2" />
            <div className="text-sm font-semibold text-slate-700 mb-1">Por categoría</div>
            {sinDatos || estadisticas.porCategoria.length === 0
              ? <div className="text-2xl font-bold">—</div>
              : <ul className="text-xs text-slate-600 space-y-0.5">
                  {estadisticas.porCategoria.map(c => <li key={c.valor}>{c.etiqueta}: <span className="font-semibold">{c.n}</span></li>)}
                </ul>}
          </CardContent></Card>
        </div>

        {/* Filtros */}
        <Card className="mb-6">
          <CardHeader><CardTitle>Filtros de productos</CardTitle></CardHeader>
          <CardContent>
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <Label htmlFor="filtro-categoria" className="text-xs text-slate-600">Categoría</Label>
                <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                  <SelectTrigger id="filtro-categoria" className="w-48"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas las categorías</SelectItem>
                    {CATEGORIAS.map(c => <SelectItem key={c.valor} value={c.valor}>{c.etiqueta}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="ver-precio-nivel" className="text-xs text-slate-600">Ver precio de</Label>
                <Select value={selectedNivel} onValueChange={setSelectedNivel}>
                  <SelectTrigger id="ver-precio-nivel" className="w-48"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="TODOS">Todos los niveles</SelectItem>
                    <SelectItem value="KINDER">Kinder</SelectItem>
                    <SelectItem value="PRIMARIA">Primaria</SelectItem>
                    <SelectItem value="SECUNDARIA">Secundaria</SelectItem>
                    <SelectItem value="BACHILLERATO">Bachillerato</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Button variant="outline" onClick={() => { setSelectedCategory("all"); setSelectedNivel("TODOS"); }}>
                Limpiar filtros
              </Button>
            </div>
            <p className="mt-2 text-xs text-slate-500">La categoría filtra la lista; el nivel solo cambia qué precio se muestra en cada producto.</p>
          </CardContent>
        </Card>

        {/* Lista */}
        <Card>
          <CardHeader>
            <CardTitle>
              {(isLoading || (!user && !sinCampus))
                ? <span className="flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Cargando catálogo…</span>
                : sinDatos ? "Catálogo de productos" : `Catálogo de productos (${filteredProductos.length})`}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {sinCampus && (
                <div className="text-center py-12" role="status">
                  <AlertTriangle className="w-12 h-12 mx-auto mb-3 text-amber-500" />
                  <p className="font-medium text-slate-700">Tu usuario no tiene un campus asignado</p>
                  <p className="text-sm text-slate-500 mt-1">El catálogo se consulta por campus: no se puede saber qué productos existen.</p>
                </div>
              )}
              {isError && !sinCampus && (
                <div className="text-center py-12" role="alert">
                  <XCircle className="w-12 h-12 mx-auto mb-3 text-red-500" />
                  <p className="font-medium text-slate-700">No se pudo cargar el catálogo</p>
                  <p className="text-sm text-slate-500 mt-1">{mensajeError(error, "Error al consultar los productos")}</p>
                  <Button variant="outline" className="mt-4" onClick={() => refetch()}>Reintentar</Button>
                </div>
              )}
              {!sinDatos && filteredProductos.map((producto) => (
                <div key={producto.id} data-testid={`producto-${producto.codigo}`} className="flex items-center justify-between p-4 border rounded-lg hover:bg-slate-50">
                  <div className="flex items-center space-x-4">
                    <div className="w-12 h-12 bg-blue-100 rounded-lg flex items-center justify-center">
                      <Package className="w-6 h-6 text-blue-600" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="font-medium">{producto.nombre}</h3>
                        {getCategoryBadge(producto.categoria)}
                      </div>
                      <p className="text-sm text-slate-600">{producto.descripcion}</p>
                      <div className="flex items-center gap-4 mt-1 text-xs text-slate-500">
                        <span>Código: {producto.codigo}</span>
                        <span>Unidad: {producto.unidad_medida}</span>
                        {producto.clave_sat && <span>Clave SAT: {producto.clave_sat}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center space-x-3">
                    <div className="text-right">
                      {selectedNivel === "TODOS" ? (
                        <>
                          <div className="text-sm font-semibold text-slate-700 mb-1">Precios por nivel:</div>
                          <div className="space-y-1 text-xs">
                            {NIVELES.map(nivel => {
                              const cKey = `precio_${nivel.toLowerCase()}` as keyof Product;
                              const centavos = Number(producto[cKey]);
                              return (
                                <div key={nivel} className="flex justify-between gap-3">
                                  <span className="text-slate-600">{nivel.charAt(0)+nivel.slice(1).toLowerCase()}:</span>
                                  {centavos > 0
                                    ? <span className="font-medium">{pesos(centavos)}</span>
                                    : <span className="font-medium text-amber-600">Sin precio</span>}
                                </div>
                              );
                            })}
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="text-sm font-semibold text-slate-700 mb-1">Precio para {selectedNivel.charAt(0) + selectedNivel.slice(1).toLowerCase()}:</div>
                          {precioNivel(producto) > 0
                            ? <div className="text-2xl font-bold text-blue-600">{pesos(precioNivel(producto))}</div>
                            : <div className="text-lg font-semibold text-amber-600">Sin precio</div>}
                        </>
                      )}
                      <Badge variant={producto.activo ? "default" : "secondary"}>
                        {producto.activo ? "Activo" : "Inactivo"}
                      </Badge>
                    </div>

                    <div className="flex items-center gap-2">
                      <Switch
                        checked={producto.activo}
                        onCheckedChange={() => handleToggleActive(producto)}
                        disabled={toggleMutation.isPending || !puedeConfigurar}
                        aria-label={producto.activo ? `Desactivar ${producto.nombre}` : `Activar ${producto.nombre}`}
                      />
                      {puedeConfigurar && (
                        <>
                          <Button size="sm" variant="outline" onClick={() => handleEditProduct(producto)} aria-label={`Editar ${producto.nombre}`}>
                            <Edit className="w-4 h-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleDeleteProduct(producto)}
                            aria-label={`Eliminar ${producto.nombre}`}
                            className="text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200 hover:border-red-300"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {!isLoading && !sinDatos && !!user && filteredProductos.length === 0 && (
                <div className="text-center py-12 text-slate-500">
                  <Package className="w-12 h-12 mx-auto mb-3 text-slate-300" />
                  <p className="font-medium">{productos.length > 0 ? "Ningún producto coincide con la categoría elegida" : "No hay productos en este catálogo"}</p>
                  {productos.length === 0 && puedeConfigurar && <p className="text-sm mt-1">Agrega el primer producto con el botón "Agregar Producto"</p>}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Modal eliminar */}
        <Dialog open={showDeleteModal} onOpenChange={setShowDeleteModal}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-3 text-red-600">
                <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center">
                  <AlertTriangle className="w-5 h-5 text-red-600" />
                </div>
                Advertencia de Eliminación
              </DialogTitle>
              <DialogDescription>
                Confirma la eliminación permanente del producto del catálogo
              </DialogDescription>
            </DialogHeader>
            <div className="py-4">
              <p className="text-sm text-slate-600 mb-4">
                ¿Estás completamente seguro de que deseas eliminar el producto{" "}
                <strong className="text-slate-900">"{productToDelete?.nombre}"</strong>?
              </p>
              <div className="bg-red-50 border border-red-200 rounded-lg p-3 mb-4">
                <p className="text-sm font-medium text-red-800 mb-2">Esta acción NO se puede deshacer y eliminará:</p>
                <ul className="text-sm text-red-700 space-y-1">
                  <li>• El producto del catálogo</li>
                  <li>• Los precios por nivel configurados</li>
                </ul>
                <p className="text-sm text-red-700 mt-2">Los cargos que ya se emitieron con este producto no cambian. Si solo quieres dejar de usarlo, desactívalo con el interruptor.</p>
              </div>
            </div>
            <div className="flex justify-end space-x-2">
              <Button variant="outline" onClick={() => { setShowDeleteModal(false); setProductToDelete(null); }}>
                Cancelar
              </Button>
              <Button
                onClick={confirmDelete}
                className="bg-red-600 hover:bg-red-700 text-white"
                disabled={deleteMutation.isPending}
              >
                {deleteMutation.isPending
                  ? <Loader2 className="w-4 h-4 animate-spin mr-2" />
                  : <Trash2 className="w-4 h-4 mr-2" />}
                Eliminar Producto
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Modal crear / editar */}
        <Dialog open={showAddModal} onOpenChange={(open) => { if (!open) handleCloseModal(); }}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingProduct ? "Editar producto" : "Crear nuevo producto"}</DialogTitle>
              <DialogDescription>
                {editingProduct
                  ? "Modifica los datos del producto y los precios por nivel académico."
                  : "Completa la información para agregar un nuevo producto al catálogo."}
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleSaveProduct} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
                <div>
                  <Label htmlFor="producto-codigo">Código del producto *</Label>
                  <Input id="producto-codigo" name="codigo" placeholder="PROD-2025" required maxLength={50} defaultValue={editingProduct?.codigo ?? ""} />
                </div>
                <div>
                  <Label htmlFor="producto-nombre">Nombre del producto *</Label>
                  <Input id="producto-nombre" name="nombre" placeholder="Nombre descriptivo" required maxLength={255} defaultValue={editingProduct?.nombre ?? ""} />
                </div>
                <div className="md:col-span-2">
                  <Label htmlFor="producto-descripcion">Descripción</Label>
                  <Textarea id="producto-descripcion" name="descripcion" placeholder="Descripción detallada del producto…" defaultValue={editingProduct?.descripcion ?? ""} />
                </div>

                <div className="md:col-span-2">
                  <Label className="text-base font-semibold">Precios por Nivel Académico (MXN)</Label>
                  <div className="grid grid-cols-2 gap-4 mt-2 p-4 bg-slate-50 rounded-lg">
                    {(["kinder","primaria","secundaria","bachillerato"] as const).map((nivel) => {
                      const key = `precio_${nivel}` as keyof Product;
                      return (
                        <div key={nivel}>
                          <Label htmlFor={`precio-${nivel}`}>{nivel.charAt(0).toUpperCase()+nivel.slice(1)}</Label>
                          <Input
                            id={`precio-${nivel}`}
                            name={`precio_${nivel}`}
                            type="number"
                            placeholder="0.00"
                            step="0.01"
                            min="0"
                            defaultValue={editingProduct ? ((editingProduct[key] as number) / 100).toString() : ""}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">Configure el precio específico para cada nivel académico. Un nivel vacío o en 0 queda sin precio: al generar cargos esos alumnos se omiten y se avisa.</p>
                </div>

                <div>
                  <Label htmlFor="producto-categoria">Categoría *</Label>
                  <Select name="categoria" defaultValue={editingProduct?.categoria ?? ""} required>
                    <SelectTrigger id="producto-categoria"><SelectValue placeholder="Seleccionar categoría…" /></SelectTrigger>
                    <SelectContent>
                      {CATEGORIAS.map(c => <SelectItem key={c.valor} value={c.valor}>{c.etiqueta}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="producto-unidad">Unidad de medida</Label>
                  <Select name="unidad_medida" defaultValue={editingProduct?.unidad_medida ?? "SERVICIO"}>
                    <SelectTrigger id="producto-unidad"><SelectValue placeholder="Seleccionar unidad…" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="SERVICIO">Servicio</SelectItem>
                      <SelectItem value="PIEZA">Pieza</SelectItem>
                      <SelectItem value="LOTE">Lote</SelectItem>
                      <SelectItem value="KILOGRAMO">Kilogramo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="producto-clave-sat">Clave SAT</Label>
                  <Input id="producto-clave-sat" name="clave_sat" placeholder="80101500" maxLength={20} defaultValue={editingProduct?.clave_sat ?? ""} />
                </div>
                <div className="flex items-center space-x-2 pt-6">
                  <Switch name="activo" id="active" defaultChecked={editingProduct ? editingProduct.activo : true} />
                  <Label htmlFor="active">Producto activo</Label>
                </div>
              </div>

              <div className="flex justify-end space-x-2">
                <Button type="button" variant="outline" onClick={handleCloseModal}>Cancelar</Button>
                <Button
                  type="submit"
                  className="bg-blue-600 hover:bg-blue-700"
                  disabled={createMutation.isPending || updateMutation.isPending}
                >
                  {(createMutation.isPending || updateMutation.isPending)
                    ? <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    : null}
                  {editingProduct ? "Actualizar Producto" : "Crear Producto"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
