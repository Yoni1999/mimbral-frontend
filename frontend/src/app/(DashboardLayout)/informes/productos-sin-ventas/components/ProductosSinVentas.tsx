'use client';
import { useRouter } from 'next/navigation';

import React, { useMemo, useState } from 'react';
import {
  Box, Typography, TextField, TableContainer, Paper, Table, TableHead, TableRow,
  TableBody, Avatar, TableSortLabel, IconButton, Popover, List, ListItem, ListItemText, Chip
} from '@mui/material';
import { styled } from '@mui/material/styles';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { ProductoSinVentas } from '../page';
import { notifySuccess, notifyError } from '@/components/ui/toast/notify';
import { BarraListaMovil, TarjetasMovil, useEsCelular } from '@/app/(DashboardLayout)/utilities/ventas/components/movil';
import { BuscadorServidor, enterParaBuscar } from '@/app/(DashboardLayout)/utilities/ventas/components/busquedaServidor';

// Mantener estilos y estructura de tabla como en ProductosMenosRentablesTable
const PlaceholderImg = 'https://res.cloudinary.com/dhzahos7u/image/upload/v1748960388/producto_sin_imagen_vqaps4.jpg';

type Order = 'asc' | 'desc';
type OrderBy = 'stockTotal' | 'createDate';

interface Props {
  data: ProductoSinVentas[];
  onSortChange: (campo: OrderBy) => void;
  ordenActual: Order;
  ordenPorActual: OrderBy;
  /** En celular el orden se elige con campo y dirección a la vez. */
  onOrdenMovil?: (campo: OrderBy, orden: Order) => void;
  /** Si viene, la búsqueda la hace el back sobre toda la lista y se aplica con Enter. */
  buscador?: BuscadorServidor;
  /** Mientras carga el buscador sigue visible y las filas muestran un aviso. */
  cargando?: boolean;
}

const StyledTableCell = styled('td')(({ theme }) => ({
  padding: theme.spacing(1.5),
  borderBottom: `1px solid ${theme.palette.divider}`,
  '&:first-of-type': { width: 64 }
})) as any;

const StyledHeadCell = styled('th')(({ theme }) => ({
  padding: theme.spacing(1.5),
  borderBottom: `1px solid ${theme.palette.divider}`,
  background: theme.palette.primary.main,
  color: theme.palette.primary.contrastText,
  fontWeight: 600,
})) as any;

const StyledTableRow = styled('tr')(({ theme }) => ({
  '&:nth-of-type(odd)': { backgroundColor: theme.palette.action.hover },
})) as any;

///////////// Copiado robusto: usa Clipboard API si existe; si no, fallback con textarea + execCommand
export const copyToClipboard = async (text: string): Promise<boolean> => {
  try {
    if (typeof navigator !== 'undefined' && (navigator as any).clipboard && window.isSecureContext) {
      await (navigator as any).clipboard.writeText(text);
      return true;
    }
  } catch (_e) {
    // seguimos al fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (_e) {
    return false;
  }
};
/////////////

