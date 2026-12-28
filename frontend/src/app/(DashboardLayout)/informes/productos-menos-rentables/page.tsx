// informes/productos-menos-rentables/page.tsx
'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
    Box, Typography, Divider,
    Pagination, CircularProgress, Button, Menu, MenuItem, Dialog,
    DialogTitle, DialogContent, DialogActions, TextField, IconButton } from '@mui/material';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';
import HeaderVentasProductosDrawer from '../ventas-productos/components/HeaderVentasProductosDrawer';
import ProductosMenosRentablesTable from './components/ProductosMenosRentablesTable';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import autoTable from 'jspdf-autotable';

import { apiJson } from "@/utils/apiClient";
import { useCargaDatos } from "@/utils/useCargaDatos";
import { useEstadoVista } from "@/utils/estadoVista";
import { useBusquedaConEnter } from "@/app/(DashboardLayout)/utilities/ventas/components/busquedaServidor";
import { BACKEND_URL } from "@/config";
import { notifyInfo } from "@/components/ui/toast/notify";
import { useBarraMovil } from "@/app/(DashboardLayout)/layout/header/BarraMovil";
import { etiquetaPeriodoCodigo } from "@/app/(DashboardLayout)/utilities/ventas/components/PeriodoMovil";

// ---- Tipos (siguen el estilo de ventas-productos) ----
type Order = 'asc' | 'desc';
type OrderBy = 'cantidadVendida' | 'facturasUnicas' | 'totalVentas' | 'margenBruto' | 'precioPromedio';

interface FiltroVentas {
    canal?: string | string[]; // multiples canales
    periodo: string;
    fechaInicio?: string;
    fechaFin?: string;
    proveedor?: string;
    primerNivel?: string;
    categoria?: string;
    subcategoria?: string;
    /** Códigos SAP de familia y subfamilia (los elige el panel de filtros). */
    familia?: string;
    subfamilia?: string;
    tipoEnvio?: 'full' | 'colecta' | 'todas';
}

export interface ProductoMenosRentable {
    sku: string;
    nombre: string;
    imagen?: string;
    primerNivel?: string | null;
    categoria?: string | null;
    cantidadVendida: number;
    facturasUnicas: number;
    totalVentas: number;       // CLP
    margenBruto: number;       // CLP
    margenPorcentaje: number;  // %
    precioPromedio: number;    // CLP
    stockCanal: number;
    stockChorrillo?: number;
    stockOnOrder?: number;
}

const limit = 20;

