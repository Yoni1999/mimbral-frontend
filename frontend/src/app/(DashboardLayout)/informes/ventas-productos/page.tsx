"use client";

import React, { useState } from "react";
import {
  Box,
  Typography,
  Divider,
  CircularProgress,
  Pagination,
  Menu,
  MenuItem,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  TextField,            // <-- agregado para input manual
  DialogActions,        // <-- agregado para botones del modal
  IconButton,
} from "@mui/material";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import ProductosVendidosTable from "./components/ProductosVendidos";
import HeaderVentasProductosDrawer from "./components/HeaderVentasProductosDrawer";
import { apiJson } from "@/utils/apiClient";
import { useCargaDatos } from "@/utils/useCargaDatos";
import { useEstadoVista } from "@/utils/estadoVista";
import { BACKEND_URL } from "@/config";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { OrderBy } from "@/types/orderBy";
import { nombreFamilia, useCatalogoFamilias } from "@/app/(DashboardLayout)/utilities/ventas/components/SelectorFamilia";

const limit = 100;

interface FiltrosVentas {
  canal?: string | string[]; // <-- permitir string o string[] (multi)
  periodo: string;
  fechaInicio?: string;
  fechaFin?: string;
  proveedor?: string;
  primerNivel?: string;
  categoria?: string;
  subcategoria?: string;
  /** Códigos SAP de familia y subfamilia. */
  familia?: string;
  subfamilia?: string;
  tipoEnvio?: "todas" | "full" | "colecta";
}

type Order = "asc" | "desc";

// ---- helpers para normalizar filtros (multi-canal, periodo/rango) ----
const toCsvLower = (v?: string | string[]) =>
  Array.isArray(v)
    ? v.map(x => String(x).trim().toLowerCase()).filter(Boolean).join(",")
    : (v ? String(v).trim().toLowerCase() : "");

const isYYYYMMDD = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
const hasValidRange = (a?: string, b?: string) => isYYYYMMDD(a) && isYYYYMMDD(b);

// mapea la respuesta del endpoint (que puede venir con totales anidados) a la estructura de la tabla
const mapApiRowToTable = (r: any) => ({
  sku: r?.sku ?? "",
  nombre: r?.nombre ?? "",
  imagen: r?.imagen || undefined,
  primerNivel: r?.primerNivel ?? "",
  categoria: r?.categoria ?? "",
  cantidadVendida: r?.cantidadVendida?.total ?? r?.cantidadVendida ?? 0,
  facturasUnicas: r?.facturasUnicas?.total ?? r?.facturasUnicas ?? 0,
  precioPromedio: r?.precioPromedio?.total ?? r?.precioPromedio ?? 0,
  totalVentas: Math.round(r?.totalVentas ?? 0),
  margenBruto: r?.margenBruto?.total ?? r?.margenBruto ?? 0,
  margenPorcentaje: Number(r?.margenPorcentaje ?? 0),
  stockCanal: r?.stockCanal?.total ?? r?.stockCanal ?? 0,
  stockChorrillo: r?.stockChorrillo ?? 0,
  stockOnOrder: r?.stockOnOrder ?? 0,
});

