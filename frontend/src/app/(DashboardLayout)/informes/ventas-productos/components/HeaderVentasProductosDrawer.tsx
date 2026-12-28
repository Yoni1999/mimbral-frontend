"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Box, Drawer, IconButton, Typography, Divider,
  FormControl, InputLabel, Select, MenuItem, Button,
  Grid, TextField, Chip, Avatar, ListItemIcon, ListItemText,
  CircularProgress
} from "@mui/material";
import FilterListIcon from "@mui/icons-material/FilterList";
import CloseIcon from "@mui/icons-material/Close";
import { apiJson } from "@/utils/apiClient";
import { useCargaDatos } from "@/utils/useCargaDatos";
import { BACKEND_URL } from "@/config";
import { useEsCelular } from "@/app/(DashboardLayout)/utilities/ventas/components/movil";
import { HojaFiltros } from "@/app/(DashboardLayout)/utilities/ventas/components/HojaFiltros";
import { useBarraMovil } from "@/app/(DashboardLayout)/layout/header/BarraMovil";
import { etiquetaPeriodoCodigo } from "@/app/(DashboardLayout)/utilities/ventas/components/PeriodoMovil";
import { SelectorFamilia, nombreFamilia, useCatalogoFamilias } from "@/app/(DashboardLayout)/utilities/ventas/components/SelectorFamilia";

// Interfaces moved out for clarity
interface FiltroVentas {
  // CAMBIO MC: permitir multiples canales sin romper llamadas actuales
  canal?: string | string[];
  periodo: string;
  fechaInicio?: string;
  fechaFin?: string;
  proveedor?: string;
  primerNivel?: string;
  categoria?: string;
  subcategoria?: string;
  /** Códigos SAP (OITM.U_Nombre_Fam / U_Nombre_SubFam). */
  familia?: string;
  subfamilia?: string;
  // CAMBIO 1: Renombrar a 'tipoEnvio' y usar literales de string en minúscula
  tipoEnvio?: 'full' | 'colecta' | 'todas';
}

interface Categoria {
  codigo: string;
  nombre: string;
  imagen?: string;
}

interface Proveedor {
  CardCode: string;
  CardName: string;
}

interface Props {
  onFilterChange: (filters: FiltroVentas) => void;
  currentFilters?: FiltroVentas;
  // CAMBIO MC: opt-in para multiselección de canal, por defecto se mantiene simple
  multiCanal?: boolean;
}

const canales = [
  { value: "", label: "Todos" },
  { value: "Chorrillo", label: "Chorrillos" },
  { value: "Meli", label: "Mercado Libre" },
  { value: "Vitex", label: "Vtex" },
  { value: "Empresas", label: "Empresas" },
  { value: "Balmaceda", label: "Balmaceda" },
  { value: "Falabella", label: "Falabella" },
];

const periodos = [
  { value: "1D", label: "Hoy" },
  { value: "7D", label: "Últimos 7 días" },
  { value: "14D", label: "Últimos 14 días" },
  { value: "1M", label: "Último mes" },
  { value: "3M", label: "Últimos 3 meses" },
  { value: "6M", label: "Últimos 6 meses" },
  { value: "RANGO", label: "Rango personalizado" },
];

// CAMBIO 2: Opciones para el nuevo selector de tipo de envío con valores en minúsculas
const tiposEnvioMeli = [
    { value: "todas", label: "Todas" }, // Cambiado a minúscula
    { value: "full", label: "Full" },   // Cambiado a minúscula
    { value: "colecta", label: "Colecta" }, // Cambiado a minúscula
];

// Adapta la respuesta de categorías / subcategorías a lo que muestran los selects.
const aCategorias = (data: any): Categoria[] =>
  (Array.isArray(data) ? data : []).map((c: any) => ({ codigo: c.codigo, nombre: c.nombre, imagen: c.imagen }));

