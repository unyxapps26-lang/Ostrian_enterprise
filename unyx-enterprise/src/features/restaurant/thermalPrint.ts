// Térmica imprime só preto: cinza e traço fino saem falhados. Por isso tudo é
// preto, em negrito e numa fonte sem serifa grossa; sem margem no topo.
export const THERMAL_BASE_STYLES = `
  @page { size: 80mm auto; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: Arial, Helvetica, sans-serif; font-weight: 700; color: #000; width: 72mm; padding: 0 2mm 8mm; font-size: 13px; line-height: 1.3; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
`
