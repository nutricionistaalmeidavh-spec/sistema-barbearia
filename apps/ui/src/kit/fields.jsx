/** Campos e utilidades comuns dos cadastros. Dinheiro sempre em centavos, percentual em pontos-base. */
import { NumberInput, Group, Title, Text, Badge } from '@mantine/core';
import { formatBRL } from '../../../../packages/domain/src/money.mjs';

export const brl = c => (c === null || c === undefined) ? '—' : formatBRL(c);
export const pct = bp => (bp === null || bp === undefined) ? '—' : `${(bp / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`;
export const toCents = v => (v === '' || v === null || v === undefined) ? null : Math.round(Number(v) * 100);
export const toBp = v => (v === '' || v === null || v === undefined) ? null : Math.round(Number(v) * 100);
export const fromCents = c => (c === null || c === undefined) ? '' : c / 100;
export const fromBp = bp => (bp === null || bp === undefined) ? '' : bp / 100;

export function MoneyInput(props) {
  return <NumberInput prefix="R$ " decimalSeparator="," thousandSeparator="." decimalScale={2} fixedDecimalScale min={0} max={1_000_000} hideControls {...props} />;
}
export function PercentInput(props) {
  return <NumberInput suffix="%" decimalSeparator="," decimalScale={2} min={0} max={100} hideControls {...props} />;
}
export function PageHeader({ title, text, children }) {
  return <Group justify="space-between" align="flex-end">
    <div><Title order={2}>{title}</Title>{text && <Text c="dimmed">{text}</Text>}</div>
    {children && <Group gap="sm">{children}</Group>}
  </Group>;
}
export function ActiveBadge({ active }) {
  return active ? null : <Badge size="xs" color="gray" variant="light" ml="xs">inativo</Badge>;
}
