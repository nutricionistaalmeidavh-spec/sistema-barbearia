/**
 * Data e hora sempre no formato brasileiro (dd/mm/aaaa e 24 horas), não importa o idioma do Windows.
 * Os campos nativos do navegador seguem o idioma do sistema e podiam mostrar 12/04/2026 e AM/PM.
 * Valores continuam em texto: data 'AAAA-MM-DD' e hora 'HH:mm'.
 */
import { DatePickerInput, TimePicker } from '@mantine/dates';

export function DateField({ value, onChange, ...props }) {
  return <DatePickerInput valueFormat="DD/MM/YYYY" placeholder="dd/mm/aaaa" value={value || null} onChange={v => onChange(v ?? '')} {...props} />;
}
export function TimeField({ value, onChange, ...props }) {
  return <TimePicker format="24h" value={value ?? ''} onChange={v => onChange((v ?? '').slice(0, 5))} {...props} />;
}
