"use client";

import { useEffect, useState, type KeyboardEvent } from "react";

/** Buscador cuyo filtro resuelve el back sobre toda la lista (no solo la página cargada). */
export interface BuscadorServidor {
  /** Lo que está escrito en el campo. */
  texto: string;
  cambiar: (texto: string) => void;
  /** Aplica lo escrito: se llama con Enter (o la tecla Buscar del celular). */
  enviar: () => void;
}

/**
 * Búsqueda que se aplica con Enter. Buscar al tipear recargaba la tabla con
 * cada letra (y el campo desaparecía mientras cargaba). Borrar el campo sí
 * vuelve de inmediato a la lista completa.
 *
 * `aplicada` es la búsqueda vigente (la que va al back) y `aplicar` la cambia;
 * el informe guarda la aplicada en su estado de vista y vuelve a la página 1.
 */
export function useBusquedaConEnter(aplicada: string, aplicar: (texto: string) => void): BuscadorServidor {
  const [texto, setTexto] = useState(aplicada);
  // Si la aplicada cambia por fuera (p. ej. al limpiar filtros), el campo la sigue.
  useEffect(() => setTexto(aplicada), [aplicada]);
  return {
    texto,
    cambiar: (nuevo) => {
      setTexto(nuevo);
      if (nuevo.trim() === "" && aplicada) aplicar("");
    },
    enviar: () => {
      const limpio = texto.trim();
      if (limpio !== aplicada) aplicar(limpio);
    },
  };
}

/** onKeyDown para un TextField: Enter aplica la búsqueda. */
export const enterParaBuscar = (buscador: BuscadorServidor) => (e: KeyboardEvent) => {
  if (e.key === "Enter") {
    e.preventDefault();
    buscador.enviar();
  }
};
