"use client";

import React from "react";
import { Box, Button, CircularProgress, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { IconDownload } from "@tabler/icons-react";
import { BarraParticipacion, ChipMargen, Columnas, Panel, TextoCelda, formatoMonto, formatoPesos, formatoPorcentaje, tablaSx, tinta } from "../estilo";
import { FiltrosDetalle, descargarExcel, fechaCorta, todasLasFilas, useListaDetalle } from "./comun";
import { Buscador, Encabezado, FilasCargando, FranjaResumen, Paginador, SinResultados } from "./piezas";
import PanelCliente from "./PanelCliente";
import { BarraListaMovil, TarjetasMovil, useEsCelular } from "../movil";

export interface FilaCliente {
  codigo: string;
  nombre: string;
  rut?: string;
  telefono?: string;
  correo?: string;
  ciudad?: string;
  venta: number;
  documentos: number;
  unidades: number;
  productos: number;
  margen?: number;
  ticket: number;
  primeraCompra: string;
  ultimaCompra: string;
  notas: number;
  montoNotas: number;
  /** Lugar del cliente en el ranking por venta (mismos filtros). */
  posicion?: number;
}

interface ResumenClientes {
  clientes: number;
  venta: number;
  documentos: number;
  unidades: number;
  margen?: number;
  montoNotas: number;
}

const ENDPOINT_CLIENTES = "/api/detalle/clientes";

/** Top N por venta, o un RUT puntual (Clientes por vendedor). Sin modo, la
 *  lista completa paginada con buscador, como siempre. */
export type ModoListaClientes = { tipo: "top"; top: number } | { tipo: "rut"; rut: string };

type Orden = { orden: string; direccion: "asc" | "desc" };

/** Orden local del top (ya viene entero del servidor, ordenado por venta). */
const VALOR_ORDEN: Record<string, (f: FilaCliente) => number | string> = {
  venta: (f) => f.venta,
  documentos: (f) => f.documentos,
  productos: (f) => f.productos,
  unidades: (f) => f.unidades,
  ticket: (f) => f.ticket,
  ultima: (f) => f.ultimaCompra ?? "",
  notas: (f) => f.montoNotas,
  cliente: (f) => f.nombre ?? "",
  margen: (f) => (f.venta ? (f.margen ?? 0) / f.venta : 0),
};
const ordenarLocal = (filas: FilaCliente[], o: Orden) => {
  const valor = VALOR_ORDEN[o.orden] ?? VALOR_ORDEN.venta;
  const signo = o.direccion === "asc" ? 1 : -1;
  return [...filas].sort((a, b) => {
    const x = valor(a);
    const y = valor(b);
    return (typeof x === "string" ? x.localeCompare(String(y), "es") : x - Number(y)) * signo;
  });
};

/** Lugar en el ranking, delante del nombre. */
const Lugar = ({ n }: { n?: number }) =>
  n ? (
    <Box
      component="span"
      sx={{ display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0, minWidth: 24, height: 20, px: 0.5, mr: 0.75, mt: 0.25, borderRadius: "6px", bgcolor: "#f1f5f9", color: tinta.secundaria, fontSize: 11, fontWeight: 700 }}
    >
      {n}
    </Box>
  ) : null;
/** A quién se le vendió: cada cliente con su venta, documentos, productos,
 *  ticket y notas de crédito. Al pulsar uno se abre su detalle (productos,
 *  documentos y notas). Se descarga en Excel. */
export default function ListaClientes({
  filtros,
  etiquetas,
  modo,
  titulo = "Clientes",
}: {
  filtros: FiltrosDetalle;
  etiquetas: string[];
  modo?: ModoListaClientes;
  titulo?: string;
}) {
  const top = modo?.tipo === "top" ? modo.top : 0;
  const enTop = top > 0;
  const rut = modo?.tipo === "rut" ? modo.rut : "";
  const l = useListaDetalle<FilaCliente, ResumenClientes>(
    ENDPOINT_CLIENTES,
    filtros,
    { orden: "venta", direccion: "desc" },
    enTop ? top : 50,
    rut ? { rut } : {}
  );
  const r = l.resumen;
  // En el top el servidor entrega los N primeros por venta; el orden de las
  // columnas se aplica sobre esos N, sin volver a pedir.
  const [ordenTop, setOrdenTop] = React.useState<Orden>({ orden: "venta", direccion: "desc" });
  const ordenarTop = (columna: string) =>
    setOrdenTop((o) => ({ orden: columna, direccion: o.orden === columna && o.direccion === "desc" ? "asc" : "desc" }));
  // El top se pide siempre por venta (si antes se ordenó la lista completa
  // por otra columna, se vuelve a venta).
  const { orden: ordenServidor, setOrden: setOrdenServidor } = l;
  React.useEffect(() => {
    if (enTop && (ordenServidor.orden !== "venta" || ordenServidor.direccion !== "desc")) setOrdenServidor({ orden: "venta", direccion: "desc" });
  }, [enTop, ordenServidor, setOrdenServidor]);
  const orden = enTop ? ordenTop : l.orden;
  const ordenarPor = enTop ? ordenarTop : l.ordenarPor;
  const filasServidor = React.useMemo(() => l.datos?.filas ?? [], [l.datos]);
  const filas = enTop ? ordenarLocal(filasServidor, ordenTop) : filasServidor;
  const ventaListada = filasServidor.reduce((s, f) => s + (Number(f.venta) || 0), 0);
  const conMargen = r?.margen !== undefined;
  const maxVenta = Math.max(0, ...filas.map((f) => f.venta));
  const [cliente, setCliente] = React.useState<FilaCliente | null>(null);
  const [descargando, setDescargando] = React.useState(false);
  const esCelular = useEsCelular();

  // Búsqueda por RUT: si aparece el cliente, se abre su detalle de una vez
  // (una vez por RUT buscado; al cerrarlo no se vuelve a abrir solo).
  const abiertoPara = React.useRef("");
  React.useEffect(() => {
    if (!rut || l.cargando || abiertoPara.current === rut) return;
    if (filasServidor.length === 1) {
      abiertoPara.current = rut;
      setCliente(filasServidor[0]);
    }
  }, [rut, l.cargando, filasServidor]);

  const descargar = async () => {
    setDescargando(true);
    try {
      // El top (y el RUT) se descargan tal como se ven; sin modo, todas las filas.
      const todas = modo ? filas : await todasLasFilas<FilaCliente>(ENDPOINT_CLIENTES, filtros);
      const total = modo ? Number(r?.venta) || 0 : todas.reduce((s, f) => s + (Number(f.venta) || 0), 0);
      await descargarExcel(`clientes${enTop ? `_top${top}` : rut ? `_${rut}` : ""}_${filtros.fechaInicio}_${filtros.fechaFin}`, [
        {
          nombre: "Clientes",
          filas: todas.map((f) => ({
            ...(modo ? { Lugar: f.posicion } : {}),
            "Código cliente": f.codigo,
            RUT: f.rut,
            Cliente: f.nombre,
            Ciudad: f.ciudad,
            Teléfono: f.telefono,
            Correo: f.correo,
            "Venta neta": Number(f.venta),
            [modo ? "% de la venta del período" : "% del total"]: total ? Math.round((f.venta / total) * 10000) / 100 : null,
            Documentos: f.documentos,
            "Ticket promedio": Math.round(Number(f.ticket) || 0),
            Unidades: Number(f.unidades),
            "Productos distintos": f.productos,
            ...(f.margen !== undefined ? { "Margen bruto": Number(f.margen), "% Margen": f.venta ? Math.round((Number(f.margen) / f.venta) * 10000) / 100 : null } : {}),
            "Notas de crédito": f.notas,
            "Monto NC": Number(f.montoNotas),
            "Primera compra": fechaCorta(f.primeraCompra),
            "Última compra": fechaCorta(f.ultimaCompra),
          })),
        },
        { nombre: "Filtros", filas: [...etiquetas.map((e) => ({ Filtro: e })), { Filtro: `Generado ${new Date().toLocaleString("es-CL")} · montos netos sin IVA` }] },
      ]);
    } finally {
      setDescargando(false);
    }
  };

  return (
    <>
      <FranjaResumen
        cargando={l.cargando && !r}
        cifras={[
          { etiqueta: "Clientes", valor: (r?.clientes ?? 0).toLocaleString("es-CL") },
          { etiqueta: "Venta neta", valor: formatoMonto(r?.venta) },
          enTop
            ? {
                etiqueta: `Venta del top ${top}`,
                valor: `${formatoMonto(ventaListada)}${r?.venta ? ` · ${formatoPorcentaje((ventaListada / r.venta) * 100)}` : ""}`,
                ayuda: "Lo que suman los clientes del top y su parte de la venta del período",
              }
            : rut && filasServidor[0]?.posicion
              ? { etiqueta: "Lugar del cliente", valor: `${filasServidor[0].posicion}º de ${(r?.clientes ?? 0).toLocaleString("es-CL")}`, ayuda: "Por venta, con los mismos filtros" }
              : { etiqueta: "Venta por cliente", valor: formatoMonto(r && r.clientes ? r.venta / r.clientes : 0), ayuda: "Venta neta ÷ clientes" },
          { etiqueta: "Documentos", valor: (r?.documentos ?? 0).toLocaleString("es-CL") },
          { etiqueta: "Notas de crédito", valor: formatoMonto(r?.montoNotas), ayuda: "Monto devuelto o rebajado" },
        ]}
      />
      <Panel
        titulo={titulo}
        descripcion="Pulsa un cliente para ver qué compró, sus documentos y sus notas de crédito."
        // En celular el buscador y el Excel van en la barra de la lista.
        accion={esCelular ? undefined : (
          <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
            {!modo && <Buscador valor={l.buscar} onCambiar={l.setBuscar} placeholder="Buscar cliente, código o RUT" />}
            <Button
              variant="outlined"
              onClick={descargar}
              disabled={descargando || !r?.clientes}
              startIcon={descargando ? <CircularProgress size={14} /> : <IconDownload size={16} />}
              sx={{ textTransform: "none", borderRadius: "10px", height: 34, fontWeight: 600, color: "#067647", borderColor: "#abefc6", "&:hover": { borderColor: "#067647", bgcolor: "#ecfdf3" } }}
            >
              {descargando ? "Preparando…" : "Excel"}
            </Button>
          </Box>
        )}
        sx={{ p: { xs: 1.5, sm: 2.5 } }}
      >
        {esCelular && (
          <Box sx={{ mb: 1.25 }}>
            <BarraListaMovil
              buscar={modo ? undefined : { valor: l.buscar, onCambiar: l.setBuscar, placeholder: "Buscar cliente, código o RUT" }}
              onExportar={r?.clientes ? descargar : undefined}
              exportando={descargando}
              orden={{
              opciones: [
              { clave: "venta", titulo: "Venta" },
              { clave: "documentos", titulo: "Documentos" },
              { clave: "productos", titulo: "Productos" },
              { clave: "unidades", titulo: "Unidades" },
              { clave: "ticket", titulo: "Ticket" },
              { clave: "ultima", titulo: "Última compra" },
              { clave: "notas", titulo: "Notas de crédito" },
              { clave: "cliente", titulo: "Cliente" },
              ...(conMargen ? [{ clave: "margen", titulo: "% Margen" }] : []),
              ],
              clave: orden.orden,
              direccion: orden.direccion,
              onCambiar: (o, direccion) => {
                if (enTop) return setOrdenTop({ orden: o, direccion });
                l.setPagina(1);
                l.setOrden({ orden: o, direccion });
              },
              }}
            />
          </Box>
        )}
        {l.cargando ? (
          <FilasCargando />
        ) : modo?.tipo === "rut" && !rut ? (
          <Typography sx={{ color: tinta.tenue, fontSize: 13, py: 6, textAlign: "center" }}>
            Escribe el RUT del cliente para ver lo que le compró a este vendedor.
          </Typography>
        ) : filas.length === 0 && rut ? (
          <Typography sx={{ color: tinta.secundaria, fontSize: 13, py: 6, textAlign: "center" }}>
            Este RUT no tiene compras con este vendedor en el período{filtros.categoriasCatalogo ? " y las categorías elegidas" : ""}.
          </Typography>
        ) : filas.length === 0 ? (
          <SinResultados buscando={!!l.buscarDemorado} />
        ) : esCelular ? (
          <TarjetasMovil
            filas={filas.map((f) => ({
              clave: f.codigo,
              titulo: modo && f.posicion ? `${f.posicion}. ${f.nombre}` : f.nombre,
              meta: [f.rut || f.codigo, f.ciudad].filter(Boolean).join(" · "),
              onAbrir: () => setCliente(f),
              accionLabel: "Ver cliente",
              principales: [
                { titulo: "Venta", valor: formatoMonto(f.venta) },
                { titulo: "Documentos", valor: f.documentos.toLocaleString("es-CL"), unidad: "docs." },
                conMargen
                  ? { titulo: "% Margen", valor: "—", chip: f.venta ? ((f.margen ?? 0) / f.venta) * 100 : null }
                  : { titulo: "Ticket", valor: formatoMonto(f.ticket) },
              ],
              detalle: [
                { titulo: "% del total", valor: r?.venta ? formatoPorcentaje((f.venta / r.venta) * 100) : "—" },
                ...(conMargen ? [{ titulo: "Ticket", valor: formatoMonto(f.ticket) }] : []),
                { titulo: "Productos", valor: f.productos.toLocaleString("es-CL") },
                { titulo: "Unidades", valor: Math.round(f.unidades).toLocaleString("es-CL") },
                { titulo: "Última compra", valor: fechaCorta(f.ultimaCompra) },
                ...(f.primeraCompra !== f.ultimaCompra ? [{ titulo: "Primera compra", valor: fechaCorta(f.primeraCompra) }] : []),
                {
                  titulo: "Notas de crédito",
                  valor: f.notas ? (
                    <Box component="span" sx={{ color: "#c4320a" }}>
                      {f.notas} · {formatoPesos(f.montoNotas)}
                    </Box>
                  ) : (
                    "—"
                  ),
                },
              ],
            }))}
          />
        ) : (
          <TableContainer sx={{ mx: -2.5, width: "auto", overflowX: "hidden" }}>
            <Table size="small" sx={tablaSx}>
              <Columnas anchos={conMargen ? [27, 17, 8, 8, 8, 10, 10, 6, 6] : [30, 19, 9, 9, 9, 10, 8, 6]} />
              <TableHead>
                <TableRow>
                  <Encabezado columna="cliente" texto="Cliente" orden={orden} onOrdenar={ordenarPor} />
                  <Encabezado columna="venta" texto="Venta · % del total" orden={orden} onOrdenar={ordenarPor} align="right" />
                  <Encabezado columna="documentos" texto="Docs." orden={orden} onOrdenar={ordenarPor} align="right" />
                  <Encabezado columna="productos" texto="Productos" orden={orden} onOrdenar={ordenarPor} align="right" />
                  <Encabezado columna="unidades" texto="Unid." orden={orden} onOrdenar={ordenarPor} align="right" />
                  <Encabezado columna="ticket" texto="Ticket" orden={orden} onOrdenar={ordenarPor} align="right" />
                  <Encabezado columna="ultima" texto="Última compra" orden={orden} onOrdenar={ordenarPor} />
                  <Encabezado columna="notas" texto="NC" orden={orden} onOrdenar={ordenarPor} align="right" />
                  {conMargen && <Encabezado columna="margen" texto="% Mg." orden={orden} onOrdenar={ordenarPor} align="right" />}
                </TableRow>
              </TableHead>
              <TableBody>
                {filas.map((f) => (
                  <TableRow key={f.codigo} hover onClick={() => setCliente(f)} sx={{ cursor: "pointer" }} title="Ver el detalle del cliente">
                    <TableCell>
                      {modo ? (
                        <Box sx={{ display: "flex", alignItems: "flex-start", minWidth: 0 }}>
                          <Lugar n={f.posicion} />
                          <Box sx={{ minWidth: 0 }}>
                            <TextoCelda texto={f.nombre} secundario={[f.rut || f.codigo, f.ciudad].filter(Boolean).join(" · ")} />
                          </Box>
                        </Box>
                      ) : (
                        <TextoCelda texto={f.nombre} secundario={[f.rut || f.codigo, f.ciudad].filter(Boolean).join(" · ")} />
                      )}
                    </TableCell>
                    <TableCell align="right">
                      <Box sx={{ display: "flex", justifyContent: "flex-end", alignItems: "baseline", gap: 0.75 }} title={formatoPesos(f.venta)}>
                        <strong>{formatoMonto(f.venta)}</strong>
                        <Typography component="span" sx={{ fontSize: 11, color: tinta.tenue }}>
                          {r?.venta ? formatoPorcentaje((f.venta / r.venta) * 100) : ""}
                        </Typography>
                      </Box>
                      <Box sx={{ mt: 0.5 }}>
                        <BarraParticipacion valor={f.venta} maximo={maxVenta} />
                      </Box>
                    </TableCell>
                    <TableCell align="right">{f.documentos}</TableCell>
                    <TableCell align="right">{f.productos}</TableCell>
                    <TableCell align="right">{Math.round(f.unidades).toLocaleString("es-CL")}</TableCell>
                    <TableCell align="right">{formatoMonto(f.ticket)}</TableCell>
                    <TableCell>
                      <TextoCelda texto={fechaCorta(f.ultimaCompra)} secundario={f.primeraCompra !== f.ultimaCompra ? `desde ${fechaCorta(f.primeraCompra)}` : undefined} fuerte={false} />
                    </TableCell>
                    <TableCell align="right" title={f.notas ? `${f.notas} NC por ${formatoPesos(f.montoNotas)}` : "Sin notas de crédito"}>
                      {f.notas ? <Box sx={{ color: "#c4320a", fontWeight: 700 }}>{f.notas}</Box> : <Box sx={{ color: tinta.tenue }}>—</Box>}
                    </TableCell>
                    {conMargen && <TableCell align="right">{f.venta ? <ChipMargen valor={((f.margen ?? 0) / f.venta) * 100} /> : "—"}</TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        {!enTop && <Paginador total={l.datos?.total ?? 0} pagina={l.pagina} tamano={l.tamano} onPagina={l.setPagina} />}
      </Panel>

      <PanelCliente cliente={cliente} filtros={filtros} etiquetas={etiquetas} onClose={() => setCliente(null)} />
    </>
  );
}
