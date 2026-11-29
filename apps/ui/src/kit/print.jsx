/**
 * Recibo na impressora térmica. No app instalado imprime direto na térmica escolhida em Configurações
 * (sem caixa de diálogo). No navegador (desenvolvimento) mostra a prévia e usa a impressão do navegador.
 */
import { useState } from 'react';
import { Modal, Stack, Group, Button, Text, Alert } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { Printer } from 'lucide-react';
import { api } from '../api.js';

export const hasPrinter = () => !!window.nexusDesktop?.printReceipt;

/** Manda as linhas para a térmica. Retorna true se imprimiu. */
export async function sendToPrinter(r) {
  if (!hasPrinter()) return false;
  const res = await window.nexusDesktop.printReceipt({ lines: r.lines, paperMm: r.paperMm, printerName: r.printerName });
  if (!res?.ok) throw new Error(`Não imprimiu: ${res?.error ?? 'a impressora não respondeu'}. Confira se ela está ligada e com papel, e o nome dela em Configurações.`);
  return true;
}

/** Busca o recibo da comanda e imprime; sem a impressora do app, devolve as linhas para a prévia. */
export async function printComanda(id, { copy = false } = {}) {
  const r = await api(`/api/comandas/${id}/receipt${copy ? '?copy=1' : ''}`);
  if (await sendToPrinter(r)) { notifications.show({ color: 'teal', icon: <Printer size={16} />, message: r.status === 'open' ? `Conferência da comanda nº ${r.number} impressa` : `Recibo da comanda nº ${r.number} impresso` }); return null; }
  return r;
}

/** Papel da térmica na tela: mesma largura em colunas do que sai na impressora. */
export function ReceiptPaper({ r }) {
  return <div className="receipt-paper" data-mm={r.paperMm}><pre id="receipt-text">{r.lines.join('\n')}</pre></div>;
}

/** Botão "Imprimir" + prévia quando não há impressora do app. */
export function usePrint() {
  const [preview, setPreview] = useState(null), [busy, setBusy] = useState(false);
  const run = async (id, opts) => {
    setBusy(true);
    try { const r = await printComanda(id, opts); if (r) setPreview(r); }
    catch (e) { notifications.show({ color: 'red', message: e.message, autoClose: 8000 }); }
    finally { setBusy(false); }
  };
  const modal = <Modal opened={!!preview} onClose={() => setPreview(null)} centered size="auto" title={preview?.status === 'open' ? 'Conferência da comanda' : 'Recibo'}>
    {preview && <Stack align="center" className="receipt-modal">
      <ReceiptPaper r={preview} />
      <Alert color="gray" variant="light" w="100%" maw={420}><Text size="xs">No sistema instalado, isto sai direto na impressora térmica ({preview.paperMm} mm){preview.printerName ? `: ${preview.printerName}` : ''}.</Text></Alert>
      <Group><Button variant="default" onClick={() => setPreview(null)}>Fechar</Button><Button id="receipt-print" leftSection={<Printer size={16} />} onClick={() => window.print()}>Imprimir</Button></Group>
    </Stack>}
  </Modal>;
  return { run, busy, modal };
}
