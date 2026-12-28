// informes/productos-menos-rentables/components/ProductosMenosRentablesTable.tsx
'use client';

import { useRouter } from 'next/navigation';
import React, { useState } from 'react';
import {
  Box, Typography, TextField, TableContainer, Paper, Table, TableHead, TableRow,
  TableBody, Avatar, TableSortLabel
} from '@mui/material';
import { styled } from '@mui/material/styles';
import { notifySuccess, notifyError } from '@/components/ui/toast/notify';
import { BarraListaMovil, TarjetasMovil, useEsCelular } from '@/app/(DashboardLayout)/utilities/ventas/components/movil';
import { BuscadorServidor, enterParaBuscar } from '@/app/(DashboardLayout)/utilities/ventas/components/busquedaServidor';
import { formatoMonto, formatoPorcentaje } from '@/app/(DashboardLayout)/utilities/ventas/components/estilo';

// Si ya existen estos helpers, impórtalos como en ventas:
// import { formatVentas, formatUnidades } from '@/utils/format';
// Si NO existen, avísame y uso el mismo import/path que tú usas.

interface ProductoRow {
  sku: string;
  nombre: string;
  imagen?: string;
  primerNivel?: string | null;
  categoria?: string | null;
  cantidadVendida: number;
  facturasUnicas: number;
  totalVentas: number;
  margenBruto: number;
  margenPorcentaje: number;
  precioPromedio: number;
  stockCanal: number;
  stockChorrillo?: number;
  stockOnOrder?: number;
}

type Order = 'asc' | 'desc';
type OrderBy = 'cantidadVendida' | 'facturasUnicas' | 'totalVentas' | 'margenBruto' | 'precioPromedio';

interface Props {
  data: ProductoRow[];
  onSortChange: (campo: OrderBy) => void;
  ordenActual: Order;
  ordenPorActual: OrderBy;
  /** Si viene, la búsqueda la hace el back sobre toda la lista y se aplica con Enter. */
  buscador?: BuscadorServidor;
  /** Mientras carga el buscador sigue visible y las filas muestran un aviso. */
  cargando?: boolean;
}

const PlaceholderImg = 'https://res.cloudinary.com/dhzahos7u/image/upload/v1748960388/producto_sin_imagen_vqaps4.jpg';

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

