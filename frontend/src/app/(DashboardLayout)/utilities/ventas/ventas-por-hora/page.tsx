"use client";

import React from "react";
import { Alert, Box, Skeleton, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import PageContainer from "@/app/(DashboardLayout)/components/container/PageContainer";
import { BACKEND_URL } from "@/config";
import { useApiDatos } from "@/utils/useCargaDatos";
import { useEstadoVista } from "@/utils/estadoVista";
import { conPeriodoRapido, etiquetaRango, rangoInicial, resolverPeriodoRapido } from "../components/RangosRapidos";
import { CANALES, Columnas, Panel, Pildoras, cifraSx, formatoMonto, formatoPesos, formatoPorcentaje, tablaSx, tinta } from "../components/estilo";
import MetricCard from "../components/MetricCard";
import DetalleTarjeta, { DetalleAbierto } from "../components/detalle/DetalleTarjeta";
import HeaderMl, { RangoMl } from "../mercado-libre/components/HeaderMl";

/*
 * Ventas por hora (01-12-2026, pedido de Yoni): en qué horas del día se
 * concentran las boletas y facturas, apiladas por canal. Pulsar un tramo de la
 * barra (o una fila de la tabla) abre las ventas de esa hora con sus folios, en
 * el mismo detalle de las otras vistas.
 *
 * Los montos COINCIDEN con el detalle de ventas: el back
 * (/api/detalle/ventas-por-hora) usa el mismo cálculo que /api/detalle/ventas
 * —mismas líneas, sin flete, canal por bodega y vendedor— y el detalle se abre
 * con los mismos filtros más la hora. Montos netos, como el resto de Ventas.
 */

type Documento = "todos" | "boleta" | "factura";
type Metrica = "documentos" | "monto";
interface Grupo {
  hora: number;
  canal: string;
  documento: "boleta" | "factura" | "otro";
  documentos: number;
  monto: number;
}
interface Respuesta {
  resumen: { documentos: number; monto: number };
  grupos: Grupo[];
}
type Filtros = RangoMl & { canales: string[]; documento: Documento; metrica: Metrica };

const MAX_DIAS = 92;
const DIA = 86_400_000;
const HORAS = Array.from({ length: 24 }, (_, h) => h);
/** Los canales de siempre más los documentos sin canal o con líneas de varios. */
const SERIES = [
  ...CANALES.map((c) => ({ clave: c.clave as string, nombre: c.nombre as string, color: c.color as string })),
  { clave: "Varios", nombre: "Varios canales", color: "#94a3b8" },
  { clave: "Otros", nombre: "Sin canal", color: "#cbd5e1" },
];
const nombreSerie = (clave: string) => SERIES.find((s) => s.clave === clave)?.nombre ?? clave;
const inicial = (): Filtros => ({ canales: [], documento: "todos", metrica: "documentos", ...rangoInicial() });
const diasDe = (r: RangoMl) => Math.round((Date.parse(r.fechaFin) - Date.parse(r.fechaInicio)) / DIA) + 1;
const tramoHora = (h: number) => `${String(h).padStart(2, "0")}:00–${String(h).padStart(2, "0")}:59`;
const cantidad = (v: number) => v.toLocaleString("es-CL");
const NOMBRE_DOC: Record<Documento, string> = { todos: "Boletas y facturas", boleta: "Solo boletas", factura: "Solo facturas" };

/** Lo que el back necesita: fechas, canales elegidos y tipo de documento. */
function consultaDe(f: Filtros): Record<string, string> {
  return {
    fechaInicio: f.fechaInicio,
    fechaFin: f.fechaFin,
    ...(f.canales.length ? { canales: f.canales.join(",") } : {}),
    ...(f.documento !== "todos" ? { documento: f.documento } : {}),
  };
}

function TooltipHora({ active, payload, label, metrica }: { active?: boolean; payload?: { dataKey: string; value: number; color: string }[]; label?: number; metrica: Metrica }) {
  if (!active || !payload?.length) return null;
  const filas = payload.filter((p) => p.value > 0).sort((a, b) => b.value - a.value);
  const total = filas.reduce((s, p) => s + p.value, 0);
  const fmt = (v: number) => (metrica === "monto" ? formatoPesos(v) : cantidad(v));
  return (
    <Box sx={{ bgcolor: "#fff", border: `1px solid ${tinta.borde}`, borderRadius: 2, p: 1.25, boxShadow: "0 4px 16px rgba(15,23,42,.08)", minWidth: 190 }}>
      <Typography sx={{ fontSize: 12, fontWeight: 700, color: tinta.secundaria, mb: 0.75 }}>{label != null ? tramoHora(label) : ""}</Typography>
      {filas.map((p) => (
        <Box key={p.dataKey} sx={{ display: "flex", justifyContent: "space-between", gap: 2, fontSize: 12.5 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, color: tinta.primaria }}>
            <Box sx={{ width: 8, height: 8, borderRadius: "2px", bgcolor: p.color }} />
            {nombreSerie(p.dataKey)}
          </Box>
          <Box sx={{ fontWeight: 600, ...cifraSx }}>{fmt(p.value)}</Box>
        </Box>
      ))}
      <Box sx={{ display: "flex", justifyContent: "space-between", gap: 2, fontSize: 12.5, mt: 0.5, pt: 0.5, borderTop: `1px solid ${tinta.borde}`, fontWeight: 700 }}>
        <span>Total</span>
        <Box sx={cifraSx}>{fmt(total)}</Box>
      </Box>
      <Typography sx={{ fontSize: 11, color: tinta.tenue, mt: 0.75 }}>Pulsa un color para ver esas ventas</Typography>
    </Box>
  );
}

export default function VentasPorHora() {
  const [filtros, setFiltros] = useEstadoVista<Filtros>("ventas-por-hora", inicial, {
    serializar: conPeriodoRapido,
    restaurar: (g) => ({ ...inicial(), ...resolverPeriodoRapido<Filtros>(g) }),
  });
  const [abierto, setAbierto] = React.useState<{ detalle: DetalleAbierto; hora: number; canal: string | null } | null>(null);

  const dias = filtros.fechaInicio && filtros.fechaFin ? diasDe(filtros) : 0;
  const rangoValido = dias > 0 && dias <= MAX_DIAS;
  const consulta = consultaDe(filtros);
  const url = rangoValido ? `${BACKEND_URL}/api/detalle/ventas-por-hora?${new URLSearchParams(consulta).toString()}` : null;
  const carga = useApiDatos<Respuesta | null>(url, null);
  const r = carga.datos;
  const metrica = filtros.metrica;
  const valor = (g: Grupo) => (metrica === "monto" ? g.monto : g.documentos);

  // Una fila por hora (0–23) con un valor por canal: lo que apila el gráfico.
  const series = SERIES.filter((s) => r?.grupos.some((g) => g.canal === s.clave));
  const datos = HORAS.map((h) => {
    const fila: Record<string, number> = { hora: h };
    for (const g of r?.grupos ?? []) if (g.hora === h) fila[g.canal] = (fila[g.canal] ?? 0) + valor(g);
    return fila;
  });
  const porHora = HORAS.map((h) => {
    const gs = (r?.grupos ?? []).filter((g) => g.hora === h);
    return {
      hora: h,
      documentos: gs.reduce((s, g) => s + g.documentos, 0),
      monto: gs.reduce((s, g) => s + g.monto, 0),
      boletas: gs.filter((g) => g.documento === "boleta").reduce((s, g) => s + g.documentos, 0),
      facturas: gs.filter((g) => g.documento === "factura").reduce((s, g) => s + g.documentos, 0),
    };
  });
  const conVentas = porHora.filter((h) => h.documentos > 0);
  const pico = (campo: "documentos" | "monto") => conVentas.reduce<(typeof porHora)[number] | null>((a, h) => (!a || h[campo] > a[campo] ? h : a), null);
  const picoDocs = pico("documentos");
  const picoMonto = pico("monto");
  const totalDocs = r?.resumen.documentos ?? 0;
  const totalMonto = r?.resumen.monto ?? 0;

  const etiquetasBase = [
    etiquetaRango(filtros.fechaInicio, filtros.fechaFin),
    NOMBRE_DOC[filtros.documento],
    filtros.canales.length ? `Canales: ${filtros.canales.map(nombreSerie).join(", ")}` : "Todos los canales",
  ];
  const abrir = (hora: number, canal: string | null) =>
    setAbierto({ hora, canal, detalle: { tipo: "ventas", titulo: `Ventas ${tramoHora(hora)}${canal ? ` · ${nombreSerie(canal)}` : ""}` } });
  /* El detalle se abre con los mismos filtros que el gráfico más la hora: lista
     exactamente los documentos que suma esa barra. Un tramo «Varios»/«Otros»
     no es un canal de línea: se abre la hora con los canales elegidos. */
  const filtrosDetalle = abierto
    ? {
        ...consulta,
        hora: String(abierto.hora),
        ...(abierto.canal && abierto.canal !== "Varios" ? { canales: abierto.canal } : {}),
      }
    : {};

  const alternarCanal = (clave: string) =>
    setFiltros((f) => ({ ...f, canales: f.canales.includes(clave) ? f.canales.filter((c) => c !== clave) : [...f.canales, clave] }));
  const enEstadoInicial = !filtros.canales.length && filtros.documento === "todos" && etiquetaRango(filtros.fechaInicio, filtros.fechaFin) === "Ayer";
  const cargando = carga.cargando;

  return (
    <PageContainer title="Ventas por hora" description="Documentos y montos por hora del día, por canal">
      <Box sx={{ maxWidth: 1680, mx: "auto" }}>
        <HeaderMl
          titulo="Ventas por hora"
          contexto={filtros.canales.length ? filtros.canales.map(nombreSerie).join(", ") : "Todos los canales"}
          rango={filtros}
          onRango={(x) => setFiltros((f) => ({ ...f, ...x }))}
          enEstadoInicial={enEstadoInicial}
          onLimpiar={() => setFiltros(inicial())}
        >
          <Pildoras<Documento>
            etiqueta="Documento"
            opciones={[
              { valor: "todos", texto: "Boletas y facturas" },
              { valor: "boleta", texto: "Boletas" },
              { valor: "factura", texto: "Facturas" },
            ]}
            valor={filtros.documento}
            onCambiar={(d) => setFiltros((f) => ({ ...f, documento: d }))}
          />
          <Pildoras<Metrica>
            etiqueta="Medir por"
            opciones={[
              { valor: "documentos", texto: "N° de documentos" },
              { valor: "monto", texto: "Monto" },
            ]}
            valor={filtros.metrica}
            onCambiar={(m) => setFiltros((f) => ({ ...f, metrica: m }))}
          />
        </HeaderMl>

        {/* Canales: se eligen uno, varios o ninguno (= todos). */}
        <Box role="group" aria-label="Canales" sx={{ display: "flex", flexWrap: "wrap", gap: 0.75, mb: 2 }}>
          <Box component="span" sx={{ fontSize: 12, fontWeight: 600, color: tinta.secundaria, alignSelf: "center", mr: 0.5 }}>
            Canales:
          </Box>
          {SERIES.filter((s) => s.clave !== "Varios").map((s) => {
            const marcado = filtros.canales.includes(s.clave);
            return (
              <Box
                key={s.clave}
                component="button"
                type="button"
                aria-pressed={marcado}
                onClick={() => alternarCanal(s.clave)}
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 0.75,
                  border: `1px solid ${marcado ? s.color : tinta.borde}`,
                  bgcolor: marcado ? `${s.color}1a` : "#fff",
                  color: marcado ? tinta.primaria : tinta.secundaria,
                  fontWeight: marcado ? 700 : 600,
                  fontSize: 12,
                  borderRadius: 999,
                  px: 1.25,
                  py: 0.35,
                  cursor: "pointer",
                  fontFamily: "inherit",
                }}
              >
                <Box sx={{ width: 8, height: 8, borderRadius: "2px", bgcolor: s.color }} />
                {s.nombre}
              </Box>
            );
          })}
          {filtros.canales.length > 0 && (
            <Box component="button" type="button" onClick={() => setFiltros((f) => ({ ...f, canales: [] }))} sx={{ border: 0, bgcolor: "transparent", color: tinta.acento, fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
              Todos
            </Box>
          )}
        </Box>

        {!rangoValido ? (
          <Alert severity="info" sx={{ mb: 2 }}>Elige un rango de hasta {MAX_DIAS} días.</Alert>
        ) : carga.error ? (
          <Alert severity="error" sx={{ mb: 2 }}>{carga.error instanceof Error ? carga.error.message : "No se pudo cargar el informe."}</Alert>
        ) : null}

        <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" }, gap: 1.5, mb: 2 }}>
          <MetricCard title="Documentos" value={cantidad(totalDocs)} subtitle={NOMBRE_DOC[filtros.documento]} cargando={cargando} />
          <MetricCard title="Monto neto" value={formatoMonto(totalMonto)} subtitle="sin IVA, igual que el detalle" cargando={cargando} />
          <MetricCard title="Hora con más documentos" value={picoDocs ? tramoHora(picoDocs.hora) : "—"} subtitle={picoDocs ? `${cantidad(picoDocs.documentos)} documentos` : ""} cargando={cargando} onClick={picoDocs ? () => abrir(picoDocs.hora, null) : undefined} />
          <MetricCard title="Hora con más monto" value={picoMonto ? tramoHora(picoMonto.hora) : "—"} subtitle={picoMonto ? formatoPesos(picoMonto.monto) : ""} cargando={cargando} onClick={picoMonto ? () => abrir(picoMonto.hora, null) : undefined} />
        </Box>

        <Panel
          titulo={metrica === "monto" ? "Monto neto por hora" : "Documentos por hora"}
          descripcion="Apilado por canal. Pulsa un color de la barra para ver esas ventas con sus folios."
          sx={{ mb: 2, height: "auto" }}
        >
          {cargando && !r ? (
            <Skeleton variant="rounded" height={340} />
          ) : totalDocs === 0 ? (
            <Typography sx={{ color: tinta.tenue, fontSize: 13, py: 8, textAlign: "center" }}>Sin ventas en el período.</Typography>
          ) : (
            <Box sx={{ height: 340 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={datos} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#eef2f7" />
                  <XAxis dataKey="hora" tickFormatter={(h: number) => String(h).padStart(2, "0")} tick={{ fontSize: 11, fill: tinta.secundaria }} tickLine={false} axisLine={false} />
                  <YAxis tickFormatter={(v: number) => (metrica === "monto" ? formatoMonto(v) : cantidad(v))} tick={{ fontSize: 11, fill: tinta.secundaria }} tickLine={false} axisLine={false} width={metrica === "monto" ? 64 : 44} />
                  <Tooltip content={<TooltipHora metrica={metrica} />} cursor={{ fill: "#f1f5f9" }} />
                  {series.map((s, i) => (
                    <Bar
                      key={s.clave}
                      dataKey={s.clave}
                      stackId="hora"
                      fill={s.color}
                      radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
                      cursor="pointer"
                      onClick={(d: { payload?: { hora: number } }) => d?.payload && abrir(d.payload.hora, s.clave)}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </Box>
          )}
          {series.length > 0 && (
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, mt: 1.5 }}>
              {series.map((s) => (
                <Box key={s.clave} sx={{ display: "flex", alignItems: "center", gap: 0.75, fontSize: 12.5, color: tinta.secundaria }}>
                  <Box sx={{ width: 10, height: 10, borderRadius: "2px", bgcolor: s.color }} />
                  {s.nombre}
                </Box>
              ))}
            </Box>
          )}
        </Panel>

        <Panel titulo="Detalle por hora" descripcion="Pulsa una hora para ver todas sus ventas con sus folios." sx={{ height: "auto" }}>
          <Box sx={{ overflowX: "auto" }}>
            <Table size="small" sx={tablaSx}>
              <Columnas anchos={[22, 14, 14, 14, 22, 14]} />
              <TableHead>
                <TableRow>
                  <TableCell>Hora</TableCell>
                  <TableCell align="right">Documentos</TableCell>
                  <TableCell align="right">Boletas</TableCell>
                  <TableCell align="right">Facturas</TableCell>
                  <TableCell align="right">Monto neto</TableCell>
                  <TableCell align="right">% del día</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {conVentas.map((h) => (
                  <TableRow key={h.hora} hover onClick={() => abrir(h.hora, null)} sx={{ cursor: "pointer" }}>
                    <TableCell>{tramoHora(h.hora)}</TableCell>
                    <TableCell align="right" sx={cifraSx}>{cantidad(h.documentos)}</TableCell>
                    <TableCell align="right" sx={cifraSx}>{cantidad(h.boletas)}</TableCell>
                    <TableCell align="right" sx={cifraSx}>{cantidad(h.facturas)}</TableCell>
                    <TableCell align="right" sx={cifraSx}>{formatoPesos(h.monto)}</TableCell>
                    <TableCell align="right" sx={cifraSx}>{formatoPorcentaje(totalDocs ? (h.documentos / totalDocs) * 100 : 0)}</TableCell>
                  </TableRow>
                ))}
                {conVentas.length > 0 && (
                  <TableRow sx={{ "& td": { fontWeight: 750, borderTop: `1.5px solid ${tinta.secundaria}` } }}>
                    <TableCell>Total</TableCell>
                    <TableCell align="right" sx={cifraSx}>{cantidad(totalDocs)}</TableCell>
                    <TableCell align="right" sx={cifraSx}>{cantidad(conVentas.reduce((s, h) => s + h.boletas, 0))}</TableCell>
                    <TableCell align="right" sx={cifraSx}>{cantidad(conVentas.reduce((s, h) => s + h.facturas, 0))}</TableCell>
                    <TableCell align="right" sx={cifraSx}>{formatoPesos(totalMonto)}</TableCell>
                    <TableCell align="right" sx={cifraSx}>100%</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </Box>
          <Typography sx={{ fontSize: 12, color: tinta.tenue, mt: 1.5 }}>
            La hora es la del documento en SAP: en la caja es la hora de la venta; en la web y los marketplaces, la hora en que se integró el pedido (puede ir en tandas).
          </Typography>
        </Panel>

        <DetalleTarjeta
          abierto={abierto?.detalle ?? null}
          filtros={filtrosDetalle}
          etiquetasFiltros={abierto ? [...etiquetasBase, `Hora ${tramoHora(abierto.hora)}`, ...(abierto.canal ? [`Canal: ${nombreSerie(abierto.canal)}`] : [])] : etiquetasBase}
          onClose={() => setAbierto(null)}
        />
      </Box>
    </PageContainer>
  );
}
