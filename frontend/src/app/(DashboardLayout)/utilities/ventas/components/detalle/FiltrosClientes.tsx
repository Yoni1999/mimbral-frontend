"use client";

import React from "react";
import { Autocomplete, Box, Chip, FormControl, MenuItem, Select, TextField, Typography } from "@mui/material";
import { apiJson } from "@/utils/apiClient";
import { useCargaDatos } from "@/utils/useCargaDatos";
import { BACKEND_URL } from "@/config";
import { Pildoras, controlSx, etiquetaControlSx, tarjetaSx, tinta } from "../estilo";
import { useDemorado } from "./comun";
import type { ModoListaClientes } from "./ListaClientes";

/** Categoría del catálogo de la plataforma (catalog-service, 3 niveles). */
export interface CategoriaCatalogo {
  id: string;
  nombre: string;
  padre: string | null;
  nivel: 1 | 2 | 3;
  ruta: string[];
}

/** Cómo se listan los clientes: el top N por venta (0 = todos, paginados
 *  y con buscador) o un RUT puntual. */
export interface FiltroClientes {
  categorias: string[];
  modo: "top" | "rut";
  top: number;
  rut: string;
}

export const FILTRO_CLIENTES_INICIAL: FiltroClientes = { categorias: [], modo: "top", top: 20, rut: "" };
export const OPCIONES_TOP = [10, 20, 50, 100, 200];

const URL_CATEGORIAS = `${BACKEND_URL}/api/catalogo/categorias`;

/** Árbol de categorías del catálogo (se pide una vez por vista). */
export function useCategoriasCatalogo(activo = true) {
  return useCargaDatos<CategoriaCatalogo[]>(
    activo ? URL_CATEGORIAS : null,
    async (signal) => {
      const r = await apiJson(URL_CATEGORIAS, { signal });
      return Array.isArray(r?.categorias) ? r.categorias : [];
    },
    []
  );
}

/** RUT sin puntos ni guion, en mayúscula ("12.345.678-5" → "123456785"). */
export const rutLimpio = (rut: string) => rut.toUpperCase().replace(/[^0-9K]/g, "");

/** ¿Tiene forma de RUT? (cuerpo de 6 a 9 dígitos + dígito verificador). */
export const rutConForma = (rut: string) => /^\d{6,9}[0-9K]$/.test(rutLimpio(rut));

/** Modo de la lista de clientes según el filtro (sin modo = todos). */
export const modoDeFiltro = (f: FiltroClientes): ModoListaClientes | undefined =>
  f.modo === "rut" ? { tipo: "rut", rut: rutConForma(f.rut) ? rutLimpio(f.rut) : "" } : f.top > 0 ? { tipo: "top", top: f.top } : undefined;

/** Filtros que viajan al back: las categorías elegidas, separadas por coma. */
export const filtrosDeCategorias = (f: FiltroClientes) =>
  f.categorias.length ? { categoriasCatalogo: f.categorias.join(",") } : {};

/** Texto para las etiquetas del Excel y del encabezado. */
export function etiquetaCategorias(f: FiltroClientes, categorias: CategoriaCatalogo[]) {
  if (!f.categorias.length) return "Todas las categorías";
  const nombres = f.categorias.map((id) => categorias.find((c) => c.id === id)?.nombre ?? id);
  return `Categorías: ${nombres.join(", ")}`;
}

/**
 * Filtros de la lista de clientes de un vendedor: categorías del catálogo
 * (una o varias; cada una incluye sus subcategorías) y «Top clientes» (N a
 * elección) o «Buscar por RUT». Lo usan la pestaña Clientes de Ventas por
 * vendedor y el informe Clientes por vendedor.
 */