const ProductosSinVentasTable: React.FC<Props> = ({ data, onSortChange, ordenActual, ordenPorActual, onOrdenMovil, buscador, cargando = false }) => {
  const esCelular = useEsCelular();
  const router = useRouter();
  const [busqueda, setBusqueda] = useState('');
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [skuOpen, setSkuOpen] = useState<string>('');

  // Con buscador la búsqueda la resuelve el back sobre toda la lista.
  const filteredData = useMemo(() =>
    cargando ? [] : buscador ? data : data.filter((p) =>
      (p.nombre || '').toLowerCase().includes(busqueda.toLowerCase()) ||
      (p.itemCode || '').toLowerCase().includes(busqueda.toLowerCase())
    ), [data, busqueda, buscador, cargando]);
  const textoVacio = cargando
    ? 'Cargando datos...'
    : (buscador?.texto || busqueda) ? 'No se encontraron productos con ese filtro.' : 'Sin datos disponibles...';

  const handleSort = (campo: OrderBy) => () => onSortChange(campo);

  const handleOpenWH = (e: React.MouseEvent<HTMLElement>, sku: string) => {
    setAnchorEl(e.currentTarget);
    setSkuOpen(sku);
  };
  const handleCloseWH = () => {
    setAnchorEl(null);
    setSkuOpen('');
  };
  const open = Boolean(anchorEl);
  const whList = filteredData.find(r => r.itemCode === skuOpen)?.warehouses || {};

  ///////////// para copiar sku
  const handleCopySku = async (sku: string) => {
    const ok = await copyToClipboard(sku);
    if (ok) {
      notifySuccess(`SKU ${sku} copiado`);
    } else {
      notifyError('No se pudo copiar el SKU. Prueba manualmente con Ctrl/Cmd + C.');
    }
  };
  /////////////

  ///////////// --- Popover para "Última OC" ---
  const [ocAnchorEl, setOcAnchorEl] = useState<HTMLElement | null>(null);
  const [ocSkuOpen, setOcSkuOpen] = useState<string>('');
  const handleOpenOC = (e: React.MouseEvent<HTMLElement>, sku: string) => {
    setOcAnchorEl(e.currentTarget);
    setOcSkuOpen(sku);
  };
  const handleCloseOC = () => {
    setOcAnchorEl(null);
    setOcSkuOpen('');
  };
  /////////////

  return (
    <Box mt={3}>
      <Typography variant="h6" fontWeight={600} mb={1}>
        Productos sin ventas
      </Typography>

      {buscador && !esCelular && (
        <Box mb={2}>
          <TextField
            label="Buscar por nombre o SKU"
            variant="outlined"
            size="small"
            sx={{ width: 280 }}
            value={buscador.texto}
            onChange={(e) => buscador.cambiar(e.target.value)}
            onKeyDown={enterParaBuscar(buscador)}
            helperText="Enter para buscar"
          />
        </Box>
      )}

      {esCelular ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          {(onOrdenMovil || buscador) && (
            <BarraListaMovil
              buscar={buscador ? { valor: buscador.texto, onCambiar: buscador.cambiar, onEnviar: buscador.enviar, placeholder: 'Buscar por nombre o SKU' } : undefined}
              orden={onOrdenMovil ? {
                opciones: [
                  { clave: 'stockTotal', titulo: 'Stock total' },
                  { clave: 'createDate', titulo: 'Fecha creación' },
                ],
                clave: ordenPorActual,
                direccion: ordenActual,
                onCambiar: (clave, direccion) => onOrdenMovil?.(clave as OrderBy, direccion),
              } : undefined}
            />
          )}
          <TarjetasMovil
            vacio={textoVacio}
            filas={filteredData.map((row, idx) => ({
              clave: `${row.itemCode}-${idx}`,
              titulo: row.nombre,
              meta: [
                row.itemCode,
                [row.primerNivel, row.categoria, row.subcategoria].filter(Boolean).join(' › '),
              ].filter(Boolean).join(' · '),
              imagen: row.imagen?.startsWith('http') ? row.imagen : null,
              // La hoja abre la ficha del producto y, aparte, copia el SKU como al tocar el nombre en la tabla.
              onAbrir: () => router.push(`/utilities/analisis-producto1.1?itemCode=${encodeURIComponent(row.itemCode)}`),
              accionSecundaria: { label: 'Copiar SKU', onClick: () => handleCopySku(row.itemCode) },
              principales: [
                { titulo: 'Stock total', valor: (row.stockTotal ?? 0).toLocaleString('es-CL'), unidad: 'un.' },
                { titulo: 'Creación', valor: row.createDate ? new Date(row.createDate).toLocaleDateString('es-CL') : '-', prefijo: 'creado' },
                { titulo: 'Última OC', valor: row.ocDocNum ? `#${row.ocDocNum}` : '—', prefijo: 'OC' },
              ],
              detalle: [
                ...Object.entries(row.warehouses || {}).map(([wh, qty]) => ({ titulo: `Almacén ${wh}`, valor: Number(qty).toLocaleString('es-CL') })),
                ...(row.ocDocNum
                  ? [
                      { titulo: 'Fecha OC', valor: row.ocFecha ? new Date(row.ocFecha).toLocaleDateString('es-CL') : '—' },
                      { titulo: 'Proveedor OC', valor: row.ocProveedor ?? 'N/A' },
                      { titulo: 'Cantidad OC', valor: row.ocCantidad != null ? Number(row.ocCantidad).toLocaleString('es-CL') : 'N/A' },
                      { titulo: 'OC creada por', valor: row.ocCreadoPor ?? 'N/A' },
                    ]
                  : []),
              ],
            }))}
          />
        </Box>
      ) : (
      <TableContainer component={Paper} sx={{ borderRadius: 2 }}>
        <Table stickyHeader>
          <TableHead>
            <TableRow>
              <StyledHeadCell>Imagen</StyledHeadCell>
              <StyledHeadCell>Producto (SKU)</StyledHeadCell>
              <StyledHeadCell>Primer Nivel / Categoría</StyledHeadCell>

              <StyledHeadCell>
                <TableSortLabel
                  active={ordenPorActual === 'createDate'}
                  direction={ordenPorActual === 'createDate' ? ordenActual : 'asc'}
                  onClick={handleSort('createDate')}
                >
                  Fecha creación
                </TableSortLabel>
              </StyledHeadCell>

              <StyledHeadCell>
                <TableSortLabel
                  active={ordenPorActual === 'stockTotal'}
                  direction={ordenPorActual === 'stockTotal' ? ordenActual : 'asc'}
                  onClick={handleSort('stockTotal')}
                >
                  Stock Total
                </TableSortLabel>
              </StyledHeadCell>

              <StyledHeadCell>Almacenes</StyledHeadCell>
              <StyledHeadCell>Última OC</StyledHeadCell>
            </TableRow>
          </TableHead>

          <TableBody>
            {filteredData.map((row, idx) => (
              <StyledTableRow key={`${row.itemCode}-${idx}`}>
                <StyledTableCell>
                  <Avatar
                    src={row.imagen || PlaceholderImg}
                    alt={row.nombre}
                    sx={{ width: 48, height: 48 }}
                    variant="rounded"
                  />
                </StyledTableCell>

                <StyledTableCell>
                  <Box
                    onClick={() => handleCopySku(row.itemCode)}
                    sx={{
                      cursor: 'pointer',
                      userSelect: 'none',
                      '&:hover .skuCopy': { textDecoration: 'underline' },
                    }}
                    title="Copiar SKU"
                    role="button"
                  >
                    <Typography fontWeight={600}>{row.nombre}</Typography>
                    <Typography className="skuCopy" variant="caption" color="text.secondary">
                      {row.itemCode}
                    </Typography>
                  </Box>
                </StyledTableCell>

                <StyledTableCell>
                  <Typography>{row.primerNivel || ''}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {row.categoria || ''}{row.subcategoria ? ` / ${row.subcategoria}` : ''}
                  </Typography>
                </StyledTableCell>

                <StyledTableCell>
                  {row.createDate ? new Date(row.createDate).toLocaleDateString() : '-'}
                </StyledTableCell>

                <StyledTableCell>
                  <Chip label={row.stockTotal} color={row.stockTotal > 0 ? 'primary' : 'default'} size="small" />
                </StyledTableCell>

                <StyledTableCell>
                  <IconButton size="small" onClick={(e) => handleOpenWH(e, row.itemCode)} aria-label="Ver almacenes">
                    <InfoOutlinedIcon fontSize="small" />
                  </IconButton>
                </StyledTableCell>

                <StyledTableCell>
                  {row.ocDocNum ? (
                    <>
                      <Typography variant="body2">#{row.ocDocNum}</Typography>

                      <Box display="flex" alignItems="center" gap={0.5}>
                        <Typography variant="caption" color="text.secondary">
                          {row.ocFecha ? new Date(row.ocFecha).toLocaleDateString() : ''}
                        </Typography>

                        <IconButton
                          size="small"
                          onClick={(e) => handleOpenOC(e, row.itemCode)}
                          aria-label="Ver detalle de la OC"
                        >
                          <InfoOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Box>
                    </>
                  ) : (
                    '—'
                  )}
                </StyledTableCell>

              </StyledTableRow>
            ))}

            {filteredData.length === 0 && (
              <StyledTableRow>
                <StyledTableCell colSpan={12} style={{ textAlign: 'center' }}>
                  <Typography variant="body2" color="text.secondary">
                    {textoVacio}
                  </Typography>
                </StyledTableCell>
              </StyledTableRow>
            )}
          </TableBody>
        </Table>
      </TableContainer>
      )}

      {/* Popover con desglose por almacén (consistente y minimalista) */}
      <Popover
        open={open}
        anchorEl={anchorEl}
        onClose={handleCloseWH}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      >
        <Box p={1.5} minWidth={260}>
          <List dense>
            {Object.keys(whList).length === 0 ? (
              <ListItem><ListItemText primary="Sin datos de almacenes" /></ListItem>
            ) : (
              Object.entries(whList).map(([wh, qty]) => (
                <ListItem key={wh}>
                  <ListItemText primary={wh} secondary={`Stock: ${qty}`} />
                </ListItem>
              ))
            )}
          </List>
        </Box>
      </Popover>
      {/* Popover con detalle de Última OC */}
      <Popover
        open={Boolean(ocAnchorEl)}
        anchorEl={ocAnchorEl}
        onClose={handleCloseOC}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
      >
        <Box p={1.5} minWidth={280}>
          {(() => {
            const oc = filteredData.find(r => r.itemCode === ocSkuOpen);
            return (
              <List dense>
                <ListItem>
                  <ListItemText primary="Proveedor" secondary={oc?.ocProveedor ?? 'N/A'} />
                </ListItem>
                <ListItem>
                  <ListItemText primary="Cantidad" secondary={oc?.ocCantidad ?? 'N/A'} />
                </ListItem>
                <ListItem>
                  <ListItemText primary="Creado por" secondary={oc?.ocCreadoPor ?? 'N/A'} />
                </ListItem>
              </List>
            );
          })()}
        </Box>
      </Popover>
    </Box>
  );
};

export default ProductosSinVentasTable;