const ProductosMenosRentablesTable: React.FC<Props> = ({ data, onSortChange, ordenActual, ordenPorActual, buscador, cargando = false }) => {
  const [busquedaLocal, setBusquedaLocal] = useState('');
  const busqueda = buscador ? buscador.texto : busquedaLocal;
  const setBusqueda = buscador ? buscador.cambiar : setBusquedaLocal;
  const esCelular = useEsCelular();
  const router = useRouter();

  // Con buscador la búsqueda la resuelve el back sobre toda la lista.
  const filteredData = cargando ? [] : buscador ? data : data.filter((p) =>
    p.nombre.toLowerCase().includes(busqueda.toLowerCase()) ||
    p.sku.toLowerCase().includes(busqueda.toLowerCase())
  );
  const textoVacio = cargando ? 'Cargando datos...' : 'No se encontraron productos con ese filtro.';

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

  return (
    <Box mt={3}>
      <Typography variant="h6" fontWeight={600} mb={1}>
        Productos menos rentables
      </Typography>

      {!esCelular && (
      <Box mb={2}>
        <TextField
          label="Buscar por nombre o SKU"
          variant="outlined"
          size="small"
          sx={{ width: { xs: '100%', sm: 280 } }}
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          onKeyDown={buscador ? enterParaBuscar(buscador) : undefined}
          helperText={buscador ? 'Enter para buscar' : undefined}
        />
      </Box>
      )}

      {esCelular ? (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <BarraListaMovil
            buscar={{ valor: busqueda, onCambiar: setBusqueda, onEnviar: buscador?.enviar, placeholder: 'Buscar por nombre o SKU' }}
            orden={{
            opciones: [
              { clave: 'margenBruto', titulo: 'Margen bruto' },
              { clave: 'totalVentas', titulo: 'Total ventas' },
              { clave: 'cantidadVendida', titulo: 'Cant. vendida' },
              { clave: 'facturasUnicas', titulo: 'Transacciones' },
              { clave: 'precioPromedio', titulo: 'Precio prom. venta' },
            ],
            clave: ordenPorActual,
            direccion: ordenActual,
            // Igual que el encabezado: otra columna parte ascendente y la misma invierte.
            onCambiar: (clave, direccion) => {
              if (clave !== ordenPorActual || direccion !== ordenActual) onSortChange(clave as OrderBy);
            },
            }}
          />
          <TarjetasMovil
            vacio={textoVacio}
            filas={filteredData.map((row, idx) => ({
              clave: row.sku + idx,
              titulo: row.nombre,
              meta: [row.sku, [row.primerNivel, row.categoria].filter(Boolean).join(' › ')].filter(Boolean).join(' · '),
              imagen: row.imagen?.startsWith('http') ? row.imagen : null,
              // La lista ya es un ranking (de menos a más rentable): sin búsqueda se numera.
              rango: busqueda ? undefined : idx + 1,
              // La hoja abre la ficha del producto y, aparte, copia el SKU como al tocar el nombre en la tabla.
              onAbrir: () => router.push(`/utilities/analisis-producto1.1?itemCode=${encodeURIComponent(row.sku)}`),
              accionSecundaria: { label: 'Copiar SKU', onClick: () => handleCopySku(row.sku) },
              principales: [
                { titulo: 'Unidades', valor: row.cantidadVendida.toLocaleString('es-CL'), unidad: 'un.' },
                { titulo: 'Venta', valor: formatoMonto(row.totalVentas) },
                { titulo: 'Margen', valor: formatoPorcentaje(row.margenPorcentaje), chip: row.margenPorcentaje },
              ],
              detalle: [
                { titulo: 'Margen bruto', valor: formatoMonto(row.margenBruto) },
                { titulo: 'Transacciones', valor: (row.facturasUnicas ?? 0).toLocaleString('es-CL') },
                { titulo: 'Precio prom. venta', valor: formatoMonto(row.precioPromedio) },
                { titulo: 'Stock actual', valor: row.stockCanal.toLocaleString('es-CL') },
                { titulo: 'Stock Chorrillos', valor: row.stockChorrillo != null ? row.stockChorrillo.toLocaleString('es-CL') : 'N/A' },
                { titulo: 'OC (On Order)', valor: row.stockOnOrder != null ? row.stockOnOrder.toLocaleString('es-CL') : 'N/A' },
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
                  active={ordenPorActual === 'cantidadVendida'}
                  direction={ordenPorActual === 'cantidadVendida' ? ordenActual : 'asc'}
                  onClick={() => onSortChange('cantidadVendida')}
                >
                  Cant. Vendida
                </TableSortLabel>
              </StyledHeadCell>

              <StyledHeadCell>
                <TableSortLabel
                  active={ordenPorActual === 'facturasUnicas'}
                  direction={ordenPorActual === 'facturasUnicas' ? ordenActual : 'asc'}
                  onClick={() => onSortChange('facturasUnicas')}
                >
                  Transacciones
                </TableSortLabel>
              </StyledHeadCell>

              <StyledHeadCell>
                <TableSortLabel
                  active={ordenPorActual === 'totalVentas'}
                  direction={ordenPorActual === 'totalVentas' ? ordenActual : 'asc'}
                  onClick={() => onSortChange('totalVentas')}
                >
                  Total Ventas
                </TableSortLabel>
              </StyledHeadCell>

              <StyledHeadCell>
                <TableSortLabel
                  active={ordenPorActual === 'margenBruto'}
                  direction={ordenPorActual === 'margenBruto' ? ordenActual : 'asc'}
                  onClick={() => onSortChange('margenBruto')}
                >
                  Margen Bruto / %
                </TableSortLabel>
              </StyledHeadCell>

              <StyledHeadCell>
                <TableSortLabel
                  active={ordenPorActual === 'precioPromedio'}
                  direction={ordenPorActual === 'precioPromedio' ? ordenActual : 'asc'}
                  onClick={() => onSortChange('precioPromedio')}
                >
                  Precio Prom. Venta
                </TableSortLabel>
              </StyledHeadCell>

              <StyledHeadCell>Stock Actual</StyledHeadCell>
              <StyledHeadCell>Stock Chorrillos</StyledHeadCell>
              <StyledHeadCell>OC (On Order)</StyledHeadCell>
            </TableRow>
          </TableHead>

          <TableBody>
            {filteredData.map((row, idx) => (
              <StyledTableRow key={row.sku + idx}>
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
                    onClick={() => handleCopySku(row.sku)}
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
                      {row.sku}
                    </Typography>
                  </Box>
                </StyledTableCell>

                <StyledTableCell>
                  <Typography>{row.primerNivel || ''}</Typography>
                  <Typography variant="caption" color="text.secondary">{row.categoria || ''}</Typography>
                </StyledTableCell>

                <StyledTableCell>{row.cantidadVendida.toLocaleString()}</StyledTableCell>
                <StyledTableCell>{row.facturasUnicas}</StyledTableCell>
                <StyledTableCell>{row.totalVentas.toLocaleString('es-CL')}</StyledTableCell>

                <StyledTableCell>
                  <Typography>{row.margenBruto.toLocaleString('es-CL')}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {row.margenPorcentaje.toFixed(2)}%
                  </Typography>
                </StyledTableCell>

                <StyledTableCell>{row.precioPromedio.toLocaleString('es-CL')}</StyledTableCell>
                <StyledTableCell>{row.stockCanal.toLocaleString()}</StyledTableCell>
                <StyledTableCell>{row.stockChorrillo ?? 'N/A'}</StyledTableCell>
                <StyledTableCell>{row.stockOnOrder ?? 'N/A'}</StyledTableCell>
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
    </Box>
  );
};

export default ProductosMenosRentablesTable;