const ProductosMenosRentablesPage: React.FC = () => {
    // Estado. Filtros, página y orden se recuerdan al cambiar de vista y
    // volver; el período es relativo ("7D", "1M"…) o un rango a mano: va tal cual.
    const [vista, setVista] = useEstadoVista<{ filters: FiltroVentas; page: number; orden: Order; ordenPor: OrderBy; busqueda?: string }>(
        'informe-menos-rentables',
        () => ({ filters: { periodo: '7D' }, page: 1, orden: 'asc', ordenPor: 'margenBruto' })
    );
    const { filters, page, orden, ordenPor } = vista;
    // Celular: el período consultado en la barra de arriba.
    useBarraMovil({ subtitulo: etiquetaPeriodoCodigo(filters.periodo, filters.fechaInicio, filters.fechaFin) || undefined });
    const setFilters = (f: FiltroVentas) => setVista((v) => ({ ...v, filters: f }));
    const setPage = (p: number) => setVista((v) => ({ ...v, page: p }));
    // Búsqueda por nombre o SKU en toda la lista (la hace el back), con Enter.
    const busqueda = vista.busqueda ?? "";
    const buscador = useBusquedaConEnter(busqueda, (texto) => setVista((v) => ({ ...v, busqueda: texto, page: 1 })));
    // La exportación también muestra el indicador de carga sobre la tabla.
    const [exportando, setExportando] = useState<boolean>(false);

    // Export
    const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
    const [openExportModal, setOpenExportModal] = useState(false);
    const [exportCount, setExportCount] = useState<number>(100);
    const [exportTarget, setExportTarget] = useState<'excel' | 'pdf'>('excel'); // <-- unificado

    // --- helpers locales ---
    const isYYYYMMDD = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
    const hasValidRange = (a?: string, b?: string) => isYYYYMMDD(a) && isYYYYMMDD(b);

    const parsePercent = (txt?: string | null) => {
        if (!txt) return 0;
        const n = Number(String(txt).replace("%", "").replace(",", ".").trim());
        return Number.isFinite(n) ? n : 0;
    };
    const splitProduct = (s: string) => {
        const [sku = "", name = ""] = (s || "").split(" / ");
        return { sku: sku.trim(), nombre: name.trim() };
    };
    const splitHierarchy = (s: string) => {
        const [nivel = "", cat = ""] = (s || "").split(" / ");
        return { primerNivel: (nivel || "").trim(), categoria: (cat || "").trim() };
    };

    // «Todos» (sin canal) se pide como los seis canales: la API exige canal.
    const TODOS_LOS_CANALES = 'chorrillo,meli,vitex,empresas,balmaceda,falabella';

    // helper local para normalizar canal a CSV en minúsculas
    const toCsvLower = (v?: string | string[]) =>
        Array.isArray(v)
            ? v.map(x => String(x).trim().toLowerCase()).filter(Boolean).join(',')
            : (v ? String(v).trim().toLowerCase() : '');

    // api de productos menos rentables: URL con filtros, página y orden.
    // null = faltan los mínimos que exige la API (no se pide y la tabla queda vacía).
    const construirUrl = (): string | null => {
        // --- reglas mínimas exigidas por la API ---
        const canalCsv = toCsvLower(filters.canal ?? "") || TODOS_LOS_CANALES;
        const periodo = filters.periodo ?? null;
        const { fechaInicio, fechaFin } = filters;

        const tieneRango = hasValidRange(fechaInicio, fechaFin);
        const tienePeriodo = !!periodo && !tieneRango; // si hay rango, no enviamos periodo

        if (!canalCsv || (!tienePeriodo && !tieneRango)) return null;

        // map a campos válidos del backend
        const orderByMap: Record<
            OrderBy,
            "Rentabilidad_Total" | "Cantidad_Vendida" | "Precio_Venta_Promedio" | "Costo_Promedio" | "Margen_Porcentaje"
        > = {
            cantidadVendida: "Cantidad_Vendida",
            facturasUnicas: "Cantidad_Vendida",      // proxy (API no trae transacciones)
            totalVentas: "Rentabilidad_Total",       // aprox. visual
            margenBruto: "Rentabilidad_Total",       // idem
            precioPromedio: "Precio_Venta_Promedio",
        };

        // --- query ---
        const params = new URLSearchParams();
        params.append("canal", canalCsv);
        if (tienePeriodo) params.append("periodo", String(periodo)); // no enviar si hay rango válido
        if (tieneRango) {
            params.append("fechaInicio", String(fechaInicio));
            params.append("fechaFin", String(fechaFin));
        }
        if (filters.proveedor) params.append("proveedor", filters.proveedor);
        if (filters.primerNivel) params.append("primerNivel", filters.primerNivel);
        if (filters.categoria) params.append("categoria", filters.categoria);
        if (filters.subcategoria) params.append("subcategoria", filters.subcategoria);
        if (filters.familia) params.append("familia", filters.familia);
        if (filters.subfamilia) params.append("subfamilia", filters.subfamilia);
        if (busqueda) params.append("buscar", busqueda);

        // paginación según tu componente
        params.append("page", String(page));
        params.append("pageSize", String(limit)); // usa tu limit actual (20)

        // orden
        params.append("orderBy", orderByMap[ordenPor] ?? "Rentabilidad_Total");
        params.append("order", orden === "asc" ? "asc" : "desc");

        return `${BACKEND_URL}/api/informes/productos-menos-rentables?${params.toString()}`;
    };

    // Al cambiar filtro, página u orden cambia la URL: se limpia al instante,
    // se cancela lo pendiente y solo se muestra la última respuesta.
    const urlProductos = construirUrl();
    const paginaPedida = page;
    const { datos: resultado, cargando: cargandoProductos } = useCargaDatos<{ productos: ProductoMenosRentable[]; total: number }>(
        urlProductos,
        async (signal) => {
            const data = await apiJson(urlProductos as string, { signal });

            // --- adaptación al shape de tu tabla ---
            const rows: ProductoMenosRentable[] = Array.isArray(data?.data)
                ? data.data.map((r: any) => {
                    const { sku, nombre } = splitProduct(r.product);
                    const { primerNivel, categoria } = splitHierarchy(r.hierarchy);
                    return {
                        sku,
                        nombre,
                        imagen: r.image || undefined,
                        primerNivel,
                        categoria,
                        cantidadVendida: r.soldQuantity ?? 0,
                        facturasUnicas: r.soldQuantity ?? 0, // proxy para mantener columna
                        totalVentas: Math.round((r.avgPrice || 0) * (r.soldQuantity || 0)), // aprox. visual
                        margenBruto: r.totalProfit ?? 0,
                        margenPorcentaje: parsePercent(r.profitMargin),
                        precioPromedio: r.avgPrice ?? 0,
                        stockCanal: r.totalStock ?? 0,
                        stockChorrillo: r.chorrilloStock ?? 0,
                        stockOnOrder: r.onOrderStock ?? 0,
                    };
                })
                : [];

            // total: usa el de la API si viene; si no, estima para no romper paginación
            const totalApi = typeof data?.total === "number" ? data.total : undefined;
            const estimated = (paginaPedida - 1) * limit + rows.length + (rows.length === limit ? 1 : 0);
            return { productos: rows, total: totalApi ?? estimated };
        },
        { productos: [], total: 0 }
    );
    const { productos, total } = resultado;
    const loading = cargandoProductos || exportando;
    const totalPages = Math.ceil(total / limit);

    useEffect(() => {
        notifyInfo("Informe actualizado a diario", {
            description: "Si necesitas información más reciente, pide al usuario ADMIN que actualice la información.",
            durationMs: 8000,
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleFilterChange = (newFilters: FiltroVentas) => {
        setFilters(newFilters);
        setPage(1);
    };

    const handlePageChange = (_: React.ChangeEvent<unknown>, value: number) => {
        setPage(value);
    };

    const handleSortChange = (campo: OrderBy) => {
        const nuevoOrden = ordenPor === campo && orden === 'asc' ? 'desc' : 'asc';
        setVista((v) => ({ ...v, orden: nuevoOrden, ordenPor: campo }));
    };

    // ---- Exportar ----
    const handleOpenExportMenu = (e: React.MouseEvent<HTMLButtonElement>) => setAnchorEl(e.currentTarget);
    const handleCloseExportMenu = () => setAnchorEl(null);
    const handleSelectExportFormat = (format: 'excel' | 'pdf') => {
        setAnchorEl(null);
        setExportTarget(format);     // guardar destino
        setOpenExportModal(true);    // abrir único modal
    };


    const exportProductos = async (tipo: 'excel' | 'pdf', exportLimit: number | 'all') => {
        // En mock exportamos desde todo el dataset ordenado actual
        // --- exportación real desde backend usando filtros vigentes ---

        setExportando(true);
        try {
            // helpers internos (duplicados para no mover los de construirUrl)
            const toCsvLowerLocal = (v?: string | string[]) =>
                Array.isArray(v)
                    ? v.map(x => String(x).trim().toLowerCase()).filter(Boolean).join(',')
                    : (v ? String(v).trim().toLowerCase() : '');

            const parsePercent = (txt?: string | null) => {
                if (!txt) return 0;
                const n = Number(String(txt).replace("%", "").replace(",", ".").trim());
                return Number.isFinite(n) ? n : 0;
            };
            const splitProduct = (s: string) => {
                const [sku = "", name = ""] = (s || "").split(" / ");
                return { sku: sku.trim(), nombre: name.trim() };
            };
            const splitHierarchy = (s: string) => {
                const [nivel = "", cat = ""] = (s || "").split(" / ");
                return { primerNivel: (nivel || "").trim(), categoria: (cat || "").trim() };
            };
            const mapRow = (r: any) => {
                const { sku, nombre } = splitProduct(r.product);
                const { primerNivel, categoria } = splitHierarchy(r.hierarchy);
                return {
                    sku,
                    nombre,
                    imagen: r.image || undefined,
                    primerNivel,
                    categoria,
                    cantidadVendida: r.soldQuantity ?? 0,
                    facturasUnicas: r.soldQuantity ?? 0,
                    totalVentas: Math.round((r.avgPrice || 0) * (r.soldQuantity || 0)),
                    margenBruto: r.totalProfit ?? 0,
                    margenPorcentaje: parsePercent(r.profitMargin),
                    precioPromedio: r.avgPrice ?? 0,
                    stockCanal: r.totalStock ?? 0,
                    stockChorrillo: r.chorrilloStock ?? 0,
                    stockOnOrder: r.onOrderStock ?? 0,
                } as ProductoMenosRentable;
            };

            // mismos checks que construirUrl
            const canalCsv = toCsvLowerLocal(filters.canal) || TODOS_LOS_CANALES;
            const { periodo, fechaInicio, fechaFin } = filters;
            const isYYYYMMDD = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
            const hasValidRange = (a?: string, b?: string) => isYYYYMMDD(a) && isYYYYMMDD(b);
            const tieneRango = hasValidRange(fechaInicio, fechaFin);
            const tienePeriodo = !!periodo && !tieneRango;

            if (!canalCsv || (!tienePeriodo && !tieneRango)) {
                return;
            }

            // map de orden
            const orderByMap: Record<
                OrderBy,
                "Rentabilidad_Total" | "Cantidad_Vendida" | "Precio_Venta_Promedio" | "Costo_Promedio" | "Margen_Porcentaje"
            > = {
                cantidadVendida: "Cantidad_Vendida",
                facturasUnicas: "Cantidad_Vendida",
                totalVentas: "Rentabilidad_Total",
                margenBruto: "Rentabilidad_Total",
                precioPromedio: "Precio_Venta_Promedio",
            };

            // params base
            const base = new URLSearchParams();
            base.append("canal", canalCsv);
            if (tienePeriodo) base.append("periodo", String(periodo));
            if (tieneRango) {
                base.append("fechaInicio", String(fechaInicio));
                base.append("fechaFin", String(fechaFin));
            }
            if (filters.proveedor) base.append("proveedor", filters.proveedor);
            if (filters.primerNivel) base.append("primerNivel", filters.primerNivel);
            if (filters.categoria) base.append("categoria", filters.categoria);
            if (filters.subcategoria) base.append("subcategoria", filters.subcategoria);
            if (filters.familia) base.append("familia", filters.familia);
            if (filters.subfamilia) base.append("subfamilia", filters.subfamilia);
            if (busqueda) base.append("buscar", busqueda);
            base.append("orderBy", orderByMap[ordenPor] ?? "Rentabilidad_Total");
            base.append("order", orden === "asc" ? "asc" : "desc");

            // función para pedir una página
            const fetchPage = async (pageNum: number, pageSize: number) => {
                const params = new URLSearchParams(base);
                params.append("page", String(pageNum));
                params.append("pageSize", String(pageSize));
                const res = await apiJson(`${BACKEND_URL}/api/informes/productos-menos-rentables?${params.toString()}`);
                const json = await res!.json();
                const rows = Array.isArray(json?.data) ? json.data.map(mapRow) : [];
                const totalApi = typeof json?.total === "number" ? json.total : undefined;
                return { rows, totalApi };
            };

            // traer datos según límite (resiliente a límites de pageSize del backend)
            const MAX_CHUNK = 1000; // muchas APIs ponen tope en 1000

            let rows: ProductoMenosRentable[] = [];

            if (exportLimit !== "all") {
                const target = Math.max(0, Number(exportLimit));
                let collected = 0;
                let pageNum = 1;

                while (collected < target) {
                    const want = Math.min(MAX_CHUNK, target - collected);
                    const { rows: r } = await fetchPage(pageNum, want);
                    rows.push(...r);
                    collected += r.length;

                    // si el backend devolvió menos que lo pedido, no hay más datos
                    if (r.length < want) break;

                    pageNum++;
                    if (pageNum > 5000) break; // guardrail absurdo por si las moscas
                }

                // recorta exacto por si algún tramo devolvió de más
                if (rows.length > target) rows = rows.slice(0, target);

            } else {
                // “todos” → loop paginado grande hasta agotar
                const pageSize = MAX_CHUNK;
                let pageNum = 1;
                while (true) {
                    const { rows: r } = await fetchPage(pageNum, pageSize);
                    rows.push(...r);
                    if (r.length < pageSize) break; // ya no hay más
                    pageNum++;
                    if (pageNum > 5000) break; // guardrail
                }
            }

            // salida
            if (tipo === 'excel') {
                const ws = XLSX.utils.json_to_sheet(
                    rows.map((item, idx) => ({
                        '#': idx + 1,
                        SKU: item.sku,
                        Nombre: item.nombre,
                        'Primer Nivel': item.primerNivel,
                        Categoría: item.categoria,
                        'Cantidad Vendida': item.cantidadVendida,
                        Transacciones: item.facturasUnicas,
                        'Total Ventas': item.totalVentas,
                        'Margen Bruto': item.margenBruto,
                        '% Margen': item.margenPorcentaje,
                        'Precio Promedio': item.precioPromedio,
                        'Stock Canal': item.stockCanal,
                        'Stock Chorrillos': item.stockChorrillo ?? 'N/A',
                        'OC (On Order)': item.stockOnOrder ?? 'N/A',
                    }))
                );
                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, ws, 'Productos menos rentables');
                XLSX.writeFile(wb, 'productos_menos_rentables.xlsx');
            } else {
                // PDF: usar la función importada autoTable(doc, ...)
                const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
                doc.setFontSize(16);
                doc.text('Informe de Productos menos Rentables', 40, 40);

                doc.setFontSize(10);
                const canalLabel = Array.isArray(filters.canal)
                    ? filters.canal.join(', ')
                    : (filters.canal || 'Todos');

                const info = [
                    `Canal: ${canalLabel}`,
                    `Período: ${filters.periodo}`,
                    `Fecha: ${new Date().toLocaleString()}`
                ];

                let startY = 60;
                const lineHeight = 14;
                info.forEach((line) => {
                    doc.text(line, 40, startY);
                    startY += lineHeight;
                });

                doc.setDrawColor(200);
                doc.setLineWidth(1);
                const infoBlockBottom = startY + 6;
                doc.line(40, infoBlockBottom, 800, infoBlockBottom);

                autoTable(doc, {
                    startY: infoBlockBottom + 12,
                    head: [[
                        '#', 'SKU', 'Nombre', 'Primer Nivel', 'Categoría', 'Cant.', 'Transac.',
                        'Total', 'Margen', '%', 'Precio', 'Stock', 'Chorrillos', 'OC'
                    ]],
                    body: rows.map((item, idx) => [
                        idx + 1,
                        item.sku,
                        item.nombre,
                        item.primerNivel || '',
                        item.categoria || '',
                        item.cantidadVendida,
                        item.facturasUnicas,
                        item.totalVentas,
                        item.margenBruto,
                        `${(item.margenPorcentaje ?? 0).toFixed(2)}%`,
                        item.precioPromedio,
                        item.stockCanal,
                        item.stockChorrillo ?? 'N/A',
                        item.stockOnOrder ?? 'N/A',
                    ]),
                    headStyles: { fillColor: [93, 135, 255], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 10 },
                    styles: { fontSize: 9, cellPadding: 4, valign: "middle", textColor: 20 },
                    alternateRowStyles: { fillColor: [245, 245, 245] },
                });

                doc.save('productos_menos_rentables.pdf');
            }

        } catch (err) {
            console.error('Error al exportar productos menos rentables:', err);
        } finally {
            setExportando(false);
        }
    };

    // --- helpers para PDF ---
    const obtenerNombreUsuario = async () => {
        try { return localStorage.getItem('userName') || 'Usuario'; } catch { return 'Usuario'; }
    };

    const canalToLabel = (canal?: string | string[]) => {
        if (!canal) return 'Todos';
        return Array.isArray(canal) ? canal.join(', ') : canal;
    };

    const rangoTexto = (periodo?: string, fi?: string, ff?: string) => {
        const isYYYYMMDD = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
        if (isYYYYMMDD(fi) && isYYYYMMDD(ff)) return `Rango: ${fi} a ${ff}`;
        return `Período: ${periodo ?? '-'}`;
    };

    const exportToPDF = (productosData: ProductoMenosRentable[], usuario: string) => {
        if (!Array.isArray(productosData) || productosData.length === 0) {
            console.warn("No hay datos para exportar a PDF.");
            return;
        }

        const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

        // Título
        doc.setFontSize(16);
        doc.text('Informe de Productos menos Rentables', 40, 40);

        // Bloque de información (similar a Ventas de Productos)
        doc.setFontSize(10);
        const info = [
            `Generado por: ${usuario}`,
            `Fecha: ${new Date().toLocaleString()}`,
            `Canal: ${canalToLabel(filters.canal)}`,
            rangoTexto(filters.periodo, filters.fechaInicio, filters.fechaFin),
        ];

        let startY = 60;
        const lineHeight = 14;
        info.forEach((line) => {
            doc.text(line, 40, startY);
            startY += lineHeight;
        });

        // Línea divisoria
        doc.setDrawColor(200);
        doc.setLineWidth(1);
        const infoBlockBottom = startY + 6;
        doc.line(40, infoBlockBottom, 800, infoBlockBottom);

        // Columnas (basadas en las del PDF de ventas y en tu tabla actual)
        const columnas = [
            { key: "numero", label: "#" },
            { key: "sku", label: "SKU" },
            { key: "nombre", label: "Nombre" },
            { key: "primerNivel", label: "Primer Nivel" },
            { key: "categoria", label: "Categoría" },
            { key: "cantidadVendida", label: "Cant." },
            { key: "facturasUnicas", label: "Transac." },
            { key: "totalVentas", label: "Total" },
            { key: "margenBruto", label: "Margen" },
            { key: "margenPorcentaje", label: "% Margen" },
            { key: "precioPromedio", label: "Precio" },
            { key: "stockCanal", label: "Stock" },
            { key: "stockChorrillo", label: "Chorrillos" },
            { key: "stockOnOrder", label: "OC (On Order)" },
        ];

        const headers = columnas.map(c => c.label);
        const rows = productosData.map((item, index) =>
            columnas.map(c => {
                if (c.key === "numero") return String(index + 1);
                if (c.key === "margenPorcentaje") return `${(item.margenPorcentaje ?? 0).toFixed(2)}%`;
                const v = (item as any)[c.key];
                return v === undefined || v === null ? 'N/A' : v;
            })
        );

        // Tabla
        autoTable(doc, {
            head: [headers],
            body: rows,
            startY: infoBlockBottom + 12,
            headStyles: { fillColor: [93, 135, 255], textColor: [255, 255, 255], fontStyle: "bold", fontSize: 10 },
            styles: { fontSize: 9, cellPadding: 4, valign: "middle", textColor: 20 },
            alternateRowStyles: { fillColor: [245, 245, 245] },
        });

        doc.save("productos_menos_rentables.pdf");
    };

    const exportConfirm = () => {
        exportProductos(exportTarget, exportCount === -1 ? 'all' : exportCount);
        setOpenExportModal(false);
    };

    const productosCountText = useMemo(() => {
        if (total === 0) return 'Sin productos para mostrar';
        return <>Mostrando del <strong>{(page - 1) * limit + 1}</strong> al <strong>{Math.min(page * limit, total)}</strong> de <strong>{total}</strong> productos</>;
    }, [page, total]);

    return (
        <Box p={0}>
            {/* En celular el nombre del informe ya está en la barra de arriba. */}
            <Box alignItems="center" gap={1} mb={1} sx={{ display: { xs: "none", sm: "flex" } }}>
                <TrendingDownIcon color="primary" fontSize="large" />
                <Typography variant="h4" fontWeight="bold" gutterBottom>
                    Informe de Productos menos Rentables
                </Typography>
            </Box>
            <Typography variant="body1" color="text.secondary" gutterBottom sx={{ display: { xs: "none", sm: "block" } }}>
                Revisa el detalle de productos menos rentables por período, canal, proveedor y más.
            </Typography>

            {/* Filtros reutilizando el header existente */}
            <HeaderVentasProductosDrawer
                onFilterChange={handleFilterChange}
                currentFilters={filters}
                multiCanal={true}   // <-- habilita selección múltiple de canal
            />
            <Divider sx={{ my: 3, display: { xs: "none", sm: "block" } }} />

            {/* Barra con conteo + export */}
            <Box display="flex" justifyContent="space-between" alignItems="center" mb={2}>
                <Typography variant="subtitle2">{productosCountText}</Typography>

                <Box>
                    <IconButton aria-label="Exportar" onClick={handleOpenExportMenu} sx={{ display: { xs: "inline-flex", sm: "none" }, width: 38, height: 38, borderRadius: "10px", border: "1px solid #e2e8f0", color: "#0f172a" }}><FileDownloadOutlinedIcon fontSize="small" /></IconButton>
<Button sx={{ display: { xs: "none", sm: "inline-flex" } }} variant="contained" onClick={handleOpenExportMenu} endIcon={<MoreVertIcon />}>
                        Exportar
                    </Button>
                    <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={handleCloseExportMenu}>
                        <MenuItem onClick={() => handleSelectExportFormat('excel')}>Exportar a Excel</MenuItem>
                        <MenuItem onClick={() => handleSelectExportFormat('pdf')}>Exportar a PDF</MenuItem>
                    </Menu>
                </Box>
            </Box>

            {/* La tabla queda montada mientras carga: así el buscador no desaparece. */}
            <ProductosMenosRentablesTable
                data={productos}
                onSortChange={handleSortChange}
                ordenActual={orden}
                ordenPorActual={ordenPor}
                buscador={buscador}
                cargando={loading}
            />
            {loading && (
                <Box display="flex" justifyContent="center" py={3}>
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

            {/* Modal unificado para elegir cantidad (Excel/PDF) */}
            <Dialog open={openExportModal} onClose={() => setOpenExportModal(false)}>
                <DialogTitle>Exportar {exportTarget === 'excel' ? 'Excel' : 'PDF'}</DialogTitle>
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
                    <Button onClick={() => setOpenExportModal(false)}>Cancelar</Button>
                    <Button variant="contained" onClick={exportConfirm}>Exportar</Button>
                </DialogActions>
            </Dialog>


        </Box>
    );
};

export default ProductosMenosRentablesPage;