const InformeVentaPage = () => {
  // Filtros, página y orden se recuerdan al cambiar de vista y volver; el
  // período es relativo ("1D", "7D"…) o un rango a mano: va tal cual.
  const [vista, setVista] = useEstadoVista<{ filters: FiltrosVentas; page: number; orden: Order; ordenPor: OrderBy; busqueda?: string }>(
    "informe-ventas-productos",
    () => ({ filters: { periodo: "1D" }, page: 1, orden: "desc", ordenPor: "cantidadVendida" })
  );
  const { filters, page, orden, ordenPor } = vista;
  const busqueda = vista.busqueda ?? "";
  // Lo escrito se manda al back con Enter y vuelve a la página 1: la búsqueda
  // es sobre toda la lista. Buscar al tipear recargaba con cada letra. Borrar
  // el campo sí vuelve a la lista completa de inmediato.
  const [textoBusqueda, setTextoBusqueda] = useState(busqueda);
  const aplicarBusqueda = (texto: string) => {
    const limpio = texto.trim();
    if (limpio !== busqueda) setVista((v) => ({ ...v, busqueda: limpio, page: 1 }));
  };
  const cambiarTextoBusqueda = (texto: string) => {
    setTextoBusqueda(texto);
    if (texto.trim() === "" && busqueda) aplicarBusqueda("");
  };
  const setFilters = (f: FiltrosVentas) => setVista((v) => ({ ...v, filters: f }));
  const setPage = (p: number) => setVista((v) => ({ ...v, page: p }));
  // La exportación también muestra el indicador de carga sobre la tabla.
  const [exportando, setExportando] = useState(false);

  // Nombres de familia y subfamilia para el encabezado del PDF.
  const catalogoFamilias = useCatalogoFamilias();

  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const [openExportModal, setOpenExportModal] = useState(false);
  const [exportType, setExportType] = useState<'excel' | 'pdf' | null>(null);

  // CAMBIO: cantidad manual a exportar (-1 = todo)
  const [exportCount, setExportCount] = useState<number>(100);

  const obtenerNombreUsuario = async (): Promise<string> => {
    try {
      const data = await apiJson<any>("/api/auth/usuario");
      return data?.nombre ?? "Usuario";
    } catch (error) {
      console.error("Error al obtener usuario:", error);
      return "Usuario";
    }
  };

  // URL de la tabla con filtros, página y orden. Al cambiar se limpia al
  // instante, se cancela lo pendiente y solo se muestra la última respuesta.
  const construirUrl = () => {
    const params = new URLSearchParams();
    const offset = (page - 1) * limit;

    // --- construir query segun reglas del endpoint ---
    const canalCsv = toCsvLower(filters.canal);
    const { periodo, fechaInicio, fechaFin, tipoEnvio } = filters;
    const tieneRango = hasValidRange(fechaInicio, fechaFin);
    const tienePeriodo = !!periodo && !tieneRango;

    if (canalCsv) params.append("canal", canalCsv);

    if (tieneRango) {
      params.append("fechaInicio", String(fechaInicio));
      params.append("fechaFin", String(fechaFin));
    } else if (tienePeriodo) {
      params.append("periodo", String(periodo).toLowerCase());
    }

    // forward de otros filtros
    (["proveedor","primerNivel","categoria","subcategoria","familia","subfamilia"] as const).forEach(k => {
      const v = (filters as any)[k] as string | undefined;
      if (v) params.append(k, v);
    });

    if (busqueda) params.append("buscar", busqueda);

    // tipoEnvio solo si incluye meli y valor válido
    const incluyeMeli = canalCsv ? canalCsv.split(",").includes("meli") : false;
    if (incluyeMeli && (tipoEnvio === "full" || tipoEnvio === "colecta")) {
      params.append("tipoEnvio", tipoEnvio);
    }

    // paginación/orden
    params.append("offset", offset.toString());
    params.append("limit", limit.toString());
    params.append("orderBy", ordenPor);
    params.append("order", orden);

    return `${BACKEND_URL}/api/obtener-productos-detallado?${params.toString()}`;
  };
  const urlProductos = construirUrl();
  const { datos: resultado, cargando: cargandoProductos } = useCargaDatos<{ productos: any[]; total: number }>(
    urlProductos,
    async (signal) => {
      const data = await apiJson<any>(urlProductos, { signal });
      const rows = Array.isArray(data?.data) ? data.data.map(mapApiRowToTable) : [];
      return { productos: rows, total: typeof data?.total === "number" ? data.total : rows.length };
    },
    { productos: [], total: 0 }
  );
  const { productos, total } = resultado;
  const loading = cargandoProductos || exportando;
  const totalPages = Math.ceil(total / limit);

  const handleSortChange = (campo: OrderBy) => {
    const nuevoOrden = ordenPor === campo && orden === "asc" ? "desc" : "asc";
    setVista((v) => ({ ...v, orden: nuevoOrden, ordenPor: campo }));
  };

  const exportarProductos = async (tipo: 'excel' | 'pdf', exportLimit: number | 'all') => {
    setExportando(true);
    setOpenExportModal(false);
    try {
      const params = new URLSearchParams();

      // --- mismos criterios de construcción que en construirUrl ---
      const canalCsv = toCsvLower(filters.canal);
      const { periodo, fechaInicio, fechaFin, tipoEnvio } = filters;
      const tieneRango = hasValidRange(fechaInicio, fechaFin);
      const tienePeriodo = !!periodo && !tieneRango;

      if (canalCsv) params.append("canal", canalCsv);

      if (tieneRango) {
        params.append("fechaInicio", String(fechaInicio));
        params.append("fechaFin", String(fechaFin));
      } else if (tienePeriodo) {
        params.append("periodo", String(periodo).toLowerCase());
      }

      (["proveedor","primerNivel","categoria","subcategoria","familia","subfamilia"] as const).forEach(k => {
        const v = (filters as any)[k] as string | undefined;
        if (v) params.append(k, v);
      });

      // La exportación lleva la misma búsqueda que la tabla.
      if (busqueda) params.append("buscar", busqueda);

      const incluyeMeli = canalCsv ? canalCsv.split(",").includes("meli") : false;
      if (incluyeMeli && (tipoEnvio === "full" || tipoEnvio === "colecta")) {
        params.append("tipoEnvio", tipoEnvio);
      }

      // límite del modal o todo
      if (exportLimit !== 'all') {
        params.append("limit", String(exportLimit));
        params.append("offset", "0");
      } else {
        params.append("sinPaginacion", "true");
      }

      // orden actual
      params.append("orderBy", ordenPor);
      params.append("order", orden);

      const data = await apiJson<any>(`${BACKEND_URL}/api/obtener-productos-detallado?${params.toString()}`);

      if (Array.isArray(data?.data)) {
        const rows = data.data.map(mapApiRowToTable);
        if (tipo === 'excel') exportToExcel(rows);
        else {
          const nombreUsuario = await obtenerNombreUsuario();
          exportToPDF(rows, nombreUsuario);
        }
      }
    } catch (error) {
      console.error("Error al exportar productos:", error);
    } finally {
      setExportando(false);
      setAnchorEl(null);
    }
  };

  const exportToExcel = (productosData: any[]) => {
    const dataFiltrada = productosData.map((item, index) => ({
      "#": index + 1,
      SKU: item.sku,
      Nombre: item.nombre,
      "Primer Nivel": item.primerNivel,
      Categoría: item.categoria,
      "Cantidad Vendida": item.cantidadVendida,
      Transacciones: item.facturasUnicas,
      "Precio Prom. Venta": item.precioPromedio,
      "Total Ventas": item.totalVentas,
      "Margen Bruto": item.margenBruto,
      "% Margen": item.margenPorcentaje,
      "Stock Canal": item.stockCanal,
      "Stock Chorrillos": item.stockChorrillo,
      "OC (On Order)": item.stockOnOrder,
    }));

    const worksheet = XLSX.utils.json_to_sheet(dataFiltrada);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Productos");

    XLSX.writeFile(workbook, "informe_venta_productos.xlsx");
  };

  const exportToPDF = (productosData: any[], usuario: string) => {
    if (productosData.length === 0) {
      console.warn("No hay datos para exportar a PDF.");
      return;
    }

    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "A4" });

    const fechaActual = new Date();
    const fechaStr = fechaActual.toLocaleDateString("es-CL");
    const horaStr = fechaActual.toLocaleTimeString("es-CL", { hour: "numeric", minute: "2-digit" });

    const canal = Array.isArray(filters.canal) ? filters.canal.join(", ") : (filters.canal || "Todos");
    const periodo = filters.periodo || "";
    const proveedor = filters.proveedor || "N/A";
    const primerNivel = filters.primerNivel || "N/A";
    const categoria = filters.categoria || "N/A";
    const subcategoria = filters.subcategoria || "N/A";
    const familia = filters.familia ? nombreFamilia(catalogoFamilias, filters.familia) : "N/A";
    const subfamilia = filters.subfamilia ? nombreFamilia(catalogoFamilias, filters.familia, filters.subfamilia) : "N/A";
    const tipoEnvio = filters.tipoEnvio || "todas";

    const periodoTexto = (() => {
      switch (periodo) {
        case "1D":
          return "Últimas 24 horas";
        case "7D":
          return "Últimos 7 días";
        case "14D":
          return "Últimos 14 días";
        case "1M":
          return "Último mes";
        case "3M":
          return "Últimos 3 meses";
        case "6M":
          return "Últimos 6 meses";
        case "RANGO":
        default:
          if (filters.fechaInicio && filters.fechaFin) {
            return `Desde ${filters.fechaInicio} hasta ${filters.fechaFin}`;
          }
          return "Período no especificado";
      }
    })();

    const titulo = `Informe de Venta de Productos · Canal seleccionado: ${canal} · Período: ${periodoTexto}`;

    // Cargar logo
    const logo = new Image();
    logo.src = "/images/logos/image.png"; // PNG o JPG en public

    logo.onload = () => {
      doc.addImage(logo, "PNG", 40, 20, 100, 40);

      // Título principal
      doc.setFontSize(14);
      doc.setTextColor(40);
      doc.text(titulo, 160, 40);

      // Datos resumen tipo tabla
      doc.setFontSize(10);
      doc.setTextColor(50);

      const startY = 60;
      const lineHeight = 15;

      const info = [
        ["Generado por:", usuario, "Fecha:", `${fechaStr} · Hora: ${horaStr}`],
        ["Canal:", canal, "Período:", periodoTexto],
        ["Proveedor:", proveedor, "Primer nivel:", primerNivel],
        ["Categoría:", categoria, "Subcategoría:", subcategoria],
        ["Familia:", familia, "Subfamilia:", subfamilia],
        ...(busqueda ? [["Búsqueda:", busqueda, "", ""]] : []),
      ];

      // Si canal es MercadoLibre, agregar tipo de envío
      const canalesLower = (Array.isArray(filters.canal) ? filters.canal : [filters.canal]).map(c => (c||"").toLowerCase());
      if (canalesLower.includes("meli")) {
        const tipoEnvioTexto =
          tipoEnvio === "full" ? "FULL" :
          tipoEnvio === "colecta" ? "COLECTA" : "TODOS";
        info.push(["Tipo de Envío:", tipoEnvioTexto, "", ""]);
      }

      info.forEach((row, i) => {
        row.forEach((txt, j) => {
          doc.text(txt.toString(), 160 + j * 160, startY + i * lineHeight);
        });
      });

      // Línea divisoria
      const infoBlockHeight = startY + info.length * lineHeight;
      doc.setDrawColor(200);
      doc.setLineWidth(1);
      doc.line(40, infoBlockHeight + 10, 800, infoBlockHeight + 10);

      // Definición de columnas
      const columnas = [
        { key: "numero", label: "#" },
        { key: "sku", label: "SKU" },
        { key: "nombre", label: "Nombre" },
        { key: "primerNivel", label: "Primer Nivel" },
        { key: "categoria", label: "Categoría" },
        { key: "cantidadVendida", label: "Cantidad Vendida" },
        { key: "facturasUnicas", label: "Transacciones" },
        { key: "stockCanal", label: "Stock Canal" },
        { key: "stockChorrillo", label: "Stock Chorrillos" },
        { key: "stockOnOrder", label: "OC (On Order)" },
      ];

      const headers = columnas.map(c => c.label);
      const rows = productosData.map((item, index) =>
        columnas.map(c =>
          c.key === "numero" ? (index + 1).toString() : (item as any)[c.key] ?? ""
        )
      );

      // Tabla de productos
      autoTable(doc, {
        head: [headers],
        body: rows,
        startY: infoBlockHeight + 20,
        headStyles: {
          fillColor: [93, 135, 255],
          textColor: [255, 255, 255],
          fontStyle: "bold",
          fontSize: 10,
        },
        styles: {
          fontSize: 9,
          cellPadding: 4,
          valign: "middle",
          textColor: 20,
        },
        alternateRowStyles: { fillColor: [245, 245, 245] },
      });

      doc.save("informe_venta_productos.pdf");
    };
  };

  const handleFilterChange = (newFilters: FiltrosVentas) => {
    setFilters(newFilters);
    setPage(1);
  };

  const handlePageChange = (_event: React.ChangeEvent<unknown>, value: number) => {
    setPage(value);
  };

  const handleOpenExportMenu = (event: React.MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleCloseExportMenu = () => {
    setAnchorEl(null);
  };

  const handleSelectExportFormat = (format: 'excel' | 'pdf') => {
    setExportType(format);
    setOpenExportModal(true);
    handleCloseExportMenu();
  };

  const handleCloseExportModal = () => {
    setOpenExportModal(false);
    setExportType(null);
  };

  return (
    <Box p={1}>
      {/* En celular el nombre del informe ya está en la barra de arriba. */}
      <Typography variant="h4" fontWeight="bold" gutterBottom alignItems="center" sx={{ display: { xs: "none", sm: "flex" } }}>
        <TrendingUpIcon sx={{ mr: 1 }} />
        Informe de Venta de productos
      </Typography>

      <Typography variant="body1" color="text.secondary" gutterBottom sx={{ display: { xs: "none", sm: "block" } }}>
        Revisa el detalle de productos vendidos por período, canal, proveedor y más.
      </Typography>

      <HeaderVentasProductosDrawer
        onFilterChange={handleFilterChange}
        currentFilters={filters}
        multiCanal={true}   // <-- habilita multi-selección de canales en el header
      />

      <Divider sx={{ my: 2, display: { xs: "none", sm: "block" } }} />

      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} mb={2}>
        <Typography variant="subtitle2">
          {total === 0 ? (
            "Sin productos para mostrar"
          ) : (
            <>
              Mostrando del <strong>{(page - 1) * limit + 1}</strong> al{" "}
              <strong>{Math.min(page * limit, total)}</strong> de{" "}
              <strong>{total}</strong> productos
            </>
          )}
        </Typography>

        <Box>
          <IconButton aria-label="Exportar" onClick={handleOpenExportMenu} sx={{ display: { xs: "inline-flex", sm: "none" }, width: 38, height: 38, borderRadius: "10px", border: "1px solid #e2e8f0", color: "#0f172a" }}><FileDownloadOutlinedIcon fontSize="small" /></IconButton>
<Button sx={{ display: { xs: "none", sm: "inline-flex" } }}
            variant="contained"
            onClick={handleOpenExportMenu}
            endIcon={<MoreVertIcon />}
          >
            Exportar
          </Button>
          <Menu
            anchorEl={anchorEl}
            open={Boolean(anchorEl)}
            onClose={handleCloseExportMenu}
          >
            <MenuItem onClick={() => handleSelectExportFormat('excel')}>Exportar a Excel</MenuItem>
            <MenuItem onClick={() => handleSelectExportFormat('pdf')}>Exportar a PDF</MenuItem>
          </Menu>
        </Box>
      </Box>

      {/* La tabla queda montada mientras carga: así el buscador no desaparece. */}
      <ProductosVendidosTable
        data={productos}
        onSortChange={handleSortChange}
        ordenActual={orden}
        ordenPorActual={ordenPor}
        busqueda={textoBusqueda}
        onBusquedaChange={cambiarTextoBusqueda}
        onBuscar={() => aplicarBusqueda(textoBusqueda)}
        cargando={loading}
      />
      {loading && (
        <Box display="flex" justifyContent="center" alignItems="center" py={3}>
          <CircularProgress />
        </Box>
      )}

      {totalPages > 1 && !loading && (
        <Box display="flex" justifyContent="center" mt={3}>
          <Pagination
            count={totalPages}
            page={page}
            onChange={handlePageChange}
            color="primary"
            shape="rounded"
            siblingCount={1}
            boundaryCount={1}
          />
        </Box>
      )}

      {/* CAMBIO: modal de exportación con input numérico */}
      <Dialog open={openExportModal} onClose={handleCloseExportModal}>
        <DialogTitle>Exportar {exportType?.toUpperCase()}</DialogTitle>
        <DialogContent>
          <TextField
            autoFocus
            margin="dense"
            label="Cantidad a exportar (usa -1 para todo)"
            type="number"
            fullWidth
            value={exportCount}
            onChange={(e) => setExportCount(parseInt(e.target.value || "", 10))}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={handleCloseExportModal}>Cancelar</Button>
          <Button
            variant="contained"
            onClick={() => exportarProductos(exportType!, exportCount === -1 ? 'all' : exportCount)}
          >
            Exportar
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default InformeVentaPage;
