'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
    Box, Typography, Divider,
    Pagination, CircularProgress, Button, Menu, MenuItem, Dialog,
    DialogTitle, DialogContent, DialogActions, TextField,
    Table, TableHead, TableRow, TableCell, TableBody, Paper, IconButton } from '@mui/material';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import FileDownloadOutlinedIcon from '@mui/icons-material/FileDownloadOutlined';
import RemoveShoppingCartIcon from '@mui/icons-material/RemoveShoppingCart';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import autoTable from 'jspdf-autotable';

import ProductosSinVentasTable from './components/ProductosSinVentas';
import { apiJson } from "@/utils/apiClient";
import { useCargaDatos } from "@/utils/useCargaDatos";
import { useEstadoVista } from "@/utils/estadoVista";
import { useBusquedaConEnter } from "@/app/(DashboardLayout)/utilities/ventas/components/busquedaServidor";
import { BACKEND_URL } from '@/config';
import { notifyInfo } from "@/components/ui/toast/notify";

import HeaderSinVentasDrawer from './components/HeaderSinVentasDrawer';
import { CeldaOrden, useOrdenTabla } from "@/app/(DashboardLayout)/utilities/ventas/components/ordenTabla";
import { OrdenMovil, TarjetasMovil, useEsCelular } from "@/app/(DashboardLayout)/utilities/ventas/components/movil";

// ---- Tipos ----
type Order = 'asc' | 'desc';
type OrderBy = 'stockTotal' | 'createDate';

interface FiltroSinVentas {
    sku?: string;              // filtro exclusivo por SKU
    minStock?: number;         // default 0
    fechaInicio?: string;      // YYYY-MM-DD
    primerNivel?: string;
    categoria?: string;
    subcategoria?: string;
    /** Códigos SAP de familia y subfamilia. */
    familia?: string;
    subfamilia?: string;
}

export interface ProductoSinVentas {
    itemCode: string;
    nombre: string;
    imagen?: string | null;
    primerNivel?: string | null;
    categoria?: string | null;
    subcategoria?: string | null;
    createDate?: string | null;
    stockTotal: number;
    warehouses: Record<string, number>;
    ocDocNum?: number | null;
    ocFecha?: string | null;
    ocProveedor?: string | null;
    ocCantidad?: number | null;
    ocCreadoPor?: string | null;
}

type VentaSku = {
    docNum: number;
    docDate: string;
    createDate: string;
    customer: string;
    quantity: number;
    price: number;
    currency: string;
    lineTotal: number;
};

// Lo que muestra la vista tras una carga: tabla de sin ventas o ventas del SKU.
interface ResultadoSinVentas {
    data: ProductoSinVentas[];
    total: number;
    skuSalesMode: boolean;
    skuSalesItemCode: string;
    skuSales: VentaSku[];
}

const RESULTADO_VACIO: ResultadoSinVentas = { data: [], total: 0, skuSalesMode: false, skuSalesItemCode: '', skuSales: [] };

const limit = 20;
const ENDPOINT = '/api/informes/productos-sin-ventas';