export default function FiltrosClientes({
  valor,
  onCambiar,
  categorias,
  cargandoCategorias,
}: {
  valor: FiltroClientes;
  onCambiar: (v: FiltroClientes) => void;
  categorias: CategoriaCatalogo[];
  cargandoCategorias: boolean;
}) {
  const cambiar = (c: Partial<FiltroClientes>) => onCambiar({ ...valor, ...c });
  const elegidas = categorias.filter((c) => valor.categorias.includes(c.id));

  // El RUT se aplica cuando se deja de escribir y tiene forma de RUT.
  const [rutEscrito, setRutEscrito] = React.useState(valor.rut);
  React.useEffect(() => setRutEscrito(valor.rut), [valor.rut]);
  const rutDemorado = useDemorado(rutEscrito.trim(), 500);
  React.useEffect(() => {
    if (rutDemorado === valor.rut) return;
    if (!rutDemorado || rutConForma(rutDemorado)) cambiar({ rut: rutDemorado });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rutDemorado]);
  const rutMalo = !!rutEscrito.trim() && !rutConForma(rutEscrito);

  return (
    <Box sx={{ ...tarjetaSx, mb: 2, px: { xs: 1.5, md: 2 }, py: 1.5, display: "flex", gap: 2, flexWrap: "wrap", alignItems: "flex-end" }}>
      <Box sx={{ flex: "1 1 340px", minWidth: 0 }}>
        <Typography sx={etiquetaControlSx}>Categorías del catálogo</Typography>
        <Autocomplete
          multiple
          size="small"
          options={categorias}
          value={elegidas}
          loading={cargandoCategorias}
          groupBy={(c) => c.ruta[0]}
          getOptionLabel={(c) => c.nombre}
          isOptionEqualToValue={(a, b) => a.id === b.id}
          filterSelectedOptions
          limitTags={3}
          onChange={(_, v) => cambiar({ categorias: v.map((c) => c.id) })}
          noOptionsText="Sin categorías"
          loadingText="Cargando categorías…"
          filterOptions={(opciones, { inputValue }) => {
            const q = inputValue.trim().toLowerCase();
            const lista = q ? opciones.filter((c) => c.ruta.join(" ").toLowerCase().includes(q)) : opciones;
            return lista.slice(0, 300);
          }}
          renderOption={(props, c) => (
            <Box component="li" {...props} key={c.id} sx={{ pl: `${c.nivel * 12}px !important`, display: "block !important" }}>
              <Typography sx={{ fontSize: 13, fontWeight: c.nivel === 1 ? 700 : c.nivel === 2 ? 600 : 400 }}>{c.nombre}</Typography>
              {c.nivel > 1 && (
                <Typography noWrap sx={{ fontSize: 11, color: tinta.tenue }}>
                  {c.ruta.slice(0, -1).join(" › ")}
                </Typography>
              )}
            </Box>
          )}
          renderTags={(lista, getTagProps) =>
            lista.map((c, i) => {
              const { key, ...resto } = getTagProps({ index: i });
              return <Chip key={key} {...resto} size="small" label={c.nombre} title={c.ruta.join(" › ")} sx={{ height: 22, fontSize: 12, fontWeight: 600, bgcolor: "#eff4ff", color: "#1d4ed8" }} />;
            })
          }
          renderInput={(params) => (
            <TextField
              {...params}
              placeholder={elegidas.length ? "" : "Todas las categorías"}
              inputProps={{ ...params.inputProps, "aria-label": "Categorías del catálogo" }}
              sx={{ "& .MuiOutlinedInput-root": { ...controlSx, height: "auto", minHeight: 34, py: "2px !important" } }}
            />
          )}
        />
      </Box>

      <Box>
        <Typography sx={etiquetaControlSx}>Mostrar</Typography>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, minHeight: 34 }}>
          <Pildoras
            etiqueta="Modo de búsqueda de clientes"
            opciones={[
              { valor: "top", texto: "Top clientes" },
              { valor: "rut", texto: "Buscar por RUT" },
            ]}
            valor={valor.modo}
            onCambiar={(modo) => cambiar({ modo })}
          />
          {valor.modo === "top" ? (
            <FormControl size="small" sx={{ minWidth: 110 }}>
              <Select
                value={valor.top}
                inputProps={{ "aria-label": "Cuántos clientes" }}
                onChange={(e) => cambiar({ top: Number(e.target.value) })}
                sx={controlSx}
              >
                {OPCIONES_TOP.map((n) => (
                  <MenuItem key={n} value={n}>
                    Top {n}
                  </MenuItem>
                ))}
                <MenuItem value={0}>Todos</MenuItem>
              </Select>
            </FormControl>
          ) : (
            <TextField
              size="small"
              value={rutEscrito}
              onChange={(e) => setRutEscrito(e.target.value)}
              placeholder="12.345.678-5"
              error={rutMalo}
              helperText={rutMalo ? "RUT incompleto" : undefined}
              FormHelperTextProps={{ sx: { position: "absolute", bottom: -18, m: 0 } }}
              inputProps={{ "aria-label": "RUT del cliente", maxLength: 14 }}
              sx={{ width: 180, position: "relative", "& .MuiOutlinedInput-root": controlSx }}
            />
          )}
        </Box>
      </Box>
    </Box>
  );
}
