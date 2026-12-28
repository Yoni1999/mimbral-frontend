"use client";

import React from "react";
import { Autocomplete, Grid, TextField, createFilterOptions } from "@mui/material";
import { apiJson } from "@/utils/apiClient";
import { useCargaDatos } from "@/utils/useCargaDatos";
import { BACKEND_URL } from "@/config";
import { CATALOGO_FAMILIAS } from "@/app/(DashboardLayout)/utilities/analisis-categoria/niveles";

/** Familia o subfamilia de SAP: el código va en OITM.U_Nombre_Fam / U_Nombre_SubFam. */
export interface OpcionFamilia {
  codigo: string;
  nombre: string;
}

export interface FamiliaCatalogo extends OpcionFamilia {
  subfamilias: OpcionFamilia[];
}

const aCatalogo = (raw: unknown): FamiliaCatalogo[] =>
  (Array.isArray(raw) ? raw : []).map((f: any) => ({
    codigo: String(f.codigo),
    nombre: f.nombre || String(f.codigo),
    subfamilias: (Array.isArray(f.subfamilias) ? f.subfamilias : []).map((s: any) => ({
      codigo: String(s.codigo),
      nombre: s.nombre || String(s.codigo),
    })),
  }));

/** Árbol familia → subfamilias (una sola carga; también sirve para nombrar los chips). */
export const useCatalogoFamilias = () => {
  const url = `${BACKEND_URL}${CATALOGO_FAMILIAS}`;
  const { datos } = useCargaDatos<FamiliaCatalogo[]>(
    url,
    async (signal) => aCatalogo(await apiJson(url, { signal }).catch(() => [])),
    []
  );
  return datos;
};

/** "125 · POLIETILENO (NYLON)" */
export const etiquetaFamilia = (o: OpcionFamilia) => (o.nombre && o.nombre !== o.codigo ? `${o.codigo} · ${o.nombre}` : o.codigo);

/** Nombre para el chip: el del catálogo si está, si no el código. */
export const nombreFamilia = (catalogo: FamiliaCatalogo[], familia?: string, subfamilia?: string) => {
  const f = catalogo.find((x) => x.codigo === familia);
  if (!subfamilia) return f ? etiquetaFamilia(f) : familia ?? "";
  const s = f?.subfamilias.find((x) => x.codigo === subfamilia) ?? catalogo.flatMap((x) => x.subfamilias).find((x) => x.codigo === subfamilia);
  return s ? etiquetaFamilia(s) : subfamilia;
};

// Se busca por nombre (en cualquier parte) o por código (desde el comienzo).
const filtrar = createFilterOptions<OpcionFamilia>({
  stringify: (o) => `${o.codigo} ${o.nombre}`,
  limit: 200,
});

interface Props {
  catalogo: FamiliaCatalogo[];
  familia?: string;
  subfamilia?: string;
  onChange: (valor: { familia?: string; subfamilia?: string }) => void;
  /** Ancho en pantallas medianas (columnas de Grid); por defecto ocupa la fila. */
  md?: number;
}

/**
 * Familia y subfamilia de SAP. Se elige de la lista buscando por nombre o
 * código, o se escribe el código y Enter: con un código de subfamilia
 * (6 dígitos, ej. 125003) quedan elegidas la subfamilia y su familia.
 */
export function SelectorFamilia({ catalogo, familia, subfamilia, onChange, md }: Props) {
  const todasSub = React.useMemo(
    () => catalogo.flatMap((f) => f.subfamilias.map((s) => ({ ...s, familia: f.codigo }))),
    [catalogo]
  );
  const familiaSel = catalogo.find((f) => f.codigo === familia) ?? null;
  const opcionesSub = familiaSel ? familiaSel.subfamilias : todasSub;
  const subSel = opcionesSub.find((s) => s.codigo === subfamilia) ?? null;

  /** Un código escrito a mano: subfamilia (con su familia) o familia. */
  const desdeCodigo = (texto: string) => {
    const codigo = texto.trim().split(/\s|·/)[0];
    if (!codigo) return null;
    const sub = todasSub.find((s) => s.codigo === codigo);
    if (sub) return { familia: sub.familia, subfamilia: sub.codigo };
    const fam = catalogo.find((f) => f.codigo === codigo);
    if (fam) return { familia: fam.codigo, subfamilia: undefined };
    return null;
  };

  return (
    <>
      <Grid item xs={12} md={md}>
        <Autocomplete<OpcionFamilia, false, false, true>
          freeSolo
          size="small"
          options={catalogo}
          filterOptions={filtrar}
          value={familiaSel}
          getOptionLabel={(o) => (typeof o === "string" ? o : etiquetaFamilia(o))}
          isOptionEqualToValue={(a, b) => a.codigo === b.codigo}
          onChange={(_, valor) => {
            if (valor === null) return onChange({ familia: undefined, subfamilia: undefined });
            if (typeof valor === "string") {
              const encontrado = desdeCodigo(valor);
              if (encontrado) onChange(encontrado);
              return;
            }
            onChange({ familia: valor.codigo, subfamilia: undefined });
          }}
          renderInput={(params) => (
            <TextField {...params} label="Familia" placeholder="Nombre o código (ej. 125)" />
          )}
        />
      </Grid>
      <Grid item xs={12} md={md}>
        <Autocomplete<OpcionFamilia, false, false, true>
          freeSolo
          size="small"
          options={opcionesSub}
          filterOptions={filtrar}
          value={subSel}
          getOptionLabel={(o) => (typeof o === "string" ? o : etiquetaFamilia(o))}
          isOptionEqualToValue={(a, b) => a.codigo === b.codigo}
          onChange={(_, valor) => {
            if (valor === null) return onChange({ familia, subfamilia: undefined });
            if (typeof valor === "string") {
              const encontrado = desdeCodigo(valor);
              if (encontrado?.subfamilia) onChange(encontrado);
              return;
            }
            const deFamilia = todasSub.find((s) => s.codigo === valor.codigo)?.familia;
            onChange({ familia: deFamilia ?? familia, subfamilia: valor.codigo });
          }}
          renderInput={(params) => (
            <TextField {...params} label="Subfamilia" placeholder="Nombre o código (ej. 125003)" />
          )}
        />
      </Grid>
    </>
  );
}
