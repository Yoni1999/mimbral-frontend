/*
 * Permiso de cada página de Análisis 360 (01-12-2026).
 *
 * Cada página del menú es un submódulo en id-service (migración 0154 de
 * id-service) con su código de lectura. Quien no lo tiene no ve la página en
 * el menú y, si entra por la dirección, va a «No autorizado». La protección de
 * verdad está en analysis-service, que exige el mismo código en las rutas de la
 * página: esto solo ordena lo que se ve.
 *
 * MISMA LISTA que la migración 0154 (id-service/database/migrations): si se
 * agrega una página al menú, se agrega acá, en la migración siguiente y en el
 * registro de rutas de analysis-service (security/rutasVentas.js).
 */
export const PERMISO_POR_PAGINA: Record<string, string> = {
  "/inicio": "analytics:inicio:inicio:read",

  "/utilities/ventas/resumen-ventas": "analytics:ventas:resumen:read",
  "/utilities/ventas/ventas-por-canal": "analytics:ventas:por-canal:read",
  "/utilities/ventas/ventas-por-vendedor": "analytics:ventas:por-vendedor:read",
  "/utilities/ventas/ventas-por-hora": "analytics:ventas:por-hora:read",
  "/utilities/ventas/mercado-libre": "analytics:ventas:mercado-libre:read",
  "/utilities/ventas/falabella": "analytics:ventas:falabella:read",

  "/utilities/analisis-categoria": "analytics:categorias:mimbral:read",
  "/utilities/categorias/mercado-libre/informe": "analytics:categorias:ml-informe:read",
  "/utilities/categorias/mercado-libre/ganadores": "analytics:categorias:ml-ganadores:read",
  "/utilities/categorias/mercado-libre/mercado": "analytics:categorias:ml-mercado:read",
  "/utilities/falabella/informe": "analytics:categorias:falabella-informe:read",

  "/utilities/analisis-producto1.1": "analytics:productos:por-sku:read",
  "/utilities/grupo-skus": "analytics:productos:grupo-skus:read",

  "/metas": "analytics:metas:resumen:read",
  "/metas/periodos": "analytics:metas:periodos:read",
  "/metas/listado": "analytics:metas:listado:read",

  "/informes/ventas-productos": "analytics:informes:ventas-productos:read",
  "/informes/ventas-productos-por-canal": "analytics:informes:ventas-productos-por-canal:read",
  "/informes/marcas": "analytics:informes:marcas:read",
  "/informes/pagos": "analytics:informes:pagos:read",
  "/informes/clientes-por-vendedor": "analytics:informes:clientes-vendedor:read",
  "/informes/mas-vendidos-mercado-libre": "analytics:informes:ml-mas-vendidos:read",
  "/informes/reposicion-mercado-libre": "analytics:informes:ml-reposicion:read",
  "/informes/mercado-libre/rentabilidad": "analytics:informes:ml-rentabilidad:read",
  "/informes/mercado-libre/stock-full": "analytics:informes:ml-stock-full:read",
  "/informes/mercado-libre/publicaciones": "analytics:informes:ml-publicaciones:read",
  "/informes/mercado-libre/full-vs-colecta": "analytics:informes:ml-full-vs-colecta:read",
  "/informes/mercado-libre/precios": "analytics:informes:ml-precios:read",
  "/informes/mercado-libre/devoluciones": "analytics:informes:ml-devoluciones:read",
  "/utilities/falabella/productos": "analytics:informes:fal-productos:read",
  "/informes/falabella/publicaciones": "analytics:informes:fal-publicaciones:read",
  "/informes/falabella/stock-full": "analytics:informes:fal-stock-full:read",
  "/informes/falabella/devoluciones": "analytics:informes:fal-devoluciones:read",
  "/informes/productos-detenidos": "analytics:informes:productos-detenidos:read",
  "/informes/productos-menos-rentables": "analytics:informes:productos-menos-rentables:read",
  "/informes/productos-sin-ventas": "analytics:informes:productos-sin-ventas:read",

  "/sugerencias": "analytics:sugerencias:enviar:read",

  "/configuracion": "analytics:ajustes:actualizar-base:read",
  "/configuracion/automatizaciones": "analytics:ajustes:automatizaciones:read",
  "/configuracion/sugerencias": "analytics:ajustes:sugerencias-recibidas:read",
  "/configuracion/falabella": "analytics:ajustes:nota-falabella:read",
};

/** Ruta sin parámetros de búsqueda ni barra final. */
export const limpiarRuta = (ruta: string) => {
  const sinQuery = String(ruta || "").split("?")[0].split("#")[0];
  return sinQuery.length > 1 ? sinQuery.replace(/\/+$/, "") : sinQuery;
};

/**
 * La página del menú a la que pertenece una ruta: la que calza exacta o, si no,
 * la más larga que la contiene ("/metas/periodos" gana a "/metas"; una ficha
 * "/metas/listado/12" pertenece a "/metas/listado").
 */
export function paginaDeRuta(ruta: string): string | null {
  const r = limpiarRuta(ruta);
  if (PERMISO_POR_PAGINA[r]) return r;
  let mejor: string | null = null;
  for (const href of Object.keys(PERMISO_POR_PAGINA)) {
    if (r.startsWith(`${href}/`) && (!mejor || href.length > mejor.length)) mejor = href;
  }
  return mejor;
}

/** Código de lectura de la página a la que pertenece la ruta (null si la ruta no es de una página con permiso). */
export const permisoDeRuta = (ruta: string) => {
  const pagina = paginaDeRuta(ruta);
  return pagina ? PERMISO_POR_PAGINA[pagina] : null;
};
