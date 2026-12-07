"use client";

import React from "react";
import { Autocomplete, Avatar, Box, Button, FormControl, MenuItem, Popover, Select, Stack, TextField, Typography } from "@mui/material";
import { apiJson } from "@/utils/apiClient";
import { BACKEND_URL } from "@/config";
import DateRangeFilter, { DateRangeValue } from "../../components/DateRangeFilter";
import RangosRapidos, { etiquetaRango, rangoInicial, FechasDelRango } from "../../components/RangosRapidos";
import FrescuraDatos from "../../components/FrescuraDatos";
import { useEsCelular } from "../../components/movil";
import { EtiquetaHoja, FiltrosActivosMovil, HojaFiltros, pildorasMovilSx } from "../../components/HojaFiltros";
import PeriodoMovil, { FiltrosPuestosMovil } from "../../components/PeriodoMovil";
import { useBarraMovil } from "@/app/(DashboardLayout)/layout/header/BarraMovil";
import { BotonLimpiar, ChipFiltro, canalPorClave, controlSx, etiquetaControlSx, tarjetaSx, tinta, filaControlesSx, IconoFiltros, SoloMovil } from "../../components/estilo";

export interface Filters {
  vendedorEmpresa: string;
  fechaInicio: string;
  fechaFin: string;
  modoComparacion: string;
  canal: string;
}

/** Canales con vendedores propios (los marketplaces no tienen vendedor). */
const CANALES_VENDEDOR = [
  { clave: "chorrillo", api: "Chorrillo" },
  { clave: "empresas", api: "Empresas" },
  { clave: "balmaceda", api: "Balmaceda" },
] as const;

const nombreCanal = (clave: string) => canalPorClave(clave)?.nombre ?? clave;

const COMPARACIONES = [
  { valor: "", etiqueta: "Período anterior" },
  { valor: "MismoPeriodoAnoAnterior", etiqueta: "Mismo período año anterior" },
];

export interface Vendedor {
  codigo: string;
  nombre: string;
  cargo: string;
  imagen?: string;
  canal: string;
}

interface Props {
  filtros: Filters;
  setFiltros: React.Dispatch<React.SetStateAction<Filters>>;
  /** Nombre de la vista cuando no hay vendedor (por omisión «Ventas por vendedor»). */
  titulo?: string;
  /** Sin «Comparar con» (vistas que no muestran variaciones). */
  sinComparacion?: boolean;
  /** Texto del selector de vendedor vacío. */
  placeholderVendedor?: string;
}

/** Barra de filtros de Ventas por vendedor. Cada cambio se aplica al
 *  instante. El vendedor se busca por nombre en la lista de los canales con
 *  vendedores (o del canal elegido); sin vendedor se ven los totales. */
