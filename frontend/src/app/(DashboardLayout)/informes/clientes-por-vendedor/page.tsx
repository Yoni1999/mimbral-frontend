"use client";

import React from "react";
import { Box, Typography } from "@mui/material";
import { IconUserSearch } from "@tabler/icons-react";
import PageContainer from "@/app/(DashboardLayout)/components/container/PageContainer";
import { useEstadoVista } from "@/utils/estadoVista";
import HeaderVendedor, { Filters } from "@/app/(DashboardLayout)/utilities/ventas/ventas-por-vendedor/components/Header";
import ListaClientes from "@/app/(DashboardLayout)/utilities/ventas/components/detalle/ListaClientes";
import FiltrosClientes, {
  FILTRO_CLIENTES_INICIAL,
  FiltroClientes,
  etiquetaCategorias,
  filtrosDeCategorias,
  modoDeFiltro,
  useCategoriasCatalogo,
} from "@/app/(DashboardLayout)/utilities/ventas/components/detalle/FiltrosClientes";
import { canalPorClave, tarjetaSx, tinta } from "@/app/(DashboardLayout)/utilities/ventas/components/estilo";
import { conPeriodoRapido, etiquetaRango, rangoInicial, resolverPeriodoRapido } from "@/app/(DashboardLayout)/utilities/ventas/components/RangosRapidos";

/**
 * Informes → Clientes por vendedor (pedido 07-12-2026).
 *
 * A quién le vende un vendedor: su top de clientes (N a elección) o un
 * cliente por RUT, en un rango de fechas y, si se quiere, solo en algunas
 * categorías del catálogo. Al pulsar un cliente se ve qué compró, sus
 * documentos y sus notas de crédito. El vendedor es obligatorio.
 *
 * Usa el mismo cálculo que la pestaña Clientes de Ventas por vendedor
 * (/api/detalle/clientes): las cifras de las dos vistas coinciden.
 */
const ClientesPorVendedorPage: React.FC = () => {
  const [filtros, setFiltros] = useEstadoVista<Filters>(
    "informe-clientes-por-vendedor",
    () => ({ vendedorEmpresa: "", modoComparacion: "", canal: "", ...rangoInicial() }),
    {
      serializar: conPeriodoRapido,
      restaurar: (guardado) => {
        const f = resolverPeriodoRapido<Filters>(guardado);
        return { ...f, modoComparacion: "", ...(!f.fechaInicio || !f.fechaFin ? rangoInicial() : {}) };
      },
    }
  );
  const [filtroClientes, setFiltroClientes] = useEstadoVista<FiltroClientes>(
    "informe-clientes-por-vendedor:clientes",
    () => FILTRO_CLIENTES_INICIAL,
    { restaurar: (g) => ({ ...FILTRO_CLIENTES_INICIAL, ...g }) }
  );
  const categorias = useCategoriasCatalogo();
  const conVendedor = !!filtros.vendedorEmpresa;
  const modo = modoDeFiltro(filtroClientes);

  const filtrosLista = {
    fechaInicio: filtros.fechaInicio,
    fechaFin: filtros.fechaFin,
    canal: filtros.canal,
    vendedorEmpresa: filtros.vendedorEmpresa,
    ...filtrosDeCategorias(filtroClientes),
  };
  const etiquetas = [
    etiquetaRango(filtros.fechaInicio, filtros.fechaFin),
    filtros.canal ? `Canal: ${canalPorClave(filtros.canal)?.nombre ?? filtros.canal}` : "Todos los canales",
    `Vendedor: ${filtros.vendedorEmpresa}`,
    etiquetaCategorias(filtroClientes, categorias.datos),
  ];

  return (
    <PageContainer title="Clientes por vendedor" description="Top de clientes de un vendedor, búsqueda por RUT y detalle de lo que compró">
      <Box sx={{ maxWidth: 1680, mx: "auto" }}>
        <HeaderVendedor
          filtros={filtros}
          setFiltros={setFiltros}
          titulo="Clientes por vendedor"
          sinComparacion
          placeholderVendedor="Elige un vendedor"
        />

        <FiltrosClientes
          valor={filtroClientes}
          onCambiar={setFiltroClientes}
          categorias={categorias.datos}
          cargandoCategorias={categorias.cargando}
        />

        {conVendedor ? (
          <ListaClientes
            filtros={filtrosLista}
            etiquetas={etiquetas}
            modo={modo}
            titulo={modo?.tipo === "top" ? `Top ${modo.top} clientes` : modo?.tipo === "rut" ? "Cliente por RUT" : "Clientes"}
          />
        ) : (
          <Box sx={{ ...tarjetaSx, py: 7, px: 3, textAlign: "center" }}>
            <Box sx={{ width: 48, height: 48, borderRadius: "14px", bgcolor: "#eff4ff", color: tinta.acento, display: "inline-flex", alignItems: "center", justifyContent: "center", mb: 1.5 }}>
              <IconUserSearch size={24} />
            </Box>
            <Typography sx={{ fontSize: 16, fontWeight: 700, color: tinta.primaria }}>Elige un vendedor</Typography>
            <Typography sx={{ fontSize: 13, color: tinta.secundaria, mt: 0.5, maxWidth: 460, mx: "auto" }}>
              Búscalo por nombre arriba. Verás sus clientes con mayor venta en el período, o el detalle de un cliente si buscas por RUT.
            </Typography>
          </Box>
        )}
      </Box>
    </PageContainer>
  );
};

export default ClientesPorVendedorPage;