const HeaderVentasProductosDrawer: React.FC<Props> = ({ onFilterChange, currentFilters, multiCanal }) => {
  const [open, setOpen] = useState(false);
  // En celular los filtros van en una hoja inferior con "Aplicar" fijo al pie.
  const esCelular = useEsCelular();
  // Celular: período · canal del informe consultado en la barra de arriba.
  const canalesSubtitulo = (Array.isArray(currentFilters?.canal) ? currentFilters!.canal : [currentFilters?.canal]).filter(Boolean) as string[];
  useBarraMovil({
    subtitulo: [
      etiquetaPeriodoCodigo(currentFilters?.periodo ?? "7D", currentFilters?.fechaInicio, currentFilters?.fechaFin),
      canalesSubtitulo.length ? canalesSubtitulo.map((c) => canales.find((x) => x.value === c)?.label ?? c).join(", ") : "Todos los canales",
    ]
      .filter(Boolean)
      .join(" · "),
  });
  // Inicializa tipoEnvio a 'todas' por defecto cuando el canal es Meli o si no hay un filtro actual
  const [filters, setFilters] = useState<FiltroVentas>(() => {
    const initialFilters = currentFilters || { periodo: "7D" };
    // Asegurarse de que tipoEnvio se inicialice a 'todas' si el canal es Meli
    // CAMBIO 3: Usar 'tipoEnvio' en lugar de 'tipoEnvioMeli' y 'todas' en minúscula
    const canalActual = Array.isArray(initialFilters.canal) ? initialFilters.canal : [initialFilters.canal].filter(Boolean) as string[];
    if (canalActual.includes("Meli") && !initialFilters.tipoEnvio) {
      return { ...initialFilters, tipoEnvio: "todas" };
    }
    return initialFilters;
  });

  const [primerNiveles, setPrimerNiveles] = useState<Categoria[]>([]);
  const catalogoFamilias = useCatalogoFamilias();
  const [proveedores, setProveedores] = useState<Proveedor[]>([]);
  const [proveedorSearchInput, setProveedorSearchInput] = useState("");
  const [loadingProveedores, setLoadingProveedores] = useState(false);
  const [showProveedorSuggestions, setShowProveedorSuggestions] = useState(false);

  // Fetch PrimerNivel and Proveedores data on component mount
  useEffect(() => {
    const fetchData = async () => {
      setLoadingProveedores(true); // Set loading true for proveedores
      try {
        const [primerNivelData, proveedoresData] = await Promise.all([
          apiJson(`${BACKEND_URL}/api/resumen-categoria/primer-nivel`).then(res => res!.json()),
          apiJson(`${BACKEND_URL}/api/obtenerproveedores`).then(res => res!.json())
        ]);
        setPrimerNiveles(primerNivelData);
        setProveedores(proveedoresData);
      } catch (error) {
        console.error("Error fetching initial data:", error);
      } finally {
        setLoadingProveedores(false); // Set loading false for proveedores
      }
    };

    fetchData();
  }, []);

  // Listas en cascada: salen de lo elegido (también de los filtros iniciales).
  // Si cambia la selección se cancela la carga anterior y una lista vieja no
  // pisa a la nueva.
  const urlCategorias = filters.primerNivel
    ? `${BACKEND_URL}/api/resumen-categoria/mostrar-categorias?primerNivel=${filters.primerNivel}`
    : null;
  const { datos: categorias } = useCargaDatos<Categoria[]>(
    urlCategorias,
    async (signal) => aCategorias(await apiJson(urlCategorias as string, { signal })),
    []
  );
  const urlSubcategorias = filters.categoria
    ? `${BACKEND_URL}/api/resumen-categoria/tercer-nivel?categoria=${filters.categoria}`
    : null;
  const { datos: subcategorias } = useCargaDatos<Categoria[]>(
    urlSubcategorias,
    async (signal) => aCategorias(await apiJson(urlSubcategorias as string, { signal })),
    []
  );

  useEffect(() => {
    // Set proveedor search input if currentFilters has a supplier
    if (currentFilters?.proveedor && proveedores.length > 0) {
      const selectedProv = proveedores.find(p => p.CardCode === currentFilters.proveedor);
      if (selectedProv) {
        setProveedorSearchInput(selectedProv.CardName);
      }
    }
  }, [currentFilters, proveedores]); // Dependencias para re-ejecutar


  const handleChange = (key: keyof FiltroVentas, value: any) => {
    let updatedFilters: FiltroVentas = { ...filters, [key]: value };

    // Lógica para el nuevo filtro de tipo de envío
    if (key === "canal") {
      // CAMBIO MC: normalizar a array si multi, string si no
      const canalesSeleccionados: string[] =
        multiCanal
          ? (value as string[] ?? []).filter(Boolean)
          : value ? [value as string] : [];

      // Si contiene "Todos" (value === ""), limpiamos canal
      const incluyeTodos = canalesSeleccionados.includes("");
      updatedFilters.canal = incluyeTodos ? undefined : (multiCanal ? canalesSeleccionados : (canalesSeleccionados[0] ?? ""));

      // Si hay Meli en la selección -> tipoEnvio por defecto; si no, lo quitamos
      const incluyeMeli = canalesSeleccionados.includes("Meli");
      if (incluyeMeli) {
        updatedFilters.tipoEnvio = updatedFilters.tipoEnvio || "todas";
      } else {
        // CAMBIO 5: Eliminar 'tipoEnvio'
        delete updatedFilters.tipoEnvio;
      }
    }

    // Reset dependent filters
    if (key === "primerNivel") {
      updatedFilters.categoria = undefined;
      updatedFilters.subcategoria = undefined;
    }

    if (key === "categoria") {
      updatedFilters.subcategoria = undefined;
    }

    setFilters(updatedFilters);
  };

  const handleProveedorSearchInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const value = event.target.value;
    setProveedorSearchInput(value);
    setShowProveedorSuggestions(true);
    if (value === "") {
      setFilters(prev => ({ ...prev, proveedor: undefined }));
    }
  };

  const handleProveedorSelect = (proveedor: Proveedor) => {
    setFilters((prev) => ({ ...prev, proveedor: proveedor.CardCode }));
    setProveedorSearchInput(proveedor.CardName);
    setShowProveedorSuggestions(false);
  };

  const handleApply = () => {
    console.log("Filtros aplicados:", filters);
    onFilterChange(filters);
    setOpen(false);
  };

  const handleClear = () => {
    const cleared: FiltroVentas = { periodo: "7D" };
    setFilters(cleared);
    setProveedorSearchInput("");
    onFilterChange(cleared);
    setOpen(false);
  };

  const handleChipDelete = (key: keyof FiltroVentas) => {
    let updated: FiltroVentas = { ...filters };

    if (key === "canal") {
      updated.canal = undefined;
      // Si se elimina el filtro de canal, también se debe eliminar tipoEnvio
      // CAMBIO 6: Eliminar 'tipoEnvio'
      delete updated.tipoEnvio;
    } else if (key === "periodo") {
        updated.periodo = "7D"; // Restablecer al valor por defecto
        updated.fechaInicio = undefined;
        updated.fechaFin = undefined;
    } else if (key === "proveedor") {
        updated.proveedor = undefined;
        setProveedorSearchInput(""); // También limpiar el input del buscador
    } else if (key === "primerNivel") {
        updated.primerNivel = undefined;
        updated.categoria = undefined;
        updated.subcategoria = undefined;
    } else if (key === "categoria") {
        updated.categoria = undefined;
        updated.subcategoria = undefined;
    } else if (key === "subcategoria") {
        updated.subcategoria = undefined;
    } else if (key === "familia") {
        updated.familia = undefined;
        updated.subfamilia = undefined;
    } else if (key === "subfamilia") {
        updated.subfamilia = undefined;
    } else if (key === "tipoEnvio") { // CAMBIO 7: Nuevo caso para 'tipoEnvio'
        delete updated.tipoEnvio;
    } else if (key === "fechaInicio" || key === "fechaFin") {
        // Cuando se borra el chip de rango, el periodo vuelve a 7D
        updated.periodo = "7D";
        updated.fechaInicio = undefined;
        updated.fechaFin = undefined;
    }

    setFilters(updated);
    onFilterChange(updated);
  };

  const filteredProveedores = proveedores.filter(p =>
    p.CardCode.toLowerCase().includes(proveedorSearchInput.toLowerCase()) ||
    p.CardName.toLowerCase().includes(proveedorSearchInput.toLowerCase())
  );

  // helper para mostrar chips de canal con multi
  const canalChips = () => {
    if (!filters.canal) return null;
    const seleccion = Array.isArray(filters.canal) ? filters.canal : [filters.canal];
    return seleccion.map((c) => {
      const label = canales.find(k => k.value === c)?.label ?? c;
      return (
        <Chip
          key={`chip-${c}`}
          label={`Canal: ${label}`}
          onDelete={() => handleChipDelete("canal")}
        />
      );
    });
  };

  // Campos del formulario; los botones van dentro solo en el panel de escritorio.
  const campos = (conBotones: boolean) => (
          <Grid container spacing={2}>
            <Grid item xs={12}>
              <FormControl fullWidth size="small">
                <InputLabel>Canal</InputLabel>
                <Select
                  // CAMBIO MC: cuando multi, habilitar multiple y usar array; si no, se mantiene igual
                  multiple={!!multiCanal}
                  value={
                    multiCanal
                      ? (Array.isArray(filters.canal) ? filters.canal : (filters.canal ? [filters.canal] : []))
                      : (typeof filters.canal === "string" ? filters.canal : "")
                  }
                  onChange={(e) => handleChange("canal", e.target.value)}
                >
                  {canales.map((c) => <MenuItem key={c.value || "all"} value={c.value}>{c.label}</MenuItem>)}
                </Select>
              </FormControl>
            </Grid>

            {/* Nuevo selector de Tipo de Envío para Mercado Libre */}
            {((Array.isArray(filters.canal) ? filters.canal : [filters.canal]).includes("Meli")) && (
              <Grid item xs={12}>
                <FormControl fullWidth size="small">
                  <InputLabel>Tipo de Envío Meli</InputLabel>
                  <Select
                    value={filters.tipoEnvio || "todas"} // CAMBIO 10: Usar 'tipoEnvio' y 'todas' en minúscula
                    onChange={(e) => handleChange("tipoEnvio", e.target.value as 'full' | 'colecta' | 'todas')} // CAMBIO 11: Usar 'tipoEnvio' y los literales de string en minúscula
                  >
                    {tiposEnvioMeli.map((tipo) => (
                      <MenuItem key={tipo.value} value={tipo.value}>{tipo.label}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
            )}

            <Grid item xs={12}>
              <FormControl fullWidth size="small">
                <InputLabel>Período</InputLabel>
                <Select value={filters.periodo} onChange={(e) => handleChange("periodo", e.target.value)}>
                  {periodos.map((p) => <MenuItem key={p.value} value={p.value}>{p.label}</MenuItem>)}
                </Select>
              </FormControl>
            </Grid>

            {filters.periodo === "RANGO" && (
              <>
                <Grid item xs={12}>
                  <TextField fullWidth size="small" type="date" label="Fecha inicio" InputLabelProps={{ shrink: true }} value={filters.fechaInicio || ""} onChange={(e) => setFilters({ ...filters, fechaInicio: e.target.value })} />
                </Grid>
                <Grid item xs={12}>
                  <TextField fullWidth size="small" type="date" label="Fecha fin" InputLabelProps={{ shrink: true }} value={filters.fechaFin || ""} onChange={(e) => setFilters({ ...filters, fechaFin: e.target.value })} />
                </Grid>
              </>
            )}

            <Grid item xs={12}>
              <TextField
                fullWidth
                label="Buscar proveedor"
                size="small"
                value={proveedorSearchInput}
                onChange={handleProveedorSearchInputChange}
                onFocus={() => setShowProveedorSuggestions(true)}
                // Usa onBlur para ocultar las sugerencias después de un pequeño retraso
                // Esto permite que el evento onClick del MenuItem se dispare antes de que se oculte la lista
                onBlur={() => setTimeout(() => setShowProveedorSuggestions(false), 200)}
              />
              {loadingProveedores && <Box display="flex" justifyContent="center" my={2}><CircularProgress size={24} /></Box>}
              {showProveedorSuggestions && filteredProveedores.length > 0 && (
                <Box mt={1} maxHeight={200} overflow="auto" borderRadius={1} border="1px solid #ddd">
                  {filteredProveedores.map((prov) => (
                    <Box
                      key={prov.CardCode}
                      p={1}
                      sx={{
                        cursor: 'pointer',
                        backgroundColor: filters.proveedor === prov.CardCode ? '#e3f2fd' : 'transparent',
                        '&:hover': { backgroundColor: '#f5f5f5' },
                      }}
                      onClick={() => handleProveedorSelect(prov)}
                    >
                      <Typography variant="body2" fontWeight={500}>{prov.CardName}</Typography>
                      <Typography variant="caption" color="text.secondary">{prov.CardCode}</Typography>
                    </Box>
                  ))}
                </Box>
              )}
              {showProveedorSuggestions && !loadingProveedores && filteredProveedores.length === 0 && proveedorSearchInput.length > 0 && (
                <Box mt={1} p={1} borderRadius={1} border="1px solid #ddd" textAlign="center">
                  <Typography variant="body2" color="text.secondary">No se encontraron proveedores.</Typography>
                </Box>
              )}
            </Grid>

            {/* Primer Nivel */}
            <Grid item xs={12}>
              <FormControl fullWidth size="small">
                <InputLabel>Primer Nivel</InputLabel>
                <Select value={filters.primerNivel || ""} onChange={(e) => handleChange("primerNivel", e.target.value)}>
                  <MenuItem value="">Todos</MenuItem> {/* Opción "Todos" */}
                  {primerNiveles.map((cat) => (
                    <MenuItem key={cat.codigo} value={cat.codigo}>
                      <ListItemIcon><Avatar src={cat.imagen} sx={{ width: 24, height: 24 }} /></ListItemIcon>
                      <ListItemText primary={cat.nombre} />
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>

            {/* Categoría */}
            {filters.primerNivel && (
              <Grid item xs={12}>
                <FormControl fullWidth size="small">
                  <InputLabel>Categoría</InputLabel>
                  <Select value={filters.categoria || ""} onChange={(e) => handleChange("categoria", e.target.value)}>
                    <MenuItem value="">Todas</MenuItem> {/* Opción "Todas" */}
                    {categorias.map((cat) => (
                      <MenuItem key={cat.codigo} value={cat.codigo}>
                        <ListItemIcon><Avatar src={cat.imagen} sx={{ width: 24, height: 24 }} /></ListItemIcon>
                        <ListItemText primary={cat.nombre} />
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
            )}

            {/* Subcategoría */}
            {filters.categoria && (
              <Grid item xs={12}>
                <FormControl fullWidth size="small">
                  <InputLabel>Subcategoría</InputLabel>
                  <Select value={filters.subcategoria || ""} onChange={(e) => handleChange("subcategoria", e.target.value)}>
                    <MenuItem value="">Todas</MenuItem> {/* Opción "Todas" */}
                    {subcategorias.map((sub) => (
                      <MenuItem key={sub.codigo} value={sub.codigo}>
                        <ListItemIcon><Avatar src={sub.imagen} sx={{ width: 24, height: 24 }} /></ListItemIcon>
                        <ListItemText primary={sub.nombre} />
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
            )}

            {/* Familia y subfamilia de SAP: se buscan por nombre o código */}
            <SelectorFamilia
              catalogo={catalogoFamilias}
              familia={filters.familia}
              subfamilia={filters.subfamilia}
              onChange={(v) => setFilters((prev) => ({ ...prev, familia: v.familia, subfamilia: v.subfamilia }))}
            />

            {conBotones && (
              <Grid item xs={12} display="flex" justifyContent="space-between">
                <Button variant="outlined" onClick={handleClear}>Limpiar</Button>
                <Button variant="contained" onClick={handleApply}>Aplicar</Button>
              </Grid>
            )}
          </Grid>
  );

  return (
    <Box mb={2}>
      <Box mt={1} display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1}>
        <Box display="flex" gap={1} flexWrap="wrap" sx={{ maxWidth: "100%", "& .MuiChip-root": { maxWidth: "100%" } }}>
          {filters.canal && canalChips()}
          {filters.tipoEnvio && (
            // Mostrar chip solo si canal seleccionado contiene Meli
            ((Array.isArray(filters.canal) ? filters.canal : [filters.canal]).includes("Meli")) && (
              <Chip
                label={`Envío Meli: ${tiposEnvioMeli.find(t => t.value === filters.tipoEnvio)?.label}`} // CAMBIO 8: Usar 'tipoEnvio'
                onDelete={() => handleChipDelete("tipoEnvio")} // CAMBIO 9: Usar 'tipoEnvio'
              />
            )
          )}
          {filters.periodo && filters.periodo !== "RANGO" && (
            <Chip
                label={`Período: ${periodos.find(p => p.value === filters.periodo)?.label}`}
                onDelete={() => handleChipDelete("periodo")}
            />
          )}
          {filters.proveedor && (
            <Chip
                label={`Proveedor: ${proveedores.find(p => p.CardCode === filters.proveedor)?.CardName || filters.proveedor}`}
                onDelete={() => handleChipDelete("proveedor")}
            />
          )}
          {filters.primerNivel && (
            <Chip
                label={`Primer Nivel: ${primerNiveles.find(pn => pn.codigo === filters.primerNivel)?.nombre || filters.primerNivel}`}
                onDelete={() => handleChipDelete("primerNivel")}
            />
          )}
          {filters.categoria && (
            <Chip
                label={`Categoría: ${categorias.find(c => c.codigo === filters.categoria)?.nombre || filters.categoria}`}
                onDelete={() => handleChipDelete("categoria")}
            />
          )}
          {filters.subcategoria && (
            <Chip
                label={`Subcategoría: ${subcategorias.find(sc => sc.codigo === filters.subcategoria)?.nombre || filters.subcategoria}`}
                onDelete={() => handleChipDelete("subcategoria")}
            />
          )}
          {filters.familia && (
            <Chip
                label={`Familia: ${nombreFamilia(catalogoFamilias, filters.familia)}`}
                onDelete={() => handleChipDelete("familia")}
            />
          )}
          {filters.subfamilia && (
            <Chip
                label={`Subfamilia: ${nombreFamilia(catalogoFamilias, filters.familia, filters.subfamilia)}`}
                onDelete={() => handleChipDelete("subfamilia")}
            />
          )}
          {filters.periodo === "RANGO" && filters.fechaInicio && filters.fechaFin && (
            <Chip label={`Rango: ${filters.fechaInicio} - ${filters.fechaFin}`} onDelete={() => handleChipDelete("fechaInicio")} />
          )}
        </Box>
        <Button variant="outlined" startIcon={<FilterListIcon />} onClick={() => setOpen(true)}>Filtros</Button>
      </Box>

      {esCelular ? (
        <HojaFiltros
          abierta={open}
          onCerrar={() => setOpen(false)}
          titulo="Filtros de ventas"
          onAplicar={handleApply}
          onLimpiar={handleClear}
        >
          {campos(false)}
        </HojaFiltros>
      ) : (
      <Drawer anchor="right" open={open} onClose={() => setOpen(false)} PaperProps={{ sx: { width: { xs: "100%", sm: 360 }, p: 3 } }}>
        <Box>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="h6">Filtros de ventas</Typography>
            <IconButton onClick={() => setOpen(false)}><CloseIcon /></IconButton>
          </Box>

          <Divider sx={{ my: 2 }} />

          {campos(true)}
        </Box>
      </Drawer>
      )}
    </Box>
  );
};

export default HeaderVentasProductosDrawer;

