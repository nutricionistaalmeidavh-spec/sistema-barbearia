/** Botão "Exportar": baixa a planilha gerada pelo servidor, em Excel (.xlsx) ou CSV. */
import { Menu, Button } from '@mantine/core';
import { FileSpreadsheet, FileText, Download } from 'lucide-react';

export function exportUrl(dataset, format, range) {
  const p = new URLSearchParams({ format, ...(range ? { from: range[0], to: range[1] } : {}) });
  return `/api/export/${dataset}?${p}`;
}
/** No app instalado o Windows pergunta onde salvar; no navegador vai para Downloads. */
export function download(url) {
  const a = document.createElement('a');
  a.href = url; a.download = ''; document.body.appendChild(a); a.click(); a.remove();
}

export function ExportButton({ dataset, range, label = 'Exportar', id, variant = 'default' }) {
  return <Menu position="bottom-end" withArrow shadow="md">
    <Menu.Target><Button id={id} variant={variant} leftSection={<Download size={18} />}>{label}</Button></Menu.Target>
    <Menu.Dropdown>
      <Menu.Item className="exp-xlsx" leftSection={<FileSpreadsheet size={16} color="#1d6f42" />} onClick={() => download(exportUrl(dataset, 'xlsx', range))}>Excel (.xlsx)</Menu.Item>
      <Menu.Item className="exp-csv" leftSection={<FileText size={16} />} onClick={() => download(exportUrl(dataset, 'csv', range))}>CSV (para o contador)</Menu.Item>
    </Menu.Dropdown>
  </Menu>;
}
