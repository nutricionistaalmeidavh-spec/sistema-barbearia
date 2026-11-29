/** Peças visuais comuns: indicador (KPI) com ícone e contagem animada, cabeçalho de página e entrada suave. */
import { useEffect, useRef, useState } from 'react';
import { Group, Title, Text, Tooltip, ActionIcon, Paper } from '@mantine/core';
import { useReducedMotion } from '@mantine/hooks';
import { CircleHelp } from 'lucide-react';
import { formatBRL } from '../../../../packages/domain/src/money.mjs';

/** Anima um número de 0 até o valor (ou do valor anterior até o novo). */
export function useCountUp(target, ms = 700) {
  const reduce = useReducedMotion(), [v, setV] = useState(reduce ? target : 0), from = useRef(0);
  useEffect(() => {
    if (reduce || typeof target !== 'number') { setV(target); return; }
    const start = performance.now(), a = from.current; let raf;
    const tick = t => { const p = Math.min(1, (t - start) / ms), e = 1 - Math.pow(1 - p, 3); setV(a + (target - a) * e); if (p < 1) raf = requestAnimationFrame(tick); else from.current = target; };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, reduce]);
  return v;
}
export function CountUp({ cents, count }) {
  const v = useCountUp(cents ?? count);
  return cents !== undefined ? formatBRL(Math.round(v)) : Math.round(v).toLocaleString('pt-BR');
}

/**
 * Indicador. Use `cents` (dinheiro) ou `count` (inteiro) para animar; `value` para texto pronto.
 * `tone` escolhe a cor do ícone: brand, green, blue, violet, orange, red.
 */
export function Kpi({ label, value, cents, count, hint, icon: Icon, tone = 'brand', color, onClick }) {
  return <Paper withBorder p="md" className={'kpi' + (onClick ? ' kpi-link' : '')} onClick={onClick} role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined}
    onKeyDown={onClick ? e => (e.key === 'Enter' || e.key === ' ') && onClick() : undefined}>
    <Group justify="space-between" align="flex-start" wrap="nowrap" gap="xs">
      <div style={{ minWidth: 0 }}>
        <Text size="sm" c="dimmed" fw={500} truncate>{label}</Text>
        <Text className="kpi-value" fw={800} c={color}>{cents !== undefined || count !== undefined ? <CountUp cents={cents} count={count} /> : value}</Text>
      </div>
      {Icon && <span className={`kpi-icon tone-${tone}`}><Icon size={20} strokeWidth={2} /></span>}
    </Group>
    {hint && <Text size="xs" c="dimmed" mt={4}>{hint}</Text>}
  </Paper>;
}

/** Título da página com ícone. A explicação longa fica no "?" (passe o mouse), não na tela. */
export function PageHeader({ title, text, icon: Icon, children }) {
  return <Group justify="space-between" align="center" className="page-header">
    <Group gap="sm" wrap="nowrap">
      {Icon && <span className="page-icon"><Icon size={22} /></span>}
      <Title order={2}>{title}</Title>
      {text && <Tooltip label={text} multiline w={300} withArrow position="bottom-start" openDelay={150}>
        <ActionIcon variant="subtle" color="gray" radius="xl" size="sm" aria-label={text}><CircleHelp size={16} /></ActionIcon>
      </Tooltip>}
    </Group>
    {children && <Group gap="sm">{children}</Group>}
  </Group>;
}

/** Estado vazio com ícone: uma frase curta e, se houver, a ação. */
export function Empty({ icon: Icon, text, children }) {
  return <div className="empty">{Icon && <span className="empty-icon"><Icon size={22} /></span>}<Text size="sm" c="dimmed">{text}</Text>{children}</div>;
}