const ProductosSinVentasPage: React.FC = () => {
    // Estado principal (tabla de sin ventas). Filtros (también el SKU), página
    // y orden se recuerdan al cambiar de vista y volver.
    const [vista, setVista] = useEstadoVista<{ filters: FiltroSinVentas; page: number; orden: Order; ordenPor: OrderBy; busqueda?: string }>(
        'informe-sin-ventas',
        () => ({ filters: { minStock: 0 }, page: 1, orden: 'desc', ordenPor: 'stockTotal' })
    );
    const { filters, page, orden, ordenPor } = vista;
    const setFilters = (f: FiltroSinVentas) => setVista((v) => ({ ...v, filters: f }));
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
    const [exportTarget, setExportTarget] = useState<'excel' | 'pdf'>('excel');

    // Helpers
    const isYYYYMMDD = (d?: string) => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);

    const splitProduct = (s?: string | null) => {
        const txt = s || '';
        const idx = txt.lastIndexOf(' / ');
        if (idx >= 0) return { nombre: txt.slice(0, idx).trim(), codeFromName: txt.slice(idx + 3).trim() };
        return { nombre: txt.trim(), codeFromName: '' };
    };

    const mapRow = (r: any): ProductoSinVentas => {
        const { image, product, itemCode, createDate } = r?.productDetail || {};
        const { nombre } = splitProduct(product);
        const [primerNivel, categoria] = String(r?.hierarchy || '').split(' / ').map((x: string) => x?.trim() || '') as [string, string];
        const subcategoria = r?.subcategory ?? '';
        const stockTotal = Number(r?.stock?.stockTotal ?? 0);
        const warehouses = (r?.stock?.warehouses || {}) as Record<string, number>;
        const po = r?.purchaseOrderDetail || {};
        return {
            itemCode: itemCode || '',
            nombre,
            imagen: image ?? null,
            primerNivel: primerNivel || null,
            categoria: categoria || null,
            subcategoria: subcategoria || null,
            createDate: createDate || null,
            stockTotal,
            warehouses,
            ocDocNum: po?.docNum ?? null,
            ocFecha: po?.createDate ?? null,
            ocProveedor: po?.supplier ?? null,
            ocCantidad: po?.quantity ?? null,
            ocCreadoPor: po?.createdBy ?? null,
        };
    };

    // URL principal con filtros, página y orden. Al cambiar se limpia al
    // instante, se cancela lo pendiente y solo se muestra la última respuesta.
    const skuTrim = (filters.sku || '').trim();
    const construirUrl = () => {
        // Rama SKU (exclusiva). Siempre forzar order=desc al consultar por SKU
        if (skuTrim) return `${BACKEND_URL}${ENDPOINT}?order=desc&itemCode=${encodeURIComponent(skuTrim)}`;

        // Rama SIN SKU (flujo tradicional)
        const params = new URLSearchParams();
        if (typeof filters.minStock === 'number') params.append('minStock', String(filters.minStock));
        if (isYYYYMMDD(filters.fechaInicio)) params.append('fechaInicio', String(filters.fechaInicio));
        if (filters.primerNivel) params.append('primerNivel', filters.primerNivel);
        if (filters.categoria) params.append('categoria', filters.categoria);
        if (filters.subcategoria) params.append('subcategoria', filters.subcategoria);
        if (filters.familia) params.append('familia', filters.familia);
        if (filters.subfamilia) params.append('subfamilia', filters.subfamilia);
        if (busqueda) params.append('buscar', busqueda);

        params.append('page', String(page));
        params.append('pageSize', String(limit));
        params.append('orderBy', ordenPor);
        params.append('order', orden);
        return `${BACKEND_URL}${ENDPOINT}?${params.toString()}`;
    };
    const urlSinVentas = construirUrl();
    const paginaPedida = page;

    const { datos: resultado, cargando: cargandoSinVentas } = useCargaDatos<ResultadoSinVentas>(
        urlSinVentas,
        async (signal) => {
            const json = await apiJson(urlSinVentas, { signal });

            if (skuTrim) {
                // Toaster con el message, si viene (solo si sigue siendo el pedido vigente)
                if (json?.message && !signal.aborted) {
                    notifyInfo(String(json.message), { durationMs: 8000 });
                }

                // si hay ventas, activamos vista de ventas y mostramos salesLast4Months ---
                if (String(json?.mode) === 'lookupItemCodeWithSales' && Array.isArray(json?.salesLast4Months)) {
                    return {
                        ...RESULTADO_VACIO, // ocultamos tabla de sin ventas
                        skuSalesMode: true,
                        skuSalesItemCode: String(json?.itemCode || skuTrim),
                        skuSales: json.salesLast4Months as VentaSku[],
                        total: json.salesLast4Months.length || 0,
                    };
                }

                // Si NO hay ventas (lookupItemCodeNoSales u otro modo): mostramos el
                // producto igual en la tabla de sin ventas (data puede venir vacía)
                const rows = Array.isArray(json?.data) ? json.data.map(mapRow) : [];
                const totalApi = typeof json?.total === 'number' ? json.total : undefined;
                return { ...RESULTADO_VACIO, data: rows, total: totalApi ?? rows.length };
            }

            const rows = Array.isArray(json?.data) ? json.data.map(mapRow) : [];
            const totalApi = typeof json?.total === 'number' ? json.total : undefined;
            const estimated = (paginaPedida - 1) * limit + rows.length + (rows.length === limit ? 1 : 0);
            return { ...RESULTADO_VACIO, data: rows, total: totalApi ?? estimated };
        },
        RESULTADO_VACIO
    );
    // si hubo error queda RESULTADO_VACIO: no se queda "pegado" en modo ventas
    const { data, total, skuSalesMode, skuSalesItemCode, skuSales } = resultado;
    const loading = cargandoSinVentas || exportando;
    const totalPages = Math.ceil(Math.max(0, total) / limit);

    useEffect(() => {
        notifyInfo("Informe actualizado a diario", {
            description: "Si necesitas información más reciente, pide al usuario ADMIN que actualice la información.",
            durationMs: 8000,
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handlePageChange = (_: React.ChangeEvent<unknown>, value: number) => {
        setPage(value);
    };

    const handleSortChange = (campo: OrderBy) => {
        const nuevoOrden = ordenPor === campo && orden === 'asc' ? 'desc' : 'asc';
        setVista((v) => ({ ...v, orden: nuevoOrden, ordenPor: campo }));
    };

    // Export (sin cambios de lógica respecto a lo existente)
    const handleOpenExportMenu = (e: React.MouseEvent<HTMLButtonElement>) => setAnchorEl(e.currentTarget);
    const handleCloseExportMenu = () => setAnchorEl(null);
    const handleSelectExportFormat = (format: 'excel' | 'pdf') => {
        setAnchorEl(null);
        setExportTarget(format);
        setOpenExportModal(true);
    };

    const exportSinVentas = async (tipo: 'excel' | 'pdf', exportLimit: number | 'all') => {
        setExportando(true);
        try {
            const paramsBase = new URLSearchParams();
            if (typeof filters.minStock === 'number') paramsBase.append('minStock', String(filters.minStock));
            if (isYYYYMMDD(filters.fechaInicio)) paramsBase.append('fechaInicio', String(filters.fechaInicio));
            if (filters.primerNivel) paramsBase.append('primerNivel', filters.primerNivel);
            if (filters.categoria) paramsBase.append('categoria', filters.categoria);
            if (filters.subcategoria) paramsBase.append('subcategoria', filters.subcategoria);
            if (filters.familia) paramsBase.append('familia', filters.familia);
            if (filters.subfamilia) paramsBase.append('subfamilia', filters.subfamilia);
            if (busqueda) paramsBase.append('buscar', busqueda);
            paramsBase.append('orderBy', ordenPor);
            paramsBase.append('order', orden);

            const fetchPage = async (pageNum: number, pageSize: number) => {
                const p = new URLSearchParams(paramsBase);
                p.append('page', String(pageNum));
                p.append('pageSize', String(pageSize));
                const res = await apiJson(`${BACKEND_URL}${ENDPOINT}?${p.toString()}`);
                const json = await res!.json();
                const rows = Array.isArray(json?.data) ? json.data.map(mapRow) : [];
                const totalApi = typeof json?.total === 'number' ? json.total : undefined;
                return { rows, totalApi };
            };

            // Traer datos según límite
            const GUESS_MAX = 1000;
            let effectiveChunk = GUESS_MAX;
            let rows: ProductoSinVentas[] = [];

            if (exportLimit !== 'all') {
                const target = Math.max(0, Number(exportLimit));
                let collected = 0;
                let pageNum = 1;

                while (collected < target) {
                    const remainingBefore = target - collected;
                    const want = Math.min(effectiveChunk, remainingBefore);

                    const { rows: r } = await fetchPage(pageNum, want);

                    if (pageNum === 1 && r.length > 0 && r.length < want) {
                        effectiveChunk = r.length;
                    }

                    rows.push(...r);
                    collected += r.length;

                    const expectedForThisPage = Math.min(effectiveChunk, remainingBefore);
                    if (r.length < expectedForThisPage) break;

                    pageNum++;
                    if (pageNum > 5000) break;
                }

                if (rows.length > target) rows = rows.slice(0, target);

            } else {
                let pageNum = 1;
                while (true) {
                    const want = effectiveChunk;
                    const { rows: r } = await fetchPage(pageNum, want);

                    if (pageNum === 1 && r.length > 0 && r.length < want) {
                        effectiveChunk = r.length;
                    }

                    rows.push(...r);

                    if (r.length < Math.min(effectiveChunk, want)) break;

                    pageNum++;
                    if (pageNum > 5000) break;
                }
            }

            if (tipo === 'excel') {
                const ws = XLSX.utils.json_to_sheet(
                    rows.map((it, idx) => ({
                        '#': idx + 1,
                        SKU: it.itemCode,
                        Nombre: it.nombre,
                        'Primer Nivel': it.primerNivel || '',
                        Categoría: it.categoria || '',
                        Subcategoría: it.subcategoria || '',
                        'Fecha creación': it.createDate ? new Date(it.createDate).toLocaleDateString() : '',
                        'Stock Total': it.stockTotal,
                        'OC N°': it.ocDocNum ?? 'N/A',
                        'OC Fecha': it.ocFecha ? new Date(it.ocFecha).toLocaleDateString() : 'N/A',
                        'OC Proveedor': it.ocProveedor ?? 'N/A',
                        'OC Cant.': it.ocCantidad ?? 'N/A',
                    }))
                );
                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, ws, 'Productos sin ventas');
                XLSX.writeFile(wb, 'productos_sin_ventas.xlsx');
            } else {
                const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
                doc.setFontSize(16);
                doc.text('Informe de Productos sin Ventas', 40, 40);

                doc.setFontSize(10);
                const info = [
                    `minStock: ${filters.minStock ?? 0}`,
                    `Fecha mínima creación: ${filters.fechaInicio || '-'}`,
                    `Jerarquía: ${(filters.primerNivel || '-')}/${(filters.categoria || '-')}/${(filters.subcategoria || '-')}`,
                    `Familia/Subfamilia: ${(filters.familia || '-')}/${(filters.subfamilia || '-')}`,
                    ...(busqueda ? [`Búsqueda: ${busqueda}`] : []),
                    `Fecha: ${new Date().toLocaleString()}`
                ];
                let startY = 60;
                const lineHeight = 14;
                info.forEach((line) => { doc.text(line, 40, startY); startY += lineHeight; });

                doc.setDrawColor(200);
                doc.setLineWidth(1);
                const infoBlockBottom = startY + 6;
                doc.line(40, infoBlockBottom, 800, infoBlockBottom);

                autoTable(doc, {
                    startY: infoBlockBottom + 12,
                    head: [[
                        '#', 'SKU', 'Nombre', 'Primer Nivel', 'Categoría', 'Subcategoría',
                        'Fecha creación', 'Stock Total', 'OC N°', 'OC Fecha', 'OC Proveedor', 'OC Cant.'
                    ]],
                    body: rows.map((it, i) => [
                        i + 1,
                        it.itemCode,
                        it.nombre,
                        it.primerNivel || '',
                        it.categoria || '',
                        it.subcategoria || '',
                        it.createDate ? new Date(it.createDate).toLocaleDateString() : '',
                        it.stockTotal,
                        it.ocDocNum ?? 'N/A',
                        it.ocFecha ? new Date(it.ocFecha).toLocaleDateString() : 'N/A',
                        it.ocProveedor ?? 'N/A',
                        it.ocCantidad ?? 'N/A',
                    ]),
                    headStyles: { fillColor: [93, 135, 255], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 10 },
                    styles: { fontSize: 9, cellPadding: 4, valign: 'middle', textColor: 20 },
                    alternateRowStyles: { fillColor: [245, 245, 245] },
                });

                doc.save('productos_sin_ventas.pdf');
            }
        } catch (e) {
            console.error('Error al exportar productos sin ventas:', e);
        } finally {
            setExportando(false);
        }
    };

    // Texto de conteo / encabezado dinámico
    const productosCountText = useMemo(() => {
        if (skuSalesMode) {
            return (
                <>Ventas últimos 4 meses para <strong>SKU {skuSalesItemCode}</strong>: <strong>{skuSales.length}</strong> movimientos</>
            );
        }
        if (total === 0) return 'Sin productos para mostrar';
        return <>Mostrando del <strong>{(page - 1) * limit + 1}</strong> al <strong>{Math.min(page * limit, total)}</strong> de <strong>{total}</strong> productos</>;
    }, [page, total, skuSalesMode, skuSales.length, skuSalesItemCode]);

    // Orden por columna de la tabla de ventas por SKU (vive aquí para no perderse al redibujar).
    const ordenVentasSku = useOrdenTabla(skuSales, {
        doc: (r) => Number(r.docNum) || r.docNum,
        fecha: (r) => String(r.docDate || r.createDate || ''),
        cliente: (r) => r.customer,
        cantidad: (r) => r.quantity,
        precio: (r) => r.price,
        moneda: (r) => r.currency,
        total: (r) => r.lineTotal,
    });

    const esCelular = useEsCelular();

    // tabla de ventas por SKU (inline, sin tocar componentes existentes) ----
    const SalesBySkuTable: React.FC<{
        rows: typeof skuSales;
    }> = ({ rows }) => {
        const fmtDate = (d?: string) => (d ? new Date(d).toLocaleDateString() : '');
        const fmtNumber = (n: number) => Intl.NumberFormat('es-CL').format(n);
        const fmtMoney = (n: number, currency: string) =>
            `${currency} ${Intl.NumberFormat('es-CL', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(n)}`;

        // En celular cada venta es una tarjeta.
        if (esCelular) {
            return (
                <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.25 }}>
                    {rows === skuSales && (
                        <OrdenMovil
                            opciones={[
                                { clave: 'fecha', titulo: 'Fecha' },
                                { clave: 'total', titulo: 'Total línea' },
                                { clave: 'cantidad', titulo: 'Cantidad' },
                                { clave: 'precio', titulo: 'Precio' },
                                { clave: 'cliente', titulo: 'Cliente' },
                                { clave: 'doc', titulo: 'Doc N°' },
                                { clave: 'moneda', titulo: 'Moneda' },
                            ]}
                            clave={ordenVentasSku.orden?.clave ?? ''}
                            direccion={ordenVentasSku.orden?.direccion ?? 'desc'}
                            onCambiar={(clave, direccion) => ordenVentasSku.setOrden({ clave, direccion })}
                        />
                    )}
                    <TarjetasMovil
                        vacio="Sin ventas para mostrar"
                        filas={(rows === skuSales ? ordenVentasSku.ordenadas : rows).map((r, idx) => ({
                            clave: `${r.docNum}-${idx}`,
                            titulo: r.customer || '—',
                            // Fecha en formato chileno solo en celular (la tabla conserva el suyo).
                            meta: [`Doc N° ${r.docNum}`, r.docDate || r.createDate ? new Date((r.docDate || r.createDate)!).toLocaleDateString('es-CL') : ''].filter(Boolean).join(' · '),
                            principales: [
                                { titulo: 'Cantidad', valor: fmtNumber(r.quantity), unidad: 'un.' },
                                { titulo: 'Total línea', valor: fmtMoney(r.lineTotal, r.currency) },
                            ],
                            detalle: [
                                { titulo: 'Fecha', valor: r.docDate || r.createDate ? new Date((r.docDate || r.createDate)!).toLocaleDateString('es-CL') : '' },
                                { titulo: 'Precio', valor: fmtMoney(r.price, r.currency) },
                                { titulo: 'Moneda', valor: r.currency },
                            ],
                        }))}
                    />
                </Box>
            );
        }

        return (
            <Paper variant="outlined" sx={{ width: '100%', overflowX: 'auto' }}>
                <Table size="small">
                    <TableHead>
                        <TableRow>
                            <CeldaOrden clave="doc" orden={ordenVentasSku.orden} onOrdenar={ordenVentasSku.ordenarPor}><strong>Doc N°</strong></CeldaOrden>
                            <CeldaOrden clave="fecha" orden={ordenVentasSku.orden} onOrdenar={ordenVentasSku.ordenarPor}><strong>Fecha</strong></CeldaOrden>
                            <CeldaOrden clave="cliente" orden={ordenVentasSku.orden} onOrdenar={ordenVentasSku.ordenarPor}><strong>Cliente</strong></CeldaOrden>
                            <CeldaOrden clave="cantidad" orden={ordenVentasSku.orden} onOrdenar={ordenVentasSku.ordenarPor} align="right"><strong>Cantidad</strong></CeldaOrden>
                            <CeldaOrden clave="precio" orden={ordenVentasSku.orden} onOrdenar={ordenVentasSku.ordenarPor} align="right"><strong>Precio</strong></CeldaOrden>
                            <CeldaOrden clave="moneda" orden={ordenVentasSku.orden} onOrdenar={ordenVentasSku.ordenarPor} align="right"><strong>Moneda</strong></CeldaOrden>
                            <CeldaOrden clave="total" orden={ordenVentasSku.orden} onOrdenar={ordenVentasSku.ordenarPor} align="right"><strong>Total línea</strong></CeldaOrden>
                        </TableRow>
                    </TableHead>
                    <TableBody>
                        {(rows === skuSales ? ordenVentasSku.ordenadas : rows).map((r, idx) => (
                            <TableRow key={`${r.docNum}-${idx}`} hover>
                                <TableCell>{r.docNum}</TableCell>
                                <TableCell>{fmtDate(r.docDate || r.createDate)}</TableCell>
                                <TableCell>{r.customer}</TableCell>
                                <TableCell align="right">{fmtNumber(r.quantity)}</TableCell>
                                <TableCell align="right">{fmtMoney(r.price, r.currency)}</TableCell>
                                <TableCell align="right">{r.currency}</TableCell>
                                <TableCell align="right">{fmtMoney(r.lineTotal, r.currency)}</TableCell>
                            </TableRow>
                        ))}
                        {rows.length === 0 && (
                            <TableRow>
                                <TableCell colSpan={7} align="center">Sin ventas para mostrar</TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </Paper>
        );
    };

    return (
        <Box p={0}>
            {/* En celular el nombre del informe ya está en la barra de arriba. */}
            <Box alignItems="center" gap={1} mb={1} sx={{ display: { xs: "none", sm: "flex" } }}>
                <RemoveShoppingCartIcon color="primary" fontSize="large" />
                <Typography variant="h4" fontWeight="bold" gutterBottom>
                    Productos sin Ventas
                </Typography>
            </Box>
            <Typography variant="body1" color="text.secondary" gutterBottom sx={{ display: { xs: "none", sm: "block" } }}>
                Revisa el detalle de productos sin ventas desde un mínimo de stock, fecha mínima de creación, categoría, subcategoría y más. (excluye almacén 04)
            </Typography>

            {/* Filtros (drawer) */}
            <HeaderSinVentasDrawer
                currentFilters={filters}
                onFilterChange={(nf) => { setFilters(nf); setPage(1); }}
            />

            <Divider sx={{ my: 3, display: { xs: "none", sm: "block" } }} />

            {/* Barra con conteo + export */}
            <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1} mb={2}>
                <Typography variant="subtitle2">{productosCountText}</Typography>

                {!skuSalesMode && (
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
                )}
            </Box>

            {skuSalesMode && !loading ? (
                // vista de ventas por SKU cuando la API trae salesLast4Months ----
                <SalesBySkuTable rows={skuSales} />
            ) : (
                // La tabla queda montada mientras carga: así el buscador no desaparece.
                <ProductosSinVentasTable
                    data={data}
                    onSortChange={handleSortChange}
                    ordenActual={orden}
                    ordenPorActual={ordenPor}
                    onOrdenMovil={(campo, o) => setVista((v) => ({ ...v, orden: o, ordenPor: campo }))}
                    buscador={skuTrim ? undefined : buscador}
                    cargando={loading}
                />
            )}
            {loading && (
                <Box display="flex" justifyContent="center" py={3}>
                    <CircularProgress />
                </Box>
            )}

            {/* Paginación solo para la lista de sin ventas */}
            {totalPages > 1 && !loading && !skuSalesMode && (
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

            {/* Modal export */}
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
                    <Button variant="contained" onClick={() => {
                        exportSinVentas(exportTarget, exportCount === -1 ? 'all' : exportCount);
                        setOpenExportModal(false);
                    }}>Exportar</Button>
                </DialogActions>
            </Dialog>
        </Box>
    );
};

export default ProductosSinVentasPage;