const HeaderVendedor: React.FC<Props> = ({ filtros, setFiltros, titulo = "Ventas por vendedor", sinComparacion = false, placeholderVendedor = "Todos los vendedores" }) => {
  const [vendedores, setVendedores] = React.useState<Vendedor[]>([]);
  const [cargandoVendedores, setCargandoVendedores] = React.useState(false);
  const [filtrosAnchor, setFiltrosAnchor] = React.useState<HTMLElement | null>(null);
  const esCelular = useEsCelular();

  // Lista de vendedores: la del canal elegido o la de los tres canales. Si
  // cambia el canal antes de que llegue, se cancela la anterior.
  React.useEffect(() => {
    const controller = new AbortController();
    const canales = filtros.canal ? CANALES_VENDEDOR.filter((c) => c.clave === filtros.canal) : CANALES_VENDEDOR;
    setCargandoVendedores(true);
    Promise.all(
      canales.map((c) =>
        apiJson(`${BACKEND_URL}/api/oc/obvc?canal=${c.api}`, { signal: controller.signal })
          .then((data: any[]) =>
            (Array.isArray(data) ? data : []).map((v) => ({
              codigo: String(v.SlpCode),
              nombre: v.SlpName,
              cargo: v.Memo,
              imagen: v.U_Imagen || undefined,
              canal: c.clave,
            }))
          )
          .catch(() => [] as Vendedor[])
      )
    ).then((listas) => {
      if (controller.signal.aborted) return;
      setVendedores(listas.flat().sort((a, b) => a.canal.localeCompare(b.canal) || a.nombre.localeCompare(b.nombre)));
      setCargandoVendedores(false);
    });
    return () => controller.abort();
  }, [filtros.canal]);

  const vendedor = vendedores.find((v) => v.codigo === String(filtros.vendedorEmpresa)) ?? null;

  const cambiar = (cambios: Partial<Filters>) => setFiltros((prev) => ({ ...prev, ...cambios }));

  const handleDateChange = (range: DateRangeValue | null) =>
    cambiar(range ? { fechaInicio: range.start, fechaFin: range.end } : rangoInicial());

  const limpiar = () => setFiltros({ vendedorEmpresa: "", modoComparacion: "", canal: "", ...rangoInicial() });

  const rango = etiquetaRango(filtros.fechaInicio, filtros.fechaFin);
  const enEstadoInicial = !filtros.canal && !filtros.vendedorEmpresa && !filtros.modoComparacion && rango === "Ayer";

  // Celular: el vendedor (o el nombre de la vista) y el período · canal van en la barra de arriba.
  useBarraMovil({
    titulo: vendedor ? vendedor.nombre : titulo,
    subtitulo: `${rango} · ${vendedor ? vendedor.cargo || nombreCanal(vendedor.canal) : filtros.canal ? nombreCanal(filtros.canal) : "Todos los vendedores"}`,
  });

  // Selectores de la fila; en celular van dentro del panel de filtros (ver SoloMovil).
  const selectores = (
    <>
      <FormControl size="small" sx={{ minWidth: 140 }}>
        <Select
          value={filtros.canal}
          displayEmpty
          inputProps={{ "aria-label": "Canal" }}
          // Al cambiar de canal se suelta el vendedor si no es de ese canal.
          onChange={(e) => {
            const canal = e.target.value;
            cambiar({ canal, vendedorEmpresa: !canal || vendedor?.canal === canal ? filtros.vendedorEmpresa : "" });
          }}
          sx={controlSx}
        >
          <MenuItem value="">Todos los canales</MenuItem>
          {CANALES_VENDEDOR.map((c) => (
            <MenuItem key={c.clave} value={c.clave}>
              <Box component="span" sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: canalPorClave(c.clave)?.color, mr: 1, display: "inline-block" }} />
              {nombreCanal(c.clave)}
            </MenuItem>
          ))}
        </Select>
      </FormControl>

      <Autocomplete
        size="small"
        sx={{ minWidth: 230 }}
        options={vendedores}
        value={vendedor}
        loading={cargandoVendedores}
        groupBy={filtros.canal ? undefined : (v) => nombreCanal(v.canal)}
        getOptionLabel={(v) => v.nombre}
        isOptionEqualToValue={(a, b) => a.codigo === b.codigo}
        onChange={(_, v) => cambiar({ vendedorEmpresa: v?.codigo ?? "" })}
        noOptionsText="Sin vendedores"
        loadingText="Cargando vendedores…"
        renderOption={(props, v) => (
          <Box component="li" {...props} key={v.codigo} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Avatar src={v.imagen} alt="" sx={{ width: 24, height: 24, fontSize: 11 }}>
              {v.nombre.charAt(0)}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography noWrap sx={{ fontSize: 13, fontWeight: 600 }}>{v.nombre}</Typography>
              <Typography noWrap sx={{ fontSize: 11, color: tinta.tenue }}>{v.cargo}</Typography>
            </Box>
          </Box>
        )}
        renderInput={(params) => (
          <TextField
            {...params}
            placeholder={placeholderVendedor}
            inputProps={{ ...params.inputProps, "aria-label": "Vendedor" }}
            sx={{ "& .MuiOutlinedInput-root": { ...controlSx, py: "0 !important" } }}
          />
        )}
      />
    </>
  );

  // Hoja de filtros de celular (la abre el botón de la barra de período).
  const hojaMovil = (
    // Cada cambio se aplica al instante; "Listo" cierra.
    <HojaFiltros abierta={!!filtrosAnchor} onCerrar={() => setFiltrosAnchor(null)} descripcion={sinComparacion ? "Canal y vendedor." : "Canal, vendedor y contra qué período se calculan las variaciones."}>
      <EtiquetaHoja>Canal y vendedor</EtiquetaHoja>
      {selectores}
      {!sinComparacion && <EtiquetaHoja>Comparar con</EtiquetaHoja>}
      {!sinComparacion && <FormControl fullWidth size="small">
        <Select
          value={filtros.modoComparacion}
          displayEmpty
          inputProps={{ "aria-label": "Comparar con" }}
          onChange={(e) => cambiar({ modoComparacion: e.target.value })}
          sx={controlSx}
        >
          {COMPARACIONES.map((c) => (
            <MenuItem key={c.valor} value={c.valor}>
              {c.etiqueta}
            </MenuItem>
          ))}
        </Select>
      </FormControl>}
    </HojaFiltros>
  );

  // Celular: sin tarjeta de título. Barra de período pegada arriba y, debajo,
  // canal, vendedor y comparación como chips.
  if (esCelular) {
    return (
      <>
        <PeriodoMovil
          fechaInicio={filtros.fechaInicio}
          fechaFin={filtros.fechaFin}
          onElegir={(fechaInicio, fechaFin) => cambiar({ fechaInicio, fechaFin })}
          calendario={
            <DateRangeFilter
              value={filtros.fechaInicio && filtros.fechaFin ? { start: filtros.fechaInicio, end: filtros.fechaFin } : null}
              onChange={handleDateChange}
              label="Rango de fecha"
              soloIcono
            />
          }
          onFiltros={(e) => setFiltrosAnchor(e.currentTarget)}
          filtrosActivos={!!filtros.canal || !!filtros.vendedorEmpresa || !!filtros.modoComparacion}
        />
        <FiltrosPuestosMovil
          activos={[
            ...(filtros.canal ? [{ etiqueta: `Canal: ${nombreCanal(filtros.canal)}`, onQuitar: () => cambiar({ canal: "" }) }] : []),
            ...(vendedor ? [{ etiqueta: `Vendedor: ${vendedor.nombre}`, onQuitar: () => cambiar({ vendedorEmpresa: "" }) }] : []),
            ...(filtros.modoComparacion ? [{ etiqueta: "vs año anterior", onQuitar: () => cambiar({ modoComparacion: "" }) }] : []),
          ]}
          onLimpiar={limpiar}
        />
        {hojaMovil}
      </>
    );
  }

  return (
    <Box sx={{ ...tarjetaSx, position: "relative", mb: 2, px: { xs: 1.5, md: 2 }, py: 1.25 }}>
      <FrescuraDatos />
      <Stack direction={{ xs: "column", xl: "row" }} spacing={1.25} alignItems={{ xs: "stretch", xl: "center" }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 190, flexShrink: 0 }}>
          {vendedor && (
            <Avatar src={vendedor.imagen} alt="" sx={{ width: 34, height: 34, fontSize: 14, bgcolor: "#eff4ff", color: tinta.acento }}>
              {vendedor.nombre.charAt(0)}
            </Avatar>
          )}
          <Box sx={{ minWidth: 0 }}>
            <Typography noWrap sx={{ fontSize: 16, fontWeight: 800, color: tinta.primaria, letterSpacing: "-0.01em", lineHeight: 1.2 }}>
              {vendedor ? vendedor.nombre : titulo}
            </Typography>
            <Typography noWrap sx={{ fontSize: 11.5, color: tinta.secundaria }}>
              <strong style={{ color: tinta.primaria }}>
                {vendedor ? vendedor.cargo : filtros.canal ? nombreCanal(filtros.canal) : "Todos los vendedores"}
              </strong>{" "}
              · <strong style={{ color: tinta.primaria }}>{rango}</strong>
              <FechasDelRango inicio={filtros.fechaInicio} fin={filtros.fechaFin} />
            </Typography>
          </Box>
        </Box>

        <Box sx={{ flex: 1, minWidth: 0, ...pildorasMovilSx }}>
          <RangosRapidos
            fechaInicio={filtros.fechaInicio}
            fechaFin={filtros.fechaFin}
            onElegir={(fechaInicio, fechaFin) => cambiar({ fechaInicio, fechaFin })}
          >
            {filtros.modoComparacion && (
              <ChipFiltro etiqueta="vs año anterior" onQuitar={() => cambiar({ modoComparacion: "" })} />
            )}
          </RangosRapidos>
        </Box>

        <Stack direction="row" spacing={1} alignItems="center" useFlexGap sx={filaControlesSx}>
          {selectores}

          <DateRangeFilter
            value={filtros.fechaInicio && filtros.fechaFin ? { start: filtros.fechaInicio, end: filtros.fechaFin } : null}
            onChange={handleDateChange}
            label="Rango de fecha"
            soloIcono
          />

          {!sinComparacion && <Button
            variant="outlined"
            startIcon={<IconoFiltros activos={!!filtros.canal || !!filtros.vendedorEmpresa} />}
            onClick={(e) => setFiltrosAnchor(e.currentTarget)}
            sx={{
              textTransform: "none",
              borderRadius: "10px",
              height: 34,
              px: 1.5,
              whiteSpace: "nowrap",
              borderColor: filtros.modoComparacion ? tinta.acento : tinta.borde,
              color: filtros.modoComparacion ? tinta.acento : tinta.primaria,
              fontWeight: 600,
              fontSize: 13,
              "&:hover": { borderColor: "#cbd5e1", bgcolor: tinta.fondoSuave },
            }}
          >
            <span className="boton-texto">Filtros</span>
          </Button>}

          <BotonLimpiar onClick={limpiar} disabled={enEstadoInicial} />
        </Stack>

        {/* En celular canal y vendedor quedan dentro de la hoja: aquí se ven como chips. */}
        <FiltrosActivosMovil
          activos={[
            ...(filtros.canal ? [{ etiqueta: `Canal: ${nombreCanal(filtros.canal)}`, onQuitar: () => cambiar({ canal: "" }) }] : []),
            ...(vendedor ? [{ etiqueta: `Vendedor: ${vendedor.nombre}`, onQuitar: () => cambiar({ vendedorEmpresa: "" }) }] : []),
          ]}
        />
      </Stack>

      <Popover
        open={!!filtrosAnchor}
        anchorEl={filtrosAnchor}
        onClose={() => setFiltrosAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        PaperProps={{
          sx: {
            mt: 1,
            p: 2.5,
            width: 320,
            borderRadius: "14px",
            border: `1px solid ${tinta.borde}`,
            boxShadow: "0 20px 50px rgba(15, 23, 42, 0.16)",
          },
        }}
      >
        <Typography sx={{ fontSize: 15, fontWeight: 700, color: tinta.primaria }}>Filtros</Typography>
        <Typography sx={{ fontSize: 12.5, color: tinta.secundaria, mb: 2 }}>
          Contra qué período se calculan las variaciones.
        </Typography>
        <Box sx={{ mb: 2 }}>
          <SoloMovil>{selectores}</SoloMovil>
        </Box>
        <Typography sx={etiquetaControlSx}>Comparar con</Typography>
        <FormControl fullWidth size="small">
          <Select
            value={filtros.modoComparacion}
            displayEmpty
            inputProps={{ "aria-label": "Comparar con" }}
            onChange={(e) => {
              cambiar({ modoComparacion: e.target.value });
              setFiltrosAnchor(null);
            }}
            sx={controlSx}
          >
            {COMPARACIONES.map((c) => (
              <MenuItem key={c.valor} value={c.valor}>
                {c.etiqueta}
              </MenuItem>
            ))}
          </Select>
        </FormControl>
      </Popover>
    </Box>
  );
};

export default HeaderVendedor;
