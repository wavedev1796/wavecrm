// Textos de /reportes y del documento imprimible (CRM-34).
export const REPORTES = {
  pestanas: {
    etiqueta: "Tipo de reporte",
    negocios: "Negocios",
    cierres: "Ganados y perdidos",
    vendedores: "Rendimiento por vendedor",
    resumen: "Resumen",
  },
  filtros: {
    desde: "Desde",
    hasta: "Hasta",
    vendedor: "Vendedor",
    todoElEquipo: "Todo el equipo",
    estado: "Estado",
    todosLosEstados: "Todos",
  },
  exportar: {
    csv: "Exportar CSV",
    generandoCsv: "Generando CSV…",
    pdf: "Exportar PDF",
    errorCsv: "No pudimos generar el CSV. Inténtalo de nuevo.",
    filas: (n: number) => `${n.toLocaleString("es-EC")} ${n === 1 ? "fila" : "filas"} · máximo 5.000 por exportación`,
  },
  // Solo para el esqueleto de carga: las cabeceras reales llegan del API con los datos.
  columnas: {
    negocios: ["Negocio", "Cliente / empresa", "Etapa", "Estado", "Responsable", "Fecha de cierre", "Subtotal", "IVA", "Total", "Wave Billing"],
    cierres: ["Negocio", "Cliente / empresa", "Resultado", "Responsable", "Fecha de cierre", "Motivo de pérdida", "Subtotal", "Total con IVA"],
    vendedores: ["Vendedor", "Abiertos", "Ganados", "Perdidos", "Tasa de cierre", "Subtotal ganado", "Meta mensual", "Cumplimiento"],
  },
  cargando: "Cargando reporte",
  error: "No pudimos cargar el reporte. Recarga la página.",
  vacio: "No hay negocios con estos filtros.",
  importes: "Importes en USD. El subtotal excluye IVA.",
  documento: {
    pestana: "Reporte para imprimir",
    generado: "Generado el",
    zona: "Hora de Ecuador (America/Guayaquil)",
    filtros: "Filtros aplicados",
    imprimir: "Imprimir o guardar PDF",
    pie: "Wave CRM · thewavesea.com",
  },
} as const;
