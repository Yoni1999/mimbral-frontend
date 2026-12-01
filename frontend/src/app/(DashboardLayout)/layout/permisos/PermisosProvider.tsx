"use client";

/*
 * Permisos por página de Análisis 360 (01-12-2026).
 *
 * Carga UNA vez los códigos de permiso del usuario (GET /api/acceso de
 * analysis-service, que los resuelve con su sesión en id-service) y ofrece:
 *   · puedeVer(href)   → si la página está permitida (menú, barra de celular);
 *   · el guardia       → si se entra por la dirección a una página sin permiso,
 *                        va a «No autorizado» (o a la primera permitida, si era
 *                        el Inicio, adonde llega el login).
 *
 * Mientras carga no se muestra el menú ni la página (no hay parpadeo de lo que
 * después se esconde). Si /api/acceso falla, el menú se muestra completo: la
 * protección real es el back, que igual niega las rutas sin permiso.
 */
import React from "react";
import { usePathname, useRouter } from "next/navigation";
import { BACKEND_URL } from "@/config";
import { apiJson } from "@/utils/apiClient";
import { PERMISO_POR_PAGINA, permisoDeRuta } from "./permisosPaginas";

type Estado = { cargando: boolean; codigos: Set<string> | null };
type ContextoPermisos = Estado & { puedeVer: (href?: string) => boolean };

const Contexto = React.createContext<ContextoPermisos>({ cargando: false, codigos: null, puedeVer: () => true });

/** Lo que el menú consulta: ¿se muestra esta página? */
export const usePermisos = () => React.useContext(Contexto);

/** Primera página del menú que el usuario puede ver (para el Inicio sin permiso). */
export function primeraPermitida(codigos: Set<string>): string | null {
  return Object.entries(PERMISO_POR_PAGINA).find(([, codigo]) => codigos.has(codigo))?.[0] ?? null;
}

export default function PermisosProvider({ children }: { children: React.ReactNode }) {
  const [estado, setEstado] = React.useState<Estado>({ cargando: true, codigos: null });
  const path = usePathname() ?? "";
  const router = useRouter();

  React.useEffect(() => {
    let vivo = true;
    apiJson(`${BACKEND_URL}/api/acceso`)
      .then((r: { codigos?: string[] } | null) => {
        if (vivo) setEstado({ cargando: false, codigos: Array.isArray(r?.codigos) ? new Set(r?.codigos ?? []) : null });
      })
      .catch(() => {
        // Sin respuesta no se esconde nada: el back sigue negando lo que no corresponde.
        if (vivo) setEstado({ cargando: false, codigos: null });
      });
    return () => {
      vivo = false;
    };
  }, []);

  const puedeVer = React.useCallback(
    (href?: string) => {
      if (!href) return true;
      if (estado.cargando) return false;
      if (!estado.codigos) return true;
      const codigo = permisoDeRuta(href);
      return codigo ? estado.codigos.has(codigo) : true;
    },
    [estado]
  );

  // Guardia: una página sin permiso no se dibuja; se lleva a donde corresponde.
  const codigoActual = permisoDeRuta(path);
  const bloqueada = !estado.cargando && !!estado.codigos && !!codigoActual && !estado.codigos.has(codigoActual);
  React.useEffect(() => {
    if (!bloqueada || !estado.codigos) return;
    const destino = path.startsWith("/inicio") ? primeraPermitida(estado.codigos) : null;
    router.replace(destino ?? "/no-autorizado");
  }, [bloqueada, estado.codigos, path, router]);

  const valor = React.useMemo(() => ({ ...estado, puedeVer }), [estado, puedeVer]);
  return <Contexto.Provider value={valor}>{estado.cargando || bloqueada ? null : children}</Contexto.Provider>;
}
